import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Globe,
  Lock,
  Palette,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AGE_RATING_OPTIONS, checkLocalContentHygiene } from '../lib/contentRegulation';
import { compressAvatarForProfile } from '../lib/storageService';
import {
  createCustomSalon,
  formatFriendlyFirestoreError,
  runAutomatedContentBotGuard,
  updateCustomSalon,
} from '../lib/storyService';
import { ACCENT_TONE_PALETTES } from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  AgeRating,
  CustomSalon,
  CustomSalonVisibility,
  FIELD_LIMITS,
  WallAccentTone,
} from '../types/story';
import { AppModal } from './AppModal';
import { LisiereSelect } from './LisiereSelect';

interface CustomSalonModalProps {
  isOpen: boolean;
  onClose: () => void;
  ownerId: string;
  ownerName: string;
  editingSalon?: CustomSalon | null;
  onSaved: (salonId: string, isEdit: boolean) => void;
}

const TONE_OPTIONS: WallAccentTone[] = ['ink', 'ochre', 'terracotta', 'sage', 'sand'];

const SALON_THEME_CLASSES: Record<
  WallAccentTone,
  { canvas: string; header: string; footer: string; railActive: string }
> = {
  ink: {
    canvas: 'bg-[#F4F7FB] dark:bg-[#131822] text-stone-900 dark:text-stone-100 border-[#CBD6E6] dark:border-[#24324A]',
    header: 'bg-[#FAFCFF] dark:bg-[#10151E] border-[#CBD6E6] dark:border-[#24324A]',
    footer: 'bg-[#FAFCFF] dark:bg-[#10151E] border-[#CBD6E6] dark:border-[#24324A]',
    railActive: 'bg-[#1B365D] dark:bg-[#6088C2] text-white dark:text-stone-950 font-semibold shadow-sm',
  },
  ochre: {
    canvas: 'bg-[#FCF8EE] dark:bg-[#1D1912] text-stone-900 dark:text-stone-100 border-[#E8D8B2] dark:border-[#3A3020]',
    header: 'bg-[#FFFDF7] dark:bg-[#18140E] border-[#E8D8B2] dark:border-[#3A3020]',
    footer: 'bg-[#FFFDF7] dark:bg-[#18140E] border-[#E8D8B2] dark:border-[#3A3020]',
    railActive: 'bg-[#8C4D0E] dark:bg-sky-300 text-white dark:text-stone-950 font-semibold shadow-sm',
  },
  terracotta: {
    canvas: 'bg-[#FDF4F1] dark:bg-[#1E1413] text-stone-900 dark:text-stone-100 border-[#EAD0C7] dark:border-[#3F2522]',
    header: 'bg-[#FFF9F7] dark:bg-[#18100F] border-[#EAD0C7] dark:border-[#3F2522]',
    footer: 'bg-[#FFF9F7] dark:bg-[#18100F] border-[#EAD0C7] dark:border-[#3F2522]',
    railActive: 'bg-[#9A3B29] dark:bg-rose-300 text-white dark:text-stone-950 font-semibold shadow-sm',
  },
  sage: {
    canvas: 'bg-[#F0F7F3] dark:bg-[#111D19] text-stone-900 dark:text-stone-100 border-[#C6DDD1] dark:border-[#223A31]',
    header: 'bg-[#F8FCFA] dark:bg-[#0E1814] border-[#C6DDD1] dark:border-[#223A31]',
    footer: 'bg-[#F8FCFA] dark:bg-[#0E1814] border-[#C6DDD1] dark:border-[#223A31]',
    railActive: 'bg-[#1F5C48] dark:bg-emerald-300 text-white dark:text-stone-950 font-semibold shadow-sm',
  },
  sand: {
    canvas: 'bg-[#FBF8F2] dark:bg-[#1A1814] text-stone-900 dark:text-stone-100 border-[#E2D9CA] dark:border-[#332E26]',
    header: 'bg-white dark:bg-[#151310] border-[#E2D9CA] dark:border-[#332E26]',
    footer: 'bg-white dark:bg-[#151310] border-[#E2D9CA] dark:border-[#332E26]',
    railActive: 'bg-[#57493A] dark:bg-sky-200 text-white dark:text-stone-950 font-semibold shadow-sm',
  },
};

export function CustomSalonModal({
  isOpen,
  onClose,
  ownerId,
  ownerName,
  editingSalon,
  onSaved,
}: CustomSalonModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [promptQuestion, setPromptQuestion] = useState('');
  const [admissionRules, setAdmissionRules] = useState('');
  const [visibility, setVisibility] = useState<CustomSalonVisibility>('public');
  const [accentTone, setAccentTone] = useState<WallAccentTone>('ink');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarPreviewFailed, setAvatarPreviewFailed] = useState(false);
  const [minAge, setMinAge] = useState<AgeRating>(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setError(null);
    setAvatarPreviewFailed(false);
    if (editingSalon) {
      setName(editingSalon.name);
      setDescription(editingSalon.description);
      setPromptQuestion(editingSalon.promptQuestion);
      setAdmissionRules(editingSalon.admissionRules);
      setVisibility(editingSalon.visibility);
      setAccentTone(editingSalon.accentTone);
      setAvatarUrl(editingSalon.avatarUrl ?? '');
      setMinAge(editingSalon.minAge ?? 0);
    } else {
      setName('');
      setDescription('');
      setPromptQuestion('');
      setAdmissionRules(
        'Bienveillance, écoute attentive et respect des récits déposés par chaque membre.'
      );
      setVisibility('public');
      setAccentTone('ink');
      setAvatarUrl('');
      setMinAge(0);
    }
  }, [isOpen, editingSalon]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setAvatarBusy(true);
    try {
      const compressed = await compressAvatarForProfile(file, ownerId);
      setAvatarUrl(compressed);
      setAvatarPreviewFailed(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de préparer la photo de ce salon.'
      );
    } finally {
      setAvatarBusy(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < FIELD_LIMITS.salonName.min) {
      setStep(2);
      setError('Donnez un nom d’au moins 3 caractères à votre salon.');
      return;
    }
    if (description.trim().length < FIELD_LIMITS.salonDescription.min) {
      setStep(2);
      setError('Décrivez l’esprit du salon en au moins 10 caractères.');
      return;
    }

    const nameCheck = checkLocalContentHygiene(name, { label: 'Le nom du salon' });
    if (!nameCheck.ok) {
      setStep(2);
      setError(nameCheck.reason ?? 'Nom de salon invalide.');
      return;
    }
    const descCheck = checkLocalContentHygiene(description, {
      label: 'La présentation du salon',
      minWords: 2,
      strictSentenceQuality: true,
    });
    if (!descCheck.ok) {
      setStep(2);
      setError(descCheck.reason ?? 'Présentation invalide.');
      return;
    }

    setSubmitting(true);
    try {
      const verdict = await runAutomatedContentBotGuard({
        kind: 'custom_salon',
        title: name.trim(),
        text: `${description.trim()}\n${admissionRules.trim()}`,
        declaredMinAge: minAge,
      });

      if (!verdict.allowed) {
        setStep(2);
        setError(
          verdict.blockedReason ||
            'Le bot de régulation Lisière a bloqué la création de ce salon (propos haineux ou incohérents).'
        );
        return;
      }

      const effectiveMinAge = Math.max(minAge, verdict.recommendedMinAge) as AgeRating;

      const payload = {
        name,
        description,
        promptQuestion,
        admissionRules,
        visibility,
        accentTone,
        avatarUrl,
        minAge: effectiveMinAge,
      };
      if (editingSalon) {
        await updateCustomSalon(editingSalon.salonId, ownerName, payload);
        onSaved(editingSalon.salonId, true);
      } else {
        const createdId = await createCustomSalon(ownerId, ownerName, payload);
        onSaved(createdId, false);
      }
      onClose();
    } catch (err) {
      setError(
        formatFriendlyFirestoreError(
          err,
          'Impossible d’enregistrer le salon pour le moment.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const theme = SALON_THEME_CLASSES[accentTone] ?? SALON_THEME_CLASSES.ink;
  const activePalette = ACCENT_TONE_PALETTES[accentTone] ?? ACCENT_TONE_PALETTES.ink;

  const stepRail = (
    <nav
      aria-label="Étapes de configuration du salon"
      className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100/90 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800"
    >
      <button
        type="button"
        onClick={() => setStep(1)}
        aria-current={step === 1 ? 'step' : undefined}
        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs transition-colors truncate ${
          step === 1
            ? theme.railActive
            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
        }`}
      >
        1. Accès &amp; ambiance
      </button>
      <button
        type="button"
        onClick={() => setStep(2)}
        aria-current={step === 2 ? 'step' : undefined}
        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs transition-colors truncate ${
          step === 2
            ? theme.railActive
            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
        }`}
      >
        2. Identité &amp; règles
      </button>
    </nav>
  );

  const footerContent = (
    <div className="flex items-center justify-between gap-3">
      {step === 2 ? (
        <button
          type="button"
          disabled={submitting}
          onClick={() => setStep(1)}
          className="min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-xl hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Accès &amp; ambiance</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 transition-colors whitespace-nowrap shrink-0"
        >
          Annuler
        </button>
      )}

      {step === 1 ? (
        <button
          type="button"
          onClick={() => setStep(2)}
          style={{ backgroundColor: activePalette.accent }}
          className="min-h-[42px] px-5 py-2 text-xs sm:text-sm font-semibold text-white rounded-xl hover:brightness-95 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <span>Continuer · Identité &amp; règles</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={submitting}
          style={{ backgroundColor: activePalette.accent }}
          className="min-h-[42px] px-5 py-2 text-xs sm:text-sm font-semibold text-white rounded-xl hover:brightness-95 disabled:opacity-60 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Check className="w-4 h-4" />
          <span>
            {submitting
              ? 'Enregistrement…'
              : editingSalon
                ? 'Enregistrer le salon'
                : 'Ouvrir le salon'}
          </span>
        </button>
      )}
    </div>
  );

  return (
    <AppModal
      open={isOpen}
      onClose={onClose}
      asForm
      onSubmit={handleSubmit}
      size="2xl"
      disableClose={submitting}
      titleId="custom-salon-modal-title"
      kicker={
        editingSalon
          ? `Paramètres du salon · Thème ${activePalette.label}`
          : `Nouvel espace · Thème ${activePalette.label}`
      }
      title={editingSalon ? 'Modifier le salon et ses règles' : 'Créer votre propre salon'}
      headerExtra={stepRail}
      footer={footerContent}
      canvasClassName={theme.canvas}
      headerClassName={theme.header}
      footerClassName={theme.footer}
      closeLabel="Fermer la fenêtre de salon"
    >
      {step === 1 ? (
        <div className="space-y-6">
          {/* 01 · Visibility */}
          <div className="space-y-2.5">
            <span className="block text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
              01 · Accès et visibilité du salon
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`text-left p-4 rounded-xl border transition-all ${
                  visibility === 'public'
                    ? 'bg-white dark:bg-stone-800 border-[#1B365D] dark:border-[#6088C2] ring-1 ring-[#1B365D] dark:ring-[#6088C2] shadow-sm'
                    : 'bg-white/75 dark:bg-stone-900/60 border-stone-200 dark:border-stone-700 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Globe
                    className={`w-4 h-4 ${
                      visibility === 'public' ? 'text-[#1B365D] dark:text-[#93B4E2]' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  />
                  <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Salon public
                  </span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  Ouvert à toute la communauté : chacun peut lire, rejoindre librement et y publier selon vos règles.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`text-left p-4 rounded-xl border transition-all ${
                  visibility === 'private'
                    ? 'bg-white dark:bg-stone-800 border-[#1B365D] dark:border-[#6088C2] ring-1 ring-[#1B365D] dark:ring-[#6088C2] shadow-sm'
                    : 'bg-white/75 dark:bg-stone-900/60 border-stone-200 dark:border-stone-700 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Lock
                    className={`w-4 h-4 ${
                      visibility === 'private' ? 'text-[#1B365D] dark:text-[#93B4E2]' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  />
                  <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Salon privé
                  </span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  Accès sur demande : vous examinez chaque candidature avant d’ouvrir les récits et le chat privé.
                </p>
              </button>
            </div>
          </div>

          {/* 02 · Atmospheric Theme Color */}
          <div className="space-y-2.5 pt-4 border-t border-stone-200/80 dark:border-stone-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5" />
                <span>02 · Couleur et atmosphère du salon</span>
              </span>
              <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                {activePalette.label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {TONE_OPTIONS.map((tone) => {
                const pal = ACCENT_TONE_PALETTES[tone];
                const active = accentTone === tone;
                return (
                  <button
                    key={tone}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAccentTone(tone)}
                    style={
                      active
                        ? {
                            backgroundColor: pal.accent,
                            borderColor: pal.accent,
                            color: '#FFFFFF',
                          }
                        : { borderColor: pal.borderTint }
                    }
                    className={`min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                      active
                        ? 'shadow-sm'
                        : 'bg-white/90 dark:bg-stone-800/80 text-stone-800 dark:text-stone-200 hover:brightness-95'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: active ? '#FFFFFF' : pal.swatch }}
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      aria-hidden="true"
                    />
                    <span>{pal.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 03 · Age Rating */}
          <div className="space-y-2 pt-4 border-t border-stone-200/80 dark:border-stone-800">
            <label
              htmlFor="salon-min-age"
              className="block text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400"
            >
              03 · Public conseillé pour ce salon
            </label>
            <LisiereSelect
              id="salon-min-age"
              sheetTitle="Public conseillé pour ce salon"
              value={String(minAge)}
              onChange={(val) => setMinAge(Number(val) as AgeRating)}
              options={AGE_RATING_OPTIONS.map((opt) => ({
                value: String(opt.value),
                label: opt.label,
              }))}
              className="w-full min-h-[44px] px-3.5 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-sm text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Salon Profile Photo */}
          <div className="p-4 bg-white/90 dark:bg-stone-900/80 border border-stone-200 dark:border-stone-700 rounded-xl flex flex-col sm:flex-row sm:items-center gap-4">
            {sanitizeMediaUrl(avatarUrl) && !avatarPreviewFailed ? (
              <img
                src={sanitizeMediaUrl(avatarUrl)}
                alt={name || 'Photo du salon'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarPreviewFailed(true)}
                className="w-16 h-16 rounded-xl object-cover border border-stone-300 dark:border-stone-700 shrink-0"
              />
            ) : (
              <div
                style={{
                  backgroundColor: activePalette.softBg,
                  color: activePalette.textAccent,
                  borderColor: activePalette.borderTint,
                }}
                className="w-16 h-16 rounded-xl border flex items-center justify-center font-display text-2xl shrink-0"
              >
                {(name.trim() || 'S').slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="text-xs font-medium text-stone-800 dark:text-stone-200">
                  Image d’accueil du salon (facultative)
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Affichée dans la barre latérale, sur la carte et en tête du salon.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  style={{ backgroundColor: activePalette.accent }}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-white rounded-xl hover:brightness-95 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{avatarBusy ? 'Préparation…' : 'Choisir une image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileChange}
                    className="sr-only"
                  />
                </label>

                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarUrl('');
                      setAvatarPreviewFailed(false);
                    }}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl hover:border-red-300 dark:hover:border-red-700 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Retirer</span>
                  </button>
                )}
              </div>

              <input
                type="url"
                aria-label="Lien d’image pour le salon"
                maxLength={FIELD_LIMITS.avatarUrl.max}
                value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                onChange={(e) => {
                  setAvatarUrl(e.target.value);
                  setAvatarPreviewFailed(false);
                }}
                placeholder="Ou coller un lien d’image (https://…)"
                className="w-full px-3 py-1.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-xl text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#6088C2]"
              />
            </div>
          </div>

          {/* Name */}
          <div>
            <div className="flex items-baseline justify-between mb-1.5">
              <label htmlFor="salon-name" className="text-sm font-medium text-stone-800 dark:text-stone-200">
                Nom du salon *
              </label>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {name.length}/{FIELD_LIMITS.salonName.max}
              </span>
            </div>
            <input
              id="salon-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.salonName.max}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Le Cercle des Carnets de Nuit…"
              className="w-full px-4 py-2.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-xl font-display text-lg text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#6088C2]"
            />
          </div>

          {/* Description */}
          <div>
            <div className="flex items-baseline justify-between mb-1.5">
              <label htmlFor="salon-desc" className="text-sm font-medium text-stone-800 dark:text-stone-200">
                Esprit et présentation du lieu *
              </label>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {description.length}/{FIELD_LIMITS.salonDescription.max}
              </span>
            </div>
            <textarea
              id="salon-desc"
              required
              rows={3}
              maxLength={FIELD_LIMITS.salonDescription.max}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Expliquez quels types de récits, de romans ou d’échanges trouvent leur place ici…"
              className="w-full px-4 py-2.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-xl text-sm leading-relaxed text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#6088C2]"
            />
          </div>

          {/* Admission Rules */}
          <div className="bg-white/90 dark:bg-stone-900/80 border border-stone-200 dark:border-stone-700 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="salon-rules"
                className="text-sm font-medium text-stone-900 dark:text-stone-100 inline-flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2]" />
                <span>
                  Règles d’admission ({visibility === 'private' ? 'salon privé' : 'salon public'})
                </span>
              </label>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {admissionRules.length}/{FIELD_LIMITS.salonAdmissionRules.max}
              </span>
            </div>
            <textarea
              id="salon-rules"
              rows={2}
              maxLength={FIELD_LIMITS.salonAdmissionRules.max}
              value={admissionRules}
              onChange={(e) => setAdmissionRules(e.target.value)}
              placeholder={
                visibility === 'private'
                  ? 'Ex. Indiquez dans votre demande quel genre de texte vous aimez lire ou écrire.'
                  : 'Ex. Restez attentif au ton de chacun et partagez vos textes avec sincérité.'
              }
              className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-xl text-sm leading-relaxed text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#6088C2]"
            />
          </div>

          {/* Optional Prompt Question */}
          <div>
            <div className="flex items-baseline justify-between mb-1.5">
              <label htmlFor="salon-prompt" className="text-sm font-medium text-stone-800 dark:text-stone-200">
                Question d’ouverture posée sur la table (facultative)
              </label>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {promptQuestion.length}/{FIELD_LIMITS.salonPrompt.max}
              </span>
            </div>
            <input
              id="salon-prompt"
              type="text"
              maxLength={FIELD_LIMITS.salonPrompt.max}
              value={promptQuestion}
              onChange={(e) => setPromptQuestion(e.target.value)}
              placeholder="Ex. Quel souvenir ou chapitre vous habite cette semaine ?"
              className="w-full px-4 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-xl text-sm text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#6088C2]"
            />
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="text-sm text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl px-4 py-2.5"
        >
          {error}
        </p>
      )}
    </AppModal>
  );
}
