import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export type AppModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';

const SIZE_CLASS_MAP: Record<AppModalSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
  '3xl': 'sm:max-w-3xl',
  '4xl': 'sm:max-w-4xl',
};

interface AppModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  kicker?: React.ReactNode;
  subtitle?: React.ReactNode;
  iconSlot?: React.ReactNode;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  size?: AppModalSize;
  zIndexClass?: string;
  disableClose?: boolean;
  closeLabel?: string;
  titleId?: string;
  ariaLabel?: string;
  fullHeightOnMobile?: boolean;
  canvasClassName?: string;
  canvasStyle?: React.CSSProperties;
  headerClassName?: string;
  headerStyle?: React.CSSProperties;
  bodyClassName?: string;
  footerClassName?: string;
  footerStyle?: React.CSSProperties;
  kickerClassName?: string;
  titleClassName?: string;
  subtitleClassName?: string;
  closeButtonClassName?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  bodyRef?: React.RefObject<HTMLDivElement | null>;
}

export function AppModal({
  open,
  onClose,
  title,
  kicker,
  subtitle,
  iconSlot,
  headerExtra,
  footer,
  children,
  size = 'lg',
  zIndexClass = 'z-50',
  disableClose = false,
  closeLabel = 'Fermer la fenêtre',
  titleId,
  ariaLabel,
  fullHeightOnMobile = false,
  canvasClassName = 'bg-[#FBF9F5] dark:bg-[#171412] text-stone-900 dark:text-stone-100 border-stone-200 dark:border-stone-800',
  canvasStyle,
  headerClassName = 'bg-white dark:bg-[#141210] border-stone-200 dark:border-stone-800',
  headerStyle,
  bodyClassName = 'px-5 sm:px-6 py-5 space-y-5',
  footerClassName = 'bg-white dark:bg-[#141210] border-stone-200 dark:border-stone-800',
  footerStyle,
  kickerClassName = 'text-stone-500 dark:text-stone-400',
  titleClassName = 'text-stone-900 dark:text-stone-100',
  subtitleClassName = 'text-stone-500 dark:text-stone-400',
  closeButtonClassName = 'border-stone-200/90 dark:border-stone-700/90 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800',
  asForm = false,
  onSubmit,
  bodyRef,
}: AppModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, disableClose, onClose]);

  if (!open) return null;

  const sizeClass = SIZE_CLASS_MAP[size] ?? SIZE_CLASS_MAP.lg;
  const containerRadiusHeight = fullHeightOnMobile
    ? 'h-[100dvh] sm:h-auto sm:max-h-[90vh] rounded-none sm:rounded-2xl border-0 sm:border'
    : 'max-h-[92dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl border';

  const innerContent = (
    <>
      <header
        style={headerStyle}
        className={`shrink-0 border-b px-5 sm:px-6 pt-2.5 sm:pt-4 pb-3.5 space-y-3 transition-colors duration-200 ${
          fullHeightOnMobile ? 'pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4' : ''
        } ${headerClassName}`}
      >
        {!fullHeightOnMobile && (
          <div
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-current opacity-20 mx-auto sm:hidden"
          />
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {iconSlot && <div className="shrink-0 mt-0.5">{iconSlot}</div>}
            <div className="min-w-0 flex-1 space-y-0.5">
              {kicker && (
                <p
                  className={`text-[11px] uppercase tracking-widest font-medium leading-tight ${kickerClassName}`}
                >
                  {kicker}
                </p>
              )}
              <h2
                id={titleId}
                className={`font-display text-lg sm:text-xl font-medium leading-snug ${titleClassName}`}
              >
                {title}
              </h2>
              {subtitle && (
                <p className={`text-xs leading-relaxed ${subtitleClassName}`}>{subtitle}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={disableClose}
            onClick={onClose}
            aria-label={closeLabel}
            className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors disabled:opacity-45 shrink-0 ${closeButtonClassName}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {headerExtra}
      </header>

      <div
        ref={bodyRef}
        className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName} ${
          !footer ? 'pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6' : ''
        }`}
      >
        {children}
      </div>

      {footer && (
        <footer
          style={footerStyle}
          className={`shrink-0 border-t px-5 sm:px-6 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] sm:py-3.5 transition-colors duration-200 ${footerClassName}`}
        >
          {footer}
        </footer>
      )}
    </>
  );

  const shellClass = `w-full ${sizeClass} ${containerRadiusHeight} shadow-2xl overflow-hidden flex flex-col transition-colors duration-200 ${canvasClassName}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-label={!titleId ? ariaLabel : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !disableClose) {
          onClose();
        }
      }}
      className={`fixed inset-0 ${zIndexClass} bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto`}
    >
      {asForm ? (
        <form onSubmit={onSubmit} style={canvasStyle} className={shellClass}>
          {innerContent}
        </form>
      ) : (
        <div style={canvasStyle} className={shellClass}>
          {innerContent}
        </div>
      )}
    </div>
  );
}
