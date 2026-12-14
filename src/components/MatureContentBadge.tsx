import React from 'react';
import { Flag, ShieldAlert } from 'lucide-react';
import {
  formatAgeBadge,
  getStoryPreventionFlagLabels,
  isAdult18Story,
  shouldShowMatureWarning,
} from '../lib/contentRegulation';
import { AdultPreventionFlagId, AgeRating } from '../types/story';

interface MatureContentBadgeProps {
  minAge?: AgeRating;
  isMature?: boolean;
  adultCharterBypass?: boolean;
  preventionFlags?: AdultPreventionFlagId[];
  compact?: boolean;
  className?: string;
}

export function MatureContentBadge({
  minAge,
  isMature,
  adultCharterBypass,
  preventionFlags,
  compact = false,
  className = '',
}: MatureContentBadgeProps) {
  const mature = shouldShowMatureWarning({ minAge, isMature, adultCharterBypass });
  const adult18 = isAdult18Story({ minAge, isMature, adultCharterBypass });
  const ageLabel = formatAgeBadge(minAge, isMature, adultCharterBypass);

  if (!mature && !ageLabel) return null;

  if (adult18) {
    const flagSummary = getStoryPreventionFlagLabels(
      { minAge, isMature, adultCharterBypass, preventionFlags },
      true
    ).join(' · ');

    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-300/90 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/55 text-rose-950 dark:text-rose-200 text-[11px] font-semibold whitespace-nowrap shrink-0 ${className}`}
        title={
          flagSummary
            ? `Catégorie +18 · Public avisé (${flagSummary})`
            : 'Catégorie +18 · Contenu destiné à un public avisé'
        }
      >
        <ShieldAlert className="w-3 h-3 text-rose-700 dark:text-rose-400 shrink-0" />
        <span>
          {compact ? '+18 · Public avisé' : '+18 · Public avisé (Prévention)'}
        </span>
      </span>
    );
  }

  if (mature) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 dark:border-rose-800/70 bg-amber-50 dark:bg-rose-950/50 text-amber-900 dark:text-rose-200 text-[11px] font-medium whitespace-nowrap shrink-0 ${className}`}
        title="Contenu mature : thèmes sensibles ou réservés à un public averti"
      >
        <ShieldAlert className="w-3 h-3 text-amber-700 dark:text-rose-400 shrink-0" />
        <span>
          {compact
            ? ageLabel && ageLabel !== 'Mature'
              ? `Mature · ${ageLabel}`
              : 'Mature'
            : ageLabel && ageLabel !== 'Mature'
              ? `Contenu mature (${ageLabel})`
              : 'Contenu mature'}
        </span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-[11px] font-medium whitespace-nowrap shrink-0 ${className}`}
      title={`Contenu conseillé à partir de ${ageLabel}`}
    >
      {ageLabel}
    </span>
  );
}

interface AdultPreventionFlagsRowProps {
  minAge?: AgeRating;
  isMature?: boolean;
  adultCharterBypass?: boolean;
  preventionFlags?: AdultPreventionFlagId[];
  matureReason?: string;
  compact?: boolean;
  className?: string;
}

export function AdultPreventionFlagsRow({
  minAge,
  isMature,
  adultCharterBypass,
  preventionFlags,
  matureReason,
  compact = false,
  className = '',
}: AdultPreventionFlagsRowProps) {
  const adult18 = isAdult18Story({ minAge, isMature, adultCharterBypass });
  const labels = getStoryPreventionFlagLabels(
    { minAge, isMature, adultCharterBypass, preventionFlags },
    compact
  );

  if (!adult18 && labels.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 text-[11px] ${className}`}
      aria-label="Drapeaux de prévention"
    >
      <span className="inline-flex items-center gap-1 text-rose-800 dark:text-rose-300 font-medium">
        <Flag className="w-3 h-3 shrink-0" />
        <span>Prévention :</span>
      </span>
      {labels.map((label) => (
        <span
          key={label}
          className="inline-flex items-center px-2 py-0.5 rounded border border-rose-200/90 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 font-medium"
        >
          {label}
        </span>
      ))}
      {matureReason && matureReason.trim() && (
        <span className="text-stone-600 dark:text-slate-300 italic truncate max-w-full">
          — {matureReason.trim()}
        </span>
      )}
    </div>
  );
}

export function AdultCardPreventionNotice({
  minAge,
  isMature,
  adultCharterBypass,
  preventionFlags,
  matureReason,
  compact = true,
  className = '',
}: AdultPreventionFlagsRowProps) {
  return (
    <div
      className={`rounded-xl border border-rose-200/90 dark:border-rose-900/70 bg-rose-50/75 dark:bg-rose-950/35 px-3.5 py-2.5 space-y-1.5 ${className}`}
    >
      <p className="text-xs font-medium text-rose-950 dark:text-rose-100 leading-relaxed flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
        <span>
          Contenu réservé à un public avisé (+18). Confirmation requise avant la lecture.
        </span>
      </p>
      <AdultPreventionFlagsRow
        minAge={minAge}
        isMature={isMature}
        adultCharterBypass={adultCharterBypass}
        preventionFlags={preventionFlags}
        matureReason={matureReason}
        compact={compact}
      />
    </div>
  );
}

