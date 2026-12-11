import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './lib/i18n.tsx';
import { initClarity } from './lib/clarity.ts';
import { initGoogleAnalyticsAndTagManager } from './lib/analytics.ts';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Annix UI error boundary caught:', error, info);
  }

  private handleResetAndReload = async () => {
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
      // ignore cleanup errors
    }
    window.location.reload();
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F6F1] text-slate-900 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-emerald-900/15 bg-white p-6 shadow-xl space-y-4 text-center">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#1B5E3A] font-display font-extrabold text-xl">
              A
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-display font-bold text-slate-900">
                Annix hit an unexpected display error
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 rounded-xl bg-[#1B5E3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#14472B] cursor-pointer"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={() => void this.handleResetAndReload()}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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

async function unregisterDevServiceWorkers(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(existing.map((reg) => reg.unregister()));
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.allSettled(
        keys.filter((k) => k.startsWith('annix-')).map((k) => caches.delete(k))
      );
    }
  } catch {
    // ignore dev SW cleanup errors
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    if (document.readyState === 'complete') {
      void registerServiceWorker();
    } else {
      window.addEventListener('load', () => {
        void registerServiceWorker();
      });
    }
  } else {
    void unregisterDevServiceWorkers();
  }
}

try {
  initClarity();
  initGoogleAnalyticsAndTagManager();
} catch {
  // ignore analytics bootstrap failures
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
