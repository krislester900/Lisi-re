import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { STORY_THEMES } from '../lib/themes';
import { StoryThemeId } from '../types/story';
import { SalonEmblem } from './SalonEmblem';

interface SalonCarouselShowcaseProps {
  storyCountsBySalon: Record<StoryThemeId, number>;
  salonImgFailedMap: Record<string, boolean>;
  onSalonImgError: (salonId: StoryThemeId) => void;
  onEnterSalon: (salonId: StoryThemeId) => void;
  onWriteInSalon: (salonId: StoryThemeId, prompt: string, starter: string) => void;
}

export function SalonCarouselShowcase({
  storyCountsBySalon,
  salonImgFailedMap,
  onSalonImgError,
  onEnterSalon,
  onWriteInSalon,
}: SalonCarouselShowcaseProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [paused, setPaused] = useState(false);

  const selectIndex = useCallback(
    (nextIndex: number, dir?: 'next' | 'prev') => {
      const normalized =
        ((nextIndex % STORY_THEMES.length) + STORY_THEMES.length) %
        STORY_THEMES.length;
      setDirection(dir ?? (normalized < activeIndex ? 'prev' : 'next'));
      setActiveIndex(normalized);
    },
    [activeIndex]
  );

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setDirection('next');
      setActiveIndex((prev) => (prev + 1) % STORY_THEMES.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [paused, activeIndex]);

  const salon = STORY_THEMES[activeIndex] ?? STORY_THEMES[0];
  const count = storyCountsBySalon[salon.id] ?? 0;
  const imgFailed = Boolean(salonImgFailedMap[salon.id]);

  return (
    <div
      className="space-y-4"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Active Floating Slide Stage */}
      <div className="relative rounded-3xl overflow-hidden border border-stone-200/70 dark:border-white/[0.08] bg-white/60 dark:bg-[#0E111A]/80 backdrop-blur-xl shadow-[0_22px_54px_-22px_rgba(17,24,39,0.16)] dark:shadow-[0_26px_60px_-20px_rgba(0,0,0,0.72)]">
        {/* Ambient gradient glow matching the active salon */}
        <div
          aria-hidden="true"
          style={{
            background: `radial-gradient(circle at 22% 30%, ${salon.palette.softBg} 0%, transparent 65%)`,
          }}
          className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-20 transition-opacity duration-500"
        />

        <div
          key={salon.id}
          className={`relative grid grid-cols-1 md:grid-cols-12 items-stretch ${
            direction === 'prev' ? 'lisiere-slide-enter-reverse' : 'lisiere-slide-enter'
          }`}
        >
          {/* Visual column with soft edge fade */}
          <button
            type="button"
            onClick={() => onEnterSalon(salon.id)}
            aria-label={`Entrer dans ${salon.salonName}`}
            className="relative md:col-span-6 aspect-[16/10] md:aspect-auto md:min-h-[300px] overflow-hidden text-left group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-400"
            style={{
              backgroundColor:
                salon.imageFit === 'contain' ? '#FFFFFF' : salon.palette.softBg,
            }}
          >
            {!imgFailed ? (
              <img
                src={salon.imageUrl}
                alt={salon.imageAlt}
                referrerPolicy="no-referrer"
                onError={() => onSalonImgError(salon.id)}
                style={{
                  objectPosition: salon.imagePosition ?? 'center',
                }}
                className={`w-full h-full transition-transform duration-500 group-hover:scale-[1.03] ${
                  salon.imageFit === 'contain' ? 'object-contain p-5' : 'object-cover'
                }`}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center dark:bg-[#0D1017]">
                <SalonEmblem
                  type={salon.emblem}
                  color={salon.palette.textAccent}
                  className="w-10 h-10 mb-2"
                />
                <p className="font-display text-lg text-stone-800 dark:text-slate-200">
                  {salon.salonName}
                </p>
              </div>
            )}

            {/* Soft edge gradients blending artwork smoothly into floating glass panel */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#FAF8F5]/85 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-[#FAF8F5]/90 dark:from-[#0E111A]/90 dark:md:from-transparent dark:md:to-[#0E111A]/95"
            />
          </button>

          {/* Floating glass text & actions column */}
          <div className="relative md:col-span-6 p-5 sm:p-7 flex flex-col justify-between gap-5 bg-[#FAF8F5]/75 dark:bg-[#0E111A]/80 backdrop-blur-xl">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                  Salon {salon.romanIndex} / VI ·{' '}
                  {count === 0
                    ? 'Prêt à ouvrir'
                    : `${count} récit${count > 1 ? 's' : ''}`}
                </p>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => selectIndex(activeIndex - 1, 'prev')}
                    aria-label="Salon précédent"
                    className="w-8 h-8 rounded-full border border-stone-200/75 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-stone-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1] inline-flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => selectIndex(activeIndex + 1, 'next')}
                    aria-label="Salon suivant"
                    className="w-8 h-8 rounded-full border border-stone-200/75 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-stone-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1] inline-flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-2xl sm:text-3xl font-medium text-stone-950 dark:text-white leading-tight">
                    <button
                      type="button"
                      onClick={() => onEnterSalon(salon.id)}
                      className="text-left hover:underline focus-visible:outline-none"
                    >
                      {salon.salonName}
                    </button>
                  </h3>
                  <p
                    style={{ color: salon.palette.textAccent }}
                    className="text-xs font-medium mt-1 dark:brightness-125"
                  >
                    {salon.atmosphere}
                  </p>
                </div>

                <SalonEmblem
                  type={salon.emblem}
                  color={salon.palette.textAccent}
                  className="w-6 h-6 shrink-0 mt-1"
                />
              </div>

              <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                {salon.description}
              </p>

              <p className="text-xs italic text-stone-500 dark:text-slate-400 border-l-2 border-stone-300/80 dark:border-white/15 pl-3">
                « {salon.promptQuestion} »
              </p>
            </div>

            <div className="pt-3 border-t border-stone-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onEnterSalon(salon.id)}
                className="min-h-[38px] px-4 py-1.5 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-950 text-xs font-medium hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
              >
                <span>Entrer dans le salon</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onWriteInSalon(
                    salon.id,
                    salon.promptQuestion,
                    `${salon.starterSentence} `
                  )
                }
                className="min-h-[38px] px-4 py-1.5 rounded-full text-xs font-medium text-stone-800 dark:text-slate-200 bg-white/80 dark:bg-white/[0.06] border border-stone-200/80 dark:border-white/[0.1] hover:border-stone-400 dark:hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
              >
                Y écrire
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Compact single-row horizontal selector strip to jump directly to any of the 6 salons */}
      <div
        role="tablist"
        aria-label="Choisir un des six salons"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {STORY_THEMES.map((item, idx) => {
          const selected = idx === activeIndex;
          const itemCount = storyCountsBySalon[item.id] ?? 0;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectIndex(idx)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full border text-xs transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
                selected
                  ? 'border-stone-900/20 dark:border-white/25 bg-white/95 dark:bg-white/[0.10] text-stone-950 dark:text-white font-semibold shadow-xs backdrop-blur-md'
                  : 'border-stone-200/75 dark:border-white/[0.06] bg-white/50 dark:bg-white/[0.02] text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:border-stone-300 dark:hover:border-white/15'
              }`}
            >
              <span className="font-mono text-[10px] opacity-70">{item.romanIndex}</span>
              <span>{item.salonName.replace(/^Salon\s+[IVX]+\s*·\s*/i, '')}</span>
              {itemCount > 0 && (
                <span className="text-[10px] opacity-65 tabular-nums">{itemCount}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
