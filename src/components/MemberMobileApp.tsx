import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Bell,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  FileText,
  Flame,
  Globe,
  Home,
  Info,
  KeyRound,
  LifeBuoy,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  MessageSquare,
  Moon,
  Package,
  Phone,
  Printer,
  QrCode,
  Receipt,
  Save,
  Settings,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  Trophy,
  Upload,
  User as UserIcon,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch, formatINR, formatShortDate, resolveApiUrl } from '../lib/api.ts';
import { exportMonthlyLedgerPdf } from '../lib/pdf.ts';
import {
  LoggedInDevicesPanel,
  MealMarkedInlineBanner,
  MealMarkedOverlay,
  type MealMarkedFeedbackEvent,
} from './ActionFeedbackMotion.tsx';
import { LANGUAGE_FULL_NAMES, LanguageSelector, useLanguage } from '../lib/i18n.tsx';
import { compressProfileImage } from '../lib/image.ts';
import { formatMobileNumberInput, normalizeAndValidateMobile } from '../lib/phone.ts';
import type {
  AttendanceRecord,
  DailyFoodRatingSummary,
  DailyMealRatingStat,
  DietaryPreference,
  DiningMode,
  FeedbackRecord,
  FoodQualityTag,
  GuestMealRequest,
  InvoiceRecord,
  LeaveRequest,
  MealRsvpRecord,
  MealSchedule,
  MealType,
  MemberDiningInsights,
  MenuPollPublic,
  MessConfigPublic,
  MessNotice,
  PaymentQrConfig,
  PaymentRecord,
  PublicUser,
  QrScanEventResult,
  SupportTicket,
  TicketCategory,
} from '../types.ts';
import { BrandMark } from './BrandMark.tsx';
import { OfficialReceiptModal } from './OfficialReceiptModal.tsx';
import { DownloadAppModal, PWAInstallBanner, PWAInstallButton } from './PWAControls.tsx';
import { RealQrScanner } from './RealQrScanner.tsx';

export type MemberTab = 'home' | 'pass' | 'calendar' | 'wallet' | 'profile';

interface MemberMobileAppProps {
  user: PublicUser;
  messConfig: MessConfigPublic;
  todayIST: string;
  currentTimeIST: string;
  currentShiftIST: MealType;
  currentMonthIST: string;
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  todaySchedule: MealSchedule | null;
  upcomingMenus: MealSchedule[];
  rsvps: MealRsvpRecord[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  guestRequests: GuestMealRequest[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  feedback: FeedbackRecord[];
  notices: MessNotice[];
  tickets: SupportTicket[];
  polls?: MenuPollPublic[];
  dailyFoodSummary?: DailyFoodRatingSummary | null;
  razorpayConfigured: boolean;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
  isPreview?: boolean;
  onClosePreview?: () => void;
}

interface PaymentQrResponse {
  paymentQr: PaymentQrConfig;
  upiUri: string;
  generatedUpiQrDataUrl: string;
  amountPrefill: number;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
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

function formatTimeIST(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

function formatDurationMinutes(inIso?: string, outIso?: string): string {
  if (!inIso || !outIso) return '';
  const start = new Date(inIso).getTime();
  const end = new Date(outIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return '';
  const mins = Math.max(1, Math.round((end - start) / 60000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function getCutoffCountdownLabel(cutoffHHMM: string, currentHHMM: string, dateStr: string, todayIST: string): string {
  if (dateStr > todayIST) return `Closes ${cutoffHHMM} IST on ${dateStr.slice(5)}`;
  if (dateStr < todayIST) return 'Booking window closed';
  const [ch, cm] = cutoffHHMM.split(':').map(Number);
  const [nh, nm] = currentHHMM.split(':').map(Number);
  if ([ch, cm, nh, nm].some((x) => Number.isNaN(x))) return `Closes at ${cutoffHHMM} IST`;
  const diffMin = ch * 60 + cm - (nh * 60 + nm);
  if (diffMin <= 0) return `Cut-off passed (${cutoffHHMM} IST)`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return hrs > 0 ? `Closes in ${hrs}h ${mins}m (${cutoffHHMM} IST)` : `Closes in ${mins}m (${cutoffHHMM} IST)`;
}

function shiftDateStrIST(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

const FOOD_QUALITY_TAGS: Array<{ id: FoodQualityTag; label: string }> = [
  { id: 'TASTE', label: 'Great Taste' },
  { id: 'HYGIENE', label: 'Clean & Hygienic' },
  { id: 'PORTION', label: 'Good Portion' },
  { id: 'TEMPERATURE', label: 'Served Hot' },
  { id: 'FRESHNESS', label: 'Fresh Prep' },
  { id: 'SPICE_BALANCE', label: 'Balanced Spice' },
];

interface MealRatingDraft {
  rating: number;
  tasteRating: number;
  hygieneRating: number;
  quantityRating: number;
  tags: FoodQualityTag[];
  comment: string;
  showDetails: boolean;
}

const EMPTY_MEAL_DRAFT: MealRatingDraft = {
  rating: 0,
  tasteRating: 0,
  hygieneRating: 0,
  quantityRating: 0,
  tags: [],
  comment: '',
  showDetails: false,
};

const CircularProgressRing: React.FC<{
  percent: number;
  strokeColor?: string;
  sizeClass?: string;
  label?: string;
}> = ({ percent, strokeColor = '#1B5E3A', sizeClass = 'h-16 w-16', label }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 25;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx={32}
          cy={32}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={6}
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx={32}
          cy={32}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={6}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute font-mono text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
        {label ?? `${clamped}%`}
      </span>
    </div>
  );
};

export const MemberMobileApp: React.FC<MemberMobileAppProps> = ({
  user,
  messConfig,
  todayIST,
  currentTimeIST,
  currentShiftIST,
  selectedMonth,
  onMonthChange,
  todaySchedule,
  upcomingMenus,
  rsvps,
  attendance,
  leaves,
  guestRequests,
  invoices,
  payments,
  feedback,
  notices,
  tickets,
  polls = [],
  dailyFoodSummary = null,
  razorpayConfigured,
  theme = 'light',
  onToggleTheme,
  onRefresh,
  onSignOut,
  isPreview = false,
  onClosePreview,
}) => {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<MemberTab>('home');
  const [profileSubTab, setProfileSubTab] = useState<'DETAILS' | 'SUPPORT' | 'SETTINGS'>('DETAILS');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'MESS' | 'PAYMENTS' | 'TICKETS'>('ALL');
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [defaultDiningMode, setDefaultDiningMode] = useState<DiningMode>(() => {
    try {
      const saved = localStorage.getItem('messmate_default_dining_mode');
      if (saved === 'TIFFIN_PARCEL' || saved === 'DINE_IN') return saved;
    } catch {
      // ignore
    }
    return 'DINE_IN';
  });
  const [lastCheckInConfirmation, setLastCheckInConfirmation] = useState<{
    shift: MealType;
    event: 'CHECK_IN' | 'CHECK_OUT';
    timestamp: string;
  } | null>(null);
  const [mealMarkedFeedback, setMealMarkedFeedback] = useState<MealMarkedFeedbackEvent | null>(null);
  const [selectedMenuDate, setSelectedMenuDate] = useState(todayIST);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rsvpBusy, setRsvpBusy] = useState<string | null>(null);
  const [parcelNotes, setParcelNotes] = useState<Record<string, string>>({});
  const [pollVoteBusy, setPollVoteBusy] = useState<string | null>(null);
  const [checkOutBusy, setCheckOutBusy] = useState<MealType | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [diningInsights, setDiningInsights] = useState<MemberDiningInsights | null>(null);
  const [insightsError, setInsightsError] = useState('');

  // Digital Pass QR dataUrl
  const [memberQrUrl, setMemberQrUrl] = useState('');
  const [memberQrError, setMemberQrError] = useState('');

  const updateDefaultDiningMode = (mode: DiningMode) => {
    setDefaultDiningMode(mode);
    try {
      localStorage.setItem('messmate_default_dining_mode', mode);
    } catch {
      // ignore
    }
    setToast({
      type: 'ok',
      text: `Default dining preference set to ${mode === 'TIFFIN_PARCEL' ? 'Tiffin / Parcel' : 'Dine-In Hall'}.`,
    });
  };

  // Counter Daily QR Check-In / Check-Out state
  const [qrInput, setQrInput] = useState('');
  const [qrAction, setQrAction] = useState<'AUTO' | 'CHECK_IN' | 'CHECK_OUT'>('AUTO');
  const [checkingIn, setCheckingIn] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);

  // Guest meal booking state
  const [guestDate, setGuestDate] = useState(todayIST);
  const [guestShift, setGuestShift] = useState<MealType>(currentShiftIST);
  const [guestCount, setGuestCount] = useState(1);
  const [guestNote, setGuestNote] = useState('');
  const [guestBusy, setGuestBusy] = useState(false);

  // Calendar & Leaves
  const [selectedCalDate, setSelectedCalDate] = useState(todayIST);
  const [leaveStart, setLeaveStart] = useState(todayIST);
  const [leaveEnd, setLeaveEnd] = useState(todayIST);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  // Wallet & Payments
  const [paymentQrData, setPaymentQrData] = useState<PaymentQrResponse | null>(null);
  const [paymentQrError, setPaymentQrError] = useState('');
  const [proofAmount, setProofAmount] = useState('');
  const [proofUtr, setProofUtr] = useState('');
  const [proofImageBase64, setProofImageBase64] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);
  const [payingRazorpay, setPayingRazorpay] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);

  // Editable Profile state
  const [profName, setProfName] = useState(user.name);
  const [profPhone, setProfPhone] = useState(user.phone);
  const [profRoom, setProfRoom] = useState(user.roomOrHostel);
  const [profDiet, setProfDiet] = useState<DietaryPreference>(user.dietaryPreference);
  const [profEmergency, setProfEmergency] = useState(user.emergencyContact || '');
  const [profNotes, setProfNotes] = useState(user.dietaryNotes || '');
  const [profSaving, setProfSaving] = useState(false);

  // Change Password state
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  // Feedback & Support Tickets
  const [fbMeal, setFbMeal] = useState<MealType>(currentShiftIST);
  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [fbSubmitting, setFbSubmitting] = useState(false);

  // Daily Lunch & Dinner Food Rating System
  const [ratingDate, setRatingDate] = useState(todayIST);
  const [dailySummaryState, setDailySummaryState] = useState<DailyFoodRatingSummary | null>(dailyFoodSummary);
  const [dailyRatingLoading, setDailyRatingLoading] = useState(false);
  const [dailyRatingError, setDailyRatingError] = useState('');
  const [ratingSavingMeal, setRatingSavingMeal] = useState<MealType | null>(null);
  const [mealDrafts, setMealDrafts] = useState<Record<MealType, MealRatingDraft>>({
    LUNCH: { ...EMPTY_MEAL_DRAFT },
    DINNER: { ...EMPTY_MEAL_DRAFT },
  });

  const [tktCategory, setTktCategory] = useState<TicketCategory>('FOOD_QUALITY');
  const [tktSubject, setTktSubject] = useState('');
  const [tktDesc, setTktDesc] = useState('');
  const [tktSubmitting, setTktSubmitting] = useState(false);

  useEffect(() => {
    setProfName(user.name);
    setProfPhone(user.phone);
    setProfRoom(user.roomOrHostel);
    setProfDiet(user.dietaryPreference);
    setProfEmergency(user.emergencyContact || '');
    setProfNotes(user.dietaryNotes || '');
  }, [user]);

  useEffect(() => {
    let active = true;
    setMemberQrError('');
    if (isPreview) {
      const previewPayload = JSON.stringify({
        type: 'MESSMATE_PASS_PREVIEW',
        memberCode: user.memberCode,
        memberId: user.id,
        name: user.name,
      });
      void QRCode.toDataURL(previewPayload, { width: 220, margin: 1 })
        .then((url) => {
          if (active) setMemberQrUrl(url);
        })
        .catch((err) => {
          if (active) setMemberQrError(err instanceof Error ? err.message : 'Preview QR error.');
        });
      return () => {
        active = false;
      };
    }
    void apiFetch<{ qrDataUrl: string }>('/api/qr/member-pass')
      .then((res) => {
        if (active && res.qrDataUrl) setMemberQrUrl(res.qrDataUrl);
      })
      .catch((err) => {
        if (active) {
          setMemberQrUrl('');
          setMemberQrError(err instanceof Error ? err.message : 'Unable to load signed Digital Mess Pass.');
        }
      });
    return () => {
      active = false;
    };
  }, [user.id, user.memberCode, user.name, isPreview]);

  useEffect(() => {
    let active = true;
    setPaymentQrError('');
    void apiFetch<PaymentQrResponse>(`/api/qr/payment?month=${selectedMonth}`)
      .then((res) => {
        if (active) setPaymentQrData(res);
      })
      .catch((err) => {
        if (active) {
          setPaymentQrData(null);
          setPaymentQrError(err instanceof Error ? err.message : 'Could not load Mess Payment QR.');
        }
      });
    return () => {
      active = false;
    };
  }, [selectedMonth, invoices.length, messConfig.paymentQr.version]);

  useEffect(() => {
    let active = true;
    setInsightsError('');
    void apiFetch<{ insights: MemberDiningInsights }>(
      `/api/member/dining-insights?month=${selectedMonth}&memberId=${encodeURIComponent(user.id)}`
    )
      .then((res) => {
        if (active) setDiningInsights(res.insights);
      })
      .catch((err) => {
        if (active) {
          setDiningInsights(null);
          setInsightsError(err instanceof Error ? err.message : 'Could not load dining insights.');
        }
      });
    return () => {
      active = false;
    };
  }, [selectedMonth, user.id, attendance.length, rsvps.length, feedback.length]);

  const syncDraftsFromSummary = (summary: DailyFoodRatingSummary | null) => {
    const buildDraft = (stat?: DailyMealRatingStat | null): MealRatingDraft => {
      const mine = stat?.myRating;
      if (!mine) return { ...EMPTY_MEAL_DRAFT };
      return {
        rating: mine.rating,
        tasteRating: mine.tasteRating ?? 0,
        hygieneRating: mine.hygieneRating ?? 0,
        quantityRating: mine.quantityRating ?? 0,
        tags: mine.tags ? [...mine.tags] : [],
        comment: mine.comment || '',
        showDetails: Boolean(
          mine.tasteRating || mine.hygieneRating || mine.quantityRating || mine.tags?.length || mine.comment
        ),
      };
    };
    setMealDrafts({
      LUNCH: buildDraft(summary?.lunch),
      DINNER: buildDraft(summary?.dinner),
    });
  };

  useEffect(() => {
    if (ratingDate === todayIST && dailyFoodSummary) {
      setDailySummaryState(dailyFoodSummary);
      syncDraftsFromSummary(dailyFoodSummary);
      setDailyRatingError('');
    }
  }, [dailyFoodSummary, ratingDate, todayIST]);

  useEffect(() => {
    let active = true;
    setDailyRatingLoading(true);
    setDailyRatingError('');
    void apiFetch<{ dailySummary: DailyFoodRatingSummary }>(`/api/feedback/daily?date=${ratingDate}`)
      .then((res) => {
        if (!active) return;
        setDailySummaryState(res.dailySummary);
        syncDraftsFromSummary(res.dailySummary);
      })
      .catch((err) => {
        if (!active) return;
        setDailyRatingError(err instanceof Error ? err.message : 'Unable to load daily food ratings.');
      })
      .finally(() => {
        if (active) setDailyRatingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ratingDate]);

  const myInvoice = invoices.find((i) => i.memberId === user.id) ?? invoices[0];

  useEffect(() => {
    if (myInvoice && myInvoice.netPayable > 0 && !proofAmount) {
      setProofAmount(String(myInvoice.netPayable));
    }
  }, [myInvoice?.netPayable]);

  const stopCamera = () => {
    setCameraActive(false);
  };

  const handleRsvp = async (
    date: string,
    mealType: MealType,
    choice: 'EAT' | 'SKIP',
    diningMode: DiningMode = 'DINE_IN',
    parcelNoteOverride?: string
  ) => {
    if (isPreview) {
      setToast({ type: 'err', text: 'Admin preview is read-only for member meal bookings.' });
      return;
    }
    const key = `${date}_${mealType}`;
    setRsvpBusy(key);
    setToast(null);
    const noteText = parcelNoteOverride ?? parcelNotes[key] ?? '';
    try {
      await apiFetch('/api/meals/rsvp', {
        method: 'POST',
        body: JSON.stringify({
          date,
          mealType,
          choice,
          diningMode: choice === 'EAT' ? diningMode : 'DINE_IN',
          parcelNote: choice === 'EAT' && diningMode === 'TIFFIN_PARCEL' ? noteText : '',
        }),
      });
      await onRefresh();
      setToast({
        type: 'ok',
        text:
          choice === 'SKIP'
            ? `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} marked Skipped for ${formatShortDate(date)}.`
            : diningMode === 'TIFFIN_PARCEL'
              ? `Tiffin Parcel requested for ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} (${formatShortDate(date)}).`
              : `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} confirmed as Dine-In for ${formatShortDate(date)}.`,
      });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not update meal preference.' });
    } finally {
      setRsvpBusy(null);
    }
  };

  const handleVotePoll = async (pollId: string, optionId: string) => {
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot vote on polls.' });
      return;
    }
    setPollVoteBusy(pollId);
    setToast(null);
    try {
      await apiFetch(`/api/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      await onRefresh();
      setToast({ type: 'ok', text: 'Your Special Menu vote has been recorded!' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit vote.' });
    } finally {
      setPollVoteBusy(null);
    }
  };

  const handleSelfCheckOut = async (mealType: MealType) => {
    if (isPreview) {
      setToast({ type: 'err', text: 'Sign in as a Member to perform a shift check-out.' });
      return;
    }
    setCheckOutBusy(mealType);
    setToast(null);
    try {
      await apiFetch('/api/attendance/checkout', {
        method: 'POST',
        body: JSON.stringify({ mealType, date: todayIST }),
      });
      await onRefresh();
      const ts = new Date().toISOString();
      setLastCheckInConfirmation({
        shift: mealType,
        event: 'CHECK_OUT',
        timestamp: ts,
      });
      setMealMarkedFeedback({
        id: `${mealType}_OUT_${Date.now()}`,
        shift: mealType,
        action: 'CHECK_OUT',
        memberName: user.name,
        memberCode: user.memberCode,
        timestamp: ts,
      });
      setToast({
        type: 'ok',
        text: `Checked out from today's ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} shift.`,
      });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Check-out failed.' });
    } finally {
      setCheckOutBusy(null);
    }
  };

  const submitQrToken = async (payload: string) => {
    if (isPreview) {
      setToast({ type: 'err', text: 'Sign in as a Member to perform a live QR scan.' });
      return;
    }
    setCheckingIn(true);
    setToast(null);
    try {
      const res = await apiFetch<QrScanEventResult>('/api/qr/scan-event', {
        method: 'POST',
        body: JSON.stringify({ qrPayload: payload, preferredAction: qrAction }),
      });
      setQrInput('');
      stopCamera();
      await onRefresh();
      if (res.eventType === 'ATTENDANCE' && res.shift && (res.action === 'CHECK_IN' || res.action === 'CHECK_OUT')) {
        const ts = new Date().toISOString();
        setLastCheckInConfirmation({
          shift: res.shift,
          event: res.action,
          timestamp: ts,
        });
        setMealMarkedFeedback({
          id: `${res.shift}_${res.action}_${Date.now()}`,
          shift: res.shift,
          action: res.action,
          memberName: user.name,
          memberCode: user.memberCode,
          timestamp: ts,
          detail: res.detail,
        });
        setToast({
          type: 'ok',
          text:
            res.detail ||
            (res.action === 'CHECK_OUT'
              ? `Checked OUT from ${res.shift === 'LUNCH' ? 'Lunch' : 'Dinner'} on ${formatShortDate(todayIST)}.`
              : `Checked IN for ${res.shift === 'LUNCH' ? 'Lunch' : 'Dinner'} on ${formatShortDate(todayIST)}.`),
        });
      } else if (res.eventType === 'PAYMENT_RECEIPT' && res.payment) {
        setReceiptPayment(res.payment);
        setToast({
          type: 'ok',
          text: res.detail || res.title || `Verified receipt ${res.payment.receiptNumber}.`,
        });
      } else {
        setToast({ type: 'ok', text: res.detail || res.title || 'QR verified successfully.' });
      }
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'QR scan failed.' });
    } finally {
      setCheckingIn(false);
    }
  };

  const handleGuestBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot book guest plates.' });
      return;
    }
    setGuestBusy(true);
    setToast(null);
    try {
      await apiFetch('/api/meals/guest-requests', {
        method: 'POST',
        body: JSON.stringify({
          date: guestDate,
          mealType: guestShift,
          guestCount,
          note: guestNote,
        }),
      });
      setGuestNote('');
      await onRefresh();
      setToast({
        type: 'ok',
        text: `Guest meal request (${guestCount} plate(s) for ${guestShift}) sent to Mess Admin.`,
      });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not book guest plate.' });
    } finally {
      setGuestBusy(false);
    }
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      setToast({ type: 'err', text: 'Admin preview cannot submit member leave requests.' });
      return;
    }
    setLeaveSubmitting(true);
    setToast(null);
    try {
      await apiFetch('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({ startDate: leaveStart, endDate: leaveEnd, reason: leaveReason }),
      });
      setLeaveReason('');
      await onRefresh();
      setToast({ type: 'ok', text: 'Leave request submitted to Mess Admin.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit leave request.' });
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const handleRazorpayPay = async () => {
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot process member payments.' });
      return;
    }
    setPayingRazorpay(true);
    setToast(null);
    try {
      const { order, invoice } = await apiFetch<{
        order: { id: string; amount: number; currency: string; keyId: string };
        invoice: InvoiceRecord;
      }>('/api/payments/razorpay/create-order', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth, memberId: user.id }),
      });

      const ok = await loadRazorpayScript();
      if (!ok || !window.Razorpay) {
        setToast({ type: 'err', text: 'Unable to load Razorpay Checkout.' });
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: messConfig.name,
        description: `Annix Fee (${selectedMonth})`,
        order_id: order.id,
        prefill: {
          name: user.name,
          email: user.email,
          contact: user.phone || undefined,
        },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiFetch('/api/payments/razorpay/verify', {
              method: 'POST',
              body: JSON.stringify({ ...resp, month: selectedMonth, amount: invoice.netPayable, memberId: user.id }),
            });
            await onRefresh();
            setToast({ type: 'ok', text: 'Payment verified and official receipt issued.' });
          } catch (err) {
            setToast({ type: 'err', text: err instanceof Error ? err.message : 'Verification failed.' });
          }
        },
        theme: { color: '#1B5E3A' },
      });
      rzp.open();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not start checkout.' });
    } finally {
      setPayingRazorpay(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot submit payment proofs.' });
      return;
    }
    setSubmittingProof(true);
    setToast(null);
    try {
      await apiFetch('/api/payments/submit-proof', {
        method: 'POST',
        body: JSON.stringify({
          month: selectedMonth,
          amount: Number(proofAmount),
          utrOrRef: proofUtr,
          proofImageBase64: proofImageBase64 || undefined,
        }),
      });
      setProofUtr('');
      setProofImageBase64('');
      await onRefresh();
      setToast({ type: 'ok', text: 'UTR payment proof sent for Mess Admin verification.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit proof.' });
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot change profile photos.' });
      return;
    }
    setAvatarBusy(true);
    setToast(null);
    try {
      const compressed = await compressProfileImage(file);
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarBase64: compressed }),
      });
      await onRefresh();
      setToast({ type: 'ok', text: 'Profile photo updated.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not update profile photo.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (isPreview) return;
    setAvatarBusy(true);
    setToast(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ clearAvatar: true }),
      });
      await onRefresh();
      setToast({ type: 'ok', text: 'Profile photo removed.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not remove photo.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot edit member profile.' });
      return;
    }
    const phoneCheck = normalizeAndValidateMobile(profPhone, false);
    if (!phoneCheck.valid) {
      setToast({ type: 'err', text: phoneCheck.error || 'Enter a valid mobile number (e.g. +91 98765 43210).' });
      return;
    }
    setProfPhone(phoneCheck.formatted);
    setProfSaving(true);
    setToast(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profName,
          phone: phoneCheck.formatted,
          roomOrHostel: profRoom,
          dietaryPreference: profDiet,
          emergencyContact: profEmergency,
          dietaryNotes: profNotes,
        }),
      });
      await onRefresh();
      setToast({ type: 'ok', text: 'Profile and dietary preferences saved.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not save profile.' });
    } finally {
      setProfSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      setToast({ type: 'err', text: 'Preview mode cannot change password.' });
      return;
    }
    setPwSaving(true);
    setToast(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: curPassword,
          newPassword,
        }),
      });
      setCurPassword('');
      setNewPassword('');
      setToast({ type: 'ok', text: 'Account password updated successfully.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not update password.' });
    } finally {
      setPwSaving(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      setToast({ type: 'err', text: 'Sign in as a Member to submit meal ratings.' });
      return;
    }
    setFbSubmitting(true);
    setToast(null);
    try {
      const res = await apiFetch<{ dailySummary?: DailyFoodRatingSummary; updated?: boolean }>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          date: todayIST,
          mealType: fbMeal,
          rating: fbRating,
          comment: fbComment.trim(),
        }),
      });
      setFbComment('');
      if (res.dailySummary && ratingDate === todayIST) {
        setDailySummaryState(res.dailySummary);
        syncDraftsFromSummary(res.dailySummary);
      }
      await onRefresh();
      setToast({ type: 'ok', text: res.updated ? 'Meal rating updated. Thank you!' : 'Meal rating saved. Thank you!' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not post feedback.' });
    } finally {
      setFbSubmitting(false);
    }
  };

  const handleSaveDailyMealRating = async (mealType: MealType) => {
    if (isPreview) {
      setToast({ type: 'err', text: 'Sign in as a Member to rate Lunch or Dinner.' });
      return;
    }
    const draft = mealDrafts[mealType];
    if (draft.rating < 1 || draft.rating > 5) {
      setToast({ type: 'err', text: `Tap 1–5 stars to rate ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'}.` });
      return;
    }
    setRatingSavingMeal(mealType);
    setToast(null);
    try {
      const res = await apiFetch<{ updated?: boolean; dailySummary: DailyFoodRatingSummary }>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          date: ratingDate,
          mealType,
          rating: draft.rating,
          tasteRating: draft.tasteRating > 0 ? draft.tasteRating : undefined,
          hygieneRating: draft.hygieneRating > 0 ? draft.hygieneRating : undefined,
          quantityRating: draft.quantityRating > 0 ? draft.quantityRating : undefined,
          tags: draft.tags.length > 0 ? draft.tags : undefined,
          comment: draft.comment.trim(),
        }),
      });
      setDailySummaryState(res.dailySummary);
      syncDraftsFromSummary(res.dailySummary);
      await onRefresh();
      setToast({
        type: 'ok',
        text: `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} rating ${res.updated ? 'updated' : 'submitted'} for ${
          ratingDate === todayIST ? 'today' : formatShortDate(ratingDate)
        }.`,
      });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not save meal rating.' });
    } finally {
      setRatingSavingMeal(null);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setTktSubmitting(true);
    setToast(null);
    try {
      await apiFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category: tktCategory,
          subject: tktSubject,
          description: tktDesc,
        }),
      });
      setTktSubject('');
      setTktDesc('');
      await onRefresh();
      setToast({ type: 'ok', text: 'Support ticket created. Mess management has been notified.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Could not submit ticket.' });
    } finally {
      setTktSubmitting(false);
    }
  };

  // Helper getters
  const activeMenu = upcomingMenus.find((m) => m.date === selectedMenuDate) ?? todaySchedule;
  const myTodayAttendance = attendance.find((a) => a.date === todayIST && a.memberId === user.id) ?? attendance.find((a) => a.date === todayIST);
  const getRsvp = (date: string, meal: MealType): 'EAT' | 'SKIP' =>
    rsvps.find((r) => r.date === date && r.mealType === meal)?.choice ?? 'EAT';

  // Calendar computation for selectedMonth
  const [calYear, calMon] = selectedMonth.split('-').map(Number);
  const daysInMonth = calYear && calMon ? new Date(Date.UTC(calYear, calMon, 0)).getUTCDate() : 30;
  const firstWeekday = calYear && calMon ? new Date(Date.UTC(calYear, calMon - 1, 1)).getUTCDay() : 0;

  const myAttRecords = attendance.filter((a) => a.memberId === user.id || !isPreview);
  const myPresentCount = myAttRecords.filter((a) => a.status === 'PRESENT').length;
  const myAbsentCount = myAttRecords.filter((a) => a.status === 'ABSENT').length;
  const myLeaveCount = myAttRecords.filter((a) => a.status === 'ON_LEAVE').length;
  const myLunchInCount = myAttRecords.filter((a) => Boolean(a.lunchCheckIn)).length;
  const myLunchOutCount = myAttRecords.filter((a) => Boolean(a.lunchCheckIn?.checkedOutAt)).length;
  const myDinnerInCount = myAttRecords.filter((a) => Boolean(a.dinnerCheckIn)).length;
  const myDinnerOutCount = myAttRecords.filter((a) => Boolean(a.dinnerCheckIn?.checkedOutAt)).length;

  const selectedCalRec = myAttRecords.find((a) => a.date === selectedCalDate);
  const guestRate = messConfig.mealCutoff.guestPlateRateInr ?? 80;

  const shiftMonth = (delta: number) => {
    if (!calYear || !calMon) return;
    const dt = new Date(Date.UTC(calYear, calMon - 1 + delta, 1));
    const ym = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    onMonthChange(ym);
  };

  const navTabs: Array<{ id: MemberTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t('member.home'), icon: Home },
    { id: 'pass', label: t('member.pass'), icon: QrCode },
    { id: 'calendar', label: t('member.calendar'), icon: CalendarDays },
    { id: 'wallet', label: t('member.wallet'), icon: Wallet },
    { id: 'profile', label: t('member.profile'), icon: UserIcon },
  ];

  const planType = user.mealPlanType ?? 'FULL_TIME';
  const isLunchAllowed = planType === 'FULL_TIME' || planType === 'LUNCH_ONLY';
  const isDinnerAllowed = planType === 'FULL_TIME' || planType === 'DINNER_ONLY';
  const planLabel =
    planType === 'LUNCH_ONLY'
      ? 'One Time · Lunch Only'
      : planType === 'DINNER_ONLY'
        ? 'One Time · Dinner Only'
        : 'Full Time · Lunch + Dinner';

  // Last 7 days dining pattern from live attendance
  const last7DaysPattern = Array.from({ length: 7 }, (_, idx) => {
    const base = new Date(`${todayIST}T00:00:00Z`);
    base.setUTCDate(base.getUTCDate() - (6 - idx));
    const dateStr = base.toISOString().slice(0, 10);
    const shortDay = base.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
    const rec = myAttRecords.find((a) => a.date === dateStr);
    const hasLunch = Boolean(rec?.lunchCheckIn);
    const hasDinner = Boolean(rec?.dinnerCheckIn);
    return { date: dateStr, shortDay, hasLunch, hasDinner };
  });

  // Live notification items aggregated from real mess notices, payments, leaves, guest requests & tickets
  const notificationItems = [
    ...notices.map((n) => ({
      id: `notice-${n.id}`,
      category: 'MESS' as const,
      title: n.priority === 'URGENT' ? `Urgent: ${n.title}` : n.title,
      body: n.body,
      date: n.createdAt.slice(0, 10),
      tone: n.priority === 'URGENT' ? ('amber' as const) : ('emerald' as const),
    })),
    ...payments.slice(0, 5).map((p) => ({
      id: `pay-${p.id}`,
      category: 'PAYMENTS' as const,
      title:
        p.status === 'VERIFIED'
          ? `Payment Verified (${formatINR(p.amount)})`
          : p.status === 'REJECTED'
            ? `Payment Rejected (${formatINR(p.amount)})`
            : `Payment Pending Verification (${formatINR(p.amount)})`,
      body: `${p.month} · Receipt ${p.receiptNumber}${p.utrOrRef ? ` · UTR ${p.utrOrRef}` : ''}`,
      date: (p.verifiedAt ?? p.createdAt).slice(0, 10),
      tone: p.status === 'VERIFIED' ? ('emerald' as const) : p.status === 'REJECTED' ? ('rose' as const) : ('amber' as const),
    })),
    ...leaves.slice(0, 4).map((lv) => ({
      id: `leave-${lv.id}`,
      category: 'MESS' as const,
      title: `Leave Request ${lv.status}`,
      body: `${lv.startDate} to ${lv.endDate}${lv.reason ? ` — ${lv.reason}` : ''}`,
      date: lv.createdAt.slice(0, 10),
      tone: lv.status === 'APPROVED' ? ('emerald' as const) : lv.status === 'REJECTED' ? ('rose' as const) : ('amber' as const),
    })),
    ...guestRequests.slice(0, 4).map((g) => ({
      id: `guest-${g.id}`,
      category: 'MESS' as const,
      title: `Guest Meal ${g.status}`,
      body: `${g.guestCount} plate(s) for ${g.mealType} on ${g.date}`,
      date: g.createdAt.slice(0, 10),
      tone: g.status === 'APPROVED' ? ('emerald' as const) : g.status === 'REJECTED' ? ('rose' as const) : ('amber' as const),
    })),
    ...tickets.slice(0, 4).map((tk) => ({
      id: `tkt-${tk.id}`,
      category: 'TICKETS' as const,
      title: `Ticket ${tk.status}: ${tk.subject}`,
      body: tk.adminNote ? `Admin Reply: ${tk.adminNote}` : tk.description,
      date: (tk.updatedAt || tk.createdAt).slice(0, 10),
      tone: tk.status === 'RESOLVED' ? ('emerald' as const) : ('amber' as const),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const filteredNotifications =
    notifFilter === 'ALL'
      ? notificationItems
      : notificationItems.filter((item) => item.category === notifFilter);

  const todaySpecialDishes = [
    ...(todaySchedule?.lunch?.status === 'ON' ? todaySchedule.lunch.items.slice(0, 2) : []),
    ...(todaySchedule?.dinner?.status === 'ON' ? todaySchedule.dinner.items.slice(0, 2) : []),
  ];

  const attendancePct = daysInMonth > 0 ? Math.min(100, Math.round((myPresentCount / daysInMonth) * 100)) : 0;
  const lunchPct = daysInMonth > 0 ? Math.min(100, Math.round((myLunchInCount / daysInMonth) * 100)) : 0;
  const dinnerPct = daysInMonth > 0 ? Math.min(100, Math.round((myDinnerInCount / daysInMonth) * 100)) : 0;

  const renderShiftTrackerCard = (mealType: MealType) => {
    const allowed = mealType === 'LUNCH' ? isLunchAllowed : isDinnerAllowed;
    const slot = mealType === 'LUNCH' ? myTodayAttendance?.lunchCheckIn : myTodayAttendance?.dinnerCheckIn;
    const menuSlot = mealType === 'LUNCH' ? todaySchedule?.lunch : todaySchedule?.dinner;
    const isOn = (menuSlot?.status ?? 'ON') === 'ON';
    const label = mealType === 'LUNCH' ? t('member.lunchShift') : t('member.dinnerShift');
    const windowStr =
      mealType === 'LUNCH' ? messConfig.mealCutoff.lunchServingWindow : messConfig.mealCutoff.dinnerServingWindow;

    const checkedIn = Boolean(slot?.checkedInAt);
    const checkedOut = Boolean(slot?.checkedOutAt);
    const duration = formatDurationMinutes(slot?.checkedInAt, slot?.checkedOutAt);

    if (!allowed) {
      return (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5 flex flex-col justify-between gap-3 opacity-85">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white">{label}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">{windowStr}</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <Lock className="h-3 w-3" />
              {planType === 'LUNCH_ONLY' ? 'Not in Lunch-Only Plan' : 'Not in Dinner-Only Plan'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your active student plan covers {planType === 'LUNCH_ONLY' ? 'Lunch only' : 'Dinner only'}. Need an extra meal today? Request a Guest Plate below.
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <motion.span
              key={`${mealType}-${checkedOut ? 'out' : checkedIn ? 'in' : 'idle'}`}
              initial={{ scale: 0.85, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                checkedIn || checkedOut
                  ? mealType === 'LUNCH'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'bg-sky-600 text-white shadow-xs'
                  : mealType === 'LUNCH'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                    : 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
              }`}
            >
              {mealType === 'LUNCH' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </motion.span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">{label}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">{windowStr}</p>
            </div>
          </div>
          <motion.span
            key={`${mealType}-badge-${checkedOut ? 'out' : checkedIn ? 'in' : 'idle'}`}
            initial={{ opacity: 0, y: -3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className={`inline-flex items-center gap-1 text-[11px] font-semibold font-mono tabular-nums shrink-0 ${
              checkedOut
                ? 'text-teal-700 dark:text-emerald-400'
                : checkedIn
                  ? mealType === 'LUNCH'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-sky-600 dark:text-sky-400'
                  : isOn
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {(checkedIn || checkedOut) && <CheckCircle2 className="h-3.5 w-3.5" />}
            {checkedOut
              ? `Completed${duration ? ` · ${duration}` : ''}`
              : checkedIn
                ? 'Marked ✓'
                : isOn
                  ? 'Pending Entry'
                  : 'Meal OFF'}
          </motion.span>
        </div>

        {/* 2-Step Shift Progress Indicator */}
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <motion.div
            initial={false}
            animate={{ width: checkedOut ? '100%' : checkedIn ? '55%' : '0%' }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className={`h-full rounded-full ${
              checkedOut
                ? 'bg-[#1B5E3A]'
                : checkedIn
                  ? mealType === 'LUNCH'
                    ? 'bg-gradient-to-r from-[#F96E2A] to-amber-500'
                    : 'bg-gradient-to-r from-[#0EA5E9] to-[#1D5ED8]'
                  : 'bg-transparent'
            }`}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-2.5 py-2">
            <span className="block text-[10px] text-slate-400 font-sans">Check-In</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {checkedIn ? formatTimeIST(slot?.checkedInAt) : '—'}
            </span>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-2.5 py-2">
            <span className="block text-[10px] text-slate-400 font-sans">Check-Out</span>
            <span className={`font-semibold ${checkedOut ? 'text-teal-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}`}>
              {checkedOut ? formatTimeIST(slot?.checkedOutAt) : '—'}
            </span>
          </div>
        </div>

        {checkedIn && !checkedOut ? (
          <button
            type="button"
            disabled={checkOutBusy === mealType}
            onClick={() => void handleSelfCheckOut(mealType)}
            className="min-h-[38px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {checkOutBusy === mealType ? 'Checking Out...' : `Check Out ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'}`}
          </button>
        ) : !checkedIn && isOn ? (
          <button
            type="button"
            onClick={() => {
              setQrAction('CHECK_IN');
              setActiveTab('pass');
            }}
            className="min-h-[38px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 dark:border-emerald-800 bg-teal-50 dark:bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-emerald-300 hover:bg-teal-100 cursor-pointer"
          >
            <LogIn className="h-3.5 w-3.5" />
            Check In {mealType === 'LUNCH' ? 'Lunch' : 'Dinner'}
          </button>
        ) : (
          <div className="min-h-[38px] flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs font-medium text-slate-500 dark:text-slate-400">
            {checkedOut ? `Logged via ${slot?.method || 'QR'} → ${slot?.checkOutMethod || 'SELF'}` : 'Service paused today'}
          </div>
        )}
      </div>
    );
  };

  const renderMealBookingCard = (mealType: MealType) => {
    const allowed = mealType === 'LUNCH' ? isLunchAllowed : isDinnerAllowed;
    const slot = mealType === 'LUNCH' ? activeMenu?.lunch : activeMenu?.dinner;
    const isOn = (slot?.status ?? 'ON') === 'ON';
    const label = mealType === 'LUNCH' ? 'Lunch' : 'Dinner';
    const servingWindow =
      mealType === 'LUNCH' ? messConfig.mealCutoff.lunchServingWindow : messConfig.mealCutoff.dinnerServingWindow;
    const cutoff = mealType === 'LUNCH' ? messConfig.mealCutoff.lunchCutoffTime : messConfig.mealCutoff.dinnerCutoffTime;
    const countdown = getCutoffCountdownLabel(cutoff, currentTimeIST, selectedMenuDate, todayIST);
    const pastCutoff =
      selectedMenuDate < todayIST || (selectedMenuDate === todayIST && currentTimeIST > cutoff);
    const existingRsvp = rsvps.find((r) => r.date === selectedMenuDate && r.mealType === mealType);
    const choice = existingRsvp?.choice ?? 'EAT';
    const diningMode: DiningMode =
      existingRsvp?.diningMode === 'TIFFIN_PARCEL'
        ? 'TIFFIN_PARCEL'
        : existingRsvp?.diningMode === 'DINE_IN'
          ? 'DINE_IN'
          : defaultDiningMode;
    const busyKey = `${selectedMenuDate}_${mealType}`;
    const noteDraft = parcelNotes[busyKey] ?? existingRsvp?.parcelNote ?? '';
    const checkInObj =
      selectedMenuDate === todayIST
        ? mealType === 'LUNCH'
          ? myTodayAttendance?.lunchCheckIn
          : myTodayAttendance?.dinnerCheckIn
        : undefined;

    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{label}</span>
                <span aria-hidden="true">·</span>
                <span>{servingWindow}</span>
              </div>
              <p className={`mt-1 text-xs font-semibold ${isOn ? 'text-teal-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                {isOn ? 'Service ON' : 'Service OFF Today'}
              </p>
            </div>
            {!allowed ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <Lock className="h-3 w-3" />
                {planType === 'LUNCH_ONLY' ? 'Not in Lunch-Only Plan' : 'Not in Dinner-Only Plan'}
              </span>
            ) : checkInObj ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                {checkInObj.checkedOutAt ? 'In & Out ✓' : 'Checked In'}
              </span>
            ) : null}
          </div>

          {!isOn ? (
            <div className="mt-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200">
              {slot?.note || `${label} is closed for this date. Excluded from absence penalties.`}
            </div>
          ) : (
            <div className="mt-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Dishes</p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
                {slot?.items && slot.items.length > 0 ? slot.items.join(' · ') : 'Menu items will be posted shortly.'}
              </p>
            </div>
          )}
        </div>

        {isOn && !allowed && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              {planType === 'LUNCH_ONLY' ? 'Not in Lunch-Only Plan' : 'Not in Dinner-Only Plan'} — contact Mess Admin to upgrade to Full Time.
            </span>
          </div>
        )}

        {isOn && allowed && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {countdown}
              </span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {choice === 'SKIP'
                  ? 'Skipped'
                  : diningMode === 'TIFFIN_PARCEL'
                    ? 'Tiffin / Parcel'
                    : 'Dine-In Opted'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                disabled={pastCutoff || rsvpBusy === busyKey}
                onClick={() => void handleRsvp(selectedMenuDate, mealType, 'EAT', diningMode)}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  choice === 'EAT'
                    ? 'bg-[#1B5E3A] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
                }`}
              >
                {t('member.eating')}
              </button>
              <button
                type="button"
                disabled={pastCutoff || rsvpBusy === busyKey}
                onClick={() => void handleRsvp(selectedMenuDate, mealType, 'SKIP', 'DINE_IN')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  choice === 'SKIP'
                    ? 'bg-slate-900 dark:bg-slate-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
                }`}
              >
                {t('member.skip')}
              </button>
            </div>

            {/* Dine-In vs Tiffin / Parcel Selector */}
            {choice === 'EAT' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={pastCutoff || rsvpBusy === busyKey}
                    onClick={() => void handleRsvp(selectedMenuDate, mealType, 'EAT', 'DINE_IN')}
                    className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      diningMode === 'DINE_IN'
                        ? 'bg-white dark:bg-slate-900 text-[#1B5E3A] dark:text-emerald-400 border border-[#1B5E3A]/40 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Utensils className="h-3 w-3" />
                    Dine-In Hall
                  </button>
                  <button
                    type="button"
                    disabled={pastCutoff || rsvpBusy === busyKey}
                    onClick={() => void handleRsvp(selectedMenuDate, mealType, 'EAT', 'TIFFIN_PARCEL', noteDraft)}
                    className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      diningMode === 'TIFFIN_PARCEL'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Package className="h-3 w-3" />
                    Tiffin / Parcel
                  </button>
                </div>

                {diningMode === 'TIFFIN_PARCEL' && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-[#1B5E3A] dark:text-emerald-400">
                        {existingRsvp?.parcelCode || 'TIF-BOX'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          existingRsvp?.parcelStatus === 'PICKED_UP'
                            ? 'bg-emerald-100 text-[#1B5E3A] dark:bg-emerald-950/70 dark:text-emerald-300'
                            : existingRsvp?.parcelStatus === 'PACKED'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                        }`}
                      >
                        {(existingRsvp?.parcelStatus ?? 'REQUESTED').replace('_', ' ')}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={100}
                        disabled={pastCutoff}
                        value={noteDraft}
                        onChange={(e) => setParcelNotes({ ...parcelNotes, [busyKey]: e.target.value })}
                        placeholder="Optional note (e.g., extra phulka, 1:15 PM pickup)"
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={pastCutoff || rsvpBusy === busyKey}
                        onClick={() => void handleRsvp(selectedMenuDate, mealType, 'EAT', 'TIFFIN_PARCEL', noteDraft)}
                        className="rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`${
        isPreview
          ? 'bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col h-full'
          : 'min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200'
      }`}
    >
      {!isPreview && (
        <MealMarkedOverlay
          event={mealMarkedFeedback}
          onDismiss={() => setMealMarkedFeedback(null)}
        />
      )}
      {isPreview && (
        <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs shrink-0">
          <span className="font-medium truncate">
            Member Mobile App Preview · Live Mess Data ({messConfig.name})
          </span>
          {onClosePreview && (
            <button
              type="button"
              onClick={onClosePreview}
              className="rounded-md bg-white/15 px-2.5 py-1 font-semibold hover:bg-white/25 cursor-pointer whitespace-nowrap"
            >
              Close Preview
            </button>
          )}
        </div>
      )}

      {/* Top Sticky Member Bar */}
      <header className="sticky top-0 z-30 h-12 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 lg:px-6 flex items-center justify-between gap-3 shrink-0 pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size="sm" variant={theme === 'dark' ? 'inverted' : 'default'} />
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
            {messConfig.name}
          </span>
        </div>

        {/* Desktop Horizontal Member Nav */}
        {!isPreview && (
          <nav className="hidden lg:flex items-center gap-1" aria-label="Member navigation">
            {navTabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#1B5E3A] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#F7F6F1] dark:hover:bg-slate-800 hover:text-[#1B5E3A] dark:hover:text-emerald-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {!isPreview && <PWAInstallButton variant="compact" />}
          {!isPreview && (
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="relative min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              title="Notifications"
              aria-label="Open notifications"
            >
              <Bell className="h-4 w-4" />
              {notificationItems.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-3.5 px-1 rounded-full bg-[#F96E2A] text-white font-mono text-[9px] font-bold flex items-center justify-center">
                  {notificationItems.length > 9 ? '9+' : notificationItems.length}
                </span>
              )}
            </button>
          )}
          {!isPreview && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('profile');
                setProfileSubTab('SETTINGS');
              }}
              className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border cursor-pointer ${
                activeTab === 'profile' && profileSubTab === 'SETTINGS'
                  ? 'border-[#1B5E3A] bg-[#1B5E3A] text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
              title="Settings, Language, Theme & Get App"
              aria-label="Open member settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
          {user.avatarUrl && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('profile');
                setProfileSubTab('DETAILS');
              }}
              className="hidden sm:inline-flex items-center cursor-pointer"
              title={user.name}
            >
              <img
                src={resolveApiUrl(user.avatarUrl)}
                alt={user.name}
                className="h-6 w-6 rounded-full object-cover border border-emerald-200 dark:border-slate-700"
              />
            </button>
          )}
          <span className="hidden md:inline font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
            {user.memberCode}
          </span>
          {!isPreview && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label={t('member.signOut')}
              title={t('member.signOut')}
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Scrollable Main Content */}
      <main className={`flex-1 w-full mx-auto px-3 py-3.5 ${isPreview ? 'max-w-md pb-20 overflow-y-auto' : 'max-w-6xl lg:px-6 lg:py-5 pb-20 lg:pb-8'} space-y-3.5`}>
        {toast && (
          <div
            role="status"
            className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
              toast.type === 'ok'
                ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
            }`}
          >
            <span className="flex-1 min-w-0 leading-relaxed">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
              aria-label="Dismiss message"
              title="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* TAB 1: HOME */}
        {activeTab === 'home' && (
          <div key="home" className="space-y-3.5 mm-page-transition">
            {!isPreview && <PWAInstallBanner />}
            {/* Compact Hero Greeting & Live Stats */}
            <section className="rounded-2xl bg-gradient-to-br from-[#114228] via-[#1B5E3A] to-[#0E3621] text-white p-3.5 sm:px-4 sm:py-3.5 shadow-md space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {user.avatarUrl ? (
                    <img
                      src={resolveApiUrl(user.avatarUrl)}
                      alt={user.name}
                      className="h-10 w-10 rounded-xl object-cover border border-white/30 bg-white shrink-0"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-xl bg-white/15 border border-white/25 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                      {user.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] text-emerald-200 font-semibold truncate">
                      {messConfig.name} · {user.dietaryPreference} · {user.roomOrHostel || 'Resident'}
                    </p>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-0.5">
                      <h1 className="font-display text-base sm:text-lg font-extrabold tracking-tight leading-tight">
                        {t('member.hello')}, {user.name.split(' ')[0]}
                      </h1>
                      <span className="text-[11px] text-emerald-100/80 font-mono tabular-nums">
                        {user.memberCode} · {formatShortDate(todayIST)}
                      </span>
                      <span className="inline-flex items-center rounded bg-white/15 border border-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 leading-none">
                        {planLabel}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('pass')}
                    className="min-h-[38px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-lg bg-[#F96E2A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#e45c1a] shadow-sm cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {t('member.scanPass')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('wallet')}
                    className="min-h-[38px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-lg bg-white/10 border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer font-mono tabular-nums"
                  >
                    Due: {formatINR(myInvoice?.netPayable ?? 0)}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-[11px]">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] sm:text-[11px] text-emerald-200/80 truncate">Present ({selectedMonth})</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">{myPresentCount} days</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] sm:text-[11px] text-emerald-200/80 truncate">Shifts Logged</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-amber-300 tabular-nums">
                    L {myLunchInCount} · D {myDinnerInCount}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] sm:text-[11px] text-emerald-200/80 truncate">Rebate Earned</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                    −{formatINR(myInvoice?.rebateAmount ?? 0)}
                  </span>
                </div>
              </div>
            </section>

            {/* Wallet Quick Summary + 2x2 Mobile / 4x1 Desktop Quick Action Buttons */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex flex-col justify-between gap-3 shadow-2xs">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Current Month Fee Balance ({selectedMonth})
                  </p>
                  <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatINR(myInvoice?.netPayable ?? 0)}
                    <span className="ml-2 text-xs font-medium text-[#1B5E3A] dark:text-emerald-400">
                      {myInvoice?.status ?? 'PENDING'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('wallet')}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer shrink-0"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Pay / Ledger
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('pass')}
                  className="min-h-[52px] sm:min-h-[48px] flex items-center sm:flex-col sm:justify-center gap-2.5 sm:gap-1 rounded-xl border border-emerald-900/10 dark:border-slate-700/80 bg-[#F4FAF6] dark:bg-slate-800/70 px-3 py-2 text-left sm:text-center hover:bg-emerald-100/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span className="h-8 w-8 rounded-lg bg-white dark:bg-slate-900 border border-emerald-900/10 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <QrCode className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">My Pass</span>
                    <span className="block sm:hidden text-[10px] text-slate-500 dark:text-slate-400 truncate">QR Entry</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('member-menu-section')?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="min-h-[52px] sm:min-h-[48px] flex items-center sm:flex-col sm:justify-center gap-2.5 sm:gap-1 rounded-xl border border-emerald-900/10 dark:border-slate-700/80 bg-[#F4FAF6] dark:bg-slate-800/70 px-3 py-2 text-left sm:text-center hover:bg-emerald-100/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span className="h-8 w-8 rounded-lg bg-white dark:bg-slate-900 border border-emerald-900/10 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <Utensils className="h-4 w-4 text-[#F96E2A]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">Menu</span>
                    <span className="block sm:hidden text-[10px] text-slate-500 dark:text-slate-400 truncate">Today&apos;s Meal</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('calendar')}
                  className="min-h-[52px] sm:min-h-[48px] flex items-center sm:flex-col sm:justify-center gap-2.5 sm:gap-1 rounded-xl border border-emerald-900/10 dark:border-slate-700/80 bg-[#F4FAF6] dark:bg-slate-800/70 px-3 py-2 text-left sm:text-center hover:bg-emerald-100/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span className="h-8 w-8 rounded-lg bg-white dark:bg-slate-900 border border-emerald-900/10 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <CalendarDays className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">Leaves</span>
                    <span className="block sm:hidden text-[10px] text-slate-500 dark:text-slate-400 truncate">Absence &amp; Off</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('profile');
                    setProfileSubTab('SETTINGS');
                  }}
                  className="min-h-[52px] sm:min-h-[48px] flex items-center sm:flex-col sm:justify-center gap-2.5 sm:gap-1 rounded-xl border border-emerald-900/10 dark:border-slate-700/80 bg-[#F4FAF6] dark:bg-slate-800/70 px-3 py-2 text-left sm:text-center hover:bg-emerald-100/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span className="h-8 w-8 rounded-lg bg-white dark:bg-slate-900 border border-emerald-900/10 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <Settings className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">Settings</span>
                    <span className="block sm:hidden text-[10px] text-slate-500 dark:text-slate-400 truncate">Theme &amp; App</span>
                  </span>
                </button>
              </div>
            </section>

            {/* Live Mess Crowd Meter (with SVG Ring) + 7-Day Dining Pattern & Streak */}
            {insightsError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200"
              >
                <span className="flex-1 min-w-0 leading-relaxed">{insightsError}</span>
                <button
                  type="button"
                  onClick={() => setInsightsError('')}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                  aria-label="Dismiss message"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {diningInsights && (
              <section className={`grid grid-cols-1 ${isPreview ? '' : 'md:grid-cols-12'} gap-3.5`}>
                {/* Live Mess Crowd Meter */}
                <div className={`${isPreview ? '' : 'md:col-span-5'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Live Dining Hall Crowd Meter
                      </h2>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                        diningInsights.crowdLevel === 'PEAK'
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                          : diningInsights.crowdLevel === 'MODERATE'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300'
                      }`}
                    >
                      {diningInsights.crowdLevel}
                    </span>
                  </div>

                  <div className="flex items-center gap-3.5">
                    <CircularProgressRing
                      percent={diningInsights.occupancyPercent}
                      strokeColor={
                        diningInsights.crowdLevel === 'PEAK'
                          ? '#F96E2A'
                          : diningInsights.crowdLevel === 'MODERATE'
                            ? '#D97706'
                            : '#1B5E3A'
                      }
                      sizeClass="h-14 w-14"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {diningInsights.currentlyDiningCount}{' '}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          / {diningInsights.activeCapacity} dining ({diningInsights.currentShiftIST})
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {diningInsights.crowdLevel === 'PEAK'
                          ? 'Peak rush right now — grab a Tiffin or visit in 15 mins.'
                          : diningInsights.crowdLevel === 'MODERATE'
                            ? 'Moderate crowd — tables moving smoothly.'
                            : 'Low crowd — plenty of open seating right now.'}
                      </p>
                    </div>
                  </div>

                  {todaySpecialDishes.length > 0 && (
                    <div className="rounded-xl bg-[#FFF6F0] dark:bg-orange-950/30 border border-orange-200/80 dark:border-orange-900/50 px-3 py-1.5 text-xs flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#C2410C] dark:text-orange-300 shrink-0">
                        Today&apos;s Special:
                      </span>
                      <span className="text-slate-800 dark:text-slate-200 truncate">
                        {todaySpecialDishes.join(' · ')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Member Streak, Monthly Plates & 7-Day Dining Pattern */}
                <div className={`${isPreview ? '' : 'md:col-span-7'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Flame className="h-4 w-4 text-[#F96E2A]" />
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Dining Streak &amp; 7-Day Pattern
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 dark:bg-orange-950/60 px-2 py-0.5 font-mono text-xs font-bold text-[#F96E2A]">
                      <Flame className="h-3 w-3" />
                      {diningInsights.currentStreakDays}d streak
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-xl bg-[#F4FAF6] dark:bg-slate-800/70 border border-emerald-900/10 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">Lunch Plates</span>
                      <span className="font-mono text-sm font-extrabold text-[#1B5E3A] dark:text-emerald-400 tabular-nums">
                        {diningInsights.monthLunchCount}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#F4FAF6] dark:bg-slate-800/70 border border-emerald-900/10 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">Dinner Plates</span>
                      <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {diningInsights.monthDinnerCount}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#F4FAF6] dark:bg-slate-800/70 border border-emerald-900/10 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">Tiffins Packed</span>
                      <span className="font-mono text-sm font-extrabold text-[#F96E2A] tabular-nums">
                        {diningInsights.monthTiffinCount}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#F4FAF6] dark:bg-slate-800/70 border border-emerald-900/10 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">Avg Rating</span>
                      <span className="font-mono text-sm font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                        {diningInsights.avgMealRatingGiven > 0 ? `${diningInsights.avgMealRatingGiven}/5` : '—'}
                      </span>
                    </div>
                  </div>

                  {/* 7-Day Lunch & Dinner Pattern Bars */}
                  <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">7-Day Shift Pattern</span>
                      <span className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-xs bg-[#F96E2A]" /> Lunch
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-xs bg-[#1B5E3A]" /> Dinner
                        </span>
                      </span>
                    </div>
                    <div className="grid grid-cols-7 gap-2 items-end h-12">
                      {last7DaysPattern.map((d) => (
                        <div key={d.date} className="flex flex-col items-center justify-end gap-1 h-full">
                          <div className="flex items-end gap-1 h-7">
                            <div
                              title={`${d.shortDay} Lunch: ${d.hasLunch ? 'Present' : 'Not logged'}`}
                              className={`w-2 rounded-t transition-all ${
                                d.hasLunch ? 'h-6 bg-[#F96E2A]' : 'h-1.5 bg-slate-200 dark:bg-slate-800'
                              }`}
                            />
                            <div
                              title={`${d.shortDay} Dinner: ${d.hasDinner ? 'Present' : 'Not logged'}`}
                              className={`w-2 rounded-t transition-all ${
                                d.hasDinner ? 'h-6 bg-[#1B5E3A] dark:bg-emerald-500' : 'h-1.5 bg-slate-200 dark:bg-slate-800'
                              }`}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {d.shortDay.slice(0, 2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Today's Two-Time Lunch & Dinner Check-In / Check-Out Tracker */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {t('member.twoTimeTitle')}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{currentShiftIST} SHIFT</span>
              </div>
              <div className={`grid grid-cols-1 ${isPreview ? '' : 'md:grid-cols-2'} gap-4`}>
                {renderShiftTrackerCard('LUNCH')}
                {renderShiftTrackerCard('DINNER')}
              </div>
            </section>

            {/* Mess Noticeboard Highlight */}
            {notices.length > 0 && (
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <Megaphone className="h-4 w-4 text-orange-600" />
                    <span>Mess Noticeboard</span>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">{notices.length} active</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {notices.slice(0, 3).map((n) => (
                    <div key={n.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {n.priority === 'URGENT' ? 'Urgent: ' : ''}
                          {n.title}
                        </p>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {n.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* NEW FEATURE: Special Menu Polls (Member Voting) */}
            {polls.length > 0 && (
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Special Menu Polls
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {polls.filter((p) => p.status === 'OPEN').length} open
                  </span>
                </div>

                <div className={`grid grid-cols-1 ${isPreview ? '' : 'md:grid-cols-2'} gap-3`}>
                  {polls.slice(0, 4).map((poll) => (
                    <div
                      key={poll.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <span>
                          {poll.mealType} · {formatShortDate(poll.targetDate)}
                        </span>
                        <span
                          className={`font-sans font-bold ${
                            poll.status === 'OPEN'
                              ? 'text-[#1B5E3A] dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {poll.status} · {poll.totalVotes}v
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{poll.question}</p>
                      <div className="space-y-1.5">
                        {poll.options.map((opt) => {
                          const pct = poll.totalVotes > 0 ? Math.round((opt.voteCount / poll.totalVotes) * 100) : 0;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={poll.status !== 'OPEN' || pollVoteBusy === poll.id}
                              onClick={() => void handleVotePoll(poll.id, opt.id)}
                              className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer disabled:cursor-default ${
                                opt.votedByMe
                                  ? 'border-[#1B5E3A] dark:border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                              }`}
                            >
                              <div
                                className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                  opt.votedByMe
                                    ? 'bg-emerald-500/15 dark:bg-emerald-500/20'
                                    : 'bg-slate-200/50 dark:bg-slate-700/40'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                              <div className="relative flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                                  {opt.votedByMe && <Check className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />}
                                  {opt.label}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                  {pct}%
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Horizontal 7-Day Date Scroller */}
            <section id="member-menu-section" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {t('member.menuBooking')}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{currentTimeIST} IST</span>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {upcomingMenus.map((m) => {
                  const active = m.date === selectedMenuDate;
                  const dt = new Date(`${m.date}T00:00:00Z`);
                  const dayLabel = dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
                  return (
                    <button
                      key={m.date}
                      type="button"
                      onClick={() => setSelectedMenuDate(m.date)}
                      className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#1B5E3A] text-white'
                          : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{m.date === todayIST ? 'Today' : dayLabel}</span>
                      <span className="ml-1.5 font-mono opacity-80">{m.date.slice(8)}</span>
                    </button>
                  );
                })}
              </div>

              <div className={`grid grid-cols-1 ${isPreview ? '' : 'md:grid-cols-2'} gap-4`}>
                {renderMealBookingCard('LUNCH')}
                {renderMealBookingCard('DINNER')}
              </div>
            </section>

            {/* Daily Lunch & Dinner Food Rating System */}
            <section id="member-food-rating-section" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Daily Food Rating (Lunch &amp; Dinner)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Rate daily kitchen quality, taste &amp; portion · Real mess-wide score
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {[0, -1, -2, -3].map((offset) => {
                    const d = shiftDateStrIST(todayIST, offset);
                    const active = d === ratingDate;
                    const label =
                      offset === 0
                        ? 'Today'
                        : offset === -1
                          ? 'Yesterday'
                          : new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              timeZone: 'UTC',
                            });
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setRatingDate(d)}
                        className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#1B5E3A] text-white'
                            : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {dailyRatingError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
                >
                  <span className="flex-1 min-w-0 leading-relaxed">{dailyRatingError}</span>
                  <button
                    type="button"
                    onClick={() => setDailyRatingError('')}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                    aria-label="Dismiss message"
                    title="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className={`grid grid-cols-1 ${isPreview ? '' : 'md:grid-cols-2'} gap-4`}>
                {(['LUNCH', 'DINNER'] as MealType[]).map((mealType) => {
                  const stat = mealType === 'LUNCH' ? dailySummaryState?.lunch : dailySummaryState?.dinner;
                  const draft = mealDrafts[mealType];
                  const isOff = stat?.mealStatus === 'OFF';
                  const hasRatedBefore = Boolean(stat?.myRating);
                  const servingWindow =
                    mealType === 'LUNCH'
                      ? messConfig.mealCutoff.lunchServingWindow
                      : messConfig.mealCutoff.dinnerServingWindow;

                  const setDraftField = <K extends keyof MealRatingDraft>(key: K, val: MealRatingDraft[K]) => {
                    setMealDrafts((prev) => ({
                      ...prev,
                      [mealType]: { ...prev[mealType], [key]: val },
                    }));
                  };

                  const toggleTag = (tagId: FoodQualityTag) => {
                    const exists = draft.tags.includes(tagId);
                    setDraftField(
                      'tags',
                      exists ? draft.tags.filter((tItem) => tItem !== tagId) : [...draft.tags, tagId]
                    );
                  };

                  return (
                    <div
                      key={mealType}
                      className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 flex flex-col justify-between gap-3.5"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 text-xs">
                              {mealType === 'LUNCH' ? (
                                <Sun className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                              ) : (
                                <Moon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                              )}
                              <span className="font-bold text-slate-900 dark:text-white">
                                {mealType === 'LUNCH' ? 'Lunch Rating' : 'Dinner Rating'}
                              </span>
                              <span aria-hidden="true" className="text-slate-400">·</span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {servingWindow}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                              {isOff
                                ? 'Service OFF for this shift'
                                : stat?.menuItems && stat.menuItems.length > 0
                                  ? stat.menuItems.join(' · ')
                                  : 'Menu items not posted yet'}
                            </p>
                          </div>

                          <div className="text-right shrink-0">
                            {dailyRatingLoading && !stat ? (
                              <span className="font-mono text-xs text-slate-400">Loading...</span>
                            ) : stat && stat.avgRating !== null ? (
                              <>
                                <p className="inline-flex items-center gap-1 font-mono text-sm font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                  {stat.avgRating.toFixed(1)}
                                </p>
                                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {stat.totalRatings} {stat.totalRatings === 1 ? 'rating' : 'ratings'}
                                </p>
                              </>
                            ) : (
                              <span className="font-mono text-[11px] text-slate-400">No ratings yet</span>
                            )}
                          </div>
                        </div>

                        {stat && stat.topTags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {stat.topTags.slice(0, 3).map((tg) => {
                              const label = FOOD_QUALITY_TAGS.find((item) => item.id === tg.tag)?.label || tg.tag;
                              return (
                                <span
                                  key={tg.tag}
                                  className="rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-medium"
                                >
                                  {label} ({tg.count})
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {isOff ? (
                          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                            Rating is closed because {mealType.toLowerCase()} service is OFF on this date.
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1" role="group" aria-label={`Rate ${mealType}`}>
                                {[1, 2, 3, 4, 5].map((starVal) => {
                                  const active = starVal <= draft.rating;
                                  return (
                                    <button
                                      key={starVal}
                                      type="button"
                                      onClick={() => setDraftField('rating', starVal)}
                                      aria-label={`${starVal} star`}
                                      className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-400 transition-transform active:scale-95 cursor-pointer"
                                    >
                                      <Star
                                        className={`h-5 w-5 ${
                                          active
                                            ? 'fill-amber-400 text-amber-500'
                                            : 'text-slate-300 dark:text-slate-600'
                                        }`}
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                              <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                {draft.rating > 0 ? `${draft.rating}/5` : 'Tap stars'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setDraftField('showDetails', !draft.showDetails)}
                                className="text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                {draft.showDetails ? 'Hide Taste / Hygiene / Note' : '+ Add Taste, Hygiene & Note'}
                              </button>
                              {hasRatedBefore && (
                                <span className="font-mono text-[11px] text-teal-700 dark:text-emerald-400 font-semibold">
                                  Rated {stat?.myRating?.rating}/5
                                </span>
                              )}
                            </div>

                            {draft.showDetails && (
                              <div className="space-y-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3">
                                <div className="grid grid-cols-3 gap-2">
                                  {(
                                    [
                                      { key: 'tasteRating', label: 'Taste' },
                                      { key: 'hygieneRating', label: 'Hygiene' },
                                      { key: 'quantityRating', label: 'Portion' },
                                    ] as const
                                  ).map((sub) => (
                                    <div key={sub.key} className="space-y-1">
                                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                        {sub.label}
                                      </p>
                                      <div className="grid grid-cols-5 gap-0.5">
                                        {[1, 2, 3, 4, 5].map((n) => (
                                          <button
                                            key={n}
                                            type="button"
                                            onClick={() =>
                                              setDraftField(sub.key, draft[sub.key] === n ? 0 : n)
                                            }
                                            className={`min-h-[30px] rounded text-[11px] font-mono font-bold cursor-pointer ${
                                              draft[sub.key] >= n
                                                ? 'bg-amber-400 text-slate-950'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                            }`}
                                          >
                                            {n}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                  {FOOD_QUALITY_TAGS.map((tg) => {
                                    const selected = draft.tags.includes(tg.id);
                                    return (
                                      <button
                                        key={tg.id}
                                        type="button"
                                        onClick={() => toggleTag(tg.id)}
                                        className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                          selected
                                            ? 'bg-[#1B5E3A] text-white'
                                            : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                        }`}
                                      >
                                        {tg.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <textarea
                                  rows={2}
                                  maxLength={400}
                                  value={draft.comment}
                                  onChange={(e) => setDraftField('comment', e.target.value)}
                                  placeholder={`Optional comment on ${mealType.toLowerCase()} taste or freshness...`}
                                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#1B5E3A] focus:outline-none"
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {!isOff && (
                        <button
                          type="button"
                          disabled={ratingSavingMeal === mealType || draft.rating < 1}
                          onClick={() => void handleSaveDailyMealRating(mealType)}
                          className="min-h-[44px] w-full rounded-xl bg-[#1B5E3A] px-4 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          {ratingSavingMeal === mealType
                            ? 'Saving Rating...'
                            : hasRatedBefore
                              ? `Update ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} Rating`
                              : `Submit ${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} Rating`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Guest Meal Plate Booking */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Book Guest Meal Plates</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Rate: <span className="font-mono font-semibold">{formatINR(guestRate)}/plate</span> · Billed to your monthly invoice upon approval.
                    </p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleGuestBooking} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={guestDate}
                    min={todayIST}
                    onChange={(e) => setGuestDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Shift</label>
                  <select
                    value={guestShift}
                    onChange={(e) => setGuestShift(e.target.value as MealType)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="LUNCH">Lunch</option>
                    <option value="DINNER">Dinner</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Plates</label>
                  <select
                    value={guestCount}
                    onChange={(e) => setGuestCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} ({formatINR(n * guestRate)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Guest Name / Note</label>
                  <input
                    type="text"
                    value={guestNote}
                    onChange={(e) => setGuestNote(e.target.value)}
                    placeholder="e.g., Friend visiting"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={guestBusy}
                    className="min-h-[38px] w-full rounded-xl bg-[#1B5E3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                  >
                    {guestBusy ? 'Sending...' : 'Request'}
                  </button>
                </div>
              </form>

              {guestRequests.length > 0 && (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {guestRequests.slice(0, 4).map((g) => (
                    <div key={g.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-medium text-slate-900 dark:text-white">
                          {g.date} · {g.mealType} ×{g.guestCount}
                        </span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">{formatINR(g.amountInr)}</span>
                        {g.note && <span className="ml-2 text-slate-400">· {g.note}</span>}
                      </div>
                      <span
                        className={`font-semibold ${
                          g.status === 'APPROVED'
                            ? 'text-teal-700 dark:text-emerald-400'
                            : g.status === 'REJECTED'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {g.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: DIGITAL MESS PASS & TWO-TIME QR CHECK-IN / CHECK-OUT */}
        {activeTab === 'pass' && (
          <div key="pass" className="space-y-4 mm-page-transition">
            <AnimatePresence>
              {lastCheckInConfirmation && (
                <MealMarkedInlineBanner
                  shift={lastCheckInConfirmation.shift}
                  event={lastCheckInConfirmation.event}
                  timestamp={lastCheckInConfirmation.timestamp}
                  onDismiss={() => setLastCheckInConfirmation(null)}
                />
              )}
            </AnimatePresence>

            <div className={`grid grid-cols-1 ${isPreview ? '' : 'lg:grid-cols-12'} gap-5`}>
              {/* Digital Member ID Card */}
              <section className={`${isPreview ? '' : 'lg:col-span-5'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden`}>
                <div className="bg-slate-900 dark:bg-slate-950 text-white p-5 flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-400">{messConfig.name}</p>
                    <h2 className="font-display text-lg font-bold mt-0.5">Digital Mess Pass</h2>
                  </div>
                  <span className="font-mono text-sm font-bold text-teal-400">{user.memberCode}</span>
                </div>

                <div className="p-5 flex flex-col items-center text-center space-y-4">
                  {memberQrUrl ? (
                    <img
                      src={memberQrUrl}
                      alt={`Mess Pass QR for ${user.memberCode}`}
                      className="h-44 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2"
                    />
                  ) : (
                    <div className="h-44 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-center p-3 text-xs text-rose-600 dark:text-rose-400">
                      {memberQrError || 'Loading signed Pass QR...'}
                    </div>
                  )}

                  <div>
                    <p className="font-display text-lg font-bold text-slate-900 dark:text-white">{user.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {user.dietaryPreference} · {user.roomOrHostel || 'Resident'} · {user.status}
                    </p>
                  </div>

                  <div className="w-full grid grid-cols-2 gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 text-left text-xs">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 space-y-1">
                      <p className="text-slate-500 dark:text-slate-400 font-medium">Today&apos;s Lunch</p>
                      <p className="font-semibold text-slate-900 dark:text-white font-mono text-[11px]">
                        {myTodayAttendance?.lunchCheckIn
                          ? `In ${formatTimeIST(myTodayAttendance.lunchCheckIn.checkedInAt)}${
                              myTodayAttendance.lunchCheckIn.checkedOutAt
                                ? ` → Out ${formatTimeIST(myTodayAttendance.lunchCheckIn.checkedOutAt)}`
                                : ' (Dining)'
                            }`
                          : getRsvp(todayIST, 'LUNCH') === 'SKIP'
                            ? 'Skipped'
                            : 'Opted In'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 space-y-1">
                      <p className="text-slate-500 dark:text-slate-400 font-medium">Today&apos;s Dinner</p>
                      <p className="font-semibold text-slate-900 dark:text-white font-mono text-[11px]">
                        {myTodayAttendance?.dinnerCheckIn
                          ? `In ${formatTimeIST(myTodayAttendance.dinnerCheckIn.checkedInAt)}${
                              myTodayAttendance.dinnerCheckIn.checkedOutAt
                                ? ` → Out ${formatTimeIST(myTodayAttendance.dinnerCheckIn.checkedOutAt)}`
                                : ' (Dining)'
                            }`
                          : getRsvp(todayIST, 'DINNER') === 'SKIP'
                            ? 'Skipped'
                            : 'Opted In'}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

            {/* Scan Daily Mess QR (Check-In OR Check-Out) */}
            <section className={`${isPreview ? '' : 'lg:col-span-7'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Scan Counter QR (Check-In / Check-Out)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Scan the counter QR during Lunch or Dinner to record entry or exit timestamps.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCameraActive((prev) => !prev)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer shrink-0"
                >
                  <Camera className="h-4 w-4" />
                  {cameraActive ? 'Close QR Camera' : 'Open Live QR Scanner'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
                {(
                  [
                    { id: 'AUTO', label: 'Auto (In / Out)' },
                    { id: 'CHECK_IN', label: 'Check In' },
                    { id: 'CHECK_OUT', label: 'Check Out' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setQrAction(m.id)}
                    className={`min-h-[36px] rounded-lg transition-colors cursor-pointer ${
                      qrAction === m.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {cameraActive && (
                <RealQrScanner
                  paused={checkingIn}
                  darkSurface={theme === 'dark'}
                  title="Scan Counter QR or Receipt QR"
                  subtitle="Point at the Dining Counter QR to check in/out, or scan a Payment Receipt QR to verify."
                  onScan={(txt) => void submitQrToken(txt)}
                  onClose={() => setCameraActive(false)}
                />
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (qrInput.trim()) void submitQrToken(qrInput.trim());
                }}
                className="space-y-3 pt-1"
              >
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Or enter signed counter token / receipt / invoice code
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="Paste QR payload or token"
                    className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={checkingIn || !qrInput.trim()}
                    className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-50 cursor-pointer"
                  >
                    {checkingIn
                      ? 'Processing...'
                      : qrAction === 'CHECK_OUT'
                        ? 'Verify & Check Out'
                        : qrAction === 'CHECK_IN'
                          ? 'Verify & Check In'
                          : 'Verify & Log Shift'}
                  </button>
                </div>
              </form>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>QR Version active: v{messConfig.dailyQr.version}</span>
                <span>Staff can also scan your Pass ID ({user.memberCode})</span>
              </div>
            </section>
            </div>
          </div>
        )}

        {/* TAB 3: CALENDAR & LEAVES */}
        {activeTab === 'calendar' && (
          <div key="calendar" className="space-y-4 mm-page-transition">
            {/* Meal Attendance Circular Progress Rings & Monthly Streak */}
            <section className={`grid grid-cols-1 ${isPreview ? '' : 'lg:grid-cols-12'} gap-4`}>
              <div className={`${isPreview ? '' : 'lg:col-span-8'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5`}>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Meal Attendance ({selectedMonth})
                  </h2>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {daysInMonth} days cycle
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-[#F4FAF6] dark:bg-slate-800/60 p-3 flex flex-col items-center gap-1.5">
                    <CircularProgressRing percent={attendancePct} strokeColor="#1B5E3A" sizeClass="h-14 w-14" />
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Days Present</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {myPresentCount}/{daysInMonth}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#FFF6F0] dark:bg-slate-800/60 p-3 flex flex-col items-center gap-1.5">
                    <CircularProgressRing percent={lunchPct} strokeColor="#F96E2A" sizeClass="h-14 w-14" />
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Lunch Shifts</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {myLunchInCount}/{daysInMonth}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-col items-center gap-1.5">
                    <CircularProgressRing percent={dinnerPct} strokeColor="#0284C7" sizeClass="h-14 w-14" />
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Dinner Shifts</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {myDinnerInCount}/{daysInMonth}
                    </span>
                  </div>
                </div>
              </div>

              <div className={`${isPreview ? '' : 'lg:col-span-4'} rounded-2xl border border-orange-200/80 dark:border-orange-900/50 bg-[#FFF8F3] dark:bg-orange-950/25 p-5 flex items-center justify-between gap-4`}>
                <div>
                  <p className="text-xs font-semibold text-[#C2410C] dark:text-orange-300">Monthly Streak</p>
                  <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {diningInsights?.currentStreakDays ?? myPresentCount} days
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Keep going! Consistent attendance avoids waste.
                  </p>
                </div>
                <div className="h-12 w-12 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Trophy className="h-6 w-6" />
                </div>
              </div>
            </section>

            <div className={`grid grid-cols-1 ${isPreview ? '' : 'lg:grid-cols-12'} gap-5`}>
              {/* Attendance Calendar Heatmap */}
              <section className={`${isPreview ? '' : 'lg:col-span-7'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Attendance Calendar</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Present: {myPresentCount} · Absent: {myAbsentCount} · Leave: {myLeaveCount}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftMonth(-1)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Previous month"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="px-2.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">{selectedMonth}</span>
                    <button
                      type="button"
                      onClick={() => shiftMonth(1)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Next month"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                  {Array.from({ length: firstWeekday }).map((_, i) => (
                    <div key={`pad-${i}`} />
                  ))}
                  {Array.from({ length: daysInMonth }, (_, i) => {
                    const day = i + 1;
                    const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                    const rec = myAttRecords.find((a) => a.date === dateStr);
                    const isSelected = selectedCalDate === dateStr;
                    const bgClass =
                      rec?.status === 'PRESENT'
                        ? 'bg-teal-600 text-white'
                        : rec?.status === 'ABSENT'
                          ? 'bg-orange-500 text-white'
                          : rec?.status === 'ON_LEAVE'
                            ? 'bg-amber-200 text-amber-950 dark:bg-amber-900/60 dark:text-amber-200'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700';

                    const hasLunch = Boolean(rec?.lunchCheckIn);
                    const hasDinner = Boolean(rec?.dinnerCheckIn);

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => setSelectedCalDate(dateStr)}
                        className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold transition-transform cursor-pointer flex flex-col items-center justify-center gap-0.5 ${bgClass} ${
                          isSelected ? 'ring-2 ring-slate-900 dark:ring-emerald-400 ring-offset-1 dark:ring-offset-slate-900' : ''
                        }`}
                      >
                        <span>{day}</span>
                        {(hasLunch || hasDinner) && (
                          <span className="text-[9px] leading-none opacity-90 tracking-tight">
                            {hasLunch ? 'L' : ''}
                            {hasLunch && hasDinner ? '·' : ''}
                            {hasDinner ? 'D' : ''}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                    <span>Teal: Present · Orange: Absent · Amber: On Leave</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatShortDate(selectedCalDate)}: {selectedCalRec?.status ?? 'No record'}
                    </span>
                  </div>
                  {selectedCalRec && (selectedCalRec.lunchCheckIn || selectedCalRec.dinnerCheckIn) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] pt-1">
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-3 py-2">
                        <span className="text-slate-500 dark:text-slate-400">Lunch: </span>
                        <span className="text-slate-900 dark:text-white font-semibold">
                          {selectedCalRec.lunchCheckIn
                            ? `In ${formatTimeIST(selectedCalRec.lunchCheckIn.checkedInAt)}${
                                selectedCalRec.lunchCheckIn.checkedOutAt
                                  ? ` → Out ${formatTimeIST(selectedCalRec.lunchCheckIn.checkedOutAt)}`
                                  : ''
                              }`
                            : '—'}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-3 py-2">
                        <span className="text-slate-500 dark:text-slate-400">Dinner: </span>
                        <span className="text-slate-900 dark:text-white font-semibold">
                          {selectedCalRec.dinnerCheckIn
                            ? `In ${formatTimeIST(selectedCalRec.dinnerCheckIn.checkedInAt)}${
                                selectedCalRec.dinnerCheckIn.checkedOutAt
                                  ? ` → Out ${formatTimeIST(selectedCalRec.dinnerCheckIn.checkedOutAt)}`
                                  : ''
                              }`
                            : '—'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Apply for Leave & Policy Tracker */}
              <section className={`${isPreview ? '' : 'lg:col-span-5'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Apply for Mess Leave</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Continuous absent/leave days ≥ {messConfig.rebateRules.minContinuousAbsentDays} days earn automatic fee rebate.
                  </p>
                </div>

                <form onSubmit={handleLeaveSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">From</label>
                      <input
                        type="date"
                        required
                        value={leaveStart}
                        onChange={(e) => setLeaveStart(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">To</label>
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
                    placeholder="Reason (e.g., Going home for break)"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={leaveSubmitting}
                    className="min-h-[44px] w-full rounded-xl bg-slate-900 dark:bg-[#1B5E3A] text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                  >
                    {leaveSubmitting ? 'Submitting...' : 'Submit Leave Request'}
                  </button>
                </form>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">Leave History</p>
                  {leaves.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No leave requests submitted.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto mm-thin-scroll pr-1 text-xs">
                      {leaves.map((lv) => (
                        <div key={lv.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-mono font-medium text-slate-900 dark:text-white">
                              {lv.startDate} → {lv.endDate}
                            </p>
                            {lv.reason && <p className="text-slate-500 dark:text-slate-400">{lv.reason}</p>}
                          </div>
                          <span
                            className={`font-semibold ${
                              lv.status === 'APPROVED'
                                ? 'text-teal-700 dark:text-emerald-400'
                                : lv.status === 'REJECTED'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {lv.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 4: WALLET & FEE PAYMENT */}
        {activeTab === 'wallet' && (
          <div key="wallet" className="space-y-4 mm-page-transition">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Billing Cycle</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && onMonthChange(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  void exportMonthlyLedgerPdf({
                    messConfig,
                    month: selectedMonth,
                    members: [user],
                    attendance,
                    invoices,
                    extras: [],
                    payments,
                    generatedBy: user.name,
                    memberOnlyId: user.id,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7FAF8] dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:border-[#1B5E3A] cursor-pointer whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5 text-[#F96E2A] shrink-0" />
                <span>Statement PDF</span>
              </button>
            </div>

            {myInvoice && (
              <div className={`grid grid-cols-1 ${isPreview ? '' : 'lg:grid-cols-12'} gap-5`}>
                {/* Fee Breakdown Card */}
                <section className={`${isPreview ? '' : 'lg:col-span-6'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Net Payable · {myInvoice.month}</p>
                      <p className="mt-0.5 font-display text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatINR(myInvoice.netPayable)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        myInvoice.status === 'PAID'
                          ? 'text-teal-700 dark:text-emerald-400'
                          : myInvoice.status === 'PARTIAL'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {myInvoice.locked && <Lock className="h-3.5 w-3.5" />}
                      {myInvoice.status}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Monthly Base Fee</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(myInvoice.baseFee)}</span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-teal-700 dark:text-emerald-400">Absence Rebate ({myInvoice.rebateDays} day(s))</span>
                      <span className="font-mono tabular-nums text-teal-700 dark:text-emerald-400">−{formatINR(myInvoice.rebateAmount)}</span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Extra Charges / Guest Plates</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">+{formatINR(myInvoice.extrasTotal)}</span>
                    </div>
                    {myInvoice.carryForwardApplied > 0 && (
                      <div className="py-2 flex justify-between">
                        <span className="text-teal-700 dark:text-emerald-400">Prepaid Carry-Forward</span>
                        <span className="font-mono tabular-nums text-teal-700 dark:text-emerald-400">
                          −{formatINR(myInvoice.carryForwardApplied)}
                        </span>
                      </div>
                    )}
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Verified Payments</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">−{formatINR(myInvoice.paidTotal)}</span>
                    </div>
                  </div>

                  {myInvoice.streaks.length > 0 && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3 text-xs space-y-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Qualifying Rebate Streaks</p>
                      {myInvoice.streaks.map((s, idx) => (
                        <p key={idx} className="font-mono text-slate-600 dark:text-slate-300">
                          {s.startDate} to {s.endDate} ({s.daysAllocatedToMonth}d → −{formatINR(s.amountInMonth)})
                        </p>
                      ))}
                    </div>
                  )}

                  {myInvoice.netPayable > 0 && (
                    <button
                      type="button"
                      disabled={payingRazorpay || !razorpayConfigured}
                      onClick={() => void handleRazorpayPay()}
                      className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      <CreditCard className="h-4 w-4" />
                      {razorpayConfigured
                        ? payingRazorpay
                          ? 'Opening Razorpay...'
                          : `Pay ${formatINR(myInvoice.netPayable)} via Razorpay`
                        : 'Razorpay Disabled — Pay via UPI QR'}
                    </button>
                  )}
                </section>

                {/* Admin Payment QR + UTR Submission */}
                <section className={`${isPreview ? '' : 'lg:col-span-6'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">UPI / QR Fee Payment</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      QR v{paymentQrData?.paymentQr.version ?? messConfig.paymentQr.version} ·{' '}
                      {paymentQrData?.paymentQr.payeeName || messConfig.name}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4">
                    {paymentQrData?.paymentQr.imageUrl || paymentQrData?.generatedUpiQrDataUrl ? (
                      <img
                        src={
                          paymentQrData.paymentQr.imageUrl
                            ? resolveApiUrl(paymentQrData.paymentQr.imageUrl)
                            : paymentQrData.generatedUpiQrDataUrl
                        }
                        alt="Mess UPI QR"
                        className="h-36 w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white object-contain p-1.5 shrink-0"
                      />
                    ) : (
                      <div className="h-36 w-36 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex items-center justify-center text-xs text-rose-600 dark:text-rose-400 text-center p-2 shrink-0">
                        {paymentQrError || 'Payment QR pending Admin upload'}
                      </div>
                    )}
                    <div className="text-xs space-y-1.5 min-w-0">
                      <p className="text-slate-700 dark:text-slate-200">
                        <strong>UPI ID:</strong>{' '}
                        <span className="font-mono select-all">
                          {paymentQrData?.paymentQr.upiId || 'Not set'}
                        </span>
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">
                        {paymentQrData?.paymentQr.instructions || messConfig.paymentQr.instructions}
                      </p>
                      {paymentQrData?.upiUri && (
                        <a
                          href={paymentQrData.upiUri}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] mt-1"
                        >
                          Open UPI App
                        </a>
                      )}
                    </div>
                  </div>

                  {myInvoice.netPayable > 0 && (
                    <form onSubmit={handleSubmitProof} className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Submit UTR Payment Proof</p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="number"
                          required
                          min={1}
                          value={proofAmount}
                          onChange={(e) => setProofAmount(e.target.value)}
                          placeholder="Amount (INR)"
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          required
                          value={proofUtr}
                          onChange={(e) => setProofUtr(e.target.value)}
                          placeholder="UTR / Ref Number"
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{proofImageBase64 ? 'Screenshot ready ✓' : 'Attach screenshot'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === 'string') setProofImageBase64(reader.result);
                              };
                              reader.readAsDataURL(file);
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={submittingProof}
                          className="min-h-[40px] rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                        >
                          {submittingProof ? 'Submitting...' : 'Submit UTR'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            )}

            {/* Payment Receipts */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">My Payment Receipts</h2>
              </div>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No payments logged for {selectedMonth}.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payments.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white font-mono">
                          {formatINR(p.amount)} · {p.method}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-mono">
                          {p.receiptNumber} {p.utrOrRef ? `· ${p.utrOrRef}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            p.status === 'VERIFIED'
                              ? 'text-teal-700 dark:text-emerald-400'
                              : p.status === 'REJECTED'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {p.status}
                        </span>
                        {p.status === 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 5: MEMBER PROFILE, TWO-TIME STATS, SUPPORT & REVIEWS */}
        {activeTab === 'profile' && (
          <div key="profile" className="space-y-4 mm-page-transition">
            {/* Profile Header & Photo Import + Sub-tab Switcher */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  {user.avatarUrl ? (
                    <img
                      src={resolveApiUrl(user.avatarUrl)}
                      alt={user.name}
                      className="h-16 w-16 rounded-2xl object-cover border-2 border-[#1B5E3A] bg-white"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-2xl bg-[#1B5E3A] text-white font-display font-bold text-xl flex items-center justify-center">
                      {user.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <label
                    title="Import profile photo"
                    className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-full bg-[#F96E2A] text-white flex items-center justify-center shadow-md cursor-pointer hover:bg-[#e55d1b]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      disabled={avatarBusy}
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">{user.name}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                    {user.memberCode} · {user.email} · Joined {formatShortDate(user.joinedAt.slice(0, 10))}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:underline cursor-pointer">
                      <Upload className="h-3 w-3" />
                      {avatarBusy ? 'Uploading...' : 'Import / Change Photo'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={avatarBusy}
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </label>
                    {user.avatarUrl && (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => void handleAvatarRemove()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => setProfileSubTab('DETAILS')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 cursor-pointer ${
                    profileSubTab === 'DETAILS'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <UserIcon className="h-3.5 w-3.5" /> Profile &amp; Shifts
                </button>
                <button
                  type="button"
                  onClick={() => setProfileSubTab('SUPPORT')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 cursor-pointer ${
                    profileSubTab === 'SUPPORT'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <LifeBuoy className="h-3.5 w-3.5" /> Helpdesk &amp; Reviews
                </button>
                <button
                  type="button"
                  onClick={() => setProfileSubTab('SETTINGS')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 cursor-pointer ${
                    profileSubTab === 'SETTINGS'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" /> Settings
                </button>
              </div>
            </section>

            {profileSubTab === 'DETAILS' ? (
              <div className="space-y-5">
                {/* Monthly Two-Time Shift Summary */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Lunch Check-Ins ({selectedMonth})</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {myLunchInCount}
                    </p>
                    <p className="text-[11px] text-teal-700 dark:text-emerald-400 font-mono mt-0.5">
                      {myLunchOutCount} checked out
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Dinner Check-Ins ({selectedMonth})</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {myDinnerInCount}
                    </p>
                    <p className="text-[11px] text-teal-700 dark:text-emerald-400 font-mono mt-0.5">
                      {myDinnerOutCount} checked out
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Days Present</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-teal-700 dark:text-emerald-400 tabular-nums">
                      {myPresentCount}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      Absent: {myAbsentCount} · Leave: {myLeaveCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Base Plan</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatINR(user.monthlyBaseFee)}
                    </p>
                    <p className="text-[11px] text-[#1B5E3A] dark:text-emerald-400 font-semibold mt-0.5">
                      {planLabel} · {user.dietaryPreference}
                    </p>
                  </div>
                </section>

                <div className={`grid grid-cols-1 ${isPreview ? '' : 'lg:grid-cols-12'} gap-5`}>
                  {/* Editable Profile Form */}
                  <form
                    onSubmit={handleSaveProfile}
                    className={`${isPreview ? '' : 'lg:col-span-7'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Utensils className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                          Personal &amp; Dietary Details
                        </h3>
                      </div>
                      <button
                        type="submit"
                        disabled={profSaving}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {profSaving ? 'Saving...' : 'Save Profile'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                        <input
                          type="text"
                          required
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                        <input
                          type="tel"
                          inputMode="tel"
                          maxLength={16}
                          value={profPhone}
                          onChange={(e) => setProfPhone(formatMobileNumberInput(e.target.value))}
                          placeholder="+91 98765 43210"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room / Hostel</label>
                        <input
                          type="text"
                          value={profRoom}
                          onChange={(e) => setProfRoom(e.target.value)}
                          placeholder="e.g., Block B · 204"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dietary Preference</label>
                        <select
                          value={profDiet}
                          onChange={(e) => setProfDiet(e.target.value as DietaryPreference)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                        >
                          <option value="VEG">Vegetarian (VEG)</option>
                          <option value="NON_VEG">Non-Vegetarian (NON-VEG)</option>
                          <option value="JAIN">Jain</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Emergency Contact (Parent / Guardian Phone)
                      </label>
                      <input
                        type="text"
                        value={profEmergency}
                        onChange={(e) => setProfEmergency(e.target.value)}
                        placeholder="e.g., Father · +91 98XXXXXXXX"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Allergy / Special Kitchen Notes
                      </label>
                      <textarea
                        rows={2}
                        value={profNotes}
                        onChange={(e) => setProfNotes(e.target.value)}
                        placeholder="e.g., No peanuts, prefer low-oil chapati..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </form>

                  {/* Password Security Card */}
                  <form
                    onSubmit={handleChangePassword}
                    className={`${isPreview ? '' : 'lg:col-span-5'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 flex flex-col justify-between`}
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-center gap-2">
                        <KeyRound className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Account Security</h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Update your login password. Keep at least 6 characters.
                      </p>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Current Password</label>
                        <input
                          type="password"
                          value={curPassword}
                          onChange={(e) => setCurPassword(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">New Password</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="pt-2 space-y-2.5">
                      <button
                        type="submit"
                        disabled={pwSaving || newPassword.trim().length < 6}
                        className="min-h-[42px] w-full rounded-xl bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                      >
                        {pwSaving ? 'Updating Password...' : 'Update Password'}
                      </button>
                      {!isPreview && (
                        <button
                          type="button"
                          onClick={onSignOut}
                          className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" /> Sign Out of Annix
                        </button>
                      )}
                      {!isPreview && (
                        <LoggedInDevicesPanel compact onCurrentDeviceRevoked={onSignOut} />
                      )}
                    </div>
                  </form>
                </div>
              </div>
            ) : profileSubTab === 'SUPPORT' ? (
              <div className={`grid grid-cols-1 ${isPreview ? '' : 'lg:grid-cols-12'} gap-5`}>
                {/* Raise Issue Ticket */}
                <section className={`${isPreview ? '' : 'lg:col-span-6'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Helpdesk &amp; Issue Tickets</h2>
                  </div>
                  <form onSubmit={handleSubmitTicket} className="space-y-3">
                    <select
                      value={tktCategory}
                      onChange={(e) => setTktCategory(e.target.value as TicketCategory)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
                    >
                      <option value="FOOD_QUALITY">Food Quality &amp; Portion</option>
                      <option value="HYGIENE">Dining Hall Hygiene</option>
                      <option value="BILLING_REBATE">Billing &amp; Rebate Query</option>
                      <option value="QR_APP">QR Check-in / App Issue</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={tktSubject}
                      onChange={(e) => setTktSubject(e.target.value)}
                      placeholder="Short issue summary"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      required
                      rows={3}
                      value={tktDesc}
                      onChange={(e) => setTktDesc(e.target.value)}
                      placeholder="Describe details for the Mess Admin..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={tktSubmitting}
                      className="min-h-[44px] w-full rounded-xl bg-slate-900 dark:bg-[#1B5E3A] text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                    >
                      {tktSubmitting ? 'Sending Ticket...' : 'Submit Ticket'}
                    </button>
                  </form>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span>Direct Support:</span>
                    <div className="flex items-center gap-3 font-mono">
                      <a href="tel:+917020572471" className="text-teal-700 dark:text-emerald-400 hover:underline">
                        +91 7020572471
                      </a>
                      <a href="mailto:rohitkoli97p@gmail.com" className="text-teal-700 dark:text-emerald-400 hover:underline">
                        rohitkoli97p@gmail.com
                      </a>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">My Tickets</p>
                    {tickets.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">No support tickets filed yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto mm-thin-scroll pr-1 text-xs">
                        {tickets.map((t) => (
                          <div key={t.id} className="py-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">{t.subject}</span>
                              <span
                                className={`font-semibold ${
                                  t.status === 'RESOLVED'
                                    ? 'text-teal-700 dark:text-emerald-400'
                                    : t.status === 'IN_PROGRESS'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                }`}
                              >
                                {t.status}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">{t.description}</p>
                            {t.adminNote && (
                              <p className="text-teal-800 dark:text-emerald-200 bg-teal-50 dark:bg-emerald-950/50 rounded-lg px-2.5 py-1.5">
                                <strong>Admin Reply:</strong> {t.adminNote}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* Meal Feedback */}
                <section className={`${isPreview ? '' : 'lg:col-span-6'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4`}>
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Rate Today&apos;s Meal</h2>
                  </div>
                  <form onSubmit={handleSubmitFeedback} className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      {(['LUNCH', 'DINNER'] as MealType[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setFbMeal(m)}
                          className={`min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                            fbMeal === m
                              ? 'bg-[#1B5E3A] text-white'
                              : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {m === 'LUNCH' ? 'Lunch' : 'Dinner'}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((starVal) => (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() => setFbRating(starVal)}
                            aria-label={`Rate ${starVal} stars`}
                            className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer"
                          >
                            <Star
                              className={`h-5 w-5 ${
                                starVal <= fbRating
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                        {fbRating}/5
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={fbComment}
                      onChange={(e) => setFbComment(e.target.value)}
                      placeholder="Optional: Share taste, spice, or menu suggestions..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={fbSubmitting}
                      className="min-h-[44px] w-full rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                    >
                      {fbSubmitting ? 'Saving...' : 'Save Meal Rating'}
                    </button>
                  </form>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">Recent Meal Ratings</p>
                    {feedback.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">No ratings posted yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto mm-thin-scroll pr-1 text-xs">
                        {feedback.slice(0, 6).map((fb) => (
                          <div key={fb.id} className="py-2 space-y-1">
                            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {fb.memberName || 'Member'} · {fb.mealType} · <span className="font-mono font-normal">{fb.date}</span>
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                                {fb.rating}/5
                              </span>
                            </div>
                            {(fb.tasteRating || fb.hygieneRating || fb.quantityRating) && (
                              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {[
                                  fb.tasteRating ? `Taste ${fb.tasteRating}/5` : null,
                                  fb.hygieneRating ? `Hygiene ${fb.hygieneRating}/5` : null,
                                  fb.quantityRating ? `Portion ${fb.quantityRating}/5` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                            {fb.comment && <p className="text-slate-600 dark:text-slate-400">{fb.comment}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            ) : (
              /* SETTINGS SUB-TAB: Language, Theme, Get App, Default Meal Mode, Security, Support & About */
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {/* Language */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Globe className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Display Language</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Active: {LANGUAGE_FULL_NAMES[lang]}
                        </p>
                      </div>
                    </div>
                    <LanguageSelector />
                  </div>

                  {/* Theme Dark / Light */}
                  {onToggleTheme && (
                    <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-slate-800 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                          {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">Appearance Theme</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Currently using {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleTheme}
                        className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {theme === 'dark' ? (
                          <>
                            <Sun className="h-4 w-4 text-amber-400" />
                            Switch to Light
                          </>
                        ) : (
                          <>
                            <Moon className="h-4 w-4 text-slate-600" />
                            Switch to Dark
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Install Annix Progressive Web App */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-[#F96E2A] flex items-center justify-center shrink-0">
                        <Download className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Annix Web App (PWA)</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Install standalone app on your Home Screen or Desktop
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDownloadModalOpen(true)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Install App (PWA)
                      </button>
                    </div>
                  </div>

                  {/* Default Dining Mode Preference */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                        <Package className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Default Meal Mode</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Default choice when booking Lunch or Dinner
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => updateDefaultDiningMode('DINE_IN')}
                        className={`min-h-[38px] rounded-lg px-3 py-1.5 cursor-pointer ${
                          defaultDiningMode === 'DINE_IN'
                            ? 'bg-white dark:bg-slate-900 text-[#1B5E3A] dark:text-emerald-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Dine-In Hall
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDefaultDiningMode('TIFFIN_PARCEL')}
                        className={`min-h-[38px] rounded-lg px-3 py-1.5 cursor-pointer ${
                          defaultDiningMode === 'TIFFIN_PARCEL'
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Tiffin / Parcel
                      </button>
                    </div>
                  </div>

                  {/* Change Password */}
                  <button
                    type="button"
                    onClick={() => setProfileSubTab('DETAILS')}
                    className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Change Password &amp; Profile</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Manage account password, emergency contact &amp; dietary preference
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  </button>

                  {/* Help & Support */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <LifeBuoy className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Help &amp; Support</p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          <a href="tel:+917020572471" className="inline-flex items-center gap-1 hover:text-[#1B5E3A] dark:hover:text-emerald-400">
                            <Phone className="h-3 w-3" /> +91 7020572471
                          </a>
                          <a href="mailto:rohitkoli97p@gmail.com" className="inline-flex items-center gap-1 hover:text-[#1B5E3A] dark:hover:text-emerald-400">
                            <Mail className="h-3 w-3" /> rohitkoli97p@gmail.com
                          </a>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProfileSubTab('SUPPORT')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start sm:self-center"
                    >
                      Open Helpdesk
                    </button>
                  </div>

                  {/* About Annix */}
                  <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Info className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">About Annix</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {messConfig.name} · {planLabel} · Asia/Kolkata (IST) · Handcrafted by Rohit Koli (rohitkoli97p@gmail.com)
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <ShieldCheck className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                      {user.memberCode}
                    </span>
                  </div>
                </section>

                {!isPreview && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3 text-sm font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out of Annix
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Mobile Thumb Navigation Bar */}
      <nav
        aria-label="Member App Navigation"
        className={`${
          isPreview ? 'sticky bottom-0' : 'lg:hidden fixed bottom-0 left-0 right-0'
        } z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe shrink-0`}
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {navTabs.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[#1B5E3A] dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-7 rounded-full bg-[#1B5E3A] dark:bg-emerald-400"
                  />
                )}
                <Icon className="h-[18px] w-[18px]" />
                <span className="truncate max-w-[66px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notifications Center Modal */}
      {notificationsOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-0 sm:p-4 backdrop-blur-sm">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Notifications
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close notifications"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'MESS', label: 'Mess' },
                  { id: 'PAYMENTS', label: 'Payments' },
                  { id: 'TICKETS', label: 'Tickets' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setNotifFilter(tab.id)}
                  className={`min-h-[38px] sm:min-h-[34px] rounded-lg cursor-pointer transition-colors ${
                    notifFilter === tab.id
                      ? 'bg-[#1B5E3A] text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {filteredNotifications.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No updates in this category yet.
                </p>
              ) : (
                filteredNotifications.map((item) => (
                  <div key={item.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <p
                        className={`font-bold ${
                          item.tone === 'rose'
                            ? 'text-rose-700 dark:text-rose-400'
                            : item.tone === 'amber'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{item.body}</p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {item.date}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Install / Download Mobile App Modal */}
      <DownloadAppModal open={downloadModalOpen} onClose={() => setDownloadModalOpen(false)} />

      {/* Official Signed Receipt & Ledger Modal */}
      {receiptPayment && (
        <OfficialReceiptModal
          mode="PAYMENT"
          payment={receiptPayment}
          messName={messConfig.name}
          memberName={user.name}
          memberCode={user.memberCode}
          memberHostel={user.roomOrHostel}
          invoice={invoices.find((i) => i.memberId === user.id && i.month === receiptPayment.month) || myInvoice}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </div>
  );
};
