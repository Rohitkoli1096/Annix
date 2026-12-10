import React from 'react';
import { AnnixWordmark, BRAND_ICON_SRC, BRAND_LOGO_FULL } from './BrandMark.tsx';

interface AppReloadSplashProps {
  visible: boolean;
  label?: string;
}

export const AppReloadSplash: React.FC<AppReloadSplashProps> = ({
  visible,
  label = 'Syncing Annix Workspace',
}) => {
  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F7F6F1] dark:bg-slate-950 transition-all duration-500 ${
        visible
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none scale-[1.03] blur-[2px]'
      }`}
    >
      {/* Orbital Dining Ring + QR Laser Scan Sweep around Annix Emblem */}
      <div className="relative flex items-center justify-center w-56 h-56 sm:w-64 sm:h-64 mm-logo-pop">
        <svg
          viewBox="0 0 240 240"
          className="absolute inset-0 w-full h-full mm-spin-slow"
          aria-hidden="true"
        >
          <circle
            cx="120"
            cy="120"
            r="112"
            fill="none"
            stroke="#10B981"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="165 75 90 75"
            opacity="0.92"
          />
        </svg>

        <svg
          viewBox="0 0 240 240"
          className="absolute inset-3 w-[calc(100%-1.5rem)] h-[calc(100%-1.5rem)] mm-spin-reverse"
          aria-hidden="true"
        >
          <circle
            cx="120"
            cy="120"
            r="108"
            fill="none"
            stroke="#0EA5E9"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="110 85 55 85"
            opacity="0.9"
          />
        </svg>

        <div className="relative z-10 w-40 h-32 sm:w-44 sm:h-36 flex items-center justify-center p-2">
          <img
            src={BRAND_LOGO_FULL}
            alt="Annix"
            className="w-full h-full object-contain"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#0EA5E9] to-transparent shadow-[0_0_10px_#0EA5E9] mm-scan-beam"
          />
        </div>
      </div>

      <div className="mt-6 w-52 space-y-2.5 text-center">
        <div className="flex items-end justify-center gap-1.5 h-5" aria-hidden="true">
          <span className="w-1.5 h-3.5 rounded-full bg-[#10B981] mm-wave-bar-1" />
          <span className="w-1.5 h-5 rounded-full bg-[#0EA5E9] mm-wave-bar-2" />
          <span className="w-1.5 h-3.5 rounded-full bg-[#1D5ED8] mm-wave-bar-3" />
        </div>
        <div className="h-1.5 w-full rounded-full bg-[#10B981]/15 overflow-hidden">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#10B981] via-[#06B6D4] to-[#1D5ED8] mm-sweep" />
        </div>
        <div className="flex items-center justify-center">
          <AnnixWordmark size="lg" />
        </div>
        <p className="text-xs font-semibold tracking-wide text-[#0E9F72] dark:text-emerald-400">
          {label}
        </p>
      </div>
    </div>
  );
};

export const BrandLogoLoader: React.FC<{ label?: string }> = ({ label = 'Loading Annix...' }) => {
  return (
    <div className="min-h-screen bg-[#F7F6F1] dark:bg-slate-950 flex flex-col items-center justify-center p-6">
      <div className="relative flex items-center justify-center w-24 h-24">
        <span className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#10B981] border-r-[#06B6D4] mm-spin-slow" />
        <span className="absolute inset-1.5 rounded-full border-2 border-transparent border-b-[#1D5ED8] mm-spin-reverse" />
        <div className="relative w-16 h-14 flex items-center justify-center p-1">
          <img
            src={BRAND_ICON_SRC}
            alt="Annix loading"
            className="w-full h-full object-contain"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1 h-[2px] bg-gradient-to-r from-transparent via-[#0EA5E9] to-transparent mm-scan-beam"
          />
        </div>
      </div>
      <div className="mt-4 flex flex-col items-center gap-1.5">
        <AnnixWordmark size="md" />
        <div className="flex items-center gap-2">
          <span className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
            <span className="w-1 h-2 rounded-full bg-[#10B981] mm-wave-bar-1" />
            <span className="w-1 h-3 rounded-full bg-[#0EA5E9] mm-wave-bar-2" />
            <span className="w-1 h-2 rounded-full bg-[#1D5ED8] mm-wave-bar-3" />
          </span>
          <p className="text-xs font-semibold text-[#0E9F72] dark:text-emerald-400">{label}</p>
        </div>
      </div>
    </div>
  );
};
