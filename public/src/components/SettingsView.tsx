import React, { useEffect, useState } from 'react';
import {
  Clock,
  Cpu,
  Download,
  Globe,
  History,
  KeyRound,
  Mail,
  Moon,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, formatINR, formatShortDate, resolveApiUrl } from '../lib/api.ts';
import { LanguageSelector } from '../lib/i18n.tsx';
import { formatMobileNumberInput, normalizeAndValidateMobile } from '../lib/phone.ts';
import type {
  AiAutomationRunSummary,
  AutomationRunSummary,
  BillingModel,
  EmailLogRecord,
  IntegrationStatus,
  MessConfigPublic,
  PublicUser,
  RebateRateMode,
  StreakCountMode,
  WhatsAppLogRecord,
} from '../types.ts';
import { usePWAInstall } from '../hooks/usePWA.ts';
import { DownloadAppModal, type DeviceTab } from './PWAControls.tsx';
import { ToggleSwitch } from './ToggleSwitch.tsx';

interface SettingsViewProps {
  user?: PublicUser;
  messConfig: MessConfigPublic;
  integrations?: IntegrationStatus;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onRefresh: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  messConfig,
  integrations,
  theme = 'light',
  onToggleTheme,
  onRefresh,
}) => {
  const isAdmin = !user || user.role === 'ADMIN';
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadDevice, setDownloadDevice] = useState<DeviceTab>('ANDROID');
  const [messName, setMessName] = useState(messConfig.name);
  const [rebateEnabled, setRebateEnabled] = useState(messConfig.rebateRules.enabled);
  const [minDays, setMinDays] = useState(messConfig.rebateRules.minContinuousAbsentDays);
  const [rebateMode, setRebateMode] = useState<RebateRateMode>(messConfig.rebateRules.rebateMode);
  const [rebatePerDay, setRebatePerDay] = useState(messConfig.rebateRules.rebatePerDay);
  const [rebatePercent, setRebatePercent] = useState(messConfig.rebateRules.rebatePercent);
  const [streakCountMode, setStreakCountMode] = useState<StreakCountMode>(messConfig.rebateRules.streakCountMode);
  const [defaultFee, setDefaultFee] = useState(messConfig.rebateRules.defaultMonthlyBaseFee);
  const [lunchOnlyFee, setLunchOnlyFee] = useState(
    messConfig.rebateRules.lunchOnlyMonthlyBaseFee ?? Math.round(messConfig.rebateRules.defaultMonthlyBaseFee * 0.55)
  );
  const [dinnerOnlyFee, setDinnerOnlyFee] = useState(
    messConfig.rebateRules.dinnerOnlyMonthlyBaseFee ?? Math.round(messConfig.rebateRules.defaultMonthlyBaseFee * 0.55)
  );
  const [billingModel, setBillingModel] = useState<BillingModel>(messConfig.rebateRules.billingModel);

  // Meal Cutoff & Serving Windows
  const [lunchCutoff, setLunchCutoff] = useState(messConfig.mealCutoff.lunchCutoffTime);
  const [dinnerCutoff, setDinnerCutoff] = useState(messConfig.mealCutoff.dinnerCutoffTime);
  const [lunchWindow, setLunchWindow] = useState(messConfig.mealCutoff.lunchServingWindow);
  const [dinnerWindow, setDinnerWindow] = useState(messConfig.mealCutoff.dinnerServingWindow);
  const [guestPlateRate, setGuestPlateRate] = useState(messConfig.mealCutoff.guestPlateRateInr ?? 80);

  // WhatsApp settings
  const [waEnabled, setWaEnabled] = useState(messConfig.whatsappSettings.enabled);
  const [waMealOff, setWaMealOff] = useState(messConfig.whatsappSettings.notifyMealOff);
  const [waFeeDue, setWaFeeDue] = useState(messConfig.whatsappSettings.notifyFeeDue);
  const [waLogs, setWaLogs] = useState<WhatsAppLogRecord[]>([]);

  // Real Email Dispatch settings
  const [emailEnabled, setEmailEnabled] = useState(messConfig.emailSettings?.enabled ?? true);
  const [emailMemberWelcome, setEmailMemberWelcome] = useState(
    messConfig.emailSettings?.notifyMemberWelcome ?? true
  );
  const [emailFeeDue, setEmailFeeDue] = useState(messConfig.emailSettings?.notifyFeeDue ?? true);
  const [emailMealOff, setEmailMealOff] = useState(messConfig.emailSettings?.notifyMealOff ?? false);
  const [emailReplyTo, setEmailReplyTo] = useState(messConfig.emailSettings?.replyToEmail ?? '');
  const [emailLogs, setEmailLogs] = useState<EmailLogRecord[]>([]);
  const [emailLogsErr, setEmailLogsErr] = useState('');
  const [testEmailInput, setTestEmailInput] = useState(user?.email || '');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Operations Automation
  const [autoEodEnabled, setAutoEodEnabled] = useState(messConfig.automation?.autoEodEnabled ?? true);
  const [autoRotateDailyQr, setAutoRotateDailyQr] = useState(messConfig.automation?.autoRotateDailyQr ?? true);
  const [autoCheckoutHours, setAutoCheckoutHours] = useState(messConfig.automation?.autoCheckoutHours ?? 3);
  const [autoLowStockAlert, setAutoLowStockAlert] = useState(messConfig.automation?.autoLowStockAlert ?? true);
  const [autoMonthlyInvoiceRollover, setAutoMonthlyInvoiceRollover] = useState(
    messConfig.automation?.autoMonthlyInvoiceRollover ?? true
  );
  const [autoAiMenuEnabled, setAutoAiMenuEnabled] = useState(
    messConfig.automation?.autoAiMenuEnabled ?? true
  );
  const [autoAiOpsGuardEnabled, setAutoAiOpsGuardEnabled] = useState(
    messConfig.automation?.autoAiOpsGuardEnabled ?? true
  );
  const [runningAuto, setRunningAuto] = useState(false);
  const [runningAiAuto, setRunningAiAuto] = useState(false);

  // Payment QR editor
  const [upiId, setUpiId] = useState(messConfig.paymentQr.upiId);
  const [payeeName, setPayeeName] = useState(messConfig.paymentQr.payeeName);
  const [dynamicPrefill, setDynamicPrefill] = useState(messConfig.paymentQr.dynamicAmountPrefill);
  const [instructions, setInstructions] = useState(messConfig.paymentQr.instructions);
  const [qrImageBase64, setQrImageBase64] = useState('');
  const [clearImage, setClearImage] = useState(false);

  const [savingRules, setSavingRules] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [waLogsErr, setWaLogsErr] = useState('');

  // Messaging Mobile Number + Verification (Gateway OTP OR Admin Password)
  const [messagingPhone, setMessagingPhone] = useState(messConfig.whatsappSettings.senderPhone || '');
  const [otpNormalizedPhone, setOtpNormalizedPhone] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [adminConfirmSecret, setAdminConfirmSecret] = useState('');
  const [otpSentInfo, setOtpSentInfo] = useState<{
    channel: string;
    detail: string;
    deliveredViaGateway: boolean;
    requiresPasswordConfirm?: boolean;
    requiresEmailConfirm?: boolean;
  } | null>(null);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  useEffect(() => {
    setMessagingPhone(messConfig.whatsappSettings.senderPhone || '');
  }, [messConfig.whatsappSettings.senderPhone]);

  const loadEmailLogs = async () => {
    if (!isAdmin) return;
    setEmailLogsErr('');
    try {
      const res = await apiFetch<{ logs: EmailLogRecord[] }>('/api/email/logs');
      setEmailLogs(res.logs);
    } catch (err) {
      setEmailLogsErr(err instanceof Error ? err.message : 'Could not load Email dispatch logs.');
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setWaLogsErr('');
    void apiFetch<{ logs: WhatsAppLogRecord[] }>('/api/whatsapp/logs')
      .then((res) => {
        if (active) setWaLogs(res.logs);
      })
      .catch((err) => {
        if (active) setWaLogsErr(err instanceof Error ? err.message : 'Could not load WhatsApp dispatch logs.');
      });
    void loadEmailLogs();
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const sampleStreak = Math.max(minDays + 2, 5);
  const sampleDaysEligible =
    streakCountMode === 'ALL_STREAK_DAYS' ? sampleStreak : Math.max(0, sampleStreak - minDays);
  const sampleDailyRate =
    rebateMode === 'FIXED_PER_DAY'
      ? rebatePerDay
      : Math.round((defaultFee / 30) * (rebatePercent / 100));
  const sampleRebateTotal = rebateEnabled ? sampleDaysEligible * sampleDailyRate : 0;

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/mess/config', {
        method: 'PATCH',
        body: JSON.stringify({
          name: messName,
          rebateRules: {
            enabled: rebateEnabled,
            minContinuousAbsentDays: minDays,
            rebateMode,
            rebatePerDay,
            rebatePercent,
            streakCountMode,
            defaultMonthlyBaseFee: defaultFee,
            lunchOnlyMonthlyBaseFee: lunchOnlyFee,
            dinnerOnlyMonthlyBaseFee: dinnerOnlyFee,
            billingModel,
          },
          mealCutoff: {
            lunchCutoffTime: lunchCutoff,
            dinnerCutoffTime: dinnerCutoff,
            lunchServingWindow: lunchWindow,
            dinnerServingWindow: dinnerWindow,
            guestPlateRateInr: guestPlateRate,
          },
          whatsappSettings: {
            enabled: waEnabled,
            notifyMealOff: waMealOff,
            notifyFeeDue: waFeeDue,
          },
          emailSettings: {
            enabled: emailEnabled,
            notifyMemberWelcome: emailMemberWelcome,
            notifyFeeDue: emailFeeDue,
            notifyMealOff: emailMealOff,
            replyToEmail: emailReplyTo.trim(),
          },
          automation: {
            autoEodEnabled,
            autoRotateDailyQr,
            autoCheckoutHours,
            autoLowStockAlert,
            autoMonthlyInvoiceRollover,
            autoAiMenuEnabled,
            autoAiOpsGuardEnabled,
          },
        }),
      });
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Rebate rules, cut-offs, email, automation, and mess settings saved.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save settings.' });
    } finally {
      setSavingRules(false);
    }
  };

  const handleRunAutomationNow = async () => {
    setRunningAuto(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ summary: AutomationRunSummary }>('/api/mess/automation/run', {
        method: 'POST',
      });
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `Automation cycle completed: ${res.summary.eodProcessedCount} EOD records, ${res.summary.autoCheckedOutCount} auto check-outs, ${res.summary.invoicesSyncedCount} invoices synced${
          res.summary.qrRotated ? ', daily QR rotated' : ''
        }.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Automation run failed.' });
    } finally {
      setRunningAuto(false);
    }
  };

  const handleRunAiAutomationNow = async () => {
    setRunningAiAuto(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ aiSummary: AiAutomationRunSummary }>('/api/mess/automation/run-ai', {
        method: 'POST',
        body: JSON.stringify({ mode: 'all', force: true }),
      });
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: res.aiSummary.summaryText || 'AI Menu & Ops Guard automations completed.',
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'AI Automation failed.' });
    } finally {
      setRunningAiAuto(false);
    }
  };

  const handleQrFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQrImageBase64(reader.result);
        setClearImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePaymentQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQr(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/qr/payment', {
        method: 'PUT',
        body: JSON.stringify({
          upiId,
          payeeName,
          dynamicAmountPrefill: dynamicPrefill,
          instructions,
          imageBase64: qrImageBase64 || undefined,
          clearUploadedImage: clearImage,
        }),
      });
      setQrImageBase64('');
      setClearImage(false);
      await onRefresh();
      setStatusMsg({ type: 'ok', text: 'Payment QR updated and previous version archived to history.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update Payment QR.' });
    } finally {
      setSavingQr(false);
    }
  };

  const handleRequestPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneCheck = normalizeAndValidateMobile(messagingPhone, true);
    if (!phoneCheck.valid) {
      setStatusMsg({ type: 'err', text: phoneCheck.error || 'Enter a valid mobile number (e.g. +91 98765 43210).' });
      return;
    }
    setMessagingPhone(phoneCheck.formatted);
    setRequestingOtp(true);
    setStatusMsg(null);
    setOtpSentInfo(null);
    setOtpInput('');
    setAdminConfirmSecret('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        phone: string;
        channel: string;
        detail: string;
        deliveredViaGateway: boolean;
        requiresPasswordConfirm?: boolean;
        requiresEmailConfirm?: boolean;
      }>('/api/mess/messaging-phone/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phoneCheck.formatted }),
      });
      setOtpNormalizedPhone(res.phone);
      setOtpSentInfo({
        channel: res.channel,
        detail: res.detail,
        deliveredViaGateway: res.deliveredViaGateway,
        requiresPasswordConfirm: res.requiresPasswordConfirm,
        requiresEmailConfirm: res.requiresEmailConfirm,
      });
      setStatusMsg({
        type: 'ok',
        text: res.requiresPasswordConfirm
          ? res.detail
          : `6-digit verification code sent to ${res.phone} via ${res.channel}.`,
      });
    } catch (err) {
      setOtpSentInfo(null);
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to start verification.' });
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingOtp(true);
    setStatusMsg(null);
    try {
      const payload = otpSentInfo?.requiresPasswordConfirm
        ? otpSentInfo.requiresEmailConfirm
          ? { phone: otpNormalizedPhone || messagingPhone, confirmEmail: adminConfirmSecret }
          : { phone: otpNormalizedPhone || messagingPhone, adminPassword: adminConfirmSecret }
        : { phone: otpNormalizedPhone || messagingPhone, otp: otpInput };

      await apiFetch('/api/mess/messaging-phone/verify-otp', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setOtpInput('');
      setAdminConfirmSecret('');
      setOtpSentInfo(null);
      await onRefresh();
      setStatusMsg({
        type: 'ok',
        text: `Official messaging mobile number ${otpNormalizedPhone || messagingPhone} verified and saved.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTestEmail(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        configured?: boolean;
        provider: string;
        mode?: string;
        mailtoUrl?: string;
        message?: string;
        log?: EmailLogRecord;
      }>('/api/email/test', {
        method: 'POST',
        body: JSON.stringify({ toEmail: testEmailInput.trim() }),
      });
      await loadEmailLogs();
      if (res.mode === 'MAILTO_FALLBACK' && res.mailtoUrl) {
        window.location.href = res.mailtoUrl;
        setStatusMsg({
          type: 'ok',
          text: res.message || `Opened mail composer for ${testEmailInput.trim()} (Zero-API mode).`,
        });
      } else {
        setStatusMsg({
          type: 'ok',
          text: `Test email sent via ${res.provider} to ${res.log?.recipientEmail || testEmailInput.trim()}.`,
        });
      }
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not dispatch test email.' });
      await loadEmailLogs();
    } finally {
      setSendingTestEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* App Preferences: Language, Dark/Light Theme & Get Annix App */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              App Preferences &amp; Device Install
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch display language, Light or Dark theme, and install the Annix Web App on Desktop or Mobile browsers.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
          {/* Language Preference */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-[#1B5E3A]/10 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Globe className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">Language</p>
                <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">EN · HI · MR</p>
              </div>
            </div>
            <div>
              <LanguageSelector />
            </div>
          </div>

          {/* Light / Dark Theme */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">Appearance</p>
                <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {theme === 'dark' ? 'Dark Slate' : 'Emerald Light'}
                </p>
              </div>
            </div>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="min-h-[38px] w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400 shrink-0" /> : <Moon className="h-3.5 w-3.5 text-slate-700 shrink-0" />}
                <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
            )}
          </div>

          {/* Install Annix Progressive Web App */}
          <div className="col-span-2 md:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[#F96E2A]/10 text-[#F96E2A] flex items-center justify-center shrink-0">
                <Smartphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">Annix Web App (PWA)</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Home Screen · Offline Cache &amp; QR</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isInstalled}
                onClick={async () => {
                  if (isInstallable) {
                    const ok = await install();
                    if (ok) return;
                  }
                  setDownloadDevice('ANDROID');
                  setDownloadOpen(true);
                }}
                className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-[#F96E2A]" />
                {isInstalled ? 'Annix App Installed' : 'Install App'}
              </button>
            </div>
          </div>
        </div>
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

      {isAdmin && (
        <>
      {/* Mess Profile, Meal Cut-offs & Rebate Engine */}
      <form onSubmit={handleSaveRules} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Mess Profile, Cut-offs &amp; Rebate Engine
            </h2>
          </div>
          <button
            type="submit"
            disabled={savingRules}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {savingRules ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
          <div className="col-span-2 lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mess Name</label>
            <input
              type="text"
              required
              value={messName}
              onChange={(e) => setMessName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Full Time (L+D ₹)
            </label>
            <input
              type="number"
              min={0}
              value={defaultFee}
              onChange={(e) => setDefaultFee(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Lunch Only (₹)
            </label>
            <input
              type="number"
              min={0}
              value={lunchOnlyFee}
              onChange={(e) => setLunchOnlyFee(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Dinner Only (₹)
            </label>
            <input
              type="number"
              min={0}
              value={dinnerOnlyFee}
              onChange={(e) => setDinnerOnlyFee(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Billing Model</label>
            <select
              value={billingModel}
              onChange={(e) => setBillingModel(e.target.value as BillingModel)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="POSTPAID">Postpaid (Live Net)</option>
              <option value="PREPAID">Prepaid (Credit)</option>
            </select>
          </div>
        </div>

        {/* Meal Cut-Offs & Serving Windows */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Clock className="h-3.5 w-3.5 text-teal-700 dark:text-emerald-400" />
            <span>Meal Booking Cut-offs &amp; Serving Windows (IST)</span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Lunch Booking Cut-off</label>
              <input
                type="time"
                value={lunchCutoff}
                onChange={(e) => setLunchCutoff(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Lunch Serving Window</label>
              <input
                type="text"
                value={lunchWindow}
                onChange={(e) => setLunchWindow(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dinner Booking Cut-off</label>
              <input
                type="time"
                value={dinnerCutoff}
                onChange={(e) => setDinnerCutoff(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dinner Serving Window</label>
              <input
                type="text"
                value={dinnerWindow}
                onChange={(e) => setDinnerWindow(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="col-span-2 lg:col-span-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Guest Plate Rate (INR)</label>
              <input
                type="number"
                min={10}
                max={1000}
                value={guestPlateRate}
                onChange={(e) => setGuestPlateRate(Number(e.target.value) || 80)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Rebate Rule */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">Continuous-Absence Rebate Rule</span>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enable or pause automatic rebate deductions on continuous absent/leave streaks.
              </p>
            </div>
            <ToggleSwitch
              checked={rebateEnabled}
              onChange={setRebateEnabled}
              label="Enable Continuous Absence Rebates"
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Min Continuous Absent Days
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={minDays}
                onChange={(e) => setMinDays(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rebate Rate Mode</label>
              <select
                value={rebateMode}
                onChange={(e) => setRebateMode(e.target.value as RebateRateMode)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="FIXED_PER_DAY">Fixed INR / Day</option>
                <option value="PERCENT_OF_DAILY_RATE">% of Daily Base Rate</option>
              </select>
            </div>

            {rebateMode === 'FIXED_PER_DAY' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rebate Per Day (INR)</label>
                <input
                  type="number"
                  min={0}
                  value={rebatePerDay}
                  onChange={(e) => setRebatePerDay(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rebate % of Daily Fee</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rebatePercent}
                  onChange={(e) => setRebatePercent(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Streak Counting Mode</label>
              <select
                value={streakCountMode}
                onChange={(e) => setStreakCountMode(e.target.value as StreakCountMode)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="ALL_STREAK_DAYS">All Days in Qualifying Streak</option>
                <option value="DAYS_AFTER_THRESHOLD">Days After Threshold Only</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
            <strong>Live Formula Preview:</strong> A member absent for{' '}
            <span className="font-mono">{sampleStreak}</span> continuous active days (with threshold{' '}
            <span className="font-mono">{minDays}</span>) qualifies for{' '}
            <span className="font-mono font-semibold">{rebateEnabled ? sampleDaysEligible : 0}</span> rebate day(s) at{' '}
            <span className="font-mono font-semibold">{formatINR(sampleDailyRate)}/day</span> ={' '}
            <span className="font-mono font-bold text-teal-700 dark:text-emerald-400">−{formatINR(sampleRebateTotal)}</span>. Paid invoices stay locked.
          </div>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={waEnabled}
                onChange={(e) => setWaEnabled(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              Enable WhatsApp Alerts (requires Cloud API secrets · Campus ₹299)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={waMealOff}
                onChange={(e) => setWaMealOff(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              WhatsApp alert when Meal is switched OFF
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={waFeeDue}
                onChange={(e) => setWaFeeDue(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              Include WhatsApp Fee Due reminders
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Real Email Dispatch Preferences
                </span>
                <span className="rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  Campus Scale ₹299/mo
                </span>
              </div>
              <span
                className={`text-[11px] font-mono font-semibold ${
                  integrations?.email ? 'text-[#1B5E3A] dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {integrations?.email
                  ? `${integrations.emailProvider || 'SMTP'} Ready`
                  : 'Built-In In-App + Mailto Ready'}
              </span>
            </div>

            <div className="flex flex-wrap gap-5 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                Enable Automated Email Sending
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailMemberWelcome}
                  onChange={(e) => setEmailMemberWelcome(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                Welcome Email on New Member Creation
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailFeeDue}
                  onChange={(e) => setEmailFeeDue(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                Monthly Fee-Due Emails
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailMealOff}
                  onChange={(e) => setEmailMealOff(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                Meal OFF Email Alerts
              </label>
            </div>

            <div className="max-w-sm">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Reply-To Email Address (Optional)
              </label>
              <input
                type="email"
                value={emailReplyTo}
                onChange={(e) => setEmailReplyTo(e.target.value)}
                placeholder="e.g., messoffice@college.edu"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Operations Automation Engine */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#F96E2A]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Autonomous Mess Operations (IST Scheduler)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Runs automatically every 15 minutes in Asia/Kolkata (IST) to sync EOD attendance, close stale check-ins, rotate counter QRs, and watch pantry stock.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={runningAuto}
              onClick={() => void handleRunAutomationNow()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-60 cursor-pointer shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${runningAuto ? 'animate-spin' : ''}`} />
              {runningAuto ? 'Running Cycle...' : 'Run Automation Now'}
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 text-xs">
            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-slate-800 dark:text-slate-200 leading-tight">Auto EOD Absent</span>
              <input
                type="checkbox"
                checked={autoEodEnabled}
                onChange={(e) => setAutoEodEnabled(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-slate-800 dark:text-slate-200 leading-tight">
                Auto QR Rotate
                {messConfig.subscriptionPlanId === 'FREE' && (
                  <span className="ml-1 rounded bg-slate-900 px-1 py-0.5 text-[9px] font-bold text-white">PRO</span>
                )}
              </span>
              <input
                type="checkbox"
                checked={autoRotateDailyQr}
                onChange={(e) => setAutoRotateDailyQr(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-slate-800 dark:text-slate-200 leading-tight">Low-Stock Notes</span>
              <input
                type="checkbox"
                checked={autoLowStockAlert}
                onChange={(e) => setAutoLowStockAlert(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-slate-800 dark:text-slate-200 leading-tight">Monthly Rollover</span>
              <input
                type="checkbox"
                checked={autoMonthlyInvoiceRollover}
                onChange={(e) => setAutoMonthlyInvoiceRollover(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 shrink-0"
              />
            </label>
            <div className="col-span-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                Auto Check-Out Shifts After
              </span>
              <select
                value={autoCheckoutHours}
                onChange={(e) => setAutoCheckoutHours(Number(e.target.value))}
                className="rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                <option value={0}>Disabled</option>
                <option value={2}>2 hours</option>
                <option value={3}>3 hours</option>
                <option value={4}>4 hours</option>
                <option value={6}>6 hours</option>
              </select>
            </div>
            <label className="col-span-2 sm:col-span-1 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-emerald-950 dark:text-emerald-200 inline-flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Auto AI Tomorrow Menu Planner
              </span>
              <input
                type="checkbox"
                checked={autoAiMenuEnabled}
                onChange={(e) => setAutoAiMenuEnabled(e.target.checked)}
                className="rounded border-emerald-300 dark:border-emerald-700 shrink-0"
              />
            </label>
            <label className="col-span-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-emerald-950 dark:text-emerald-200 inline-flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Auto AI Ops, Waste &amp; Expense Guard (Pinned Briefing)
              </span>
              <input
                type="checkbox"
                checked={autoAiOpsGuardEnabled}
                onChange={(e) => setAutoAiOpsGuardEnabled(e.target.checked)}
                className="rounded border-emerald-300 dark:border-emerald-700 shrink-0"
              />
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 px-3.5 py-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400" />
                Autonomous Operations Agents (Menu Planner + Ops &amp; Waste Guard)
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {integrations?.gemini
                  ? 'Gemini AI + Built-In Engine active on IST schedule. Auto-fills tomorrow menus and pins waste & cost alerts.'
                  : 'Built-In Statistical Ops Engine active (zero external API keys required). Auto-fills tomorrow menus and pins daily waste & cost alerts.'}
              </p>
            </div>
            <button
              type="button"
              disabled={runningAiAuto}
              onClick={() => void handleRunAiAutomationNow()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E3A] hover:bg-[#14472B] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Zap className={`h-3.5 w-3.5 ${runningAiAuto ? 'animate-spin' : ''}`} />
              {runningAiAuto ? 'Running Agents...' : 'Run Smart Automations Now'}
            </button>
          </div>

          {messConfig.automation?.lastRunSummary && (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Last Cycle: {messConfig.automation.lastRunSummary.ranAt.slice(0, 16).replace('T', ' ')} UTC
              </span>
              <span>
                EOD: {messConfig.automation.lastRunSummary.eodProcessedCount} · Auto-Out:{' '}
                {messConfig.automation.lastRunSummary.autoCheckedOutCount} · Low-Stock:{' '}
                {messConfig.automation.lastRunSummary.lowStockItemsCount} · Invoices:{' '}
                {messConfig.automation.lastRunSummary.invoicesSyncedCount}
              </span>
            </div>
          )}

          {(messConfig.automation?.lastAiRunSummary ||
            messConfig.automation?.lastAiMenuSummary ||
            messConfig.automation?.lastAiOpsSummary) && (
            <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 text-[11px] text-emerald-950 dark:text-emerald-200 space-y-1">
              {messConfig.automation.lastAiRunSummary && (
                <p className="font-mono font-semibold">
                  Last AI Run ({messConfig.automation.lastAiRunSummary.ranAt.slice(0, 16).replace('T', ' ')} UTC):{' '}
                  {messConfig.automation.lastAiRunSummary.summaryText}
                </p>
              )}
              {messConfig.automation.lastAiMenuSummary && (
                <p className="text-emerald-900/90 dark:text-emerald-300/90">
                  Menu Agent: {messConfig.automation.lastAiMenuSummary}
                </p>
              )}
              {messConfig.automation.lastAiOpsSummary && (
                <p className="text-emerald-900/90 dark:text-emerald-300/90">
                  Ops Guard: {messConfig.automation.lastAiOpsSummary}
                </p>
              )}
            </div>
          )}
        </div>
      </form>

      {/* Admin-Updatable Payment QR Manager */}
      <form onSubmit={handleSavePaymentQr} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-teal-700 dark:text-emerald-400" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Admin-Updatable Payment QR (v{messConfig.paymentQr.version})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload a custom UPI QR image or set your UPI ID for dynamic prefilled QR generation.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingQr}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {savingQr ? 'Publishing...' : 'Publish New QR Version'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">UPI ID (VPA)</label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g., annix@okicici"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Payee Name</label>
            <input
              type="text"
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Payment Instructions</label>
              <textarea
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={dynamicPrefill}
                onChange={(e) => setDynamicPrefill(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              Prefill member&apos;s live net payable amount in generated UPI QR
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 p-4 flex items-center gap-4">
            {qrImageBase64 || (!clearImage && messConfig.paymentQr.imageUrl) ? (
              <img
                src={qrImageBase64 || resolveApiUrl(messConfig.paymentQr.imageUrl || '')}
                alt="Payment QR preview"
                className="h-28 w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white object-contain p-1 shrink-0"
              />
            ) : (
              <div className="h-28 w-28 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex items-center justify-center text-xs text-slate-400 text-center p-2 shrink-0">
                Auto UPI QR from VPA
              </div>
            )}
            <div className="space-y-2 text-xs">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Upload QR Image
                <input type="file" accept="image/*" onChange={handleQrFileChange} className="hidden" />
              </label>
              {(messConfig.paymentQr.imageUrl || qrImageBase64) && (
                <button
                  type="button"
                  onClick={() => {
                    setQrImageBase64('');
                    setClearImage(true);
                  }}
                  className="block text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Clear uploaded image (use dynamic UPI QR)
                </button>
              )}
            </div>
          </div>
        </div>

        {messConfig.paymentQr.history.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              <History className="h-3.5 w-3.5" /> Payment QR Version History
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-600 dark:text-slate-400">
              {messConfig.paymentQr.history.slice(0, 5).map((h) => (
                <div key={h.version} className="py-2 flex items-center justify-between">
                  <span>
                    v{h.version} · {h.upiId || 'Uploaded QR'} · {h.payeeName}
                  </span>
                  <span className="font-mono text-slate-400 dark:text-slate-500">
                    {h.updatedBy} · {h.updatedAt.slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Messaging Mobile Number (OTP Verified) & WhatsApp Audit */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Messaging Mobile Number (OTP Verified)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Official sender number used for fee due alerts and meal status notifications.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                messConfig.whatsappSettings.senderPhoneVerified
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {messConfig.whatsappSettings.senderPhoneVerified
                ? `Verified${
                    messConfig.whatsappSettings.senderPhoneVerifiedAt
                      ? ` · ${formatShortDate(messConfig.whatsappSettings.senderPhoneVerifiedAt.slice(0, 10))}`
                      : ''
                  }`
                : 'Unverified'}
            </span>
          </div>

          <form onSubmit={handleRequestPhoneOtp} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Official Messaging Mobile Number
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  inputMode="tel"
                  maxLength={16}
                  required
                  value={messagingPhone}
                  onChange={(e) => setMessagingPhone(formatMobileNumberInput(e.target.value))}
                  placeholder="+91 98765 43210"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={requestingOtp || !messagingPhone.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  {requestingOtp ? 'Preparing...' : 'Verify Number'}
                </button>
              </div>
            </div>
          </form>

          {otpSentInfo && (
            <form onSubmit={handleVerifyPhoneOtp} className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 space-y-3">
              <p className="text-xs text-emerald-900 dark:text-emerald-200">
                {otpSentInfo.requiresPasswordConfirm ? (
                  <>
                    Binding <span className="font-mono font-semibold">{otpNormalizedPhone}</span> via Admin verification (zero SMS API required).
                  </>
                ) : (
                  <>
                    OTP sent to <span className="font-mono font-semibold">{otpNormalizedPhone}</span> via{' '}
                    {otpSentInfo.channel}.
                  </>
                )}
              </p>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <KeyRound className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
                  {otpSentInfo.requiresPasswordConfirm ? (
                    <input
                      type={otpSentInfo.requiresEmailConfirm ? 'email' : 'password'}
                      required
                      value={adminConfirmSecret}
                      onChange={(e) => setAdminConfirmSecret(e.target.value)}
                      placeholder={
                        otpSentInfo.requiresEmailConfirm
                          ? 'Confirm your Admin account email'
                          : 'Enter Mess Admin password'
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  ) : (
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit OTP"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-2 font-mono text-sm tracking-widest text-slate-900 dark:text-slate-100"
                    />
                  )}
                </div>
                <button
                  type="submit"
                  disabled={
                    verifyingOtp ||
                    (otpSentInfo.requiresPasswordConfirm ? !adminConfirmSecret.trim() : otpInput.length !== 6)
                  }
                  className="rounded-lg bg-slate-900 dark:bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {verifyingOtp ? 'Verifying...' : 'Confirm & Save'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-2 shrink-0">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Recent WhatsApp Dispatch Log</h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{waLogs.length}</span>
          </div>
          <div className="p-5">
            {waLogsErr ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{waLogsErr}</p>
            ) : waLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No WhatsApp dispatches triggered yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-64 overflow-y-auto mm-thin-scroll pr-1">
                {waLogs.slice(0, 10).map((log) => (
                  <div key={log.id} className="py-2">
                    <div className="flex justify-between font-medium text-slate-800 dark:text-slate-200">
                      <span>
                        {log.memberName} ({log.event})
                      </span>
                      <span className={log.status === 'SENT' ? 'text-teal-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                        {log.status}
                      </span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">{log.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Real Email Dispatch Tester & Audit Logs */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Email Delivery &amp; Mailto Composer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sends via Resend/SMTP when configured, or uses built-in Mailto &amp; In-App Notices with zero API keys (Campus Scale ₹299/mo).
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                integrations?.email
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#1B5E3A] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {integrations?.email ? `${integrations.emailProvider} Connected` : 'Built-In Mailto Ready'}
            </span>
          </div>

          <form onSubmit={handleSendTestEmail} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Test Recipient Email
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  value={testEmailInput}
                  onChange={(e) => setTestEmailInput(e.target.value)}
                  placeholder="admin@yourmess.in"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={sendingTestEmail || !testEmailInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingTestEmail ? 'Sending...' : 'Send Test Email'}
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-2 shrink-0">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">Recent Email Dispatch Log</h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{emailLogs.length}</span>
          </div>
          <div className="p-5">
            {emailLogsErr ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{emailLogsErr}</p>
            ) : emailLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No emails dispatched yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-64 overflow-y-auto mm-thin-scroll pr-1">
                {emailLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="py-2">
                    <div className="flex justify-between gap-2 font-medium text-slate-800 dark:text-slate-200">
                      <span className="truncate">
                        {log.recipientEmail} · {log.event}
                      </span>
                      <span
                        className={
                          log.status === 'SENT'
                            ? 'text-teal-700 dark:text-emerald-400 shrink-0'
                            : 'text-amber-700 dark:text-amber-400 shrink-0'
                        }
                      >
                        {log.status}
                      </span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5 truncate">{log.subject}</p>
                    {log.detail && <p className="text-[11px] text-slate-400 mt-0.5">{log.detail}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
        </>
      )}

      <DownloadAppModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        initialDevice={downloadDevice}
      />
    </div>
  );
};
