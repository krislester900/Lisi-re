import React, { useEffect, useState } from 'react';
import { Download, Image as ImageIcon } from 'lucide-react';
import {
  downloadQuoteCardPng,
  QUOTE_CARD_THEMES,
  QuoteCardThemeId,
  renderQuoteCardDataUrl,
} from '../lib/quoteCardCanvas';
import { AppModal } from './AppModal';

export interface QuoteCardDraft {
  quoteText: string;
  storyTitle: string;
  authorDisplayName: string;
}

interface QuoteCardModalProps {
  draft: QuoteCardDraft | null;
  onClose: () => void;
}

export function QuoteCardModal({ draft, onClose }: QuoteCardModalProps) {
  const [theme, setTheme] = useState<QuoteCardThemeId>('paper');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) {
      setPreviewUrl('');
      setRenderError(null);
      return;
    }
    try {
      const url = renderQuoteCardDataUrl({
        quoteText: draft.quoteText,
        storyTitle: draft.storyTitle,
        authorDisplayName: draft.authorDisplayName,
        theme,
      });
      setPreviewUrl(url);
      setRenderError(null);
    } catch (err) {
      setRenderError(
        err instanceof Error
          ? err.message
          : 'Impossible de générer la carte de citation pour le moment.'
      );
    }
  }, [draft, theme]);

  if (!draft) return null;

  return (
    <AppModal
      open={Boolean(draft)}
      onClose={onClose}
      size="md"
      zIndexClass="z-[85]"
      titleId="quote-card-modal-title"
      kicker="Collection littéraire"
      title="Carte de citation illustrée"
      subtitle="Choisissez un fond et téléchargez cette citation prête à partager."
      iconSlot={
        <div className="w-10 h-10 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white flex items-center justify-center shadow-sm">
          <ImageIcon className="w-5 h-5" />
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-stone-500"
          >
            Fermer
          </button>
          <button
            type="button"
            onClick={() =>
              downloadQuoteCardPng({
                quoteText: draft.quoteText,
                storyTitle: draft.storyTitle,
                authorDisplayName: draft.authorDisplayName,
                theme,
              })
            }
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white hover:bg-[#132744] dark:hover:bg-sky-600 text-xs font-semibold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Télécharger en PNG</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Style de carte">
          {(Object.keys(QUOTE_CARD_THEMES) as QuoteCardThemeId[]).map((id) => {
            const t = QUOTE_CARD_THEMES[id];
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                  active
                    ? 'border-[#1B365D] dark:border-sky-400 bg-[#1B365D] dark:bg-sky-700 text-white'
                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-stone-400'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-full border border-stone-400/50"
                  style={{ backgroundColor: t.background }}
                />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {renderError ? (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {renderError}
          </p>
        ) : previewUrl ? (
          <div className="rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-stone-950">
            <img
              src={previewUrl}
              alt={`Carte illustrée : ${draft.quoteText.slice(0, 60)}`}
              className="w-full h-auto block"
            />
          </div>
        ) : null}
      </div>
    </AppModal>
  );
}
