import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showTagline?: boolean;
  variant?: 'default' | 'inverted';
}

interface AnnixWordmarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  variant?: 'default' | 'inverted';
  className?: string;
}

export const BRAND_LOGO_FULL = '/annix-logo.png';
export const BRAND_ICON_SRC = '/annix-logo.png';

export const AnnixWordmark: React.FC<AnnixWordmarkProps> = ({
  size = 'md',
  variant = 'default',
  className = '',
}) => {
  const textSize =
    size === 'xs'
      ? 'text-[11px]'
      : size === 'sm'
        ? 'text-[17px]'
        : size === 'lg'
          ? 'text-[26px]'
          : 'text-[21px]';

  const showRibbonUnderline = size !== 'xs' && !className.includes('!text-xs');

  if (variant === 'inverted') {
    return (
      <span
        className={`inline-flex flex-col leading-none font-display font-extrabold tracking-[-0.035em] whitespace-nowrap select-none ${textSize} ${className}`}
      >
        <span className="inline-flex items-baseline">
          <span className="bg-gradient-to-br from-[#6EE7B7] via-[#34D399] to-[#2DD4BF] bg-clip-text text-transparent">
            Ann
          </span>
          <span className="bg-gradient-to-tr from-[#38BDF8] via-[#60A5FA] to-[#BAE6FD] bg-clip-text text-transparent">
            ix
          </span>
        </span>
        {showRibbonUnderline && (
          <span
            aria-hidden="true"
            className="mt-[2px] h-[2px] w-full rounded-full bg-gradient-to-r from-[#34D399] via-[#2DD4BF] to-[#38BDF8] opacity-90"
            style={{ clipPath: 'polygon(0 0, 100% 0, 94% 100%, 0 100%)' }}
          />
        )}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex flex-col leading-none font-display font-extrabold tracking-[-0.035em] whitespace-nowrap select-none ${textSize} ${className}`}
    >
      <span className="inline-flex items-baseline">
        <span className="bg-gradient-to-br from-[#0D5C3E] via-[#19A974] to-[#22C59E] dark:from-[#6EE7B7] dark:via-[#34D399] dark:to-[#2DD4BF] bg-clip-text text-transparent">
          Ann
        </span>
        <span className="bg-gradient-to-tr from-[#14A3D8] via-[#1B6FE0] to-[#1248A8] dark:from-[#38BDF8] dark:via-[#60A5FA] dark:to-[#93C5FD] bg-clip-text text-transparent">
          ix
        </span>
      </span>
      {showRibbonUnderline && (
        <span
          aria-hidden="true"
          className="mt-[2px] h-[2px] w-full rounded-full bg-gradient-to-r from-[#0E6B48] via-[#1AB795] to-[#1355C2] dark:from-[#34D399] dark:via-[#2DD4BF] dark:to-[#60A5FA]"
          style={{ clipPath: 'polygon(0 0, 100% 0, 94% 100%, 0 100%)' }}
        />
      )}
    </span>
  );
};

export const AnntraWordmark = AnnixWordmark;

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  showText = true,
  showTagline = false,
  variant = 'default',
}) => {
  const [imgErr, setImgErr] = React.useState(false);
  const imgSize =
    size === 'sm'
      ? 'h-7 sm:h-8 w-auto'
      : size === 'lg'
        ? 'h-11 sm:h-12 w-auto'
        : 'h-8 sm:h-9 w-auto';

  return (
    <span className="inline-flex items-center gap-2.5 shrink-0 bg-transparent">
      {!imgErr ? (
        <img
          src={BRAND_ICON_SRC}
          alt="Annix"
          onError={() => setImgErr(true)}
          className={`${imgSize} object-contain shrink-0 bg-transparent select-none ${
            variant === 'inverted'
              ? 'drop-shadow-[0_0_2px_rgba(255,255,255,0.92)] drop-shadow-[0_0_8px_rgba(52,211,153,0.38)]'
              : 'drop-shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
          }`}
        />
      ) : (
        <svg viewBox="0 0 48 28" className={`${imgSize} shrink-0`} aria-hidden="true">
          <defs>
            <linearGradient id="annixFallbackGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0E5C3E" />
              <stop offset="50%" stopColor="#1DB995" />
              <stop offset="100%" stopColor="#1458C8" />
            </linearGradient>
          </defs>
          <path
            d="M4 23 L14 5 L23 23 L32 5 L39 20 L44 6"
            fill="none"
            stroke="url(#annixFallbackGrad)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {showText && (
        <span className="flex flex-col leading-none">
          <AnnixWordmark size={size} variant={variant} />
          {showTagline && (
            <span
              className={`text-[9px] font-semibold tracking-[0.16em] uppercase mt-1 whitespace-nowrap ${
                variant === 'inverted' ? 'text-emerald-200/90' : 'text-[#0E7A55] dark:text-emerald-300/85'
              }`}
            >
              Dining · Growth · Automation
            </span>
          )}
        </span>
      )}
    </span>
  );
};
