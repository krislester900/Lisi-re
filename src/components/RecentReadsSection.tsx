import { useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp, History, Trash2, X } from 'lucide-react';
import {
  clearRecentReads,
  RECENT_READS_LIMIT,
  RecentReadEntry,
  removeRecentRead,
} from '../lib/recentReads';
import { formatFrenchDate, THEME_MAP } from '../lib/themes';
import { StoryFormatKicker } from './StoryFormatKicker';

interface RecentReadsSectionProps {
  userId?: string | null;
  entries: RecentReadEntry[];
  onOpenStory: (storyId: string) => void;
  title?: string;
  privacyNote?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

function formatReadRecency(timestampMs: number): string {
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSeconds < 60) return 'À l’instant';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `Il y a ${diffMinutes} min`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Il y a ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hier';
  if (diffDays < 7) return `Il y a ${diffDays} j`;
  return formatFrenchDate(new Date(timestampMs));
}

export function RecentReadsSection({
  userId,
  entries,
  onOpenStory,
  title = 'Derniers lus',
  privacyNote,
  collapsible = false,
  defaultCollapsed = false,
}: RecentReadsSectionProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  const visibleEntries = entries.slice(0, RECENT_READS_LIMIT);

  return (
    <section
      aria-label={title}
      className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 border-b border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#1B365D] dark:text-sky-300 shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-medium text-stone-900 dark:text-stone-100">
              {title}
            </h2>
            <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              {visibleEntries.length}/{RECENT_READS_LIMIT}
            </span>
          </div>
          {privacyNote && (
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              {privacyNote}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {visibleEntries.length > 0 && (
            <button
              type="button"
              onClick={() => clearRecentReads(userId)}
              className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Effacer</span>
            </button>
          )}

          {collapsible && (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:border-stone-400 dark:hover:border-stone-500 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <span>{collapsed ? 'Afficher' : 'Réduire'}</span>
              {collapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <>
          {visibleEntries.length === 0 ? (
            <div className="px-4 sm:px-5 py-5 text-sm text-stone-500 dark:text-stone-400">
              Aucun récit consulté pour le moment. Les 5 dernières histoires que vous ouvrez apparaîtront ici.
            </div>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {visibleEntries.map((entry, idx) => {
                const salonInfo = THEME_MAP[entry.theme];
                const originLabel =
                  entry.customSalonName ||
                  (entry.storyScope === 'pelemele' && !entry.customSalonId
                    ? 'Hors salon · Pêle-mêle'
                    : salonInfo?.salonName || 'Salon');

                return (
                  <li
                    key={entry.storyId}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FBF9F5]/80 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenStory(entry.storyId)}
                      className="min-w-0 flex-1 text-left group space-y-1 focus-visible:outline-2 focus-visible:outline-[#1B365D] dark:focus-visible:outline-sky-400 rounded"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                        <span className="font-mono tabular-nums text-stone-400 dark:text-stone-500">
                          0{idx + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <StoryFormatKicker
                          story={{
                            storyFormat: entry.storyFormat,
                            novelGenre: entry.novelGenre,
                          }}
                          showDetails={false}
                        />
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[180px] sm:max-w-none text-stone-700 dark:text-stone-300">
                          {originLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {entry.isAnonymous ? 'Auteur anonyme' : entry.authorName}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-3">
                        <p className="font-display text-base sm:text-lg font-medium text-stone-900 dark:text-stone-100 group-hover:text-[#1B365D] dark:group-hover:text-sky-300 transition-colors truncate">
                          {entry.title}
                        </p>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap shrink-0 hidden sm:inline">
                          {entry.readingMinutes} min · {formatReadRecency(entry.readAt)}
                        </span>
                      </div>

                      <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums sm:hidden">
                        {entry.readingMinutes} min · {formatReadRecency(entry.readAt)}
                      </p>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenStory(entry.storyId)}
                        className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:bg-[#F3F6FA] dark:hover:bg-stone-800 rounded-md inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <span>Relire</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecentRead(userId, entry.storyId)}
                        aria-label={`Retirer ${entry.title} des derniers lus`}
                        title="Retirer de la liste"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-md transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
