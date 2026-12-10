import React, { useState } from 'react';

export const KRIS_NDRI_CORP_LOGO_SRC = '/assets/aistudio/1796820513726_1d7bf499.jpg';

interface KrisNdriCorpMarkProps {
  variant?: 'footer' | 'intro' | 'about' | 'settings';
  className?: string;
}

export function KrisNdriCorpLogoImage({
  sizeClass = 'w-10 h-10',
}: {
  sizeClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <svg
        viewBox="0 0 120 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Logo Kris N’dri Corp"
        className={`${sizeClass} text-stone-900 dark:text-slate-100 shrink-0`}
      >
        <path
          d="M14 58 L35 28 M24 44 L48 39 M24 44 C42 64, 72 68, 106 54"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
      </svg>
    );
  }

  return (
    <img
      src={KRIS_NDRI_CORP_LOGO_SRC}
      alt="Logo Kris N’dri Corp — by kris n’dri"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} object-contain shrink-0 select-none mix-blend-multiply dark:invert dark:mix-blend-screen`}
    />
  );
}

export function KrisNdriCorpMark({
  variant = 'footer',
  className = '',
}: KrisNdriCorpMarkProps) {
  if (variant === 'intro') {
    return (
      <div
        className={`mt-5 flex flex-col items-center gap-1.5 text-center ${className}`}
      >
        <p className="text-xs text-stone-500 dark:text-stone-400 tracking-wide">
          Créé par Kris Ivan N’dri
        </p>
        <div className="inline-flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
          <KrisNdriCorpLogoImage sizeClass="w-8 h-8" />
          <span className="tracking-wide">Fabriqué par Kris N’dri Corp</span>
        </div>
      </div>
    );
  }

  if (variant === 'about') {
    return (
      <div
        className={`rounded-2xl border border-stone-200/80 dark:border-white/[0.08] bg-[#FAF8F5] dark:bg-[#10131C] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-5 ${className}`}
      >
        <div className="w-20 h-20 rounded-xl bg-white dark:bg-[#080A0F] border border-stone-200/70 dark:border-white/[0.08] flex items-center justify-center p-1.5 shrink-0">
          <KrisNdriCorpLogoImage sizeClass="w-16 h-16" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <p className="text-[11px] uppercase tracking-[0.16em] text-stone-400 dark:text-slate-500">
            Marque de fabrique · Organisation propriétaire
          </p>
          <p className="font-display text-xl font-medium text-stone-900 dark:text-slate-100">
            Fabriqué par Kris N’dri Corp
          </p>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-400 leading-relaxed">
            Lisière a été créé par{' '}
            <span className="font-medium text-stone-900 dark:text-slate-200">
              Kris Ivan N’dri
            </span>{' '}
            et appartient à l’organisation{' '}
            <span className="font-medium text-stone-900 dark:text-slate-200">
              Kris N’dri Corp
            </span>
            .
          </p>
        </div>
      </div>
    );
  }

  if (variant === 'settings') {
    return (
      <div
        className={`pt-5 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 ${className}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <KrisNdriCorpLogoImage sizeClass="w-11 h-11" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-stone-900 dark:text-stone-100">
              Fabriqué par Kris N’dri Corp
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
              Lisière · Créé par Kris Ivan N’dri · Marque de fabrique
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 text-xs text-stone-500 dark:text-slate-400 ${className}`}>
      <KrisNdriCorpLogoImage sizeClass="w-9 h-9" />
      <span>
        Fabriqué par{' '}
        <span className="font-medium text-stone-700 dark:text-slate-200">
          Kris N’dri Corp
        </span>
      </span>
    </div>
  );
}
