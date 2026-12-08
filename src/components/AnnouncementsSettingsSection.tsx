import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Edit3,
  Megaphone,
  MessageCircle,
  Pin,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  User as UserIcon,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  ANNOUNCEMENT_CATEGORY_META,
  createAppAnnouncement,
  deleteAppAnnouncement,
  getAnnouncementTimestampMs,
  getWelcomeTimestampMs,
  sanitizeAnnouncementHighlights,
  updateAppAnnouncement,
} from '../lib/announcementsService';
import { isModerationAdminEmail } from '../lib/moderationLabels';
import { formatFriendlyFirestoreError } from '../lib/storyService';
import { formatFrenchDate } from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  AnnouncementCategory,
  AppAnnouncement,
  FIELD_LIMITS,
  MemberWelcome,
} from '../types/story';
import { LisiereSelect } from './LisiereSelect';
import { NotificationPermissionCard } from './NotificationPermissionCard';

interface AnnouncementsSettingsSectionProps {
  announcements: AppAnnouncement[];
  memberWelcomes?: MemberWelcome[];
  hiddenMemberIds?: Set<string>;
  unreadCutoffMs: number;
  onMarkAllRead?: () => void;
  hasUnread?: boolean;
  onGreetMember?: (welcome: MemberWelcome) => void;
  onOpenMemberProfile?: (userId: string) => void;
}

const LATEST_UPDATE_PRESET = {
  versionLabel: 'Mise à jour récente',
  category: 'nouveaute' as AnnouncementCategory,
  title: 'Identifications, repartages ciblés, 7 musiques thèmes & retours d’amélioration',
  summary:
    'De nouvelles possibilités sociales et musicales arrivent sur Lisière, tout en renforçant la confidentialité des suivis et votre voix pour faire évoluer l’application.',
  highlightsText: [
    'Ajout des mentions @membre dans les confessions (y compris en mode anonyme)',
    'Boîte de repartage enrichie : Public, Contacts, Personnes choisies ou Privé',
    'Suggestions « Personnes en commun » basées sur vos salons et affinités sans jamais exposer qui suit qui',
    'Nouveaux thèmes musicaux : Louise (TV Girl), Jeune Lion (QABBALA, 222), Doja Cat (Agora Hills), Naruto Wind & Makala (SLO’ JAM)',
    'Nouveaux espaces « Nouveautés » et « Retours & bugs » dans les paramètres pour suivre les mises à jour et proposer vos améliorations',
  ].join('\n'),
  isPinned: true,
};

function getCategoryIcon(category: AnnouncementCategory) {
  switch (category) {
    case 'nouveaute':
      return Rocket;
    case 'amelioration':
      return Sparkles;
    case 'correctif':
      return Wrench;
    case 'annonce':
      return Megaphone;
  }
}

type UnifiedFeedEntry =
  | { kind: 'announcement'; item: AppAnnouncement; tsMs: number }
  | { kind: 'welcome'; item: MemberWelcome; tsMs: number };

export function AnnouncementsSettingsSection({
  announcements,
  memberWelcomes = [],
  hiddenMemberIds,
  unreadCutoffMs,
  onMarkAllRead,
  hasUnread = false,
  onGreetMember,
  onOpenMemberProfile,
}: AnnouncementsSettingsSectionProps) {
  const { user, profile } = useAuth();
  const [categoryFilter, setCategoryFilter] = useState<'all' | AnnouncementCategory | 'bienvenue'>(
    'all'
  );
  const [failedWelcomeAvatars, setFailedWelcomeAvatars] = useState<Record<string, boolean>>({});

  const canManageAnnouncements = Boolean(
    user?.email && isModerationAdminEmail(user.email)
  );

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [versionLabel, setVersionLabel] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('nouveaute');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const visibleWelcomes = useMemo(
    () =>
      memberWelcomes.filter(
        (w) => !hiddenMemberIds?.has(w.userId) || (user?.uid && w.userId === user.uid)
      ),
    [memberWelcomes, hiddenMemberIds, user?.uid]
  );

  const feedItems = useMemo<UnifiedFeedEntry[]>(() => {
    if (categoryFilter === 'bienvenue') {
      return visibleWelcomes
        .map((w) => ({
          kind: 'welcome' as const,
          item: w,
          tsMs: getWelcomeTimestampMs(w),
        }))
        .sort((a, b) => b.tsMs - a.tsMs);
    }

    if (categoryFilter !== 'all') {
      return announcements
        .filter((a) => a.category === categoryFilter)
        .map((a) => ({
          kind: 'announcement' as const,
          item: a,
          tsMs: getAnnouncementTimestampMs(a),
        }));
    }

    const pinnedAnnouncements = announcements
      .filter((a) => Boolean(a.isPinned))
      .map((a) => ({
        kind: 'announcement' as const,
        item: a,
        tsMs: getAnnouncementTimestampMs(a),
      }));

    const unpinnedTimeline: UnifiedFeedEntry[] = [
      ...announcements
        .filter((a) => !a.isPinned)
        .map((a) => ({
          kind: 'announcement' as const,
          item: a,
          tsMs: getAnnouncementTimestampMs(a),
        })),
      ...visibleWelcomes.map((w) => ({
        kind: 'welcome' as const,
        item: w,
        tsMs: getWelcomeTimestampMs(w),
      })),
    ].sort((a, b) => b.tsMs - a.tsMs);

    return [...pinnedAnnouncements, ...unpinnedTimeline];
  }, [announcements, visibleWelcomes, categoryFilter]);

  const countsByCategory = useMemo(() => {
    const counts: Record<AnnouncementCategory, number> = {
      nouveaute: 0,
      amelioration: 0,
      correctif: 0,
      annonce: 0,
    };
    for (const item of announcements) {
      if (item.category in counts) {
        counts[item.category] += 1;
      }
    }
    return counts;
  }, [announcements]);

  const resetForm = () => {
    setEditingId(null);
    setVersionLabel('');
    setCategory('nouveaute');
    setTitle('');
    setSummary('');
    setHighlightsText('');
    setIsPinned(false);
  };

  const openCreateForm = () => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
    resetForm();
    setComposerOpen(true);
  };

  const openEditForm = (item: AppAnnouncement) => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setEditingId(item.announcementId);
    setVersionLabel(item.versionLabel ?? '');
    setCategory(item.category);
    setTitle(item.title);
    setSummary(item.summary);
    setHighlightsText((item.highlights ?? []).join('\n'));
    setIsPinned(Boolean(item.isPinned));
    setComposerOpen(true);
  };

  const applyLatestPreset = () => {
    setFeedbackError(null);
    setVersionLabel(LATEST_UPDATE_PRESET.versionLabel);
    setCategory(LATEST_UPDATE_PRESET.category);
    setTitle(LATEST_UPDATE_PRESET.title);
    setSummary(LATEST_UPDATE_PRESET.summary);
    setHighlightsText(LATEST_UPDATE_PRESET.highlightsText);
    setIsPinned(LATEST_UPDATE_PRESET.isPinned);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canManageAnnouncements || saving) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSaving(true);
    try {
      const highlights = sanitizeAnnouncementHighlights(highlightsText.split('\n'));
      const input = {
        versionLabel,
        category,
        title,
        summary,
        highlights,
        isPinned,
      };
      if (editingId) {
        await updateAppAnnouncement({ announcementId: editingId, input });
        setFeedbackSuccess('L’annonce de mise à jour a été mise à jour.');
      } else {
        await createAppAnnouncement({
          authorId: user.uid,
          authorName: profile?.displayName || user.displayName || 'Administrateur',
          input,
        });
        setFeedbackSuccess('Nouvelle annonce publiée dans l’espace mises à jour.');
      }
      resetForm();
      setComposerOpen(false);
    } catch (err) {
      setFeedbackError(
        formatFriendlyFirestoreError(err, 'Impossible d’enregistrer cette annonce.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: AppAnnouncement) => {
    if (!canManageAnnouncements || busyId) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setBusyId(item.announcementId);
    try {
      await updateAppAnnouncement({
        announcementId: item.announcementId,
        input: {
          versionLabel: item.versionLabel ?? '',
          category: item.category,
          title: item.title,
          summary: item.summary,
          highlights: item.highlights ?? [],
          isPinned: !item.isPinned,
        },
      });
    } catch (err) {
      setFeedbackError(
        formatFriendlyFirestoreError(err, 'Impossible de modifier l’épinglage.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (announcementId: string) => {
    if (!canManageAnnouncements || busyId) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setBusyId(announcementId);
    try {
      await deleteAppAnnouncement(announcementId);
      setConfirmDeleteId(null);
      setFeedbackSuccess('Annonce supprimée.');
    } catch (err) {
      setFeedbackError(
        formatFriendlyFirestoreError(err, 'Impossible de supprimer cette annonce.')
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <NotificationPermissionCard variant="compact" context="announcements" />

      {/* Header banner */}
      <div className="p-4 sm:p-5 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#1B365D] dark:text-sky-300 shrink-0" />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Nouveautés, mises à jour &amp; correctifs
            </h3>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            Retrouvez ici les messages d’information de l’application : nouvelles fonctions, améliorations et correctifs déployés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUnread && onMarkAllRead && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-md hover:border-stone-400 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Marquer tout comme lu</span>
            </button>
          )}
          {canManageAnnouncements && !composerOpen && (
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Publier une annonce</span>
            </button>
          )}
        </div>
      </div>

      {feedbackError && (
        <p
          role="alert"
          className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-md px-3.5 py-2.5"
        >
          {feedbackError}
        </p>
      )}
      {feedbackSuccess && (
        <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-3.5 py-2.5">
          {feedbackSuccess}
        </p>
      )}

      {/* Admin-only announcement composer / editor */}
      {canManageAnnouncements && composerOpen && (
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 rounded-xl border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F7F9FC] dark:bg-stone-900 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1B365D] dark:text-sky-300">
              {editingId ? 'Modifier l’annonce' : 'Nouvelle annonce de mise à jour'}
            </p>
            <div className="flex items-center gap-2">
              {!editingId && (
                <button
                  type="button"
                  onClick={applyLatestPreset}
                  className="min-h-[32px] px-2.5 py-1 text-[11px] font-medium text-[#1B365D] dark:text-sky-200 bg-white dark:bg-stone-800 border border-[#CBD6E6] dark:border-sky-800 rounded-md hover:border-[#1B365D] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Pré-remplir avec la mise à jour actuelle</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  resetForm();
                }}
                aria-label="Fermer le formulaire d’annonce"
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ann-category"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Catégorie
              </label>
              <LisiereSelect
                id="ann-category"
                sheetTitle="Catégorie de l’annonce"
                value={category}
                onChange={(val) => setCategory(val as AnnouncementCategory)}
                options={[
                  { value: 'nouveaute', label: 'Nouveauté (fonction ajoutée)' },
                  { value: 'amelioration', label: 'Amélioration' },
                  { value: 'correctif', label: 'Correctif' },
                  { value: 'annonce', label: 'Annonce générale' },
                ]}
                className="w-full min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs text-stone-800 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25"
              />
            </div>

            <div>
              <label
                htmlFor="ann-version"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Version ou étiquette (facultatif)
              </label>
              <input
                id="ann-version"
                type="text"
                maxLength={FIELD_LIMITS.announcementVersionLabel.max}
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder="ex. v2.5 · Décembre"
                className="w-full min-h-[38px] px-3 py-1.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-xs text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="ann-title"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Titre de l’annonce
            </label>
            <input
              id="ann-title"
              type="text"
              required
              minLength={FIELD_LIMITS.announcementTitle.min}
              maxLength={FIELD_LIMITS.announcementTitle.max}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="ex. Nouvelles fonctions de partage, mentions et musique thème"
              className="w-full min-h-[38px] px-3 py-1.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D]"
            />
          </div>

          <div>
            <label
              htmlFor="ann-summary"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Message principal
            </label>
            <textarea
              id="ann-summary"
              rows={3}
              required
              minLength={FIELD_LIMITS.announcementSummary.min}
              maxLength={FIELD_LIMITS.announcementSummary.max}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Expliquez aux membres ce qui vient d’arriver ou d’être corrigé…"
              className="w-full px-3 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D]"
            />
          </div>

          <div>
            <label
              htmlFor="ann-highlights"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Détails point par point (un élément par ligne, {FIELD_LIMITS.announcementHighlightsMax} max)
            </label>
            <textarea
              id="ann-highlights"
              rows={4}
              value={highlightsText}
              onChange={(e) => setHighlightsText(e.target.value)}
              placeholder={
                'Ajout du tag de membres sur les confessions\nCorrection de la lecture audio hors ligne\nAjout de Louise (TV Girl) en 2e musique thème'
              }
              className="w-full px-3 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-xs text-stone-800 dark:text-stone-100 leading-relaxed focus:outline-none focus:border-[#1B365D]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-stone-300 text-[#1B365D] focus:ring-[#1B365D]"
            />
            <span>Épingler cette annonce en haut du fil des nouveautés</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setComposerOpen(false);
                resetForm();
              }}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Publication…'
                  : editingId
                    ? 'Enregistrer les modifications'
                    : 'Publier l’annonce'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Category filters */}
      {(announcements.length > 0 || visibleWelcomes.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Tout (${announcements.length + visibleWelcomes.length})` },
              ...(visibleWelcomes.length > 0
                ? [{ id: 'bienvenue' as const, label: `Bienvenue (${visibleWelcomes.length})` }]
                : []),
              ...(Object.keys(ANNOUNCEMENT_CATEGORY_META) as AnnouncementCategory[])
                .filter((cat) => countsByCategory[cat] > 0)
                .map((cat) => ({
                  id: cat,
                  label: `${ANNOUNCEMENT_CATEGORY_META[cat].shortLabel} (${countsByCategory[cat]})`,
                })),
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCategoryFilter(opt.id)}
              className={`min-h-[32px] px-3 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                categoryFilter === opt.id
                  ? 'bg-[#1B365D] dark:bg-sky-700 text-white border-[#1B365D] dark:border-sky-600'
                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Announcements & Welcomes List */}
      {feedItems.length === 0 ? (
        <div className="bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-8 text-center space-y-2.5">
          <Bell className="w-6 h-6 text-stone-400 dark:text-stone-500 mx-auto" />
          <p className="font-display text-lg text-stone-900 dark:text-stone-100">
            {categoryFilter === 'bienvenue'
              ? 'Aucune arrivée récente enregistrée'
              : 'Aucune annonce de mise à jour publiée pour le moment'}
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
            {canManageAnnouncements
              ? 'Publiez ici vos notes de version, nouveautés et correctifs pour informer toute la communauté.'
              : 'Les prochaines arrivées de membres, nouveautés et correctifs apparaîtront automatiquement dans cet espace.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {feedItems.map((entry) => {
            if (entry.kind === 'welcome') {
              const welcome = entry.item;
              const isItemNew =
                unreadCutoffMs > 0 ? entry.tsMs > unreadCutoffMs : entry.tsMs > 0;
              const isSelf = Boolean(user?.uid && welcome.userId === user.uid);
              const safeAvatarUrl = sanitizeMediaUrl(welcome.avatarUrl || '');
              const dateLabel = formatFrenchDate(
                (welcome.createdAt || welcome.updatedAt)?.toDate() ?? null
              );

              return (
                <article
                  key={`welcome-${welcome.userId}`}
                  className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-[#FAF8F4] dark:bg-stone-900/85 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B365D] dark:text-sky-300">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isSelf ? 'Votre arrivée' : 'Bienvenue'}</span>
                      </span>
                      {isItemNew && (
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                          · Nouveau
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                      {dateLabel}
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    {safeAvatarUrl && !failedWelcomeAvatars[welcome.userId] ? (
                      <img
                        src={safeAvatarUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedWelcomeAvatars((prev) => ({
                            ...prev,
                            [welcome.userId]: true,
                          }))
                        }
                        className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-stone-900/[0.06] dark:bg-white/[0.08] flex items-center justify-center text-stone-800 dark:text-slate-100 font-display text-base shrink-0 mt-0.5">
                        {welcome.displayName.slice(0, 1).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h4 className="font-display text-xl font-medium text-stone-900 dark:text-stone-100 leading-snug">
                        {welcome.headline}
                      </h4>
                      <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                        {welcome.message}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-stone-200/60 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isSelf
                        ? 'Annonce automatique publiée lors de votre inscription'
                        : `Nouveau membre · ${welcome.displayName}`}
                    </span>

                    {!isSelf && (onGreetMember || onOpenMemberProfile) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {onOpenMemberProfile && (
                          <button
                            type="button"
                            onClick={() => onOpenMemberProfile(welcome.userId)}
                            className="min-h-[32px] px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-stone-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <UserIcon className="w-3.5 h-3.5" />
                            <span>Voir le profil</span>
                          </button>
                        )}
                        {onGreetMember && (
                          <button
                            type="button"
                            onClick={() => onGreetMember(welcome)}
                            className="min-h-[32px] px-3 py-1 rounded bg-stone-900 dark:bg-white text-xs font-medium text-white dark:text-stone-950 hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Souhaiter la bienvenue</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            }

            const item = entry.item;
            const meta = ANNOUNCEMENT_CATEGORY_META[item.category] ?? ANNOUNCEMENT_CATEGORY_META.annonce;
            const CategoryIcon = getCategoryIcon(item.category);
            const itemMs = entry.tsMs;
            const isItemNew = unreadCutoffMs > 0 ? itemMs > unreadCutoffMs : itemMs > 0;
            const isBusy = busyId === item.announcementId;
            const isConfirmDelete = confirmDeleteId === item.announcementId;

            return (
              <article
                key={item.announcementId}
                className={`rounded-lg border p-4 sm:p-5 space-y-3 ${
                  item.isPinned
                    ? 'border-[#CBD6E6] dark:border-sky-800/70 bg-[#F8FAFD] dark:bg-stone-900/95'
                    : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      <CategoryIcon className="w-3 h-3" />
                      <span>{meta.label}</span>
                    </span>

                    {item.versionLabel && (
                      <span className="px-2 py-0.5 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-[11px] font-medium text-stone-700 dark:text-stone-300 tabular-nums">
                        {item.versionLabel}
                      </span>
                    )}

                    {item.isPinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[11px] font-medium text-stone-700 dark:text-stone-300">
                        <Pin className="w-3 h-3" />
                        <span>Épinglé</span>
                      </span>
                    )}

                    {isItemNew && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold uppercase tracking-wider">
                        Nouveau
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    {formatFrenchDate((item.createdAt || item.updatedAt)?.toDate() ?? null)}
                  </span>
                </div>

                <div className="space-y-2">
                  <h4 className="font-display text-xl font-medium text-stone-900 dark:text-stone-100 leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                    {item.summary}
                  </p>
                </div>

                {item.highlights && item.highlights.length > 0 && (
                  <ul className="space-y-1.5 pt-2 border-t border-stone-200/70 dark:border-stone-800">
                    {item.highlights.map((point, index) => (
                      <li
                        key={`${item.announcementId}-hl-${index}`}
                        className="flex items-start gap-2 text-xs text-stone-700 dark:text-stone-300 leading-relaxed"
                      >
                        <Check className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300 shrink-0 mt-0.5" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                  <span>Publié par {item.authorName}</span>

                  {canManageAnnouncements && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTogglePin(item)}
                        className="min-h-[30px] px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:border-stone-400 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Pin className="w-3 h-3" />
                        <span>{item.isPinned ? 'Désépingler' : 'Épingler'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditForm(item)}
                        className="min-h-[30px] px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:border-stone-400 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Modifier</span>
                      </button>

                      {isConfirmDelete ? (
                        <div className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded px-2 py-0.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(item.announcementId)}
                            className="text-red-700 dark:text-red-300 font-semibold hover:underline"
                          >
                            {isBusy ? 'Suppression…' : 'Confirmer'}
                          </button>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-stone-600 dark:text-stone-400 hover:underline"
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(item.announcementId)}
                          className="min-h-[30px] px-2 py-1 rounded text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Supprimer</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
