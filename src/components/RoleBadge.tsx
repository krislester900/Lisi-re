import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  Crown,
  Feather,
  Heart,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import {
  ENGAGEMENT_BADGE_MAP,
  MEMBER_BADGE_MAP,
  sanitizeMemberBadges,
} from '../lib/memberBadges';
import { EngagementBadgeId, MemberBadgeId } from '../types/story';

export type MemberRoleBadgeKind = 'admin' | 'owner' | 'moderator';

interface RoleBadgeProps {
  role: MemberRoleBadgeKind;
  compact?: boolean;
  iconOnly?: boolean;
  label?: string;
  title?: string;
}

const ROLE_STYLES: Record<
  MemberRoleBadgeKind,
  { defaultLabel: string; defaultDescription: string; className: string }
> = {
  admin: {
    defaultLabel: 'Administrateur',
    defaultDescription: 'Administration générale et régulation de Lisière.',
    className: 'bg-[#1B365D] text-white border-[#1B365D]',
  },
  owner: {
    defaultLabel: 'Créateur',
    defaultDescription: 'Fondateur du salon.',
    className: 'bg-[#FDF8F0] text-[#7A4109] border-[#DFC296]',
  },
  moderator: {
    defaultLabel: 'Modérateur',
    defaultDescription: 'Veille à la sérénité des salons et des échanges.',
    className: 'bg-[#F4F7EF] text-[#354220] border-[#B8C79B]',
  },
};

function InteractiveIconBadge({
  label,
  description,
  toneClass,
  compact = false,
  icon,
}: {
  label: string;
  description?: string;
  toneClass: string;
  compact?: boolean;
  icon: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const heldRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  return (
    <span ref={containerRef} className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        aria-label={description ? `${label} — ${description}` : label}
        aria-expanded={open}
        title={label}
        onPointerDown={(e) => {
          e.stopPropagation();
          heldRef.current = false;
          clearHold();
          holdTimerRef.current = window.setTimeout(() => {
            heldRef.current = true;
            setOpen(true);
          }, 260);
        }}
        onPointerUp={() => clearHold()}
        onPointerCancel={() => clearHold()}
        onPointerLeave={() => clearHold()}
        onClick={(e) => {
          e.stopPropagation();
          if (heldRef.current) {
            heldRef.current = false;
            return;
          }
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center justify-center rounded-lg border transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B365D] ${
          compact ? 'w-6 h-6' : 'w-8 h-8'
        } ${toneClass}`}
      >
        {icon}
      </button>

      {open && (
        <span
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 z-50 w-max max-w-[220px] rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-900 dark:bg-stone-800 text-[#FBF9F5] px-3 py-2 shadow-xl text-left pointer-events-auto"
        >
          <span className="block text-xs font-semibold leading-snug text-white">
            {label}
          </span>
          {description && (
            <span className="block text-[11px] leading-snug text-stone-300 mt-0.5 font-normal">
              {description}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export function RoleBadge({
  role,
  compact = false,
  iconOnly = false,
  label,
  title,
}: RoleBadgeProps) {
  const cfg = ROLE_STYLES[role];
  const Icon = role === 'admin' ? ShieldCheck : role === 'owner' ? Crown : Shield;
  const resolvedLabel = label ?? cfg.defaultLabel;
  const resolvedDesc = title ?? cfg.defaultDescription;

  if (iconOnly) {
    return (
      <InteractiveIconBadge
        label={resolvedLabel}
        description={resolvedDesc}
        toneClass={cfg.className}
        compact={compact}
        icon={<Icon className={compact ? 'w-3 h-3 shrink-0' : 'w-4 h-4 shrink-0'} />}
      />
    );
  }

  return (
    <span
      title={resolvedDesc}
      className={`inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-tight' : 'px-2 py-0.5 text-[11px] leading-tight'
      } ${cfg.className}`}
    >
      <Icon className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
      <span>{resolvedLabel}</span>
    </span>
  );
}

function BadgeGlyph({
  badgeId,
  compact,
  iconOnly,
}: {
  badgeId: MemberBadgeId;
  compact: boolean;
  iconOnly?: boolean;
}) {
  const sizeClass = iconOnly
    ? compact
      ? 'w-3 h-3 shrink-0'
      : 'w-4 h-4 shrink-0'
    : compact
      ? 'w-2.5 h-2.5 shrink-0'
      : 'w-3 h-3 shrink-0';
  switch (badgeId) {
    case 'administrateur':
      return <ShieldCheck className={sizeClass} />;
    case 'moderateur':
      return <Shield className={sizeClass} />;
    case 'expert_litteraire':
      return <Award className={sizeClass} />;
    case 'plume_confirmee':
      return <Feather className={sizeClass} />;
    case 'grand_lecteur':
      return <BookOpen className={sizeClass} />;
  }
}

function EngagementGlyph({
  badgeId,
  compact,
  iconOnly,
}: {
  badgeId: EngagementBadgeId;
  compact: boolean;
  iconOnly?: boolean;
}) {
  const sizeClass = iconOnly
    ? compact
      ? 'w-3 h-3 shrink-0'
      : 'w-4 h-4 shrink-0'
    : compact
      ? 'w-2.5 h-2.5 shrink-0'
      : 'w-3 h-3 shrink-0';
  switch (badgeId) {
    case 'contributeur_bienveillant':
      return <Heart className={sizeClass} />;
    case 'romancier_prolifique':
      return <BookOpen className={sizeClass} />;
    case 'plume_reguliere':
      return <Feather className={sizeClass} />;
    case 'voix_des_salons':
      return <Compass className={sizeClass} />;
  }
}

export function ProfileBadgeChip({
  badgeId,
  compact = false,
  iconOnly = false,
  label,
  title,
}: {
  badgeId: MemberBadgeId;
  compact?: boolean;
  iconOnly?: boolean;
  label?: string;
  title?: string;
}) {
  const def = MEMBER_BADGE_MAP[badgeId];
  if (iconOnly) {
    return (
      <InteractiveIconBadge
        label={label ?? def.label}
        description={title ?? def.description}
        toneClass={def.toneClass}
        compact={compact}
        icon={<BadgeGlyph badgeId={badgeId} compact={compact} iconOnly />}
      />
    );
  }

  return (
    <span
      title={title ?? def.description}
      className={`inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-tight' : 'px-2 py-0.5 text-[11px] leading-tight'
      } ${def.toneClass}`}
    >
      <BadgeGlyph badgeId={badgeId} compact={compact} />
      <span>{label ?? def.label}</span>
    </span>
  );
}

export function EngagementBadgeChip({
  badgeId,
  compact = false,
  iconOnly = false,
  label,
  title,
}: {
  badgeId: EngagementBadgeId;
  compact?: boolean;
  iconOnly?: boolean;
  label?: string;
  title?: string;
}) {
  const def = ENGAGEMENT_BADGE_MAP[badgeId];
  if (iconOnly) {
    return (
      <InteractiveIconBadge
        label={label ?? def.label}
        description={title ?? `${def.description} (${def.criteriaLabel})`}
        toneClass={def.toneClass}
        compact={compact}
        icon={<EngagementGlyph badgeId={badgeId} compact={compact} iconOnly />}
      />
    );
  }

  return (
    <span
      title={title ?? `${def.description} (${def.criteriaLabel})`}
      className={`inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-tight' : 'px-2 py-0.5 text-[11px] leading-tight'
      } ${def.toneClass}`}
    >
      <EngagementGlyph badgeId={badgeId} compact={compact} />
      <span>{label ?? def.label}</span>
    </span>
  );
}

interface RoleBadgesRowProps {
  isAdmin?: boolean;
  isOwner?: boolean;
  isModerator?: boolean;
  profileBadges?: MemberBadgeId[];
  engagementBadges?: EngagementBadgeId[];
  compact?: boolean;
  iconOnly?: boolean;
  moderatorLabel?: string;
}

export function RoleBadgesRow({
  isAdmin = false,
  isOwner = false,
  isModerator = false,
  profileBadges,
  engagementBadges,
  compact = false,
  iconOnly = false,
  moderatorLabel,
}: RoleBadgesRowProps) {
  const cleanBadges = sanitizeMemberBadges(profileBadges);
  const showAdmin = isAdmin || cleanBadges.includes('administrateur');
  const showModerator = isModerator || cleanBadges.includes('moderateur');
  const extraBadges = cleanBadges.filter(
    (id) => id !== 'administrateur' && id !== 'moderateur'
  );
  const cleanEngagement = (engagementBadges ?? []).filter((id, idx, arr) => {
    if (arr.indexOf(id) !== idx) return false;
    if (id === 'plume_reguliere' && extraBadges.includes('plume_confirmee')) return false;
    return Boolean(ENGAGEMENT_BADGE_MAP[id]);
  });

  if (
    !showAdmin &&
    !isOwner &&
    !showModerator &&
    extraBadges.length === 0 &&
    cleanEngagement.length === 0
  ) {
    return null;
  }

  return (
    <span className={`inline-flex flex-wrap items-center shrink-0 ${iconOnly ? 'gap-1.5' : 'gap-1'}`}>
      {showAdmin && <RoleBadge role="admin" compact={compact} iconOnly={iconOnly} />}
      {isOwner && <RoleBadge role="owner" compact={compact} iconOnly={iconOnly} />}
      {showModerator && (
        <RoleBadge
          role="moderator"
          compact={compact}
          iconOnly={iconOnly}
          label={isModerator && moderatorLabel ? moderatorLabel : undefined}
          title={
            isModerator && moderatorLabel
              ? `Modérateur · ${moderatorLabel}`
              : 'Modérateur de la communauté'
          }
        />
      )}
      {extraBadges.map((badgeId) => (
        <ProfileBadgeChip
          key={badgeId}
          badgeId={badgeId}
          compact={compact}
          iconOnly={iconOnly}
        />
      ))}
      {cleanEngagement.map((badgeId) => (
        <EngagementBadgeChip
          key={badgeId}
          badgeId={badgeId}
          compact={compact}
          iconOnly={iconOnly}
        />
      ))}
    </span>
  );
}
