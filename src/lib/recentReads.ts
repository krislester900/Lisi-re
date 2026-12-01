import { useEffect, useState } from 'react';
import { THEME_MAP } from './themes';
import {
  NovelGenre,
  Story,
  StoryFormat,
  StoryScope,
  StoryThemeId,
} from '../types/story';

export const RECENT_READS_LIMIT = 5;
const STORAGE_KEY_PREFIX = 'lisiere_recent_reads_v1:';
const RECENT_READS_EVENT = 'lisiere:recent-reads-updated';

export interface RecentReadEntry {
  storyId: string;
  title: string;
  storyFormat: StoryFormat;
  novelGenre?: NovelGenre;
  theme: StoryThemeId;
  storyScope?: StoryScope;
  customSalonId?: string;
  customSalonName?: string;
  authorId: string;
  authorName: string;
  isAnonymous?: boolean;
  readingMinutes: number;
  readAt: number;
}

function getStorageKey(userId?: string | null): string {
  const scope = userId && userId.trim().length > 0 ? userId.trim() : 'guest';
  return `${STORAGE_KEY_PREFIX}${scope}`;
}

function isValidThemeId(value: unknown): value is StoryThemeId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(THEME_MAP, value);
}

function isValidEntry(raw: unknown): raw is RecentReadEntry {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  return (
    typeof candidate.storyId === 'string' &&
    candidate.storyId.trim().length > 0 &&
    typeof candidate.title === 'string' &&
    candidate.title.trim().length > 0 &&
    (candidate.storyFormat === 'confession' || candidate.storyFormat === 'roman') &&
    typeof candidate.readAt === 'number' &&
    Number.isFinite(candidate.readAt) &&
    candidate.readAt > 0
  );
}

function normalizeEntry(raw: RecentReadEntry): RecentReadEntry {
  const isAnonymous = Boolean(raw.isAnonymous);
  return {
    storyId: raw.storyId.trim(),
    title: raw.title.trim(),
    storyFormat: raw.storyFormat === 'roman' ? 'roman' : 'confession',
    novelGenre: typeof raw.novelGenre === 'string' ? raw.novelGenre : undefined,
    theme: isValidThemeId(raw.theme) ? raw.theme : 'solitudes',
    storyScope: raw.storyScope === 'pelemele' ? 'pelemele' : 'salon',
    customSalonId:
      typeof raw.customSalonId === 'string' && raw.customSalonId.trim().length > 0
        ? raw.customSalonId.trim()
        : undefined,
    customSalonName:
      typeof raw.customSalonName === 'string' && raw.customSalonName.trim().length > 0
        ? raw.customSalonName.trim()
        : undefined,
    authorId: isAnonymous || typeof raw.authorId !== 'string' ? '' : raw.authorId,
    authorName: isAnonymous
      ? 'Auteur anonyme'
      : typeof raw.authorName === 'string' && raw.authorName.trim().length > 0
        ? raw.authorName.trim()
        : 'Auteur',
    isAnonymous,
    readingMinutes:
      typeof raw.readingMinutes === 'number' && Number.isFinite(raw.readingMinutes) && raw.readingMinutes >= 1
        ? Math.round(raw.readingMinutes)
        : 1,
    readAt: raw.readAt,
  };
}

function readStoredEntries(key: string): RecentReadEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: RecentReadEntry[] = [];
    for (const item of parsed) {
      if (!isValidEntry(item)) continue;
      const normalized = normalizeEntry(item);
      if (seen.has(normalized.storyId)) continue;
      seen.add(normalized.storyId);
      valid.push(normalized);
      if (valid.length >= RECENT_READS_LIMIT) break;
    }
    return valid;
  } catch {
    return [];
  }
}

function writeStoredEntries(key: string, entries: RecentReadEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (entries.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(entries.slice(0, RECENT_READS_LIMIT)));
    }
    window.dispatchEvent(new CustomEvent(RECENT_READS_EVENT, { detail: { key } }));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export function getRecentReads(userId?: string | null): RecentReadEntry[] {
  return readStoredEntries(getStorageKey(userId));
}

export function recordRecentRead(userId: string | null | undefined, story: Story): RecentReadEntry[] {
  const key = getStorageKey(userId);
  const current = readStoredEntries(key);
  const isAnonymous = Boolean(story.isAnonymous);
  const nextEntry: RecentReadEntry = {
    storyId: story.storyId,
    title: story.title,
    storyFormat: story.storyFormat === 'roman' ? 'roman' : 'confession',
    novelGenre: story.novelGenre,
    theme: isValidThemeId(story.theme) ? story.theme : 'solitudes',
    storyScope: story.storyScope === 'pelemele' ? 'pelemele' : 'salon',
    customSalonId: story.customSalonId,
    customSalonName: story.customSalonName,
    authorId: isAnonymous ? '' : story.authorId,
    authorName: isAnonymous ? 'Auteur anonyme' : story.authorName || 'Auteur',
    isAnonymous,
    readingMinutes: Math.max(1, Math.round(story.readingMinutes || 1)),
    readAt: Date.now(),
  };

  const next = [
    nextEntry,
    ...current.filter((entry) => entry.storyId !== story.storyId),
  ].slice(0, RECENT_READS_LIMIT);

  writeStoredEntries(key, next);
  return next;
}

export function removeRecentRead(userId: string | null | undefined, storyId: string): RecentReadEntry[] {
  const key = getStorageKey(userId);
  const current = readStoredEntries(key);
  const next = current.filter((entry) => entry.storyId !== storyId);
  writeStoredEntries(key, next);
  return next;
}

export function clearRecentReads(userId?: string | null): void {
  writeStoredEntries(getStorageKey(userId), []);
}

export function useRecentReads(userId?: string | null) {
  const storageKey = getStorageKey(userId);
  const [recentReads, setRecentReads] = useState<RecentReadEntry[]>(() =>
    readStoredEntries(storageKey)
  );

  useEffect(() => {
    setRecentReads(readStoredEntries(storageKey));

    const handleCustomUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail;
      if (!detail?.key || detail.key === storageKey) {
        setRecentReads(readStoredEntries(storageKey));
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) {
        setRecentReads(readStoredEntries(storageKey));
      }
    };

    window.addEventListener(RECENT_READS_EVENT, handleCustomUpdate);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(RECENT_READS_EVENT, handleCustomUpdate);
      window.removeEventListener('storage', handleStorage);
    };
  }, [storageKey]);

  return {
    recentReads,
    removeEntry: (storyId: string) => removeRecentRead(userId, storyId),
    clearAll: () => clearRecentReads(userId),
  };
}
