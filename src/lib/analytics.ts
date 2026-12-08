export const DEFAULT_GTM_ID = 'GTM-5WZP2B47';
export const DEFAULT_GA_MEASUREMENT_ID = 'G-D75JQZXS01';

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown> | unknown[]>;
    gtag?: (...args: unknown[]) => void;
    __anntraGtmId?: string;
    __anntraGaId?: string;
  }
}

function isDisabledValue(raw: string): boolean {
  return /^(off|false|disabled|none)$/i.test(raw);
}

export function getGtmId(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_GTM_ID
      ? String(import.meta.env.VITE_GTM_ID).trim()
      : '';
  if (raw && isDisabledValue(raw)) return '';
  const candidate = (raw || DEFAULT_GTM_ID).toUpperCase();
  return /^GTM-[A-Z0-9]{4,16}$/.test(candidate) ? candidate : '';
}

export function getGaMeasurementId(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_GA_MEASUREMENT_ID
      ? String(import.meta.env.VITE_GA_MEASUREMENT_ID).trim()
      : '';
  if (raw && isDisabledValue(raw)) return '';
  const candidate = (raw || DEFAULT_GA_MEASUREMENT_ID).toUpperCase();
  return /^G-[A-Z0-9]{4,20}$/.test(candidate) ? candidate : '';
}

function ensureDataLayer(): Array<Record<string, unknown> | unknown[]> {
  if (!Array.isArray(window.dataLayer)) {
    window.dataLayer = [];
  }
  return window.dataLayer;
}

export function initGoogleTagManager(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const gtmId = getGtmId();
  if (!gtmId) return;

  const dataLayer = ensureDataLayer();
  if (window.__anntraGtmId === gtmId) return;

  const gtmUrl = `https://www.googletagmanager.com/gtm.js?id=${gtmId}`;
  const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${gtmUrl}"]`);
  if (existingScript) {
    window.__anntraGtmId = gtmId;
    return;
  }

  dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = gtmUrl;
  const firstScript = document.getElementsByTagName('script')[0];
  if (firstScript?.parentNode) {
    firstScript.parentNode.insertBefore(script, firstScript);
  } else {
    document.head.appendChild(script);
  }
  window.__anntraGtmId = gtmId;
}

export function initGoogleAnalytics(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const gaId = getGaMeasurementId();
  if (!gaId) return;

  ensureDataLayer();
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag(...args: unknown[]) {
      ensureDataLayer().push(args);
    };
  }

  if (window.__anntraGaId === gaId) return;

  const gaUrl = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
  if (!document.querySelector<HTMLScriptElement>(`script[src="${gaUrl}"]`)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = gaUrl;
    const firstScript = document.getElementsByTagName('script')[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }

  window.gtag('js', new Date());
  window.gtag('config', gaId);
  window.__anntraGaId = gaId;
}

export function initGoogleAnalyticsAndTagManager(): void {
  initGoogleTagManager();
  initGoogleAnalytics();
}

export function setAnalyticsUserContext(role: string, messId?: string): void {
  if (typeof window === 'undefined') return;
  const dataLayer = ensureDataLayer();
  if (typeof window.gtag === 'function') {
    try {
      window.gtag('set', 'user_properties', {
        user_role: role,
        ...(messId ? { mess_id: messId } : {}),
      });
    } catch {
      // ignore analytics errors
    }
  }
  try {
    dataLayer.push({
      event: 'annix_session_context',
      user_role: role,
      ...(messId ? { mess_id: messId } : {}),
    });
  } catch {
    // ignore analytics errors
  }
}
