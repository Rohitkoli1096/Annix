import React, { createContext, useContext, useEffect, useState } from 'react';
import { Globe } from 'lucide-react';

export type AppLanguage = 'en' | 'hi' | 'mr';

export const LANGUAGE_LABELS: Record<AppLanguage, string> = {
  en: 'EN',
  hi: 'हिं',
  mr: 'म',
};

export const LANGUAGE_FULL_NAMES: Record<AppLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी',
  mr: 'मराठी',
};

const TRANSLATIONS: Record<AppLanguage, Record<string, string>> = {
  en: {
    // Landing & Nav
    'nav.overview': 'Overview',
    'nav.platform': 'Platform',
    'nav.rebates': 'Rebates',
    'nav.pricing': 'Pricing',
    'nav.download': 'Install App',
    'nav.support': 'Support',
    'auth.signIn': 'Sign In',
    'auth.setupWorkspace': 'Setup Workspace',
    'hero.kicker': 'Dining · Community · Automation',
    'hero.subkicker': 'Hostel & PG Mess Operations · Asia/Kolkata (IST)',
    'hero.titleLead': 'Smart Mess Dining,',
    'hero.titleHighlight1': 'Two-Time QR',
    'hero.titleHighlight2': 'Fair Rebates.',
    'hero.desc':
      'Run your hostel or PG dining hall with precision—separate Lunch & Dinner QR entry/exit logs, automated consecutive-absence rebates, guest plates, and instant UPI or Razorpay billing across mobile and desktop browsers.',
    'hero.ctaPrimary': 'Sign In to Workspace',
    'hero.ctaSetup': 'Initialize Mess Admin',
    'hero.ctaDownload': 'Install Web App',
    'hero.backHome': 'Back to Annix Overview',
    // Admin Console Tabs
    'tab.overview': 'Dashboard',
    'tab.menu': 'Meals & Menu',
    'tab.attendance': 'Attendance & QR',
    'tab.members': 'Members',
    'tab.billing': 'Billing',
    'tab.expenses': 'Expenses & Notes',
    'tab.insights': 'Operations & AI',
    'tab.subscription': 'Subscription',
    'tab.settings': 'Settings',
    // Overview KPIs
    'kpi.activeDiners': 'Active Diners',
    'kpi.mealsServed': 'Meals Served Today',
    'kpi.diningNow': 'Dining Hall Now',
    'kpi.monthlyCollected': 'Monthly Collected',
    // Member Mobile App
    'member.home': 'Home',
    'member.pass': 'Check-In',
    'member.calendar': 'Calendar',
    'member.wallet': 'Wallet',
    'member.profile': 'Profile',
    'member.hello': 'Hello',
    'member.scanPass': 'Scan / Show Pass',
    'member.twoTimeTitle': "Today's Two-Time Dining Status",
    'member.lunchShift': 'Lunch Shift',
    'member.dinnerShift': 'Dinner Shift',
    'member.menuBooking': 'Daily Menu & Meal Booking',
    'member.eating': 'Eating at Mess',
    'member.skip': 'Skip Meal',
    'member.signOut': 'Sign Out',
  },
  hi: {
    'nav.overview': 'अवलोकन',
    'nav.platform': 'प्लेटफ़ॉर्म',
    'nav.rebates': 'छूट नियम',
    'nav.pricing': 'प्लान्स',
    'nav.download': 'ऐप इंस्टॉल',
    'nav.support': 'सहायता',
    'auth.signIn': 'साइन इन',
    'auth.setupWorkspace': 'सेटअप करें',
    'hero.kicker': 'डाइनिंग · कम्युनिटी · ऑटोमेशन',
    'hero.subkicker': 'हॉस्टल और पीजी मेस प्रबंधन · IST समय',
    'hero.titleLead': 'स्मार्ट मेस डाइनिंग,',
    'hero.titleHighlight1': 'दो-टाइम QR',
    'hero.titleHighlight2': 'सही रिबेट।',
    'hero.desc':
      'अपने हॉस्टल या पीजी मेस को एक ही वेब सिस्टम से चलाएं—लंच और डिनर के अलग QR चेक-इन/आउट, ऑटोमैटिक अनुपस्थिति छूट, गेस्ट प्लेट बिलिंग और UPI/Razorpay कलेक्शन मोबाइल और डेस्कटॉप ब्राउज़र पर।',
    'hero.ctaPrimary': 'वर्कस्पेस में साइन इन करें',
    'hero.ctaSetup': 'मेस एडमिन सेटअप करें',
    'hero.ctaDownload': 'वेब ऐप इंस्टॉल करें',
    'hero.backHome': 'मुख्य पृष्ठ पर वापस जाएं',
    'tab.overview': 'डैशबोर्ड',
    'tab.menu': 'मेन्यू और मील',
    'tab.attendance': 'उपस्थिति व QR',
    'tab.members': 'सदस्य',
    'tab.billing': 'बिलिंग',
    'tab.expenses': 'खर्च व नोट्स',
    'tab.insights': 'ऑपरेशंस व AI',
    'tab.subscription': 'सब्सक्रिप्शन',
    'tab.settings': 'सेटिंग्स',
    'kpi.activeDiners': 'सक्रिय सदस्य',
    'kpi.mealsServed': 'आज परोसे गए भोजन',
    'kpi.diningNow': 'अभी हॉल में',
    'kpi.monthlyCollected': 'मासिक संग्रह',
    'member.home': 'होम',
    'member.pass': 'चेक-इन',
    'member.calendar': 'कैलेंडर',
    'member.wallet': 'वॉलेट',
    'member.profile': 'प्रोफ़ाइल',
    'member.hello': 'नमस्ते',
    'member.scanPass': 'पास दिखाएं / स्कैन करें',
    'member.twoTimeTitle': 'आज का लंच व डिनर स्टेटस',
    'member.lunchShift': 'लंच शिफ्ट',
    'member.dinnerShift': 'डिनर शिफ्ट',
    'member.menuBooking': 'दैनिक मेन्यू व मील बुकिंग',
    'member.eating': 'मेस में खाएंगे',
    'member.skip': 'मील स्किप करें',
    'member.signOut': 'लॉग आउट',
  },
  mr: {
    'nav.overview': 'आढावा',
    'nav.platform': 'प्लॅटफॉर्म',
    'nav.rebates': 'सवलत नियम',
    'nav.pricing': 'प्लॅन्स',
    'nav.download': 'अॅप इन्स्टॉल',
    'nav.support': 'मदत केंद्र',
    'auth.signIn': 'साइन इन',
    'auth.setupWorkspace': 'सेटअप करा',
    'hero.kicker': 'डायनिंग · कम्युनिटी · ऑटोमेशन',
    'hero.subkicker': 'हॉस्टेल व पीजी मेस व्यवस्थापन · IST वेळ',
    'hero.titleLead': 'स्मार्ट मेस डायनिंग,',
    'hero.titleHighlight1': 'दोन-वेळ QR',
    'hero.titleHighlight2': 'योग्य सवलत.',
    'hero.desc':
      'तुमचे हॉस्टेल किंवा पीजी मेस एकाच वेब सिस्टमवरून चालवा—लंच व डिनरसाठी स्वतंत्र QR चेक-इन/आउट, ऑटोमॅटिक अनुपस्थिती रिबेट, गेस्ट प्लेट बिलिंग आणि UPI/Razorpay कलेक्शन मोबाईल आणि डेस्कटॉप ब्राउझरवर.',
    'hero.ctaPrimary': 'वर्कस्पेसमध्ये साइन इन करा',
    'hero.ctaSetup': 'मेस अॅडमिन सेटअप करा',
    'hero.ctaDownload': 'वेब अॅप इन्स्टॉल करा',
    'hero.backHome': 'मुख्य पृष्ठावर परत जा',
    'tab.overview': 'डॅशबोर्ड',
    'tab.menu': 'मेनू व जेवण',
    'tab.attendance': 'हजेरी व QR',
    'tab.members': 'सदस्य',
    'tab.billing': 'बिलिंग',
    'tab.expenses': 'खर्च आणि नोंदी',
    'tab.insights': 'कामकाज व AI',
    'tab.subscription': 'सबस्क्रिप्शन',
    'tab.settings': 'सेटिंग्ज',
    'kpi.activeDiners': 'सक्रिय सदस्य',
    'kpi.mealsServed': 'आज वाढलेले जेवण',
    'kpi.diningNow': 'सध्या हॉलमध्ये',
    'kpi.monthlyCollected': 'मासिक संकलन',
    'member.home': 'होम',
    'member.pass': 'चेक-इन',
    'member.calendar': 'कॅलेंडर',
    'member.wallet': 'वॉलेट',
    'member.profile': 'प्रोफाइल',
    'member.hello': 'नमस्कार',
    'member.scanPass': 'पास दाखवा / स्कॅन करा',
    'member.twoTimeTitle': 'आजचा लंच आणि डिनर स्टेटस',
    'member.lunchShift': 'लंच शिफ्ट',
    'member.dinnerShift': 'डिनर शिफ्ट',
    'member.menuBooking': 'दैनिक मेनू व बुकिंग',
    'member.eating': 'मेसमध्ये जेवणार',
    'member.skip': 'जेवण स्किप करा',
    'member.signOut': 'लॉग आउट',
  },
};

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => undefined,
  t: (key, fallback) => TRANSLATIONS.en[key] ?? fallback ?? key,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem('messmate_lang');
      if (saved === 'en' || saved === 'hi' || saved === 'mr') return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  const setLang = (next: AppLanguage) => {
    setLangState(next);
    try {
      localStorage.setItem('messmate_lang', next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = (key: string, fallback?: string): string => {
    return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? fallback ?? key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export const LanguageSelector: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-xs font-semibold shrink-0"
      role="group"
      aria-label="Language switcher"
    >
      {!compact && <Globe className="h-3.5 w-3.5 text-[#1B5E3A] dark:text-emerald-400 ml-1 shrink-0 hidden sm:inline" />}
      {(['en', 'hi', 'mr'] as AppLanguage[]).map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            title={LANGUAGE_FULL_NAMES[code]}
            className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
              active
                ? 'bg-[#1B5E3A] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-[#F7F6F1] dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {LANGUAGE_LABELS[code]}
          </button>
        );
      })}
    </div>
  );
};
