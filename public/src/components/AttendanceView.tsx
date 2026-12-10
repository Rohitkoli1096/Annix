import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  IdCard,
  Moon,
  Package,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch, formatShortDate } from '../lib/api.ts';
import { exportProfessionalExcel } from '../lib/excel.ts';
import { exportMonthlyLedgerPdf } from '../lib/pdf.ts';
import { MealMarkedOverlay, type MealMarkedFeedbackEvent } from './ActionFeedbackMotion.tsx';
import { RealQrScanner } from './RealQrScanner.tsx';
import type {
  AttendanceRecord,
  AttendanceStatus,
  ExtraCharge,
  GuestMealRequest,
  InvoiceRecord,
  LeaveRequest,
  MealRsvpRecord,
  MealSchedule,
  MealType,
  MessConfigPublic,
  ParcelStatus,
  PaymentRecord,
  PublicUser,
  QrScanEventResult,
} from '../types.ts';

function formatISTClock(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

interface DailyQrResponse {
  todayIST: string;
  currentShiftIST: MealType;
  version: number;
  rotatedAt: string;
  rotatedBy: string;
  lunchToken: string;
  dinnerToken: string;
  lunchPayload: string;
  dinnerPayload: string;
  lunchQrDataUrl: string;
  dinnerQrDataUrl: string;
}

interface AttendanceViewProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  todayIST: string;
  currentShiftIST: MealType;
  selectedMonth?: string;
  todaySchedule: MealSchedule | null;
  members: PublicUser[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  guestRequests: GuestMealRequest[];
  rsvps?: MealRsvpRecord[];
  invoices?: InvoiceRecord[];
  extras?: ExtraCharge[];
  payments?: PaymentRecord[];
  onRefresh: () => Promise<void>;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  user,
  messConfig,
  todayIST,
  currentShiftIST,
  selectedMonth,
  todaySchedule,
  members,
  attendance,
  leaves,
  guestRequests,
  rsvps = [],
  invoices = [],
  extras = [],
  payments = [],
  onRefresh,
}) => {
  const isAdminOrStaff = user.role === 'ADMIN' || user.role === 'STAFF';
  const [selectedDate, setSelectedDate] = useState(todayIST);
  const [searchQuery, setSearchQuery] = useState('');
  const [dailyQr, setDailyQr] = useState<DailyQrResponse | null>(null);
  const [rotating, setRotating] = useState(false);
  const [eodRunning, setEodRunning] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showPoster, setShowPoster] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Tiffin / Parcel Dispatch Queue state
  const [parcelFilter, setParcelFilter] = useState<'ALL' | ParcelStatus>('ALL');
  const [parcelBusyId, setParcelBusyId] = useState<string | null>(null);

  // Staff counter Member Pass & Multi-Event Live QR Scanner
  const [passInput, setPassInput] = useState('');
  const [passShift, setPassShift] = useState<MealType>(currentShiftIST);
  const [passAction, setPassAction] = useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_IN');
  const [passSubmitting, setPassSubmitting] = useState(false);
  const [counterScannerOpen, setCounterScannerOpen] = useState(false);
  const [counterScanBusy, setCounterScanBusy] = useState(false);
  const [scanResultBanner, setScanResultBanner] = useState<QrScanEventResult | null>(null);
  const [mealMarkedFeedback, setMealMarkedFeedback] = useState<MealMarkedFeedbackEvent | null>(null);
  const [bulkBusy, setBulkBusy] = useState<MealType | null>(null);

  const triggerMealMarked = (
    shift: MealType,
    action: 'CHECK_IN' | 'CHECK_OUT' | 'MANUAL',
    memberName?: string,
    memberCode?: string,
    detail?: string
  ) => {
    setMealMarkedFeedback({
      id: `${shift}_${action}_${Date.now()}`,
      shift,
      action,
      memberName,
      memberCode,
      timestamp: new Date().toISOString(),
      detail,
    });
  };

  // Member QR check-in state (fallback if accessed directly)
  const [qrInput, setQrInput] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);

  // Leave request state
  const [leaveStart, setLeaveStart] = useState(todayIST);
  const [leaveEnd, setLeaveEnd] = useState(todayIST);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  const loadDailyQr = async () => {
    if (!isAdminOrStaff) return;
    try {
      const res = await apiFetch<DailyQrResponse>('/api/qr/daily');
      setDailyQr(res);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load daily counter QR codes.',
      });
    }
  };

  useEffect(() => {
    void loadDailyQr();
  }, [isAdminOrStaff]);

  const stopCamera = () => {
    setCameraActive(false);
  };

  const handlePassCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passInput.trim()) return;
    setPassSubmitting(true);
    setStatusMsg(null);

    let extractedCode = passInput.trim();
    if (extractedCode.startsWith('{')) {
      try {
        const parsed = JSON.parse(extractedCode) as { memberCode?: string };
        if (parsed.memberCode) extractedCode = parsed.memberCode;
      } catch {
        // leave as entered
      }
    }

    try {
      const res = await apiFetch<{
        memberName: string;
        memberCode: string;
        shift: MealType;
        action: 'CHECK_IN' | 'CHECK_OUT';
      }>('/api/attendance/member-pass-checkin', {
        method: 'POST',
        body: JSON.stringify({ memberCode: extractedCode, mealType: passShift, action: passAction }),
      });
      setPassInput('');
      await onRefresh();
      triggerMealMarked(res.shift, res.action, res.memberName, res.memberCode);
      setStatusMsg({
        type: 'ok',
        text: `${res.action === 'CHECK_OUT' ? 'Checked out' : 'Checked in'} ${res.memberName} (${res.memberCode}) for ${
          res.shift === 'LUNCH' ? 'Lunch' : 'Dinner'
        }.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Member Pass scan failed.' });
    } finally {
      setPassSubmitting(false);
    }
  };

  const handleSingleCheckOut = async (memberId: string, mealType: MealType) => {
    setStatusMsg(null);
    try {
      await apiFetch('/api/attendance/checkout', {
        method: 'POST',
        body: JSON.stringify({ memberId, mealType, date: selectedDate }),
      });
      await onRefresh();
      const targetMember = members.find((m) => m.id === memberId);
      triggerMealMarked(mealType, 'CHECK_OUT', targetMember?.name, targetMember?.memberCode);
      setStatusMsg({
        type: 'ok',
        text: `Checked out member from ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} on ${formatShortDate(selectedDate)}.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Check-out failed.' });
    }
  };

  const handleBulkCheckOut = async (mealType: MealType) => {
    setBulkBusy(mealType);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ checkedOutCount: number; shift: MealType; date: string }>(
        '/api/attendance/bulk-checkout',
        {
          method: 'POST',
          body: JSON.stringify({ mealType, date: selectedDate }),
        }
      );
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `Bulk check-out complete for ${res.shift === 'LUNCH' ? 'Lunch' : 'Dinner'} (${res.date}): ${res.checkedOutCount} member(s) checked out.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Bulk check-out failed.' });
    } finally {
      setBulkBusy(null);
    }
  };

  const handleGuestAction = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setStatusMsg(null);
    try {
      await apiFetch(`/api/meals/guest-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: status === 'APPROVED' ? 'Guest meal request approved and added to member invoice.' : 'Guest meal request rejected.',
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update guest request.' });
    }
  };

  const handleParcelStatus = async (rsvpId: string, parcelStatus: ParcelStatus) => {
    setParcelBusyId(rsvpId);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/meals/rsvp/${rsvpId}/parcel`, {
        method: 'PATCH',
        body: JSON.stringify({ parcelStatus }),
      });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: `Tiffin parcel marked ${parcelStatus.replace('_', ' ')}.` });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update parcel status.' });
    } finally {
      setParcelBusyId(null);
    }
  };

  const handleCounterQrScan = async (decodedPayload: string) => {
    if (counterScanBusy) return;
    setCounterScanBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<QrScanEventResult>('/api/qr/scan-event', {
        method: 'POST',
        body: JSON.stringify({
          qrPayload: decodedPayload,
          preferredShift: passShift,
          preferredAction: passAction,
        }),
      });
      setScanResultBanner(res);
      if (res.eventType === 'ATTENDANCE' && res.shift) {
        triggerMealMarked(
          res.shift,
          res.action === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN',
          undefined,
          undefined,
          res.detail
        );
      }
      setStatusMsg({ type: 'ok', text: `${res.title} — ${res.detail}` });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'QR event scan failed.' });
    } finally {
      setCounterScanBusy(false);
    }
  };

  const submitQrToken = async (payload: string) => {
    setCheckingIn(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<QrScanEventResult>('/api/qr/scan-event', {
        method: 'POST',
        body: JSON.stringify({ qrPayload: payload, preferredAction: 'AUTO' }),
      });
      setQrInput('');
      setCameraActive(false);
      setScanResultBanner(res);
      if (res.eventType === 'ATTENDANCE' && res.shift) {
        triggerMealMarked(
          res.shift,
          res.action === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN',
          user.name,
          user.memberCode,
          res.detail
        );
      }
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `${res.title} — ${res.detail}`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'QR scan failed.' });
    } finally {
      setCheckingIn(false);
    }
  };

  const handleRotateQr = async (shift: 'ALL' | 'LUNCH' | 'DINNER') => {
    setRotating(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<DailyQrResponse>('/api/qr/daily/rotate', {
        method: 'POST',
        body: JSON.stringify({ shift }),
      });
      setDailyQr(res);
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `Daily Mess QR rotated to v${res.version} (${shift}). Previous tokens are now invalid.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'QR rotation failed.' });
    } finally {
      setRotating(false);
    }
  };

  const handleManualMark = async (memberId: string, status: AttendanceStatus, mealType?: MealType) => {
    setStatusMsg(null);
    try {
      await apiFetch('/api/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({ memberId, date: selectedDate, status, mealType }),
      });
      await onRefresh();
      if (status === 'PRESENT') {
        const targetMember = members.find((m) => m.id === memberId);
        const resolvedShift: MealType =
          mealType === 'LUNCH' || mealType === 'DINNER'
            ? mealType
            : (todaySchedule?.lunch.status ?? 'ON') === 'ON'
              ? 'LUNCH'
              : 'DINNER';
        triggerMealMarked(
          resolvedShift,
          'MANUAL',
          targetMember?.name,
          targetMember?.memberCode,
          `${resolvedShift === 'LUNCH' ? 'Lunch' : 'Dinner'} attendance marked for ${formatShortDate(selectedDate)}`
        );
      }
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update attendance.' });
    }
  };

  const handleRunEod = async () => {
    setEodRunning(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ processedCount: number; skippedClosedDay: boolean; date: string }>(
        '/api/attendance/process-eod',
        {
          method: 'POST',
          body: JSON.stringify({ date: selectedDate }),
        }
      );
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: res.skippedClosedDay
          ? `Mess was completely OFF on ${res.date}; skipped absence marking.`
          : `EOD auto-absent complete for ${res.date}: ${res.processedCount} unmarked member(s) processed.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'EOD processing failed.' });
    } finally {
      setEodRunning(false);
    }
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeaveSubmitting(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({ startDate: leaveStart, endDate: leaveEnd, reason: leaveReason }),
      });
      setLeaveReason('');
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Leave request submitted.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit leave.' });
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const handleLeaveAction = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setStatusMsg(null);
    try {
      await apiFetch(`/api/leaves/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Leave update failed.' });
    }
  };

  const activeMembers = members.filter((m) => m.role === 'MEMBER' && m.status === 'ACTIVE');
  const filteredMembers = activeMembers.filter(
    (m) =>
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.memberCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.roomOrHostel.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const dateParcels = rsvps.filter(
    (r) => r.date === selectedDate && r.choice === 'EAT' && r.diningMode === 'TIFFIN_PARCEL'
  );
  const filteredParcels = dateParcels.filter(
    (r) => parcelFilter === 'ALL' || (r.parcelStatus ?? 'REQUESTED') === parcelFilter
  );

  return (
    <div className="space-y-6">
      <MealMarkedOverlay event={mealMarkedFeedback} onDismiss={() => setMealMarkedFeedback(null)} />
      {statusMsg && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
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

      {/* Counter Member Pass Check-In + Daily Mess QR */}
      {isAdminOrStaff && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Staff Counter Pass Check-In / Check-Out */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <IdCard className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Counter Pass Check-In &amp; Check-Out
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter or scan a member&apos;s Pass ID (MM-101) for Lunch or Dinner entry/exit.
                </p>
              </div>
            </div>

            <form onSubmit={handlePassCheckIn} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                  {(['LUNCH', 'DINNER'] as MealType[]).map((shift) => (
                    <button
                      key={shift}
                      type="button"
                      onClick={() => setPassShift(shift)}
                      className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                        passShift === shift
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {shift === 'LUNCH' ? 'Lunch' : 'Dinner'}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                  {(
                    [
                      { id: 'CHECK_IN', label: 'Check In' },
                      { id: 'CHECK_OUT', label: 'Check Out' },
                    ] as const
                  ).map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setPassAction(act.id)}
                      className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                        passAction === act.id
                          ? act.id === 'CHECK_OUT'
                            ? 'bg-slate-900 dark:bg-slate-600 text-white shadow-sm'
                            : 'bg-teal-700 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={passInput}
                  onChange={(e) => setPassInput(e.target.value)}
                  placeholder="MM-101 or Member Pass QR JSON"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={passSubmitting || !passInput.trim()}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                    passAction === 'CHECK_OUT'
                      ? 'bg-slate-900 dark:bg-slate-700 hover:bg-slate-800'
                      : 'bg-[#1B5E3A] hover:bg-[#14472B]'
                  }`}
                >
                  {passSubmitting ? 'Logging...' : passAction === 'CHECK_OUT' ? 'Check Out' : 'Check In'}
                </button>
              </div>
            </form>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  Pass · Parcel · Receipt QR
                </span>
                <button
                  type="button"
                  onClick={() => setCounterScannerOpen((prev) => !prev)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#14472B] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {counterScannerOpen ? 'Close Scanner' : 'Live Scanner'}
                </button>
              </div>

              {counterScannerOpen && (
                <RealQrScanner
                  compact
                  paused={counterScanBusy}
                  title="Counter Multi-Event QR Scanner"
                  subtitle="Scans Member Passes, Tiffin Parcels, Payment Receipts & Tax Invoices."
                  onScan={(txt) => void handleCounterQrScan(txt)}
                  onClose={() => setCounterScannerOpen(false)}
                />
              )}

              <AnimatePresence>
                {scanResultBanner && (
                  <motion.div
                    key={scanResultBanner.title + scanResultBanner.detail}
                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 26 }}
                    className={`rounded-xl border p-3 flex items-start justify-between gap-2 ${
                      scanResultBanner.shift === 'LUNCH'
                        ? 'border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/35'
                        : scanResultBanner.shift === 'DINNER'
                          ? 'border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/35'
                          : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <ShieldCheck
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          scanResultBanner.shift === 'LUNCH'
                            ? 'text-amber-600 dark:text-amber-400'
                            : scanResultBanner.shift === 'DINNER'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {scanResultBanner.title}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {scanResultBanner.detail}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScanResultBanner(null)}
                      className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                      aria-label="Dismiss scan result"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </section>

          {/* Daily Mess QR Rotation */}
          {dailyQr && (
            <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Daily Mess QR</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">v{dailyQr.version}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(todayIST)}</span>
                  </div>
                  <h2 className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                    Rotating Counter Attendance QRs
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setShowPoster(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5 shrink-0" /> Poster
                  </button>
                  {user.role === 'ADMIN' && (
                    <button
                      type="button"
                      disabled={rotating}
                      onClick={() => void handleRotateQr('ALL')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${rotating ? 'animate-spin' : ''}`} />
                      <span>Rotate QR</span>
                      {messConfig.subscriptionPlanId === 'FREE' && (
                        <span className="rounded bg-white/20 px-1 py-0.5 text-[10px] font-bold text-white">PRO</span>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                {[
                  {
                    label: 'Lunch QR',
                    status: todaySchedule?.lunch.status ?? 'ON',
                    dataUrl: dailyQr.lunchQrDataUrl,
                    token: dailyQr.lunchToken,
                  },
                  {
                    label: 'Dinner QR',
                    status: todaySchedule?.dinner.status ?? 'ON',
                    dataUrl: dailyQr.dinnerQrDataUrl,
                    token: dailyQr.dinnerToken,
                  },
                ].map((qr) => (
                  <div
                    key={qr.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-2.5 sm:p-3 flex flex-col sm:flex-row items-center text-center sm:text-left gap-2.5 sm:gap-3"
                  >
                    <img
                      src={qr.dataUrl}
                      alt={qr.label}
                      className="h-20 w-20 sm:h-24 sm:w-24 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                    />
                    <div className="min-w-0 w-full">
                      <p className="font-display text-xs font-bold text-slate-900 dark:text-white">{qr.label}</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        <strong className={qr.status === 'ON' ? 'text-teal-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {qr.status}
                        </strong>
                      </p>
                      <p className="mt-1 font-mono text-[10px] sm:text-[11px] text-slate-700 dark:text-slate-300 truncate select-all">
                        {qr.token}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* NEW FEATURE: Live Tiffin / Parcel Kitchen Dispatch Queue */}
      {isAdminOrStaff && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Package className="h-4 w-4" />
              </span>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Live Tiffin / Parcel Dispatch Queue ({dateParcels.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track takeaway tiffin requests for {formatShortDate(selectedDate)} from packing to pickup.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-1 text-xs font-semibold w-full sm:w-auto">
              {(['ALL', 'REQUESTED', 'PACKED', 'PICKED_UP'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setParcelFilter(st)}
                  className={`rounded-lg px-2.5 py-1.5 text-center transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    parcelFilter === st
                      ? 'bg-[#1B5E3A] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {st === 'ALL' ? `All (${dateParcels.length})` : st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5">
            {filteredParcels.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No tiffin / parcel orders in this queue for {formatShortDate(selectedDate)}.
              </p>
            ) : (
              <div className="annix-list-scroll pr-1 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredParcels.map((p) => {
                  const status = p.parcelStatus ?? 'REQUESTED';
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#1B5E3A] dark:text-emerald-400">
                              {p.parcelCode || 'TIF-BOX'}
                            </span>
                            <span className="rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                              {p.mealType}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {p.memberName || 'Member'}{' '}
                            <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                              ({p.memberCode || 'MM'})
                            </span>
                          </p>
                          {p.parcelNote && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Note: {p.parcelNote}</p>
                          )}
                        </div>

                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap shrink-0 ${
                            status === 'PICKED_UP'
                              ? 'bg-emerald-100 text-[#1B5E3A] dark:bg-emerald-950/70 dark:text-emerald-300'
                              : status === 'PACKED'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                          }`}
                        >
                          {status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700">
                        {status === 'REQUESTED' && (
                          <button
                            type="button"
                            disabled={parcelBusyId === p.id}
                            onClick={() => void handleParcelStatus(p.id, 'PACKED')}
                            className="flex-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            Mark Packed
                          </button>
                        )}
                        {status !== 'PICKED_UP' && (
                          <button
                            type="button"
                            disabled={parcelBusyId === p.id}
                            onClick={() => void handleParcelStatus(p.id, 'PICKED_UP')}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#1B5E3A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Picked Up
                          </button>
                        )}
                        {status === 'PICKED_UP' && (
                          <button
                            type="button"
                            disabled={parcelBusyId === p.id}
                            onClick={() => void handleParcelStatus(p.id, 'PACKED')}
                            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Reopen as Packed
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Member QR Check-In Card */}
      {user.role === 'MEMBER' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Daily Mess QR Check-In</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scan the dining counter QR or enter today&apos;s shift token.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCameraActive((prev) => !prev)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#1B5E3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              {cameraActive ? 'Close QR Camera' : 'Open Live QR Scanner'}
            </button>
          </div>

          {cameraActive && (
            <div className="max-w-md">
              <RealQrScanner
                paused={checkingIn}
                title="Scan Counter QR or Receipt QR"
                subtitle="Works live with camera or by uploading a QR photo."
                onScan={(decoded) => void submitQrToken(decoded)}
                onClose={stopCamera}
              />
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (qrInput.trim()) void submitQrToken(qrInput.trim());
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <QrCode className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Paste QR payload or enter LCH_... / DNR_... token"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3.5 py-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={checkingIn || !qrInput.trim()}
              className="rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {checkingIn ? 'Checking in...' : 'Verify & Check In'}
            </button>
          </form>
        </section>
      )}

      {/* Daily Attendance Sheet */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isAdminOrStaff ? `Daily Attendance Sheet — ${formatShortDate(selectedDate)}` : 'My Attendance History'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Continuous ABSENT and ON_LEAVE streaks automatically drive monthly rebates.
            </p>
          </div>

          {isAdminOrStaff && (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap items-center gap-2 w-full md:w-auto">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="col-span-2 sm:col-span-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F7FAF8] dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={bulkBusy === 'LUNCH'}
                onClick={() => void handleBulkCheckOut('LUNCH')}
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                {bulkBusy === 'LUNCH' ? 'Closing...' : 'Out Lunch'}
              </button>
              <button
                type="button"
                disabled={bulkBusy === 'DINNER'}
                onClick={() => void handleBulkCheckOut('DINNER')}
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                {bulkBusy === 'DINNER' ? 'Closing...' : 'Out Dinner'}
              </button>
              <button
                type="button"
                disabled={eodRunning}
                onClick={() => void handleRunEod()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>{eodRunning ? 'Running...' : 'EOD Absent'}</span>
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={async () => {
                  const targetMonth = selectedDate.slice(0, 7) || selectedMonth || todayIST.slice(0, 7);
                  setExportingPdf(true);
                  setStatusMsg(null);
                  try {
                    let monthAttendance = attendance;
                    let monthInvoices = invoices;
                    let monthExtras = extras;
                    let monthPayments = payments;
                    if (!selectedMonth || targetMonth !== selectedMonth) {
                      const [attRes, billRes, payRes] = await Promise.all([
                        apiFetch<{ records: AttendanceRecord[] }>(`/api/attendance?month=${targetMonth}`),
                        apiFetch<{ invoices: InvoiceRecord[]; extras: ExtraCharge[] }>(
                          `/api/billing/invoices?month=${targetMonth}`
                        ),
                        apiFetch<{ payments: PaymentRecord[] }>(`/api/payments?month=${targetMonth}`),
                      ]);
                      monthAttendance = attRes.records;
                      monthInvoices = billRes.invoices;
                      monthExtras = billRes.extras;
                      monthPayments = payRes.payments;
                    }
                    await exportMonthlyLedgerPdf({
                      messConfig,
                      month: targetMonth,
                      members,
                      attendance: monthAttendance,
                      invoices: monthInvoices,
                      extras: monthExtras,
                      payments: monthPayments,
                      generatedBy: user.name,
                    });
                    setStatusMsg({
                      type: 'ok',
                      text: `Monthly Attendance & Meal Billing Ledger PDF (${targetMonth}) downloaded.`,
                    });
                  } catch (err) {
                    setStatusMsg({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'Failed to generate ledger PDF.',
                    });
                  } finally {
                    setExportingPdf(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-[#1B5E3A] hover:text-[#1B5E3A] dark:hover:border-emerald-500 dark:hover:text-emerald-400 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <FileText className="h-3.5 w-3.5 text-[#F96E2A] shrink-0" />
                <span>{exportingPdf ? 'PDF...' : 'Export PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (messConfig.subscriptionPlanId === 'FREE') {
                    setStatusMsg({
                      type: 'err',
                      text: 'Excel (.xlsx) attendance sheet exports require Annix Pro (₹99/mo) or Campus Scale (₹299/mo).',
                    });
                    return;
                  }
                  void exportProfessionalExcel({
                    filename: `annix_attendance_${selectedDate}.xlsx`,
                    messName: messConfig.name,
                    sheets: [
                      {
                        name: 'Daily Attendance',
                        title: `Two-Time Attendance Sheet (${selectedDate})`,
                        subtitle: 'Lunch & Dinner Check-In / Check-Out Timestamps (IST)',
                        columns: [
                          { header: 'Pass ID', key: 'memberCode', width: 12 },
                          { header: 'Member Name', key: 'name', width: 24 },
                          { header: 'Room / Hostel', key: 'room', width: 16 },
                          { header: 'Diet', key: 'diet', width: 12 },
                          { header: 'Status', key: 'status', format: 'status', width: 14 },
                          { header: 'Lunch In', key: 'lunchIn', width: 12 },
                          { header: 'Lunch Out', key: 'lunchOut', width: 12 },
                          { header: 'Dinner In', key: 'dinnerIn', width: 12 },
                          { header: 'Dinner Out', key: 'dinnerOut', width: 12 },
                          { header: 'Source', key: 'source', width: 14 },
                        ],
                        rows: filteredMembers.map((m) => {
                          const rec = attendance.find((a) => a.memberId === m.id && a.date === selectedDate);
                          return {
                            memberCode: m.memberCode,
                            name: m.name,
                            room: m.roomOrHostel || '—',
                            diet: m.dietaryPreference,
                            status: rec?.status ?? 'UNMARKED',
                            lunchIn: rec?.lunchCheckIn ? formatISTClock(rec.lunchCheckIn.checkedInAt) : '—',
                            lunchOut: rec?.lunchCheckIn?.checkedOutAt
                              ? formatISTClock(rec.lunchCheckIn.checkedOutAt)
                              : '—',
                            dinnerIn: rec?.dinnerCheckIn ? formatISTClock(rec.dinnerCheckIn.checkedInAt) : '—',
                            dinnerOut: rec?.dinnerCheckIn?.checkedOutAt
                              ? formatISTClock(rec.dinnerCheckIn.checkedOutAt)
                              : '—',
                            source: rec?.source || '—',
                          };
                        }),
                      },
                    ],
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-[#1B5E3A] hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>Export Excel</span>
                {messConfig.subscriptionPlanId === 'FREE' && (
                  <span className="rounded bg-slate-900 px-1 py-0.5 text-[10px] font-bold text-white">PRO</span>
                )}
              </button>
            </div>
          )}
        </div>

        {isAdminOrStaff ? (
          <>
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, Pass ID (MM-...), room..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
                />
              </div>
              <span className="text-[11.5px] text-slate-500 dark:text-slate-400 font-medium tabular-nums">
                {filteredMembers.length} active roster members
              </span>
            </div>

            {filteredMembers.length === 0 ? (
              <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">
                No active members found. Add members in the Members tab to start tracking attendance.
              </p>
            ) : (
              <>
                <div className="annix-table-scroll">
                  <table className="annix-excel-table text-left text-xs">
                    <thead>
                      <tr className="text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-4 font-semibold annix-sticky-col min-w-[210px]">Member</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[110px]">Pass ID</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[110px]">Room</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[140px]">Status</th>
                        <th className="py-2.5 px-4 font-semibold min-w-[180px]">Shifts</th>
                        <th className="py-2.5 px-4 text-right font-semibold min-w-[220px]">Override</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMembers.map((m) => {
                        const rec = attendance.find((a) => a.memberId === m.id && a.date === selectedDate);
                        const statusLabel = rec?.status ?? 'UNMARKED';
                        return (
                          <tr key={m.id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="py-3 px-4 annix-sticky-col">
                              <div className="flex items-center gap-2.5">
                                <span className="h-7 w-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 font-display text-[11px] font-extrabold flex items-center justify-center shrink-0">
                                  {m.name.slice(0, 1).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-white">{m.name}</p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{m.dietaryPreference}</p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{m.memberCode}</td>
                            <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{m.roomOrHostel || '—'}</td>
                            <td className="py-3 px-4">
                              <span
                                className={`text-xs font-semibold ${
                                  statusLabel === 'PRESENT'
                                    ? 'text-[#1B5E3A] dark:text-emerald-400'
                                    : statusLabel === 'ABSENT'
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : statusLabel === 'ON_LEAVE'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-400'
                                }`}
                              >
                                {statusLabel}
                              </span>
                              {rec?.source && <span className="ml-1.5 text-[11px] text-slate-400">· {rec.source}</span>}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 space-y-1">
                              {rec?.lunchCheckIn ? (
                                <div className="flex items-center gap-1.5">
                                  <span>
                                    L: {formatISTClock(rec.lunchCheckIn.checkedInAt)}
                                    {rec.lunchCheckIn.checkedOutAt
                                      ? `→${formatISTClock(rec.lunchCheckIn.checkedOutAt)}`
                                      : ' (In)'}
                                  </span>
                                  {!rec.lunchCheckIn.checkedOutAt && (
                                    <button
                                      type="button"
                                      onClick={() => void handleSingleCheckOut(m.id, 'LUNCH')}
                                      className="rounded bg-slate-900 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-white hover:bg-slate-700 cursor-pointer"
                                    >
                                      Out
                                    </button>
                                  )}
                                </div>
                              ) : null}
                              {rec?.dinnerCheckIn ? (
                                <div className="flex items-center gap-1.5">
                                  <span>
                                    D: {formatISTClock(rec.dinnerCheckIn.checkedInAt)}
                                    {rec.dinnerCheckIn.checkedOutAt
                                      ? `→${formatISTClock(rec.dinnerCheckIn.checkedOutAt)}`
                                      : ' (In)'}
                                  </span>
                                  {!rec.dinnerCheckIn.checkedOutAt && (
                                    <button
                                      type="button"
                                      onClick={() => void handleSingleCheckOut(m.id, 'DINNER')}
                                      className="rounded bg-slate-900 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-white hover:bg-slate-700 cursor-pointer"
                                    >
                                      Out
                                    </button>
                                  )}
                                </div>
                              ) : null}
                              {!rec?.lunchCheckIn && !rec?.dinnerCheckIn && <span className="text-slate-400">—</span>}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1 flex-wrap justify-end">
                                <motion.button
                                  whileTap={{ scale: 0.94 }}
                                  type="button"
                                  onClick={() => void handleManualMark(m.id, 'PRESENT', 'LUNCH')}
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                    rec?.lunchCheckIn
                                      ? 'bg-amber-500 text-white shadow-xs'
                                      : 'border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                  }`}
                                  title="Mark Lunch Present"
                                >
                                  <Sun className="h-3 w-3" />
                                  <span>Lunch{rec?.lunchCheckIn ? ' ✓' : ''}</span>
                                </motion.button>
                                <motion.button
                                  whileTap={{ scale: 0.94 }}
                                  type="button"
                                  onClick={() => void handleManualMark(m.id, 'PRESENT', 'DINNER')}
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                    rec?.dinnerCheckIn
                                      ? 'bg-sky-600 text-white shadow-xs'
                                      : 'border border-sky-200 dark:border-sky-800/70 text-sky-800 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                                  }`}
                                  title="Mark Dinner Present"
                                >
                                  <Moon className="h-3 w-3" />
                                  <span>Dinner{rec?.dinnerCheckIn ? ' ✓' : ''}</span>
                                </motion.button>
                                <button
                                  type="button"
                                  onClick={() => void handleManualMark(m.id, 'ABSENT')}
                                  className={`rounded-md px-2 py-1.5 text-xs font-semibold cursor-pointer ${
                                    statusLabel === 'ABSENT'
                                      ? 'bg-rose-600 text-white'
                                      : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  Absent
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleManualMark(m.id, 'ON_LEAVE')}
                                  className={`rounded-md px-2 py-1.5 text-xs font-semibold cursor-pointer ${
                                    statusLabel === 'ON_LEAVE'
                                      ? 'bg-amber-700 text-white'
                                      : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  Leave
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                  <span>
                    Showing <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{filteredMembers.length}</strong> members for {formatShortDate(selectedDate)}
                  </span>
                  <span className="font-mono text-[11px]">Locked header &amp; member column</span>
                </div>
              </>
            )}
          </>
        ) : attendance.length === 0 ? (
          <p className="py-8 px-5 text-sm text-slate-500 dark:text-slate-400">No attendance records recorded yet.</p>
        ) : (
          <div className="annix-list-scroll px-5 divide-y divide-slate-100 dark:divide-slate-800">
            {attendance.slice(0, 30).map((rec) => (
              <div key={rec.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <span className="font-mono font-medium text-slate-900 dark:text-white">{formatShortDate(rec.date)}</span>
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">· {rec.source}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {rec.lunchCheckIn ? 'Lunch ✓' : ''} {rec.dinnerCheckIn ? 'Dinner ✓' : ''}
                  </span>
                  <span
                    className={`font-semibold ${
                      rec.status === 'PRESENT'
                        ? 'text-[#1B5E3A] dark:text-emerald-400'
                        : rec.status === 'ABSENT'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {rec.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Leave Requests */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {user.role === 'MEMBER' && (
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Apply for Mess Leave</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Approved continuous leave days qualify for rebate once they meet the mess threshold.
            </p>
            <form onSubmit={handleLeaveSubmit} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">From Date</label>
                  <input
                    type="date"
                    required
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">To Date</label>
                  <input
                    type="date"
                    required
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <input
                type="text"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Reason (e.g., Going home for semester break)"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={leaveSubmitting}
                className="w-full rounded-xl bg-slate-900 dark:bg-[#1B5E3A] py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {leaveSubmitting ? 'Submitting...' : 'Submit Leave Request'}
              </button>
            </form>
          </div>
        )}

        <div className={`${user.role === 'MEMBER' ? 'lg:col-span-7' : 'lg:col-span-6'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Leave Requests</h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{leaves.length} total</span>
          </div>
          {leaves.length === 0 ? (
            <p className="p-5 text-sm text-slate-500 dark:text-slate-400">No leave requests submitted.</p>
          ) : (
            <div className="annix-list-scroll px-5 divide-y divide-slate-100 dark:divide-slate-800">
              {leaves.map((lv) => (
                <div key={lv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {lv.memberName || 'Member'} ·{' '}
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                        {lv.startDate} to {lv.endDate}
                      </span>
                    </p>
                    {lv.reason && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{lv.reason}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        lv.status === 'APPROVED'
                          ? 'text-[#1B5E3A] dark:text-emerald-400'
                          : lv.status === 'REJECTED'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {lv.status}
                    </span>
                    {isAdminOrStaff && lv.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleLeaveAction(lv.id, 'APPROVED')}
                          className="inline-flex items-center gap-1 rounded-md bg-[#1B5E3A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLeaveAction(lv.id, 'REJECTED')}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                        >
                          <UserX className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {isAdminOrStaff && (
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7FAF8] dark:bg-slate-800/40">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Guest Meal Plate Requests</h3>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{guestRequests.length} total</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Approving adds the guest plate fee automatically to the member&apos;s monthly invoice.
              </p>
            </div>
            {guestRequests.length === 0 ? (
              <p className="p-5 text-sm text-slate-500 dark:text-slate-400">No guest plate requests yet.</p>
            ) : (
              <div className="annix-list-scroll px-5 divide-y divide-slate-100 dark:divide-slate-800">
                {guestRequests.map((g) => (
                  <div key={g.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {g.memberName || 'Member'} ({g.memberCode}) ·{' '}
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                          {g.date} · {g.mealType} ×{g.guestCount} (₹{g.amountInr})
                        </span>
                      </p>
                      {g.note && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{g.note}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          g.status === 'APPROVED'
                            ? 'text-[#1B5E3A] dark:text-emerald-400'
                            : g.status === 'REJECTED'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {g.status}
                      </span>
                      {g.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleGuestAction(g.id, 'APPROVED')}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1B5E3A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGuestAction(g.id, 'REJECTED')}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                          >
                            <UserX className="h-3.5 w-3.5" /> Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Printable Poster Modal */}
      {showPoster && dailyQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <p className="text-xs font-semibold text-teal-700 dark:text-emerald-400">Dining Counter Attendance Poster</p>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {messConfig.name} · QR v{dailyQr.version}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPoster(false)}
                className="no-print min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-center">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4">
                <p className="font-display text-base font-bold text-slate-900 dark:text-white">Lunch Check-In</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">{messConfig.mealCutoff.lunchServingWindow}</p>
                <img src={dailyQr.lunchQrDataUrl} alt="Lunch QR Poster" className="h-44 w-44 mx-auto rounded-lg bg-white p-1" />
                <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">{dailyQr.lunchToken}</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4">
                <p className="font-display text-base font-bold text-slate-900 dark:text-white">Dinner Check-In</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">{messConfig.mealCutoff.dinnerServingWindow}</p>
                <img src={dailyQr.dinnerQrDataUrl} alt="Dinner QR Poster" className="h-44 w-44 mx-auto rounded-lg bg-white p-1" />
                <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">{dailyQr.dinnerToken}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> Print Counter Poster
              </button>
              <button
                type="button"
                onClick={() => setShowPoster(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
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
