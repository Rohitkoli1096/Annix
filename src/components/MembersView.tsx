import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, formatShortDate } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import { formatMobileNumberInput, normalizeAndValidateMobile } from '../lib/phone.ts';
import type {
  DietaryPreference,
  MealPlanType,
  MessConfigPublic,
  PublicUser,
  RemovedMemberRecord,
  SeatStats,
  UserRole,
} from '../types.ts';

function formatMealPlanLabel(plan?: MealPlanType): string {
  if (plan === 'LUNCH_ONLY') return 'One Time · Lunch Only';
  if (plan === 'DINNER_ONLY') return 'One Time · Dinner Only';
  return 'Full Time · Lunch + Dinner';
}

interface MembersViewProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  seatStats: SeatStats;
  members: PublicUser[];
  removedMembers?: RemovedMemberRecord[];
  onRefresh: () => Promise<void>;
  onNavigateSubscription?: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

async function ensureRazorpayCheckoutScript(): Promise<boolean> {
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export const MembersView: React.FC<MembersViewProps> = ({
  user,
  messConfig,
  seatStats,
  members,
  removedMembers = [],
  onRefresh,
  onNavigateSubscription,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'ARCHIVED' | 'RESIGNED' | 'REMOVED' | 'STAFF'>('ACTIVE');
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('MEMBER');
  const [dietaryPreference, setDietaryPreference] = useState<DietaryPreference>('VEG');
  const [mealPlanType, setMealPlanType] = useState<MealPlanType>('FULL_TIME');
  const [roomOrHostel, setRoomOrHostel] = useState('');
  const [monthlyBaseFee, setMonthlyBaseFee] = useState(messConfig.rebateRules.defaultMonthlyBaseFee);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true);
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [transferChallenge, setTransferChallenge] = useState<{
    email: string;
    previousMessName: string;
    message: string;
  } | null>(null);
  const [transferOtp, setTransferOtp] = useState('');
  const [resendingOtp, setResendingOtp] = useState(false);

  const getDefaultFeeForPlan = (plan: MealPlanType): number => {
    if (plan === 'LUNCH_ONLY') {
      return (
        messConfig.rebateRules.lunchOnlyMonthlyBaseFee ??
        Math.round(messConfig.rebateRules.defaultMonthlyBaseFee * 0.55)
      );
    }
    if (plan === 'DINNER_ONLY') {
      return (
        messConfig.rebateRules.dinnerOnlyMonthlyBaseFee ??
        Math.round(messConfig.rebateRules.defaultMonthlyBaseFee * 0.55)
      );
    }
    return messConfig.rebateRules.defaultMonthlyBaseFee;
  };

  const generateStrongPassword = (): string => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
    const bytes = new Uint8Array(10);
    window.crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += chars[bytes[i] % chars.length];
    }
    setPassword(out);
    setShowAddPassword(true);
    return out;
  };

  const openAddModal = () => {
    setRole('MEMBER');
    setDietaryPreference('VEG');
    setMealPlanType('FULL_TIME');
    setName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setRoomOrHostel('');
    setMonthlyBaseFee(messConfig.rebateRules.defaultMonthlyBaseFee);
    setSendWelcomeEmail(true);
    setShowAddPassword(false);
    setModalError('');
    setTransferChallenge(null);
    setTransferOtp('');
    setShowAddModal(true);
  };

  // Edit Member modal state
  const [editTarget, setEditTarget] = useState<PublicUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoom, setEditRoom] = useState('');
  const [editDiet, setEditDiet] = useState<DietaryPreference>('VEG');
  const [editMealPlan, setEditMealPlan] = useState<MealPlanType>('FULL_TIME');
  const [editFee, setEditFee] = useState(0);
  const [editModalError, setEditModalError] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Remove Member modal state
  const [removeTarget, setRemoveTarget] = useState<PublicUser | null>(null);
  const [removeReason, setRemoveReason] = useState('');
  const [removeError, setRemoveError] = useState('');
  const [removing, setRemoving] = useState(false);

  const isAdmin = user.role === 'ADMIN';
  const pct =
    seatStats.subscriptionTier === 'FREE'
      ? Math.min(100, Math.round((seatStats.activeCount / seatStats.freeSeatLimit) * 100))
      : 100;

  const resignedCount =
    seatStats.resignedCount ?? members.filter((m) => m.role === 'MEMBER' && m.status === 'RESIGNED').length;
  const removedCount = seatStats.removedCount ?? removedMembers.length;

  const filteredRemoved = removedMembers.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.memberCode.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.phone.toLowerCase().includes(q) ||
      r.roomOrHostel.toLowerCase().includes(q) ||
      (r.removalReason || '').toLowerCase().includes(q)
    );
  });

  const filtered = members.filter((m) => {
    if (filter === 'REMOVED') return false;
    if (filter === 'STAFF' && m.role !== 'STAFF') return false;
    if (filter === 'ACTIVE' && (m.role !== 'MEMBER' || m.status !== 'ACTIVE')) return false;
    if (filter === 'ARCHIVED' && (m.role !== 'MEMBER' || m.status !== 'ARCHIVED')) return false;
    if (filter === 'RESIGNED' && (m.role !== 'MEMBER' || m.status !== 'RESIGNED')) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.memberCode.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.phone.toLowerCase().includes(q) ||
      m.roomOrHostel.toLowerCase().includes(q)
    );
  });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');
    setStatusMsg(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = password.trim();
    const safeFee = Number.isFinite(monthlyBaseFee) && monthlyBaseFee >= 0 ? Math.round(monthlyBaseFee) : 0;

    if (!trimmedName) {
      setModalError('Full name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setModalError('Please enter a valid email address.');
      return;
    }
    if (trimmedPassword.length < 8) {
      setModalError('Initial password must be at least 8 characters.');
      return;
    }

    const phoneCheck = normalizeAndValidateMobile(phone, false);
    if (!phoneCheck.valid) {
      setModalError(phoneCheck.error || 'Enter a valid 10-digit Indian or international mobile number.');
      return;
    }

    if (transferChallenge && !/^\d{6}$/.test(transferOtp.trim())) {
      setModalError('Enter the 6-digit Email OTP sent to verify transferring from the previous mess.');
      return;
    }

    setPhone(phoneCheck.formatted);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        requiresOtp?: boolean;
        email?: string;
        previousMessName?: string;
        message?: string;
        user?: PublicUser;
        transferredFromMessName?: string;
      }>('/api/members', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          phone: phoneCheck.formatted,
          password: trimmedPassword,
          role,
          dietaryPreference,
          mealPlanType: role === 'MEMBER' ? mealPlanType : 'FULL_TIME',
          roomOrHostel: roomOrHostel.trim(),
          monthlyBaseFee: role === 'MEMBER' ? safeFee : 0,
          sendWelcomeEmail,
          ...(transferChallenge ? { transferOtp: transferOtp.trim() } : {}),
        }),
      });

      if (res.requiresOtp) {
        setTransferChallenge({
          email: res.email || trimmedEmail,
          previousMessName: res.previousMessName || 'Previous Mess',
          message:
            res.message ||
            `Verification OTP sent to ${trimmedEmail}. Enter the 6-digit OTP to mark the previous mess status as RESIGNED and create this new account.`,
        });
        setTransferOtp('');
        return;
      }

      setShowAddModal(false);
      setModalError('');
      setTransferChallenge(null);
      setTransferOtp('');
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRoomOrHostel('');
      setMealPlanType('FULL_TIME');
      setMonthlyBaseFee(messConfig.rebateRules.defaultMonthlyBaseFee);
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: res.transferredFromMessName
          ? `${trimmedName} verified via Email OTP: previous membership in "${res.transferredFromMessName}" marked RESIGNED (data preserved), and new active pass created here.`
          : `${role === 'STAFF' ? 'Mess Staff' : 'Member'} added successfully.`,
      });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to create member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendTransferOtp = async () => {
    if (!transferChallenge) return;
    setModalError('');
    const phoneCheck = normalizeAndValidateMobile(phone, false);
    if (!phoneCheck.valid) {
      setModalError(phoneCheck.error || 'Enter a valid mobile number.');
      return;
    }
    setResendingOtp(true);
    try {
      const safeFee = Number.isFinite(monthlyBaseFee) && monthlyBaseFee >= 0 ? Math.round(monthlyBaseFee) : 0;
      const res = await apiFetch<{ message?: string; previousMessName?: string }>('/api/members', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: transferChallenge.email,
          phone: phoneCheck.formatted,
          password: password.trim(),
          role,
          dietaryPreference,
          mealPlanType: role === 'MEMBER' ? mealPlanType : 'FULL_TIME',
          roomOrHostel: roomOrHostel.trim(),
          monthlyBaseFee: role === 'MEMBER' ? safeFee : 0,
          sendWelcomeEmail,
          resendOtp: true,
        }),
      });
      setTransferChallenge((prev) =>
        prev
          ? {
              ...prev,
              message: res.message || `Fresh 6-digit OTP resent to ${prev.email}.`,
            }
          : prev
      );
      setTransferOtp('');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not resend OTP.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleToggleArchive = async (target: PublicUser) => {
    setStatusMsg(null);
    const nextStatus = target.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    try {
      await apiFetch(`/api/members/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `${target.name} ${nextStatus === 'ARCHIVED' ? 'archived (seat freed)' : 'reactivated'}.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update status.' });
    }
  };

  const openEditModal = (m: PublicUser) => {
    setEditTarget(m);
    setEditName(m.name);
    setEditPhone(formatMobileNumberInput(m.phone || ''));
    setEditRoom(m.roomOrHostel);
    setEditDiet(m.dietaryPreference);
    setEditMealPlan(m.mealPlanType || 'FULL_TIME');
    setEditFee(m.monthlyBaseFee);
    setEditModalError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const phoneCheck = normalizeAndValidateMobile(editPhone, false);
    if (!phoneCheck.valid) {
      setEditModalError(phoneCheck.error || 'Enter a valid 10-digit Indian or international mobile number.');
      return;
    }
    setEditPhone(phoneCheck.formatted);
    setEditSaving(true);
    setEditModalError('');
    setStatusMsg(null);
    try {
      await apiFetch(`/api/members/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          phone: phoneCheck.formatted,
          roomOrHostel: editRoom.trim(),
          dietaryPreference: editDiet,
          mealPlanType: editTarget.role === 'MEMBER' ? editMealPlan : undefined,
          monthlyBaseFee: editTarget.role === 'MEMBER' ? (Number.isFinite(editFee) ? Math.round(editFee) : 0) : undefined,
        }),
      });
      setEditTarget(null);
      await onRefresh();
      setStatusMsg({ type: 'ok', text: `Updated ${editName}'s profile & fee settings.` });
    } catch (err) {
      setEditModalError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setEditSaving(false);
    }
  };

  const openRemoveModal = (m: PublicUser) => {
    setRemoveTarget(m);
    setRemoveReason('');
    setRemoveError('');
  };

  const handleConfirmRemove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!removeTarget) return;
    setRemoving(true);
    setRemoveError('');
    setStatusMsg(null);
    try {
      await apiFetch(`/api/members/${removeTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: removeReason.trim() }),
      });
      const removedName = removeTarget.name;
      setRemoveTarget(null);
      setRemoveReason('');
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `${removedName} deleted from active mess & database connections. Previous records are preserved in the Removed (${removedMembers.length + 1}) tab.`,
      });
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : 'Failed to remove member.');
    } finally {
      setRemoving(false);
    }
  };

  const handleUpgradePro = async () => {
    setUpgrading(true);
    setStatusMsg(null);
    try {
      const { order, messName } = await apiFetch<{
        order: { id: string; amount: number; currency: string; keyId: string };
        messName: string;
      }>('/api/subscription/create-order', {
        method: 'POST',
        body: JSON.stringify({ planId: 'PRO', billingCycle: 'MONTHLY' }),
      });

      const loaded = await ensureRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        setStatusMsg({ type: 'err', text: 'Unable to load Razorpay Checkout script.' });
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: messName,
        description: 'Annix Pro Tier — Unlimited Active Members',
        order_id: order.id,
        prefill: {
          name: messConfig.name,
        },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiFetch('/api/subscription/verify', {
              method: 'POST',
              body: JSON.stringify({
                ...resp,
                planId: 'PRO',
                billingCycle: 'MONTHLY',
              }),
            });
            await onRefresh();
            setStatusMsg({ type: 'ok', text: 'Upgraded to Annix Pro! Unlimited active members unlocked.' });
          } catch (err) {
            setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Upgrade verification failed.' });
          }
        },
        theme: { color: '#0D9488' },
      });
      rzp.open();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Upgrade failed.' });
    } finally {
      setUpgrading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Seat Tier Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="shrink-0">Plan</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {seatStats.subscriptionPlanId === 'ENTERPRISE'
                  ? 'Campus Scale · ₹299/mo'
                  : seatStats.subscriptionPlanId === 'PRO'
                    ? 'Annix Pro · ₹99/mo'
                    : 'Free Starter · 30 Seats'}
              </span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {seatStats.activeCount}
              {seatStats.subscriptionTier === 'FREE' ? ` / ${seatStats.freeSeatLimit}` : ''} Active Seats
            </h2>
            {seatStats.subscriptionTier === 'FREE' && (
              <div className="w-full max-w-md pt-1">
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      seatStats.atLimit ? 'bg-rose-600' : seatStats.nearLimit ? 'bg-orange-500' : 'bg-[#1B5E3A]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {isAdmin && (
            <div
              className={`grid gap-2 w-full sm:w-auto sm:flex sm:items-center shrink-0 ${
                seatStats.subscriptionTier === 'FREE' ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {seatStats.subscriptionTier === 'FREE' && (
                <button
                  type="button"
                  disabled={upgrading}
                  onClick={() => (onNavigateSubscription ? onNavigateSubscription() : void handleUpgradePro())}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 px-3 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                  <span>{upgrading ? 'Opening...' : `Upgrade ${formatINR(messConfig.proPlanPriceInr)}/mo`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span>Add Member</span>
              </button>
            </div>
          )}
        </div>

        {seatStats.nearLimit && seatStats.subscriptionTier === 'FREE' && (
          <div className="mt-4 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {seatStats.atLimit
                ? 'Seat limit reached: adding or activating a 31st member is blocked until Pro upgrade or archiving an inactive member.'
                : `Soft warning: ${seatStats.activeCount} of 30 free seats used (${seatStats.remainingFreeSeats} remaining).`}
            </span>
          </div>
        )}
      </section>

      {statusMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-teal-200 dark:border-emerald-900/50 bg-teal-50 dark:bg-emerald-950/50 text-teal-900 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="flex-1 min-w-0 leading-relaxed">{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
            aria-label="Dismiss message"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Directory */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900">
          <div className="grid grid-cols-3 sm:inline-flex rounded-xl bg-[#F7FAF8] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden w-full lg:w-auto">
            {(['ACTIVE', 'ARCHIVED', 'RESIGNED', 'REMOVED', 'STAFF', 'ALL'] as const).map((tab, idx) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-2.5 sm:px-3.5 py-2 text-[11.5px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                    idx % 3 !== 0 ? 'border-l border-slate-200 dark:border-slate-700' : ''
                  } ${
                    idx >= 3 ? 'border-t sm:border-t-0 border-slate-200 dark:border-slate-700' : ''
                  } ${
                    idx > 0 && idx % 3 === 0 ? 'sm:border-l sm:border-slate-200 dark:sm:border-slate-700' : ''
                  } ${
                    active
                      ? 'bg-[#1B5E3A] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-emerald-50/70 dark:hover:bg-slate-700/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab === 'ACTIVE'
                    ? `Active (${seatStats.activeCount})`
                    : tab === 'ARCHIVED'
                      ? `Archived (${seatStats.archivedCount})`
                      : tab === 'RESIGNED'
                        ? `Resigned (${resignedCount})`
                        : tab === 'REMOVED'
                          ? `Removed (${removedCount})`
                          : tab === 'STAFF'
                            ? `Staff (${seatStats.staffCount})`
                            : 'All'}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, Pass ID, room..."
                className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7FAF8] dark:bg-slate-800 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (seatStats.subscriptionPlanId === 'FREE') {
                  setStatusMsg({
                    type: 'err',
                    text: 'Formatted Excel (.xlsx) directory exports require Annix Pro (₹99/mo) or Campus Scale (₹299/mo).',
                  });
                  return;
                }
                if (filter === 'REMOVED') {
                  void exportProfessionalExcel({
                    filename: 'annix_removed_members.xlsx',
                    messName: messConfig.name,
                    sheets: [
                      {
                        name: 'Removed Members',
                        title: 'Removed Members Historical Archive',
                        subtitle: `Preserved records: ${filteredRemoved.length}`,
                        columns: [
                          { header: 'Pass ID', key: 'memberCode', width: 12 },
                          { header: 'Full Name', key: 'name', width: 24 },
                          { header: 'Email', key: 'email', width: 28 },
                          { header: 'Phone', key: 'phone', width: 16 },
                          { header: 'Role', key: 'role', width: 12 },
                          { header: 'Present Days', key: 'presentDays', width: 14 },
                          { header: 'Total Paid', key: 'totalPaidInr', format: 'currency', sumTotal: true },
                          { header: 'Total Rebate', key: 'totalRebateInr', format: 'currency', sumTotal: true },
                          { header: 'Pending Dues', key: 'pendingDuesInr', format: 'currency', sumTotal: true },
                          { header: 'Joined Date', key: 'joinedAt', width: 14 },
                          { header: 'Removed Date', key: 'removedAt', width: 14 },
                          { header: 'Removed By', key: 'removedBy', width: 20 },
                          { header: 'Reason', key: 'reason', width: 24 },
                        ],
                        rows: filteredRemoved.map((r) => ({
                          memberCode: r.memberCode,
                          name: r.name,
                          email: r.email,
                          phone: r.phone || '—',
                          role: r.role,
                          presentDays: r.summary.totalPresentDays,
                          totalPaidInr: r.summary.totalPaidInr,
                          totalRebateInr: r.summary.totalRebateInr,
                          pendingDuesInr: r.summary.pendingDuesInr,
                          joinedAt: r.joinedAt.slice(0, 10),
                          removedAt: r.removedAt.slice(0, 10),
                          removedBy: r.removedBy,
                          reason: r.removalReason || '—',
                        })),
                      },
                    ],
                  });
                  return;
                }
                void exportProfessionalExcel({
                  filename: `annix_members_${filter.toLowerCase()}.xlsx`,
                  messName: messConfig.name,
                  sheets: [
                    {
                      name: 'Member Directory',
                      title: `Member & Staff Directory (${filter})`,
                      subtitle: `Active Seats: ${seatStats.activeCount}${
                        seatStats.subscriptionTier === 'FREE' ? ` / ${seatStats.freeSeatLimit}` : ''
                      }`,
                      columns: [
                        { header: 'Pass ID', key: 'memberCode', width: 12 },
                        { header: 'Full Name', key: 'name', width: 24 },
                        { header: 'Email', key: 'email', width: 28 },
                        { header: 'Phone', key: 'phone', width: 16 },
                        { header: 'Role', key: 'role', width: 12 },
                        { header: 'Meal Plan', key: 'mealPlan', width: 22 },
                        { header: 'Diet', key: 'diet', width: 12 },
                        { header: 'Room / Hostel', key: 'room', width: 16 },
                        { header: 'Monthly Base Fee', key: 'monthlyBaseFee', format: 'currency', sumTotal: true },
                        { header: 'Status', key: 'status', format: 'status', width: 12 },
                        { header: 'Joined Date', key: 'joinedAt', width: 14 },
                      ],
                      rows: filtered.map((m) => ({
                        memberCode: m.memberCode,
                        name: m.name,
                        email: m.email,
                        phone: m.phone || '—',
                        role: m.role,
                        mealPlan: m.role === 'MEMBER' ? formatMealPlanLabel(m.mealPlanType) : 'Staff',
                        diet: m.dietaryPreference,
                        room: m.roomOrHostel || '—',
                        monthlyBaseFee: m.role === 'MEMBER' ? m.monthlyBaseFee : 0,
                        status: m.status,
                        joinedAt: m.joinedAt.slice(0, 10),
                      })),
                    },
                  ],
                });
              }}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Export Excel</span>
              {seatStats.subscriptionPlanId === 'FREE' && (
                <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white">PRO</span>
              )}
            </button>
          </div>
        </div>

        {filter === 'REMOVED' ? (
          filteredRemoved.length === 0 ? (
            <div className="py-12 px-5 text-center space-y-2">
              <Users className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No removed members recorded yet.
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500 max-w-md mx-auto">
                When a member or staff member is removed from this mess, their login and database link are revoked while their historical attendance and billing totals are preserved here.
              </p>
            </div>
          ) : (
            <>
              <div className="annix-table-scroll">
                <table className="annix-excel-table text-left text-xs">
                  <thead>
                    <tr className="text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[110px]">Pass ID</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[230px]">Removed Member</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[190px]">Plan &amp; Room</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[220px]">Preserved History</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[190px]">Removed Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRemoved.map((r) => (
                      <tr key={`${r.id}-${r.removedAt}`} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300 annix-sticky-col">
                          {r.memberCode}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <span className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-display text-[11px] font-bold flex items-center justify-center shrink-0">
                              {r.name.slice(0, 1).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white">{r.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {r.email}
                                {r.phone ? ` · ${r.phone}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {r.role === 'STAFF' ? 'Staff' : `${r.dietaryPreference} · ${formatMealPlanLabel(r.mealPlanType)}`}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Room: {r.roomOrHostel || '—'} · Base {formatINR(r.monthlyBaseFee)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums">
                          <p className="font-mono font-semibold text-[#1B5E3A] dark:text-emerald-400">
                            {r.summary.totalPresentDays}d present · Paid {formatINR(r.summary.totalPaidInr)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            Rebate {formatINR(r.summary.totalRebateInr)} · Dues {formatINR(r.summary.pendingDuesInr)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-semibold text-rose-700 dark:text-rose-400">
                            Removed {formatShortDate(r.removedAt.slice(0, 10))}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            By {r.removedBy}
                            {r.removalReason ? ` · ${r.removalReason}` : ''}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                <span>
                  Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{filteredRemoved.length}</strong> removed records
                </span>
                <span className="font-mono text-[11px]">Locked header &amp; Pass ID</span>
              </div>
            </>
          )
        ) : filtered.length === 0 ? (
          <div className="py-12 px-5 text-center space-y-2">
            <Users className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">No records match this filter yet.</p>
            {isAdmin && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add First Member
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="annix-table-scroll">
              <table className="annix-excel-table text-left text-xs">
                <thead>
                  <tr className="text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[110px]">Pass ID</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[230px]">Name &amp; Contact</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[155px]">Role / Diet</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[110px]">Room</th>
                    <th className="py-2.5 px-4 font-semibold text-right min-w-[120px]">Monthly Fee</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[110px]">Status</th>
                    {isAdmin && <th className="py-2.5 px-4 text-right font-semibold min-w-[130px]">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => (
                    <tr key={m.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 annix-sticky-col">
                        {m.memberCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="h-7 w-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 font-display text-[11px] font-extrabold flex items-center justify-center shrink-0">
                            {m.name.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white">{m.name}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {m.email}
                              {m.phone ? ` · ${m.phone}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {m.role === 'STAFF' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                            <Shield className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" /> Staff
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="block font-semibold text-slate-900 dark:text-white">
                              {m.dietaryPreference}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              {formatMealPlanLabel(m.mealPlanType)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono">
                        {m.roomOrHostel || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {m.role === 'MEMBER' ? formatINR(m.monthlyBaseFee) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <span
                            className={`text-xs font-semibold ${
                              m.status === 'ACTIVE'
                                ? 'text-[#1B5E3A] dark:text-emerald-400'
                                : m.status === 'RESIGNED'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {m.status}
                          </span>
                          {m.status === 'RESIGNED' && (
                            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {m.resignedToMessName ? `Moved to ${m.resignedToMessName}` : 'Transferred'}
                            </p>
                          )}
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {m.status === 'RESIGNED' ? (
                              <span
                                title="Transferred via Email OTP (Read-Only)"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400"
                              >
                                <Lock className="h-3 w-3" /> Locked
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(m)}
                                  title="Edit member details"
                                  aria-label={`Edit ${m.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 hover:text-[#1B5E3A] hover:border-emerald-200 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleArchive(m)}
                                  title={m.status === 'ACTIVE' ? 'Archive member' : 'Reactivate member'}
                                  aria-label={m.status === 'ACTIVE' ? `Archive ${m.name}` : `Reactivate ${m.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                                >
                                  {m.status === 'ACTIVE' ? (
                                    <UserMinus className="h-3.5 w-3.5" />
                                  ) : (
                                    <ArchiveRestore className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openRemoveModal(m)}
                              title="Delete from mess & preserve history"
                              aria-label={`Delete ${m.name}`}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
              <span>
                Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{filtered.length}</strong> records ({filter.toLowerCase()})
              </span>
              <span className="font-mono text-[11px]">Locked header &amp; Pass ID</span>
            </div>
          </>
        )}
      </section>

      {/* Add Member / Staff Modal (Portaled to document.body for true full-viewport coverage) */}
      {showAddModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto"
            onClick={() => setShowAddModal(false)}
          >
            <div
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl my-auto"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Add Member or Mess Staff
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {messConfig.name} · Pass ID is generated automatically
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close member form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200"
              >
                <span className="flex-1 min-w-0 leading-relaxed">{modalError}</span>
                <button
                  type="button"
                  onClick={() => setModalError('')}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                  aria-label="Dismiss error"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {role === 'MEMBER' && seatStats.subscriptionTier === 'FREE' && seatStats.atLimit && (
              <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                Starter seat limit ({seatStats.activeCount}/{seatStats.freeSeatLimit}) reached. Archive an inactive member or upgrade to Annix Pro (₹99/mo) to add another active member.
              </div>
            )}

            {role === 'STAFF' && seatStats.subscriptionTier === 'FREE' && seatStats.staffCount >= 2 && (
              <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                Starter plan allows up to 2 active staff logins. Switch role to Member or upgrade to Annix Pro (₹99/mo).
              </div>
            )}

            <form onSubmit={handleCreateUser} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Account Role</label>
                  <select
                    value={role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setRole(nextRole);
                      setModalError('');
                      if (nextRole === 'MEMBER') {
                        setMonthlyBaseFee(getDefaultFeeForPlan(mealPlanType));
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="MEMBER">Member (Student / Diner)</option>
                    <option value="STAFF">Mess Staff / Counter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dietary Preference</label>
                  <select
                    value={dietaryPreference}
                    onChange={(e) => setDietaryPreference(e.target.value as DietaryPreference)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="VEG">Vegetarian</option>
                    <option value="NON_VEG">Non-Vegetarian</option>
                    <option value="JAIN">Jain</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Aarav Kulkarni"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email (Login Username)</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(transferChallenge)}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (transferChallenge) {
                        setTransferChallenge(null);
                        setTransferOtp('');
                      }
                    }}
                    placeholder="student@college.edu"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-65"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    value={phone}
                    onChange={(e) => setPhone(formatMobileNumberInput(e.target.value))}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room / Hostel</label>
                  <input
                    type="text"
                    value={roomOrHostel}
                    onChange={(e) => setRoomOrHostel(e.target.value)}
                    placeholder="e.g., A-102"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                {role === 'MEMBER' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Student Meal Timing Plan
                    </label>
                    <select
                      value={mealPlanType}
                      onChange={(e) => {
                        const next = e.target.value as MealPlanType;
                        setMealPlanType(next);
                        setMonthlyBaseFee(getDefaultFeeForPlan(next));
                      }}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="FULL_TIME">Full Time (Lunch + Dinner)</option>
                      <option value="LUNCH_ONLY">One Time — Only Lunch</option>
                      <option value="DINNER_ONLY">One Time — Only Dinner</option>
                    </select>
                  </div>
                )}
              </div>

              {role === 'MEMBER' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Base Fee (INR) · Auto-filled from Plan Rate
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={Number.isFinite(monthlyBaseFee) ? monthlyBaseFee : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMonthlyBaseFee(val === '' ? 0 : Math.max(0, Number(val) || 0));
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Initial Login Password (min 8 chars)
                  </label>
                  <button
                    type="button"
                    onClick={generateStrongPassword}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Auto-generate
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showAddPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-10 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAddPassword((prev) => !prev)}
                    aria-label={showAddPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1.5 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAddPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <span>
                  Email Pass ID, username &amp; password to member on registration
                </span>
                <input
                  type="checkbox"
                  checked={sendWelcomeEmail}
                  onChange={(e) => setSendWelcomeEmail(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
              </label>

              {transferChallenge && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/50 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Mail className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Email OTP Verification Required (Cross-Mess Transfer)
                      </p>
                      <p className="text-[11.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                        {transferChallenge.message}
                      </p>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 pt-0.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Previous mess (<strong>{transferChallenge.previousMessName}</strong>) stays untouched until OTP is verified, then marks{' '}
                          <strong>RESIGNED</strong> while keeping all past data.
                        </span>
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Enter 6-Digit Email OTP
                      </label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={resendingOtp}
                          onClick={() => void handleResendTransferOtp()}
                          className="text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          {resendingOtp ? 'Resending...' : 'Resend OTP'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTransferChallenge(null);
                            setTransferOtp('');
                            setModalError('');
                          }}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          Change Email
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={transferOtp}
                      onChange={(e) => setTransferOtp(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="6-digit OTP from email"
                      className="w-full rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-base font-bold tracking-[0.25em] text-slate-900 dark:text-white text-center"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? transferChallenge
                      ? 'Verifying OTP...'
                      : 'Checking & Creating...'
                    : transferChallenge
                      ? 'Verify OTP & Transfer Member'
                      : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Edit Member Modal (Portaled to document.body for true full-viewport coverage) */}
      {editTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto"
            onClick={() => setEditTarget(null)}
          >
            <div
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl my-auto"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-xs text-teal-700 dark:text-emerald-400 font-semibold">{editTarget.memberCode}</p>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Edit {editTarget.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editModalError && (
              <div
                role="alert"
                className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200"
              >
                <span className="flex-1 min-w-0 leading-relaxed">{editModalError}</span>
                <button
                  type="button"
                  onClick={() => setEditModalError('')}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                  aria-label="Dismiss error"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    value={editPhone}
                    onChange={(e) => setEditPhone(formatMobileNumberInput(e.target.value))}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room / Hostel</label>
                  <input
                    type="text"
                    value={editRoom}
                    onChange={(e) => setEditRoom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dietary Preference</label>
                  <select
                    value={editDiet}
                    onChange={(e) => setEditDiet(e.target.value as DietaryPreference)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="VEG">Vegetarian</option>
                    <option value="NON_VEG">Non-Vegetarian</option>
                    <option value="JAIN">Jain</option>
                  </select>
                </div>
                {editTarget.role === 'MEMBER' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Student Meal Timing Plan
                    </label>
                    <select
                      value={editMealPlan}
                      onChange={(e) => {
                        const next = e.target.value as MealPlanType;
                        setEditMealPlan(next);
                        setEditFee(getDefaultFeeForPlan(next));
                      }}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="FULL_TIME">Full Time (Lunch + Dinner)</option>
                      <option value="LUNCH_ONLY">One Time — Only Lunch</option>
                      <option value="DINNER_ONLY">One Time — Only Dinner</option>
                    </select>
                  </div>
                )}
              </div>

              {editTarget.role === 'MEMBER' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Monthly Base Fee (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={Number.isFinite(editFee) ? editFee : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditFee(val === '' ? 0 : Math.max(0, Number(val) || 0));
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Confirm Remove Member Modal */}
      {removeTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto"
            onClick={() => !removing && setRemoveTarget(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {removeTarget.memberCode} · {removeTarget.role}
                  </p>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    Delete &ldquo;{removeTarget.name}&rdquo;?
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={removing}
                  onClick={() => setRemoveTarget(null)}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                This immediately removes their active login, mess connection, and database user row so they can no longer access this workspace. All previous attendance, rebate, invoice, and payment history is safely preserved in this mess&apos;s <strong>Removed Members</strong> list.
              </p>

              {removeError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200"
                >
                  <span className="flex-1 min-w-0 leading-relaxed">{removeError}</span>
                  <button
                    type="button"
                    onClick={() => setRemoveError('')}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                    aria-label="Dismiss error"
                    title="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleConfirmRemove} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Removal Reason (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    value={removeReason}
                    onChange={(e) => setRemoveReason(e.target.value)}
                    placeholder="e.g., Left hostel, completed semester, duplicate account"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={removing}
                    onClick={() => setRemoveTarget(null)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={removing}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {removing ? 'Removing...' : 'Confirm Delete'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
