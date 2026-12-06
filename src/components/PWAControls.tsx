import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Download,
  Monitor,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA.ts';
import { AnnixWordmark, BRAND_ICON_SRC } from './BrandMark.tsx';

export type DeviceTab = 'ANDROID' | 'IOS' | 'DESKTOP';

interface DownloadAppModalProps {
  open: boolean;
  onClose: () => void;
  initialDevice?: DeviceTab;
}

export const DownloadAppModal: React.FC<DownloadAppModalProps> = ({
  open,
  onClose,
  initialDevice,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [deviceTab, setDeviceTab] = useState<DeviceTab>(
    initialDevice || (isIOS ? 'IOS' : 'ANDROID')
  );
  const [qrUrl, setQrUrl] = useState('');
  const [installNote, setInstallNote] = useState('');

  useEffect(() => {
    if (initialDevice) setDeviceTab(initialDevice);
  }, [initialDevice]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    let active = true;
    const targetUrl = `${window.location.origin}/?install=pwa`;
    void QRCode.toDataURL(targetUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#1B5E3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });

    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleInstallClick = async () => {
    setInstallNote('');
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setInstallNote('Annix PWA installed! Launch it anytime from your Home Screen or app drawer.');
        return;
      }
    }
    setInstallNote(
      'Open your browser menu (⋮ or address bar icon) and select "Install app" or "Add to Home screen".'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl border border-emerald-900/15 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-auto">
        <div className="bg-gradient-to-r from-[#1B5E3A] to-[#2E7D4F] px-5 py-4 text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={BRAND_ICON_SRC}
              alt="Annix App Icon"
              className="h-10 w-auto object-contain shrink-0 drop-shadow-[0_0_2px_rgba(255,255,255,0.75)]"
            />
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold truncate flex items-center gap-1.5">
                <span>Install</span>
                <AnnixWordmark size="sm" variant="inverted" />
                <span>PWA</span>
              </h3>
              <p className="text-xs text-emerald-100 truncate">
                Standalone Progressive Web App for Android, iOS &amp; Desktop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer shrink-0"
            aria-label="Close install modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F7F6F1] dark:bg-slate-800 p-1 border border-slate-200/80 dark:border-slate-700">
            {(
              [
                { id: 'ANDROID', label: 'Android Chrome', icon: Smartphone },
                { id: 'IOS', label: 'Safari iOS', icon: Share },
                { id: 'DESKTOP', label: 'Desktop App', icon: Monitor },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = deviceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setDeviceTab(tab.id);
                    setInstallNote('');
                  }}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1B5E3A] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {installNote && (
            <div
              role="status"
              className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200"
            >
              <span className="flex-1 min-w-0 leading-relaxed">{installNote}</span>
              <button
                type="button"
                onClick={() => setInstallNote('')}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                aria-label="Dismiss message"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            <div className="sm:col-span-7 space-y-3">
              {deviceTab === 'ANDROID' && (
                <>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#F96E2A]">
                      Android Chrome / Edge PWA
                    </p>
                    <h4 className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                      Install Annix to Home Screen
                    </h4>
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4 leading-relaxed">
                    <li>Open Annix in <strong>Chrome</strong> or <strong>Edge</strong> on Android.</li>
                    <li>
                      Tap <strong>Install Annix App</strong> below or select <strong>Install app</strong> / <strong>Add to Home screen</strong> from the browser menu.
                    </li>
                    <li>Launch full-screen with offline caching &amp; instant QR pass access.</li>
                  </ol>
                  <button
                    type="button"
                    disabled={isInstalled}
                    onClick={() => void handleInstallClick()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F96E2A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#e45c1a] disabled:opacity-60 transition-colors shadow-sm cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    {isInstalled ? 'Annix App Already Installed' : 'Install Annix App'}
                  </button>
                </>
              )}

              {deviceTab === 'IOS' && (
                <>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A] dark:text-emerald-400">
                      Apple Safari (iPhone &amp; iPad)
                    </p>
                    <h4 className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                      Add Annix to Home Screen
                    </h4>
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4 leading-relaxed">
                    <li>Open Annix in <strong>Safari</strong> on iPhone or iPad.</li>
                    <li>Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.</li>
                    <li>Scroll down, tap <strong>Add to Home Screen</strong>, and tap <strong>Add</strong>.</li>
                  </ol>
                  <div className="rounded-xl bg-[#F7F6F1] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400 shrink-0" />
                    <span>Runs full-screen as an offline-capable Progressive Web App.</span>
                  </div>
                </>
              )}

              {deviceTab === 'DESKTOP' && (
                <>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A] dark:text-emerald-400">
                      Windows, macOS &amp; Linux Browsers
                    </p>
                    <h4 className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                      Install Annix Desktop App
                    </h4>
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4 leading-relaxed">
                    <li>Click <strong>Install Desktop App</strong> below or use Chrome/Edge&apos;s address-bar install icon.</li>
                    <li>Run the Admin Console or Member Portal in its own standalone app window.</li>
                  </ol>
                  <button
                    type="button"
                    disabled={isInstalled}
                    onClick={() => void handleInstallClick()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#14472B] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    {isInstalled ? 'Desktop App Installed' : 'Install Desktop App'}
                  </button>
                </>
              )}
            </div>

            <div className="sm:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#F7F6F1] dark:bg-slate-800 p-4 flex flex-col items-center text-center gap-2">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="Scan to open and install Annix PWA"
                  className="h-36 w-36 rounded-xl bg-white p-1.5 border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="h-36 w-36 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
              <p className="text-[11px] font-semibold text-slate-800 dark:text-white">
                Scan to Open Mobile PWA
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                Scan with your phone camera to open Annix and add it to your Home Screen.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'pill' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setModalOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={isIOS ? 'Install Annix on iOS' : 'Install Annix App'}
        className={
          variant === 'pill'
            ? 'inline-flex items-center gap-2 rounded-xl border border-[#1B5E3A]/25 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2 text-xs font-semibold text-[#1B5E3A] dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#1B5E3A]/40 hover:bg-emerald-50/60 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5 text-[#F96E2A] shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>
      <DownloadAppModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialDevice={isIOS ? 'IOS' : 'ANDROID'}
      />
    </>
  );
};

export const PWAInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem('annix_hide_pwa_banner') === '1';
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed) {
    return null;
  }

  const handleInstall = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setModalOpen(true);
  };

  return (
    <>
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-gradient-to-r from-emerald-50 via-white to-teal-50/80 dark:from-emerald-950/40 dark:via-slate-900 dark:to-teal-950/30 px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={BRAND_ICON_SRC}
            alt="Annix PWA"
            className="h-8 w-8 rounded-lg object-contain shrink-0 bg-white p-0.5 border border-emerald-100 dark:border-slate-700"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Install Annix Web App
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              {isIOS
                ? 'Tap Share → Add to Home Screen for instant QR pass access'
                : 'Add to Home Screen for offline menu & instant pass'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#14472B] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#F96E2A]" />
            <span>{isIOS ? 'How to Install' : 'Install'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDismissed(true);
              try {
                window.sessionStorage.setItem('annix_hide_pwa_banner', '1');
              } catch {
                // ignore storage errors
              }
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Dismiss install prompt"
            title="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <DownloadAppModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialDevice={isIOS ? 'IOS' : 'ANDROID'}
      />
    </>
  );
};

export const DirectQrDownloadGate: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [active, setActive] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('install') === 'pwa' ||
      params.get('download') === 'app' ||
      window.location.pathname === '/install'
    );
  });
  const [feedback, setFeedback] = useState('');

  const dismissGate = () => {
    setActive(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('install');
      url.searchParams.delete('download');
      if (url.pathname === '/install') url.pathname = '/';
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };

  if (!active) return null;

  const handleInstall = async () => {
    setFeedback('');
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setFeedback('Annix PWA installed! Launch it directly from your Home Screen.');
        return;
      }
    }
    setFeedback('Use your browser menu → "Install app" / "Add to Home Screen" to install Annix.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-emerald-900/20 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-br from-[#0E3621] via-[#1B5E3A] to-[#2E7D4F] px-6 py-5 text-white text-center relative">
          <button
            type="button"
            onClick={dismissGate}
            aria-label="Close installer"
            className="absolute right-4 top-4 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <img
            src={BRAND_ICON_SRC}
            alt="Annix App Icon"
            className="h-12 w-auto object-contain mx-auto drop-shadow-[0_0_2px_rgba(255,255,255,0.8)]"
          />
          <h2 className="mt-2.5 font-display text-xl font-extrabold inline-flex items-center justify-center gap-1.5">
            <span>Install</span>
            <AnnixWordmark size="md" variant="inverted" />
            <span>PWA</span>
          </h2>
          <p className="mt-1 text-xs text-emerald-100">
            Standalone Progressive Web App for Mobile &amp; Desktop
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-3.5">
          {feedback && (
            <div
              role="status"
              className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200"
            >
              <span className="flex-1 min-w-0 leading-relaxed">{feedback}</span>
              <button
                type="button"
                onClick={() => setFeedback('')}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                aria-label="Dismiss message"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isIOS ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#F7F6F1] dark:bg-slate-800 p-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Share className="h-4 w-4 text-[#1B5E3A] dark:text-emerald-400" />
                2-Step Safari Home Screen Install
              </p>
              <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed">
                <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                <li>Tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
              </ol>
            </div>
          ) : (
            <button
              type="button"
              disabled={isInstalled}
              onClick={() => void handleInstall()}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5E3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#14472B] disabled:opacity-60 cursor-pointer shadow-sm"
            >
              <Smartphone className="h-4 w-4" />
              {isInstalled ? 'Annix PWA Already Installed' : 'Install Annix PWA'}
            </button>
          )}

          <button
            type="button"
            onClick={dismissGate}
            className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            Continue to Annix
          </button>
        </div>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isOnline) setDismissed(false);
  }, [isOnline]);

  if (isOnline || dismissed) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 px-3.5 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 shadow-sm"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
      <span>Offline — Showing cached Annix interface. Reconnect to sync changes.</span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
        aria-label="Dismiss offline notice"
        title="Dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
