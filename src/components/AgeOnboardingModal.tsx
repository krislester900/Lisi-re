import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatFriendlyFirestoreError, updateUserAgeProfile } from '../lib/storyService';
import { FIELD_LIMITS } from '../types/story';
import { AppModal } from './AppModal';

interface AgeOnboardingModalProps {
  isOpen: boolean;
  onDismiss: () => void;
  onSaved?: (age: number) => void;
}

export function AgeOnboardingModal({ isOpen, onDismiss, onSaved }: AgeOnboardingModalProps) {
  const { user, profile } = useAuth();
  const [ageInput, setAgeInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = Number(ageInput.trim());
    if (
      !Number.isFinite(parsed) ||
      !Number.isInteger(parsed) ||
      parsed < FIELD_LIMITS.userAge.min ||
      parsed > FIELD_LIMITS.userAge.max
    ) {
      setError(
        `Indiquez votre âge en nombre entier entre ${FIELD_LIMITS.userAge.min} et ${FIELD_LIMITS.userAge.max} ans.`
      );
      return;
    }

    setSaving(true);
    try {
      const saved = await updateUserAgeProfile(user.uid, parsed);
      onSaved?.(saved);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible d’enregistrer votre âge.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      open={isOpen}
      onClose={onDismiss}
      asForm
      onSubmit={handleSubmit}
      size="md"
      disableClose={saving}
      titleId="age-onboarding-title"
      closeLabel="Compléter plus tard"
      kicker="Cadre du compte · Âge privé"
      title="Adapter Lisière à votre âge"
      footer={
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onDismiss}
            className="min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded-xl"
          >
            Plus tard
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B365D] dark:bg-[#3B629B] rounded-xl hover:bg-[#132744] dark:hover:bg-[#2F5183] disabled:opacity-60 inline-flex items-center gap-1.5 shadow-sm"
          >
            <UserCheck className="w-4 h-4" />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer mon âge'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
          Bienvenue{profile?.displayName ? `, ${profile.displayName}` : ''}. Renseignez votre âge (confidentiel, jamais affiché publiquement) afin que les salons ne vous proposent que des récits et fils adaptés.
        </p>

        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3.5 space-y-2 text-xs text-stone-600 dark:text-stone-300">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              Même lorsque votre âge autorise la lecture, un avertissement <strong>« Contenu mature »</strong> s’affichera systématiquement avant d’ouvrir un texte sensible.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2] shrink-0 mt-0.5" />
            <span>
              Modifiable à tout moment dans <strong>Profils &rarr; Modifier mon profil</strong>.
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor="onboarding-user-age"
            className="block text-sm font-medium text-stone-800 dark:text-stone-200 mb-1.5"
          >
            Votre âge (en années)
          </label>
          <input
            id="onboarding-user-age"
            type="number"
            min={FIELD_LIMITS.userAge.min}
            max={FIELD_LIMITS.userAge.max}
            step={1}
            required
            autoFocus
            value={ageInput}
            onChange={(e) => setAgeInput(e.target.value)}
            placeholder="Ex. 24"
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-xl text-base text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#6088C2]"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2"
          >
            {error}
          </p>
        )}
      </div>
    </AppModal>
  );
}
