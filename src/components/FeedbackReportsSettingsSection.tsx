import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Check,
  Headphones,
  Inbox,
  Layout,
  Lightbulb,
  MessageSquare,
  Send,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  APP_FEEDBACK_AREA_OPTIONS,
  APP_FEEDBACK_CATEGORY_META,
  APP_FEEDBACK_STATUS_META,
  buildSafeAppContext,
  deleteAppFeedbackReport,
  submitAppFeedbackReport,
  updateAppFeedbackReport,
} from '../lib/appFeedbackService';
import { isModerationAdminEmail } from '../lib/moderationLabels';
import { formatFriendlyFirestoreError } from '../lib/storyService';
import { formatFrenchDate } from '../lib/themes';
import {
  AppFeedbackCategory,
  AppFeedbackReport,
  AppFeedbackStatus,
  FIELD_LIMITS,
} from '../types/story';
import { LisiereSelect } from './LisiereSelect';

interface FeedbackReportsSettingsSectionProps {
  reports: AppFeedbackReport[];
  defaultArea?: string;
}

function getCategoryIcon(category: AppFeedbackCategory) {
  switch (category) {
    case 'bug':
      return Bug;
    case 'amelioration':
      return Lightbulb;
    case 'audio_lecture':
      return Headphones;
    case 'interface':
      return Layout;
    case 'autre':
      return MessageSquare;
  }
}

export function FeedbackReportsSettingsSection({
  reports,
  defaultArea = 'Général',
}: FeedbackReportsSettingsSectionProps) {
  const { user, profile } = useAuth();
  const isAdmin = Boolean(user?.email && isModerationAdminEmail(user.email));

  const [category, setCategory] = useState<AppFeedbackCategory>('amelioration');
  const [area, setArea] = useState<string>(defaultArea || 'Général');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | AppFeedbackStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Admin triage draft state per reportId
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<AppFeedbackStatus>('en_etude');
  const [draftNote, setDraftNote] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultArea) {
      setArea(defaultArea);
    }
  }, [defaultArea]);

  const countsByStatus = useMemo(() => {
    const counts: Record<AppFeedbackStatus, number> = {
      nouveau: 0,
      en_etude: 0,
      planifie: 0,
      resolu: 0,
      ferme: 0,
    };
    for (const r of reports) {
      if (r.status in counts) {
        counts[r.status] += 1;
      }
    }
    return counts;
  }, [reports]);

  const visibleReports = useMemo(() => {
    if (statusFilter === 'all') return reports;
    return reports.filter((r) => r.status === statusFilter);
  }, [reports, statusFilter]);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setSubmitSuccess(null);
    setSubmitting(true);
    try {
      await submitAppFeedbackReport({
        reporterId: user.uid,
        reporterName: profile?.displayName || user.displayName || 'Membre',
        category,
        area,
        title,
        description,
        appContext: buildSafeAppContext(),
      });
      setTitle('');
      setDescription('');
      setSubmitSuccess(
        'Merci ! Votre retour a bien été transmis pour aider à améliorer Lisière. Vous pourrez suivre son avancement ci-dessous.'
      );
    } catch (err) {
      setSubmitError(
        formatFriendlyFirestoreError(err, 'Impossible d’envoyer ce retour pour le moment.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openAdminEdit = (item: AppFeedbackReport) => {
    setAdminError(null);
    setEditingReportId(item.reportId);
    setDraftStatus(item.status === 'nouveau' ? 'en_etude' : item.status);
    setDraftNote(item.adminNote ?? '');
  };

  const handleAdminSave = async (reportId: string) => {
    if (!isAdmin || busyId) return;
    setAdminError(null);
    setBusyId(reportId);
    try {
      await updateAppFeedbackReport({
        reportId,
        status: draftStatus,
        adminNote: draftNote,
        reviewedByName: profile?.displayName || user.displayName || 'Équipe Lisière',
      });
      setEditingReportId(null);
    } catch (err) {
      setAdminError(
        formatFriendlyFirestoreError(err, 'Impossible de mettre à jour ce retour.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reportId: string) => {
    if (busyId) return;
    setAdminError(null);
    setBusyId(reportId);
    try {
      await deleteAppFeedbackReport(reportId);
      setConfirmDeleteId(null);
    } catch (err) {
      setAdminError(
        formatFriendlyFirestoreError(err, 'Impossible de supprimer ce retour.')
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro banner */}
      <div className="p-4 sm:p-5 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg space-y-1">
        <div className="flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-[#1B365D] dark:text-sky-300 shrink-0" />
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Aider à améliorer Lisière · Retours &amp; signalements techniques
          </h3>
        </div>
        <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
          Un bug d’affichage, une difficulté avec l’audio, ou une idée de nouvelle fonction ? Envoyez votre retour directement au créateur de l’application et suivez sa réponse ici.
        </p>
      </div>

      {/* Submission form */}
      <form
        onSubmit={handleSubmit}
        className="p-4 sm:p-5 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FBF9F5]/70 dark:bg-stone-900/80 space-y-4"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-stone-600 dark:text-stone-400">
          Envoyer un retour ou signaler un bug
        </p>

        {/* Category selector */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-stone-700 dark:text-stone-300">
            Type de retour
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(Object.keys(APP_FEEDBACK_CATEGORY_META) as AppFeedbackCategory[]).map((catId) => {
              const meta = APP_FEEDBACK_CATEGORY_META[catId];
              const Icon = getCategoryIcon(catId);
              const selected = category === catId;
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setCategory(catId)}
                  aria-pressed={selected}
                  className={`min-h-[38px] px-3 py-2 rounded-md border text-left text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                    selected
                      ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-sky-950/50 text-[#1B365D] dark:text-sky-200'
                      : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-700 dark:text-stone-300 hover:border-stone-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="fb-area"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Zone concernée
            </label>
            <LisiereSelect
              id="fb-area"
              sheetTitle="Zone concernée"
              value={area}
              onChange={setArea}
              options={[
                ...APP_FEEDBACK_AREA_OPTIONS.map((opt) => ({
                  value: opt,
                  label: opt,
                })),
                ...(!APP_FEEDBACK_AREA_OPTIONS.includes(
                  area as (typeof APP_FEEDBACK_AREA_OPTIONS)[number]
                )
                  ? [{ value: area, label: area }]
                  : []),
              ]}
              className="w-full min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs text-stone-800 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25"
            />
          </div>

          <div>
            <label
              htmlFor="fb-title"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Résumé court
            </label>
            <input
              id="fb-title"
              type="text"
              required
              minLength={FIELD_LIMITS.feedbackTitle.min}
              maxLength={FIELD_LIMITS.feedbackTitle.max}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="ex. Bouton lecture parfois lent sur mobile"
              className="w-full min-h-[38px] px-3 py-1.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-xs text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="fb-description"
            className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
          >
            Détails (ce qui s’est passé ou ce que vous aimeriez voir)
          </label>
          <textarea
            id="fb-description"
            rows={4}
            required
            minLength={FIELD_LIMITS.feedbackDescription.min}
            maxLength={FIELD_LIMITS.feedbackDescription.max}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Décrivez les étapes si c’est un bug, ou votre proposition d’amélioration…"
            className="w-full px-3 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D]"
          />
        </div>

        {submitError && (
          <p
            role="alert"
            className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-md px-3.5 py-2"
          >
            {submitError}
          </p>
        )}
        {submitSuccess && (
          <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-3.5 py-2">
            {submitSuccess}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-stone-500 dark:text-stone-400">
            Contexte joint : {buildSafeAppContext()}
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{submitting ? 'Envoi…' : 'Envoyer le retour'}</span>
          </button>
        </div>
      </form>

      {/* Reports list (all reports for admin, own reports for regular members) */}
      <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 text-stone-600 dark:text-stone-400" />
            <h4 className="text-xs font-semibold uppercase tracking-widest text-stone-700 dark:text-stone-300">
              {isAdmin
                ? `Retours reçus de la communauté (${reports.length})`
                : `Vos retours envoyés (${reports.length})`}
            </h4>
          </div>

          {reports.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Tout (${reports.length})` },
                  ...(Object.keys(APP_FEEDBACK_STATUS_META) as AppFeedbackStatus[])
                    .filter((st) => countsByStatus[st] > 0)
                    .map((st) => ({
                      id: st,
                      label: `${APP_FEEDBACK_STATUS_META[st].label} (${countsByStatus[st]})`,
                    })),
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[30px] px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                    statusFilter === opt.id
                      ? 'bg-[#1B365D] dark:bg-sky-700 text-white border-[#1B365D] dark:border-sky-600'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {adminError && (
          <p
            role="alert"
            className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-md px-3.5 py-2"
          >
            {adminError}
          </p>
        )}

        {visibleReports.length === 0 ? (
          <div className="p-6 text-center rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-stone-900/50 space-y-1.5">
            <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
              {reports.length === 0
                ? 'Aucun retour envoyé pour le moment'
                : 'Aucun retour dans ce statut'}
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Vos signalements et idées d’amélioration apparaîtront ici avec leur suivi.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleReports.map((item) => {
              const catMeta =
                APP_FEEDBACK_CATEGORY_META[item.category] ?? APP_FEEDBACK_CATEGORY_META.autre;
              const statusMeta =
                APP_FEEDBACK_STATUS_META[item.status] ?? APP_FEEDBACK_STATUS_META.nouveau;
              const CatIcon = getCategoryIcon(item.category);
              const isEditing = editingReportId === item.reportId;
              const isBusy = busyId === item.reportId;
              const isConfirmDelete = confirmDeleteId === item.reportId;

              return (
                <article
                  key={item.reportId}
                  className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/75 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${catMeta.badgeClass}`}
                      >
                        <CatIcon className="w-3 h-3" />
                        <span>{catMeta.shortLabel}</span>
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {item.area && (
                        <span className="px-2 py-0.5 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-[11px] text-stone-700 dark:text-stone-300">
                          {item.area}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                      {formatFrenchDate((item.createdAt || item.updatedAt)?.toDate() ?? null)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h5 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {item.title}
                    </h5>
                    <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                      {item.description}
                    </p>
                  </div>

                  {item.adminNote && (
                    <div className="p-3 rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 space-y-1">
                      <p className="text-[11px] font-semibold text-[#1B365D] dark:text-sky-300">
                        Réponse {item.reviewedByName ? `de ${item.reviewedByName}` : 'de l’équipe'}
                      </p>
                      <p className="text-xs text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-line">
                        {item.adminNote}
                      </p>
                    </div>
                  )}

                  {isAdmin && isEditing && (
                    <div className="p-3 rounded-md border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor={`fb-status-${item.reportId}`}
                            className="block text-[11px] font-medium text-stone-700 dark:text-stone-300 mb-1"
                          >
                            Statut du retour
                          </label>
                          <LisiereSelect
                            id={`fb-status-${item.reportId}`}
                            sheetTitle="Statut du retour"
                            value={draftStatus}
                            onChange={(val) => setDraftStatus(val as AppFeedbackStatus)}
                            options={(Object.keys(APP_FEEDBACK_STATUS_META) as AppFeedbackStatus[]).map(
                              (st) => ({
                                value: st,
                                label: APP_FEEDBACK_STATUS_META[st].label,
                              })
                            )}
                            className="w-full min-h-[36px] px-3 py-1.5 bg-white dark:bg-[#10131C] border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs text-stone-800 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`fb-reply-${item.reportId}`}
                          className="block text-[11px] font-medium text-stone-700 dark:text-stone-300 mb-1"
                        >
                          Note ou réponse visible par l’utilisateur
                        </label>
                        <textarea
                          id={`fb-reply-${item.reportId}`}
                          rows={2}
                          maxLength={FIELD_LIMITS.feedbackAdminNote.max}
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="Ex. Merci pour le signalement, corrigé dans la prochaine mise à jour."
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded text-xs text-stone-800 dark:text-stone-100"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setEditingReportId(null)}
                          className="min-h-[32px] px-2.5 py-1 text-xs text-stone-600 dark:text-stone-400 hover:text-stone-900"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAdminSave(item.reportId)}
                          className="min-h-[32px] px-3 py-1 rounded bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1 hover:bg-[#132744] disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>{isBusy ? 'Enregistrement…' : 'Enregistrer'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="truncate">
                      {isAdmin ? `Envoyé par ${item.reporterName}` : 'Votre retour'}
                      {item.appContext ? ` · ${item.appContext}` : ''}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {isAdmin && !isEditing && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openAdminEdit(item)}
                          className="min-h-[28px] px-2.5 py-0.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:border-[#1B365D] font-medium"
                        >
                          Répondre / Statut
                        </button>
                      )}

                      {(isAdmin || item.reporterId === user.uid) &&
                        (isConfirmDelete ? (
                          <span className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded px-2 py-0.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item.reportId)}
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
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(item.reportId)}
                            className="min-h-[28px] px-2 py-0.5 rounded text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Supprimer</span>
                          </button>
                        ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
