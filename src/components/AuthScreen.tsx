import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { signInWithPopup } from 'firebase/auth';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Battery,
  Building2,
  Calculator,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  HelpCircle,
  Home,
  KeyRound,
  Languages,
  LayoutGrid,
  Lock,
  LogIn,
  Mail,
  Menu,
  MessageSquare,
  Monitor,
  Network,
  Package,
  Phone,
  Play,
  QrCode,
  Receipt,
  RefreshCw,
  Send,
  Settings,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  User,
  Users,
  Utensils,
  Video,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, formatINR, formatShortDate, resolveApiUrl, setAuthToken } from '../lib/api.ts';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { LanguageSelector, useLanguage } from '../lib/i18n.tsx';
import { formatMobileNumberInput, normalizeAndValidateMobile } from '../lib/phone.ts';
import { usePWAInstall } from '../hooks/usePWA.ts';
import type {
  DailyFoodRatingSummary,
  MealCutoffSettings,
  MealSchedule,
  MealType,
  PublicUser,
  RebateRules,
  SeatStats,
  SubscriptionBillingCycle,
  SubscriptionPlanCatalogItem,
  SubscriptionPlanId,
} from '../types.ts';
import { AnimatePresence, motion } from 'motion/react';
import { LoginSuccessAnimation } from './ActionFeedbackMotion.tsx';
import { BrandLogoLoader } from './AppReloadSplash.tsx';
import { BRAND_ICON_SRC, BRAND_LOGO_FULL, AnnixWordmark, BrandMark } from './BrandMark.tsx';
import { DownloadAppModal, PWAInstallButton, type DeviceTab } from './PWAControls.tsx';

const QR_COUNTER_IMG = '/src/assets/images/qr_counter_stand_1795883482895.jpg';

const SUPPORT_PHONE = '+91 7020572471';
const SUPPORT_PHONE_HREF = 'tel:+917020572471';
const SUPPORT_EMAIL = 'rohitkoli97p@gmail.com';
const SUPPORT_EMAIL_HREF = 'mailto:rohitkoli97p@gmail.com';

export type LandingPageId =
  | 'home'
  | 'platform'
  | 'solutions'
  | 'rebates'
  | 'security'
  | 'pricing'
  | 'faq'
  | 'download'
  | 'support';

const VALID_PAGES: LandingPageId[] = [
  'home',
  'platform',
  'solutions',
  'rebates',
  'security',
  'pricing',
  'faq',
  'download',
  'support',
];

function getInitialPageFromHash(): LandingPageId {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace('#', '').trim().toLowerCase();
  if (VALID_PAGES.includes(raw as LandingPageId)) {
    return raw as LandingPageId;
  }
  return 'home';
}

interface ShowcaseResponse {
  needsSuperAdminSetup?: boolean;
  needsAdminSetup: boolean;
  messName: string;
  totalMesses?: number;
  activeMesses?: Array<{ id: string; name: string }>;
  todayIST: string;
  currentTimeIST: string;
  currentShiftIST: MealType;
  todaySchedule: MealSchedule;
  mealCutoff: MealCutoffSettings;
  rebateRules: RebateRules;
  seatStats: SeatStats;
  plans: SubscriptionPlanCatalogItem[];
  razorpayConfigured: boolean;
  dailyFoodRating?: DailyFoodRatingSummary;
  todayStats?: {
    lunchCheckedIn: number;
    dinnerCheckedIn: number;
    lunchDineIn: number;
    lunchParcel: number;
    dinnerDineIn: number;
    dinnerParcel: number;
    openPollsCount: number;
    paidInvoicesCount: number;
    totalInvoicesCount: number;
  };
}

interface AuthStatusResponse {
  needsSuperAdminSetup?: boolean;
  needsAdminSetup: boolean;
  firebaseAuthEnabled?: boolean;
  googleClientId: string;
  messName: string;
  totalMesses?: number;
  seatStats: SeatStats;
}

export interface PostAuthIntent {
  openTab?: 'subscription';
  planId?: SubscriptionPlanId;
  billingCycle?: SubscriptionBillingCycle;
}

interface AuthScreenProps {
  onAuthenticated: (user: PublicUser, intent?: PostAuthIntent) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const { t } = useLanguage();
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isPhoneUA = /Android|iPhone|iPod|IEMobile|Opera Mini/i.test(ua);
    return window.innerWidth < 768 || isPhoneUA;
  });
  const [activePage, setActivePage] = useState<LandingPageId>(getInitialPageFromHash);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [showcase, setShowcase] = useState<ShowcaseResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  useEffect(() => {
    const onResize = () => {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const isPhoneUA = /Android|iPhone|iPod|IEMobile|Opera Mini/i.test(ua);
      setIsMobileDevice(window.innerWidth < 768 || isPhoneUA);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // PWA install modal & QR
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadModalDevice, setDownloadModalDevice] = useState<DeviceTab>('ANDROID');
  const [phoneQrUrl, setPhoneQrUrl] = useState('');
  const [installFeedback, setInstallFeedback] = useState('');

  // Image graceful fallbacks
  const [heroCardIconErr, setHeroCardIconErr] = useState(false);
  const [bannerLogoErr, setBannerLogoErr] = useState<'none' | 'icon' | 'svg'>('none');
  const [qrImgErr, setQrImgErr] = useState(false);

  // Server connectivity error notice
  const [apiLoadError, setApiLoadError] = useState('');

  // Auth Modal & Unified Login / Onboarding / Recovery Mode
  type AuthFormMode = 'LOGIN' | 'FORGOT_PASSWORD' | 'REGISTER_MESS' | 'BOOTSTRAP_SUPER' | 'BOOTSTRAP_ADMIN';
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthFormMode>('LOGIN');
  const [showPassword, setShowPassword] = useState(false);
  const [intendedPlan, setIntendedPlan] = useState<SubscriptionPlanId | null>(null);
  const [intendedCycle, setIntendedCycle] = useState<SubscriptionBillingCycle>('MONTHLY');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [loginSuccessState, setLoginSuccessState] = useState<{
    user: PublicUser;
    intent?: PostAuthIntent;
  } | null>(null);
  const loginCompleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (loginCompleteTimerRef.current) {
        window.clearTimeout(loginCompleteTimerRef.current);
      }
    };
  }, []);

  const completeLoginWithAnimation = (authedUser: PublicUser, intent?: PostAuthIntent) => {
    setLoginSuccessState({ user: authedUser, intent });
    loginCompleteTimerRef.current = window.setTimeout(() => {
      onAuthenticated(authedUser, intent);
    }, 680);
  };

  // Forgot Password Recovery State
  const [forgotStep, setForgotStep] = useState<'EMAIL' | 'VERIFY' | 'SENT'>('EMAIL');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [forgotUseCustomPassword, setForgotUseCustomPassword] = useState(false);
  const [forgotNotice, setForgotNotice] = useState('');

  // Form fields
  const [messName, setMessName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Interactive Pricing Toggle
  const [pricingCycle, setPricingCycle] = useState<SubscriptionBillingCycle>('MONTHLY');

  // Interactive Hero Lunch / Dinner Shift Switcher, Dashboard Tab & Mobile App Preview Tab
  const [previewShift, setPreviewShift] = useState<'LUNCH' | 'DINNER'>('DINNER');
  const [previewNav, setPreviewNav] = useState<string>('Dashboard');
  const [mobilePhoneTab, setMobilePhoneTab] = useState<'HOME' | 'PASS' | 'MENU' | 'PAY'>('HOME');
  const [previewDiningMode, setPreviewDiningMode] = useState<'DINE_IN' | 'TIFFIN_PARCEL'>('DINE_IN');
  const [previewDataMode, setPreviewDataMode] = useState<'AUTO' | 'SAMPLE' | 'LIVE'>('AUTO');
  const [activeChartIdx, setActiveChartIdx] = useState<number>(5);

  // Interactive Solutions Role Portal, Mess Types & Walkthrough Video State
  const [activeSolutionRole, setActiveSolutionRole] = useState<'SUPER_ADMIN' | 'ADMIN' | 'STAFF' | 'MEMBER'>('ADMIN');
  const [activeMessType, setActiveMessType] = useState<'HOSTEL_PG' | 'CAMPUS' | 'TIFFIN_CLOUD' | 'CORPORATE'>('HOSTEL_PG');
  const [walkthroughVideoPath, setWalkthroughVideoPath] = useState('/videos/annix-walkthrough.mp4');
  const [activeVideoChapter, setActiveVideoChapter] = useState(0);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);
  const walkthroughVideoRef = useRef<HTMLVideoElement | null>(null);
  const [faqCategory, setFaqCategory] = useState<'ALL' | 'ATTENDANCE' | 'BILLING' | 'PLATFORM'>('ALL');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Interactive Rebate Calculator
  const [calcBaseFee, setCalcBaseFee] = useState(3600);
  const [calcThreshold, setCalcThreshold] = useState(3);
  const [calcAbsentDays, setCalcAbsentDays] = useState(5);
  const [calcMode, setCalcMode] = useState<'ALL_STREAK_DAYS' | 'DAYS_AFTER_THRESHOLD'>('ALL_STREAK_DAYS');

  // Public Contact Form
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSize, setContactSize] = useState('31–100 members');
  const [contactMessage, setContactMessage] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactNotice, setContactNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Footer Newsletter Form
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [newsletterNotice, setNewsletterNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const navigatePage = (page: LandingPageId) => {
    setActivePage(page);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      window.location.hash = page === 'home' ? 'home' : page;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const onHashChange = () => {
      setActivePage(getInitialPageFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    void QRCode.toDataURL(`${window.location.origin}/?install=pwa`, {
      width: 240,
      margin: 1,
      color: { dark: '#1B5E3A', light: '#FFFFFF' },
    })
      .then(setPhoneQrUrl)
      .catch(() => undefined);
  }, []);

  const loadInitialData = async () => {
    setLoadingStatus(true);
    setApiLoadError('');
    try {
      const [statusResult, showcaseResult] = await Promise.allSettled([
        apiFetch<AuthStatusResponse>('/api/auth/status'),
        apiFetch<ShowcaseResponse>('/api/public/showcase'),
      ]);

      const errors: string[] = [];

      if (statusResult.status === 'fulfilled') {
        const statusRes = statusResult.value;
        if (statusRes && typeof statusRes === 'object' && 'needsAdminSetup' in statusRes) {
          setStatus(statusRes);
        }
      } else {
        errors.push(statusResult.reason instanceof Error ? statusResult.reason.message : 'Auth status failed');
      }

      if (showcaseResult.status === 'fulfilled') {
        const showcaseRes = showcaseResult.value;
        if (showcaseRes && typeof showcaseRes === 'object' && 'todaySchedule' in showcaseRes) {
          setShowcase(showcaseRes);
          setPreviewShift(showcaseRes.currentShiftIST || 'LUNCH');
          setCalcBaseFee(showcaseRes.rebateRules?.defaultMonthlyBaseFee || 3600);
          setCalcThreshold(showcaseRes.rebateRules?.minContinuousAbsentDays || 3);
        }
      } else {
        errors.push(showcaseResult.reason instanceof Error ? showcaseResult.reason.message : 'Showcase unavailable');
      }

      if (errors.length > 0) {
        const uniqueErrors = Array.from(new Set(errors));
        const msg = uniqueErrors.join(' · ');
        setApiLoadError(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Annix server.';
      setApiLoadError(msg);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadInitialData();
  }, []);

  const buildIntent = (): PostAuthIntent | undefined => {
    if (intendedPlan && intendedPlan !== 'FREE') {
      return { openTab: 'subscription', planId: intendedPlan, billingCycle: intendedCycle };
    }
    return undefined;
  };

  const handleFirebaseGoogleSignIn = async () => {
    setError('');
    if (!auth || !googleAuthProvider) {
      setError('Google Sign-In is unavailable in this browser session. Please sign in with email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const authRes = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/firebase', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          idToken,
          claimAdmin: authMode === 'BOOTSTRAP_ADMIN',
          claimSuperAdmin: authMode === 'BOOTSTRAP_SUPER',
          messName: authMode === 'BOOTSTRAP_ADMIN' ? messName : undefined,
        }),
      });
      setAuthToken(authRes.token);
      completeLoginWithAnimation(authRes.user, buildIntent());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAuthFor = (plan?: SubscriptionPlanId, initialMode?: AuthFormMode) => {
    setError('');
    setForgotStep('EMAIL');
    setForgotOtp('');
    setForgotNewPassword('');
    setForgotUseCustomPassword(false);
    setForgotNotice('');
    setMobileMenuOpen(false);
    if (plan) {
      setIntendedPlan(plan);
      setIntendedCycle(pricingCycle);
      setAuthMode(initialMode ?? 'LOGIN');
    } else {
      setIntendedPlan(null);
      setAuthMode(initialMode ?? 'LOGIN');
    }
    setAuthModalOpen(true);
  };

  const openDownloadFor = (device: DeviceTab) => {
    setDownloadModalDevice(device);
    setDownloadModalOpen(true);
  };

  const handleDirectInstall = async () => {
    setInstallFeedback('');
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setInstallFeedback('Annix web app installed! Open it directly from your browser or home screen.');
        return;
      }
    }
    setInstallFeedback(
      isIOS
        ? 'Open Safari Share icon and tap "Add to Home Screen" → "Add".'
        : 'Open your browser menu (⋮) or address bar install icon and select "Install app".'
    );
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const phoneCheck = normalizeAndValidateMobile(phone, true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Enter a valid mobile number (e.g. +91 98765 43210).');
      return;
    }
    setPhone(phoneCheck.formatted);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          messName,
          name,
          email,
          phone: phoneCheck.formatted,
          password,
        }),
      });
      setAuthToken(res.token);
      completeLoginWithAnimation(res.user, buildIntent());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete admin setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const phoneCheck = normalizeAndValidateMobile(phone, false);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Enter a valid mobile number (e.g. +91 98765 43210).');
      return;
    }
    setPhone(phoneCheck.formatted);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/bootstrap-super-admin', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          phone: phoneCheck.formatted,
          password,
        }),
      });
      setAuthToken(res.token);
      completeLoginWithAnimation(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize Website Owner account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterMess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const phoneCheck = normalizeAndValidateMobile(phone, true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Enter a valid mobile number (e.g. +91 98765 43210).');
      return;
    }
    setPhone(phoneCheck.formatted);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/register-mess', {
        method: 'POST',
        body: JSON.stringify({
          messName,
          name,
          email,
          phone: phoneCheck.formatted,
          password,
        }),
      });
      setAuthToken(res.token);
      completeLoginWithAnimation(res.user, buildIntent());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register mess workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      completeLoginWithAnimation(res.user, res.user.role === 'ADMIN' ? buildIntent() : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter your valid registered email address.');
      return;
    }
    setError('');
    setForgotNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; email: string; messName?: string; message?: string }>(
        '/api/auth/forgot-password/request',
        {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail }),
        }
      );
      setEmail(res.email || cleanEmail);
      setForgotOtp('');
      setForgotStep('VERIFY');
      setForgotNotice(
        res.message ||
          `6-digit verification code sent to ${cleanEmail}. Verify it to receive your sign-in password.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start password recovery.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = forgotOtp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Enter the 6-digit verification code sent to your registered email.');
      return;
    }
    if (forgotUseCustomPassword && forgotNewPassword.trim().length < 8) {
      setError('Custom password must be at least 8 characters.');
      return;
    }
    setError('');
    setForgotNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; email: string; message?: string }>(
        '/api/auth/forgot-password/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            email: cleanEmail,
            otp: cleanOtp,
            ...(forgotUseCustomPassword && forgotNewPassword.trim().length >= 8
              ? { newPassword: forgotNewPassword.trim() }
              : {}),
          }),
        }
      );
      setForgotStep('SENT');
      setForgotOtp('');
      setForgotNewPassword('');
      setPassword('');
      setForgotNotice(
        res.message ||
          `Email verified! Your active Annix sign-in password has been sent to ${cleanEmail}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please check the code and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactNotice(null);
    const phoneCheck = normalizeAndValidateMobile(contactPhone, true);
    if (!phoneCheck.valid) {
      setContactNotice({
        type: 'err',
        text: phoneCheck.error || 'Please enter a valid 10-digit mobile number (e.g. +91 98765 43210).',
      });
      return;
    }
    setContactPhone(phoneCheck.formatted);
    setContactBusy(true);
    try {
      await apiFetch('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          phone: phoneCheck.formatted,
          messSize: contactSize,
          message: contactMessage,
        }),
      });
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setContactMessage('');
      setContactNotice({
        type: 'ok',
        text: 'Inquiry submitted. Our onboarding support desk will follow up with you shortly.',
      });
    } catch (err) {
      setContactNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not send inquiry.',
      });
    } finally {
      setContactBusy(false);
    }
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterBusy(true);
    setNewsletterNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; alreadySubscribed?: boolean }>('/api/public/newsletter', {
        method: 'POST',
        body: JSON.stringify({ email: newsletterEmail.trim() }),
      });
      setNewsletterEmail('');
      setNewsletterNotice({
        type: 'ok',
        text: res.alreadySubscribed
          ? 'You are already subscribed to Annix updates.'
          : 'Subscribed! Product updates will be sent to your inbox.',
      });
    } catch (err) {
      setNewsletterNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not subscribe email.',
      });
    } finally {
      setNewsletterBusy(false);
    }
  };

  // Live Rebate Simulator calculations
  const qualifiesRebate = calcAbsentDays >= calcThreshold;
  const rebateDaysCalc = qualifiesRebate
    ? calcMode === 'ALL_STREAK_DAYS'
      ? calcAbsentDays
      : Math.max(0, calcAbsentDays - calcThreshold)
    : 0;
  const dailyRateCalc = Math.round((calcBaseFee / 30) * 0.75);
  const totalRebateCalc = rebateDaysCalc * dailyRateCalc;
  const netPayableCalc = Math.max(0, calcBaseFee - totalRebateCalc);

  const seatLimit = status?.seatStats?.freeSeatLimit ?? 30;
  const activeSeats = status?.seatStats?.activeCount ?? 0;
  const lunchStatus = showcase?.todaySchedule?.lunch?.status ?? 'ON';
  const dinnerStatus = showcase?.todaySchedule?.dinner?.status ?? 'ON';
  const lunchItemsPreview = showcase?.todaySchedule?.lunch?.items ?? [];
  const dinnerItemsPreview = showcase?.todaySchedule?.dinner?.items ?? [];

  if (loadingStatus) {
    return <BrandLogoLoader label="Connecting to Annix..." />;
  }

  const topNavLinks: Array<{ id: LandingPageId; label: string }> = [
    { id: 'platform', label: t('nav.platform', 'Platform') },
    { id: 'solutions', label: t('nav.solutions', 'Solutions') },
    { id: 'rebates', label: t('nav.rebates', 'Rebates') },
    { id: 'security', label: t('nav.security', 'Security') },
    { id: 'pricing', label: t('nav.pricing', 'Pricing') },
    { id: 'faq', label: t('nav.faq', 'FAQ') },
    { id: 'download', label: t('nav.download', 'Download App') },
    { id: 'support', label: t('nav.support', 'Support') },
  ];

  const renderPageBreadcrumb = (title: string, subtitle: string) => (
    <section className="border-b border-emerald-900/10 bg-gradient-to-r from-[#0F3D24] via-[#1B5E3A] to-[#1F6A42] text-white">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12">
        <button
          type="button"
          onClick={() => navigatePage('home')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200 hover:text-white cursor-pointer transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('hero.backHome', 'Back to Annix Overview')}
        </button>
        <div className="mt-3 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight [text-wrap:balance]">
              {title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-emerald-100/90 max-w-2xl">{subtitle}</p>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigatePage('download')}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 border border-white/20 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#F96E2A]" />
              {t('nav.download', 'Download App')}
            </button>
            <button
              type="button"
              onClick={() => openAuthFor()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F96E2A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#e55d1b] transition-colors cursor-pointer whitespace-nowrap"
            >
              {t('auth.signIn', 'Sign In')}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );

  const authHeaderTitle =
    authMode === 'BOOTSTRAP_SUPER'
      ? 'Initialize Website Owner'
      : authMode === 'BOOTSTRAP_ADMIN'
        ? 'Initialize Mess Admin Account'
        : authMode === 'REGISTER_MESS'
          ? 'Register New Mess Workspace'
          : authMode === 'FORGOT_PASSWORD'
            ? 'Recover Account Password'
            : 'Annix Portal Sign In';

  const renderUnifiedAuthForm = (isModalContext: boolean) =>
    loginSuccessState ? (
      <LoginSuccessAnimation
        userName={loginSuccessState.user.name}
        roleLabel={loginSuccessState.user.messName || loginSuccessState.user.role}
      />
    ) : (
      <motion.div
        key={authMode}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-4"
      >
      {intendedPlan && intendedPlan !== 'FREE' && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
          Selected plan: <strong>{intendedPlan}</strong> ({intendedCycle}) — sign in or register your mess to finish checkout.
        </div>
      )}

      {status?.needsSuperAdminSetup && authMode !== 'BOOTSTRAP_SUPER' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-950">
          <span>Website Owner not configured yet.</span>
          <button
            type="button"
            onClick={() => {
              setAuthMode('BOOTSTRAP_SUPER');
              setError('');
            }}
            className="font-bold text-[#1B5E3A] hover:underline shrink-0 cursor-pointer"
          >
            Setup Super Admin →
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          <span className="flex-1 min-w-0 leading-relaxed">{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 transition-opacity shrink-0 cursor-pointer"
            aria-label="Dismiss message"
            title="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {authMode === 'BOOTSTRAP_SUPER' && (
        <form onSubmit={handleBootstrapSuperAdmin} className="space-y-3">
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Create the master Website Owner (Super Admin) account to manage all messes, admins, billing, and leads across Annix.
          </p>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Website Owner Full Name"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900"
          />
          <input
            type="tel"
            inputMode="tel"
            maxLength={16}
            value={phone}
            onChange={(e) => setPhone(formatMobileNumberInput(e.target.value))}
            placeholder="+91 98765 43210 (Optional)"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Owner Email"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900"
          />
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-3.5 pr-10 text-sm text-slate-900"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full rounded-xl bg-[#1B5E3A] px-4 text-sm font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Initializing Owner...' : 'Create Super Admin Account'}
          </button>
        </form>
      )}

      {authMode === 'BOOTSTRAP_ADMIN' && (
        <form onSubmit={handleBootstrapAdmin} className="space-y-4">
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
              1. Mess Workspace
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mess / Hostel Name
              </label>
              <div className="relative">
                <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={messName}
                  onChange={(e) => setMessName(e.target.value)}
                  placeholder="e.g., Sahyadri Boys Hostel Mess"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
              2. Admin Contact Details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Admin Full Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    required
                    value={phone}
                    onChange={(e) => setPhone(formatMobileNumberInput(e.target.value))}
                    placeholder="+91 98765 43210"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3 font-mono text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Sign-In Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourmess.in"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
              3. Access Security
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Account Password (min 8 chars)
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-10 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full rounded-xl bg-[#F96E2A] px-4 text-sm font-bold text-white hover:bg-[#e55d1b] disabled:opacity-60 cursor-pointer shadow-xs"
          >
            {submitting ? 'Creating Workspace...' : 'Create Admin Workspace'}
          </button>
        </form>
      )}

      {authMode === 'REGISTER_MESS' && (
        <form onSubmit={handleRegisterMess} className="space-y-4">
          <div className="rounded-xl border border-emerald-900/10 bg-[#F7FAF8] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-700">
            <span className="font-semibold text-[#1B5E3A]">Free Starter Workspace</span>
            <span className="text-slate-500">Up to 30 active seats · Instant launch</span>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
              1. Mess Workspace Identity
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mess / Hostel Name
              </label>
              <div className="relative">
                <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={messName}
                  onChange={(e) => setMessName(e.target.value)}
                  placeholder="e.g., Annapurna Hostel Mess"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
              2. Manager Contact Details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Owner / Manager Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    required
                    value={phone}
                    onChange={(e) => setPhone(formatMobileNumberInput(e.target.value))}
                    placeholder="+91 98765 43210"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3 font-mono text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Owner Email Address
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourmess.in"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
              3. Access Security
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Account Password (min 8 chars)
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-10 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full rounded-xl bg-[#1B5E3A] px-4 text-sm font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer shadow-xs"
          >
            {submitting ? 'Creating Mess Workspace...' : 'Register Mess & Launch'}
          </button>
        </form>
      )}

      {authMode === 'LOGIN' && (
        <form onSubmit={handleLogin} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Registered Email</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@annix.in"
                className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Password</label>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('FORGOT_PASSWORD');
                  setForgotStep('EMAIL');
                  setForgotOtp('');
                  setForgotNewPassword('');
                  setForgotUseCustomPassword(false);
                  setForgotNotice('');
                  setError('');
                }}
                className="text-[11px] font-semibold text-[#1B5E3A] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white pl-10 pr-11 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-4 text-sm font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>
      )}

      {authMode === 'FORGOT_PASSWORD' && (
        <div className="space-y-4">
          {forgotNotice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2 flex-1 min-w-0">
                <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{forgotNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setForgotNotice('')}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 transition-opacity shrink-0 cursor-pointer"
                aria-label="Dismiss message"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {forgotStep === 'EMAIL' && (
            <form onSubmit={handleForgotRequest} className="space-y-3.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 text-xs text-slate-600 leading-relaxed">
                Enter your registered Annix email address. We will send a 6-digit verification code to confirm ownership and email your active sign-in password directly to your inbox.
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Registered Email ID</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@annix.in"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-4 text-sm font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Sending Verification Code...' : 'Verify Email & Send Code'}
              </button>
            </form>
          )}

          {forgotStep === 'VERIFY' && (
            <form onSubmit={handleForgotVerify} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-900/15 bg-[#F4FAF6] px-3.5 py-2.5 text-xs">
                <span className="text-slate-700 truncate">
                  Email: <strong className="text-slate-900">{email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setForgotStep('EMAIL');
                    setForgotOtp('');
                    setError('');
                  }}
                  className="text-[11px] font-bold text-[#1B5E3A] hover:underline shrink-0 cursor-pointer"
                >
                  Change Email
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">6-Digit Verification Code</label>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleForgotRequest()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B5E3A] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Resend code
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-lg font-bold tracking-[0.35em] text-center text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={forgotUseCustomPassword}
                  onChange={(e) => setForgotUseCustomPassword(e.target.checked)}
                  className="rounded border-slate-300 text-[#1B5E3A]"
                />
                <span>Choose my own password instead of auto-generating one</span>
              </label>

              {forgotUseCustomPassword && (
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type={showForgotNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={forgotNewPassword}
                    onChange={(e) => setForgotNewPassword(e.target.value)}
                    placeholder="Enter password (min 8 chars)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-10 text-sm text-slate-900 focus:border-[#1B5E3A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowForgotNewPassword((prev) => !prev)}
                    aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
                  >
                    {showForgotNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-4 text-sm font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Verifying & Sending...' : 'Verify Code & Send Password to Email'}
              </button>
            </form>
          )}

          {forgotStep === 'SENT' && (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-emerald-200 bg-[#F4FAF6] p-4 space-y-2 text-xs text-slate-700">
                <p className="font-bold text-sm text-[#1B5E3A]">Password Dispatched to {email}</p>
                <p className="leading-relaxed">
                  Open the Annix email we just sent to copy your active sign-in password, then sign in below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setForgotStep('EMAIL');
                  setForgotNotice('');
                  setError('');
                }}
                className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-4 text-sm font-bold text-white hover:bg-[#14472B] cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                Continue to Sign In
              </button>
            </div>
          )}
        </div>
      )}

      {(authMode === 'LOGIN' ||
        authMode === 'BOOTSTRAP_ADMIN' ||
        authMode === 'BOOTSTRAP_SUPER') && (
        <div className="space-y-2.5 pt-1">
          <div className="relative flex items-center justify-center">
            <div className="border-t border-slate-200 w-full" />
            <span className="bg-white px-3 text-[11px] font-medium text-slate-400 whitespace-nowrap">
              or continue with Google
            </span>
            <div className="border-t border-slate-200 w-full" />
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleFirebaseGoogleSignIn()}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-60 transition-colors cursor-pointer shadow-2xs"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.04c1.73 0 3.27.6 4.49 1.76l3.36-3.36C17.81 1.54 15.14.5 12 .5 7.36.5 3.35 3.16 1.4 7.03l3.92 3.04C6.24 7.26 8.88 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.45a5.52 5.52 0 0 1-2.39 3.62l3.87 3c2.26-2.08 3.56-5.15 3.56-8.86z"
              />
              <path
                fill="#FBBC05"
                d="M5.32 14.93A7.01 7.01 0 0 1 4.95 12c0-1.02.18-2.01.37-2.93L1.4 6.03A11.48 11.48 0 0 0 .5 12c0 1.86.45 3.62 1.25 5.18l3.57-2.25z"
              />
              <path
                fill="#34A853"
                d="M12 23.5c3.14 0 5.77-1.04 7.69-2.82l-3.87-3c-1.07.72-2.44 1.15-3.82 1.15-3.12 0-5.76-2.22-6.68-5.03l-3.92 3.04C3.35 20.84 7.36 23.5 12 23.5z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>
        </div>
      )}

      {/* Mode Switch Footer Links */}
      <div className="pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
          {authMode !== 'LOGIN' ? (
            <button
              type="button"
              onClick={() => {
                setAuthMode('LOGIN');
                setForgotStep('EMAIL');
                setForgotOtp('');
                setForgotNewPassword('');
                setForgotNotice('');
                setError('');
              }}
              className="text-[#1B5E3A] hover:underline cursor-pointer"
            >
              ← Back to Sign In
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMessName('');
                setAuthMode('REGISTER_MESS');
                setError('');
              }}
              className="text-[#F96E2A] hover:underline cursor-pointer"
            >
              Register New Mess Workspace →
            </button>
          )}
          {authMode === 'LOGIN' && status?.needsAdminSetup && (
            <button
              type="button"
              onClick={() => {
                setAuthMode('BOOTSTRAP_ADMIN');
                setError('');
              }}
              className="text-[#1B5E3A] hover:underline cursor-pointer"
            >
              Setup First Mess Admin
            </button>
          )}
        </div>
      </div>
      </motion.div>
    );

  // Dedicated Mobile Device Direct Login Experience
  if (isMobileDevice) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#0E3621] via-[#1B5E3A] to-[#F4FAF6] flex flex-col justify-between p-4 sm:p-6">
        <header className="flex items-center justify-center pt-safe pt-2">
          <BrandMark size="md" variant="inverted" showText showTagline={false} />
        </header>

        <main className="my-auto py-5 w-full max-w-md mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="rounded-3xl border border-emerald-950/10 bg-white overflow-hidden shadow-2xl"
          >
            <div className="bg-gradient-to-r from-[#13462B] to-[#1B5E3A] px-5 py-4 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <AnnixWordmark size="xs" variant="inverted" />
                </div>
                <p className="text-sm font-bold text-white mt-0.5">{authHeaderTitle}</p>
              </div>
              {!heroCardIconErr ? (
                <img
                  src={BRAND_ICON_SRC}
                  alt="Annix"
                  onError={() => setHeroCardIconErr(true)}
                  className="h-9 w-auto object-contain shrink-0 drop-shadow-[0_0_2px_rgba(255,255,255,0.75)]"
                />
              ) : (
                <span className="h-10 w-10 rounded-xl bg-white/15 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  A
                </span>
              )}
            </div>

            <div className="p-5">{renderUnifiedAuthForm(false)}</div>
          </motion.div>
        </main>

        <footer className="text-center text-[11px] text-slate-600 space-y-2 pb-safe">
          <div className="flex justify-center">
            <PWAInstallButton variant="pill" />
          </div>
          <div className="flex items-center justify-center gap-4 font-mono">
            <a href={SUPPORT_PHONE_HREF} className="hover:text-[#1B5E3A]">{SUPPORT_PHONE}</a>
            <a href={SUPPORT_EMAIL_HREF} className="hover:text-[#1B5E3A]">{SUPPORT_EMAIL}</a>
          </div>
          <p className="text-slate-500">Handcrafted by Rohit Koli</p>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Marketing & Portal Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto h-16 px-4 sm:px-6 lg:px-6 xl:px-10 flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center gap-3 xl:gap-4">
          <button
            type="button"
            onClick={() => navigatePage('home')}
            className="text-left cursor-pointer shrink-0 whitespace-nowrap flex items-center lg:justify-self-start"
            aria-label="Annix Overview"
          >
            <BrandMark size="md" showText showTagline={false} />
          </button>

          <nav
            className="hidden lg:flex items-center justify-center gap-3 xl:gap-5 lg:justify-self-center"
            aria-label="Primary landing navigation"
          >
            <button
              type="button"
              onClick={() => navigatePage('home')}
              className={`text-[12px] xl:text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                activePage === 'home'
                  ? 'font-bold text-[#1B5E3A] border-b-2 border-[#1B5E3A]'
                  : 'font-medium text-slate-600 hover:text-[#1B5E3A]'
              }`}
            >
              {t('nav.overview', 'Overview')}
            </button>
            {topNavLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigatePage(link.id)}
                className={`text-[12px] xl:text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                  activePage === link.id
                    ? 'font-bold text-[#1B5E3A] border-b-2 border-[#1B5E3A]'
                    : 'font-medium text-slate-600 hover:text-[#1B5E3A]'
                }`}
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0 lg:justify-self-end">
            <PWAInstallButton variant="compact" />
            <LanguageSelector compact />
            <button
              type="button"
              onClick={() => openAuthFor()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14472B] shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{t('auth.signIn', 'Sign In')}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {([{ id: 'home' as const, label: t('nav.overview', 'Overview') }, ...topNavLinks]).map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigatePage(link.id)}
                className={`w-full text-left rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
                  activePage === link.id ? 'bg-[#1B5E3A] text-white' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {link.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Page Body */}
      <main className="flex-1">
        {apiLoadError && (
          <div className="bg-rose-50 border-b border-rose-200 px-4 py-2.5 text-xs text-rose-800">
            <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3">
              <span className="flex-1 min-w-0">Server data notice: {apiLoadError}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadInitialData()}
                  className="font-bold text-rose-900 underline cursor-pointer shrink-0"
                >
                  Retry Connection
                </button>
                <button
                  type="button"
                  onClick={() => setApiLoadError('')}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 transition-opacity cursor-pointer"
                  aria-label="Dismiss message"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
        {activePage === 'home' && (
          <>
            {/* Hero Section — Architectural Boxy Grid + Full-Viewport Centered Initial Fit */}
            <section className="relative overflow-hidden bg-box-grid border-b border-slate-200/80 lg:min-h-[calc(100dvh-4rem)] lg:flex lg:flex-col">
              <div className="w-full max-w-[1480px] mx-auto px-5 sm:px-7 lg:px-9 xl:px-10 py-6 lg:py-6 lg:my-auto grid grid-cols-1 lg:grid-cols-[minmax(375px,415px)_minmax(0,1fr)] xl:grid-cols-[minmax(415px,445px)_minmax(0,1fr)] 2xl:grid-cols-[465px_minmax(0,1fr)] gap-8 lg:gap-12 xl:gap-14 2xl:gap-16 items-center">
                {/* Left Hero Copy */}
                <div className="space-y-4">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <ShieldCheck className="h-4 w-4 text-[#1B5E3A] shrink-0" />
                    <AnnixWordmark size="xs" className="!text-xs" />
                    <span>· {t('hero.kicker', 'Multi-Mess Cloud Dining Platform').replace(/^Annix\s*·\s*/i, '')}</span>
                  </p>

                  <h1 className="font-display text-3xl sm:text-[40px] lg:text-[38px] xl:text-[42px] 2xl:text-[46px] font-extrabold tracking-tight leading-[1.08] text-slate-950 [text-wrap:balance]">
                    Automate mess dining,{' '}
                    <span className="text-[#1B5E3A]">not</span>{' '}
                    <span className="text-[#F96E2A]">manual registers.</span>
                  </h1>

                  <p className="text-sm sm:text-[15px] text-slate-600 max-w-[44ch] leading-relaxed">
                    {t(
                      'hero.desc',
                      'Manage Lunch & Dinner QR attendance, tiffin parcel dispatch, daily food ratings, automated absence rebates, and instant UPI or Razorpay billing backed by Cloud SQL PostgreSQL.'
                    )}
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => openAuthFor()}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-4 py-2.5 text-[13px] font-bold text-white hover:bg-[#14472B] shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{t('hero.ctaPrimary', 'Sign In to Workspace')}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigatePage('solutions')}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-slate-800 hover:border-[#1B5E3A]/40 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Building2 className="h-4 w-4 text-[#F96E2A]" />
                      <span>Role Portals &amp; Solutions</span>
                    </button>
                  </div>

                  <div className="pt-4 border-t border-slate-200/90 space-y-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1B5E3A]" />
                        Free up to {seatLimit} seats
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1B5E3A]" />
                        Multi-Mess Cloud SQL
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#F96E2A]" />
                        Lunch &amp; Dinner Ratings
                      </span>
                    </div>

                    {showcase?.activeMesses && showcase.activeMesses.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500">
                        <span className="text-slate-400">Active platform portals:</span>
                        <span className="text-slate-700 font-semibold">
                          {showcase.activeMesses.length} Mess Workspace{showcase.activeMesses.length === 1 ? '' : 's'} Live
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Hero Real Executive Dashboard + Wide Non-Overlapping Mobile App Mockup */}
                <div className="min-w-0">
                  {(() => {
                    const liveHasActivity =
                      activeSeats > 0 ||
                      (showcase?.todayStats?.lunchCheckedIn ?? 0) > 0 ||
                      (showcase?.todayStats?.dinnerCheckedIn ?? 0) > 0 ||
                      (showcase?.dailyFoodRating?.last7Days ?? []).some(
                        (d) => (d.lunchAvg ?? 0) > 0 || (d.dinnerAvg ?? 0) > 0
                      );
                    const usingSampleData =
                      previewDataMode === 'SAMPLE' || (previewDataMode === 'AUTO' && !liveHasActivity);

                    const displayMessName = 'Annix Central Mess';
                    const displaySeats = usingSampleData ? 142 : activeSeats;
                    const displayLimit = usingSampleData ? 150 : seatLimit;
                    const seatUtilPct =
                      displayLimit > 0 ? Math.min(100, Math.round((displaySeats / displayLimit) * 100)) : 0;

                    const activeItems = usingSampleData
                      ? previewShift === 'LUNCH'
                        ? ['Aloo Gobhi Masala', 'Yellow Dal Fry', 'Jeera Rice', '4 Phulka', 'Fresh Curd']
                        : ['Paneer Tikka Masala', 'Dal Tadka', 'Jeera Rice', '4 Phulka', 'Gulab Jamun']
                      : previewShift === 'LUNCH'
                        ? lunchItemsPreview
                        : dinnerItemsPreview;

                    const activeShiftStatus = previewShift === 'LUNCH' ? lunchStatus : dinnerStatus;
                    const activeCheckedIn = usingSampleData
                      ? previewShift === 'LUNCH'
                        ? 119
                        : 128
                      : previewShift === 'LUNCH'
                        ? showcase?.todayStats?.lunchCheckedIn ?? 0
                        : showcase?.todayStats?.dinnerCheckedIn ?? 0;
                    const activeDineIn = usingSampleData
                      ? previewShift === 'LUNCH'
                        ? 96
                        : 104
                      : previewShift === 'LUNCH'
                        ? showcase?.todayStats?.lunchDineIn ?? 0
                        : showcase?.todayStats?.dinnerDineIn ?? 0;
                    const activeParcel = usingSampleData
                      ? previewShift === 'LUNCH'
                        ? 23
                        : 24
                      : previewShift === 'LUNCH'
                        ? showcase?.todayStats?.lunchParcel ?? 0
                        : showcase?.todayStats?.dinnerParcel ?? 0;

                    const shiftRatingStat =
                      previewShift === 'LUNCH'
                        ? showcase?.dailyFoodRating?.lunch
                        : showcase?.dailyFoodRating?.dinner;
                    const shiftAvgRating = usingSampleData
                      ? previewShift === 'LUNCH'
                        ? 4.6
                        : 4.8
                      : shiftRatingStat?.avgRating ?? 0;
                    const shiftRatingCount = usingSampleData
                      ? previewShift === 'LUNCH'
                        ? 82
                        : 94
                      : shiftRatingStat?.totalRatings ?? 0;

                    const paidInvoicesDisplay = usingSampleData
                      ? 136
                      : showcase?.todayStats?.paidInvoicesCount ?? 0;
                    const totalInvoicesDisplay = usingSampleData
                      ? 142
                      : showcase?.todayStats?.totalInvoicesCount ?? 0;
                    const collectedAmountDisplay = usingSampleData
                      ? formatINR(136 * 3200)
                      : formatINR((showcase?.todayStats?.paidInvoicesCount ?? 0) * (showcase?.rebateRules?.defaultMonthlyBaseFee ?? 3200));

                    const servingWindow =
                      previewShift === 'LUNCH'
                        ? showcase?.mealCutoff?.lunchServingWindow || '12:30 – 14:30'
                        : showcase?.mealCutoff?.dinnerServingWindow || '19:30 – 21:30';
                    const cutoffTime =
                      previewShift === 'LUNCH'
                        ? showcase?.mealCutoff?.lunchCutoffTime || '11:30'
                        : showcase?.mealCutoff?.dinnerCutoffTime || '19:00';

                    const trailingDayLabels = (() => {
                      const base = showcase?.todayIST ? new Date(`${showcase.todayIST}T12:00:00Z`) : null;
                      if (!base || Number.isNaN(base.getTime())) {
                        return ['28', '29', '30', '01', '02', '03', '04'];
                      }
                      const labels: string[] = [];
                      for (let offset = -6; offset <= 0; offset += 1) {
                        const d = new Date(base.getTime() + offset * 86400000);
                        labels.push(String(d.getUTCDate()).padStart(2, '0'));
                      }
                      return labels;
                    })();

                    const sampleCurve =
                      previewShift === 'LUNCH'
                        ? [
                            { day: trailingDayLabels[0], primary: 4.1, secondary: 3.8, plates: 108 },
                            { day: trailingDayLabels[1], primary: 4.3, secondary: 3.9, plates: 112 },
                            { day: trailingDayLabels[2], primary: 4.2, secondary: 4.0, plates: 110 },
                            { day: trailingDayLabels[3], primary: 4.5, secondary: 4.1, plates: 118 },
                            { day: trailingDayLabels[4], primary: 4.4, secondary: 4.2, plates: 116 },
                            { day: trailingDayLabels[5], primary: 4.7, secondary: 4.3, plates: 124 },
                            { day: trailingDayLabels[6], primary: 4.6, secondary: 4.2, plates: 119 },
                          ]
                        : [
                            { day: trailingDayLabels[0], primary: 4.2, secondary: 3.9, plates: 114 },
                            { day: trailingDayLabels[1], primary: 4.4, secondary: 4.0, plates: 119 },
                            { day: trailingDayLabels[2], primary: 4.3, secondary: 4.1, plates: 116 },
                            { day: trailingDayLabels[3], primary: 4.6, secondary: 4.1, plates: 123 },
                            { day: trailingDayLabels[4], primary: 4.5, secondary: 4.2, plates: 121 },
                            { day: trailingDayLabels[5], primary: 4.9, secondary: 4.4, plates: 134 },
                            { day: trailingDayLabels[6], primary: 4.8, secondary: 4.3, plates: 128 },
                          ];

                    const liveDays = showcase?.dailyFoodRating?.last7Days ?? [];
                    const chartSeries = usingSampleData
                      ? sampleCurve
                      : (liveDays.length >= 2
                          ? liveDays.map((d) => ({
                              day: d.date.slice(8, 10) || formatShortDate(d.date).split(' ')[0] || d.date.slice(5),
                              primary: previewShift === 'LUNCH' ? (d.lunchAvg ?? 0) : (d.dinnerAvg ?? 0),
                              secondary: previewShift === 'LUNCH' ? (d.dinnerAvg ?? 0) : (d.lunchAvg ?? 0),
                              plates: previewShift === 'LUNCH' ? d.lunchCount : d.dinnerCount,
                            }))
                          : sampleCurve.map((s) => ({ ...s, primary: 0, secondary: 0, plates: 0 })));

                    const chartWidth = 380;
                    const chartHeight = 62;
                    const padX = 12;
                    const usableW = chartWidth - padX * 2;
                    const toPt = (val: number, idx: number, count: number) => {
                      const x = padX + (idx / Math.max(1, count - 1)) * usableW;
                      const clamped = Math.min(5, Math.max(0, val));
                      const y = clamped > 0 ? chartHeight - 10 - (clamped / 5) * (chartHeight - 24) : chartHeight - 10;
                      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
                    };

                    const primaryPts = chartSeries.map((d, i) => toPt(d.primary, i, chartSeries.length));
                    const secondaryPts = chartSeries.map((d, i) => toPt(d.secondary, i, chartSeries.length));

                    const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
                      if (pts.length === 0) return '';
                      let d = `M ${pts[0].x} ${pts[0].y}`;
                      for (let i = 0; i < pts.length - 1; i++) {
                        const p0 = pts[i];
                        const p1 = pts[i + 1];
                        const cx = ((p0.x + p1.x) / 2).toFixed(1);
                        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
                      }
                      return d;
                    };

                    const primaryLineD = buildSmoothPath(primaryPts);
                    const secondaryLineD = buildSmoothPath(secondaryPts);
                    const primaryAreaD =
                      primaryPts.length > 0
                        ? `${primaryLineD} L ${primaryPts[primaryPts.length - 1].x} ${chartHeight} L ${primaryPts[0].x} ${chartHeight} Z`
                        : '';
                    const safeChartIdx = Math.min(Math.max(0, activeChartIdx), chartSeries.length - 1);
                    const highlightedPt = primaryPts[safeChartIdx] ?? { x: padX, y: chartHeight - 10 };
                    const highlightedItem = chartSeries[safeChartIdx];

                    const recentActivityRows = usingSampleData
                      ? [
                          { code: 'POLLS', name: 'Special Menu Polls', detail: 'Active member voting', status: '3 open' },
                          { code: 'PARCEL', name: 'Tiffin Parcel Queue', detail: `${previewShift} dispatch count`, status: `${activeParcel} packed` },
                          { code: 'BILLS', name: 'Monthly Fee Ledger', detail: 'Paid invoices', status: `${paidInvoicesDisplay}/${totalInvoicesDisplay}` },
                        ]
                      : [
                          { code: 'POLLS', name: 'Special Menu Polls', detail: 'Active member voting', status: `${showcase?.todayStats?.openPollsCount ?? 0} open` },
                          { code: 'PARCEL', name: 'Tiffin Parcel Queue', detail: `${previewShift} dispatch count`, status: `${activeParcel} packed` },
                          { code: 'BILLS', name: 'Monthly Fee Ledger', detail: 'Paid invoices', status: `${paidInvoicesDisplay}/${totalInvoicesDisplay}` },
                        ];

                    const sidebarTabs: Array<{ id: string; label: string; icon: typeof LayoutGrid }> = [
                      { id: 'Dashboard', label: 'Dashboard', icon: LayoutGrid },
                      { id: 'Meals & Menu', label: 'Meals & Menu', icon: Utensils },
                      { id: 'Attendance & QR', label: 'QR & Pass', icon: QrCode },
                      { id: 'Members', label: 'Members', icon: Users },
                      { id: 'Billing', label: 'Billing', icon: CreditCard },
                      { id: 'Operations', label: 'Operations', icon: Sparkles },
                    ];

                    return (
                      <div className="flex flex-col md:flex-row items-center gap-6 md:gap-7 lg:gap-6 xl:gap-7 2xl:gap-9">
                        {/* Desktop Executive Dashboard Window (Fixed Height + Smooth Internal Scroll) */}
                        <div className="flex-1 min-w-0 w-full h-[438px] md:h-[468px] rounded-2xl border border-slate-200 bg-white shadow-[0_24px_56px_-16px_rgba(15,23,42,0.16)] overflow-hidden flex flex-col">
                          {/* Browser Card Header (Pinned) */}
                          <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-200/80 bg-white">
                            <div className="flex items-center gap-2 min-w-0">
                              {!heroCardIconErr ? (
                                <img
                                  src={BRAND_ICON_SRC}
                                  alt="Annix"
                                  onError={() => setHeroCardIconErr(true)}
                                  className="h-5 w-auto object-contain shrink-0"
                                />
                              ) : (
                                <span className="h-5 w-5 rounded-md bg-[#164A2C] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                  A
                                </span>
                              )}
                              <div className="flex items-center gap-1.5 min-w-0 text-xs">
                                <span className="font-extrabold text-[#0F2142] shrink-0">Dashboard</span>
                                <span className="text-slate-300" aria-hidden="true">|</span>
                                <span className="font-medium text-slate-600 truncate">
                                  {displayMessName}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-slate-100 border border-slate-200/80 px-2.5 py-1 text-[10px] font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                                {showcase
                                  ? `${formatShortDate(showcase.todayIST)} · ${showcase.currentTimeIST}`
                                  : 'Live IST'}
                              </span>
                              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-[10px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => setPreviewShift('LUNCH')}
                                  className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                                    previewShift === 'LUNCH'
                                      ? 'bg-[#0F2142] text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Lunch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPreviewShift('DINNER')}
                                  className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                                    previewShift === 'DINNER'
                                      ? 'bg-[#164A2C] text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Dinner
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Compact Horizontal Tabs for Narrow Mobile Viewports */}
                          <div className="sm:hidden shrink-0 flex items-center gap-1 overflow-x-auto mm-thin-scroll px-3 py-1.5 border-b border-slate-200/80 bg-slate-50/70">
                            {sidebarTabs.map((tab) => {
                              const active = previewNav === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => setPreviewNav(tab.id)}
                                  className={`px-2.5 py-1 rounded-md text-[10px] whitespace-nowrap shrink-0 cursor-pointer ${
                                    active
                                      ? 'bg-white text-[#0F2142] font-bold border border-slate-200 shadow-2xs'
                                      : 'text-slate-600 font-medium'
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>

                          {/* Dashboard Body (Locked Container + Internal Scroll) */}
                          <div className="flex flex-1 min-h-0 overflow-hidden">
                            {/* Light Executive Sidebar (Pinned) */}
                            <div className="hidden sm:flex sm:flex-col sm:justify-between w-[124px] xl:w-[130px] 2xl:w-[136px] shrink-0 border-r border-slate-200/80 bg-slate-50/80 p-2 gap-2 overflow-y-auto mm-thin-scroll">
                              <div className="space-y-0.5">
                                {sidebarTabs.map((tab) => {
                                  const Icon = tab.icon;
                                  const active = previewNav === tab.id;
                                  return (
                                    <button
                                      key={tab.id}
                                      type="button"
                                      onClick={() => setPreviewNav(tab.id)}
                                      className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition-all cursor-pointer text-left truncate ${
                                        active
                                          ? 'bg-white text-slate-950 font-bold border border-slate-200 shadow-2xs'
                                          : 'font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900'
                                      }`}
                                    >
                                      <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#1B5E3A]' : 'text-slate-400'}`} />
                                      <span className="truncate">{tab.label}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="pt-2 border-t border-slate-200/80 space-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => openAuthFor(undefined, 'REGISTER_MESS')}
                                  className="w-full text-left px-2 py-1 text-[10px] font-semibold text-slate-600 hover:text-[#1B5E3A] cursor-pointer truncate"
                                >
                                  + New Mess
                                </button>
                                <p className="px-2 text-[9px] text-slate-400 truncate">
                                  Admin adds members
                                </p>
                              </div>
                            </div>

                            {/* Dashboard Main Canvas (Pinned Title Bar + Scrollable Viewport) */}
                            <div className="flex-1 min-w-0 min-h-0 bg-white flex flex-col overflow-hidden">
                              <div className="shrink-0 px-3.5 pt-3 pb-2 border-b border-slate-100/90 flex flex-wrap items-center justify-between gap-2 bg-white">
                                <div className="min-w-0">
                                  <p className="text-[10px] font-medium text-slate-500 truncate">
                                    {servingWindow} · Cut-off {cutoffTime} IST · {usingSampleData ? 'Sample Workspace' : 'Live PostgreSQL'}
                                  </p>
                                  <h2 className="font-display text-[16px] font-extrabold text-[#0F2142] truncate">
                                    {previewNav === 'Dashboard' &&
                                      (previewShift === 'LUNCH' ? 'Lunch Shift Overview' : 'Dinner Shift Overview')}
                                    {previewNav === 'Meals & Menu' && 'Daily Menu & Tiffin Dispatch'}
                                    {previewNav === 'Attendance & QR' && 'Two-Time QR Entry & Exit'}
                                    {previewNav === 'Members' && 'Active Seats & Meal Plans'}
                                    {previewNav === 'Billing' && 'Monthly Invoices & Rebate Engine'}
                                    {previewNav === 'Operations' && 'Multi-Mess & Pantry Controls'}
                                  </h2>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewDataMode((prev) =>
                                        prev === 'LIVE' || (prev === 'AUTO' && liveHasActivity) ? 'SAMPLE' : 'LIVE'
                                      )
                                    }
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 cursor-pointer whitespace-nowrap shadow-2xs"
                                    title="Switch between realistic sample mess preview and live Cloud SQL numbers"
                                  >
                                    {usingSampleData ? 'Show Live DB' : 'Sample Preview'}
                                  </button>
                                  <span
                                    className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[10px] font-bold shrink-0 ${
                                      activeShiftStatus === 'ON'
                                        ? 'bg-emerald-50 text-[#164A2C] border border-emerald-200'
                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                    }`}
                                  >
                                    {previewShift} {activeShiftStatus}
                                  </span>
                                </div>
                              </div>

                              <div className="flex-1 min-h-0 overflow-y-auto mm-thin-scroll px-3 py-2.5 space-y-2.5">

                              {previewNav === 'Dashboard' && (
                                <div className="space-y-2.5">
                                  {/* 4 Executive Metric Cards */}
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-2 min-w-0">
                                      <p className="text-[8.5px] font-bold uppercase tracking-normal text-slate-500 truncate">
                                        Active Seats
                                      </p>
                                      <p className="font-mono text-[13px] font-extrabold text-slate-950 tabular-nums mt-0.5">
                                        {displaySeats}
                                        <span className="text-[10px] font-normal text-slate-400">/{displayLimit}</span>
                                      </p>
                                      <p className="text-[9.5px] font-medium text-[#1B5E3A] truncate mt-0.5 tabular-nums">
                                        {seatUtilPct}% occupied
                                      </p>
                                    </div>

                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-2 min-w-0">
                                      <p className="text-[8.5px] font-bold uppercase tracking-normal text-slate-500 truncate">
                                        Check-Ins
                                      </p>
                                      <p className="font-mono text-[13px] font-extrabold text-slate-950 tabular-nums mt-0.5">
                                        {activeCheckedIn}
                                      </p>
                                      <p className="text-[9px] font-medium text-slate-500 truncate mt-0.5 tabular-nums">
                                        {activeDineIn} dine · {activeParcel} tiffin
                                      </p>
                                    </div>

                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-2 min-w-0">
                                      <p className="text-[8.5px] font-bold uppercase tracking-normal text-slate-500 truncate">
                                        Food Rating
                                      </p>
                                      <p className="font-mono text-[13px] font-extrabold text-slate-950 tabular-nums mt-0.5 flex items-center gap-1">
                                        <span>{shiftAvgRating > 0 ? shiftAvgRating.toFixed(1) : 'New'}</span>
                                        <Star className="h-3 w-3 fill-amber-400 text-amber-500 shrink-0" />
                                      </p>
                                      <p className="text-[9.5px] font-medium text-[#1B5E3A] truncate mt-0.5 tabular-nums">
                                        {shiftRatingCount > 0 ? `${shiftRatingCount} reviews` : 'Open votes'}
                                      </p>
                                    </div>

                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-2 min-w-0">
                                      <p className="text-[8.5px] font-bold uppercase tracking-normal text-slate-500 truncate">
                                        Month Bills
                                      </p>
                                      <p className="font-mono text-[13px] font-extrabold text-slate-950 tabular-nums mt-0.5 truncate">
                                        {collectedAmountDisplay}
                                      </p>
                                      <p className="text-[9px] font-medium text-slate-500 truncate mt-0.5 tabular-nums">
                                        {paidInvoicesDisplay}/{totalInvoicesDisplay} UPI paid
                                      </p>
                                    </div>
                                  </div>

                                  {/* Smooth Cubic Bezier Dual-Line Analytics Chart */}
                                  <div className="rounded-xl border border-slate-200/90 bg-white p-3 space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                                      <div className="flex items-center gap-3">
                                        <span className="font-bold text-slate-800">
                                          7-Day Food Rating &amp; Turnout
                                        </span>
                                        <span className="hidden xl:inline-flex items-center gap-2 text-[9px] text-slate-500">
                                          <span className="inline-flex items-center gap-1">
                                            <span className="h-1.5 w-3 rounded-full bg-[#10B981]" />
                                            {previewShift === 'LUNCH' ? 'Lunch' : 'Dinner'}
                                          </span>
                                          <span className="inline-flex items-center gap-1">
                                            <span className="h-0.5 w-3 border-t border-dashed border-slate-400" />
                                            Alt Shift
                                          </span>
                                        </span>
                                      </div>
                                      <span className="font-mono font-semibold text-[#1B5E3A] tabular-nums">
                                        {highlightedItem
                                          ? `${highlightedItem.day} · ${highlightedItem.primary > 0 ? `${highlightedItem.primary.toFixed(1)}★` : '—'} · ${highlightedItem.plates} plates`
                                          : 'Live Window'}
                                      </span>
                                    </div>

                                    <svg
                                      viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                                      className="w-full h-[58px] overflow-visible"
                                      aria-label="7-Day food rating and turnout curve"
                                    >
                                      <defs>
                                        <linearGradient id="annixCurveFill" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                                          <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                                        </linearGradient>
                                      </defs>
                                      {[14, 30, 46].map((gy) => (
                                        <line
                                          key={gy}
                                          x1={padX}
                                          y1={gy}
                                          x2={chartWidth - padX}
                                          y2={gy}
                                          stroke="#E2E8F0"
                                          strokeWidth="1"
                                          strokeDasharray="2 3"
                                        />
                                      ))}
                                      <path
                                        d={secondaryLineD}
                                        fill="none"
                                        stroke="#94A3B8"
                                        strokeWidth="1.5"
                                        strokeDasharray="4 4"
                                      />
                                      <path d={primaryAreaD} fill="url(#annixCurveFill)" />
                                      <path
                                        d={primaryLineD}
                                        fill="none"
                                        stroke="#10B981"
                                        strokeWidth="2.4"
                                        strokeLinecap="round"
                                      />
                                      <line
                                        x1={highlightedPt.x}
                                        y1={highlightedPt.y}
                                        x2={highlightedPt.x}
                                        y2={chartHeight - 6}
                                        stroke="#10B981"
                                        strokeWidth="1"
                                        strokeDasharray="2 2"
                                        opacity="0.45"
                                      />
                                      <circle
                                        cx={highlightedPt.x}
                                        cy={highlightedPt.y}
                                        r="5.5"
                                        fill="#10B981"
                                        opacity="0.22"
                                      />
                                      <circle
                                        cx={highlightedPt.x}
                                        cy={highlightedPt.y}
                                        r="3"
                                        fill="#FFFFFF"
                                        stroke="#164A2C"
                                        strokeWidth="2"
                                      />
                                      {primaryPts.map((pt, idx) => (
                                        <circle
                                          key={chartSeries[idx].day}
                                          cx={pt.x}
                                          cy={pt.y}
                                          r="8"
                                          fill="transparent"
                                          className="cursor-pointer"
                                          onClick={() => setActiveChartIdx(idx)}
                                        />
                                      ))}
                                    </svg>

                                    <div className="flex items-center justify-between px-1 text-[9px] font-mono text-slate-400">
                                      {chartSeries.map((item, idx) => (
                                        <button
                                          key={item.day}
                                          type="button"
                                          onClick={() => setActiveChartIdx(idx)}
                                          className={`cursor-pointer transition-colors ${
                                            safeChartIdx === idx
                                              ? 'font-extrabold text-[#0F2142]'
                                              : 'hover:text-slate-700'
                                          }`}
                                        >
                                          {item.day}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Live Counter Ledger & Menu Summary */}
                                  <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden divide-y divide-slate-100 text-[11px]">
                                    <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-slate-50/70">
                                      <span className="font-bold text-slate-800 shrink-0">
                                        {previewShift === 'LUNCH' ? 'Lunch' : 'Dinner'} Dishes
                                      </span>
                                      <span className="text-[10px] font-medium text-slate-600 truncate">
                                        {activeItems.length > 0 ? activeItems.join(' · ') : 'Awaiting dish sync'}
                                      </span>
                                    </div>
                                    {recentActivityRows.map((row) => (
                                      <div key={row.code} className="px-3 py-1.5 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="font-mono text-[10px] font-bold text-slate-400 shrink-0">
                                            {row.code}
                                          </span>
                                          <span className="font-semibold text-slate-800 truncate">{row.name}</span>
                                          <span className="hidden xl:inline text-[10px] text-slate-400 truncate">
                                            · {row.detail}
                                          </span>
                                        </div>
                                        <span className="font-mono text-[10px] font-bold text-[#1B5E3A] tabular-nums shrink-0">
                                          {row.status}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {previewNav === 'Meals & Menu' && (
                                <div className="space-y-3 my-auto">
                                  <div className="grid grid-cols-3 gap-2.5">
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Active Shift</p>
                                      <p className="font-mono text-sm font-extrabold text-[#1B5E3A] mt-0.5">
                                        {previewShift}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Guest Plate</p>
                                      <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                                        {formatINR(showcase?.mealCutoff?.guestPlateRateInr ?? 80)}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Shift Rating</p>
                                      <p className="font-mono text-sm font-extrabold text-amber-700 mt-0.5">
                                        {shiftAvgRating > 0 ? `${shiftAvgRating.toFixed(1)} ★` : 'Open'}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-2 text-[11px]">
                                    <p className="font-bold text-slate-900">Published Menu &amp; Member Feedback</p>
                                    <p className="text-slate-600 leading-relaxed">
                                      {activeItems.length > 0
                                        ? activeItems.join(' · ')
                                        : `No ${previewShift.toLowerCase()} dishes published yet today.`}
                                    </p>
                                    <p className="text-[10px] text-slate-500">
                                      Members choose Dine-In or Tiffin Parcel before {cutoffTime} IST and submit daily Lunch/Dinner star ratings.
                                    </p>
                                  </div>
                                </div>
                              )}

                              {previewNav === 'Attendance & QR' && (
                                <div className="space-y-3 my-auto">
                                  <div className="grid grid-cols-3 gap-2.5">
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Lunch Check-In</p>
                                      <p className="font-mono text-sm font-extrabold text-[#1B5E3A] tabular-nums mt-0.5">
                                        {usingSampleData ? 119 : showcase?.todayStats?.lunchCheckedIn ?? 0}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Dinner Check-In</p>
                                      <p className="font-mono text-sm font-extrabold text-[#F96E2A] tabular-nums mt-0.5">
                                        {usingSampleData ? 128 : showcase?.todayStats?.dinnerCheckedIn ?? 0}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Verification</p>
                                      <p className="font-mono text-xs font-extrabold text-slate-900 mt-1">HMAC QR</p>
                                    </div>
                                  </div>
                                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-1.5 text-[11px]">
                                    <p className="font-bold text-slate-900">Two-Time Check-In &amp; Pass Scanner</p>
                                    <p className="text-slate-600">
                                      Separate Lunch and Dinner check-in/out timestamps prevent duplicate entries and compute continuous absence rebates automatically.
                                    </p>
                                  </div>
                                </div>
                              )}

                              {previewNav === 'Members' && (
                                <div className="space-y-3 my-auto">
                                  <div className="grid grid-cols-3 gap-2.5">
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Active Seats</p>
                                      <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                                        {displaySeats}/{displayLimit}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Meal Plans</p>
                                      <p className="font-mono text-xs font-extrabold text-[#1B5E3A] mt-1">Full / L / D</p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Dietary Tags</p>
                                      <p className="font-mono text-xs font-extrabold text-[#F96E2A] mt-1">Veg · Jain</p>
                                    </div>
                                  </div>
                                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-1.5 text-[11px]">
                                    <p className="font-bold text-slate-900">Resident Directory &amp; Digital Pass ID</p>
                                    <p className="text-slate-600">
                                      Assign per-member monthly plans, custom fees, and scannable Digital Member Passes scoped per mess workspace.
                                    </p>
                                  </div>
                                </div>
                              )}

                              {previewNav === 'Billing' && (
                                <div className="space-y-3 my-auto">
                                  <div className="grid grid-cols-3 gap-2.5">
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Base Fee</p>
                                      <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                                        {formatINR(showcase?.rebateRules?.defaultMonthlyBaseFee ?? 3200)}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Rebate Rule</p>
                                      <p className="font-mono text-sm font-extrabold text-[#1B5E3A] tabular-nums mt-0.5">
                                        {showcase?.rebateRules?.minContinuousAbsentDays ?? 3}d+ Streak
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Checkout</p>
                                      <p className="font-mono text-xs font-extrabold text-[#F96E2A] mt-1">
                                        {showcase?.razorpayConfigured ? 'Razorpay + UPI' : 'UPI + UTR'}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-1.5 text-[11px]">
                                    <p className="font-bold text-slate-900">Automated Invoices &amp; PNG Receipts</p>
                                    <p className="text-slate-600">
                                      Continuous absence streaks deduct automatically; members settle bills via UPI QR or Razorpay and export signed receipts.
                                    </p>
                                  </div>
                                </div>
                              )}

                              {previewNav === 'Operations' && (
                                <div className="space-y-3 my-auto">
                                  <div className="grid grid-cols-3 gap-2.5">
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Database</p>
                                      <p className="font-mono text-xs font-extrabold text-[#1B5E3A] mt-1">Cloud SQL</p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Workspaces</p>
                                      <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                                        {showcase?.totalMesses ?? status?.totalMesses ?? 1}
                                      </p>
                                    </div>
                                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-2.5">
                                      <p className="text-[9px] font-bold uppercase text-slate-400">Workbooks</p>
                                      <p className="font-mono text-xs font-extrabold text-slate-900 mt-1">.XLSX</p>
                                    </div>
                                  </div>
                                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-1.5 text-[11px]">
                                    <p className="font-bold text-slate-900">Super Admin &amp; Kitchen Controls</p>
                                    <p className="text-slate-600">
                                      Website Owner oversees all registered messes, pantry low-stock guards, daily kitchen spending, and Excel audit exports.
                                    </p>
                                  </div>
                                </div>
                              )}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Authentic Fixed-Size 3D Silver Titanium iPhone 15/16 Pro Frame (Matches Reference Hardware Chassis) */}
                        <div className="relative w-[244px] sm:w-[248px] lg:w-[236px] xl:w-[246px] 2xl:w-[258px] h-[468px] shrink-0 select-none mx-auto md:mx-0 flex items-center justify-center">
                          {/* Ambient Contact Shadow */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-3 inset-x-4 h-5 rounded-full bg-slate-900/20 blur-md"
                          />

                          <div className="relative w-full h-full md:[transform:perspective(1150px)_rotateY(-11deg)_rotateX(1.5deg)] transition-transform duration-300">
                            {/* Extruded Brushed Silver Titanium Left & Bottom 3D Chassis Thickness */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute -left-[9px] top-[3px] -bottom-[6px] right-[4px] rounded-[2.6rem] bg-[linear-gradient(180deg,#E9ECEF_0%,#C2C7CE_16%,#F3F5F7_44%,#B0B7C0_72%,#DDE1E6_100%)] ring-1 ring-[#959CA6]/80 shadow-[-8px_16px_28px_rgba(15,23,42,0.22)]"
                            >
                              {/* Antenna Band Seams */}
                              <span className="absolute left-0 top-[44px] h-[2px] w-[10px] bg-slate-600/45" />
                              <span className="absolute left-0 bottom-[44px] h-[2px] w-[10px] bg-slate-600/45" />
                              <span className="absolute bottom-0 left-[42px] h-[6px] w-[2px] bg-slate-600/45" />

                              {/* Tactile Left Side Hardware Buttons (Action, Vol+, Vol-) */}
                              <span className="absolute -left-[2.5px] top-[68px] h-[18px] w-[3px] rounded-l-sm bg-gradient-to-b from-[#F8F9FA] via-[#B8BEC6] to-[#8C939D] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),-1px_0_2px_rgba(15,23,42,0.24)]" />
                              <span className="absolute -left-[2.5px] top-[98px] h-[30px] w-[3px] rounded-l-sm bg-gradient-to-b from-[#F8F9FA] via-[#B8BEC6] to-[#8C939D] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),-1px_0_2px_rgba(15,23,42,0.24)]" />
                              <span className="absolute -left-[2.5px] top-[136px] h-[30px] w-[3px] rounded-l-sm bg-gradient-to-b from-[#F8F9FA] via-[#B8BEC6] to-[#8C939D] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),-1px_0_2px_rgba(15,23,42,0.24)]" />

                              {/* Bottom Metallic Rim: Speaker Grilles + USB-C Port */}
                              <div className="absolute bottom-[1.5px] left-1/2 -translate-x-1/2 flex items-center gap-2">
                                <span className="flex items-center gap-[2px]">
                                  <span className="h-[2px] w-[2px] rounded-full bg-slate-700/75" />
                                  <span className="h-[2px] w-[2px] rounded-full bg-slate-700/75" />
                                  <span className="h-[2px] w-[2px] rounded-full bg-slate-700/75" />
                                </span>
                                <span className="h-[3.5px] w-[18px] rounded-full bg-slate-800 ring-1 ring-white/40" />
                                <span className="flex items-center gap-[2px]">
                                  <span className="h-[2px] w-[2px] rounded-full bg-slate-700/75" />
                                  <span className="h-[2px] w-[2px] rounded-full bg-slate-700/75" />
                                  <span className="h-[2px] w-[2px] rounded-full bg-slate-700/75" />
                                </span>
                              </div>
                            </div>

                            {/* Front Polished Brushed Silver Titanium Bezel */}
                            <div className="relative h-full w-full rounded-[2.5rem] p-[3.5px] bg-[linear-gradient(145deg,#FAFBFC_0%,#CFD4DA_28%,#F3F5F7_54%,#B3B9C1_82%,#E7EAEE_100%)] ring-1 ring-[#8D959F]/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95)]">
                              {/* Ultra-Thin Black OLED Display Glass Bezel */}
                              <div className="h-full w-full rounded-[2.25rem] bg-[#0B0C0E] p-[4.5px] overflow-hidden shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
                                {/* Fixed-Size iPhone Screen with Pinned Chrome & Scrollable App Content */}
                                <div className="h-full w-full rounded-[1.95rem] bg-[#F7F6F1] overflow-hidden flex flex-col text-slate-900">
                                  {/* Phone Status Bar + Authentic Dynamic Island (Pinned) */}
                                  <div className="shrink-0 bg-[#164A2C] text-white px-3.5 pt-2 pb-1.5 flex items-center justify-between text-[9px] font-mono">
                                    <span className="tabular-nums font-semibold w-10">
                                      {showcase?.currentTimeIST || '16:03'}
                                    </span>
                                    <span
                                      aria-hidden="true"
                                      className="h-[15px] w-[64px] rounded-full bg-[#08090B] ring-1 ring-white/10 flex items-center justify-end pr-1.5 shrink-0"
                                    >
                                      <span className="h-[6.5px] w-[6.5px] rounded-full bg-[radial-gradient(circle_at_35%_35%,#4F6DB8_0%,#0F172A_62%,#020617_100%)] ring-1 ring-white/15" />
                                    </span>
                                    <span className="inline-flex items-center justify-end gap-1 w-10">
                                      <Wifi className="h-2.5 w-2.5" />
                                      <Battery className="h-3 w-3" />
                                    </span>
                                  </div>

                                  {/* Mobile App Header (Pinned) */}
                                  <div className="shrink-0 bg-gradient-to-r from-[#144328] to-[#1A5634] text-white px-3.5 pt-0.5 pb-2.5 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="h-6 w-6 rounded-md bg-white/15 border border-white/15 flex items-center justify-center text-[10px] font-extrabold text-[#D7E87A] shrink-0">
                                        A
                                      </span>
                                      <div className="min-w-0">
                                        <p className="text-[11px] font-extrabold leading-none truncate text-white">
                                          Annix App
                                        </p>
                                        <p className="text-[8.5px] text-emerald-100/80 truncate mt-0.5">
                                          {displayMessName}
                                        </p>
                                      </div>
                                    </div>
                                    <span className="rounded-md bg-white/12 border border-white/15 px-1.5 py-0.5 text-[8px] font-bold text-emerald-50 shrink-0">
                                      {previewShift}
                                    </span>
                                  </div>

                                  {/* Mobile App Scrollable Viewport (Never Stretches Frame) */}
                                  <div className="flex-1 min-h-0 overflow-y-auto mm-thin-scroll p-2.5 space-y-2">
                                    {mobilePhoneTab === 'HOME' && (
                                      <div className="space-y-2">
                                        <div className="rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-2xs space-y-2">
                                          <div className="flex items-center justify-between text-[10px]">
                                            <span className="font-extrabold text-[#0F2142]">
                                              Today&apos;s {previewShift === 'LUNCH' ? 'Lunch' : 'Dinner'}
                                            </span>
                                            <span
                                              className={`font-bold text-[8.5px] px-1.5 py-0.5 rounded-md ${
                                                activeShiftStatus === 'ON'
                                                  ? 'bg-emerald-50 text-[#164A2C]'
                                                  : 'bg-rose-50 text-rose-700'
                                              }`}
                                            >
                                              {activeShiftStatus}
                                            </span>
                                          </div>

                                          <p className="text-[9.5px] font-medium text-slate-600 leading-snug">
                                            {activeItems.length > 0 ? activeItems.join(' · ') : 'Menu sync ready'}
                                          </p>

                                          {/* Interactive Dine-in Hall / Tiffin Parcel Switch */}
                                          <div className="grid grid-cols-2 gap-1.5 text-[8.5px] font-bold">
                                            <button
                                              type="button"
                                              onClick={() => setPreviewDiningMode('DINE_IN')}
                                              className={`rounded-lg py-1.5 cursor-pointer transition-colors ${
                                                previewDiningMode === 'DINE_IN'
                                                  ? 'bg-[#164A2C] text-white shadow-2xs'
                                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                                              }`}
                                            >
                                              Dine-in Hall
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setPreviewDiningMode('TIFFIN_PARCEL')}
                                              className={`rounded-lg py-1.5 cursor-pointer transition-colors ${
                                                previewDiningMode === 'TIFFIN_PARCEL'
                                                  ? 'bg-[#D95333] text-white shadow-2xs'
                                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                                              }`}
                                            >
                                              Tiffin Parcel
                                            </button>
                                          </div>

                                          <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[9px]">
                                            <span className="inline-flex items-center gap-0.5 font-mono font-bold text-[#D95333]">
                                              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                                              {shiftAvgRating > 0 ? `${shiftAvgRating.toFixed(1)} (${shiftRatingCount})` : 'Rate Meal'}
                                            </span>
                                            <span className="font-mono font-medium text-slate-500">
                                              {previewDiningMode === 'DINE_IN' ? 'Hall Ready' : 'Parcel Queue'}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="rounded-2xl bg-gradient-to-br from-[#0F3921] to-[#164A2C] text-white p-2.5 flex items-center gap-2.5 shadow-sm">
                                          <div className="rounded-xl bg-white p-1.5 shrink-0 shadow-2xs">
                                            {phoneQrUrl ? (
                                              <img
                                                src={phoneQrUrl}
                                                alt="Scan Pass QR"
                                                className="h-12 w-12"
                                              />
                                            ) : (
                                              <div className="h-12 w-12 flex items-center justify-center text-[8px] text-slate-400">
                                                QR
                                              </div>
                                            )}
                                          </div>
                                          <div className="min-w-0 space-y-0.5">
                                            <p className="font-mono text-[8px] text-[#D7E87A] font-bold tracking-wide">
                                              #MM-104 · FULL PLAN
                                            </p>
                                            <p className="text-[10.5px] font-extrabold leading-tight">Digital Entry QR</p>
                                            <p className="text-[8px] text-emerald-100/85 leading-tight">
                                              Scan at counter or install PWA
                                            </p>
                                          </div>
                                        </div>

                                        {/* Scrollable Extra Mobile Details */}
                                        <div className="rounded-xl border border-slate-200/90 bg-white p-2.5 space-y-1.5 text-[9px]">
                                          <div className="flex items-center justify-between">
                                            <span className="font-bold text-[#0F2142]">Serving Window</span>
                                            <span className="font-mono font-semibold text-[#164A2C]">{servingWindow}</span>
                                          </div>
                                          <div className="flex items-center justify-between text-slate-600">
                                            <span>Rebate Rule ({showcase?.rebateRules?.minContinuousAbsentDays ?? 3}d+ streak)</span>
                                            <span className="font-mono font-bold text-[#0F2142]">
                                              −{formatINR(showcase?.rebateRules?.rebatePerDay ?? 80)}/day
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between text-slate-600">
                                            <span>Monthly Plan Fee</span>
                                            <span className="font-mono font-bold text-[#164A2C]">
                                              {formatINR(showcase?.rebateRules?.defaultMonthlyBaseFee ?? 3200)}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {mobilePhoneTab === 'PASS' && (
                                      <div className="rounded-2xl bg-white border border-slate-200/90 p-3 text-center space-y-2">
                                        <p className="font-mono text-[9px] font-bold text-slate-400">#MM-104 · VERIFIED</p>
                                        <p className="text-[11px] font-extrabold text-[#164A2C]">Member Entry QR</p>
                                        {phoneQrUrl ? (
                                          <img
                                            src={phoneQrUrl}
                                            alt="Member Entry & PWA Install QR"
                                            className="h-24 w-24 mx-auto"
                                          />
                                        ) : (
                                          <div className="h-24 w-24 mx-auto flex items-center justify-center text-[9px] text-slate-400">
                                            QR Ready
                                          </div>
                                        )}
                                        <p className="text-[9px] font-mono font-semibold text-slate-600">
                                          Lunch {lunchStatus} · Dinner {dinnerStatus}
                                        </p>
                                        <p className="text-[8.5px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                                          Present at counter scanner for sub-second shift attendance &amp; tiffin tracking.
                                        </p>
                                      </div>
                                    )}

                                    {mobilePhoneTab === 'MENU' && (
                                      <div className="space-y-1.5">
                                        <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-1">
                                          <div className="flex items-center justify-between text-[9px]">
                                            <span className="font-bold text-[#164A2C]">Lunch Dishes</span>
                                            <span className="font-mono text-amber-700 font-bold">
                                              {usingSampleData
                                                ? '4.6★'
                                                : showcase?.dailyFoodRating?.lunch?.avgRating
                                                  ? `${showcase.dailyFoodRating.lunch.avgRating.toFixed(1)}★`
                                                  : '—'}
                                            </span>
                                          </div>
                                          <p className="text-[9px] text-slate-600 leading-snug">
                                            {usingSampleData
                                              ? 'Aloo Gobhi Masala · Yellow Dal Fry · Jeera Rice · 4 Phulka · Fresh Curd'
                                              : lunchItemsPreview.length > 0
                                                ? lunchItemsPreview.join(' · ')
                                                : 'Awaiting lunch menu'}
                                          </p>
                                        </div>
                                        <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-1">
                                          <div className="flex items-center justify-between text-[9px]">
                                            <span className="font-bold text-[#D95333]">Dinner Dishes</span>
                                            <span className="font-mono text-amber-700 font-bold">
                                              {usingSampleData
                                                ? '4.8★'
                                                : showcase?.dailyFoodRating?.dinner?.avgRating
                                                  ? `${showcase.dailyFoodRating.dinner.avgRating.toFixed(1)}★`
                                                  : '—'}
                                            </span>
                                          </div>
                                          <p className="text-[9px] text-slate-600 leading-snug">
                                            {usingSampleData
                                              ? 'Paneer Tikka Masala · Dal Tadka · Jeera Rice · 4 Phulka · Gulab Jamun'
                                              : dinnerItemsPreview.length > 0
                                                ? dinnerItemsPreview.join(' · ')
                                                : 'Awaiting dinner menu'}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => openAuthFor()}
                                          className="w-full rounded-lg bg-[#164A2C] py-1.5 text-[9px] font-bold text-white cursor-pointer"
                                        >
                                          Rate Today&apos;s Meal →
                                        </button>
                                      </div>
                                    )}

                                    {mobilePhoneTab === 'PAY' && (
                                      <div className="space-y-2">
                                        <div className="rounded-2xl bg-white border border-slate-200/90 p-3 space-y-2">
                                          <div className="flex items-center justify-between text-[9px]">
                                            <span className="font-bold text-[#0F2142]">Current Month Fee</span>
                                            <span className="rounded bg-emerald-50 text-[#164A2C] px-1.5 py-0.5 font-bold text-[8px]">
                                              {showcase?.razorpayConfigured ? 'RAZORPAY + UPI' : 'UPI QR'}
                                            </span>
                                          </div>
                                          <p className="font-mono text-base font-extrabold text-[#164A2C] tabular-nums">
                                            {formatINR(showcase?.rebateRules?.defaultMonthlyBaseFee ?? 3200)}
                                          </p>
                                          <p className="text-[8.5px] text-slate-500 leading-snug">
                                            Automatic deductions for continuous absence streaks &amp; instant PNG receipts.
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() => openAuthFor()}
                                            className="w-full rounded-lg bg-[#D95333] py-1.5 text-[9px] font-bold text-white cursor-pointer"
                                          >
                                            Open Billing &amp; Receipts →
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    <div className="flex items-center justify-between text-[8px] font-medium text-slate-500 px-0.5 pb-0.5">
                                      <span>Cut-off {cutoffTime} IST</span>
                                      <span>Android &amp; Web</span>
                                    </div>
                                  </div>

                                  {/* Real Mobile App Bottom Nav Bar (Pinned) */}
                                  <div className="shrink-0 bg-white border-t border-slate-200 px-1 py-1.5 grid grid-cols-5 text-[8px] font-semibold">
                                    <button
                                      type="button"
                                      onClick={() => setMobilePhoneTab('HOME')}
                                      className={`flex flex-col items-center gap-0.5 cursor-pointer ${
                                        mobilePhoneTab === 'HOME' ? 'text-[#164A2C] font-bold' : 'text-slate-400'
                                      }`}
                                    >
                                      <Home className="h-3 w-3" />
                                      <span>Home</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setMobilePhoneTab('PASS')}
                                      className={`flex flex-col items-center gap-0.5 cursor-pointer ${
                                        mobilePhoneTab === 'PASS' ? 'text-[#164A2C] font-bold' : 'text-slate-400'
                                      }`}
                                    >
                                      <QrCode className="h-3 w-3" />
                                      <span>Pass</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setMobilePhoneTab('MENU')}
                                      className={`flex flex-col items-center gap-0.5 cursor-pointer ${
                                        mobilePhoneTab === 'MENU' ? 'text-[#164A2C] font-bold' : 'text-slate-400'
                                      }`}
                                    >
                                      <Utensils className="h-3 w-3" />
                                      <span>Menu</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setMobilePhoneTab('PAY')}
                                      className={`flex flex-col items-center gap-0.5 cursor-pointer ${
                                        mobilePhoneTab === 'PAY' ? 'text-[#164A2C] font-bold' : 'text-slate-400'
                                      }`}
                                    >
                                      <Wallet className="h-3 w-3" />
                                      <span>Pay</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => navigatePage('download')}
                                      className="flex flex-col items-center gap-0.5 text-slate-400 hover:text-[#164A2C] cursor-pointer"
                                    >
                                      <User className="h-3 w-3" />
                                      <span>App</span>
                                    </button>
                                  </div>
                                  <div className="shrink-0 bg-white pb-1.5 flex justify-center">
                                    <span className="h-1 w-12 rounded-full bg-slate-900/20" aria-hidden="true" />
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Clean Fold Scroll Cue (visible on desktop so additional sections appear on scroll) */}
              <div className="hidden lg:flex shrink-0 items-center justify-center pb-4 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('core-capabilities')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#1B5E3A] transition-colors cursor-pointer py-1 px-3"
                >
                  <span>Scroll to explore platform features</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </section>

            {/* Key Features Section — Boxy Architectural Grid */}
            <section id="core-capabilities" className="bg-box-grid border-b border-slate-200/80">
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
                <div className="lg:col-span-4 space-y-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#1B5E3A]">Core Capabilities</p>
                  <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-950 leading-tight [text-wrap:balance]">
                    Everything Your Mess Needs in One System
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    From two-time QR entry/exit logs and tiffin parcels to daily food ratings, absence rebates, and GST invoices — built for fast daily service.
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigatePage('platform')}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:border-[#1B5E3A] hover:text-[#1B5E3A] transition-colors cursor-pointer"
                    >
                      <span>Explore All Features</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigatePage('faq')}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      <span>Read Policy FAQ</span>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    {
                      num: '01',
                      icon: QrCode,
                      iconWrap: 'bg-emerald-50 text-[#1B5E3A] border-emerald-200/70',
                      title: 'Dining & QR Attendance',
                      desc: 'Separate Lunch & Dinner QR check-in/check-out plus Member Pass barcode scans.',
                      target: 'platform' as LandingPageId,
                    },
                    {
                      num: '02',
                      icon: Package,
                      iconWrap: 'bg-orange-50 text-[#F96E2A] border-orange-200/70',
                      title: 'Tiffin & Parcel Dispatch',
                      desc: 'Members pick Dine-In or Tiffin Parcel before cutoff; staff track Packed & Picked Up.',
                      target: 'platform' as LandingPageId,
                    },
                    {
                      num: '03',
                      icon: CreditCard,
                      iconWrap: 'bg-sky-50 text-sky-700 border-sky-200/70',
                      title: 'Smart Billing & UPI QR',
                      desc: 'Automate monthly bills, collect via Razorpay or UPI QR with UTR proof verification.',
                      target: 'pricing' as LandingPageId,
                    },
                    {
                      num: '04',
                      icon: Calculator,
                      iconWrap: 'bg-amber-50 text-amber-700 border-amber-200/70',
                      title: 'Rebate Streak Engine',
                      desc: 'Cross-month continuous absence tracking credits fair daily rebates into open invoices.',
                      target: 'rebates' as LandingPageId,
                    },
                    {
                      num: '05',
                      icon: Star,
                      iconWrap: 'bg-emerald-50 text-[#1B5E3A] border-emerald-200/70',
                      title: 'Menu Polls & Food Ratings',
                      desc: 'Run live special-menu voting polls and capture daily 1–5 star Lunch & Dinner ratings.',
                      target: 'platform' as LandingPageId,
                    },
                    {
                      num: '06',
                      icon: BarChart3,
                      iconWrap: 'bg-slate-100 text-slate-800 border-slate-200',
                      title: 'Multi-Mess & Excel Exports',
                      desc: 'Website Owner controls every mess workspace and downloads multi-sheet .xlsx audit reports.',
                      target: 'solutions' as LandingPageId,
                    },
                  ].map((feat) => {
                    const Icon = feat.icon;
                    return (
                      <div
                        key={feat.title}
                        className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-4 shadow-2xs hover:border-[#1B5E3A]/45 hover:shadow-md transition-all duration-200"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <div className={`h-9 w-9 rounded-lg border flex items-center justify-center ${feat.iconWrap}`}>
                              <Icon className="h-4.5 w-4.5" />
                            </div>
                            <span className="font-mono text-[11px] font-bold text-slate-400 tabular-nums">
                              {feat.num}
                            </span>
                          </div>
                          <h3 className="font-display text-sm font-extrabold text-slate-900">{feat.title}</h3>
                          <p className="text-xs text-slate-600 leading-relaxed">{feat.desc}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigatePage(feat.target)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#1B5E3A] hover:underline self-start cursor-pointer"
                        >
                          <span>Inspect workflow</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Purpose-Built Mess & Dining Infrastructure Dark Forest Section */}
            <section
              id="mess-types"
              className="relative overflow-hidden bg-[#0E3F24] bg-[radial-gradient(ellipse_at_top_right,rgba(77,158,91,0.18),transparent_55%),linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:100%_100%,44px_44px,44px_44px] text-white border-b border-emerald-950/30"
            >
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-18 space-y-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                  <div className="lg:col-span-4 space-y-4">
                    <p className="text-xs font-semibold text-emerald-200/90">
                      Built for Hostels · PGs · Campuses · Commercial Messes
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-extrabold leading-[1.12] [text-wrap:balance]">
                      Purpose-Built Mess &amp; Dining Infrastructure
                    </h2>
                    <p className="text-xs sm:text-sm text-emerald-100/80 leading-relaxed max-w-md">
                      End-to-end automation for communal dining halls, two-time QR attendance, streak rebate math, AI demand planning, and isolated PostgreSQL workspaces.
                    </p>
                  </div>

                  <div className="lg:col-span-8 grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                    {[
                      {
                        icon: Users,
                        metric: `Up to ${seatLimit} Free`,
                        line1: 'Active members free forever',
                        line2: 'Scalable to 1,000+ seats',
                        badgeIcon: CheckCircle2,
                        badgeText: 'Zero Setup Fee',
                      },
                      {
                        icon: QrCode,
                        metric: '2× Daily QR',
                        line1: 'Lunch & Dinner Check-In / Out',
                        line2: 'HMAC-verified digital passes',
                        badgeIcon: Clock,
                        badgeText: '<0.8s scan response',
                      },
                      {
                        icon: Network,
                        metric: 'Multi-Mess',
                        line1: 'Centralized Super Admin Console',
                        line2: 'Strict per-mess data isolation',
                        badgeIcon: Globe,
                        badgeText: 'Isolated Workspaces',
                      },
                      {
                        icon: Languages,
                        metric: '3 Languages',
                        line1: 'English, Hindi & Marathi UI',
                        line2: 'Instant locale switcher',
                        badgeIcon: MessageSquare,
                        badgeText: 'Email & WhatsApp Ready',
                      },
                    ].map((item) => {
                      const TopIcon = item.icon;
                      const BadgeIcon = item.badgeIcon;
                      return (
                        <div
                          key={item.metric}
                          className="rounded-2xl border border-white/12 bg-white/[0.05] backdrop-blur-xs p-3.5 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 hover:bg-white/[0.08] transition-colors"
                        >
                          <div className="space-y-2.5 sm:space-y-3">
                            <span className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg border border-white/15 bg-white/[0.06] flex items-center justify-center text-emerald-200">
                              <TopIcon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                            </span>
                            <div>
                              <p className="font-display text-base sm:text-2xl font-extrabold text-white tracking-tight tabular-nums">
                                {item.metric}
                              </p>
                              <p className="text-[11px] sm:text-xs font-medium text-emerald-100/90 mt-1 leading-snug">
                                {item.line1}
                              </p>
                              <p className="text-[10px] sm:text-[11px] text-emerald-200/65 mt-0.5">{item.line2}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold text-emerald-100/90 pt-1.5 border-t border-white/10">
                            <BadgeIcon className="h-3.5 w-3.5 text-[#D7E87A] shrink-0" />
                            <span className="truncate">{item.badgeText}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Mess Types & Advanced Workflows + Walkthrough Video Showcase */}
                <div className="pt-8 border-t border-white/12 space-y-6">
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-[#D7E87A]">
                        Mess Types &amp; Advanced Automation Profiles
                      </p>
                      <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white [text-wrap:balance]">
                        Tailored Rules for Every Dining Model — Watch Annix in Action
                      </h3>
                    </div>

                    {/* Interactive Segmented Filter Controls */}
                    <div
                      role="tablist"
                      aria-label="Mess Operation Types"
                      className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-black/25 border border-white/12"
                    >
                      {(
                        [
                          { id: 'HOSTEL_PG', label: 'Hostels & PGs' },
                          { id: 'CAMPUS', label: 'University Campuses' },
                          { id: 'TIFFIN_CLOUD', label: 'Tiffin & Commercial' },
                          { id: 'CORPORATE', label: 'Corporate Canteens' },
                        ] as const
                      ).map((tab) => {
                        const active = activeMessType === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setActiveMessType(tab.id)}
                            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-white text-[#0E3F24] shadow-sm'
                                : 'text-emerald-100/85 hover:text-white hover:bg-white/10'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(() => {
                    const typeProfiles = {
                      HOSTEL_PG: {
                        eyebrow: '40–350 Beds · Room-Linked Ledgers & Rebate Streaks',
                        headline: 'Hostel & PG Dining Operations',
                        summary:
                          'Automate monthly hostel billing with Full-Time, Lunch-Only, and Dinner-Only plans. Students scan counter QR codes twice daily, submit home-visit leaves before cutoff, and receive automatic cross-month streak rebates.',
                        specs: [
                          { label: 'Plan Split', value: 'Full · Lunch · Dinner' },
                          { label: 'Rebate Engine', value: '3d+ Streak Auto-Credit' },
                          { label: 'Billing Cycle', value: 'Postpaid + Carry Forward' },
                          { label: 'Departure Archive', value: 'Removed Members Ledger' },
                        ],
                        advanced: [
                          {
                            title: 'Cross-Month Rebate Continuity',
                            detail: 'Absence streaks spanning month boundaries (e.g. 29 Nov–02 Dec) allocate deductions cleanly to each invoice.',
                          },
                          {
                            title: 'Removed Members Snapshot History',
                            detail: 'When a resident vacates, DB seats & credentials wipe cleanly while settled dues & attendance remain auditable.',
                          },
                          {
                            title: 'Automated WhatsApp & Email Reminders',
                            detail: 'Dispatch pending fee links, welcome codes, and payment receipts via Resend/SMTP and WhatsApp Cloud API.',
                          },
                        ],
                      },
                      CAMPUS: {
                        eyebrow: '350–4,000+ Diners · Multi-Hall Governance & Role Scopes',
                        headline: 'University & Multi-Wing Campus Messes',
                        summary:
                          'Run Girls Hostel, Boys Wing, and International Dining under one Super Admin Owner console. Enforce strict tenant database isolation, GST subscription invoicing, and bulk Excel (.xlsx) audit exports.',
                        specs: [
                          { label: 'Tenancy', value: 'PostgreSQL Row Isolation' },
                          { label: 'Languages', value: 'EN / हिंदी / मराठी' },
                          { label: 'Peak Throughput', value: '120+ QR Scans / Min' },
                          { label: 'Audit Exports', value: 'Multi-Sheet .xlsx Reports' },
                        ],
                        advanced: [
                          {
                            title: 'Website Owner Multi-Mess Control',
                            detail: 'Inspect per-mess attendance, expenses, active/removed counts, or cascade-delete obsolete wings safely.',
                          },
                          {
                            title: 'Live Crowd Occupancy Telemetry',
                            detail: 'Diners see real-time hall load (Quiet / Moderate / Peak) on their mobile home screen before walking in.',
                          },
                          {
                            title: 'Gemini AI Menu & Plate Forecaster',
                            detail: 'Predict tomorrow’s plate count from 7-day turnout, approved leaves, RSVPs, and holiday trends.',
                          },
                        ],
                      },
                      TIFFIN_CLOUD: {
                        eyebrow: '100–1,200 Daily Boxes · Cutoff-Locked Parcel Dispatch',
                        headline: 'Commercial Mess & Tiffin Parcel Kitchens',
                        summary:
                          'Eliminate leftover waste with IST cutoff-locked meal toggles. Subscribers switch between Dine-In Hall and Tiffin Parcel before 11:30 AM / 7:00 PM while kitchen staff manage Requested → Packed → Picked Up tickets.',
                        specs: [
                          { label: 'Cutoff Lock', value: 'Strict IST Auto-Freeze' },
                          { label: 'Parcel Codes', value: 'Tokenized Queue IDs' },
                          { label: 'Guest Plates', value: 'Instant Extra Billing' },
                          { label: 'Pantry Guard', value: 'Low-Stock Alerts' },
                        ],
                        advanced: [
                          {
                            title: 'Real-Time Parcel State Machine',
                            detail: 'Staff tap Requested → Packed → Picked Up on counter tablets with unique ANX-P parcel codes.',
                          },
                          {
                            title: 'EOD Auto-Absent & Auto-Checkout',
                            detail: 'Nightly scheduler closes open check-ins and finalizes unmarked seats with zero manual register reconciliation.',
                          },
                          {
                            title: 'Diet & Allergy Segregation',
                            detail: 'Automatic Veg, Non-Veg, and Jain prep headcounts visible before stove lighting begins.',
                          },
                        ],
                      },
                      CORPORATE: {
                        eyebrow: '150–1,500 Staff · Razorpay GST Receipts & Vendor Spend',
                        headline: 'Corporate & Institutional Cafeterias',
                        summary:
                          'Track employee dining entitlements, contractor payouts, and itemized market expenses alongside HMAC-tamper-proof official receipts and scheduled Google/Firebase SSO onboarding.',
                        specs: [
                          { label: 'Payments', value: 'Razorpay + Dynamic UPI' },
                          { label: 'Tax Docs', value: '18% GST Invoice PDFs' },
                          { label: 'Auth Mode', value: 'Google SSO + Passwords' },
                          { label: 'QR Security', value: 'HMAC-SHA256 Signatures' },
                        ],
                        advanced: [
                          {
                            title: 'Tamper-Evident Receipt QR Seals',
                            detail: 'Every Razorpay or verified UPI receipt embeds a cryptographically signed QR verifiable at any counter.',
                          },
                          {
                            title: 'Kitchen Expense & Profit Ledger',
                            detail: 'Compare monthly fee collections against Groceries, Dairy, LPG, and Chef payroll in real time.',
                          },
                          {
                            title: 'Daily Dish Satisfaction Analytics',
                            detail: 'Track 1–5 star ratings split across Taste, Hygiene, and Portion size per meal shift.',
                          },
                        ],
                      },
                    }[activeMessType];

                    const videoChapters = [
                      { id: 0, label: '01 · Problem & Annix Reveal', time: 0, clock: '0:00' },
                      { id: 1, label: '02 · Rotating QR Counter', time: 9.9, clock: '0:10' },
                      { id: 2, label: '03 · Cutoffs & Tiffin Queue', time: 15.5, clock: '0:16' },
                      { id: 3, label: '04 · Auto Rebates & Kitchen P&L', time: 20.0, clock: '0:20' },
                      { id: 4, label: '05 · Zero Clutter & Multi-Mess Isolation', time: 30.5, clock: '0:31' },
                    ];

                    const handleSeekChapter = (idx: number, timeSec: number) => {
                      setActiveVideoChapter(idx);
                      const vid = walkthroughVideoRef.current;
                      if (vid) {
                        vid.muted = false;
                        vid.currentTime = timeSec;
                        void vid.play().catch(() => {});
                      }
                    };

                    return (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                        {/* Left 6 Cols: Selected Mess Type Deep-Dive & Advanced Automations */}
                        <div className="lg:col-span-6 rounded-2xl border border-white/14 bg-white/[0.06] p-6 sm:p-7 flex flex-col justify-between gap-6">
                          <div className="space-y-4">
                            <p className="text-[11px] font-semibold text-emerald-200/85">
                              {typeProfiles.eyebrow}
                            </p>
                            <h4 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                              {typeProfiles.headline}
                            </h4>
                            <p className="text-xs sm:text-sm text-emerald-100/85 leading-relaxed">
                              {typeProfiles.summary}
                            </p>

                            {/* 4 Structured Operational Specs */}
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              {typeProfiles.specs.map((sp) => (
                                <div
                                  key={sp.label}
                                  className="rounded-xl border border-white/12 bg-black/20 px-3.5 py-2.5"
                                >
                                  <p className="text-[10px] font-medium text-emerald-200/70">{sp.label}</p>
                                  <p className="text-xs font-bold text-white mt-0.5 tabular-nums">{sp.value}</p>
                                </div>
                              ))}
                            </div>

                            {/* 3 Advanced Capability Highlights */}
                            <div className="space-y-3 pt-2 border-t border-white/10">
                              <p className="text-[11px] font-bold text-[#D7E87A] flex items-center gap-1.5">
                                <Cpu className="h-3.5 w-3.5" />
                                <span>Advanced Automation Capabilities</span>
                              </p>
                              <div className="space-y-2.5">
                                {typeProfiles.advanced.map((adv) => (
                                  <div key={adv.title} className="space-y-0.5">
                                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                                      <span>{adv.title}</span>
                                    </p>
                                    <p className="text-[11px] text-emerald-100/75 leading-relaxed pl-5">
                                      {adv.detail}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                            <span className="text-[11px] text-emerald-200/75">
                              Pre-configured templates included free on workspace setup
                            </span>
                            <button
                              type="button"
                              onClick={() => openAuthFor(undefined, 'REGISTER_MESS')}
                              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#F96E2A] px-4 py-2 text-xs font-bold text-white hover:bg-[#e55d1b] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <span>Launch This Setup</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Right 6 Cols: Embedded Walkthrough Video Showcase + Path */}
                        <div className="lg:col-span-6 rounded-2xl border border-white/14 bg-white/[0.06] p-5 sm:p-6 flex flex-col justify-between gap-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Video className="h-4 w-4 text-[#D7E87A] shrink-0" />
                              <span className="font-display text-sm sm:text-base font-extrabold text-white">
                                Annix Cinematic Promo (With Voice)
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-emerald-200/80 truncate">
                              Path: public{walkthroughVideoPath.startsWith('/') ? walkthroughVideoPath : `/${walkthroughVideoPath}`}
                            </span>
                          </div>

                          {/* 16:9 Native HTML5 Video Player */}
                          <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-white/15 bg-[#072113]">
                            {!videoLoadFailed ? (
                              <video
                                ref={walkthroughVideoRef}
                                src={walkthroughVideoPath}
                                poster="/videos/annix-poster.png"
                                controls
                                playsInline
                                preload="metadata"
                                onError={() => setVideoLoadFailed(true)}
                                onTimeUpdate={(e) => {
                                  const tNow = e.currentTarget.currentTime;
                                  const matched = [...videoChapters].reverse().find((c) => tNow >= c.time - 0.1);
                                  if (matched && matched.id !== activeVideoChapter) {
                                    setActiveVideoChapter(matched.id);
                                  }
                                }}
                                className="h-full w-full object-contain bg-[#072113]"
                              >
                                <source src={walkthroughVideoPath} type="video/mp4" />
                              </video>
                            ) : (
                              <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center gap-3">
                                <img
                                  src="/videos/annix-poster.png"
                                  alt="Annix Platform Preview"
                                  className="max-h-40 rounded-lg border border-white/15 object-contain"
                                />
                                <p className="text-xs text-emerald-100">
                                  Video path configured: <span className="font-mono">{walkthroughVideoPath}</span>
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Interactive Chapter Seek Strip */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {videoChapters.map((chap) => {
                              const isCurrent = activeVideoChapter === chap.id;
                              return (
                                <button
                                  key={chap.id}
                                  type="button"
                                  onClick={() => handleSeekChapter(chap.id, chap.time)}
                                  className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-left flex items-center justify-between gap-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                                    chap.id === 4 ? 'sm:col-span-2' : ''
                                  } ${
                                    isCurrent
                                      ? 'border-[#D7E87A] bg-white text-[#0E3F24]'
                                      : 'border-white/12 bg-black/20 text-emerald-100 hover:bg-white/10'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <Play className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{chap.label}</span>
                                  </span>
                                  <span className="font-mono text-[10px] opacity-75 shrink-0 tabular-nums">
                                    {chap.clock}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Editable Local Video Path Control */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
                            <label
                              htmlFor="annix-video-path"
                              className="text-[11px] font-semibold text-emerald-200/80 whitespace-nowrap shrink-0"
                            >
                              Video File Path:
                            </label>
                            <input
                              id="annix-video-path"
                              type="text"
                              value={walkthroughVideoPath}
                              onChange={(e) => {
                                setVideoLoadFailed(false);
                                setWalkthroughVideoPath(e.target.value);
                              }}
                              className="flex-1 min-h-[36px] rounded-lg border border-white/15 bg-black/25 px-3 font-mono text-[11px] text-white focus:border-[#D7E87A] focus:outline-none"
                              placeholder="/videos/annix-walkthrough.mp4"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setVideoLoadFailed(false);
                                setWalkthroughVideoPath('/videos/annix-walkthrough.mp4');
                                handleSeekChapter(0, 0);
                              }}
                              className="min-h-[36px] rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Reset Default
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </section>

            {/* Role Architecture & Governance — Dedicated Portals for Every Role */}
            <section className="bg-box-grid border-b border-slate-200/80">
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-4 space-y-5">
                  <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#1B5E3A]">
                    Role Architecture &amp; Governance
                  </span>
                  <h2 className="font-display text-3xl sm:text-[38px] font-extrabold text-slate-950 leading-[1.1] [text-wrap:balance]">
                    Dedicated Portals for Every Role
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    From the Platform Owner overseeing multiple campus mess branches down to counter operators, kitchen staff, and members. Every user receives secure, strictly scoped workspace controls and real-time tracking.
                  </p>

                  <ul className="space-y-2.5 text-xs font-semibold text-slate-800 pt-1">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] shrink-0" />
                      <span>Role-Based Access Control (RBAC)</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] shrink-0" />
                      <span>Real-Time Sync &amp; Tiffin Tracking</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] shrink-0" />
                      <span>Audit Trails &amp; Tax-Ready Exports</span>
                    </li>
                  </ul>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => navigatePage('solutions')}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#14472B] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Explore Role Solutions</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigatePage('support')}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:border-[#1B5E3A]/40 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Schedule Live Demo</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Isolated multi-mess Cloud SQL PostgreSQL architecture.
                  </p>
                </div>

                <div className="lg:col-span-8 grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4 items-stretch">
                  {/* Card 1: Website Owner */}
                  <div
                    onClick={() => {
                      setActiveSolutionRole('SUPER_ADMIN');
                      navigatePage('solutions');
                    }}
                    className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col justify-between shadow-xs hover:border-[#1B5E3A]/45 hover:shadow-md transition-all duration-200 cursor-pointer group"
                  >
                    <div className="h-32 sm:h-44 bg-gradient-to-br from-[#0B351E] via-[#134B2B] to-[#1A633A] p-2.5 sm:p-3.5 flex flex-col justify-between overflow-hidden">
                      <div className="flex items-center justify-center text-emerald-300/60 pt-0.5">
                        <Network className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </div>
                      <div className="rounded-xl bg-white p-2 sm:p-2.5 shadow-sm border border-emerald-950/10 space-y-1 sm:space-y-1.5 text-[9px] sm:text-[10px]">
                        <div className="flex items-center justify-between font-bold text-slate-900 border-b border-slate-100 pb-1">
                          <span className="truncate">All Portals ({showcase?.totalMesses ?? status?.totalMesses ?? 1})</span>
                          <Building2 className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                        </div>
                        <div className="flex items-center justify-between text-slate-600 tabular-nums">
                          <span>Seat Cap:</span>
                          <span className="font-mono font-bold text-slate-900">{seatLimit}/mess</span>
                        </div>
                        <div className="hidden sm:flex items-center justify-between text-slate-600">
                          <span>GST / Invoicing:</span>
                          <span className="font-semibold text-[#1B5E3A]">Enabled</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3">
                      <div className="space-y-1.5 sm:space-y-2">
                        <span className="inline-block rounded bg-emerald-50 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[#1B5E3A] truncate max-w-full">
                          System Owner
                        </span>
                        <h3 className="font-display text-xs sm:text-sm font-extrabold text-slate-950">Website Owner</h3>
                        <p className="text-[11px] sm:text-[11.5px] text-slate-600 leading-relaxed line-clamp-3 sm:line-clamp-none">
                          Super Admin manages mess workspaces, ₹99/₹299 plans, global billing, GST invoices, and strict isolation with zero member data leakage.
                        </p>
                        <ul className="hidden sm:block space-y-1.5 pt-2 border-t border-slate-100 text-[10.5px] text-slate-600">
                          <li className="flex items-center gap-1.5">
                            <Globe className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Global Multi-Tenant Console</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <CreditCard className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Plan &amp; Subscription Billing</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <Receipt className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">System Audit Logs &amp; GST</span>
                          </li>
                        </ul>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-900 group-hover:text-[#1B5E3A] pt-1">
                        <span>View Portal</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>

                  {/* Card 2: Mess Admin */}
                  <div
                    onClick={() => {
                      setActiveSolutionRole('ADMIN');
                      navigatePage('solutions');
                    }}
                    className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col justify-between shadow-xs hover:border-[#1B5E3A]/45 hover:shadow-md transition-all duration-200 cursor-pointer group"
                  >
                    <div className="h-32 sm:h-44 bg-gradient-to-br from-[#0B351E] via-[#134B2B] to-[#1A633A] p-2.5 sm:p-3.5 flex items-center justify-center overflow-hidden">
                      <div className="w-full rounded-xl bg-white p-2 sm:p-2.5 shadow-sm border border-emerald-950/10 space-y-1 sm:space-y-1.5 text-[9px] sm:text-[10px]">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">Shift</span>
                          <span className="font-mono text-[9px] text-[#1B5E3A] font-semibold">Live</span>
                        </div>
                        <svg viewBox="0 0 120 26" className="w-full h-5 sm:h-6 overflow-visible" aria-hidden="true">
                          <path
                            d="M 2 22 C 25 20, 42 12, 62 14 C 82 16, 98 6, 118 4"
                            fill="none"
                            stroke="#1B5E3A"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        </svg>
                        <div className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-1 tabular-nums">
                          <span>Active Plan:</span>
                          <span className="font-mono font-bold text-slate-900">{seatLimit} seats</span>
                        </div>
                        <div className="hidden sm:flex items-center justify-between text-slate-600 tabular-nums">
                          <span>Rebate Rule:</span>
                          <span className="font-mono font-bold text-[#F96E2A]">
                            {showcase?.rebateRules?.minContinuousAbsentDays ?? 3}d+ streak
                          </span>
                        </div>
                        <div className="hidden sm:flex items-center justify-between text-slate-600">
                          <span>Razorpay / UPI:</span>
                          <span className="font-semibold text-[#1B5E3A]">Active</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3">
                      <div className="space-y-1.5 sm:space-y-2">
                        <span className="inline-block rounded bg-emerald-50 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[#1B5E3A] truncate max-w-full">
                          Manager Portal
                        </span>
                        <h3 className="font-display text-xs sm:text-sm font-extrabold text-slate-950">Mess Admin</h3>
                        <p className="text-[11px] sm:text-[11.5px] text-slate-600 leading-relaxed line-clamp-3 sm:line-clamp-none">
                          Complete dining hall control with live shift headcounts, rebate thresholds, vendor bills, UPI/Razorpay, and monthly student ledgers.
                        </p>
                        <ul className="hidden sm:block space-y-1.5 pt-2 border-t border-slate-100 text-[10.5px] text-slate-600">
                          <li className="flex items-center gap-1.5">
                            <Clock className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Live Attendance &amp; Rebates</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <Wallet className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">UPI / Razorpay Gateway</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <FileSpreadsheet className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Automated Monthly Billing</span>
                          </li>
                        </ul>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-900 group-hover:text-[#1B5E3A] pt-1">
                        <span>View Portal</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>

                  {/* Card 3: Mess Staff */}
                  <div
                    onClick={() => {
                      setActiveSolutionRole('STAFF');
                      navigatePage('solutions');
                    }}
                    className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col justify-between shadow-xs hover:border-[#1B5E3A]/45 hover:shadow-md transition-all duration-200 cursor-pointer group"
                  >
                    <div className="h-32 sm:h-44 bg-gradient-to-br from-[#0B351E] via-[#134B2B] to-[#1A633A] p-2.5 sm:p-3.5 flex items-center justify-center overflow-hidden">
                      <div className="w-full rounded-xl bg-white p-2 sm:p-2.5 shadow-sm border border-emerald-950/10 space-y-1.5 sm:space-y-2 text-[9px] sm:text-[10px]">
                        <div className="flex items-center gap-2">
                          <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg border-2 border-[#1B5E3A] bg-emerald-50 flex items-center justify-center shrink-0">
                            <QrCode className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#1B5E3A]" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono text-[8.5px] sm:text-[9px] font-extrabold text-[#1B5E3A] uppercase">
                              Scanning...
                            </p>
                            <p className="text-[9px] sm:text-[9.5px] font-semibold text-slate-700 truncate">
                              Verified Pass QR
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-1 sm:pt-1.5 tabular-nums">
                          <span>Tiffin:</span>
                          <span className="font-mono font-bold text-slate-900">Packed</span>
                        </div>
                        <div className="hidden sm:flex items-center justify-between text-slate-600">
                          <span>Pantry Stock:</span>
                          <span className="font-semibold text-[#F96E2A]">Low-Stock Alert</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3">
                      <div className="space-y-1.5 sm:space-y-2">
                        <span className="inline-block rounded bg-emerald-50 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[#1B5E3A] truncate max-w-full">
                          Counter App
                        </span>
                        <h3 className="font-display text-xs sm:text-sm font-extrabold text-slate-950">Mess Staff</h3>
                        <p className="text-[11px] sm:text-[11.5px] text-slate-600 leading-relaxed line-clamp-3 sm:line-clamp-none">
                          High-speed counter QR pass scanning, token validation, tiffin parcel dispatch tracking, and low-stock pantry alerts via mobile/tablet.
                        </p>
                        <ul className="hidden sm:block space-y-1.5 pt-2 border-t border-slate-100 text-[10.5px] text-slate-600">
                          <li className="flex items-center gap-1.5">
                            <QrCode className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">1-Click QR Scan Check-In</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <Package className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Tiffin &amp; Parcel Dispatch</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <Activity className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Low-Stock Kitchen Alerts</span>
                          </li>
                        </ul>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-900 group-hover:text-[#1B5E3A] pt-1">
                        <span>View Portal</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>

                  {/* Card 4: Students / Members */}
                  <div
                    onClick={() => {
                      setActiveSolutionRole('MEMBER');
                      navigatePage('solutions');
                    }}
                    className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col justify-between shadow-xs hover:border-[#1B5E3A]/45 hover:shadow-md transition-all duration-200 cursor-pointer group"
                  >
                    <div className="h-32 sm:h-44 bg-gradient-to-br from-[#0B351E] via-[#134B2B] to-[#1A633A] px-2.5 sm:px-4 pt-2.5 sm:pt-3.5 pb-0 flex items-end justify-center overflow-hidden">
                      <div className="w-full rounded-t-2xl border-[3px] sm:border-4 border-b-0 border-slate-950 bg-white p-2 sm:p-2.5 shadow-md space-y-1.5 sm:space-y-2 text-[9px] sm:text-[9.5px]">
                        <div className="h-1 w-7 sm:w-8 rounded-full bg-slate-800 mx-auto" aria-hidden="true" />
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 pt-0.5">
                          <QrCode className="h-3.5 w-3.5 text-[#1B5E3A] shrink-0" />
                          <span className="truncate">QR Pass</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600 tabular-nums">
                          <span>Monthly:</span>
                          <span className="font-mono font-bold text-slate-900">
                            {formatINR(showcase?.rebateRules?.defaultMonthlyBaseFee ?? 3200)}
                          </span>
                        </div>
                        <div className="hidden sm:flex items-center justify-between text-slate-600">
                          <span>Rate Lunch:</span>
                          <span className="text-amber-500 font-bold tracking-tight">★★★★★</span>
                        </div>
                        <div className="hidden sm:flex items-center justify-between text-slate-600 pt-0.5 border-t border-slate-100">
                          <span>Dine-In / Tiffin</span>
                          <span className="inline-flex h-3.5 w-6 rounded-full bg-[#1B5E3A] p-0.5 justify-end">
                            <span className="h-2.5 w-2.5 rounded-full bg-white" />
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3">
                      <div className="space-y-1.5 sm:space-y-2">
                        <span className="inline-block rounded bg-emerald-50 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[#1B5E3A] truncate max-w-full">
                          Member App
                        </span>
                        <h3 className="font-display text-xs sm:text-sm font-extrabold text-slate-950">Students / Members</h3>
                        <p className="text-[11px] sm:text-[11.5px] text-slate-600 leading-relaxed line-clamp-3 sm:line-clamp-none">
                          Personal mobile QR pass, daily meal opt-out, dine-in vs. tiffin choices, menu voting, ratings, and instant UPI payment receipts.
                        </p>
                        <ul className="hidden sm:block space-y-1.5 pt-2 border-t border-slate-100 text-[10.5px] text-slate-600">
                          <li className="flex items-center gap-1.5">
                            <Smartphone className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Digital 2× Daily QR Pass</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <Utensils className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Meal Skip &amp; Rebate Claims</span>
                          </li>
                          <li className="flex items-center gap-1.5">
                            <Star className="h-3 w-3 text-[#1B5E3A] shrink-0" />
                            <span className="truncate">Menu Voting &amp; UPI Receipts</span>
                          </li>
                        </ul>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-slate-900 group-hover:text-[#1B5E3A] pt-1">
                        <span>View Member App</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* How It Works — Go Live in 3 Clear Steps (Boxy Grid) */}
            <section className="bg-box-grid border-b border-slate-200/80">
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-4 space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#1B5E3A]">
                    <Zap className="h-3 w-3 text-[#1B5E3A]" />
                    <span>Onboarding Flow · Fast Deployment</span>
                  </span>
                  <h2 className="font-display text-3xl sm:text-[38px] font-extrabold text-slate-950 leading-[1.1] [text-wrap:balance]">
                    Go Live in 3 Clear Steps
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Launch your dedicated mess workspace instantly. Configure Lunch/Dinner cutoffs, set rebate rules, and start scanning member QR passes the very same day.
                  </p>
                  <div className="pt-1 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => openAuthFor()}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#14472B] shadow-xs transition-colors cursor-pointer"
                    >
                      <span>Start Workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#1B5E3A] shrink-0" />
                      <span>Free up to {seatLimit} active members · No credit card required</span>
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
                  {/* Step 01 Card */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-4 shadow-xs">
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 space-y-2">
                        <p className="text-[10.5px] font-bold text-center text-slate-800">
                          Create Annix Account
                        </p>
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 flex items-center gap-2">
                          <span className="h-3.5 w-3.5 rounded-full bg-slate-100 text-[9px] font-extrabold text-[#4285F4] flex items-center justify-center shrink-0">
                            G
                          </span>
                          <span className="truncate">Sign in with Google</span>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-600 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>Email workspace</span>
                          </span>
                          <span className="font-mono text-[9px] font-bold text-[#1B5E3A] shrink-0">MM-ADM</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-mono text-[11px] font-bold text-[#1B5E3A]">
                          Step 01 · Registration
                        </p>
                        <h3 className="font-display text-base font-extrabold text-slate-950">
                          Register Your Mess
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Create your Mess Admin workspace and onboard up to {seatLimit} active members free. Quick authentication via Google OAuth or Email Sign-In.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 pt-1">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1 text-[10.5px] font-semibold text-[#1B5E3A]">
                        <Clock className="h-3 w-3" />
                        <span>Under 60 seconds</span>
                      </span>
                      <div>
                        <button
                          type="button"
                          onClick={() => openAuthFor(undefined, 'REGISTER_MESS')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#1B5E3A] hover:underline cursor-pointer"
                        >
                          <span>Register Mess</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Step 02 Card (Highlighted Core Setup) */}
                  <div className="rounded-2xl border-2 border-[#1B5E3A] bg-white p-5 flex flex-col justify-between gap-4 shadow-md">
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 space-y-1.5 text-[10px]">
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" />
                            <span>Lunch Cutoff:</span>
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {showcase?.mealCutoff?.lunchCutoffTime || '11:30'} IST
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <QrCode className="h-3 w-3 text-slate-400" />
                            <span>UPI Payment QR:</span>
                          </span>
                          <span className="font-semibold text-[#1B5E3A]">Connected</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Calculator className="h-3 w-3 text-slate-400" />
                            <span>Rebate Streak:</span>
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {showcase?.rebateRules?.minContinuousAbsentDays ?? 3}d+ (₹{showcase?.rebateRules?.rebatePerDay ?? 80}/day)
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600 pt-0.5 border-t border-slate-200/70">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3 text-slate-400" />
                            <span>Counter Logins:</span>
                          </span>
                          <ChevronRight className="h-3 w-3 text-slate-400" />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-mono text-[11px] font-bold text-[#1B5E3A]">
                          Step 02 · Core Setup
                        </p>
                        <h3 className="font-display text-base font-extrabold text-slate-950">
                          Configure Rules &amp; QR
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Set Lunch &amp; Dinner cutoffs, configure UPI Payment QR, set rebate thresholds, add daily menu dishes, and issue counter staff login passes.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 pt-1">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1 text-[10.5px] font-semibold text-[#1B5E3A]">
                        <Settings className="h-3 w-3" />
                        <span>Automated Rules</span>
                      </span>
                      <div>
                        <button
                          type="button"
                          onClick={() => navigatePage('rebates')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#1B5E3A] hover:underline cursor-pointer"
                        >
                          <span>Test Rebate Simulator</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Step 03 Card */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-4 shadow-xs">
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 space-y-1.5 text-[10px]">
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 flex items-center justify-between text-slate-700">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <QrCode className="h-3 w-3 text-[#1B5E3A]" />
                            <span className="tabular-nums">
                              QR Checked:{' '}
                              {(showcase?.todayStats?.lunchCheckedIn ?? 0) +
                                (showcase?.todayStats?.dinnerCheckedIn ?? 0) >
                              0
                                ? `${(showcase?.todayStats?.lunchCheckedIn ?? 0) + (showcase?.todayStats?.dinnerCheckedIn ?? 0)} today`
                                : 'Live Ready'}
                            </span>
                          </span>
                          <ChevronRight className="h-3 w-3 text-slate-400" />
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 flex items-center justify-between text-slate-700">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <Package className="h-3 w-3 text-[#1B5E3A]" />
                            <span>Tiffin Parcel Dispatch</span>
                          </span>
                          <ChevronRight className="h-3 w-3 text-slate-400" />
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 flex items-center justify-between text-slate-700">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                            <span>
                              Lunch:{' '}
                              {showcase?.dailyFoodRating?.lunch?.avgRating
                                ? showcase.dailyFoodRating.lunch.avgRating.toFixed(1)
                                : '4.8'}
                            </span>
                          </span>
                          <span className="text-amber-500 text-[10px] tracking-tight">★★★★★</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-mono text-[11px] font-bold text-[#F96E2A]">
                          Step 03 · Operations
                        </p>
                        <h3 className="font-display text-base font-extrabold text-slate-950">
                          Run Daily Operations
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Track Lunch &amp; Dinner check-ins via QR, dispatch tiffin parcels, collect member ratings, settle bills, and view real-time multi-mess insights.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 pt-1">
                      <span className="inline-flex items-center gap-1 rounded-md border border-orange-200/80 bg-orange-50/70 px-2.5 py-1 text-[10.5px] font-semibold text-[#F96E2A]">
                        <Zap className="h-3 w-3" />
                        <span>Live Scanning</span>
                      </span>
                      <div>
                        <button
                          type="button"
                          onClick={() => navigatePage('pricing')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#F96E2A] hover:underline cursor-pointer"
                        >
                          <span>Compare Plans</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Live Workspace Snapshot & Verified Audit Metrics */}
            <section className="bg-[#F6F8F7] border-b border-slate-200/80">
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-18 space-y-8">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#1B5E3A]">
                      <Activity className="h-3 w-3 text-[#1B5E3A]" />
                      <span>Live Workspace Snapshot · Real-Time Audit</span>
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950">
                      Transparent Multi-Mess Operations
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
                      Enterprise-grade isolation across multiple mess halls with centralized audit trails, automated ledgers, and transparent member rebates.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAuthFor(undefined, 'REGISTER_MESS')}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-900 hover:border-[#1B5E3A] hover:text-[#1B5E3A] shadow-2xs transition-colors cursor-pointer whitespace-nowrap self-start md:self-auto"
                  >
                    <span>Launch Mess Workspace</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {/* Snapshot Card 1: Active Workspaces */}
                  <article className="rounded-2xl border border-slate-200/90 bg-white p-6 flex flex-col justify-between gap-5 shadow-2xs">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">
                          Active Workspaces
                        </p>
                        <Network className="h-4.5 w-4.5 text-[#1B5E3A]" />
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="font-display text-2xl font-extrabold text-slate-950 tabular-nums">
                          {showcase?.activeMesses?.length ?? status?.totalMesses ?? 1} Live Mess Portal
                          {(showcase?.activeMesses?.length ?? status?.totalMesses ?? 1) === 1 ? '' : 's'}
                        </p>
                        <Activity className="h-4 w-4 text-[#1B5E3A] shrink-0" />
                      </div>
                      <div className="space-y-2 pt-1">
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Multi-tenant mess workspaces running isolated Lunch &amp; Dinner attendance, digital passes, rebates, and billing.
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-slate-100">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10.5px] font-medium text-slate-700">
                        <ShieldCheck className="h-3 w-3 text-[#1B5E3A]" />
                        <span>Database: Cloud SQL Isolated Multi-Tenant</span>
                      </span>
                    </div>
                  </article>

                  {/* Snapshot Card 2: Live Rebate Policy */}
                  <article className="rounded-2xl border border-slate-200/90 bg-white p-6 flex flex-col justify-between gap-5 shadow-2xs">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#F96E2A]">
                          Live Rebate Policy
                        </p>
                        <Receipt className="h-4.5 w-4.5 text-[#F96E2A]" />
                      </div>
                      <p className="font-display text-2xl font-extrabold text-slate-950 tabular-nums">
                        {showcase?.rebateRules?.minContinuousAbsentDays ?? 3}d+ Streak
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Automated rebate deductions for consecutive-day meal skips (
                        {formatINR(showcase?.rebateRules?.rebatePerDay ?? 80)}/day on{' '}
                        {formatINR(showcase?.rebateRules?.defaultMonthlyBaseFee ?? 3200)} base plan). HMAC-signed digital fee receipts issued instantly.
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[10.5px] font-semibold text-[#1B5E3A]">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Auto-Calculated on Cutoff</span>
                      </span>
                      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10.5px] font-medium text-slate-700">
                        Cross-Month Streak Sync
                      </span>
                    </div>
                  </article>

                  {/* Snapshot Card 3: Daily Meal Rating & Billing */}
                  <article className="rounded-2xl border border-slate-200/90 bg-white p-6 flex flex-col justify-between gap-5 shadow-2xs">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Daily Meal Rating &amp; Billing
                        </p>
                        <CreditCard className="h-4.5 w-4.5 text-slate-600" />
                      </div>
                      <p className="font-display text-2xl font-extrabold text-slate-950">
                        Live · {showcase?.razorpayConfigured ? 'Razorpay & UPI' : 'UPI QR & Receipts'}
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Every member rates Lunch &amp; Dinner quality daily. Integrated UPI &amp; Razorpay gateway, Cloud SQL PostgreSQL, and Firebase Auth keep every mess ledger isolated and safe.
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[10.5px] font-semibold text-amber-800 tabular-nums">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                        <span>
                          {(() => {
                            const lAvg = showcase?.dailyFoodRating?.lunch?.avgRating ?? 0;
                            const dAvg = showcase?.dailyFoodRating?.dinner?.avgRating ?? 0;
                            const avg = lAvg && dAvg ? (lAvg + dAvg) / 2 : lAvg || dAvg;
                            return avg > 0 ? `${avg.toFixed(1)} Average Rating` : 'Daily Meal Ratings';
                          })()}
                        </span>
                      </span>
                      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10.5px] font-medium text-slate-700">
                        Instant Settlement &amp; Receipts
                      </span>
                    </div>
                  </article>
                </div>
              </div>
            </section>

            {/* Flagship Android, iOS & Counter Tablet Distribution Banner */}
            <section className="bg-box-grid py-14 lg:py-20">
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
                <div className="relative overflow-hidden rounded-3xl border border-emerald-900/50 bg-[#0B2D1B] bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:36px_36px] p-7 sm:p-10 lg:p-12 text-white grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center shadow-xl">
                  <div className="lg:col-span-7 space-y-5">
                    <p className="text-xs font-semibold text-emerald-200/90">
                      Android Chrome PWA · Safari iOS App · Counter Tablet
                    </p>
                    <h2 className="font-display text-2xl sm:text-4xl font-extrabold leading-tight [text-wrap:balance]">
                      Take Annix to Every Student&apos;s Pocket &amp; Dining Counter.
                    </h2>
                    <p className="text-xs sm:text-sm text-emerald-100/85 max-w-2xl leading-relaxed">
                      Diners inspect today&apos;s Lunch &amp; Dinner menu, toggle Dine-In or Tiffin Parcel before class, scan their Digital Pass QR at the counter, submit meal ratings, and pay monthly bills via UPI directly from their home screen.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div className="rounded-xl border border-white/12 bg-white/[0.05] px-3.5 py-2.5">
                        <p className="text-[11px] font-bold text-white">Android Home Screen</p>
                        <p className="text-[10px] font-mono text-emerald-200/80 mt-0.5">
                          Chrome → Install Annix PWA
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/12 bg-white/[0.05] px-3.5 py-2.5">
                        <p className="text-[11px] font-bold text-white">iOS Home Screen</p>
                        <p className="text-[10px] text-emerald-200/80 mt-0.5">
                          Safari Share → Add App
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/12 bg-white/[0.05] px-3.5 py-2.5">
                        <p className="text-[11px] font-bold text-white">Offline Capable</p>
                        <p className="text-[10px] text-emerald-200/80 mt-0.5">
                          Service Worker + Live Sync
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleDirectInstall()}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#F96E2A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#e55d1b] shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Download className="h-4 w-4" />
                        <span>{isInstalled ? 'Annix App Installed' : 'Install Annix App'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openDownloadFor('IOS')}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-50 shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Share className="h-4 w-4 text-[#1B5E3A]" />
                        <span>Install on iPhone / iPad</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openDownloadFor('DESKTOP')}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Smartphone className="h-4 w-4" />
                        <span>Desktop &amp; Setup Guide</span>
                      </button>
                    </div>
                  </div>

                  {/* Executive Mobile Distribution & Live QR Dock */}
                  <div className="lg:col-span-5">
                    <div className="rounded-2xl border border-white/15 bg-white/[0.07] backdrop-blur-md p-5 space-y-4">
                      <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {bannerLogoErr !== 'svg' ? (
                            <img
                              src={bannerLogoErr === 'icon' ? BRAND_ICON_SRC : BRAND_LOGO_FULL}
                              alt="Annix App Icon"
                              onError={() =>
                                setBannerLogoErr((prev) => (prev === 'none' ? 'icon' : 'svg'))
                              }
                              className="h-9 w-auto object-contain shrink-0 drop-shadow-[0_0_2px_rgba(255,255,255,0.75)]"
                            />
                          ) : (
                            <span className="h-10 w-10 rounded-xl bg-[#1B5E3A] text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0">
                              A
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-display text-sm font-extrabold text-white truncate inline-flex items-center gap-1">
                              <AnnixWordmark size="sm" variant="inverted" className="!text-sm" />
                              <span>PWA</span>
                            </p>
                            <p className="font-mono text-[10px] text-emerald-200/80 truncate">
                              Progressive Web App · Cloud Synced
                            </p>
                          </div>
                        </div>
                        <span className="rounded-md bg-emerald-400/15 border border-emerald-400/30 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200 shrink-0">
                          PWA Ready
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-5">
                        <div className="rounded-xl bg-white p-2.5 shadow-lg shrink-0 text-center">
                          {phoneQrUrl ? (
                            <img
                              src={phoneQrUrl}
                              alt="Scan QR with phone to open and install Annix PWA"
                              className="h-32 w-32"
                            />
                          ) : (
                            <div className="h-32 w-32 flex items-center justify-center text-xs text-slate-400">
                              QR Ready
                            </div>
                          )}
                          <p className="text-[10px] font-bold text-slate-800 mt-1">Scan Camera QR</p>
                        </div>

                        <div className="space-y-2.5 text-xs text-emerald-50/90 min-w-0">
                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#D7E87A] shrink-0 mt-0.5" />
                            <span>1-tap Home Screen install on Android, iOS &amp; Desktop</span>
                          </div>
                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#D7E87A] shrink-0 mt-0.5" />
                            <span>Live Lunch/Dinner menu &amp; 1-tap Tiffin Parcel switch</span>
                          </div>
                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#D7E87A] shrink-0 mt-0.5" />
                            <span>Encrypted Digital Member Pass &amp; UPI QR fee receipts</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {activePage === 'platform' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Annix Operations Platform',
              'Unifying daily QR meal attendance, menu polls, food ratings, tiffin parcels, inventory alerts, and verified fee receipts.'
            )}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                {!qrImgErr ? (
                  <img
                    src={QR_COUNTER_IMG}
                    alt="Dining counter QR stand"
                    referrerPolicy="no-referrer"
                    onError={() => setQrImgErr(true)}
                    className="w-full h-72 rounded-3xl object-cover border border-slate-200 shadow-md"
                  />
                ) : (
                  <div className="w-full h-72 rounded-3xl bg-emerald-900 text-white flex items-center justify-center">
                    <QrCode className="h-16 w-16 text-emerald-300" />
                  </div>
                )}
              </div>
              <div className="lg:col-span-6 space-y-4">
                {[
                  {
                    icon: CalendarCheck,
                    title: 'Shift-Locked Attendance & EOD Automation',
                    body: 'Lunch and Dinner shifts record exact IST entry & exit times, automatically marking unmarked active members after hours.',
                  },
                  {
                    icon: Star,
                    title: 'Daily Lunch & Dinner Food Rating System',
                    body: 'Members rate today’s Lunch and Dinner quality (1–5 stars + dish feedback), giving Mess Admins and Super Admins live menu insights.',
                  },
                  {
                    icon: BarChart3,
                    title: 'Inventory, Expenses & AI Operations Briefings',
                    body: 'Track kitchen groceries, dairy, fuel/gas spending alongside demand forecasts and low-stock triggers.',
                  },
                  {
                    icon: CreditCard,
                    title: 'Cloud SQL PostgreSQL & Live Razorpay / UTR Checkout',
                    body: 'Persistent multi-mess PostgreSQL records, Firebase Google Sign-In, and instant fee receipts with HMAC-signed QR verification.',
                  },
                ].map((f) => {
                  const Icon = f.icon;
                  return (
                    <div
                      key={f.title}
                      className="rounded-2xl border border-slate-200/90 bg-white p-4 flex items-start gap-3.5 shadow-2xs"
                    >
                      <div className="h-10 w-10 rounded-xl bg-emerald-50 text-[#1B5E3A] flex items-center justify-center shrink-0">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900">{f.title}</h3>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{f.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {activePage === 'solutions' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Solutions & Multi-Mess Role Portals',
              'Dedicated cloud dashboards for Website Owners overseeing all messes, hostel Mess Admins, counter Staff, and dining Members.'
            )}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-8">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {(
                  [
                    { id: 'SUPER_ADMIN', label: 'Website Owner (Super Admin)' },
                    { id: 'ADMIN', label: 'Mess Admin' },
                    { id: 'STAFF', label: 'Kitchen & Counter Staff' },
                    { id: 'MEMBER', label: 'Student / Member' },
                  ] as const
                ).map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setActiveSolutionRole(role.id)}
                    className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      activeSolutionRole === role.id
                        ? 'bg-[#1B5E3A] text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-[#1B5E3A]/40'
                    }`}
                  >
                    {role.label}
                  </button>
                ))}
              </div>

              {(() => {
                const roleDetails = {
                  SUPER_ADMIN: {
                    kicker: 'Central B2B Platform Governance',
                    title: 'Website Owner (Strict Tenant Isolation)',
                    summary:
                      'Provision mess workspaces, verify Annix Pro (₹99/mo) & Campus Scale (₹299/mo) GST subscription orders, and manage Mess Admin accounts — while keeping member profiles, ratings, and member fee receipts completely isolated.',
                    capabilities: [
                      'Provision new mess workspaces, assign plan limits, or suspend/activate portals.',
                      'Verify B2B subscription upgrades and review aggregate seat & platform metrics.',
                      'Manage Website Co-Owners, onboarding leads, and newsletter subscribers.',
                      'Strict tenant isolation ensures Website Owner never inspects member PII or fee proofs.',
                    ],
                    ctaLabel: status?.needsSuperAdminSetup ? 'Initialize Website Owner' : 'Open Super Admin Sign In',
                    mode: status?.needsSuperAdminSetup ? ('BOOTSTRAP_SUPER' as const) : ('LOGIN' as const),
                  },
                  ADMIN: {
                    kicker: 'Single-Mess Operations Control',
                    title: 'Mess Admin Workspace',
                    summary:
                      'Automate your dining hall end-to-end — add students and staff directly, publish daily Lunch/Dinner menus, enforce continuous absence rebates, and verify member UPI/Razorpay payments.',
                    capabilities: [
                      'Exclusive authority to onboard members, assign meal plans, and issue Digital Pass IDs.',
                      'Track live Dine-In vs Tiffin Parcel counts, dietary tags (Veg / Non-Veg / Jain), and menu polls.',
                      'Unlock Pantry Inventory, AI Planner, Custom QR Rotation, Excel Exports & Real Email Automation.',
                      'Generate monthly bills, verify submitted UTR screenshots, and download official receipts.',
                    ],
                    ctaLabel: 'Launch or Sign In as Mess Admin',
                    mode: 'LOGIN' as const,
                  },
                  STAFF: {
                    kicker: 'Fast Counter & Kitchen Execution',
                    title: 'Kitchen & Counter Staff View',
                    summary:
                      'Built for speed during peak dining rushes — scan Student Digital Passes in under a second, update Tiffin Parcel packing states, and log pantry stock depletion.',
                    capabilities: [
                      'Scan Member QR passes for Lunch or Dinner check-in/out with automatic plan validation.',
                      'Manage Tiffin Parcel queue states (Requested → Packed → Picked Up).',
                      'Record kitchen purchases, grocery stock, and low-inventory warnings.',
                      'Log guest plates at the counter with zero billing delays.',
                    ],
                    ctaLabel: 'Sign In to Staff Portal',
                    mode: 'LOGIN' as const,
                  },
                  MEMBER: {
                    kicker: 'Student & Resident Pocket App',
                    title: 'Student / Member Portal & PWA',
                    summary:
                      'Members sign in using credentials provisioned by their Mess Admin — giving total transparency over daily menus, meal preferences, digital entry passes, and verified fee receipts.',
                    capabilities: [
                      'View daily Lunch & Dinner dishes and switch Dine-In vs Tiffin Parcel before cutoff.',
                      'Submit daily 1–5 star food ratings and vote on weekly special menu polls.',
                      'Flash Digital Member Pass QR at the counter and download verified PNG fee receipts.',
                      'Pay monthly bills with UPI QR + UTR proof or live Razorpay checkout.',
                    ],
                    ctaLabel: 'Member Portal Sign In',
                    mode: 'LOGIN' as const,
                  },
                }[activeSolutionRole];

                return (
                  <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                    <div className="lg:col-span-7 space-y-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#1B5E3A]">
                        {roleDetails.kicker}
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950">
                        {roleDetails.title}
                      </h2>
                      <p className="text-sm text-slate-600 leading-relaxed">{roleDetails.summary}</p>
                      <ul className="space-y-2.5 pt-2">
                        {roleDetails.capabilities.map((cap) => (
                          <li key={cap} className="flex items-start gap-2.5 text-xs text-slate-700">
                            <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] shrink-0 mt-0.5" />
                            <span>{cap}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-box-grid-cream p-6 space-y-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Live Multi-Mess Cloud SQL Workspace
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl border border-slate-200 bg-white p-3">
                          <p className="text-[10px] text-slate-500">Active Portals</p>
                          <p className="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                            {showcase?.activeMesses?.length ?? status?.totalMesses ?? 1}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white p-3">
                          <p className="text-[10px] text-slate-500">Free Seats / Mess</p>
                          <p className="font-mono text-xl font-extrabold text-[#1B5E3A] tabular-nums mt-0.5">
                            {seatLimit}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openAuthFor(undefined, roleDetails.mode)}
                        className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1B5E3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer transition-colors"
                      >
                        <span>{roleDetails.ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </section>
          </div>
        )}

        {activePage === 'rebates' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Automated Absence Rebate Simulator',
              'Preview exactly how continuous absent days convert into fair monthly fee deductions before billing closes.'
            )}
            <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Monthly Base Fee (₹)
                    </label>
                    <input
                      type="number"
                      min={500}
                      step={100}
                      value={calcBaseFee}
                      onChange={(e) => setCalcBaseFee(Math.max(500, Number(e.target.value) || 500))}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Min Continuous Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={calcThreshold}
                      onChange={(e) => setCalcThreshold(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Continuous Absent Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={calcAbsentDays}
                      onChange={(e) => setCalcAbsentDays(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setCalcMode('ALL_STREAK_DAYS')}
                    className={`min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
                      calcMode === 'ALL_STREAK_DAYS' ? 'bg-[#1B5E3A] text-white' : 'bg-[#F7F6F1] text-slate-700'
                    }`}
                  >
                    Credit all streak days
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalcMode('DAYS_AFTER_THRESHOLD')}
                    className={`min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
                      calcMode === 'DAYS_AFTER_THRESHOLD' ? 'bg-[#1B5E3A] text-white' : 'bg-[#F7F6F1] text-slate-700'
                    }`}
                  >
                    Credit days beyond threshold
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-2xl border border-emerald-200 bg-[#F4FAF6] p-5 text-center">
                  <div>
                    <p className="text-xs text-slate-500">Daily Rebate</p>
                    <p className="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                      {formatINR(dailyRateCalc)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Eligible Days</p>
                    <p className="font-mono text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                      {rebateDaysCalc}d
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Rebate Deducted</p>
                    <p className="font-mono text-xl font-extrabold text-[#1B5E3A] tabular-nums mt-1">
                      −{formatINR(totalRebateCalc)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Net Payable Fee</p>
                    <p className="font-mono text-xl font-extrabold text-[#F96E2A] tabular-nums mt-1">
                      {formatINR(netPayableCalc)}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {activePage === 'security' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Security & Strict Tenant Privacy Architecture',
              'Built for 10/10 institutional data protection: strict multi-mess isolation, Admin-only member provisioning, and cryptographic passes.'
            )}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[
                  {
                    icon: ShieldCheck,
                    tag: 'Strict Tenant Isolation',
                    title: 'Zero Member Snooping by Super Admin',
                    body: 'The Website Owner console manages mess workspaces, plan tiers, GST billing orders, and leads only. Individual member records, attendance logs, food ratings, and UPI proofs remain strictly isolated inside each Mess Admin’s workspace.',
                  },
                  {
                    icon: Users,
                    tag: 'Access Governance',
                    title: 'Mess Admin–Only Member Provisioning',
                    body: 'Public student self-registration is completely disabled. Only verified Mess Admins can onboard members, assign meal plans, or reset member credentials inside their private workspace.',
                  },
                  {
                    icon: Lock,
                    tag: 'Session & Credential Defense',
                    title: 'HttpOnly Sessions & Hardened Hashing',
                    body: 'Authentication issues HttpOnly SameSite cookies backed by HMAC-SHA256 signing, PBKDF2/scrypt password verification (min 8-character policy), and verified email enforcement on Google/Firebase OAuth logins.',
                  },
                  {
                    icon: QrCode,
                    tag: 'Tamper-Proof Passes',
                    title: 'HMAC-Signed Daily QR & Receipts',
                    body: 'Counter attendance QRs, Member Digital Passes, and fee receipts carry cryptographic HMAC signatures plus Pro-tier daily QR rotation to prevent pass sharing or replay.',
                  },
                  {
                    icon: CreditCard,
                    tag: 'Scoped Proofs & Ledger',
                    title: 'Tenant-Scoped Payment Proof Storage',
                    body: 'Uploaded UPI screenshots and receipts are verified behind authenticated tenant boundaries — eliminating cross-mess access to financial artifacts.',
                  },
                  {
                    icon: Mail,
                    tag: 'Real Transactional Dispatch',
                    title: 'Resend & SMTP Real Email Alerts',
                    body: 'Campus Scale automates verified welcome emails, fee-due reminders, and Meal OFF notices via your configured Resend API or SMTP server with sanitized logs.',
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <article
                      key={card.title}
                      className="rounded-2xl border border-slate-200/90 bg-white p-6 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200/70 text-[#1B5E3A] flex items-center justify-center">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {card.tag}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-extrabold text-slate-900">{card.title}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{card.body}</p>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {activePage === 'pricing' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Simple Plans for Messes of Every Size',
              `Start free up to ${seatLimit} seats, upgrade to Annix Pro (₹99/mo) for unlimited seats & operations tools, or Campus Scale (₹299/mo) for Email, WhatsApp & AI Automation.`
            )}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-8">
              <div className="flex justify-center">
                <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200 shadow-xs text-xs font-bold">
                  {(['MONTHLY', 'ANNUAL'] as const).map((cycle) => (
                    <button
                      key={cycle}
                      type="button"
                      onClick={() => setPricingCycle(cycle)}
                      className={`rounded-lg px-4 py-2 cursor-pointer transition-colors ${
                        pricingCycle === cycle ? 'bg-[#1B5E3A] text-white' : 'text-slate-600'
                      }`}
                    >
                      {cycle === 'MONTHLY' ? 'Monthly Billing' : 'Annual Billing (2 Months Free)'}
                    </button>
                  ))}
                </div>
              </div>

              {!showcase?.plans?.length ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-900 space-y-3">
                  <p>Live subscription catalog could not be loaded from `/api/public/showcase`.</p>
                  <button
                    type="button"
                    onClick={() => void loadInitialData()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E3A] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    Retry Loading Plans
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {showcase.plans.map((plan) => {
                    const price = pricingCycle === 'ANNUAL' ? plan.annualPriceInr : plan.monthlyPriceInr;
                    return (
                      <div
                        key={plan.id}
                        className={`rounded-3xl border bg-white p-6 flex flex-col justify-between gap-6 shadow-sm ${
                          plan.highlighted ? 'border-[#1B5E3A] ring-2 ring-[#1B5E3A]/15' : 'border-slate-200/90'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display text-xl font-extrabold text-slate-900">{plan.name}</h3>
                            {plan.highlighted && (
                              <span className="rounded-md bg-[#F96E2A] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                                Popular
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-1">{plan.tagline}</p>
                          <p className="mt-4 font-mono text-3xl font-extrabold text-[#1B5E3A] tabular-nums">
                            {price === 0 ? 'Free' : formatINR(price)}
                            {price > 0 && (
                              <span className="text-xs font-normal text-slate-500">
                                /{pricingCycle === 'ANNUAL' ? 'year' : 'month'}
                              </span>
                            )}
                          </p>
                          <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                            {plan.features.map((feat) => (
                              <li key={feat} className="flex items-start gap-2">
                                <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <button
                          type="button"
                          onClick={() => openAuthFor(plan.id)}
                          className={`min-h-[44px] w-full rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                            plan.highlighted
                              ? 'bg-[#F96E2A] text-white hover:bg-[#e55d1b]'
                              : 'bg-[#1B5E3A] text-white hover:bg-[#14472B]'
                          }`}
                        >
                          {price === 0 ? 'Start Free Workspace' : `Choose ${plan.name}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {activePage === 'faq' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Frequently Asked Questions & Mess Policies',
              'Clear answers on Lunch/Dinner QR attendance, continuous absence rebates, daily food ratings, and Multi-Mess billing.'
            )}
            <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {(
                  [
                    { id: 'ALL', label: 'All Topics' },
                    { id: 'ATTENDANCE', label: 'QR & Food Ratings' },
                    { id: 'BILLING', label: 'Rebates & UPI Billing' },
                    { id: 'PLATFORM', label: 'Multi-Mess & Mobile App' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setFaqCategory(cat.id);
                      setOpenFaqIdx(0);
                    }}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors ${
                      faqCategory === cat.id
                        ? 'bg-[#1B5E3A] text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-[#1B5E3A]/40'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {[
                  {
                    cat: 'ATTENDANCE',
                    q: 'How does Two-Time Lunch & Dinner QR attendance work?',
                    a: 'Each dining hall displays its Mess QR at the counter and every member carries a Digital Pass QR. Members or counter staff scan once for Lunch and once for Dinner; duplicate scans within the same shift are blocked automatically.',
                  },
                  {
                    cat: 'ATTENDANCE',
                    q: 'How does the daily Lunch & Dinner Food Rating system work?',
                    a: 'After any Lunch or Dinner shift starts, active members rate the meal from 1 to 5 stars and optionally share dish notes. Mess Admins and the Website Owner see real-time 7-day averages to improve kitchen quality.',
                  },
                  {
                    cat: 'ATTENDANCE',
                    q: 'Can students switch between Dine-In and Tiffin Parcel?',
                    a: 'Yes. Members toggle Dine-In or Tiffin Parcel directly from the mobile app or web portal before the Admin-configured shift cutoff (for example 11:30 IST for Lunch or 19:00 IST for Dinner). Staff track Packed and Picked Up status cleanly.',
                  },
                  {
                    cat: 'BILLING',
                    q: 'How are continuous absence rebates calculated across months?',
                    a: 'Whenever a member records consecutive absent days meeting your Mess Admin threshold (e.g., 3+ days), the Rebate Engine tracks continuous streaks—even across month boundaries—and deducts the daily credit directly from their monthly bill.',
                  },
                  {
                    cat: 'BILLING',
                    q: 'Which payment methods are supported for monthly mess fees?',
                    a: 'Messes can accept instant Razorpay online payments or display their own Mess UPI QR where members upload a UTR reference number for one-click Admin verification and downloadable PNG receipts.',
                  },
                  {
                    cat: 'PLATFORM',
                    q: 'How does the Website Owner (Super Admin) manage multiple messes?',
                    a: 'The Website Owner signs into the central Super Admin Console to inspect every registered mess workspace, seat usage, daily attendance, food ratings, and subscription tiers from one persistent Cloud SQL PostgreSQL database.',
                  },
                  {
                    cat: 'PLATFORM',
                    q: 'How do students install the Annix Progressive Web App (PWA)?',
                    a: 'Tap Install App on Android or Desktop for instant Home Screen installation, scan the QR code on the Download page, or tap Share → Add to Home Screen in Safari on iPhone and iPad.',
                  },
                ]
                  .filter((item) => faqCategory === 'ALL' || item.cat === faqCategory)
                  .map((item, idx) => {
                    const isOpen = openFaqIdx === idx;
                    return (
                      <div
                        key={item.q}
                        className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                          className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-slate-50/70 transition-colors"
                        >
                          <span className="font-display text-sm font-bold text-slate-900">{item.q}</span>
                          <ChevronDown
                            className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[#1B5E3A]' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="px-5 pb-4 pt-1 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                            {item.a}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-slate-900">
                    Still have onboarding or migration questions?
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Contact our team directly or run custom numbers in the Rebate Simulator.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigatePage('rebates')}
                    className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:border-[#1B5E3A] cursor-pointer"
                  >
                    Rebate Simulator
                  </button>
                  <button
                    type="button"
                    onClick={() => navigatePage('support')}
                    className="min-h-[40px] rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer"
                  >
                    Contact Support
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {activePage === 'download' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Install Annix Progressive Web App',
              'Install Annix directly to your phone or desktop Home Screen for offline caching, instant QR passes, and standalone full-screen mode.'
            )}
            <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
              {installFeedback && (
                <div
                  role="status"
                  className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
                >
                  <span className="flex-1 min-w-0 leading-relaxed">{installFeedback}</span>
                  <button
                    type="button"
                    onClick={() => setInstallFeedback('')}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 shrink-0 cursor-pointer"
                    aria-label="Dismiss message"
                    title="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
                <div className="md:col-span-7 rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F96E2A]">
                      <Smartphone className="h-4 w-4" />
                      Progressive Web App (PWA)
                    </div>
                    <h2 className="font-display text-2xl font-extrabold text-slate-900">
                      1-Tap Home Screen &amp; Desktop Install
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Install Annix directly from Chrome, Edge, or Safari — zero app-store downloads needed. Works offline with instant background updates.
                    </p>
                    <div className="rounded-2xl border border-slate-200 bg-[#F7F6F1] p-4 flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-800">
                        Annix Standalone PWA
                      </span>
                      <span className="font-mono font-bold text-[#1B5E3A]">
                        {isInstalled ? 'Installed' : isInstallable ? '1-Click Ready' : 'Browser Install Ready'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={isInstalled}
                      onClick={() => void handleDirectInstall()}
                      className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F96E2A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#e55d1b] disabled:opacity-60 shadow-sm cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      {isInstalled ? 'Annix PWA Installed' : 'Install Annix App'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openDownloadFor('IOS')}
                      className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer"
                    >
                      <Share className="h-4 w-4" />
                      Safari iOS Setup Guide
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100 text-xs">
                    <button
                      type="button"
                      onClick={() => openDownloadFor('ANDROID')}
                      className="inline-flex items-center gap-1 font-semibold text-[#1B5E3A] hover:underline cursor-pointer"
                    >
                      <Smartphone className="h-3.5 w-3.5" /> Android Install Guide
                    </button>
                    <button
                      type="button"
                      onClick={() => openDownloadFor('DESKTOP')}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline cursor-pointer"
                    >
                      <Monitor className="h-3.5 w-3.5" /> Desktop App Guide
                    </button>
                  </div>
                </div>

                <div className="md:col-span-5 rounded-3xl border border-emerald-950/10 bg-gradient-to-br from-[#0F3A22] to-[#1B5E3A] p-6 text-white shadow-xl flex flex-col items-center justify-center text-center gap-4">
                  <div className="rounded-2xl bg-white p-2.5 shadow-lg">
                    {phoneQrUrl ? (
                      <img
                        src={phoneQrUrl}
                        alt="Scan QR to open and install Annix PWA"
                        className="h-44 w-44 rounded-xl"
                      />
                    ) : (
                      <div className="h-44 w-44 flex items-center justify-center text-xs text-slate-500">
                        Generating QR...
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="font-display text-base font-extrabold">Scan QR on Mobile</p>
                    <p className="text-xs text-emerald-100/90 max-w-xs">
                      Scan with your phone camera to open Annix and install the Progressive Web App to your Home Screen.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {activePage === 'support' && (
          <div className="bg-box-grid">
            {renderPageBreadcrumb(
              'Helpdesk & Mess Onboarding Support',
              'Need password assistance, custom hostel migration, or Razorpay setup support? Reach our team directly.'
            )}
            <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-5 space-y-4">
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-2xs">
                  <h3 className="font-display text-base font-bold text-slate-900">Direct Contact</h3>
                  <a
                    href={SUPPORT_PHONE_HREF}
                    className="flex items-center gap-2.5 text-sm font-mono font-semibold text-[#1B5E3A] hover:underline"
                  >
                    <Phone className="h-4 w-4" />
                    {SUPPORT_PHONE}
                  </a>
                  <a
                    href={SUPPORT_EMAIL_HREF}
                    className="flex items-center gap-2.5 text-sm font-mono font-semibold text-[#1B5E3A] hover:underline"
                  >
                    <Mail className="h-4 w-4" />
                    {SUPPORT_EMAIL}
                  </a>
                  <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                    Member accounts and password resets are managed by your Mess Admin inside the Members directory.
                  </p>
                </div>
              </div>

              <div className="md:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
                <h3 className="font-display text-lg font-bold text-slate-900">Send Onboarding Inquiry</h3>
                {contactNotice && (
                  <div
                    role="status"
                    className={`flex items-start justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                      contactNotice.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    <span className="flex-1 min-w-0 leading-relaxed">{contactNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setContactNotice(null)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 transition-opacity shrink-0 cursor-pointer"
                      aria-label="Dismiss message"
                      title="Dismiss"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <form onSubmit={handleContactSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Your Name"
                      className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                    />
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="Email Address"
                      className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                    />
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      required
                      value={contactPhone}
                      onChange={(e) => setContactPhone(formatMobileNumberInput(e.target.value))}
                      placeholder="+91 98765 43210"
                      className="min-h-[42px] rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900"
                    />
                    <select
                      value={contactSize}
                      onChange={(e) => setContactSize(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                    >
                      <option value="Up to 30 members">Up to 30 members</option>
                      <option value="31–100 members">31–100 members</option>
                      <option value="100+ campus hostel">100+ campus hostel</option>
                    </select>
                  </div>
                  <textarea
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Tell us about your hostel mess or support question..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={contactBusy}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#1B5E3A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {contactBusy ? 'Submitting...' : 'Submit Inquiry'}
                  </button>
                </form>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Dark Forest Green Footer */}
      <footer className="bg-[#0B331E] text-white">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <BrandMark size="md" variant="inverted" showTagline={false} />
            </div>
            <p className="text-[11px] font-medium text-emerald-200/80">Smart Mess. Happy People.</p>
            <p className="text-xs text-emerald-100/75 leading-relaxed max-w-xs">
              Single-mess dining attendance, tiffin parcels, rebate calculation, and transparent UPI/Razorpay billing.
            </p>
            <div className="space-y-1 text-xs font-mono text-emerald-100/90 pt-1">
              <a href={SUPPORT_PHONE_HREF} className="block hover:text-white">{SUPPORT_PHONE}</a>
              <a href={SUPPORT_EMAIL_HREF} className="block hover:text-white">{SUPPORT_EMAIL}</a>
            </div>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-200">Product</h4>
            <ul className="space-y-2 text-xs text-emerald-100/80">
              <li>
                <button type="button" onClick={() => navigatePage('platform')} className="hover:text-white cursor-pointer">
                  Platform &amp; QR
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigatePage('solutions')} className="hover:text-white cursor-pointer">
                  Role Portals &amp; Solutions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigatePage('pricing')} className="hover:text-white cursor-pointer">
                  Pricing &amp; Plans
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigatePage('rebates')} className="hover:text-white cursor-pointer">
                  Rebate Simulator
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-200">Resources</h4>
            <ul className="space-y-2 text-xs text-emerald-100/80">
              <li>
                <button type="button" onClick={() => navigatePage('faq')} className="hover:text-white cursor-pointer">
                  Policy FAQ
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigatePage('security')} className="hover:text-white cursor-pointer">
                  Security &amp; Tenant Isolation
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigatePage('download')} className="hover:text-white cursor-pointer">
                  Install Web App (PWA)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigatePage('support')} className="hover:text-white cursor-pointer">
                  Support Desk
                </button>
              </li>
              <li>
                <button type="button" onClick={() => openAuthFor()} className="hover:text-white cursor-pointer">
                  Admin &amp; Member Login
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-200">Stay Updated</h4>
            <p className="text-xs text-emerald-100/75 leading-relaxed">
              Get product updates, rebate rule tips, and Android/iOS release alerts.
            </p>
            <form onSubmit={handleNewsletterSubmit} className="flex items-center gap-2">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="Enter your email"
                className="flex-1 min-h-[40px] rounded-xl border border-white/15 bg-white/10 px-3.5 text-xs text-white placeholder:text-emerald-200/60 focus:border-emerald-300 focus:outline-none"
              />
              <button
                type="submit"
                disabled={newsletterBusy}
                aria-label="Subscribe to updates"
                className="h-10 w-10 rounded-full bg-[#4ADE80] hover:bg-[#22c55e] text-[#0B331E] flex items-center justify-center shrink-0 disabled:opacity-60 cursor-pointer transition-colors"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
            {newsletterNotice && (
              <div
                role="status"
                className={`flex items-start justify-between gap-2 text-xs ${
                  newsletterNotice.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                <span className="flex-1 min-w-0 leading-relaxed">{newsletterNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setNewsletterNotice(null)}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-70 hover:opacity-100 hover:bg-white/10 transition-opacity shrink-0 cursor-pointer"
                  aria-label="Dismiss message"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-emerald-200/70">
            <p>© 2026 Annix. All rights reserved.</p>
            <p>Better Mess Management · Handcrafted by Rohit Koli ({SUPPORT_EMAIL})</p>
          </div>
        </div>
      </footer>

      {/* Sign In / Multi-Mess Onboarding Modal (Auto-Detect Role) */}
      <AnimatePresence>
        {authModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm overflow-y-auto"
            onClick={() => !loginSuccessState && setAuthModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              className={`w-full ${
                authMode === 'LOGIN' ? 'max-w-md' : 'max-w-lg'
              } max-h-[92vh] overflow-y-auto rounded-3xl border border-emerald-950/15 bg-white shadow-2xl my-auto`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-gradient-to-r from-[#13462B] to-[#1B5E3A] px-6 py-5 text-white flex items-center justify-between gap-3 sticky top-0 z-10">
                <div>
                  <div className="flex items-center gap-1.5">
                    <AnnixWordmark size="xs" variant="inverted" />
                  </div>
                  <h2 className="font-display text-lg font-extrabold mt-0.5">{authHeaderTitle}</h2>
                </div>
                <button
                  type="button"
                  disabled={Boolean(loginSuccessState)}
                  onClick={() => setAuthModalOpen(false)}
                  aria-label="Close sign in dialog"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6">{renderUnifiedAuthForm(true)}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <DownloadAppModal
        open={downloadModalOpen}
        onClose={() => setDownloadModalOpen(false)}
        initialDevice={downloadModalDevice}
      />
    </div>
  );
};
