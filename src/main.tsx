import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { LanguageProvider } from './lib/i18n.tsx';
import { initClarity } from './lib/clarity.ts';
import { initGoogleAnalyticsAndTagManager } from './lib/analytics.ts';
import './index.css';

registerSW({
  immediate: true,
  onNeedReload() {
    if (import.meta.env.PROD) {
      window.location.reload();
    }
  },
  onRegisterError(error) {
    console.warn('Service worker registration error:', error);
  },
});
initClarity();
initGoogleAnalyticsAndTagManager();

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>
);
