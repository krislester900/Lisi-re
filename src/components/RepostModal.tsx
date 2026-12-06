import React, { useEffect, useMemo, useState } from 'react';
import { Check, Globe, Lock, Repeat2, Search, Trash2, UserCheck, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteStoryRepost,
  formatFriendlyFirestoreError,
  upsertStoryRepost,
} from '../lib/storyService';
import {
  FIELD_LIMITS,
  PublicProfile,
  RepostVisibility,
  Story,
  StoryRepost,
} from '../types/story';
import { AppModal } from './AppModal';

interface RepostModalProps {
  story: Story | null;
  existingRepost: StoryRepost | null;
  userProfile: PublicProfile | null;
  discoverableProfiles?: PublicProfile[];
  onClose: () => void;
  onSaved: (visibility: RepostVisibility, removed?: boolean) => void;
}

export function RepostModal({
  story,
  existingRepost,
  userProfile,
  discoverableProfiles = [],
  onClose,
  onSaved,
}: RepostModalProps) {
  const { user, favoriteAuthors, signInWithGoogle } = useAuth();
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<RepostVisibility>('public');
  const [allowedViewerIds, setAllowedViewerIds] = useState<string[]>([]);
  const [memberQuery, setMemberQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profileDefaultVisibility: RepostVisibility =
    userProfile?.discoverable === false ? 'private' : 'public';

  const isSourceRestricted = Boolean(
    story && (story.visibility !== 'public' || story.customSalonVisibility === 'private')
  );

  useEffect(() => {
    if (!story) return;
    setError(null);
    setNote(existingRepost?.note ?? '');
    setMemberQuery('');
    if (isSourceRestricted) {
      setVisibility('private');
      setAllowedViewerIds([]);
    } else {
      setVisibility(existingRepost?.visibility ?? profileDefaultVisibility);
      setAllowedViewerIds(existingRepost?.allowedViewerIds ?? []);
    }
  }, [story?.storyId, existingRepost, profileDefaultVisibility, isSourceRestricted]);

  const candidateMembers = useMemo(() => {
    const contactSet = new Set(favoriteAuthors.map((a) => a.authorId));
    const map = new Map<string, { userId: string; displayName: string; isContact: boolean }>();

    for (const contact of favoriteAuthors) {
      if (!contact.authorId || contact.authorId === user?.uid) continue;
      map.set(contact.authorId, {
        userId: contact.authorId,
        displayName: contact.authorName || 'Membre',
        isContact: true,
      });
    }

    for (const p of discoverableProfiles) {
      if (!p.userId || p.userId === user?.uid) continue;
      if (!map.has(p.userId)) {
        map.set(p.userId, {
          userId: p.userId,
          displayName: p.displayName || 'Membre',
          isContact: contactSet.has(p.userId),
        });
      } else {
        const existing = map.get(p.userId)!;
        if (p.displayName) {
          existing.displayName = p.displayName;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isContact !== b.isContact) return a.isContact ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' });
    });
  }, [discoverableProfiles, favoriteAuthors, user?.uid]);

  const filteredCandidates = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    if (!q) return candidateMembers;
    return candidateMembers.filter((m) => m.displayName.toLowerCase().includes(q));
  }, [candidateMembers, memberQuery]);

  const selectedMembers = useMemo(() => {
    const byId = new Map(candidateMembers.map((m) => [m.userId, m.displayName]));
    return allowedViewerIds.map((uid) => ({
      userId: uid,
      displayName: byId.get(uid) || 'Membre sélectionné',
    }));
  }, [allowedViewerIds, candidateMembers]);

  if (!story) return null;

  const isPrivateMode = isSourceRestricted || visibility === 'private';

  const repostTheme = isPrivateMode
    ? {
        canvas:
          'bg-[#F3F5FA] dark:bg-[#121622] text-stone-900 dark:text-stone-100 border-[#CBD4E6] dark:border-[#242D46]',
        header:
          'bg-[#FAFBFD] dark:bg-[#0E121C] border-[#CBD4E6] dark:border-[#242D46]',
        footer:
          'bg-[#FAFBFD] dark:bg-[#0E121C] border-[#CBD4E6] dark:border-[#242D46]',
      }
    : {
        canvas:
          'bg-[#FBF9F4] dark:bg-[#191613] text-stone-900 dark:text-stone-100 border-[#E5DEC9] dark:border-[#342E26]',
        header:
          'bg-white dark:bg-[#141210] border-[#E5DEC9] dark:border-[#342E26]',
        footer:
          'bg-white dark:bg-[#141210] border-[#E5DEC9] dark:border-[#342E26]',
      };

  const toggleAllowedViewer = (targetUserId: string) => {
    setError(null);
    setAllowedViewerIds((prev) => {
      if (prev.includes(targetUserId)) {
        return prev.filter((id) => id !== targetUserId);
      }
      if (prev.length >= FIELD_LIMITS.repostAllowedViewersMax) {
        setError(
          `Vous pouvez choisir au maximum ${FIELD_LIMITS.repostAllowedViewersMax} membres pour un repartage ciblé.`
        );
        return prev;
      }
      return [...prev, targetUserId];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setError(null);

    const effectiveVisibility: RepostVisibility = isSourceRestricted ? 'private' : visibility;
    if (effectiveVisibility === 'custom' && allowedViewerIds.length === 0) {
      setError('Sélectionnez au moins un membre pouvant voir ce repartage.');
      return;
    }

    setSaving(true);
    try {
      const reposterName = userProfile?.displayName || user.displayName || 'Auteur';
      const savedVis = await upsertStoryRepost({
        userId: user.uid,
        reposterName,
        story,
        note,
        visibility: effectiveVisibility,
        allowedViewerIds: effectiveVisibility === 'custom' ? allowedViewerIds : [],
        favoriteContactIds: favoriteAuthors.map((a) => a.authorId),
      });
      onSaved(savedVis, false);
      onClose();
    } catch (err) {
      setError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de repartager cette histoire pour le moment.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!user || !existingRepost || saving) return;
    setError(null);
    setSaving(true);
    try {
      await deleteStoryRepost(user.uid, story.storyId);
      onSaved(existingRepost.visibility, true);
      onClose();
    } catch (err) {
      setError(
        formatFriendlyFirestoreError(err, 'Impossible de retirer ce repartage.')
      );
    } finally {
      setSaving(false);
    }
  };

  const submitLabel = (() => {
    if (saving) return 'Enregistrement…';
    if (existingRepost) return 'Mettre à jour';
    if (isPrivateMode) return 'Repartager en privé';
    if (visibility === 'contacts') return 'Partager aux contacts';
    if (visibility === 'custom') return 'Partager à la sélection';
    return 'Repartager sur mon mur';
  })();

  return (
    <AppModal
      open={Boolean(story)}
      onClose={onClose}
      asForm
      onSubmit={handleSubmit}
      size="lg"
      zIndexClass="z-[60]"
      disableClose={saving}
      titleId="repost-modal-title"
      closeLabel="Fermer"
      iconSlot={
        <div className="w-9 h-9 rounded-xl bg-[#1B365D]/10 dark:bg-[#6088C2]/20 border border-[#1B365D]/20 dark:border-[#6088C2]/30 text-[#1B365D] dark:text-[#93B4E2] flex items-center justify-center">
          <Repeat2 className="w-4 h-4" />
        </div>
      }
      kicker={existingRepost ? 'Modifier le repartage' : 'Repartager dans ma boîte'}
      title={story.title}
      subtitle={`Par ${story.isAnonymous ? 'Auteur anonyme' : story.authorName}`}
      canvasClassName={repostTheme.canvas}
      headerClassName={repostTheme.header}
      footerClassName={repostTheme.footer}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {existingRepost ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleRemove()}
              className="min-h-[42px] px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Retirer le repartage</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 rounded-xl"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#1B365D] dark:bg-[#3B629B] rounded-xl hover:bg-[#132744] dark:hover:bg-[#2F5183] disabled:opacity-60 inline-flex items-center gap-2 whitespace-nowrap shadow-sm"
            >
              <Repeat2 className="w-4 h-4" />
              <span>{submitLabel}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Visibility selector */}
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-stone-800 dark:text-stone-200">
              Qui peut voir ce repartage ?
            </span>
            <span className="text-[11px] text-stone-500 dark:text-stone-400">
              Profil actuel :{' '}
              <strong>{userProfile?.discoverable === false ? 'Privé' : 'Public'}</strong>
            </span>
          </div>

          {isSourceRestricted ? (
            <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white/85 dark:bg-stone-800/80 flex items-start gap-2.5 text-xs text-stone-700 dark:text-stone-300">
              <Lock className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Ce récit est privé ou provient d’un salon privé. Par respect pour la confidentialité de son salon, votre repartage est enregistré <strong>en privé sur votre compte uniquement</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`p-3.5 rounded-xl border text-left transition-colors space-y-1 ${
                  visibility === 'public'
                    ? 'border-[#1B365D] dark:border-[#6088C2] bg-white dark:bg-[#1B365D]/20 ring-1 ring-[#1B365D]/40'
                    : 'border-stone-200 dark:border-stone-700 bg-white/70 dark:bg-stone-800/60 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                  <Globe className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2]" />
                  <span>Public · Tout le monde</span>
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  Visible par tous les membres qui consultent votre boîte de repartages.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('contacts')}
                className={`p-3.5 rounded-xl border text-left transition-colors space-y-1 ${
                  visibility === 'contacts'
                    ? 'border-[#1B365D] dark:border-[#6088C2] bg-white dark:bg-[#1B365D]/20 ring-1 ring-[#1B365D]/40'
                    : 'border-stone-200 dark:border-stone-700 bg-white/70 dark:bg-stone-800/60 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                  <Users className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2]" />
                  <span>Contacts &amp; abonnés</span>
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  Visible par vos membres suivis et les personnes qui vous suivent, sans exposer qui suit qui.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('custom')}
                className={`p-3.5 rounded-xl border text-left transition-colors space-y-1 ${
                  visibility === 'custom'
                    ? 'border-[#1B365D] dark:border-[#6088C2] bg-white dark:bg-[#1B365D]/20 ring-1 ring-[#1B365D]/40'
                    : 'border-stone-200 dark:border-stone-700 bg-white/70 dark:bg-stone-800/60 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                  <UserCheck className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2]" />
                  <span>Personnes choisies</span>
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  Sélectionnez exactement qui peut consulter ce repartage ({FIELD_LIMITS.repostAllowedViewersMax} max).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`p-3.5 rounded-xl border text-left transition-colors space-y-1 ${
                  visibility === 'private'
                    ? 'border-[#1B365D] dark:border-[#6088C2] bg-white dark:bg-[#1B365D]/20 ring-1 ring-[#1B365D]/40'
                    : 'border-stone-200 dark:border-stone-700 bg-white/70 dark:bg-stone-800/60 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                  <Lock className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2]" />
                  <span>Privé · Moi seul</span>
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  Conservé uniquement dans votre carnet privé, invisible aux visiteurs.
                </p>
              </button>
            </div>
          )}
        </div>

        {/* Custom audience picker */}
        {!isSourceRestricted && visibility === 'custom' && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white/85 dark:bg-stone-900/75 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                Membres autorisés à voir ce repartage
              </span>
              <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                {allowedViewerIds.length}/{FIELD_LIMITS.repostAllowedViewersMax}
              </span>
            </div>

            {selectedMembers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedMembers.map((member) => (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => toggleAllowedViewer(member.userId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBD6E6] dark:border-sky-800 bg-[#F3F6FA] dark:bg-sky-950/40 text-xs font-medium text-[#1B365D] dark:text-sky-200 hover:border-red-400"
                  >
                    <span>{member.displayName}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Rechercher un contact ou un membre…"
                aria-label="Rechercher un membre autorisé"
                className="w-full min-h-[36px] pl-8 pr-3 py-1.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#6088C2]"
              />
            </div>

            {filteredCandidates.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400 py-1">
                Aucun membre disponible pour cette recherche.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200/80 dark:border-stone-800 rounded-lg">
                {filteredCandidates.slice(0, 40).map((member) => {
                  const selected = allowedViewerIds.includes(member.userId);
                  return (
                    <button
                      key={member.userId}
                      type="button"
                      onClick={() => toggleAllowedViewer(member.userId)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                        selected
                          ? 'bg-[#F3F6FA] dark:bg-sky-950/35 text-[#1B365D] dark:text-sky-200 font-medium'
                          : 'text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800/60'
                      }`}
                    >
                      <span className="truncate">
                        {member.displayName}
                        {member.isContact && (
                          <span className="ml-2 text-[10px] text-stone-500 dark:text-stone-400 font-normal">
                            · Suivi
                          </span>
                        )}
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="repost-note" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
            Un mot d’accompagnement (facultatif)
          </label>
          <textarea
            id="repost-note"
            rows={3}
            maxLength={FIELD_LIMITS.repostNote.max}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Pourquoi souhaitez-vous garder ou partager cette histoire ?"
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-xl text-sm text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#6088C2]"
          />
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 text-right tabular-nums">
            {note.length}/{FIELD_LIMITS.repostNote.max}
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </AppModal>
  );
}
