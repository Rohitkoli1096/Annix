export const DEFAULT_CLARITY_PROJECT_ID = 'zob9inadin';

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };

declare global {
  interface Window {
    clarity?: ClarityFn;
    __anntraClarityId?: string;
  }
}

export function getClarityProjectId(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_CLARITY_PROJECT_ID
      ? String(import.meta.env.VITE_CLARITY_PROJECT_ID).trim()
      : '';
  if (raw && /^(off|false|disabled|none)$/i.test(raw)) {
    return '';
  }
  const candidate = raw || DEFAULT_CLARITY_PROJECT_ID;
  return /^[a-z0-9]{6,24}$/i.test(candidate) ? candidate : '';
}

export function initClarity(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const projectId = getClarityProjectId();
  if (!projectId) return;
  if (window.__anntraClarityId === projectId) return;

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="https://www.clarity.ms/tag/${projectId}"]`
  );
  if (existing) {
    window.__anntraClarityId = projectId;
    return;
  }

  if (typeof window.clarity !== 'function') {
    const queueFn: ClarityFn = (...args: unknown[]) => {
      (queueFn.q = queueFn.q || []).push(args);
    };
    window.clarity = queueFn;
  }

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${projectId}`;
  const firstScript = document.getElementsByTagName('script')[0];
  if (firstScript?.parentNode) {
    firstScript.parentNode.insertBefore(script, firstScript);
  } else {
    document.head.appendChild(script);
  }

  window.__anntraClarityId = projectId;
}

export function setClarityTag(key: string, value: string): void {
  if (typeof window === 'undefined' || typeof window.clarity !== 'function') return;
  if (!key || !value) return;
  try {
    window.clarity('set', key, value);
  } catch {
    // ignore analytics errors
  }
}
