import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { STORY_THEMES } from './themes';
import {
  CustomSalon,
  PublicProfile,
  SalonMember,
  Story,
  StoryThemeId,
} from '../types/story';

export interface SuggestedConnection {
  profile: PublicProfile;
  score: number;
  commonSalonCount: number;
  sharedConfessionTagsCount: number;
  sharedThemesCount: number;
  reasons: string[];
}

const PEER_CACHE_TTL_MS = 5 * 60 * 1000;
const peerCache = new Map<
  string,
  { expiresAt: number; data: Map<string, Set<string>> }
>();

function isMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'failed-precondition') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('requires an index');
}

function tokenizeInterests(raw?: string): Set<string> {
  if (!raw || !raw.trim()) return new Set();
  const parts = raw
    .toLowerCase()
    .split(/[,;/·\n|]+|\s{2,}/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
  return new Set(parts);
}

/**
 * Fetches approved co-memberships per candidate userId across salons the current user belongs to
 * using a single collectionGroup('members') query plus bounded member reads and a short TTL cache,
 * strictly avoiding any follow/follower data.
 */
export async function loadCommonSalonPeers(
  currentUserId: string,
  customSalons: CustomSalon[]
): Promise<Map<string, Set<string>>> {
  const peerSalonsMap = new Map<string, Set<string>>();
  if (!currentUserId || customSalons.length === 0) {
    return peerSalonsMap;
  }

  const cached = peerCache.get(currentUserId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const knownSalonIds = new Set(customSalons.map((s) => s.salonId));
  const joinedSalonIds = new Set<string>();

  for (const salon of customSalons) {
    if (salon.ownerId === currentUserId) {
      joinedSalonIds.add(salon.salonId);
    }
  }

  try {
    const myMembershipsSnap = await getDocs(
      query(
        collectionGroup(db, 'members'),
        where('userId', '==', currentUserId),
        where('status', '==', 'approved'),
        limit(30)
      )
    );
    for (const d of myMembershipsSnap.docs) {
      const data = d.data() as Partial<SalonMember>;
      if (data.salonId && knownSalonIds.has(data.salonId)) {
        joinedSalonIds.add(data.salonId);
      }
    }
  } catch (err) {
    if (!isMissingIndexError(err)) {
      // Fall back to checking a small bounded slice of salons if collectionGroup fails
    }
    const fallbackCandidates = customSalons
      .filter((s) => !joinedSalonIds.has(s.salonId))
      .slice(0, 6);
    await Promise.all(
      fallbackCandidates.map(async (salon) => {
        try {
          const myMemberSnap = await getDoc(
            doc(db, 'customSalons', salon.salonId, 'members', currentUserId)
          );
          if (myMemberSnap.exists()) {
            const myData = myMemberSnap.data() as Partial<SalonMember>;
            if (myData.status === 'approved') {
              joinedSalonIds.add(salon.salonId);
            }
          }
        } catch {
          // Ignore salons where membership inspection isn't permitted
        }
      })
    );
  }

  const targetSalonIds = Array.from(joinedSalonIds).slice(0, 10);
  if (targetSalonIds.length === 0) {
    peerCache.set(currentUserId, {
      expiresAt: Date.now() + PEER_CACHE_TTL_MS,
      data: peerSalonsMap,
    });
    return peerSalonsMap;
  }

  await Promise.all(
    targetSalonIds.map(async (salonId) => {
      try {
        let snap;
        try {
          snap = await getDocs(
            query(
              collection(db, 'customSalons', salonId, 'members'),
              where('status', '==', 'approved'),
              orderBy('userName', 'asc'),
              limit(50)
            )
          );
        } catch (orderErr) {
          if (!isMissingIndexError(orderErr)) throw orderErr;
          snap = await getDocs(
            query(
              collection(db, 'customSalons', salonId, 'members'),
              where('status', '==', 'approved'),
              limit(50)
            )
          );
        }
        for (const d of snap.docs) {
          const member = d.data() as SalonMember;
          if (!member.userId || member.userId === currentUserId) continue;
          const set = peerSalonsMap.get(member.userId) ?? new Set<string>();
          set.add(salonId);
          peerSalonsMap.set(member.userId, set);
        }
      } catch {
        // Ignore salons where membership inspection isn't permitted
      }
    })
  );

  peerCache.set(currentUserId, {
    expiresAt: Date.now() + PEER_CACHE_TTL_MS,
    data: peerSalonsMap,
  });

  return peerSalonsMap;
}

/**
 * Computes privacy-preserving "Personnes en commun" suggestions WITHOUT ever using,
 * exposing, or implying who follows whom.
 */
export function buildCommonConnectionSuggestions(params: {
  currentUserId: string;
  currentProfile: PublicProfile | null;
  currentFavoriteThemes: StoryThemeId[];
  candidateProfiles: PublicProfile[];
  publicStories: Story[];
  commonSalonPeers: Map<string, Set<string>>;
  hiddenMemberIds: Set<string>;
  maxResults?: number;
}): SuggestedConnection[] {
  const {
    currentUserId,
    currentProfile,
    currentFavoriteThemes,
    candidateProfiles,
    publicStories,
    commonSalonPeers,
    hiddenMemberIds,
    maxResults = 6,
  } = params;

  if (!currentUserId || candidateProfiles.length === 0) return [];

  // Map predefined salon participation per member based on public non-anonymous confessions/stories
  const activeThemesByUser = new Map<string, Set<StoryThemeId>>();
  const coTagCountByUser = new Map<string, number>();

  for (const story of publicStories) {
    if (!story.isAnonymous && story.authorId) {
      const set = activeThemesByUser.get(story.authorId) ?? new Set<StoryThemeId>();
      set.add(story.theme);
      activeThemesByUser.set(story.authorId, set);
    }

    const taggedIds = Array.isArray(story.taggedMemberIds) ? story.taggedMemberIds : [];
    const viewerIsAuthor = !story.isAnonymous && story.authorId === currentUserId;
    const viewerIsTagged = taggedIds.includes(currentUserId);

    if (viewerIsTagged && !story.isAnonymous && story.authorId && story.authorId !== currentUserId) {
      coTagCountByUser.set(story.authorId, (coTagCountByUser.get(story.authorId) ?? 0) + 1);
    }
    if ((viewerIsAuthor || viewerIsTagged) && taggedIds.length > 0) {
      for (const taggedId of taggedIds) {
        if (taggedId && taggedId !== currentUserId) {
          coTagCountByUser.set(taggedId, (coTagCountByUser.get(taggedId) ?? 0) + 1);
        }
      }
    }
  }

  const myThemes = new Set<StoryThemeId>([
    ...currentFavoriteThemes,
    ...(activeThemesByUser.get(currentUserId) ?? []),
  ]);
  const myInterests = tokenizeInterests(currentProfile?.interests);
  const myNovel = (currentProfile?.favoriteNovel ?? '').trim().toLowerCase();

  const suggestions: SuggestedConnection[] = [];

  for (const candidate of candidateProfiles) {
    if (!candidate.userId || candidate.userId === currentUserId) continue;
    if (hiddenMemberIds.has(candidate.userId)) continue;

    const commonSalonCount = commonSalonPeers.get(candidate.userId)?.size ?? 0;
    const sharedConfessionTagsCount = coTagCountByUser.get(candidate.userId) ?? 0;

    const candidateThemes = activeThemesByUser.get(candidate.userId) ?? new Set<StoryThemeId>();
    const matchedThemeLabels: string[] = [];
    for (const themeId of candidateThemes) {
      if (myThemes.has(themeId)) {
        const meta = STORY_THEMES.find((t) => t.id === themeId);
        if (meta) matchedThemeLabels.push(meta.shortSalonName);
      }
    }

    const candidateInterests = tokenizeInterests(candidate.interests);
    let sharedInterestTokens = 0;
    for (const token of candidateInterests) {
      if (myInterests.has(token)) sharedInterestTokens += 1;
    }

    const candidateNovel = (candidate.favoriteNovel ?? '').trim().toLowerCase();
    const sharesFavoriteNovel = Boolean(
      myNovel && candidateNovel && (myNovel.includes(candidateNovel) || candidateNovel.includes(myNovel))
    );

    const score =
      commonSalonCount * 5 +
      sharedConfessionTagsCount * 4 +
      matchedThemeLabels.length * 2 +
      sharedInterestTokens * 2 +
      (sharesFavoriteNovel ? 3 : 0);

    if (score <= 0) continue;

    const reasons: string[] = [];
    if (commonSalonCount > 0) {
      reasons.push(
        `${commonSalonCount} salon${commonSalonCount > 1 ? 's' : ''} en commun`
      );
    }
    if (sharedConfessionTagsCount > 0) {
      reasons.push(
        sharedConfessionTagsCount > 1
          ? 'Mentions partagées dans des confessions'
          : 'Mention partagée dans une confession'
      );
    }
    if (matchedThemeLabels.length > 0) {
      reasons.push(`Thème commun : ${matchedThemeLabels.slice(0, 2).join(', ')}`);
    }
    if (sharedInterestTokens > 0 || sharesFavoriteNovel) {
      reasons.push('Lectures & centres d’intérêt proches');
    }

    suggestions.push({
      profile: candidate,
      score,
      commonSalonCount,
      sharedConfessionTagsCount,
      sharedThemesCount: matchedThemeLabels.length,
      reasons,
    });
  }

  suggestions.sort((a, b) => b.score - a.score);
  return suggestions.slice(0, maxResults);
}
