import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calendar,
  Clock,
  Download,
  Moon,
  NotebookPen,
  Package,
  Pin,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Star,
  Sun,
  TrendingDown,
  TrendingUp,
  Upload,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import thaliImg from '../assets/images/indian_mess_thali_1795883482412.jpg';
import { apiFetch, formatINR, formatShortDate, resolveApiUrl } from '../lib/api.ts';
import { useLanguage } from '../lib/i18n.tsx';
import type {
  AdminNoteRecord,
  AnalyticsSummary,
  AttendanceRecord,
  DailyFoodRatingSummary,
  ExpenseCategory,
  ExpenseRecord,
  InventoryItem,
  InvoiceRecord,
  LeaveRequest,
  MealSchedule,
  MealType,
  MessConfigPublic,
  PaymentQrConfig,
  PaymentRecord,
  PublicUser,
  RebateRateMode,
  SeatStats,
  SupportTicket,
} from '../types.ts';
import { ToggleSwitch } from './ToggleSwitch.tsx';

interface OverviewViewProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  seatStats: SeatStats;
  todayIST: string;
  currentTimeIST: string;
  currentShiftIST: MealType;
  todaySchedule: MealSchedule | null;
  analytics: AnalyticsSummary | null;
  attendance: AttendanceRecord[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  leaves: LeaveRequest[];
  inventory: InventoryItem[];
  tickets: SupportTicket[];
  expenses?: ExpenseRecord[];
  adminNotes?: AdminNoteRecord[];
  dailyFoodSummary?: DailyFoodRatingSummary | null;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

interface DailyQrResponse {
  todayIST: string;
  currentShiftIST: MealType;
  version: number;
  rotatedAt: string;
  rotatedBy: string;
  lunchToken: string;
  dinnerToken: string;
  lunchQrDataUrl: string;
  dinnerQrDataUrl: string;
}

interface PaymentQrResponse {
  paymentQr: PaymentQrConfig;
  upiUri: string;
  generatedUpiQrDataUrl: string;
}

function formatRelativeTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

function getISTGreeting(currentTimeIST: string): string {
  const hour = Number((currentTimeIST || '12:00').split(':')[0]);
  if (Number.isNaN(hour)) return 'Welcome back';
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatIST12Hour(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  user,
  messConfig,
  seatStats,
  todayIST,
  currentTimeIST,
  currentShiftIST,
  todaySchedule,
  analytics,
  attendance: _attendance,
  invoices,
  payments,
  leaves,
  inventory,
  tickets,
  expenses = [],
  adminNotes = [],
  dailyFoodSummary = null,
  onRefresh,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const isAdmin = user.role === 'ADMIN';
  const isAdminOrStaff = user.role === 'ADMIN' || user.role === 'STAFF';

  const [toggling, setToggling] = useState<MealType | null>(null);
  const [offModalMeal, setOffModalMeal] = useState<MealType | null>(null);
  const [offNote, setOffNote] = useState('');
  const [eodRunning, setEodRunning] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [bannerImgOk, setBannerImgOk] = useState(true);

  // Quick Daily Expense & Note state
  const [quickExpDesc, setQuickExpDesc] = useState('');
  const [quickExpCat, setQuickExpCat] = useState<ExpenseCategory>('VEGETABLES');
  const [quickExpAmt, setQuickExpAmt] = useState('');
  const [savingQuickExp, setSavingQuickExp] = useState(false);

  const [quickNoteTitle, setQuickNoteTitle] = useState('');
  const [quickNoteBody, setQuickNoteBody] = useState('');
  const [savingQuickNote, setSavingQuickNote] = useState(false);

  // Inline Rebate Rule state (synced with messConfig)
  const [rebateEnabled, setRebateEnabled] = useState(messConfig.rebateRules.enabled);
  const [minDays, setMinDays] = useState(messConfig.rebateRules.minContinuousAbsentDays);
  const [rebateMode, setRebateMode] = useState<RebateRateMode>(messConfig.rebateRules.rebateMode);
  const [rebatePercent, setRebatePercent] = useState(messConfig.rebateRules.rebatePercent);
  const [rebatePerDay, setRebatePerDay] = useState(messConfig.rebateRules.rebatePerDay);
  const [savingRule, setSavingRule] = useState(false);

  // Inline Menu & Cut-off modal state
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [lunchItemsEdit, setLunchItemsEdit] = useState('');
  const [dinnerItemsEdit, setDinnerItemsEdit] = useState('');
  const [lunchCutoffEdit, setLunchCutoffEdit] = useState(messConfig.mealCutoff.lunchCutoffTime);
  const [dinnerCutoffEdit, setDinnerCutoffEdit] = useState(messConfig.mealCutoff.dinnerCutoffTime);
  const [savingMenuModal, setSavingMenuModal] = useState(false);

  // QR previews
  const [dailyQr, setDailyQr] = useState<DailyQrResponse | null>(null);
  const [dailyQrErr, setDailyQrErr] = useState('');
  const [paymentQrData, setPaymentQrData] = useState<PaymentQrResponse | null>(null);
  const [rotatingQr, setRotatingQr] = useState(false);
  const [showPosterModal, setShowPosterModal] = useState(false);

  // Quick Payment QR upload modal
  const [showPayQrModal, setShowPayQrModal] = useState(false);
  const [upiIdEdit, setUpiIdEdit] = useState(messConfig.paymentQr.upiId);
  const [payeeEdit, setPayeeEdit] = useState(messConfig.paymentQr.payeeName);
  const [qrImgBase64, setQrImgBase64] = useState('');
  const [savingPayQr, setSavingPayQr] = useState(false);

  const todayExpensesTotal = expenses
    .filter((e) => e.date === todayIST)
    .reduce((sum, e) => sum + e.amount, 0);
  const monthExpensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);

  const handleQuickAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickExpDesc.trim() || !Number(quickExpAmt)) return;
    setSavingQuickExp(true);
    setBannerMsg(null);
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          date: todayIST,
          category: quickExpCat,
          description: quickExpDesc.trim(),
          amount: Number(quickExpAmt),
          paymentMode: 'CASH',
        }),
      });
      setQuickExpDesc('');
      setQuickExpAmt('');
      await onRefresh();
      setBannerMsg({ type: 'ok', text: `Daily expense logged for ${formatShortDate(todayIST)}.` });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save expense.' });
    } finally {
      setSavingQuickExp(false);
    }
  };

  const handleQuickAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNoteTitle.trim() || !quickNoteBody.trim()) return;
    setSavingQuickNote(true);
    setBannerMsg(null);
    try {
      await apiFetch('/api/admin-notes', {
        method: 'POST',
        body: JSON.stringify({
          title: quickNoteTitle.trim(),
          content: quickNoteBody.trim(),
          category: 'REMINDER',
          pinned: true,
          date: todayIST,
        }),
      });
      setQuickNoteTitle('');
      setQuickNoteBody('');
      await onRefresh();
      setBannerMsg({ type: 'ok', text: 'Admin note saved & pinned to logbook.' });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save note.' });
    } finally {
      setSavingQuickNote(false);
    }
  };

  useEffect(() => {
    setRebateEnabled(messConfig.rebateRules.enabled);
    setMinDays(messConfig.rebateRules.minContinuousAbsentDays);
    setRebateMode(messConfig.rebateRules.rebateMode);
    setRebatePercent(messConfig.rebateRules.rebatePercent);
    setRebatePerDay(messConfig.rebateRules.rebatePerDay);
    setLunchCutoffEdit(messConfig.mealCutoff.lunchCutoffTime);
    setDinnerCutoffEdit(messConfig.mealCutoff.dinnerCutoffTime);
    setUpiIdEdit(messConfig.paymentQr.upiId);
    setPayeeEdit(messConfig.paymentQr.payeeName);
  }, [messConfig]);

  useEffect(() => {
    if (!isAdminOrStaff) return;
    let active = true;
    setDailyQrErr('');
    void apiFetch<DailyQrResponse>('/api/qr/daily')
      .then((res) => {
        if (active) setDailyQr(res);
      })
      .catch((err) => {
        if (active) {
          setDailyQrErr(err instanceof Error ? err.message : 'Failed to load daily attendance QR.');
        }
      });
    void apiFetch<PaymentQrResponse>('/api/qr/payment')
      .then((res) => {
        if (active) setPaymentQrData(res);
      })
      .catch((err) => {
        if (active) {
          setBannerMsg({
            type: 'err',
            text: err instanceof Error ? err.message : 'Failed to load payment QR preview.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [isAdminOrStaff, messConfig.dailyQr.version, messConfig.paymentQr.version]);

  const capacityPct =
    seatStats.subscriptionTier === 'FREE'
      ? Math.min(100, Math.round((seatStats.activeCount / seatStats.freeSeatLimit) * 100))
      : 100;

  const mealsServedPct =
    analytics && analytics.todayMealsCapacity > 0
      ? Math.min(100, Math.round((analytics.todayMealsServed / analytics.todayMealsCapacity) * 100))
      : 0;

  const lunchOn = (todaySchedule?.lunch.status ?? 'ON') === 'ON';
  const dinnerOn = (todaySchedule?.dinner.status ?? 'ON') === 'ON';

  const pendingProofs = payments.filter((p) => p.status === 'PENDING_VERIFICATION').length;
  const pendingLeaves = leaves.filter((l) => l.status === 'PENDING').length;
  const lowStockCount = inventory.filter((i) => i.quantity <= i.minThreshold).length;
  const openTickets = tickets.filter((t) => t.status !== 'RESOLVED').length;

  const handleToggleMeal = async (mealType: MealType, nextStatus: 'ON' | 'OFF', note = '') => {
    setToggling(mealType);
    setBannerMsg(null);
    try {
      await apiFetch('/api/menus/today/toggle', {
        method: 'POST',
        body: JSON.stringify({ mealType, status: nextStatus, note }),
      });
      setOffModalMeal(null);
      setOffNote('');
      await onRefresh();
      setBannerMsg({
        type: 'ok',
        text: `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} switched ${nextStatus} for ${formatShortDate(todayIST)}.`,
      });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to toggle meal status.' });
    } finally {
      setToggling(null);
    }
  };

  const handleSaveRuleConfig = async () => {
    if (!isAdmin) return;
    setSavingRule(true);
    setBannerMsg(null);
    try {
      await apiFetch('/api/mess/config', {
        method: 'PATCH',
        body: JSON.stringify({
          rebateRules: {
            enabled: rebateEnabled,
            minContinuousAbsentDays: minDays,
            rebateMode,
            rebatePercent,
            rebatePerDay,
          },
        }),
      });
      await onRefresh();
      setBannerMsg({ type: 'ok', text: 'Rebate rule configuration saved and open invoices updated.' });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not save rebate rule.' });
    } finally {
      setSavingRule(false);
    }
  };

  const openMenuCutoffModal = () => {
    setLunchItemsEdit(todaySchedule?.lunch.items.join(', ') || '');
    setDinnerItemsEdit(todaySchedule?.dinner.items.join(', ') || '');
    setLunchCutoffEdit(messConfig.mealCutoff.lunchCutoffTime);
    setDinnerCutoffEdit(messConfig.mealCutoff.dinnerCutoffTime);
    setShowMenuModal(true);
  };

  const handleSaveMenuCutoff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMenuModal(true);
    setBannerMsg(null);
    try {
      const parseItems = (raw: string) =>
        raw
          .split(/[,\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);

      const calls: Promise<unknown>[] = [
        apiFetch(`/api/menus/${todayIST}`, {
          method: 'PUT',
          body: JSON.stringify({
            lunch: {
              status: lunchOn ? 'ON' : 'OFF',
              items: parseItems(lunchItemsEdit),
              note: todaySchedule?.lunch.note ?? '',
            },
            dinner: {
              status: dinnerOn ? 'ON' : 'OFF',
              items: parseItems(dinnerItemsEdit),
              note: todaySchedule?.dinner.note ?? '',
            },
          }),
        }),
      ];

      if (isAdmin) {
        calls.push(
          apiFetch('/api/mess/config', {
            method: 'PATCH',
            body: JSON.stringify({
              mealCutoff: {
                lunchCutoffTime: lunchCutoffEdit,
                dinnerCutoffTime: dinnerCutoffEdit,
              },
            }),
          })
        );
      }

      await Promise.all(calls);
      setShowMenuModal(false);
      await onRefresh();
      setBannerMsg({ type: 'ok', text: "Today's menu and order cut-off times updated." });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update menu & cut-off.' });
    } finally {
      setSavingMenuModal(false);
    }
  };

  const handleRotateDailyQr = async () => {
    if (!isAdmin) return;
    setRotatingQr(true);
    setBannerMsg(null);
    try {
      const res = await apiFetch<DailyQrResponse>('/api/qr/daily/rotate', {
        method: 'POST',
        body: JSON.stringify({ shift: 'ALL' }),
      });
      setDailyQr(res);
      await onRefresh();
      setBannerMsg({ type: 'ok', text: `Daily Mess QR rotated to v${res.version}. Old QR tokens invalidated.` });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not rotate QR.' });
    } finally {
      setRotatingQr(false);
    }
  };

  const handleSavePaymentQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPayQr(true);
    setBannerMsg(null);
    try {
      await apiFetch('/api/qr/payment', {
        method: 'PUT',
        body: JSON.stringify({
          upiId: upiIdEdit,
          payeeName: payeeEdit,
          imageBase64: qrImgBase64 || undefined,
        }),
      });
      setShowPayQrModal(false);
      setQrImgBase64('');
      await onRefresh();
      setBannerMsg({ type: 'ok', text: 'Payment QR updated and archived in version history.' });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update Payment QR.' });
    } finally {
      setSavingPayQr(false);
    }
  };

  const handleDownloadPaymentQr = () => {
    const src = paymentQrData?.paymentQr.imageUrl
      ? resolveApiUrl(paymentQrData.paymentQr.imageUrl)
      : paymentQrData?.generatedUpiQrDataUrl;
    if (!src) {
      onNavigate('settings');
      return;
    }
    const link = document.createElement('a');
    link.href = src;
    link.download = `messmate-payment-qr-v${messConfig.paymentQr.version}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleRunEod = async () => {
    setEodRunning(true);
    setBannerMsg(null);
    try {
      const res = await apiFetch<{ processedCount: number; skippedClosedDay: boolean; date: string }>(
        '/api/attendance/process-eod',
        {
          method: 'POST',
          body: JSON.stringify({ date: todayIST }),
        }
      );
      await onRefresh();
      setBannerMsg({
        type: 'ok',
        text: res.skippedClosedDay
          ? `Skipped EOD auto-absent for ${res.date} because both Lunch and Dinner are OFF.`
          : `Processed EOD auto-absent for ${res.date}: ${res.processedCount} unmarked active member(s) recorded.`,
      });
    } catch (err) {
      setBannerMsg({ type: 'err', text: err instanceof Error ? err.message : 'EOD processing failed.' });
    } finally {
      setEodRunning(false);
    }
  };

  const activePaymentQrSrc =
    (paymentQrData?.paymentQr.imageUrl ? resolveApiUrl(paymentQrData.paymentQr.imageUrl) : '') ||
    paymentQrData?.generatedUpiQrDataUrl ||
    '';
  const activeDailyQrSrc =
    currentShiftIST === 'LUNCH' ? dailyQr?.lunchQrDataUrl || '' : dailyQr?.dinnerQrDataUrl || '';

  const chartDays = analytics?.last7Days ?? [];
  const maxDayCount = Math.max(
    1,
    ...chartDays.map((d) => Math.max(d.present + d.absent + d.onLeave, d.lunchServed + d.dinnerServed, 1))
  );

  const monthlyCollected = invoices.reduce((sum, i) => sum + i.paidTotal, 0);
  const monthlyDue = invoices.reduce((sum, i) => sum + i.netPayable, 0);
  const totalHeadcount = seatStats.activeCount + seatStats.staffCount + seatStats.archivedCount;
  const totalParcelsToday = (analytics?.todayLunchParcels ?? 0) + (analytics?.todayDinnerParcels ?? 0);

  return (
    <div className="space-y-4">
      {/* Executive Welcome Header + Better Meals Banner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-center">
        <div className="xl:col-span-7 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400">
              {getISTGreeting(currentTimeIST)},
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
              Welcome back, {user.name.split(' ')[0]}!
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Here&apos;s what&apos;s happening across <strong className="text-slate-700 dark:text-slate-200">{messConfig.name}</strong> today.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap self-start sm:self-center shadow-xs">
            <Calendar className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />
            <span className="font-mono tabular-nums">
              {formatShortDate(todayIST)} · {formatIST12Hour(currentTimeIST)}
            </span>
          </div>
        </div>

        {/* Brand Thali Banner Card */}
        <div className="xl:col-span-5 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-gradient-to-r from-[#EEF8F2] via-[#E5F5EC] to-[#D6EFE1] dark:from-emerald-950/80 dark:via-slate-900 dark:to-emerald-900/40 px-3.5 py-2.5 flex items-center justify-between gap-3 overflow-hidden">
          <div className="space-y-0.5 min-w-0">
            <p className="font-display text-sm sm:text-base font-extrabold text-[#1B5E3A] dark:text-emerald-300 leading-tight truncate">
              Better Meals, Better Tomorrow
            </p>
            <p className="text-[11.5px] sm:text-xs text-slate-600 dark:text-slate-300 truncate">
              {currentShiftIST === 'LUNCH' ? 'Lunch' : 'Dinner'} active ·{' '}
              <span className="font-mono font-semibold">{totalParcelsToday}</span> parcel(s) today
            </p>
          </div>
          {bannerImgOk ? (
            <img
              src={thaliImg}
              alt="Fresh Indian hostel mess thali"
              onError={() => setBannerImgOk(false)}
              className="h-11 w-16 sm:h-12 sm:w-18 rounded-xl object-cover border border-white/70 dark:border-slate-700 shadow-sm shrink-0"
            />
          ) : (
            <div className="h-11 w-14 sm:h-12 sm:w-16 rounded-xl bg-[#1B5E3A]/15 dark:bg-emerald-900/50 flex items-center justify-center shrink-0">
              <Utensils className="h-5 w-5 text-[#1B5E3A] dark:text-emerald-300" />
            </div>
          )}
        </div>
      </div>

      {/* Executive 5-Card KPI Row — 2x2 + Compact Bar on Mobile, 5-Col on Desktop */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-2 shadow-xs">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800 flex items-center justify-center text-[#1B5E3A] dark:text-emerald-400 shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                {t('kpi.activeDiners')}
              </p>
              <p className="font-mono text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {seatStats.activeCount}
                <span className="text-[11px] sm:text-xs font-normal text-slate-400">
                  {seatStats.subscriptionTier === 'FREE' ? `/${seatStats.freeSeatLimit}` : ''}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full bg-[#1B5E3A]" style={{ width: `${capacityPct}%` }} />
            </div>
            <span className="font-mono text-[10.5px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {capacityPct}%
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-2 shadow-xs">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200/70 dark:border-orange-800 flex items-center justify-center text-[#F96E2A] shrink-0">
              <Utensils className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                {t('kpi.mealsServed')}
              </p>
              <p className="font-mono text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {analytics?.todayMealsServed ?? 0}
                <span className="text-[11px] sm:text-xs font-normal text-slate-400">
                  /{analytics?.todayMealsCapacity ?? 0}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full bg-[#F96E2A]" style={{ width: `${mealsServedPct}%` }} />
            </div>
            <span className="font-mono text-[10.5px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {mealsServedPct}%
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-1.5 sm:space-y-2 shadow-xs">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Activity className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                {t('kpi.diningNow')}
              </p>
              <p className="font-mono text-lg sm:text-xl font-extrabold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
                {(analytics?.currentlyDiningLunch ?? 0) + (analytics?.currentlyDiningDinner ?? 0)}
                <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400"> in</span>
              </p>
            </div>
          </div>
          <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
            Out: L {analytics?.lunchCheckedOutToday ?? 0} · D {analytics?.dinnerCheckedOutToday ?? 0}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="text-left rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-1.5 sm:space-y-2 shadow-xs hover:border-[#1B5E3A]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-violet-50 dark:bg-violet-950/60 border border-violet-200/70 dark:border-violet-800 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
              <Wallet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                {t('kpi.monthlyCollected')}
              </p>
              <p className="font-mono text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums truncate">
                {formatINR(monthlyCollected)}
              </p>
            </div>
          </div>
          <p className="text-[10.5px] sm:text-[11px] text-[#F96E2A] font-semibold font-mono tabular-nums truncate">
            Due: {formatINR(monthlyDue)} →
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 shadow-xs hover:border-[#1B5E3A]/40 transition-colors cursor-pointer col-span-2 lg:col-span-1 flex items-center justify-between gap-3 lg:block lg:space-y-2"
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800 flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0">
              <Package className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                Accounts &amp; Parcels
              </p>
              <p className="font-mono text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {totalHeadcount}
                <span className="text-[11px] sm:text-xs font-normal text-slate-400"> · {totalParcelsToday} tiffin</span>
              </p>
            </div>
          </div>
          <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
            {seatStats.staffCount} Staff · {analytics?.todayPendingParcels ?? 0} Pending →
          </p>
        </button>
      </section>

      {/* Urgent Operational Alerts Strip */}
      {(pendingProofs > 0 ||
        pendingLeaves > 0 ||
        lowStockCount > 0 ||
        openTickets > 0 ||
        (seatStats.subscriptionTier === 'FREE' && seatStats.nearLimit)) && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-700 dark:text-slate-300">
            {seatStats.subscriptionTier === 'FREE' && seatStats.nearLimit && (
              <button
                type="button"
                onClick={() => onNavigate('members')}
                className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                {seatStats.atLimit
                  ? `Seat limit reached (${seatStats.activeCount}/${seatStats.freeSeatLimit})`
                  : `${seatStats.remainingFreeSeats} free seats left`}
              </button>
            )}
            {pendingProofs > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {pendingProofs} pending UTR proof(s) →
              </button>
            )}
            {pendingLeaves > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {pendingLeaves} pending leave request(s) →
              </button>
            )}
            {lowStockCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
              >
                {lowStockCount} low pantry stock item(s) →
              </button>
            )}
            {openTickets > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="font-semibold text-slate-800 dark:text-slate-200 hover:underline cursor-pointer"
              >
                {openTickets} open support ticket(s) →
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={eodRunning}
            onClick={() => void handleRunEod()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
          >
            <Clock className="h-3.5 w-3.5" />
            {eodRunning ? 'Running EOD...' : 'Run EOD Auto-Absent'}
          </button>
        </div>
      )}

      {bannerMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            bannerMsg.type === 'ok'
              ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="flex-1 min-w-0 leading-relaxed">{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
            aria-label="Dismiss message"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3-Column Operational Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Seat Plan & Capacity */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-[#1B5E3A] dark:text-emerald-400">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Seat Plan &amp; Capacity
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {seatStats.subscriptionTier === 'FREE'
                      ? `Free plan up to ${seatStats.freeSeatLimit} active members`
                      : `${messConfig.subscriptionPlanId === 'ENTERPRISE' ? 'Campus Scale' : 'Annix Pro'} plan active`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('members')}
                className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Directory →
              </button>
            </div>

            <div className="mt-5 flex items-baseline gap-2">
              <span className="font-display text-4xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {seatStats.activeCount}
              </span>
              {seatStats.subscriptionTier === 'FREE' && (
                <span className="font-mono text-lg text-slate-400">/ {seatStats.freeSeatLimit}</span>
              )}
              <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Members Active</span>
            </div>

            {seatStats.subscriptionTier === 'FREE' ? (
              <div className="mt-4 space-y-2">
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      seatStats.atLimit
                        ? 'bg-rose-600'
                        : seatStats.nearLimit
                          ? 'bg-[#F96E2A]'
                          : 'bg-[#1B5E3A]'
                    }`}
                    style={{ width: `${capacityPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    {seatStats.activeCount}/{seatStats.freeSeatLimit} free seats occupied
                  </span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {seatStats.remainingFreeSeats} Free Seats Available
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-[#1B5E3A] dark:text-emerald-400 font-medium">
                Pro Plan active · Unlimited member capacity unlocked
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {seatStats.subscriptionTier === 'FREE'
                ? `Tier: Free Community Plan · ${capacityPct}% Capacity`
                : `Tier: ${messConfig.subscriptionPlanId === 'ENTERPRISE' ? 'Campus Scale' : 'Annix Pro'} · ${seatStats.staffCount} Staff`}
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('subscription')}
                className="rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer whitespace-nowrap"
              >
                {seatStats.subscriptionTier === 'FREE' ? 'Upgrade Plan' : 'Manage Plan'}
              </button>
            )}
          </div>
        </section>

        {/* Card 2: Daily Meal Toggles */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Daily Meal Toggles
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Meal Operational Toggles</p>
                </div>
              </div>
              <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-300">
                {currentShiftIST === 'LUNCH' ? 'Lunch' : 'Dinner'}
              </span>
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {/* Lunch Row */}
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                    <Sun className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">Today&apos;s Lunch</span>
                      <span
                        className={`text-xs font-bold ${
                          lunchOn ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {lunchOn ? 'ON' : 'OFF'}
                      </span>
                      {dailyFoodSummary?.lunch.avgRating !== null && dailyFoodSummary?.lunch && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          · <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                          {dailyFoodSummary.lunch.avgRating.toFixed(1)} ({dailyFoodSummary.lunch.totalRatings})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {lunchOn
                        ? `Orders close ${messConfig.mealCutoff.lunchCutoffTime} IST · ${
                            todaySchedule?.lunch.items.length || 0
                          } items`
                        : todaySchedule?.lunch.note || 'Closed today · Check-ins blocked'}
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={lunchOn}
                  disabled={toggling === 'LUNCH'}
                  label="Toggle Today's Lunch"
                  onChange={(next) => {
                    if (!next) {
                      setOffNote(todaySchedule?.lunch.note || '');
                      setOffModalMeal('LUNCH');
                    } else {
                      void handleToggleMeal('LUNCH', 'ON', '');
                    }
                  }}
                />
              </div>

              {/* Dinner Row */}
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                    <Moon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">Today&apos;s Dinner</span>
                      <span
                        className={`text-xs font-bold ${
                          dinnerOn ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {dinnerOn ? 'ON' : 'OFF'}
                      </span>
                      {dailyFoodSummary?.dinner.avgRating !== null && dailyFoodSummary?.dinner && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          · <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                          {dailyFoodSummary.dinner.avgRating.toFixed(1)} ({dailyFoodSummary.dinner.totalRatings})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {dinnerOn
                        ? `Orders close ${messConfig.mealCutoff.dinnerCutoffTime} IST · ${
                            todaySchedule?.dinner.items.length || 0
                          } items`
                        : todaySchedule?.dinner.note || 'Closed today · Check-ins blocked'}
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={dinnerOn}
                  disabled={toggling === 'DINNER'}
                  label="Toggle Today's Dinner"
                  onChange={(next) => {
                    if (!next) {
                      setOffNote(todaySchedule?.dinner.note || '');
                      setOffModalMeal('DINNER');
                    } else {
                      void handleToggleMeal('DINNER', 'ON', '');
                    }
                  }}
                />
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-[#1B5E3A] dark:hover:text-emerald-400 cursor-pointer"
            >
              Ratings &amp; 7-Day Menu →
            </button>
            <button
              type="button"
              onClick={openMenuCutoffModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              Manage Menu / Cut-off
            </button>
          </div>
        </section>

        {/* Card 3: Absence Rebate Rules */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div className="space-y-3.5">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-[#1B5E3A] dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Absence Rebate Rules
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Automatic refund/rebate for consecutive absent days
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-violet-50/60 dark:bg-slate-800/80 border border-violet-200/70 dark:border-slate-700 p-3.5 space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Consecutive Days Threshold: <span className="font-mono">{minDays} Days</span>
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="number"
                    min={1}
                    max={30}
                    disabled={!isAdmin}
                    value={minDays}
                    onChange={(e) => setMinDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                    className="w-24 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-900 dark:text-white disabled:opacity-60"
                  />
                  <span className="text-xs text-slate-600 dark:text-slate-400">continuous days</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-violet-200/60 dark:border-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {rebateMode === 'PERCENT_OF_DAILY_RATE'
                      ? `Rebate Rate: ${rebatePercent}%`
                      : `Fixed Rebate: ${formatINR(rebatePerDay)}/day`}
                  </label>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setRebateMode(
                          rebateMode === 'PERCENT_OF_DAILY_RATE' ? 'FIXED_PER_DAY' : 'PERCENT_OF_DAILY_RATE'
                        )
                      }
                      className="text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Switch to {rebateMode === 'PERCENT_OF_DAILY_RATE' ? 'Fixed ₹' : '% Rate'}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  {rebateMode === 'PERCENT_OF_DAILY_RATE' ? (
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!isAdmin}
                      value={rebatePercent}
                      onChange={(e) => setRebatePercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                      className="w-24 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-900 dark:text-white disabled:opacity-60"
                    />
                  ) : (
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      disabled={!isAdmin}
                      value={rebatePerDay}
                      onChange={(e) => setRebatePerDay(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-900 dark:text-white disabled:opacity-60"
                    />
                  )}
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {rebateMode === 'PERCENT_OF_DAILY_RATE' ? '% of daily fee per absent day' : 'INR per absent day'}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-slate-900 dark:text-white">Continuous Rebate Rule: </span>
                <span
                  className={`text-xs font-bold ${
                    rebateEnabled ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {rebateEnabled ? 'ACTIVE' : 'PAUSED'}
                </span>
              </div>
              <ToggleSwitch
                checked={rebateEnabled}
                disabled={!isAdmin}
                label="Toggle Continuous Rebate Rule"
                onChange={setRebateEnabled}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {rebateEnabled
                ? `Members absent for ${minDays}+ consecutive days receive ${
                    rebateMode === 'PERCENT_OF_DAILY_RATE' ? `${rebatePercent}%` : formatINR(rebatePerDay)
                  } daily rebate credit.`
                : 'Rebate deductions are currently paused for open monthly bills.'}
            </p>
          </div>

          <div className="pt-2 flex items-center justify-end">
            {isAdmin ? (
              <button
                type="button"
                disabled={savingRule}
                onClick={() => void handleSaveRuleConfig()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />
                {savingRule ? 'Saving...' : 'Save Rule Configuration'}
              </button>
            ) : (
              <span className="text-xs text-slate-400">Admin managed policy</span>
            )}
          </div>
        </section>
      </div>

      {/* QR Code Management Section */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">QR Code Management</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Payment QR Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Payment QR Code</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">UPI / Scan to Pay Mess Fees</p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              {activePaymentQrSrc ? (
                <img
                  src={activePaymentQrSrc}
                  alt="Annix Payment QR Code"
                  className="h-28 w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-white object-contain p-1.5 shrink-0"
                />
              ) : (
                <div className="h-28 w-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex flex-col items-center justify-center text-xs text-slate-400 text-center p-2 shrink-0">
                  <QrCode className="h-6 w-6 mb-1" />
                  <span>Set UPI / Upload</span>
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {messConfig.paymentQr.payeeName || messConfig.name} · v{messConfig.paymentQr.version}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono truncate">
                    {messConfig.paymentQr.upiId || 'No UPI VPA configured yet'} · Updated{' '}
                    {formatShortDate(messConfig.paymentQr.updatedAt.slice(0, 10))}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowPayQrModal(true)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Upload QR</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadPaymentQr}
                    className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap ${
                      !isAdmin ? 'col-span-2 sm:col-span-1' : ''
                    }`}
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>Download QR</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Daily Mess Attendance QR Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Daily Mess Attendance QR
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Scan to Check-In &amp; Mark Attendance</p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              {activeDailyQrSrc ? (
                <img
                  src={activeDailyQrSrc}
                  alt="Daily Mess Attendance QR"
                  className="h-28 w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-1.5 shrink-0"
                />
              ) : (
                <div className="h-28 w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-center p-2 text-[11px] text-rose-600 dark:text-rose-400 shrink-0">
                  {dailyQrErr || 'Loading QR...'}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left w-full sm:w-auto">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Daily Check-in QR · v{dailyQr?.version ?? messConfig.dailyQr.version}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Active Shift: <span className="font-semibold text-[#1B5E3A] dark:text-emerald-400">{currentShiftIST}</span> ·{' '}
                    {currentShiftIST === 'LUNCH' ? (lunchOn ? 'Open' : 'Closed') : dinnerOn ? 'Open' : 'Closed'}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={rotatingQr}
                      onClick={() => void handleRotateDailyQr()}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <QrCode className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
                      <span>{rotatingQr ? 'Rotating...' : 'New QR'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPosterModal(true)}
                    className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap ${
                      !isAdmin ? 'col-span-2 sm:col-span-1' : ''
                    }`}
                  >
                    <Printer className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>Print Poster</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom 2-Column Row: Live Attendance Feed + Quick Analytics Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Live Attendance & Activity Feed */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Live Attendance Feed
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                View All →
              </button>
            </div>

            {!analytics || analytics.liveFeed.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No check-ins or member events recorded yet today. Scan a Daily QR or Member Pass to see live activity.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.liveFeed.slice(0, 6).map((item) => {
                  const initial = item.title.trim().slice(0, 1).toUpperCase() || 'M';
                  const isOut = item.type === 'CHECKOUT';
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            isOut
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300'
                          }`}
                        >
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{item.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</p>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Quick Analytics Summary + Real 7-Day Kitchen Bar Chart */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3 className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Analytics Summary
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('insights')}
              className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Inventory →
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 p-3 flex items-center gap-2.5">
              <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Meals Served</p>
                <p className="font-mono text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {analytics?.todayMealsServed ?? 0}/{analytics?.todayMealsCapacity ?? 0}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 p-3 flex items-center gap-2.5">
              <TrendingDown className="h-4 w-4 sm:h-5 sm:w-5 text-[#F96E2A] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Absence Rate</p>
                <p className="font-mono text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {analytics?.absenceRatePercent ?? 0}%
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 p-3 col-span-2 sm:col-span-1 flex items-center justify-between gap-2 sm:block">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Expected Plates</p>
              <div className="text-right sm:text-left">
                <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums sm:mt-0.5">
                  L: {analytics?.todayLunchPlatesExpected ?? 0} · D: {analytics?.todayDinnerPlatesExpected ?? 0}
                </p>
                <p className="text-[10px] text-[#1B5E3A] dark:text-emerald-400 font-mono tabular-nums">
                  Parcels: L {analytics?.todayLunchParcels ?? 0} · D {analytics?.todayDinnerParcels ?? 0}
                </p>
              </div>
            </div>
          </div>

          {/* Two-Time Shift Live Dining & Check-Out Telemetry */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 px-3 py-2.5 text-xs">
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Lunch Hall</span>
              <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {analytics?.currentlyDiningLunch ?? 0} in / {analytics?.lunchCheckedOutToday ?? 0} out
              </p>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Dinner Hall</span>
              <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {analytics?.currentlyDiningDinner ?? 0} in / {analytics?.dinnerCheckedOutToday ?? 0} out
              </p>
            </div>
          </div>

          {/* 7-Day Kitchen Attendance SVG Chart */}
          {chartDays.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="whitespace-nowrap font-medium">7-Day Trend</span>
                <span className="font-mono whitespace-nowrap tabular-nums">
                  Veg {analytics?.dietBreakdown.VEG ?? 0} · Non-Veg {analytics?.dietBreakdown.NON_VEG ?? 0} · Jain{' '}
                  {analytics?.dietBreakdown.JAIN ?? 0}
                </span>
              </div>
              <svg
                viewBox="0 0 350 96"
                className="w-full h-24 overflow-visible"
                role="img"
                aria-label="7-day attendance trend"
              >
                {chartDays.map((d, idx) => {
                  const x = idx * 50 + 10;
                  const presentH = Math.round((d.present / maxDayCount) * 60);
                  const absentH = Math.round(((d.absent + d.onLeave) / maxDayCount) * 60);
                  return (
                    <g key={d.date}>
                      <title>{`${d.label}: ${d.present} Present, ${d.absent} Absent, ${d.onLeave} Leave`}</title>
                      <rect x={x} y={68 - presentH} width="14" height={Math.max(3, presentH)} rx="3" fill="#1B5E3A" />
                      <rect
                        x={x + 16}
                        y={68 - absentH}
                        width="10"
                        height={Math.max(3, absentH)}
                        rx="3"
                        fill="#F96E2A"
                      />
                      <text
                        x={x + 13}
                        y="86"
                        textAnchor="middle"
                        fontSize="9"
                        fill="#64748B"
                        className="font-mono"
                      >
                        {d.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </section>
      </div>

      {/* Quick Daily Mess Expenses & Admin Note-Down System */}
      {isAdminOrStaff && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Quick Daily Expenses */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#F96E2A]" />
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Daily Mess Expenses
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Today: {formatINR(todayExpensesTotal)} · Month: {formatINR(monthExpensesTotal)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Full Ledger →
              </button>
            </div>

            <form onSubmit={handleQuickAddExpense} className="grid grid-cols-2 sm:grid-cols-12 gap-2">
              <select
                value={quickExpCat}
                onChange={(e) => setQuickExpCat(e.target.value as ExpenseCategory)}
                className="col-span-1 sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="VEGETABLES">Vegetables</option>
                <option value="GROCERIES">Groceries</option>
                <option value="DAIRY">Dairy</option>
                <option value="FUEL_GAS">LPG / Fuel</option>
                <option value="STAFF">Staff</option>
                <option value="OTHER">Other</option>
              </select>
              <input
                type="number"
                required
                min={1}
                value={quickExpAmt}
                onChange={(e) => setQuickExpAmt(e.target.value)}
                placeholder="₹ Amt"
                className="col-span-1 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                required
                value={quickExpDesc}
                onChange={(e) => setQuickExpDesc(e.target.value)}
                placeholder="Today's purchase (e.g. Milk 40L)"
                className="col-span-2 sm:col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={savingQuickExp}
                className="col-span-2 sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#1B5E3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingQuickExp ? '...' : 'Log Expense'}
              </button>
            </form>

            {expenses.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No expenses logged yet today. Record kitchen purchases above.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {expenses.slice(0, 4).map((e) => (
                  <div key={e.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{e.description}</p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {e.date} · {e.category}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatINR(e.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Admin Note-Down Notepad */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <NotebookPen className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Admin Note-Down Logbook
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Quick pinned reminders, vendor notes &amp; kitchen instructions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                All Notes →
              </button>
            </div>

            <form onSubmit={handleQuickAddNote} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={quickNoteTitle}
                  onChange={(e) => setQuickNoteTitle(e.target.value)}
                  placeholder="Quick note title..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={savingQuickNote}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Pin className="h-3 w-3" />
                  {savingQuickNote ? 'Saving...' : 'Pin Note'}
                </button>
              </div>
              <input
                type="text"
                required
                value={quickNoteBody}
                onChange={(e) => setQuickNoteBody(e.target.value)}
                placeholder="Write reminder or kitchen note..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </form>

            {adminNotes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No notes pinned yet. Write quick kitchen or fee reminders above.
              </p>
            ) : (
              <div className="space-y-2">
                {adminNotes.slice(0, 3).map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">{n.title}</span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">{n.date}</span>
                    </div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300 line-clamp-2">{n.content}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Turn Meal OFF Modal */}
      {offModalMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Turn {offModalMeal === 'LUNCH' ? 'Lunch' : 'Dinner'} OFF Today
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Check-ins and member meal opt-ins will be blocked for this meal, and it will be excluded from absence penalties.
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Reason / Notice for Members (Optional)
              </label>
              <input
                type="text"
                value={offNote}
                onChange={(e) => setOffNote(e.target.value)}
                placeholder="e.g., Sunday evening holiday / Kitchen maintenance"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#1B5E3A] focus:outline-none"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setOffModalMeal(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={toggling !== null}
                onClick={() => void handleToggleMeal(offModalMeal, 'OFF', offNote)}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {toggling ? 'Saving...' : 'Confirm Meal OFF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Update Menu / Cut-off Modal */}
      {showMenuModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Update Today&apos;s Menu &amp; Cut-offs ({formatShortDate(todayIST)})
              </h3>
              <button
                type="button"
                onClick={() => setShowMenuModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMenuCutoff} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Today&apos;s Lunch Menu (comma separated)
                </label>
                <input
                  type="text"
                  value={lunchItemsEdit}
                  onChange={(e) => setLunchItemsEdit(e.target.value)}
                  placeholder="Rajma Masala, Jeera Rice, Phulka, Boondi Raita"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Today&apos;s Dinner Menu (comma separated)
                </label>
                <input
                  type="text"
                  value={dinnerItemsEdit}
                  onChange={(e) => setDinnerItemsEdit(e.target.value)}
                  placeholder="Paneer Butter Masala, Dal Fry, Tandoori Roti, Gulab Jamun"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {isAdmin && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Lunch Opt-Out Cut-off (IST)
                    </label>
                    <input
                      type="time"
                      value={lunchCutoffEdit}
                      onChange={(e) => setLunchCutoffEdit(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Dinner Opt-Out Cut-off (IST)
                    </label>
                    <input
                      type="time"
                      value={dinnerCutoffEdit}
                      onChange={(e) => setDinnerCutoffEdit(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMenuModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMenuModal}
                  className="rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                >
                  {savingMenuModal ? 'Saving...' : 'Save Menu & Cut-offs'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Upload Payment QR Modal */}
      {showPayQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Update Mess Payment QR
              </h3>
              <button
                type="button"
                onClick={() => setShowPayQrModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePaymentQr} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payee Name
                </label>
                <input
                  type="text"
                  required
                  value={payeeEdit}
                  onChange={(e) => setPayeeEdit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={upiIdEdit}
                  onChange={(e) => setUpiIdEdit(e.target.value)}
                  placeholder="messmate@okicici"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Upload QR Image (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') setQrImgBase64(reader.result);
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:px-3 file:py-2 file:text-xs file:font-semibold"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPayQrModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPayQr}
                  className="rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                >
                  {savingPayQr ? 'Updating...' : 'Save Payment QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Counter QR Poster Modal */}
      {showPosterModal && dailyQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <p className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400">
                  Dining Counter Check-In Poster
                </p>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {messConfig.name} · QR v{dailyQr.version}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPosterModal(false)}
                className="no-print min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-center">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
                <p className="font-display text-base font-bold text-slate-900 dark:text-white">Lunch Check-In</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  {messConfig.mealCutoff.lunchServingWindow}
                </p>
                <img src={dailyQr.lunchQrDataUrl} alt="Lunch QR Poster" className="h-44 w-44 mx-auto rounded-lg bg-white p-1" />
                <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  {dailyQr.lunchToken}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
                <p className="font-display text-base font-bold text-slate-900 dark:text-white">Dinner Check-In</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  {messConfig.mealCutoff.dinnerServingWindow}
                </p>
                <img src={dailyQr.dinnerQrDataUrl} alt="Dinner QR Poster" className="h-44 w-44 mx-auto rounded-lg bg-white p-1" />
                <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  {dailyQr.dinnerToken}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> Print Counter Poster
              </button>
              <button
                type="button"
                onClick={() => setShowPosterModal(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
