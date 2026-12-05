import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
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
 * or public salons — strictly avoiding any follow/follower data.
 */
export async function loadCommonSalonPeers(
  currentUserId: string,
  customSalons: CustomSalon[]
): Promise<Map<string, Set<string>>> {
  const peerSalonsMap = new Map<string, Set<string>>();
  if (!currentUserId || customSalons.length === 0) {
    return peerSalonsMap;
  }

  const candidateSalons = customSalons.slice(0, 18);

  await Promise.all(
    candidateSalons.map(async (salon) => {
      try {
        let userIsMemberOrOwner = salon.ownerId === currentUserId;
        if (!userIsMemberOrOwner) {
          const myMemberSnap = await getDoc(
            doc(db, 'customSalons', salon.salonId, 'members', currentUserId)
          );
          if (myMemberSnap.exists()) {
            const myData = myMemberSnap.data() as Partial<SalonMember>;
            userIsMemberOrOwner = myData.status === 'approved';
          }
        }
        if (!userIsMemberOrOwner) return;

        // Only query approved members when user is confirmed owner/approved member
        const snap = await getDocs(
          query(
            collection(db, 'customSalons', salon.salonId, 'members'),
            where('status', '==', 'approved'),
            limit(60)
          )
        );
        for (const d of snap.docs) {
          const member = d.data() as SalonMember;
          if (!member.userId || member.userId === currentUserId) continue;
          const set = peerSalonsMap.get(member.userId) ?? new Set<string>();
          set.add(salon.salonId);
          peerSalonsMap.set(member.userId, set);
        }
      } catch {
        // Ignore salons where membership inspection isn't permitted
      }
    })
  );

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
