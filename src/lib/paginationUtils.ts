import { PaginationCursor } from './storyService';

export interface PaginatedSliceState<T> {
  liveItems: T[];
  extraItems: T[];
  liveCursor: PaginationCursor;
  liveHasMore: boolean;
  extraCursor: PaginationCursor;
  extraHasMore: boolean;
  hasUsedPagination: boolean;
}

export function createInitialPaginatedState<T>(): PaginatedSliceState<T> {
  return {
    liveItems: [],
    extraItems: [],
    liveCursor: null,
    liveHasMore: false,
    extraCursor: null,
    extraHasMore: false,
    hasUsedPagination: false,
  };
}

/**
 * Merges a live page-1 snapshot with appended older pages without duplicates.
 * Items in `liveItems` take precedence so real-time edits stay fresh.
 */
export function mergePaginatedItems<T>(
  liveItems: T[],
  extraItems: T[],
  getId: (item: T) => string
): T[] {
  if (extraItems.length === 0) return liveItems;
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of liveItems) {
    const id = getId(item);
    if (!seen.has(id)) {
      seen.add(id);
      out.push(item);
    }
  }
  for (const item of extraItems) {
    const id = getId(item);
    if (!seen.has(id)) {
      seen.add(id);
      out.push(item);
    }
  }
  return out;
}

/**
 * Prepends older chronological chat messages before live page-1 messages without duplicates.
 */
export function mergeOlderChronologicalItems<T>(
  olderItems: T[],
  liveItems: T[],
  getId: (item: T) => string
): T[] {
  if (olderItems.length === 0) return liveItems;
  const liveIds = new Set(liveItems.map(getId));
  const seenOlder = new Set<string>();
  const prefix: T[] = [];
  for (const item of olderItems) {
    const id = getId(item);
    if (!liveIds.has(id) && !seenOlder.has(id)) {
      seenOlder.add(id);
      prefix.push(item);
    }
  }
  return [...prefix, ...liveItems];
}
