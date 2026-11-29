import React, { useEffect, useState } from 'react';
import { Globe, Lock, Repeat2, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { deleteStoryRepost, upsertStoryRepost } from '../lib/storyService';
import { FIELD_LIMITS, PublicProfile, Story, StoryRepost, StoryVisibility } from '../types/story';
import { AppModal } from './AppModal';

interface RepostModalProps {
  story: Story | null;
  existingRepost: StoryRepost | null;
  userProfile: PublicProfile | null;
  onClose: () => void;
  onSaved: (visibility: StoryVisibility, removed?: boolean) => void;
}

export function RepostModal({
  story,
  existingRepost,
  userProfile,
  onClose,
  onSaved,
}: RepostModalProps) {
  const { user, signInWithGoogle } = useAuth();
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<StoryVisibility>('public');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profileDefaultVisibility: StoryVisibility =
    userProfile?.discoverable === false ? 'private' : 'public';

  const isSourceRestricted = Boolean(
    story && (story.visibility !== 'public' || story.customSalonVisibility === 'private')
  );

  useEffect(() => {
    if (!story) return;
    setError(null);
    setNote(existingRepost?.note ?? '');
    if (isSourceRestricted) {
      setVisibility('private');
    } else {
      setVisibility(existingRepost?.visibility ?? profileDefaultVisibility);
    }
  }, [story?.storyId, existingRepost, profileDefaultVisibility, isSourceRestricted]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const reposterName = userProfile?.displayName || user.displayName || 'Auteur';
      const savedVis = await upsertStoryRepost({
        userId: user.uid,
        reposterName,
        story,
        note,
        visibility: isSourceRestricted ? 'private' : visibility,
      });
      onSaved(savedVis, false);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de repartager cette histoire pour le moment.'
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
        err instanceof Error ? err.message : 'Impossible de retirer ce repartage.'
      );
    } finally {
      setSaving(false);
    }
  };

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
      kicker={existingRepost ? 'Modifier le repartage' : 'Repartager sur mon compte'}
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
              <span>
                {saving
                  ? 'Enregistrement…'
                  : existingRepost
                    ? 'Mettre à jour'
                    : isPrivateMode
                      ? 'Repartager en privé'
                      : 'Repartager sur mon mur'}
              </span>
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
              Visibilité sur votre compte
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <span>Public · Sur mon mur</span>
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  Visible par les personnes qui visitent votre mur et votre profil.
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
                  <span>Privé · Mon compte seul</span>
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  Conservé dans votre carnet privé sans apparaître aux visiteurs.
                </p>
              </button>
            </div>
          )}
        </div>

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
