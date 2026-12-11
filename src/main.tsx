import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './lib/i18n.tsx';
import { initClarity } from './lib/clarity.ts';
import { initGoogleAnalyticsAndTagManager } from './lib/analytics.ts';
import './index.css';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Annix UI ErrorBoundary caught error:', error, info);
  }

  private handleResetCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.allSettled(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.allSettled(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore cleanup failures
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F6F1] text-slate-900 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-emerald-900/15 bg-white p-6 shadow-lg space-y-4 text-center">
            <img src="/annix-logo.png" alt="Annix" className="h-12 w-auto mx-auto object-contain" />
            <div className="space-y-1.5">
              <h1 className="font-display text-lg font-bold text-slate-900">Unable to display Annix</h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                A display error occurred while loading the application. Reloading or clearing cached app files usually resolves this immediately.
              </p>
              {this.state.message && (
                <p className="mt-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-mono text-rose-800 break-words">
                  {this.state.message}
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[40px] rounded-xl bg-[#1B5E3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14472B] cursor-pointer"
              >
                Reload Annix
              </button>
              <button
                type="button"
                onClick={() => void this.handleResetCacheAndReload()}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Clear Cache &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

async function cleanupDevServiceWorkers(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(existing.map((reg) => reg.unregister()));
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.allSettled(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore cleanup failures
  }
}

async function registerServiceWorker(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(
      existing.map((reg) => {
        const scriptUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
        if (scriptUrl && !scriptUrl.endsWith('/service-worker.js')) {
          return reg.unregister();
        }
        return Promise.resolve(false);
      })
    );

    const registration = await navigator.serviceWorker.register('/service-worker.js', {
      scope: '/',
      updateViaCache: 'none',
    });

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          installing.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });
  } catch (error) {
    console.warn('Service worker registration skipped:', error);
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    void cleanupDevServiceWorkers();
  } else if (document.readyState === 'complete') {
    void registerServiceWorker();
  } else {
    window.addEventListener('load', () => {
      void registerServiceWorker();
    });
  }
}

try {
  initClarity();
} catch {
  // ignore analytics initialization errors
}
try {
  initGoogleAnalyticsAndTagManager();
} catch {
  // ignore analytics initialization errors
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <AppErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </AppErrorBoundary>
  );
}
