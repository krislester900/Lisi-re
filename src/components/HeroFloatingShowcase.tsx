import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Feather,
} from 'lucide-react';
import { HeroFigureVideo } from './HeroFigureVideo';

export type HeroShowcaseActionId =
  | 'salons'
  | 'pelemele'
  | 'palmares'
  | 'passerelles'
  | 'composer';

interface HeroIntroSlide {
  id: string;
  kicker: string;
  title: string;
  description: string;
  ctaLabel: string;
  actionId: HeroShowcaseActionId;
  gradientAccent: string;
}

const INTRO_SLIDE_INTERVAL_MS = 3000;

const HERO_INTRO_SLIDES: readonly HeroIntroSlide[] = [
  {
    id: 'lisiere-intro',
    kicker: 'Maison d’édition participative',
    title: 'Créer des histoires qui relient ceux qui peinent parfois à se parler.',
    description:
      'Un lieu calme pour écrire, lire entre les lignes et tisser des échanges humains au fil des salons.',
    ctaLabel: 'Explorer les salons',
    actionId: 'salons',
    gradientAccent:
      'from-amber-200/40 via-stone-100/15 to-sky-200/35 dark:from-amber-500/20 dark:via-slate-900/10 dark:to-sky-500/20',
  },
  {
    id: 'salons-themes',
    kicker: 'Six salons thématiques',
    title: 'Chaque atmosphère pose une question sur la table.',
    description:
      'Naviguez par thème ou ouvrez votre propre cercle communautaire, public ou sur demande.',
    ctaLabel: 'Visiter les salons',
    actionId: 'salons',
    gradientAccent:
      'from-sky-200/40 via-stone-100/15 to-indigo-200/30 dark:from-sky-500/20 dark:via-slate-900/10 dark:to-indigo-500/20',
  },
  {
    id: 'confessions-libres',
    kicker: 'Confessions & anonymat',
    title: 'Écrire à cœur ouvert, sous votre plume ou anonymement.',
    description:
      'Déposez vos récits dans Pêle-mêle et choisissez librement d’ouvrir ou couper les commentaires.',
    ctaLabel: 'Lire pêle-mêle',
    actionId: 'pelemele',
    gradientAccent:
      'from-rose-200/35 via-stone-100/15 to-amber-200/30 dark:from-rose-500/15 dark:via-slate-900/10 dark:to-amber-500/15',
  },
  {
    id: 'romans-musique',
    kicker: 'Romans & bande-son',
    title: 'Des chapitres accompagnés en musique pour lire au calme.',
    description:
      'Associez une ambiance sonore à vos écrits et laissez la lecture dérouler sans distraction.',
    ctaLabel: 'Voir le palmarès',
    actionId: 'palmares',
    gradientAccent:
      'from-indigo-200/35 via-stone-100/15 to-sky-200/35 dark:from-indigo-500/20 dark:via-slate-900/10 dark:to-sky-500/20',
  },
  {
    id: 'passerelles-alertes',
    kicker: 'Passerelles & notifications',
    title: 'Prolongez une lecture par une vraie conversation privée.',
    description:
      'Activez les notifications pour recevoir vos messages, annonces et correctifs en direct.',
    ctaLabel: 'Ouvrir les passerelles',
    actionId: 'passerelles',
    gradientAccent:
      'from-emerald-200/35 via-stone-100/15 to-sky-200/35 dark:from-emerald-500/15 dark:via-slate-900/10 dark:to-sky-500/20',
  },
];

interface HeroFloatingShowcaseProps {
  videoSrc: string;
  introActive: boolean;
  videoFailed: boolean;
  salonsCount: number;
  storiesCount: number;
  exchangesLabel: string;
  onVideoError: () => void;
  onOpenComposer: () => void;
  onOpenPeleMele: () => void;
  onAction: (actionId: HeroShowcaseActionId) => void;
}

export function HeroFloatingShowcase({
  videoSrc,
  introActive,
  videoFailed,
  salonsCount,
  storiesCount,
  exchangesLabel,
  onVideoError,
  onOpenComposer,
  onOpenPeleMele,
  onAction,
}: HeroFloatingShowcaseProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [paused, setPaused] = useState(false);

  const goTo = useCallback(
    (nextIndex: number, dir?: 'next' | 'prev') => {
      const normalized =
        ((nextIndex % HERO_INTRO_SLIDES.length) + HERO_INTRO_SLIDES.length) %
        HERO_INTRO_SLIDES.length;
      setDirection(dir ?? (normalized < activeIndex ? 'prev' : 'next'));
      setActiveIndex(normalized);
    },
    [activeIndex]
  );

  useEffect(() => {
    if (paused || introActive) return;
    const timer = window.setInterval(() => {
      setDirection('next');
      setActiveIndex((prev) => (prev + 1) % HERO_INTRO_SLIDES.length);
    }, INTRO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused, introActive, activeIndex]);

  const activeSlide = HERO_INTRO_SLIDES[activeIndex] ?? HERO_INTRO_SLIDES[0];

  return (
    <section
      aria-label="Présentation de Lisière"
      className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center"
    >
      {/* Top / Left Column: Floating Glass Intro Slides replacing static primary text */}
      <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
        <div
          className="relative"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          {/* Ambient gradient halo behind the intro glass stage */}
          <div
            aria-hidden="true"
            className={`pointer-events-none -inset-3 sm:-inset-5 absolute rounded-[2rem] bg-gradient-to-tr ${activeSlide.gradientAccent} blur-2xl transition-colors duration-700 lisiere-float-glow`}
          />

          <div className="relative rounded-3xl border border-white/80 dark:border-white/[0.11] bg-[#FAF8F5]/78 dark:bg-[#0D1018]/80 backdrop-blur-xl shadow-[0_20px_48px_-18px_rgba(17,24,39,0.14)] dark:shadow-[0_24px_54px_-16px_rgba(0,0,0,0.72)] p-5 sm:p-7 space-y-4">
            {/* Slide header row: kicker + prev/next */}
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] uppercase tracking-widest font-medium text-stone-500 dark:text-slate-400 tabular-nums">
                0{activeIndex + 1} / 0{HERO_INTRO_SLIDES.length} · {activeSlide.kicker}
              </p>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => goTo(activeIndex - 1, 'prev')}
                  aria-label="Slide d’introduction précédente"
                  className="w-7 h-7 rounded-full border border-stone-200/75 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-stone-600 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white inline-flex items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => goTo(activeIndex + 1, 'next')}
                  aria-label="Slide d’introduction suivante"
                  className="w-7 h-7 rounded-full border border-stone-200/75 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-stone-600 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white inline-flex items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Animated Intro Slide Copy */}
            <div
              key={activeSlide.id}
              className={`min-h-[150px] sm:min-h-[178px] flex flex-col justify-center space-y-3 ${
                direction === 'prev'
                  ? 'lisiere-slide-enter-reverse'
                  : 'lisiere-slide-enter'
              }`}
            >
              <h1
                className="font-display text-2xl sm:text-4xl font-medium text-stone-950 dark:text-white leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                {activeSlide.title}
              </h1>
              <p className="text-sm sm:text-base text-stone-600 dark:text-slate-300 leading-relaxed">
                {activeSlide.description}
              </p>
            </div>

            {/* Footer controls inside floating intro card: slide indicators + direct link */}
            <div className="pt-3 border-t border-stone-200/70 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div
                className="flex items-center gap-1.5"
                role="tablist"
                aria-label="Slides d’introduction de Lisière"
              >
                {HERO_INTRO_SLIDES.map((slide, idx) => {
                  const isCurrent = idx === activeIndex;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      aria-label={`Slide ${idx + 1} : ${slide.kicker}`}
                      onClick={() => goTo(idx)}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        isCurrent
                          ? 'w-7 bg-stone-900 dark:bg-white'
                          : 'w-2 bg-stone-300 dark:bg-white/25 hover:bg-stone-400 dark:hover:bg-white/45'
                      }`}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onAction(activeSlide.actionId)}
                className="text-xs font-semibold text-stone-900 dark:text-white hover:opacity-75 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity"
              >
                <span>{activeSlide.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Primary Actions + Subtle Live Count */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenComposer}
              className="min-h-[44px] px-6 py-2.5 text-sm font-medium text-white dark:text-stone-950 bg-stone-900 dark:bg-white rounded-full hover:opacity-90 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Feather className="w-4 h-4" />
              <span>Partager une histoire</span>
            </button>
            <button
              type="button"
              onClick={onOpenPeleMele}
              className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-stone-800 dark:text-slate-200 bg-white/80 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Compass className="w-4 h-4" />
              <span>Histoires pêle-mêle</span>
            </button>
          </div>

          <p className="text-sm text-stone-500 dark:text-slate-400">
            {salonsCount} salons · {storiesCount} récits · {exchangesLabel}
          </p>
        </div>
      </div>

      {/* Visual Column: Floating Gradient-Feathered Illustration Video */}
      <div className="lg:col-span-6 relative flex flex-col justify-center">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-4 sm:-inset-6 rounded-[2.5rem] bg-gradient-to-tr ${activeSlide.gradientAccent} blur-2xl transition-colors duration-700 lisiere-float-glow`}
        />

        <div className="relative w-full">
          {!videoFailed ? (
            <HeroFigureVideo
              src={videoSrc}
              introActive={introActive}
              onError={onVideoError}
              variant="floating"
              mutePosition="bottom-right"
            />
          ) : (
            <div className="relative w-full aspect-[702/360] rounded-3xl bg-gradient-to-br from-[#F3EFE8] via-[#FAF8F5] to-[#ECE7DF] dark:from-[#121622] dark:via-[#0D1017] dark:to-[#141A29] flex flex-col items-center justify-center p-8 text-center">
              <BookOpen className="w-8 h-8 text-stone-500 dark:text-slate-400 mb-3" />
              <p className="font-display text-lg text-stone-800 dark:text-slate-200">
                La table calme de la page écrite
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
