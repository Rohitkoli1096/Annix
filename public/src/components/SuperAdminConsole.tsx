import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  Copy,
  CreditCard,
  Crown,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Inbox,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Mail,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  Utensils,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatINR, formatShortDate, resolveApiUrl } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import { compressProfileImage } from '../lib/image.ts';
import { formatMobileNumberInput, normalizeAndValidateMobile } from '../lib/phone.ts';
import type {
  PublicUser,
  SubscriptionBillingCycle,
  SubscriptionPlanId,
  SuperAdminGlobalUser,
  SuperAdminMessDetailsResponse,
  SuperAdminMessSummary,
  SuperAdminOverviewResponse,
} from '../types.ts';
import { LoggedInDevicesPanel } from './ActionFeedbackMotion.tsx';
import { BrandMark } from './BrandMark.tsx';

type SuperTab = 'overview' | 'messes' | 'users' | 'billing' | 'inquiries' | 'more' | 'profile';
type InspectSubTab = 'overview' | 'members' | 'removed' | 'financials' | 'operations';

interface SuperAdminConsoleProps {
  user: PublicUser;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onUserUpdated?: (user: PublicUser) => void;
}

export const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({
  user,
  theme,
  onToggleTheme,
  onSignOut,
  onUserUpdated,
}) => {
  const [data, setData] = useState<SuperAdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<SuperTab>('overview');
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [showOversightNotice, setShowOversightNotice] = useState<boolean>(() => {
    try {
      return localStorage.getItem('annix_hide_oversight_notice') !== '1';
    } catch {
      return true;
    }
  });

  // Mess Filters & Search
  const [messQuery, setMessQuery] = useState('');
  const [messFilter, setMessFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'FREE' | 'PRO' | 'ENTERPRISE'>('ALL');

  // Users Directory Filters
  const [userQuery, setUserQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'ADMIN' | 'MEMBER' | 'STAFF'>('ALL');
  const [userMessFilter, setUserMessFilter] = useState<string>('ALL');

  // Inspect Mess Details Modal
  const [inspectMessId, setInspectMessId] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<SuperAdminMessDetailsResponse | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState('');
  const [inspectSubTab, setInspectSubTab] = useState<InspectSubTab>('overview');
  const [inspectMemberQuery, setInspectMemberQuery] = useState('');

  // Modals
  const [showCreateMess, setShowCreateMess] = useState(false);
  const [newMessName, setNewMessName] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPhone, setNewAdminPhone] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newMessPlan, setNewMessPlan] = useState<SubscriptionPlanId>('FREE');
  const [newSeatLimit, setNewSeatLimit] = useState(30);
  const [newBaseFee, setNewBaseFee] = useState(3600);
  const [newUpiId, setNewUpiId] = useState('');
  const [creatingMess, setCreatingMess] = useState(false);

  const [editingMess, setEditingMess] = useState<SuperAdminMessSummary | null>(null);
  const [editMessName, setEditMessName] = useState('');
  const [editMessStatus, setEditMessStatus] = useState<'ACTIVE' | 'SUSPENDED'>('ACTIVE');
  const [editMessPlan, setEditMessPlan] = useState<SubscriptionPlanId>('FREE');
  const [editMessCycle, setEditMessCycle] = useState<SubscriptionBillingCycle>('MONTHLY');
  const [editSeatLimit, setEditSeatLimit] = useState(30);
  const [editUpiId, setEditUpiId] = useState('');
  const [savingMess, setSavingMess] = useState(false);
  const [confirmDeleteMess, setConfirmDeleteMess] = useState<SuperAdminMessSummary | null>(null);

  const [editingUserEntry, setEditingUserEntry] = useState<SuperAdminGlobalUser | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserStatus, setEditUserStatus] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [editUserPassword, setEditUserPassword] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  const [confirmRemoveMember, setConfirmRemoveMember] = useState<{
    messId: string;
    messName: string;
    member: PublicUser;
  } | null>(null);
  const [removeMemberReason, setRemoveMemberReason] = useState('');
  const [removingMember, setRemovingMember] = useState(false);

  const [showAddOwner, setShowAddOwner] = useState(false);
  const [coOwnerName, setCoOwnerName] = useState('');
  const [coOwnerEmail, setCoOwnerEmail] = useState('');
  const [coOwnerPhone, setCoOwnerPhone] = useState('');
  const [coOwnerPassword, setCoOwnerPassword] = useState('');
  const [savingOwner, setSavingOwner] = useState(false);

  const [profName, setProfName] = useState(user.name);
  const [profPhone, setProfPhone] = useState(user.phone || '');
  const [profAvatarBase64, setProfAvatarBase64] = useState('');
  const [profClearAvatar, setProfClearAvatar] = useState(false);
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurPw, setShowCurPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [profSaving, setProfSaving] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  const openProfilePage = () => {
    setProfName(user.name);
    setProfPhone(user.phone || '');
    setProfAvatarBase64('');
    setProfClearAvatar(false);
    setCurPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setActiveTab('profile');
  };

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<SuperAdminOverviewResponse>('/api/super-admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load platform overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredMesses = useMemo(() => {
    if (!data) return [];
    const q = messQuery.trim().toLowerCase();
    return data.messes.filter((m) => {
      if (messFilter === 'ACTIVE' && m.status !== 'ACTIVE') return false;
      if (messFilter === 'SUSPENDED' && m.status !== 'SUSPENDED') return false;
      if (
        (messFilter === 'FREE' || messFilter === 'PRO' || messFilter === 'ENTERPRISE') &&
        m.subscriptionPlanId !== messFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.adminName.toLowerCase().includes(q) ||
        m.adminEmail.toLowerCase().includes(q)
      );
    });
  }, [data, messFilter, messQuery]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userQuery.trim().toLowerCase();
    return data.users.filter((entry) => {
      if (userRoleFilter !== 'ALL' && entry.user.role !== userRoleFilter) return false;
      if (userMessFilter !== 'ALL' && entry.messId !== userMessFilter) return false;
      if (!q) return true;
      return (
        entry.user.name.toLowerCase().includes(q) ||
        entry.user.email.toLowerCase().includes(q) ||
        entry.user.memberCode.toLowerCase().includes(q) ||
        entry.messName.toLowerCase().includes(q) ||
        (entry.user.phone || '').toLowerCase().includes(q)
      );
    });
  }, [data, userQuery, userRoleFilter, userMessFilter]);

  const openInspectMess = useCallback(async (messId: string, initialTab: InspectSubTab = 'overview') => {
    setInspectMessId(messId);
    setInspectSubTab(initialTab);
    setInspectMemberQuery('');
    setInspectError('');
    setInspectLoading(true);
    try {
      const res = await apiFetch<SuperAdminMessDetailsResponse>(
        `/api/super-admin/messes/${encodeURIComponent(messId)}/details`
      );
      setInspectData(res);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Could not load mess workspace details.');
    } finally {
      setInspectLoading(false);
    }
  }, []);

  const openEditMess = (m: SuperAdminMessSummary) => {
    setEditingMess(m);
    setEditMessName(m.name);
    setEditMessStatus(m.status);
    setEditMessPlan(m.subscriptionPlanId);
    setEditMessCycle(m.subscriptionBillingCycle || 'MONTHLY');
    setEditSeatLimit(m.freeSeatLimit || 30);
    setEditUpiId(m.upiId || '');
  };

  const handleCreateMess = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneCheck = normalizeAndValidateMobile(newAdminPhone, false);
    if (!phoneCheck.valid) {
      setNotice({ type: 'err', text: phoneCheck.error || 'Enter a valid admin mobile number.' });
      return;
    }
    setNewAdminPhone(phoneCheck.formatted);
    setCreatingMess(true);
    setNotice(null);
    try {
      await apiFetch('/api/super-admin/messes', {
        method: 'POST',
        body: JSON.stringify({
          messName: newMessName,
          adminName: newAdminName,
          adminEmail: newAdminEmail,
          adminPhone: phoneCheck.formatted,
          adminPassword: newAdminPassword,
          planId: newMessPlan,
          freeSeatLimit: Number(newSeatLimit) || 30,
          defaultMonthlyBaseFee: Number(newBaseFee) || 3600,
          upiId: newUpiId,
        }),
      });
      setShowCreateMess(false);
      setNewMessName('');
      setNewAdminName('');
      setNewAdminEmail('');
      setNewAdminPhone('');
      setNewAdminPassword('');
      setNewUpiId('');
      setNotice({ type: 'ok', text: `Mess "${newMessName.trim()}" created with Admin credentials.` });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create mess.' });
    } finally {
      setCreatingMess(false);
    }
  };

  const handleSaveMess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMess) return;
    setSavingMess(true);
    setNotice(null);
    try {
      await apiFetch(`/api/super-admin/messes/${editingMess.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editMessName,
          status: editMessStatus,
          subscriptionPlanId: editMessPlan,
          subscriptionBillingCycle: editMessCycle,
          freeSeatLimit: Number(editSeatLimit) || 30,
          upiId: editUpiId,
        }),
      });
      setEditingMess(null);
      setNotice({ type: 'ok', text: `Updated configuration for "${editMessName.trim()}".` });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update mess.' });
    } finally {
      setSavingMess(false);
    }
  };

  const handleQuickMessStatus = async (m: SuperAdminMessSummary) => {
    const nextStatus = m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyKey(`mess-status-${m.id}`);
    setNotice(null);
    try {
      await apiFetch(`/api/super-admin/messes/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice({
        type: 'ok',
        text: `${m.name} is now ${nextStatus === 'ACTIVE' ? 'Active' : 'Suspended'}.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not change status.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteMess = async () => {
    if (!confirmDeleteMess) return;
    const deletedId = confirmDeleteMess.id;
    const deletedName = confirmDeleteMess.name;
    setBusyKey(`mess-del-${deletedId}`);
    setNotice(null);
    try {
      await apiFetch(`/api/super-admin/messes/${deletedId}`, {
        method: 'DELETE',
      });
      setNotice({
        type: 'ok',
        text: `Deleted mess "${deletedName}" and removed all its members, ledgers, and records from the database.`,
      });
      setConfirmDeleteMess(null);
      if (inspectMessId === deletedId) {
        setInspectMessId(null);
        setInspectData(null);
      }
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete mess.' });
    } finally {
      setBusyKey(null);
    }
  };

  const openEditUser = (entry: SuperAdminGlobalUser) => {
    setEditingUserEntry(entry);
    setEditUserName(entry.user.name);
    setEditUserPhone(formatMobileNumberInput(entry.user.phone || ''));
    setEditUserStatus(entry.user.status === 'ACTIVE' ? 'ACTIVE' : 'ARCHIVED');
    setEditUserPassword('');
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUserEntry) return;
    const phoneCheck = normalizeAndValidateMobile(editUserPhone, false);
    if (!phoneCheck.valid) {
      setNotice({ type: 'err', text: phoneCheck.error || 'Enter a valid mobile number.' });
      return;
    }
    setEditUserPhone(phoneCheck.formatted);
    setSavingUser(true);
    setNotice(null);
    try {
      await apiFetch(`/api/super-admin/users/${editingUserEntry.user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editUserName,
          phone: phoneCheck.formatted,
          status: editUserStatus,
          newPassword: editUserPassword.trim() ? editUserPassword.trim() : undefined,
        }),
      });
      setEditingUserEntry(null);
      setNotice({ type: 'ok', text: `Updated account for ${editUserName.trim()}.` });
      await loadOverview();
      if (inspectMessId && inspectMessId === editingUserEntry.messId) {
        await openInspectMess(inspectMessId, inspectSubTab);
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not update account.' });
    } finally {
      setSavingUser(false);
    }
  };

  const handleConfirmRemoveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmRemoveMember) return;
    const { messId, messName, member } = confirmRemoveMember;
    setRemovingMember(true);
    setNotice(null);
    try {
      await apiFetch(
        `/api/super-admin/messes/${encodeURIComponent(messId)}/members/${encodeURIComponent(member.id)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ reason: removeMemberReason.trim() }),
        }
      );
      setConfirmRemoveMember(null);
      setRemoveMemberReason('');
      setNotice({
        type: 'ok',
        text: `Deleted ${member.name} from "${messName}" & database users. Preserved summary kept in that mess's Removed Members archive.`,
      });
      await loadOverview();
      if (inspectMessId === messId) {
        await openInspectMess(messId, 'removed');
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove member from mess.' });
    } finally {
      setRemovingMember(false);
    }
  };

  const handleAddOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneCheck = normalizeAndValidateMobile(coOwnerPhone, false);
    if (!phoneCheck.valid) {
      setNotice({ type: 'err', text: phoneCheck.error || 'Enter a valid co-owner mobile number.' });
      return;
    }
    setCoOwnerPhone(phoneCheck.formatted);
    setSavingOwner(true);
    setNotice(null);
    try {
      await apiFetch('/api/super-admin/owners', {
        method: 'POST',
        body: JSON.stringify({
          name: coOwnerName,
          email: coOwnerEmail,
          phone: phoneCheck.formatted,
          password: coOwnerPassword,
        }),
      });
      setShowAddOwner(false);
      setCoOwnerName('');
      setCoOwnerEmail('');
      setCoOwnerPhone('');
      setCoOwnerPassword('');
      setNotice({ type: 'ok', text: 'Website Co-Owner account created.' });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not add co-owner.' });
    } finally {
      setSavingOwner(false);
    }
  };

  const handleToggleOwnerStatus = async (owner: PublicUser) => {
    const nextStatus = owner.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    setBusyKey(`owner-${owner.id}`);
    setNotice(null);
    try {
      await apiFetch(`/api/super-admin/owners/${owner.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice({ type: 'ok', text: `${owner.name} marked as ${nextStatus}.` });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not update co-owner.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleVerifySubOrder = async (messId: string, orderId: string, action: 'APPROVE' | 'REJECT') => {
    setBusyKey(`sub-${orderId}`);
    setNotice(null);
    try {
      await apiFetch(`/api/subscription/orders/${orderId}/verify`, {
        method: 'PATCH',
        headers: { 'X-Mess-Id': messId },
        body: JSON.stringify({ action }),
      });
      setNotice({
        type: 'ok',
        text: `Subscription order ${action === 'APPROVE' ? 'activated' : 'rejected'}.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Order review failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    setBusyKey(`inq-${id}`);
    setNotice(null);
    try {
      await apiFetch(`/api/super-admin/inquiries/${id}`, { method: 'DELETE' });
      setNotice({ type: 'ok', text: 'Inquiry removed.' });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete inquiry.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleProfilePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressProfileImage(file);
      setProfAvatarBase64(compressed);
      setProfClearAvatar(false);
      setNotice(null);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Invalid profile image.' });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneCheck = normalizeAndValidateMobile(profPhone, false);
    if (!phoneCheck.valid) {
      setNotice({ type: 'err', text: phoneCheck.error || 'Enter a valid mobile number.' });
      return;
    }
    setProfPhone(phoneCheck.formatted);
    setProfSaving(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profName,
          phone: phoneCheck.formatted,
          avatarBase64: profAvatarBase64 || undefined,
          clearAvatar: profClearAvatar || undefined,
        }),
      });
      onUserUpdated?.(res.user);
      setProfAvatarBase64('');
      setProfClearAvatar(false);
      setNotice({ type: 'ok', text: 'Owner profile saved and synced across platform.' });
      await loadOverview();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save profile.' });
    } finally {
      setProfSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmPassword && newPassword !== confirmPassword) {
      setNotice({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setPwSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPassword, newPassword }),
      });
      setCurPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ type: 'ok', text: 'Owner password updated securely.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update password.' });
    } finally {
      setPwSaving(false);
    }
  };

  const handleCopySubscribers = () => {
    if (!data?.newsletterSubscribers.length) return;
    const list = data.newsletterSubscribers.map((s) => s.email).join(', ');
    void navigator.clipboard?.writeText(list);
    setNotice({ type: 'ok', text: `Copied ${data.newsletterSubscribers.length} subscriber email(s).` });
  };

  const handleExportPlatformReport = async () => {
    if (!data) return;
    try {
      await exportProfessionalExcel({
        filename: `annix_platform_report_${data.todayIST || 'live'}.xlsx`,
        messName: 'Annix Platform Owner Report',
        sheets: [
          {
            name: 'All Messes',
            title: 'Annix Multi-Mess Platform Summary',
            subtitle: `Month: ${data.currentMonthIST} · Total Messes: ${data.messes.length}`,
            columns: [
              { header: 'Mess ID', key: 'id', width: 18 },
              { header: 'Mess Name', key: 'name', width: 26 },
              { header: 'Plan', key: 'plan', width: 14 },
              { header: 'Status', key: 'status', width: 12 },
              { header: 'Admin', key: 'adminName', width: 20 },
              { header: 'Active Members', key: 'activeMembers', width: 14, sumTotal: true },
              { header: 'Removed History', key: 'removedMembers', width: 14, sumTotal: true },
              { header: 'Staff', key: 'staffCount', width: 10, sumTotal: true },
              { header: 'Collected', key: 'monthlyCollectedInr', format: 'currency', sumTotal: true },
              { header: 'Pending Dues', key: 'monthlyPendingDuesInr', format: 'currency', sumTotal: true },
              { header: 'Expenses', key: 'monthlyExpensesInr', format: 'currency', sumTotal: true },
            ],
            rows: data.messes.map((m) => ({
              id: m.id,
              name: m.name,
              plan: m.subscriptionPlanId,
              status: m.status,
              adminName: m.adminName,
              activeMembers: m.activeMembers,
              removedMembers: m.removedMembersCount ?? 0,
              staffCount: m.staffCount,
              monthlyCollectedInr: m.monthlyCollectedInr,
              monthlyPendingDuesInr: m.monthlyPendingDuesInr,
              monthlyExpensesInr: m.monthlyExpensesInr,
            })),
          },
          {
            name: 'Mess Directory',
            title: 'Active Platform Accounts Directory',
            subtitle: `Total Accounts: ${data.users.length}`,
            columns: [
              { header: 'Mess Name', key: 'messName', width: 24 },
              { header: 'Pass ID', key: 'memberCode', width: 14 },
              { header: 'Name', key: 'name', width: 22 },
              { header: 'Email', key: 'email', width: 28 },
              { header: 'Phone', key: 'phone', width: 16 },
              { header: 'Role', key: 'role', width: 12 },
              { header: 'Status', key: 'status', width: 12 },
            ],
            rows: data.users.map((entry) => ({
              messName: entry.messName,
              memberCode: entry.user.memberCode,
              name: entry.user.name,
              email: entry.user.email,
              phone: entry.user.phone || '—',
              role: entry.user.role,
              status: entry.user.status,
            })),
          },
        ],
      });
      setNotice({ type: 'ok', text: 'Platform report (.xlsx) downloaded.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to export report.' });
    }
  };

  const totals = data?.platformTotals;
  const actionCount = (totals?.pendingSubOrders || 0) + (totals?.totalInquiries || 0);

  const tabs: Array<{ id: SuperTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Platform Overview', icon: Crown },
    { id: 'messes', label: `All Messes (${totals?.totalMesses ?? 0})`, icon: Building2 },
    { id: 'users', label: `Mess Directory (${data?.users.length ?? 0})`, icon: Users },
    { id: 'billing', label: `Plans & GST Orders`, icon: CreditCard },
    { id: 'inquiries', label: `Leads (${totals?.totalInquiries ?? 0})`, icon: Inbox },
    { id: 'more', label: 'More Features', icon: LayoutGrid },
    { id: 'profile', label: 'Owner Profile', icon: UserIcon },
  ];

  const mobileBottomTabs: Array<{
    id: SuperTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: Crown },
    { id: 'messes', label: 'Messes', icon: Building2 },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'billing', label: 'Billing', icon: CreditCard, badge: totals?.pendingSubOrders || undefined },
    { id: 'more', label: 'More', icon: LayoutGrid, badge: totals?.totalInquiries || undefined },
  ];

  const activeTabMeta = tabs.find((t) => t.id === activeTab) || tabs[0];
  const sq = sidebarQuery.trim().toLowerCase();
  const sidebarGroups: Array<{ label: string; items: typeof tabs }> = [
    { label: 'Overview', items: tabs.filter((t) => t.id === 'overview') },
    { label: 'Workspaces & Directory', items: tabs.filter((t) => t.id === 'messes' || t.id === 'users') },
    { label: 'Revenue & Leads', items: tabs.filter((t) => t.id === 'billing' || t.id === 'inquiries') },
    { label: 'Account & Tools', items: tabs.filter((t) => t.id === 'profile' || t.id === 'more') },
  ]
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => !sq || item.label.toLowerCase().includes(sq)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="min-h-screen lg:h-dvh lg:overflow-hidden bg-[#F7FAF8] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Fixed-Size Desktop Sidebar (MonitorHR structure in Annix theme) */}
      {!sidebarHidden && (
        <aside className="hidden lg:flex lg:w-64 shrink-0 lg:h-full lg:flex-col border-r border-emerald-950/10 dark:border-slate-800 bg-white dark:bg-slate-900 z-30">
          <div className="h-14 px-5 flex items-center justify-between border-b border-emerald-950/10 dark:border-slate-800 shrink-0">
            <BrandMark size="md" variant={theme === 'dark' ? 'inverted' : 'default'} showTagline={false} />
            <button
              type="button"
              onClick={() => setSidebarHidden(true)}
              className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              title="Hide sidebar"
              aria-label="Hide sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          <div className="px-4 py-3 border-b border-emerald-950/10 dark:border-slate-800 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50/70 dark:bg-slate-800/80 border border-emerald-900/10 dark:border-slate-700 px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#1B5E3A] dark:text-emerald-400 truncate flex items-center gap-1.5">
                  <Crown className="h-3.5 w-3.5 text-[#F96E2A] shrink-0" />
                  <span className="truncate">Website Owner</span>
                </p>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                  Multi-Mess Platform
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateMess(true)}
                className="min-h-[28px] inline-flex items-center gap-1 rounded-lg bg-[#F96E2A] px-2.5 text-[11px] font-bold text-white hover:bg-[#e55d1b] cursor-pointer shrink-0"
                title="Create new mess"
              >
                <Plus className="h-3 w-3" />
                <span>Mess</span>
              </button>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={sidebarQuery}
                onChange={(e) => setSidebarQuery(e.target.value)}
                placeholder="Search menu..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7FAF8] dark:bg-slate-800/70 pl-8 pr-7 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1B5E3A] focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
              {sidebarQuery && (
                <button
                  type="button"
                  onClick={() => setSidebarQuery('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Clear menu search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <nav aria-label="Super Admin Navigation" className="flex-1 min-h-0 px-3 py-3 overflow-y-auto mm-thin-scroll space-y-4">
            {sidebarGroups.length === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-400">No menu sections match.</p>
            ) : (
              sidebarGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {group.label}
                  </p>
                  {group.items.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1B5E3A] text-white font-semibold shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-[#F1F8F4] dark:hover:bg-slate-800 hover:text-[#1B5E3A] dark:hover:text-emerald-300'
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`} />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </nav>

          <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={openProfilePage}
                className={`min-w-0 flex-1 flex items-center gap-2.5 text-left rounded-lg px-2 py-1.5 transition-colors cursor-pointer ${
                  activeTab === 'profile'
                    ? 'bg-emerald-50 dark:bg-slate-800'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {user.avatarUrl ? (
                  <img
                    src={resolveApiUrl(user.avatarUrl)}
                    alt={user.name}
                    className="h-8 w-8 rounded-full object-cover border border-emerald-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <span className="h-8 w-8 rounded-full bg-[#1B5E3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Website Owner</p>
                </div>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 cursor-pointer"
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
            <p className="text-center text-[10px] font-medium text-slate-400 dark:text-slate-500">
              Handcrafted by Rohit Koli
            </p>
          </div>
        </aside>
      )}

      {/* Right Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-hidden">
        {/* Top Platform Owner Header */}
        <header className="shrink-0 sticky top-0 z-30 border-b border-emerald-950/10 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pt-safe">
          <div className="px-3.5 sm:px-4 lg:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarHidden((prev) => !prev)}
                className="hidden lg:inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer shrink-0"
                title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
                aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
              >
                {sidebarHidden ? (
                  <>
                    <PanelLeftOpen className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                    <span>Menu</span>
                  </>
                ) : (
                  <PanelLeftClose className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                )}
              </button>

              <span className={`${sidebarHidden ? 'inline-flex' : 'lg:hidden'} shrink-0`}>
                <BrandMark size="sm" variant={theme === 'dark' ? 'inverted' : 'default'} showTagline={false} />
              </span>

              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                  <span className="hidden sm:inline text-slate-400 dark:text-slate-500">Dashboard</span>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-600">&rsaquo;</span>
                  <span className="font-bold text-[#1B5E3A] dark:text-emerald-400 truncate">
                    {activeTabMeta.label}
                  </span>
                </p>
                <p className="text-[10.5px] sm:text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  Multi-Mess Control · {data?.currentMonthIST || 'Live'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateMess(true)}
                className="min-h-[34px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#F96E2A] px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-white hover:bg-[#e55d1b] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="sm:hidden">Mess</span>
                <span className="hidden sm:inline">New Mess</span>
              </button>

              <button
                type="button"
                onClick={() => void loadOverview()}
                disabled={loading}
                aria-label="Refresh platform data"
                className="min-h-[34px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle color theme"
                className="min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={openProfilePage}
                aria-label="Open Owner Profile"
                className={`inline-flex min-h-[34px] sm:min-h-[36px] items-center gap-2 rounded-lg border px-2 sm:px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'profile'
                    ? 'border-[#1B5E3A] bg-emerald-50 dark:bg-emerald-950/40 text-[#1B5E3A] dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {user.avatarUrl ? (
                  <img
                    src={resolveApiUrl(user.avatarUrl)}
                    alt={user.name}
                    className="h-6 w-6 rounded-full object-cover border border-emerald-200 dark:border-slate-600 shrink-0"
                  />
                ) : (
                  <span className="h-6 w-6 rounded-full bg-[#1B5E3A] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden md:inline max-w-[120px] truncate">{user.name}</span>
              </button>

              {(sidebarHidden || typeof window === 'undefined') && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="hidden lg:inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>

          {/* Compact Desktop Sub-Nav when sidebar collapsed & tablet nav */}
          <nav
            aria-label="Compact Super Admin Navigation"
            className={`${
              sidebarHidden ? 'hidden md:block' : 'hidden md:block lg:hidden'
            } border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900`}
          >
            <div className="px-4 lg:px-6 flex items-center gap-1.5 overflow-x-auto py-2">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[34px] inline-flex items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1B5E3A] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-[#F1F8F4] dark:hover:bg-slate-800 hover:text-[#1B5E3A] dark:hover:text-emerald-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </header>

        <main className="flex-1 min-h-0 lg:overflow-y-auto mm-thin-scroll w-full px-3.5 sm:px-4 lg:px-6 pt-5 pb-24 lg:py-6">
          <div className="max-w-[1440px] w-full mx-auto space-y-5 md:space-y-6">
        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-800 dark:text-rose-200"
          >
            <span className="flex-1 min-w-0 leading-relaxed">{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
              aria-label="Dismiss error"
              title="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {notice && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
              notice.type === 'ok'
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 sm:h-28 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : data && totals ? (
          <>
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Full Platform Oversight Notice */}
                {showOversightNotice && (
                  <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 px-4 py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-3">
                      <ShieldCheck className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-bold text-[#1B5E3A] dark:text-emerald-300">Full Platform Governance &amp; Per-Mess Inspection:</span>{' '}
                        Website Owner can inspect every registered mess&apos;s active &amp; removed members, operational schedules, expenses, invoices, and support tickets, manage subscription tiers, or permanently delete a mess workspace and all its database records.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowOversightNotice(false);
                        try {
                          localStorage.setItem('annix_hide_oversight_notice', '1');
                        } catch {
                          // Ignore storage unavailability
                        }
                      }}
                      className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-emerald-800/70 dark:text-emerald-300/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 hover:text-emerald-950 dark:hover:text-white shrink-0 cursor-pointer transition-colors"
                      aria-label="Remove platform governance notice"
                      title="Remove notice"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </section>
                )}

                {/* KPI Cards */}
                <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                  <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold truncate">Messes</span>
                      <Building2 className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
                    </div>
                    <p className="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {totals.totalMesses}
                    </p>
                    <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-snug truncate">
                      {totals.activeMesses} active · {totals.proOrCampusMesses} paid
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold truncate">Active Seats</span>
                      <Users className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
                    </div>
                    <p className="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {totals.totalActiveMembers}
                    </p>
                    <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-snug truncate">
                      {totals.totalAdmins} admins · {totals.totalStaff} staff
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold truncate">Collected</span>
                      <CreditCard className="h-4 w-4 text-[#F96E2A] shrink-0" />
                    </div>
                    <p className="font-mono text-xl sm:text-2xl font-extrabold text-[#1B5E3A] dark:text-emerald-400 tabular-nums truncate">
                      {formatINR(totals.totalMonthlyCollectedInr)}
                    </p>
                    <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-snug truncate">
                      Dues: {formatINR(totals.totalPendingDuesInr)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold truncate">Meals Today</span>
                      <Utensils className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
                    </div>
                    <p className="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {totals.todayMealsServed}
                    </p>
                    <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-snug truncate">
                      {actionCount} queue · {totals.pendingSubOrders} plan review(s)
                    </p>
                  </div>
                </section>

                {/* Pending Queue Callout */}
                {(totals.pendingSubOrders > 0 || totals.totalInquiries > 0) && (
                  <section className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <AlertTriangle className="h-5 w-5 text-[#F96E2A] shrink-0" />
                      <div className="text-xs">
                        <p className="font-bold text-slate-900 dark:text-white">Platform Review Queue</p>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                          {totals.pendingSubOrders} subscription order(s) awaiting review · {totals.totalInquiries} onboarding lead(s)
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {totals.pendingSubOrders > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('billing')}
                          className="min-h-[34px] rounded-lg bg-[#1B5E3A] px-3 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer whitespace-nowrap"
                        >
                          Review Plan Orders
                        </button>
                      )}
                      {totals.totalInquiries > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('inquiries')}
                          className="min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          View Leads
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {/* All Messes Directory Summary */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                        Registered Mess Workspaces
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Manage workspace plan tiers, seat allocations, active status, and Mess Admin provisioning.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('messes')}
                      className="text-xs font-bold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Manage all messes →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {data.messes.map((m) => (
                      <article
                        key={m.id}
                        className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 hover:border-[#1B5E3A]/40 transition-colors"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                  {m.name}
                                </h3>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                {m.adminName} · {m.adminEmail || 'No admin assigned'}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                m.status === 'ACTIVE' ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-rose-600'
                              }`}
                            >
                              {m.status === 'ACTIVE' ? 'Active' : 'Suspended'} · {m.subscriptionPlanId}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F7FAF8] dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 p-3 text-center">
                            <div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">Members</p>
                              <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                                {m.activeMembers}
                                {m.subscriptionPlanId === 'FREE' ? `/${m.freeSeatLimit}` : ''}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">Collected</p>
                              <p className="font-mono text-xs font-bold text-[#1B5E3A] dark:text-emerald-400 tabular-nums mt-0.5">
                                {formatINR(m.monthlyCollectedInr)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">Meals Today</p>
                              <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                                {m.todayMealsServed}/{m.todayMealsCapacity}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => void openInspectMess(m.id)}
                              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 cursor-pointer whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                              <span>Inspect</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMess(m)}
                              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#1B5E3A] px-2.5 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 className="h-3.5 w-3.5 shrink-0" />
                              <span>Plan</span>
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyKey === `mess-status-${m.id}`}
                              onClick={() => void handleQuickMessStatus(m)}
                              title={m.status === 'ACTIVE' ? 'Suspend mess' : 'Activate mess'}
                              aria-label={m.status === 'ACTIVE' ? 'Suspend mess' : 'Activate mess'}
                              className="h-[34px] w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {m.status === 'ACTIVE' ? (
                                <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                              ) : (
                                <PlayCircle className="h-3.5 w-3.5 text-[#1B5E3A]" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMess(m)}
                              title="Delete mess workspace & all database records"
                              aria-label="Delete mess workspace"
                              className="h-[34px] w-[34px] flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* ALL MESSES TAB */}
            {activeTab === 'messes' && (
              <div className="space-y-4">
                <div className="md:hidden space-y-2.5">
                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={messQuery}
                      onChange={(e) => setMessQuery(e.target.value)}
                      placeholder="Search mess name, ID, or admin..."
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['ALL', 'ACTIVE', 'SUSPENDED', 'FREE', 'PRO', 'ENTERPRISE'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setMessFilter(f)}
                        className={`min-h-[34px] rounded-lg px-2 text-[11px] font-semibold text-center transition-colors cursor-pointer whitespace-nowrap ${
                          messFilter === f
                            ? 'bg-[#1B5E3A] text-white'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mobile-Native Mess Workspace Cards */}
                <div className="md:hidden space-y-3">
                  {filteredMesses.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-10 text-center text-xs text-slate-500">
                      No messes match your current filter.
                    </div>
                  ) : (
                    filteredMesses.map((m) => (
                      <article
                        key={m.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white truncate">
                              {m.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Admin: {m.adminName} · {m.adminEmail || '—'}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              m.status === 'ACTIVE' ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-rose-600'
                            }`}
                          >
                            {m.status} · {m.subscriptionPlanId}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F7FAF8] dark:bg-slate-800/70 p-2.5 text-center text-[11px]">
                          <div>
                            <p className="text-slate-400">Active</p>
                            <p className="font-mono font-bold text-slate-900 dark:text-white">
                              {m.activeMembers}/{m.subscriptionPlanId === 'FREE' ? m.freeSeatLimit : '∞'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400">Removed</p>
                            <p className="font-mono font-bold text-slate-900 dark:text-white">
                              {m.removedMembersCount ?? 0}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400">Collected</p>
                            <p className="font-mono font-bold text-[#1B5E3A] dark:text-emerald-400">
                              {formatINR(m.monthlyCollectedInr)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void openInspectMess(m.id)}
                            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-3 text-xs font-bold text-[#1B5E3A] dark:text-emerald-300 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" /> Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditMess(m)}
                            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B5E3A] px-3 text-xs font-bold text-white cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Plan
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `mess-status-${m.id}`}
                            onClick={() => void handleQuickMessStatus(m)}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                            aria-label={m.status === 'ACTIVE' ? 'Suspend mess' : 'Activate mess'}
                          >
                            {m.status === 'ACTIVE' ? (
                              <PauseCircle className="h-4 w-4 text-amber-600" />
                            ) : (
                              <PlayCircle className="h-4 w-4 text-[#1B5E3A]" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMess(m)}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 cursor-pointer"
                            aria-label="Delete mess workspace"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </article>
                    ))
                  )}
                </div>

                {/* Desktop Mess Table — Unified MonitorHR Toolbar + Excel Locked Headers */}
                <section className="hidden md:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900">
                    <div className="relative flex-1 min-w-[260px] max-w-md">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={messQuery}
                        onChange={(e) => setMessQuery(e.target.value)}
                        placeholder="Search mess name, ID, admin name or email..."
                        className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7FAF8] dark:bg-slate-800 pl-9 pr-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#1B5E3A]"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['ALL', 'ACTIVE', 'SUSPENDED', 'FREE', 'PRO', 'ENTERPRISE'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setMessFilter(f)}
                          className={`min-h-[32px] rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            messFilter === f
                              ? 'bg-[#1B5E3A] text-white'
                              : 'bg-[#F7FAF8] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-emerald-50/60'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="annix-table-scroll border-t border-slate-200 dark:border-slate-800">
                    <table className="annix-excel-table text-left text-xs">
                      <thead>
                        <tr className="text-slate-600 dark:text-slate-300">
                          <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[240px]">Mess Workspace</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[190px]">Primary Admin</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[190px]">Plan &amp; Seats</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[200px]">Monthly Ledger</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[110px]">Status</th>
                          <th className="py-2.5 px-4 font-semibold text-right min-w-[220px]">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMesses.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-slate-500">
                              No messes match your current filter.
                            </td>
                          </tr>
                        ) : (
                          filteredMesses.map((m) => (
                            <tr key={m.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                              <td className="py-3 px-4 annix-sticky-col">
                                <div className="flex items-center gap-2.5">
                                  <span className="h-8 w-8 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 font-display text-xs font-extrabold flex items-center justify-center shrink-0 border border-emerald-200/80 dark:border-emerald-900">
                                    {m.name.slice(0, 1).toUpperCase()}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-900 dark:text-white truncate max-w-[180px]">
                                      {m.name}
                                    </p>
                                    <p className="font-mono text-[10.5px] text-slate-400 truncate max-w-[180px]">{m.id}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-slate-800 dark:text-slate-200">{m.adminName}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">{m.adminEmail || '—'}</p>
                              </td>
                              <td className="py-3 px-4 tabular-nums">
                                <p className="font-semibold text-slate-900 dark:text-white">{m.subscriptionPlanId}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {m.activeMembers} / {m.subscriptionPlanId === 'FREE' ? m.freeSeatLimit : '∞'} seats · {m.staffCount} staff · {m.removedMembersCount ?? 0} removed
                                </p>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums">
                                <p className="font-semibold text-[#1B5E3A] dark:text-emerald-400">
                                  +{formatINR(m.monthlyCollectedInr)}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Due {formatINR(m.monthlyPendingDuesInr)} · Exp {formatINR(m.monthlyExpensesInr)}
                                </p>
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`font-semibold ${
                                    m.status === 'ACTIVE'
                                      ? 'text-[#1B5E3A] dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {m.status}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void openInspectMess(m.id)}
                                    title="Inspect mess workspace details"
                                    aria-label="Inspect mess workspace details"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-[#1B5E3A] dark:text-emerald-300 hover:bg-emerald-100/80 cursor-pointer"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditMess(m)}
                                    title="Edit mess plan & settings"
                                    aria-label="Edit mess plan & settings"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyKey === `mess-status-${m.id}`}
                                    onClick={() => void handleQuickMessStatus(m)}
                                    title={m.status === 'ACTIVE' ? 'Suspend mess' : 'Reactivate mess'}
                                    aria-label={m.status === 'ACTIVE' ? 'Suspend mess' : 'Reactivate mess'}
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    {m.status === 'ACTIVE' ? (
                                      <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                                    ) : (
                                      <PlayCircle className="h-3.5 w-3.5 text-[#1B5E3A]" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMess(m)}
                                    title="Delete mess workspace & all database records"
                                    aria-label="Delete mess workspace"
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                    <span>
                      Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{filteredMesses.length}</strong> of{' '}
                      <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{data.messes.length}</strong> mess workspaces
                    </span>
                    <span className="font-mono text-[11px]">Locked header &amp; workspace column</span>
                  </div>
                </section>
              </div>
            )}

            {/* USERS & ADMINS TAB */}
            {activeTab === 'users' && (
              <div className="space-y-6">
                {/* Co-Owners / Super Admins */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                        Website Owners &amp; Co-Admins ({data.superAdmins.length})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Accounts with full platform-wide Super Admin privileges across all messes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddOwner(true)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3.5 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer whitespace-nowrap"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Co-Owner
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {data.superAdmins.map((owner) => (
                      <div
                        key={owner.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/60 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {owner.name} {owner.id === user.id ? '(You)' : ''}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{owner.email}</p>
                          <p className="font-mono text-[10px] text-slate-400 mt-0.5">
                            {owner.memberCode} · {owner.status}
                          </p>
                        </div>
                        {owner.id !== user.id && (
                          <button
                            type="button"
                            disabled={busyKey === `owner-${owner.id}`}
                            onClick={() => void handleToggleOwnerStatus(owner)}
                            className="min-h-[30px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                          >
                            {owner.status === 'ACTIVE' ? 'Archive' : 'Activate'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Per-Mess Users, Staff & Members Directory */}
                <section className="space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                        Mess Members, Staff &amp; Admins ({filteredUsers.length})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Filter accounts across any registered mess workspace.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-center gap-2 w-full lg:w-auto">
                      <select
                        value={userMessFilter}
                        onChange={(e) => setUserMessFilter(e.target.value)}
                        className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white w-full lg:w-44"
                      >
                        <option value="ALL">All Messes ({data.messes.length})</option>
                        {data.messes.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-4 sm:inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 w-full lg:w-auto">
                        {(['ALL', 'ADMIN', 'MEMBER', 'STAFF'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setUserRoleFilter(r)}
                            className={`min-h-[32px] rounded-lg px-2 text-[11px] font-semibold text-center whitespace-nowrap cursor-pointer ${
                              userRoleFilter === r
                                ? 'bg-[#1B5E3A] text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <div className="relative sm:col-span-2 lg:w-56">
                        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={userQuery}
                          onChange={(e) => setUserQuery(e.target.value)}
                          placeholder="Search name, email, code..."
                          className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Mobile Card List for Directory */}
                  <div className="md:hidden space-y-2.5">
                    {filteredUsers.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8 text-center text-xs text-slate-500">
                        No users match your search.
                      </div>
                    ) : (
                      filteredUsers.slice(0, 120).map((entry) => (
                        <div
                          key={`${entry.messId}-${entry.user.id}`}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{entry.user.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {entry.user.email} {entry.user.phone ? `· ${entry.user.phone}` : ''}
                              </p>
                            </div>
                            <span
                              className={`text-[10.5px] font-bold shrink-0 ${
                                entry.user.status === 'ACTIVE' ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-slate-400'
                              }`}
                            >
                              {entry.user.role} · {entry.user.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <button
                              type="button"
                              onClick={() => void openInspectMess(entry.messId)}
                              className="font-semibold text-[#1B5E3A] dark:text-emerald-400 underline truncate cursor-pointer"
                            >
                              {entry.messName}
                            </button>
                            <span className="font-mono">{entry.user.memberCode}</span>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => openEditUser(entry)}
                              className="flex-1 min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Edit / Reset
                            </button>
                            {entry.user.role !== 'ADMIN' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmRemoveMember({
                                    messId: entry.messId,
                                    messName: entry.messName,
                                    member: entry.user,
                                  });
                                  setRemoveMemberReason('');
                                }}
                                className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/60 px-3 text-xs font-semibold text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Remove
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Directory Table */}
                  <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    <div className="annix-table-scroll">
                      <table className="annix-excel-table text-left text-xs">
                        <thead>
                          <tr className="text-slate-600 dark:text-slate-300">
                            <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[240px]">Account</th>
                            <th className="py-2.5 px-4 font-semibold min-w-[180px]">Mess</th>
                            <th className="py-2.5 px-4 font-semibold min-w-[100px]">Role</th>
                            <th className="py-2.5 px-4 font-semibold min-w-[120px]">Pass Code</th>
                            <th className="py-2.5 px-4 font-semibold min-w-[100px]">Status</th>
                            <th className="py-2.5 px-4 font-semibold text-right min-w-[150px]">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredUsers.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-10 text-center text-slate-500">
                                No users match your search.
                              </td>
                            </tr>
                          ) : (
                            filteredUsers.slice(0, 150).map((entry) => (
                              <tr key={`${entry.messId}-${entry.user.id}`} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                                <td className="py-2.5 px-4 annix-sticky-col">
                                  <div className="flex items-center gap-2.5">
                                    <span className="h-7 w-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 font-display text-[11px] font-extrabold flex items-center justify-center shrink-0">
                                      {entry.user.name.slice(0, 1).toUpperCase()}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="font-bold text-slate-900 dark:text-white truncate max-w-[185px]">{entry.user.name}</p>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[185px]">
                                        {entry.user.email} {entry.user.phone ? `· ${entry.user.phone}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-300">
                                  <button
                                    type="button"
                                    onClick={() => void openInspectMess(entry.messId)}
                                    className="hover:text-[#1B5E3A] dark:hover:text-emerald-400 hover:underline cursor-pointer text-left"
                                  >
                                    {entry.messName}
                                  </button>
                                </td>
                                <td className="py-2.5 px-4 font-mono font-semibold text-slate-800 dark:text-slate-200">
                                  {entry.user.role}
                                </td>
                                <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                                  {entry.user.memberCode}
                                </td>
                                <td className="py-2.5 px-4">
                                  <span
                                    className={`font-semibold ${
                                      entry.user.status === 'ACTIVE'
                                        ? 'text-[#1B5E3A] dark:text-emerald-400'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {entry.user.status}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditUser(entry)}
                                      title="Edit user or reset password"
                                      aria-label="Edit user or reset password"
                                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    {entry.user.role !== 'ADMIN' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConfirmRemoveMember({
                                            messId: entry.messId,
                                            messName: entry.messName,
                                            member: entry.user,
                                          });
                                          setRemoveMemberReason('');
                                        }}
                                        title="Delete user from mess & database (keep history in Removed list)"
                                        aria-label="Delete user"
                                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                      <span>
                        Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{Math.min(filteredUsers.length, 150)}</strong> of{' '}
                        <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{filteredUsers.length}</strong> accounts
                      </span>
                      <span className="font-mono text-[11px]">Locked header &amp; account column</span>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* BILLING & PLANS TAB */}
            {activeTab === 'billing' && (
              <div className="space-y-6">
                {/* Subscription Orders Across Messes */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                        Subscription Orders Across Messes ({data.subscriptionOrders.length})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Verify UPI upgrades or review Razorpay plan activations across every mess.
                      </p>
                    </div>
                  </div>
                  {/* Mobile Subscription Order Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {data.subscriptionOrders.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500">No subscription orders recorded yet.</p>
                    ) : (
                      data.subscriptionOrders.map((ord) => (
                        <div key={ord.id} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">{ord.messName}</p>
                              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {ord.receiptNumber} · {ord.planName} ({ord.billingCycle})
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                ord.status === 'ACTIVE'
                                  ? 'text-[#1B5E3A] dark:text-emerald-400'
                                  : ord.status === 'PENDING_VERIFICATION'
                                    ? 'text-[#F96E2A]'
                                    : 'text-rose-600'
                              }`}
                            >
                              {ord.status === 'PENDING_VERIFICATION' ? 'PENDING' : ord.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F7FAF8] dark:bg-slate-800/70 px-3 py-2 font-mono text-[11px]">
                            <span className="truncate text-slate-600 dark:text-slate-300">
                              {ord.method} {ord.utrOrRef ? `· ${ord.utrOrRef}` : ''}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white shrink-0 tabular-nums">
                              {formatINR(ord.totalAmountInr)}
                            </span>
                          </div>
                          {ord.status === 'PENDING_VERIFICATION' && (
                            <div className="grid grid-cols-2 gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={busyKey === `sub-${ord.id}`}
                                onClick={() => void handleVerifySubOrder(ord.messId, ord.id, 'APPROVE')}
                                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#1B5E3A] text-xs font-bold text-white cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `sub-${ord.id}`}
                                onClick={() => void handleVerifySubOrder(ord.messId, ord.id, 'REJECT')}
                                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-bold text-rose-600 cursor-pointer"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="hidden md:block annix-table-scroll">
                    <table className="annix-excel-table text-left text-xs">
                      <thead>
                        <tr className="text-slate-600 dark:text-slate-300">
                          <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[210px]">Mess &amp; Receipt</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[150px]">Plan &amp; Cycle</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[130px]">Total (incl. GST)</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[190px]">Method / UTR</th>
                          <th className="py-2.5 px-4 font-semibold min-w-[130px]">Status</th>
                          <th className="py-2.5 px-4 font-semibold text-right min-w-[170px]">Review</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.subscriptionOrders.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-500">
                              No subscription orders recorded yet.
                            </td>
                          </tr>
                        ) : (
                          data.subscriptionOrders.map((ord) => (
                            <tr key={ord.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                              <td className="py-3 px-4 annix-sticky-col">
                                <p className="font-bold text-slate-900 dark:text-white">{ord.messName}</p>
                                <p className="font-mono text-[11px] text-slate-400">{ord.receiptNumber}</p>
                              </td>
                              <td className="py-3 px-4 font-semibold">
                                {ord.planName} · {ord.billingCycle}
                              </td>
                              <td className="py-3 px-4 font-mono font-bold tabular-nums">
                                {formatINR(ord.totalAmountInr)}
                              </td>
                              <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                {ord.method} {ord.utrOrRef ? `· ${ord.utrOrRef}` : ord.razorpayPaymentId ? `· ${ord.razorpayPaymentId}` : ''}
                              </td>
                              <td className="py-3 px-4 font-semibold">
                                <span
                                  className={
                                    ord.status === 'ACTIVE'
                                      ? 'text-[#1B5E3A] dark:text-emerald-400'
                                      : ord.status === 'PENDING_VERIFICATION'
                                        ? 'text-[#F96E2A]'
                                        : 'text-rose-600'
                                  }
                                >
                                  {ord.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                {ord.status === 'PENDING_VERIFICATION' ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busyKey === `sub-${ord.id}`}
                                      onClick={() => void handleVerifySubOrder(ord.messId, ord.id, 'APPROVE')}
                                      className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-[#1B5E3A] px-2.5 text-[11px] font-bold text-white cursor-pointer"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyKey === `sub-${ord.id}`}
                                      onClick={() => void handleVerifySubOrder(ord.messId, ord.id, 'REJECT')}
                                      className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 text-[11px] font-bold text-rose-600 cursor-pointer"
                                    >
                                      <XCircle className="h-3 w-3" />
                                      Reject
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400">{formatShortDate(ord.createdAt.slice(0, 10))}</span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Per-Mess Ledger Inspection Callout */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start gap-3">
                  <ShieldCheck className="h-5 w-5 text-[#1B5E3A] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <h3 className="font-display font-extrabold text-slate-900 dark:text-white">
                      Inspect Member Fee Ledgers &amp; Expenses per Mess
                    </h3>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      Click <strong>Inspect / Details</strong> on any mess in the Overview or All Messes tab to inspect its monthly invoices, verified payments, pending dues, expenses, and removed member records.
                    </p>
                  </div>
                </section>
              </div>
            )}

            {/* INQUIRIES & LEADS TAB */}
            {activeTab === 'inquiries' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
                    <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                      Public Onboarding Inquiries ({data.inquiries.length})
                    </h2>
                  </div>
                  {data.inquiries.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">No onboarding inquiries yet.</p>
                  ) : (
                    <div className="annix-list-scroll p-4 space-y-3">
                      {data.inquiries.map((inq) => (
                        <div
                          key={inq.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-4"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                              {inq.name} · <span className="font-normal text-slate-500">{inq.messSize}</span>
                            </p>
                            <p className="text-[11px] font-mono text-[#1B5E3A] dark:text-emerald-400">
                              {inq.email} {inq.phone ? `· ${inq.phone}` : ''}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">{inq.message}</p>
                            <p className="text-[10px] text-slate-400">{formatShortDate(inq.createdAt.slice(0, 10))}</p>
                          </div>
                          <button
                            type="button"
                            disabled={busyKey === `inq-${inq.id}`}
                            onClick={() => void handleDeleteInquiry(inq.id)}
                            aria-label="Delete inquiry"
                            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden self-start">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Mail className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                      Newsletter ({data.newsletterSubscribers.length})
                    </h2>
                    {data.newsletterSubscribers.length > 0 && (
                      <button
                        type="button"
                        onClick={handleCopySubscribers}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> Copy all
                      </button>
                    )}
                  </div>
                  {data.newsletterSubscribers.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">No subscribers yet.</p>
                  ) : (
                    <div className="annix-list-scroll px-5 divide-y divide-slate-100 dark:divide-slate-800">
                      {data.newsletterSubscribers.map((s) => (
                        <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-slate-800 dark:text-slate-200 truncate">{s.email}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatShortDate(s.subscribedAt.slice(0, 10))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* MORE FEATURES HUB (Mobile Bottom Nav More Tab + Desktop More Tools) */}
            {activeTab === 'more' && (
              <div className="space-y-5">
                {/* Owner Profile Card */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {user.avatarUrl ? (
                      <img
                        src={resolveApiUrl(user.avatarUrl)}
                        alt={user.name}
                        className="h-12 w-12 rounded-2xl object-cover border border-emerald-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-2xl bg-[#1B5E3A] text-white font-display text-lg font-extrabold flex items-center justify-center shrink-0">
                        {user.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {user.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {user.email} · {user.memberCode}
                      </p>
                      <p className="text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400 mt-0.5">
                        Website Owner · Super Admin
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={openProfilePage}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold hover:border-[#1B5E3A] whitespace-nowrap cursor-pointer"
                    >
                      <UserIcon className="h-3.5 w-3.5 text-[#1B5E3A] shrink-0" />
                      <span>Open Profile Page</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 text-xs font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </section>

                {/* Quick Platform Actions Grid */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateMess(true)}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left space-y-2 hover:border-[#F96E2A]/60 transition-colors cursor-pointer"
                  >
                    <div className="h-9 w-9 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-[#F96E2A] flex items-center justify-center">
                      <Plus className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">New Mess Workspace</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Provision mess &amp; admin</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('inquiries')}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left space-y-2 hover:border-[#1B5E3A]/50 transition-colors cursor-pointer"
                  >
                    <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center">
                      <Inbox className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Leads &amp; Newsletter ({totals.totalInquiries})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {totals.newsletterCount} subscribers
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAddOwner(true)}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left space-y-2 hover:border-[#1B5E3A]/50 transition-colors cursor-pointer"
                  >
                    <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center">
                      <UserPlus className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Add Co-Owner ({data.superAdmins.length})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Manage Super Admins</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleExportPlatformReport()}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left space-y-2 hover:border-[#1B5E3A]/50 transition-colors cursor-pointer"
                  >
                    <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center">
                      <Download className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Export Excel Report</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">All messes &amp; directory</p>
                    </div>
                  </button>
                </section>

                {/* Quick Mess Inspector List */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                        Quick Mess Inspector ({data.messes.length})
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tap any mess to inspect active &amp; removed members, schedules, expenses, and tickets.
                      </p>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.messes.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void openInspectMess(m.id)}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {m.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {m.activeMembers} active · {m.removedMembersCount ?? 0} removed · Collected {formatINR(m.monthlyCollectedInr)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[10.5px] font-bold ${
                              m.status === 'ACTIVE' ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-rose-600'
                            }`}
                          >
                            {m.subscriptionPlanId}
                          </span>
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                {/* Platform Database & System Summary + Theme Preference */}
                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
                    <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Database className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                      Platform &amp; Database Overview
                    </h3>
                    <div className="space-y-2 text-slate-600 dark:text-slate-300">
                      <div className="flex justify-between">
                        <span>Database Storage</span>
                        <strong className="font-mono text-[#1B5E3A] dark:text-emerald-400">
                          {data.databaseMode === 'cloudsql' ? 'PostgreSQL / Supabase' : 'Local JSON'}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Email Notifications</span>
                        <strong>{data.emailConfigured ? 'Connected' : 'Pending'}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Razorpay Gateway</span>
                        <strong>{data.razorpayConfigured ? 'Configured' : 'UPI Only'}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Removed Members Archived</span>
                        <strong className="font-mono">{totals.totalRemovedMembers ?? 0}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Open Support Tickets</span>
                        <strong className="font-mono">{totals.openTickets}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
                    <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                      Display &amp; Quick Controls
                    </h3>
                    <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">Appearance Mode</p>
                        <p className="text-[11px] text-slate-500">
                          Currently {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleTheme}
                        className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer"
                      >
                        {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
                        Switch
                      </button>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">Sync Latest Data</p>
                        <p className="text-[11px] text-slate-500">Reload all messes &amp; database stats</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadOverview()}
                        className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3 text-xs font-semibold text-white cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* DEDICATED PROFESSIONAL SUPER ADMIN PROFILE & SECURITY PAGE */}
            {activeTab === 'profile' && (
              <div className="space-y-5">
                {/* Executive Identity Header Card */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="h-20 sm:h-24 bg-[#1B5E3A] relative border-b-2 border-[#F96E2A] px-5 sm:px-6 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-emerald-100 text-xs font-semibold">
                      <Crown className="h-4 w-4 text-[#F96E2A]" />
                      <span>Annix Multi-Mess Platform · Executive Owner Account</span>
                    </div>
                    <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-white">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                      {user.status}
                    </span>
                  </div>

                  <div className="px-5 sm:px-6 pb-5 sm:pb-6">
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 -mt-9 sm:-mt-10">
                      <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                        <div className="relative shrink-0 self-start">
                          {profAvatarBase64 || (!profClearAvatar && user.avatarUrl) ? (
                            <img
                              src={profAvatarBase64 || resolveApiUrl(user.avatarUrl || '')}
                              alt={user.name}
                              className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl object-cover border-4 border-white dark:border-slate-900 bg-white shadow-sm"
                            />
                          ) : (
                            <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl border-4 border-white dark:border-slate-900 bg-[#14472B] text-white font-display text-2xl sm:text-3xl font-extrabold flex items-center justify-center shadow-sm">
                              {user.name.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <label
                            className="absolute -bottom-1.5 -right-1.5 h-8 w-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-sm hover:text-[#1B5E3A] cursor-pointer"
                            title="Upload profile photo"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleProfilePhotoSelect}
                              className="sr-only"
                            />
                          </label>
                        </div>

                        <div className="min-w-0 pt-1 sm:pb-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                              {user.name}
                            </h2>
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[10.5px] font-bold text-[#1B5E3A] dark:text-emerald-300">
                              Website Owner · Super Admin
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5 truncate">
                              <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              {user.email}
                            </span>
                            <span className="inline-flex items-center gap-1.5 font-mono">
                              <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              {user.phone || 'Phone not added'}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400">
                              ID: {user.memberCode}
                            </span>
                            {user.joinedAt && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Joined {formatShortDate(user.joinedAt)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleExportPlatformReport()}
                          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#1B5E3A] hover:text-[#1B5E3A] whitespace-nowrap cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span>Platform Excel</span>
                        </button>
                        <button
                          type="button"
                          onClick={onSignOut}
                          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5 shrink-0" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Platform Oversight KPI Summary Strip (2x2 mobile, 4-col desktop) */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Mess Workspaces
                    </p>
                    <p className="font-display text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                      {totals.totalMesses}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {totals.activeMesses} active · {totals.suspendedMesses} suspended
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Managed Accounts
                    </p>
                    <p className="font-display text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                      {totals.totalActiveMembers + totals.totalStaff + totals.totalAdmins}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {totals.totalActiveMembers} diners · {totals.totalAdmins} admins
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Monthly Collected
                    </p>
                    <p className="font-display text-2xl font-extrabold font-mono tabular-nums text-[#1B5E3A] dark:text-emerald-400">
                      {formatINR(totals.totalMonthlyCollectedInr)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Pending dues: {formatINR(totals.totalPendingDuesInr)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Owner Governance
                    </p>
                    <p className="font-display text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                      {data.superAdmins.length}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Co-owners · {totals.openTickets} open ticket(s)
                    </p>
                  </div>
                </section>

                {/* Main Two-Column Executive Profile Grid */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  {/* Left Column: Account Identity & Password Security */}
                  <div className="xl:col-span-7 space-y-5">
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                        <div>
                          <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                            <UserIcon className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                            Personal Identity &amp; Contact
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Update your display name, contact phone, and owner avatar shown across platform logs.
                          </p>
                        </div>
                        {(profAvatarBase64 || (user.avatarUrl && !profClearAvatar)) && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfAvatarBase64('');
                              setProfClearAvatar(true);
                            }}
                            className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            Remove photo
                          </button>
                        )}
                      </div>

                      <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Full Name
                            </label>
                            <input
                              type="text"
                              required
                              value={profName}
                              onChange={(e) => setProfName(e.target.value)}
                              placeholder="Enter your full name"
                              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-slate-900 dark:text-white focus:border-[#1B5E3A] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Mobile Number
                            </label>
                            <input
                              type="tel"
                              inputMode="tel"
                              maxLength={16}
                              value={profPhone}
                              onChange={(e) => setProfPhone(formatMobileNumberInput(e.target.value))}
                              placeholder="+91 98765 43210"
                              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 font-mono text-slate-900 dark:text-white focus:border-[#1B5E3A] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Primary Login Email
                            </label>
                            <input
                              type="email"
                              disabled
                              value={user.email}
                              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3.5 text-slate-500 dark:text-slate-400 cursor-not-allowed"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Platform Authority &amp; Code
                            </label>
                            <input
                              type="text"
                              disabled
                              value={`${user.memberCode} · SUPER_ADMIN`}
                              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3.5 font-mono text-slate-500 dark:text-slate-400 cursor-not-allowed"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Changes sync immediately to your active session and co-owner directory.
                          </p>
                          <button
                            type="submit"
                            disabled={profSaving}
                            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#1B5E3A] px-5 font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>{profSaving ? 'Saving Changes...' : 'Save Profile'}</span>
                          </button>
                        </div>
                      </form>
                    </section>

                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                      <div className="border-b border-slate-100 dark:border-slate-800 pb-3.5">
                        <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                          <Lock className="h-4 w-4 text-[#F96E2A]" />
                          Password &amp; Security Credentials
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Rotate your Super Admin password regularly to protect multi-mess billing and workspace controls.
                        </p>
                      </div>

                      <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            Current Password
                          </label>
                          <div className="relative">
                            <input
                              type={showCurPw ? 'text' : 'password'}
                              value={curPassword}
                              onChange={(e) => setCurPassword(e.target.value)}
                              placeholder="Enter current password"
                              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 text-slate-900 dark:text-white focus:border-[#1B5E3A] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCurPw((prev) => !prev)}
                              className="absolute right-2.5 top-2.5 h-6 w-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              aria-label={showCurPw ? 'Hide current password' : 'Show current password'}
                            >
                              {showCurPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              New Password
                            </label>
                            <div className="relative">
                              <input
                                type={showNewPw ? 'text' : 'password'}
                                required
                                minLength={8}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="Minimum 8 characters"
                                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 text-slate-900 dark:text-white focus:border-[#1B5E3A] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowNewPw((prev) => !prev)}
                                className="absolute right-2.5 top-2.5 h-6 w-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                              >
                                {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Confirm New Password
                            </label>
                            <input
                              type={showNewPw ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Re-enter new password"
                              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-slate-900 dark:text-white focus:border-[#1B5E3A] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <span
                            className={`text-[11px] font-medium ${
                              newPassword.length >= 8 && (!confirmPassword || newPassword === confirmPassword)
                                ? 'text-[#1B5E3A] dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Use at least 8 characters with letters and numbers.
                          </span>
                          <button
                            type="submit"
                            disabled={pwSaving}
                            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-slate-800 px-5 font-bold text-white hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
                          >
                            <KeyRound className="h-4 w-4 text-[#F96E2A]" />
                            <span>{pwSaving ? 'Updating...' : 'Update Password'}</span>
                          </button>
                        </div>
                      </form>
                    </section>
                  </div>

                  {/* Right Column: Active Devices, Co-Owners & System Infrastructure */}
                  <div className="xl:col-span-5 space-y-5">
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                      <LoggedInDevicesPanel onCurrentDeviceRevoked={onSignOut} />
                    </section>

                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div>
                          <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                            Co-Owners ({data.superAdmins.length})
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Super Admin accounts authorized on this platform.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowAddOwner(true)}
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#1B5E3A] px-2.5 text-[11px] font-bold text-white hover:bg-[#14472B] cursor-pointer whitespace-nowrap"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {data.superAdmins.map((owner) => (
                          <div
                            key={owner.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/60 px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="h-8 w-8 rounded-lg bg-[#1B5E3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                                {owner.name.slice(0, 1).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {owner.name} {owner.id === user.id ? '(You)' : ''}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {owner.email} · {owner.memberCode}
                                </p>
                              </div>
                            </div>
                            {owner.id === user.id ? (
                              <span className="text-[10.5px] font-bold text-[#1B5E3A] dark:text-emerald-400 shrink-0">
                                ACTIVE
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busyKey === `owner-${owner.id}`}
                                onClick={() => void handleToggleOwnerStatus(owner)}
                                className="min-h-[28px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                              >
                                {owner.status === 'ACTIVE' ? 'Archive' : 'Activate'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>

                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
                      <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <Database className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                        Platform Readiness
                      </h3>
                      <div className="space-y-2.5 text-slate-600 dark:text-slate-300">
                        <div className="flex items-center justify-between">
                          <span>Primary Database</span>
                          <strong className="font-mono text-[#1B5E3A] dark:text-emerald-400">
                            {data.databaseMode === 'cloudsql' ? 'PostgreSQL / Cloud SQL' : 'Local JSON'}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Email Dispatch</span>
                          <strong>{data.emailConfigured ? 'Connected' : 'Pending setup'}</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Payment Gateway</span>
                          <strong>{data.razorpayConfigured ? 'Razorpay Live' : 'UPI QR Only'}</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Oversight Mode</span>
                          <strong className="font-mono text-[11px]">
                            {data.privacyMode === 'STRICT_TENANT_ISOLATION' ? 'Strict Isolation' : 'Full Oversight'}
                          </strong>
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : null}
          </div>
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar (App-Style 5-Tab Navigation + More Hub) */}
      <nav
        aria-label="Super Admin Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {mobileBottomTabs.map((item) => {
            const Icon = item.icon;
            const active =
              activeTab === item.id ||
              (item.id === 'more' && (activeTab === 'inquiries' || activeTab === 'profile'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[46px] px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium tracking-tight transition-colors cursor-pointer ${
                  active ? 'text-[#1B5E3A] dark:text-emerald-400 font-bold' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-7 rounded-full bg-[#1B5E3A] dark:bg-emerald-400"
                  />
                )}
                <span className="relative">
                  <Icon className="h-[18px] w-[18px]" />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[14px] h-3.5 px-1 rounded-full bg-[#F96E2A] text-[9px] font-mono font-bold text-white flex items-center justify-center">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* CREATE NEW MESS MODAL */}
      {showCreateMess && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto"
          onClick={() => setShowCreateMess(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Provision New Mess Workspace
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateMess(false)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateMess} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Mess / Hostel Name</label>
                <input
                  type="text"
                  required
                  value={newMessName}
                  onChange={(e) => setNewMessName(e.target.value)}
                  placeholder="e.g. Sahyadri Hostel Mess"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Admin Full Name</label>
                  <input
                    type="text"
                    required
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Admin name"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Admin Phone</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    value={newAdminPhone}
                    onChange={(e) => setNewAdminPhone(formatMobileNumberInput(e.target.value))}
                    placeholder="+91 98765 43210"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Admin Login Email</label>
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="admin@hostel.in"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Initial Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Subscription Plan</label>
                  <select
                    value={newMessPlan}
                    onChange={(e) => setNewMessPlan(e.target.value as SubscriptionPlanId)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  >
                    <option value="FREE">Starter Free (₹0/mo)</option>
                    <option value="PRO">Annix Pro (₹99/mo)</option>
                    <option value="ENTERPRISE">Campus Scale (₹299/mo)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Free Seat Limit</label>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    value={newSeatLimit}
                    onChange={(e) => setNewSeatLimit(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Monthly Base Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={newBaseFee}
                    onChange={(e) => setNewBaseFee(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">UPI ID (Optional)</label>
                  <input
                    type="text"
                    value={newUpiId}
                    onChange={(e) => setNewUpiId(e.target.value)}
                    placeholder="mess@upi"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateMess(false)}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingMess}
                  className="min-h-[38px] rounded-xl bg-[#1B5E3A] px-5 font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                >
                  {creatingMess ? 'Provisioning...' : 'Create Mess Workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MESS MODAL */}
      {editingMess && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto"
          onClick={() => setEditingMess(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Edit Mess Settings
              </h3>
              <button
                type="button"
                onClick={() => setEditingMess(null)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMess} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Mess Name</label>
                <input
                  type="text"
                  required
                  value={editMessName}
                  onChange={(e) => setEditMessName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={editMessStatus}
                    onChange={(e) => setEditMessStatus(e.target.value as 'ACTIVE' | 'SUSPENDED')}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Plan Tier</label>
                  <select
                    value={editMessPlan}
                    onChange={(e) => setEditMessPlan(e.target.value as SubscriptionPlanId)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  >
                    <option value="FREE">Starter Free (₹0/mo)</option>
                    <option value="PRO">Annix Pro (₹99/mo)</option>
                    <option value="ENTERPRISE">Campus Scale (₹299/mo)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Billing Cycle</label>
                  <select
                    value={editMessCycle}
                    onChange={(e) => setEditMessCycle(e.target.value as SubscriptionBillingCycle)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  >
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="ANNUAL">ANNUAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Free Seat Limit</label>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    value={editSeatLimit}
                    onChange={(e) => setEditSeatLimit(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Mess UPI ID</label>
                <input
                  type="text"
                  value={editUpiId}
                  onChange={(e) => setEditUpiId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMess(null)}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMess}
                  className="min-h-[38px] rounded-xl bg-[#1B5E3A] px-5 font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                >
                  {savingMess ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MESS MODAL */}
      {confirmDeleteMess && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDeleteMess(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              Delete &ldquo;{confirmDeleteMess.name}&rdquo;?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This permanently removes this mess workspace, all its active/archived/removed members, attendance logs, invoices, payments, expenses, tickets, and database rows (`mess_workspaces`, `users`, and workspace state). You can suspend the mess instead if you want to keep its records.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteMess(null)}
                className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === `mess-del-${confirmDeleteMess.id}`}
                onClick={() => void handleDeleteMess()}
                className="min-h-[36px] rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INSPECT MESS FULL DETAILS MODAL */}
      {inspectMessId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-sm"
          onClick={() => {
            setInspectMessId(null);
            setInspectData(null);
          }}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="shrink-0 px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white truncate">
                    {inspectData?.mess.name || 'Loading Mess Workspace...'}
                  </h3>
                  {inspectData && (
                    <span
                      className={`text-[11px] font-bold ${
                        inspectData.mess.status === 'ACTIVE'
                          ? 'text-[#1B5E3A] dark:text-emerald-400'
                          : 'text-rose-600'
                      }`}
                    >
                      · {inspectData.mess.status} · {inspectData.mess.subscriptionPlanId}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {inspectMessId}
                  {inspectData ? ` · Admin: ${inspectData.mess.adminName} (${inspectData.mess.adminEmail})` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {inspectData && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditMess(inspectData.mess)}
                      className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Configure Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMess(inspectData.mess)}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Mess
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInspectMessId(null);
                    setInspectData(null);
                  }}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close mess details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Sub-Tabs */}
            {inspectData && (
              <div className="shrink-0 px-5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto bg-white dark:bg-slate-900">
                {(
                  [
                    { id: 'overview', label: 'Overview & Rules' },
                    { id: 'members', label: `Members & Staff (${inspectData.members.length})` },
                    { id: 'removed', label: `Removed Members (${inspectData.removedMembers.length})` },
                    { id: 'financials', label: 'Billing & Expenses' },
                    { id: 'operations', label: 'Operations & Tickets' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setInspectSubTab(st.id)}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      inspectSubTab === st.id
                        ? 'bg-[#1B5E3A] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {inspectLoading ? (
                <div className="py-12 text-center text-slate-500">Loading complete mess workspace details...</div>
              ) : inspectError ? (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700"
                >
                  <span className="flex-1 min-w-0 leading-relaxed">{inspectError}</span>
                  <button
                    type="button"
                    onClick={() => setInspectError('')}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-70 hover:opacity-100 hover:bg-black/5 shrink-0 cursor-pointer"
                    aria-label="Dismiss error"
                    title="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : inspectData ? (
                <>
                  {inspectSubTab === 'overview' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                          <p className="text-[11px] text-slate-500">Active Members</p>
                          <p className="font-mono text-lg font-extrabold mt-0.5 tabular-nums">
                            {inspectData.mess.activeMembers}
                            {inspectData.mess.subscriptionPlanId === 'FREE' ? `/${inspectData.mess.freeSeatLimit}` : ''}
                          </p>
                          <p className="text-[10.5px] text-slate-400">
                            {inspectData.mess.archivedMembers} archived · {inspectData.mess.resignedMembers ?? 0} resigned
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                          <p className="text-[11px] text-slate-500">Removed History</p>
                          <p className="font-mono text-lg font-extrabold mt-0.5 tabular-nums">
                            {inspectData.removedMembers.length}
                          </p>
                          <p className="text-[10.5px] text-slate-400">{inspectData.mess.staffCount} staff · {inspectData.mess.adminCount} admin(s)</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                          <p className="text-[11px] text-slate-500">Month Collected</p>
                          <p className="font-mono text-lg font-extrabold text-[#1B5E3A] dark:text-emerald-400 mt-0.5 tabular-nums">
                            {formatINR(inspectData.financials.monthCollectedInr)}
                          </p>
                          <p className="text-[10.5px] text-slate-400">
                            Due {formatINR(inspectData.financials.monthPendingDuesInr)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                          <p className="text-[11px] text-slate-500">Meals Today</p>
                          <p className="font-mono text-lg font-extrabold mt-0.5 tabular-nums">
                            {inspectData.mess.todayMealsServed}/{inspectData.mess.todayMealsCapacity}
                          </p>
                          <p className="text-[10.5px] text-slate-400">
                            {inspectData.operations.openTicketsCount} open ticket(s)
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                          <h4 className="font-bold text-slate-900 dark:text-white">Mess Fee &amp; Rebate Configuration</h4>
                          <div className="space-y-1 text-slate-600 dark:text-slate-300">
                            <p>Default Monthly Fee: <strong className="font-mono">{formatINR(inspectData.messConfig.rebateRules.defaultMonthlyBaseFee)}</strong></p>
                            <p>
                              Rebate Policy:{' '}
                              <strong>
                                {inspectData.messConfig.rebateRules.enabled
                                  ? `${inspectData.messConfig.rebateRules.minContinuousAbsentDays}+ absent days · ₹${inspectData.messConfig.rebateRules.rebatePerDay}/day`
                                  : 'Disabled'}
                              </strong>
                            </p>
                            <p>Billing Model: <strong>{inspectData.messConfig.rebateRules.billingModel}</strong></p>
                            <p>UPI ID: <strong className="font-mono">{inspectData.messConfig.paymentQr.upiId || 'Not set'}</strong></p>
                            <p>
                              Lunch Window: <strong>{inspectData.messConfig.mealCutoff.lunchServingWindow}</strong> (Cutoff {inspectData.messConfig.mealCutoff.lunchCutoffTime})
                            </p>
                            <p>
                              Dinner Window: <strong>{inspectData.messConfig.mealCutoff.dinnerServingWindow}</strong> (Cutoff {inspectData.messConfig.mealCutoff.dinnerCutoffTime})
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                          <h4 className="font-bold text-slate-900 dark:text-white">
                            Today&apos;s Menu ({inspectData.operations.todayIST})
                          </h4>
                          <div className="space-y-2 text-slate-600 dark:text-slate-300">
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-slate-200">
                                Lunch ({inspectData.operations.todaySchedule.lunch.status})
                              </p>
                              <p className="text-[11px]">
                                {inspectData.operations.todaySchedule.lunch.items.length > 0
                                  ? inspectData.operations.todaySchedule.lunch.items.join(' · ')
                                  : 'No lunch dishes published'}
                              </p>
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-slate-200">
                                Dinner ({inspectData.operations.todaySchedule.dinner.status})
                              </p>
                              <p className="text-[11px]">
                                {inspectData.operations.todaySchedule.dinner.items.length > 0
                                  ? inspectData.operations.todaySchedule.dinner.items.join(' · ')
                                  : 'No dinner dishes published'}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectSubTab === 'members' && (
                    <div className="space-y-3">
                      <div className="relative max-w-sm">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={inspectMemberQuery}
                          onChange={(e) => setInspectMemberQuery(e.target.value)}
                          placeholder="Filter mess members by name, Pass ID, email, room..."
                          className="w-full min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 text-xs"
                        />
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                        <div className="annix-table-scroll">
                          <table className="annix-excel-table text-left">
                            <thead>
                              <tr className="text-slate-600 dark:text-slate-300">
                                <th className="py-2.5 px-3 font-semibold annix-sticky-col">Code</th>
                                <th className="py-2.5 px-3 font-semibold">Name &amp; Contact</th>
                                <th className="py-2.5 px-3 font-semibold">Role</th>
                                <th className="py-2.5 px-3 font-semibold">Plan / Room</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Monthly Fee</th>
                                <th className="py-2.5 px-3 font-semibold">Status</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {inspectData.members
                                .filter((m) => {
                                  const q = inspectMemberQuery.trim().toLowerCase();
                                  if (!q) return true;
                                  return (
                                    m.name.toLowerCase().includes(q) ||
                                    m.email.toLowerCase().includes(q) ||
                                    m.memberCode.toLowerCase().includes(q) ||
                                    (m.roomOrHostel || '').toLowerCase().includes(q)
                                  );
                                })
                                .map((m) => (
                                  <tr key={m.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                                    <td className="py-2.5 px-3 font-mono font-semibold text-[#1B5E3A] dark:text-emerald-400 annix-sticky-col">
                                      {m.memberCode}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <p className="font-bold text-slate-900 dark:text-white">{m.name}</p>
                                      <p className="text-[11px] text-slate-500">
                                        {m.email}
                                        {m.phone ? ` · ${m.phone}` : ''}
                                      </p>
                                    </td>
                                    <td className="py-2.5 px-3 font-mono font-semibold">{m.role}</td>
                                    <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                                      {m.role === 'MEMBER'
                                        ? `${m.dietaryPreference} · ${m.mealPlanType || 'FULL_TIME'}`
                                        : m.role}
                                      {m.roomOrHostel ? ` · ${m.roomOrHostel}` : ''}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                      {m.role === 'MEMBER' ? formatINR(m.monthlyBaseFee) : '—'}
                                    </td>
                                    <td className="py-2.5 px-3 font-semibold">
                                      <span
                                        className={
                                          m.status === 'ACTIVE'
                                            ? 'text-[#1B5E3A] dark:text-emerald-400'
                                            : m.status === 'RESIGNED'
                                              ? 'text-amber-600'
                                              : 'text-slate-400'
                                        }
                                      >
                                        {m.status}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 text-right">
                                      {m.role !== 'ADMIN' ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setConfirmRemoveMember({
                                              messId: inspectData.mess.id,
                                              messName: inspectData.mess.name,
                                              member: m,
                                            });
                                            setRemoveMemberReason('');
                                          }}
                                          title="Remove from mess & database (keep preserved history)"
                                          className="min-h-[28px] inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/60 px-2 text-[10.5px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                          Remove
                                        </button>
                                      ) : (
                                        <span className="text-[10.5px] text-slate-400">Admin</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectSubTab === 'removed' && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                      {inspectData.removedMembers.length === 0 ? (
                        <p className="py-10 text-center text-slate-500">
                          No removed members in this mess workspace.
                        </p>
                      ) : (
                        <div className="annix-table-scroll">
                          <table className="annix-excel-table text-left">
                            <thead>
                              <tr className="text-slate-600 dark:text-slate-300">
                                <th className="py-2.5 px-3 font-semibold annix-sticky-col">Code</th>
                                <th className="py-2.5 px-3 font-semibold">Removed Member</th>
                                <th className="py-2.5 px-3 font-semibold">Previous Plan</th>
                                <th className="py-2.5 px-3 font-semibold">Historical Summary</th>
                                <th className="py-2.5 px-3 font-semibold">Removed Info</th>
                              </tr>
                            </thead>
                            <tbody>
                              {inspectData.removedMembers.map((r) => (
                                <tr key={`${r.id}-${r.removedAt}`} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-600 dark:text-slate-300 annix-sticky-col">
                                    {r.memberCode}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <p className="font-bold text-slate-900 dark:text-white">{r.name}</p>
                                    <p className="text-[11px] text-slate-500">
                                      {r.email}
                                      {r.phone ? ` · ${r.phone}` : ''}
                                    </p>
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px]">
                                    {r.role} · {r.dietaryPreference} · {r.roomOrHostel || '—'}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums">
                                    {r.summary.totalPresentDays}d present · Paid {formatINR(r.summary.totalPaidInr)} · Due{' '}
                                    {formatINR(r.summary.pendingDuesInr)}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px]">
                                    <p className="font-semibold text-rose-600">
                                      {formatShortDate(r.removedAt.slice(0, 10))}
                                    </p>
                                    <p className="text-slate-500">
                                      By {r.removedBy}
                                      {r.removalReason ? ` · ${r.removalReason}` : ''}
                                    </p>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {inspectSubTab === 'financials' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">All-Time Collected</p>
                          <p className="font-mono text-base font-extrabold text-[#1B5E3A] dark:text-emerald-400">
                            {formatINR(inspectData.financials.allTimeCollectedInr)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">Month Pending Dues</p>
                          <p className="font-mono text-base font-extrabold text-amber-600">
                            {formatINR(inspectData.financials.monthPendingDuesInr)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">All-Time Expenses</p>
                          <p className="font-mono text-base font-extrabold">
                            {formatINR(inspectData.financials.allTimeExpensesInr)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">Invoices / Payments</p>
                          <p className="font-mono text-base font-extrabold">
                            {inspectData.financials.totalInvoicesCount} / {inspectData.financials.totalPaymentsCount}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
                            <h4 className="font-bold text-slate-900 dark:text-white">
                              Recent Invoices ({inspectData.financials.recentInvoices.length})
                            </h4>
                          </div>
                          <div className="max-h-56 overflow-y-auto mm-thin-scroll px-3.5 divide-y divide-slate-100 dark:divide-slate-800">
                            {inspectData.financials.recentInvoices.length === 0 ? (
                              <p className="py-4 text-slate-500 text-center">No invoices recorded.</p>
                            ) : (
                              inspectData.financials.recentInvoices.slice(0, 25).map((inv) => (
                                <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                                  <div>
                                    <p className="font-semibold text-slate-900 dark:text-white">
                                      {inv.memberName || 'Member'} · <span className="font-mono">{inv.month}</span>
                                    </p>
                                    <p className="text-[10.5px] text-slate-500">
                                      Base {formatINR(inv.baseFee)} − Rebate {formatINR(inv.rebateAmount)}
                                    </p>
                                  </div>
                                  <div className="text-right font-mono">
                                    <p className="font-bold text-[#1B5E3A] dark:text-emerald-400">
                                      Paid {formatINR(inv.paidTotal)}
                                    </p>
                                    <p className="text-[10.5px] text-slate-500">
                                      Due {formatINR(inv.netPayable)} · {inv.status}
                                    </p>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
                            <h4 className="font-bold text-slate-900 dark:text-white">
                              Recent Expenses ({inspectData.financials.recentExpenses.length})
                            </h4>
                          </div>
                          <div className="max-h-56 overflow-y-auto mm-thin-scroll px-3.5 divide-y divide-slate-100 dark:divide-slate-800">
                            {inspectData.financials.recentExpenses.length === 0 ? (
                              <p className="py-4 text-slate-500 text-center">No expenses logged.</p>
                            ) : (
                              inspectData.financials.recentExpenses.slice(0, 25).map((exp) => (
                                <div key={exp.id} className="py-2 flex items-center justify-between gap-2">
                                  <div>
                                    <p className="font-semibold text-slate-900 dark:text-white">{exp.description}</p>
                                    <p className="text-[10.5px] text-slate-500">
                                      {exp.category} · {exp.date}
                                    </p>
                                  </div>
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                                    {formatINR(exp.amount)}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectSubTab === 'operations' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">Attendance Records</p>
                          <p className="font-mono text-base font-extrabold">{inspectData.operations.totalAttendanceRecords}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">Leaves (Pending)</p>
                          <p className="font-mono text-base font-extrabold">
                            {inspectData.operations.totalLeavesCount} ({inspectData.operations.pendingLeavesCount})
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">Avg Food Rating</p>
                          <p className="font-mono text-base font-extrabold">
                            {inspectData.operations.avgFoodRating ? `${inspectData.operations.avgFoodRating}/5` : '—'} (
                            {inspectData.operations.totalFeedbackCount})
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-500">Pantry (Low Stock)</p>
                          <p className="font-mono text-base font-extrabold">
                            {inspectData.operations.inventoryCount} ({inspectData.operations.lowStockCount} low)
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
                            <h4 className="font-bold text-slate-900 dark:text-white">
                              Support Tickets ({inspectData.operations.totalTicketsCount})
                            </h4>
                          </div>
                          <div className="max-h-56 overflow-y-auto mm-thin-scroll px-3.5 divide-y divide-slate-100 dark:divide-slate-800">
                            {inspectData.operations.recentTickets.length === 0 ? (
                              <p className="py-4 text-slate-500 text-center">No support tickets logged.</p>
                            ) : (
                              inspectData.operations.recentTickets.map((t) => (
                                <div key={t.id} className="py-2 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="font-semibold text-slate-900 dark:text-white">{t.subject}</p>
                                    <span className="font-mono text-[10.5px] font-bold text-[#1B5E3A] dark:text-emerald-400">
                                      {t.status}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    {t.memberName || 'Member'} · {t.category}
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
                            <h4 className="font-bold text-slate-900 dark:text-white">
                              Recent Notices ({inspectData.operations.totalNoticesCount})
                            </h4>
                          </div>
                          <div className="max-h-56 overflow-y-auto mm-thin-scroll px-3.5 divide-y divide-slate-100 dark:divide-slate-800">
                            {inspectData.operations.recentNotices.length === 0 ? (
                              <p className="py-4 text-slate-500 text-center">No notices posted.</p>
                            ) : (
                              inspectData.operations.recentNotices.map((n) => (
                                <div key={n.id} className="py-2 space-y-0.5">
                                  <p className="font-semibold text-slate-900 dark:text-white">
                                    {n.title}{' '}
                                    {n.priority === 'URGENT' && <span className="text-rose-600">(URGENT)</span>}
                                  </p>
                                  <p className="text-[11px] text-slate-500">{n.body}</p>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* EDIT / RESET USER MODAL */}
      {editingUserEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setEditingUserEntry(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Edit User Account ({editingUserEntry.user.role})
                </h3>
                <p className="text-[11px] text-slate-500">
                  {editingUserEntry.messName} · {editingUserEntry.user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUserEntry(null)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    value={editUserPhone}
                    onChange={(e) => setEditUserPhone(formatMobileNumberInput(e.target.value))}
                    placeholder="+91 98765 43210"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={editUserStatus}
                    onChange={(e) => setEditUserStatus(e.target.value as 'ACTIVE' | 'ARCHIVED')}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Reset Password (Optional)</label>
                <input
                  type="password"
                  minLength={8}
                  value={editUserPassword}
                  onChange={(e) => setEditUserPassword(e.target.value)}
                  placeholder="Leave blank to keep existing (min 8 chars)"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUserEntry(null)}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="min-h-[38px] rounded-xl bg-[#1B5E3A] px-5 font-bold text-white hover:bg-[#14472B] cursor-pointer"
                >
                  {savingUser ? 'Saving...' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD CO-OWNER MODAL */}
      {showAddOwner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setShowAddOwner(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Add Website Co-Owner (Super Admin)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddOwner(false)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddOwner} className="space-y-3 text-xs">
              <input
                type="text"
                required
                value={coOwnerName}
                onChange={(e) => setCoOwnerName(e.target.value)}
                placeholder="Co-Owner Full Name"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
              />
              <input
                type="email"
                required
                value={coOwnerEmail}
                onChange={(e) => setCoOwnerEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
              />
              <input
                type="tel"
                inputMode="tel"
                maxLength={16}
                value={coOwnerPhone}
                onChange={(e) => setCoOwnerPhone(formatMobileNumberInput(e.target.value))}
                placeholder="+91 98765 43210 (Optional)"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono"
              />
              <input
                type="password"
                required
                minLength={8}
                value={coOwnerPassword}
                onChange={(e) => setCoOwnerPassword(e.target.value)}
                placeholder="Password (min 8 chars)"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddOwner(false)}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOwner}
                  className="min-h-[38px] rounded-xl bg-[#1B5E3A] px-5 font-bold text-white hover:bg-[#14472B] cursor-pointer"
                >
                  {savingOwner ? 'Adding...' : 'Create Co-Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM REMOVE MEMBER FROM MESS MODAL */}
      {confirmRemoveMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => !removingMember && setConfirmRemoveMember(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] font-bold text-rose-600">
                  {confirmRemoveMember.member.memberCode} · {confirmRemoveMember.messName}
                </p>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  Remove &ldquo;{confirmRemoveMember.member.name}&rdquo;?
                </h3>
              </div>
              <button
                type="button"
                disabled={removingMember}
                onClick={() => setConfirmRemoveMember(null)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This immediately removes their active connection to <strong>{confirmRemoveMember.messName}</strong> and deletes their account row from the database (`public.users`). Their attendance, rebate, invoice, and payment summary remains preserved in this mess&apos;s <strong>Removed Members</strong> list.
            </p>
            <form onSubmit={handleConfirmRemoveMember} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Removal Reason (Optional)</label>
                <input
                  type="text"
                  maxLength={180}
                  value={removeMemberReason}
                  onChange={(e) => setRemoveMemberReason(e.target.value)}
                  placeholder="e.g., Left hostel, duplicate entry"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={removingMember}
                  onClick={() => setConfirmRemoveMember(null)}
                  className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={removingMember}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {removingMember ? 'Removing...' : 'Confirm Remove'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
