import React from 'react';
import { ArrowRight, BookOpen, Feather } from 'lucide-react';
import { isStoryCompliantForPublicFeed } from '../lib/contentRegulation';
import { extractSharedStoryIdFromText } from '../lib/storyShare';
import { Story } from '../types/story';

interface SharedStoryPreviewCardProps {
  content: string;
  stories: Story[];
  onReadStory?: (story: Story) => void;
  onOpenStoryById?: (storyId: string) => void;
  isMineBubble?: boolean;
}

export function SharedStoryPreviewCard({
  content,
  stories,
  onReadStory,
  onOpenStoryById,
  isMineBubble = false,
}: SharedStoryPreviewCardProps) {
  const storyId = extractSharedStoryIdFromText(content);
  if (!storyId) return null;

  const matchedStory = stories.find((s) => s.storyId === storyId) ?? null;
  const canPreviewDetails = Boolean(
    matchedStory &&
      matchedStory.visibility === 'public' &&
      matchedStory.customSalonVisibility !== 'private' &&
      isStoryCompliantForPublicFeed(matchedStory)
  );

  const handleOpen = () => {
    if (matchedStory && onReadStory) {
      onReadStory(matchedStory);
    } else if (onOpenStoryById) {
      onOpenStoryById(storyId);
    }
  };

  if (!onReadStory && !onOpenStoryById) return null;

  return (
    <button
      type="button"
      onClick={handleOpen}
      className={`mt-2.5 w-full text-left rounded-xl border p-3 transition-colors block group ${
        isMineBubble
          ? 'bg-white/[0.08] border-white/[0.14] hover:bg-white/[0.14] text-inherit'
          : 'bg-[#FAF8F5] dark:bg-white/[0.04] border-stone-200/80 dark:border-white/[0.08] hover:border-stone-400 dark:hover:border-white/25 text-stone-900 dark:text-slate-100'
      }`}
    >
      {canPreviewDetails && matchedStory ? (
        <div className="space-y-1.5">
          <div
            className={`flex items-center justify-between gap-2 text-[11px] ${
              isMineBubble ? 'text-white/75 dark:text-slate-300' : 'text-stone-500 dark:text-slate-400'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              {matchedStory.storyFormat === 'roman' ? (
                <BookOpen className="w-3 h-3 shrink-0" />
              ) : (
                <Feather className="w-3 h-3 shrink-0" />
              )}
              <span>{matchedStory.storyFormat === 'roman' ? 'Roman' : 'Confession'}</span>
            </span>
            <span className="tabular-nums">{matchedStory.readingMinutes} min</span>
          </div>

          <p className="font-display text-sm sm:text-base font-medium leading-snug line-clamp-2">
            {matchedStory.title}
          </p>

          <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
            <span
              className={`truncate ${
                isMineBubble ? 'text-white/70 dark:text-slate-400' : 'text-stone-500 dark:text-slate-400'
              }`}
            >
              {matchedStory.isAnonymous ? 'Auteur anonyme' : `Par ${matchedStory.authorName}`}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-medium shrink-0 group-hover:underline ${
                isMineBubble ? 'text-white dark:text-slate-100' : 'text-stone-900 dark:text-white'
              }`}
            >
              <span>Lire</span>
              <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p
              className={`text-[11px] uppercase tracking-wider font-medium ${
                isMineBubble ? 'text-white/70 dark:text-slate-400' : 'text-stone-500 dark:text-slate-400'
              }`}
            >
              Récit Lisière partagé
            </p>
            <p className="font-display text-sm font-medium truncate">
              Ouvrir l’histoire dans l’application
            </p>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 opacity-80" />
        </div>
      )}
    </button>
  );
}
