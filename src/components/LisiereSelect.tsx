import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';

export interface LisiereSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface LisiereSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: LisiereSelectOption[];
  placeholder?: string;
  sheetTitle?: string;
  ariaLabel?: string;
  disabled?: boolean;
  leadingIcon?: React.ReactNode;
  className?: string;
  menuMinWidth?: number;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

export function LisiereSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Choisir…',
  sheetTitle,
  ariaLabel,
  disabled = false,
  leadingIcon,
  className = '',
  menuMinWidth = 220,
}: LisiereSelectProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const selectedOptionRef = useRef<HTMLButtonElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const updatePopoverPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const gap = 6;
    const edgeMargin = 10;

    const spaceBelow = viewportH - rect.bottom - gap - edgeMargin;
    const spaceAbove = rect.top - gap - edgeMargin;
    const openUpward = spaceBelow < 190 && spaceAbove > spaceBelow;
    const availableSpace = Math.max(140, openUpward ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(300, availableSpace);

    const targetWidth = Math.min(
      viewportW - edgeMargin * 2,
      Math.max(rect.width, menuMinWidth)
    );
    const maxLeft = viewportW - targetWidth - edgeMargin;
    const left = Math.max(edgeMargin, Math.min(rect.left, maxLeft));

    const top = openUpward
      ? Math.max(edgeMargin, rect.top - gap - maxHeight)
      : Math.min(viewportH - edgeMargin - 100, rect.bottom + gap);

    setPopoverCoords({
      top,
      left,
      width: targetWidth,
      maxHeight,
      openUpward,
    });
  }, [menuMinWidth]);

  useEffect(() => {
    if (!open) return;

    if (!isMobile) {
      updatePopoverPosition();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onResizeOrScroll = (e: Event) => {
      if (!isMobile) {
        if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
          return;
        }
        updatePopoverPosition();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open, isMobile, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      selectedOptionRef.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const handleSelect = (opt: LisiereSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const resolvedTitle = sheetTitle || ariaLabel || placeholder;

  const overlayContent =
    open && typeof document !== 'undefined'
      ? createPortal(
          isMobile ? (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={resolvedTitle}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="fixed inset-0 z-[120] bg-stone-950/35 dark:bg-black/65 backdrop-blur-sm flex items-end justify-center lisiere-peek-backdrop-enter"
            >
              <div
                ref={menuRef}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[75dvh] rounded-t-[26px] border-t border-stone-200/85 dark:border-white/[0.11] bg-[#FAF8F5] dark:bg-[#10131C] text-stone-900 dark:text-slate-100 shadow-[0_-20px_50px_-14px_rgba(0,0,0,0.3)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] lisiere-peek-bubble-enter"
              >
                <div
                  aria-hidden="true"
                  className="w-10 h-1 rounded-full bg-stone-300 dark:bg-white/20 mx-auto mt-2.5 mb-1 shrink-0"
                />
                <div className="px-5 py-3 border-b border-stone-200/70 dark:border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-[0.16em] text-stone-400 dark:text-slate-500">
                      Sélection
                    </p>
                    <p className="font-display text-base font-medium text-stone-950 dark:text-white truncate">
                      {resolvedTitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Fermer la sélection"
                    className="w-9 h-9 rounded-full text-stone-500 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div
                  role="listbox"
                  aria-label={resolvedTitle}
                  className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-1"
                >
                  {options.map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        ref={isSelected ? selectedOptionRef : undefined}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between gap-3 transition-colors disabled:opacity-45 ${
                          isSelected
                            ? 'bg-stone-900/[0.06] dark:bg-white/[0.09] text-stone-950 dark:text-white font-medium'
                            : 'text-stone-700 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="block text-sm leading-snug">{opt.label}</span>
                          {opt.description && (
                            <span className="block text-[11px] text-stone-500 dark:text-slate-400 mt-0.5 leading-snug">
                              {opt.description}
                            </span>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="w-4 h-4 text-stone-900 dark:text-sky-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="fixed inset-0 z-[120]"
            >
              {popoverCoords && (
                <div
                  ref={menuRef}
                  role="listbox"
                  aria-label={resolvedTitle}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    top: `${popoverCoords.top}px`,
                    left: `${popoverCoords.left}px`,
                    width: `${popoverCoords.width}px`,
                    maxHeight: `${popoverCoords.maxHeight}px`,
                  }}
                  className="fixed overflow-y-auto rounded-2xl border border-stone-200/85 dark:border-white/[0.11] bg-[#FAF8F5]/98 dark:bg-[#131724]/98 backdrop-blur-xl shadow-[0_18px_48px_-14px_rgba(28,25,23,0.24)] dark:shadow-[0_22px_54px_-14px_rgba(0,0,0,0.75)] p-1.5 space-y-0.5 lisiere-panel-reveal"
                >
                  {options.map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        ref={isSelected ? selectedOptionRef : undefined}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        className={`w-full min-h-[36px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 text-xs sm:text-sm transition-colors disabled:opacity-45 ${
                          isSelected
                            ? 'bg-stone-900/[0.06] dark:bg-white/[0.09] text-stone-950 dark:text-white font-medium'
                            : 'text-stone-700 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="block truncate">{opt.label}</span>
                          {opt.description && (
                            <span className="block text-[11px] text-stone-500 dark:text-slate-400 truncate mt-0.5">
                              {opt.description}
                            </span>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-stone-900 dark:text-sky-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ),
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
          className ||
          'w-full min-h-[40px] px-3.5 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-sm text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25 focus:outline-none focus:border-stone-500 dark:focus:border-white/30'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 flex-1">
          {leadingIcon && <span className="shrink-0">{leadingIcon}</span>}
          <span
            className={`truncate ${
              !selectedOption || selectedOption.value === '' ? 'opacity-75' : ''
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-60 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {overlayContent}
    </>
  );
}
