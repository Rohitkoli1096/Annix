import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  Laptop,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { DeviceSessionPublic, MealType } from '../types.ts';

export interface MealMarkedFeedbackEvent {
  id: string;
  shift: MealType;
  action: 'CHECK_IN' | 'CHECK_OUT' | 'MANUAL';
  memberName?: string;
  memberCode?: string;
  timestamp?: string;
  detail?: string;
}

function formatClockIST(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

function formatDateTimeShort(iso?: string): string {
  if (!iso) return 'Just now';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recent';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

export function detectClientDeviceSummary(): {
  deviceType: 'MOBILE' | 'TABLET' | 'DESKTOP';
  label: string;
} {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'DESKTOP', label: 'Web Browser' };
  }
  const ua = navigator.userAgent || '';
  let deviceType: 'MOBILE' | 'TABLET' | 'DESKTOP' = 'DESKTOP';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'TABLET';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'MOBILE';
  }

  let os = '';
  if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Browser';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return {
    deviceType,
    label: os ? `${browser} on ${os}` : deviceType === 'MOBILE' ? `${browser} Mobile` : `${browser} Desktop`,
  };
}

export const AnimatedCheckmarkSvg: React.FC<{
  strokeColor?: string;
  className?: string;
}> = ({ strokeColor = '#FFFFFF', className = 'h-6 w-6' }) => {
  const reduced = useReducedMotion();
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <motion.path
        d="M5 13l4.2 4.2L19 7.5"
        stroke={strokeColor}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduced ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.36, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
};

export const MealMarkedOverlay: React.FC<{
  event: MealMarkedFeedbackEvent | null;
  onDismiss: () => void;
}> = ({ event, onDismiss }) => {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!event) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [event, onDismiss]);

  const isLunch = event?.shift === 'LUNCH';
  const titleText = !event
    ? ''
    : event.action === 'CHECK_OUT'
      ? isLunch
        ? 'Lunch Checked Out'
        : 'Dinner Checked Out'
      : isLunch
        ? 'Lunch Attendance Marked'
        : 'Dinner Attendance Marked';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-3 sm:px-4"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {event && (
          <motion.div
            key={event.id}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: -22, scale: 0.92 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.85 }}
            className={`pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-md ${
              isLunch
                ? 'border-amber-300/80 dark:border-amber-700/80 bg-gradient-to-br from-[#FFFDF7]/95 via-amber-50/95 to-emerald-50/95 dark:from-slate-900/95 dark:via-amber-950/45 dark:to-emerald-950/50'
                : 'border-sky-300/80 dark:border-sky-700/80 bg-gradient-to-br from-[#F7FBFF]/95 via-sky-50/95 to-emerald-50/95 dark:from-slate-900/95 dark:via-sky-950/50 dark:to-emerald-950/50'
            }`}
          >
            <div className="p-3.5 sm:p-4 flex items-center gap-3.5">
              {/* Animated Shift Emblem + Checkmark Burst */}
              <div className="relative h-12 w-12 shrink-0 flex items-center justify-center">
                {!reduced && (
                  <>
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.72, opacity: 0.85 }}
                      animate={{ scale: 1.55, opacity: 0 }}
                      transition={{ duration: 0.85, ease: 'easeOut' }}
                      className={`absolute inset-0 rounded-2xl ${
                        isLunch ? 'bg-amber-400/50' : 'bg-sky-400/50'
                      }`}
                    />
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.8, opacity: 0.65 }}
                      animate={{ scale: 1.32, opacity: 0 }}
                      transition={{ duration: 0.65, delay: 0.12, ease: 'easeOut' }}
                      className="absolute inset-0 rounded-2xl bg-emerald-400/45"
                    />
                  </>
                )}

                <motion.div
                  initial={reduced ? { scale: 1 } : { scale: 0.65, rotate: isLunch ? -20 : 16 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 480, damping: 22 }}
                  className={`relative z-10 h-12 w-12 rounded-2xl flex items-center justify-center shadow-md ${
                    isLunch
                      ? 'bg-gradient-to-br from-[#F96E2A] via-amber-500 to-[#1B5E3A]'
                      : 'bg-gradient-to-br from-[#0284C7] via-[#1D5ED8] to-[#1B5E3A]'
                  }`}
                >
                  <AnimatedCheckmarkSvg className="h-6 w-6" />
                  <motion.span
                    initial={reduced ? { scale: 1 } : { scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.18, type: 'spring', stiffness: 460, damping: 20 }}
                    className={`absolute -right-1 -top-1 h-5 w-5 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center shadow-sm ${
                      isLunch ? 'bg-amber-400 text-slate-900' : 'bg-sky-500 text-white'
                    }`}
                  >
                    {isLunch ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
                  </motion.span>
                </motion.div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isLunch
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                        : 'bg-sky-100 text-sky-900 dark:bg-sky-900/60 dark:text-sky-200'
                    }`}
                  >
                    {isLunch ? 'Lunch Shift' : 'Dinner Shift'}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatClockIST(event.timestamp)} IST
                  </span>
                </div>
                <p className="mt-1 font-display text-sm sm:text-[15px] font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                  {titleText}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                  {event.memberName
                    ? `${event.memberName}${event.memberCode ? ` (${event.memberCode})` : ''}`
                    : event.detail || 'Recorded cleanly on your attendance sheet'}
                </p>
              </div>

              <button
                type="button"
                onClick={onDismiss}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                aria-label="Dismiss attendance confirmation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Smooth Auto-Close Progress Strip */}
            {!reduced && (
              <motion.div
                aria-hidden="true"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 3.3, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`h-[3px] w-full ${
                  isLunch
                    ? 'bg-gradient-to-r from-[#F96E2A] via-amber-500 to-[#1B5E3A]'
                    : 'bg-gradient-to-r from-[#0EA5E9] via-[#1D5ED8] to-[#1B5E3A]'
                }`}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const MealMarkedInlineBanner: React.FC<{
  shift: MealType;
  event: 'CHECK_IN' | 'CHECK_OUT';
  timestamp: string;
  onDismiss: () => void;
}> = ({ shift, event, timestamp, onDismiss }) => {
  const reduced = useReducedMotion();
  const isLunch = shift === 'LUNCH';

  return (
    <motion.section
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 380, damping: 26 }}
      className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        isLunch
          ? 'border-amber-200 dark:border-amber-800/80 bg-gradient-to-r from-amber-50/90 via-emerald-50/75 to-white dark:from-amber-950/35 dark:via-emerald-950/35 dark:to-slate-900'
          : 'border-sky-200 dark:border-sky-800/80 bg-gradient-to-r from-sky-50/90 via-emerald-50/75 to-white dark:from-sky-950/35 dark:via-emerald-950/35 dark:to-slate-900'
      }`}
    >
      <div className="flex items-center gap-3.5">
        <div className="relative h-12 w-12 shrink-0 flex items-center justify-center">
          {!reduced && (
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.75, opacity: 0.7 }}
              animate={{ scale: 1.45, opacity: 0 }}
              transition={{ duration: 0.85, ease: 'easeOut' }}
              className={`absolute inset-0 rounded-2xl ${isLunch ? 'bg-amber-400/45' : 'bg-sky-400/45'}`}
            />
          )}
          <div
            className={`relative z-10 h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm ${
              isLunch
                ? 'bg-gradient-to-br from-[#F96E2A] to-[#1B5E3A]'
                : 'bg-gradient-to-br from-[#0284C7] to-[#1B5E3A]'
            }`}
          >
            <AnimatedCheckmarkSvg className="h-6 w-6" />
          </div>
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isLunch
                  ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                  : 'bg-sky-100 text-sky-900 dark:bg-sky-900/60 dark:text-sky-200'
              }`}
            >
              {isLunch ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
              {isLunch ? 'Lunch' : 'Dinner'}
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {formatClockIST(timestamp)} IST
            </span>
          </div>
          <p className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
            {event === 'CHECK_IN'
              ? isLunch
                ? 'Lunch Attendance Marked!'
                : 'Dinner Attendance Marked!'
              : isLunch
                ? 'Lunch Shift Checked Out!'
                : 'Dinner Shift Checked Out!'}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start sm:self-center"
      >
        Dismiss
      </button>
    </motion.section>
  );
};

export const LoginSuccessAnimation: React.FC<{
  userName: string;
  roleLabel?: string;
}> = ({ userName, roleLabel }) => {
  const reduced = useReducedMotion();
  const clientDevice = detectClientDeviceSummary();
  const DeviceIcon =
    clientDevice.deviceType === 'MOBILE'
      ? Smartphone
      : clientDevice.deviceType === 'TABLET'
        ? Tablet
        : Laptop;

  return (
    <motion.div
      initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      className="py-5 px-2 flex flex-col items-center text-center space-y-4"
    >
      <div className="relative h-20 w-20 flex items-center justify-center">
        {!reduced && (
          <>
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.72, opacity: 0.75 }}
              animate={{ scale: 1.48, opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              className="absolute inset-0 rounded-full bg-emerald-400/40"
            />
            <motion.span
              aria-hidden="true"
              initial={{ rotate: 0 }}
              animate={{ rotate: 360 }}
              transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 rounded-full border-2 border-dashed border-emerald-500/45"
            />
          </>
        )}
        <motion.div
          initial={reduced ? { scale: 1 } : { scale: 0.55 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 460, damping: 20 }}
          className="relative z-10 h-16 w-16 rounded-2xl bg-gradient-to-br from-[#1B5E3A] to-[#0E8A63] text-white flex items-center justify-center shadow-lg shadow-emerald-900/20"
        >
          <AnimatedCheckmarkSvg className="h-8 w-8" />
        </motion.div>
      </div>

      <div className="space-y-1">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-[#1B5E3A]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Device Authenticated
        </p>
        <h3 className="font-display text-lg font-extrabold text-slate-900">
          Welcome, {userName.split(' ')[0] || 'User'}
        </h3>
        {roleLabel && (
          <p className="text-xs font-medium text-slate-500">{roleLabel} Workspace Ready</p>
        )}
      </div>

      <motion.div
        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.16, duration: 0.28 }}
        className="w-full rounded-xl border border-emerald-900/15 bg-[#F4FAF6] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-8 w-8 rounded-lg bg-white border border-emerald-900/10 text-[#1B5E3A] flex items-center justify-center shrink-0">
            <DeviceIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">{clientDevice.label}</p>
            <p className="text-[11px] text-slate-600 truncate">
              Session saved on this device until you sign out
            </p>
          </div>
        </div>
        <Sparkles className="h-4 w-4 text-[#1B5E3A] shrink-0" />
      </motion.div>
    </motion.div>
  );
};

export const LoggedInDevicesPanel: React.FC<{
  compact?: boolean;
  onCurrentDeviceRevoked?: () => void;
}> = ({ compact = false, onCurrentDeviceRevoked }) => {
  const reduced = useReducedMotion();
  const [sessions, setSessions] = useState<DeviceSessionPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState('');

  const loadSessions = async () => {
    setLoading(true);
    setErrMsg('');
    try {
      const res = await apiFetch<{ sessions: DeviceSessionPublic[] }>('/api/auth/sessions');
      setSessions(res.sessions ?? []);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to load active devices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const handleRevoke = async (session: DeviceSessionPublic) => {
    setRevokingId(session.id);
    setErrMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; revokedCurrent?: boolean }>(
        `/api/auth/sessions/${encodeURIComponent(session.id)}`,
        { method: 'DELETE' }
      );
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      if (res.revokedCurrent && onCurrentDeviceRevoked) {
        onCurrentDeviceRevoked();
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Could not log out device.');
    } finally {
      setRevokingId(null);
    }
  };

  const renderDeviceIcon = (type: DeviceSessionPublic['deviceType']) => {
    if (type === 'MOBILE') return <Smartphone className="h-4 w-4" />;
    if (type === 'TABLET') return <Tablet className="h-4 w-4" />;
    return <Laptop className="h-4 w-4" />;
  };

  return (
    <div className={`${compact ? 'pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3' : 'space-y-3'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 text-[#1B5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Logged-In Devices ({sessions.length})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Devices remain signed in until explicitly logged out
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadSessions()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          title="Refresh devices"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {errMsg && (
        <p className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          {errMsg}
        </p>
      )}

      {loading && sessions.length === 0 ? (
        <div className="space-y-2">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-14 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 animate-pulse"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
          Current session uses bearer authentication. Sign in with your browser to list persistent device sessions.
        </p>
      ) : (
        <div className="space-y-2 max-h-56 overflow-y-auto mm-thin-scroll pr-0.5">
          <AnimatePresence initial={false}>
            {sessions.map((sess, idx) => (
              <motion.div
                key={sess.id}
                layout={!reduced}
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -16, scale: 0.96 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(idx * 0.04, 0.2),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
                  sess.isCurrent
                    ? 'border-emerald-300/80 dark:border-emerald-800 bg-[#F4FAF6] dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative h-9 w-9 shrink-0 flex items-center justify-center">
                    {sess.isCurrent && !reduced && (
                      <motion.span
                        aria-hidden="true"
                        animate={{ scale: [1, 1.24, 1], opacity: [0.55, 0, 0.55] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute inset-0 rounded-xl bg-emerald-400/35"
                      />
                    )}
                    <span
                      className={`relative z-10 h-9 w-9 rounded-xl flex items-center justify-center border ${
                        sess.isCurrent
                          ? 'bg-[#1B5E3A] text-white border-[#1B5E3A]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {renderDeviceIcon(sess.deviceType)}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {sess.deviceLabel}
                      </p>
                      {sess.isCurrent && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-900/70 px-1.5 py-0.5 text-[10px] font-bold text-[#1B5E3A] dark:text-emerald-300">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          This Device
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      Signed in {formatDateTimeShort(sess.createdAt)} · Active {formatDateTimeShort(sess.lastSeenAt)}
                    </p>
                  </div>
                </div>

                {!sess.isCurrent && (
                  <button
                    type="button"
                    disabled={revokingId === sess.id}
                    onClick={() => void handleRevoke(sess)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <LogOut className="h-3 w-3" />
                    {revokingId === sess.id ? 'Signing Out...' : 'Log Out'}
                  </button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
