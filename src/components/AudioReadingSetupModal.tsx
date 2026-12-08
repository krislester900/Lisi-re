import React, { useEffect, useRef, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  BookOpen,
  CarFront,
  Check,
  Headphones,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { AppModal } from './AppModal';
import { LisiereSelect } from './LisiereSelect';
import {
  AUDIO_READING_FORMATS,
  AudioReadingFormat,
  SPEECH_RATES,
  StoryAudioDescriptionController,
  VOICE_PROFILES,
  VoiceEngineMode,
  VoiceProfileId,
} from './ReadingAudioDescriptionBar';

const FORMAT_ICONS: Record<
  AudioReadingFormat,
  React.ComponentType<{ className?: string }>
> = {
  story: CarFront,
  complete: BookOpen,
  audiodescription: Accessibility,
};

interface AudioReadingSetupModalProps {
  open: boolean;
  onClose: () => void;
  storyTitle: string;
  controller: StoryAudioDescriptionController;
  paragraphFocusMode: boolean;
  defaultOpenListeningScreen?: boolean;
  isUpdatingActiveSession?: boolean;
  onConfirmLaunch: (result: {
    format: AudioReadingFormat;
    openListeningScreen: boolean;
    paragraphFocus: boolean;
  }) => void;
}

export function AudioReadingSetupModal({
  open,
  onClose,
  storyTitle,
  controller,
  paragraphFocusMode,
  defaultOpenListeningScreen = false,
  isUpdatingActiveSession = false,
  onConfirmLaunch,
}: AudioReadingSetupModalProps) {
  const [draftFormat, setDraftFormat] = useState<AudioReadingFormat>(controller.audioFormat);
  const [draftVoiceEngine, setDraftVoiceEngine] = useState<VoiceEngineMode>(
    controller.voiceEngine
  );
  const [draftVoiceId, setDraftVoiceId] = useState<VoiceProfileId>(controller.voiceProfileId);
  const [draftVoiceURI, setDraftVoiceURI] = useState<string>(controller.selectedVoiceURI);
  const [draftRate, setDraftRate] = useState<number>(controller.speechRate);
  const [draftOpenScreen, setDraftOpenScreen] = useState<boolean>(
    defaultOpenListeningScreen || controller.audioFormat === 'story'
  );

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setDraftFormat(controller.audioFormat);
    setDraftVoiceEngine(controller.voiceEngine);
    setDraftVoiceId(controller.voiceProfileId);
    setDraftVoiceURI(controller.selectedVoiceURI);
    setDraftRate(controller.speechRate);
    setDraftOpenScreen(defaultOpenListeningScreen || controller.audioFormat === 'story');
  }, [
    open,
    controller.audioFormat,
    controller.voiceEngine,
    controller.voiceProfileId,
    controller.selectedVoiceURI,
    controller.speechRate,
    defaultOpenListeningScreen,
  ]);

  const handleSelectFormat = (fmt: AudioReadingFormat) => {
    setDraftFormat(fmt);
    if (fmt === 'story') {
      setDraftOpenScreen(true);
    } else if (!defaultOpenListeningScreen) {
      setDraftOpenScreen(false);
    }
  };

  const handleConfirmOk = () => {
    controller.applyAndLaunch({
      format: draftFormat,
      voiceEngine: draftVoiceEngine,
      voiceProfileId: draftVoiceId,
      selectedVoiceURI: draftVoiceURI,
      speechRate: draftRate,
      startPlayback: true,
      keepPosition: isUpdatingActiveSession && controller.isPlaying,
    });
    onConfirmLaunch({
      format: draftFormat,
      openListeningScreen: draftOpenScreen,
      paragraphFocus: paragraphFocusMode,
    });
  };

  const isUpdating = isUpdatingActiveSession && controller.isPlaying;

  const footerContent = (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-3.5 rounded-full text-xs font-medium text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
        >
          Annuler
        </button>

        {isUpdating && (
          <>
            <button
              type="button"
              onClick={() => {
                controller.restartWithDescription();
                onClose();
              }}
              aria-label="Reprendre depuis le début"
              title="Reprendre depuis le début"
              className="min-h-[44px] min-w-[44px] sm:px-3 rounded-full text-xs font-medium text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Début</span>
            </button>
            <button
              type="button"
              onClick={() => {
                controller.stop();
                onClose();
              }}
              aria-label="Arrêter la lecture audio"
              title="Arrêter la lecture audio"
              className="min-h-[44px] min-w-[44px] sm:px-3 rounded-full text-xs font-medium text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              <span className="hidden sm:inline">Arrêter</span>
            </button>
          </>
        )}
      </div>

      <button
        type="button"
        disabled={!controller.isSupported}
        onClick={handleConfirmOk}
        className="min-h-[44px] px-6 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-950 text-xs sm:text-sm font-medium hover:opacity-90 active:scale-[0.98] transition-all inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-40 shrink-0"
      >
        {isUpdating ? (
          <Check className="w-4 h-4 shrink-0" />
        ) : (
          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
        )}
        <span>{isUpdating ? 'Appliquer' : 'Écouter'}</span>
      </button>
    </div>
  );

  return (
    <AppModal
      open={open}
      onClose={onClose}
      size="md"
      zIndexClass="z-[80]"
      titleId="audio-reading-setup-title"
      kicker="Lecture audio"
      title={storyTitle}
      footer={footerContent}
      canvasClassName="bg-[#FAF8F5] dark:bg-[#0D1017] text-stone-900 dark:text-slate-100 border-stone-200/80 dark:border-white/[0.08]"
      headerClassName="bg-[#FAF8F5] dark:bg-[#0D1017] border-stone-200/70 dark:border-white/[0.07]"
      footerClassName="bg-[#FAF8F5] dark:bg-[#0D1017] border-stone-200/70 dark:border-white/[0.07]"
      bodyClassName="px-5 sm:px-6 py-5 space-y-6"
      kickerClassName="text-stone-400 dark:text-slate-500"
      titleClassName="text-stone-900 dark:text-slate-100"
      closeButtonClassName="border-transparent bg-transparent text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06]"
      closeLabel="Fermer"
    >
      {!controller.isSupported ? (
        <div className="p-4 rounded-2xl border border-stone-200/80 dark:border-white/[0.08] bg-white dark:bg-[#121621] text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
          Synthèse vocale indisponible sur ce navigateur.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Format de lecture */}
          <section className="space-y-2.5">
            <span className="block text-[11px] uppercase tracking-[0.14em] font-medium text-stone-400 dark:text-slate-500">
              Format
            </span>
            <div className="rounded-2xl bg-white dark:bg-[#121621] border border-stone-200/75 dark:border-white/[0.07] divide-y divide-stone-200/60 dark:divide-white/[0.06] overflow-hidden">
              {AUDIO_READING_FORMATS.map((fmt) => {
                const active = draftFormat === fmt.id;
                const Icon = FORMAT_ICONS[fmt.id];
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectFormat(fmt.id)}
                    className={`w-full min-h-[56px] px-4 py-3 text-left transition-colors flex items-center gap-3.5 ${
                      active
                        ? 'bg-stone-900/[0.03] dark:bg-white/[0.04]'
                        : 'hover:bg-stone-900/[0.02] dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        active
                          ? 'text-stone-900 dark:text-white'
                          : 'text-stone-400 dark:text-slate-500'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <span
                        className={`block text-sm font-medium transition-colors ${
                          active
                            ? 'text-stone-900 dark:text-white'
                            : 'text-stone-700 dark:text-slate-300'
                        }`}
                      >
                        {fmt.shortLabel}
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-slate-400 truncate mt-0.5">
                        {fmt.description}
                      </span>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        active
                          ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-950'
                          : 'border border-stone-300 dark:border-white/20'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" strokeWidth={2.5} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Voix & Rythme */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.14em] font-medium text-stone-400 dark:text-slate-500">
                Voix &amp; rythme
              </span>
              <button
                type="button"
                disabled={controller.isLoadingAudio}
                onClick={() =>
                  controller.testVoice(
                    draftVoiceId,
                    draftVoiceEngine,
                    draftVoiceURI,
                    draftRate
                  )
                }
                className="min-h-[34px] px-2.5 -mr-1.5 rounded-full text-xs font-medium text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
              >
                {controller.isLoadingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {controller.isLoadingAudio
                    ? 'Préparation…'
                    : controller.isTestingVoice
                      ? 'Aperçu…'
                      : 'Tester'}
                </span>
              </button>
            </div>

            {/* Moteur vocal */}
            <div className="p-1 rounded-xl bg-stone-200/55 dark:bg-white/[0.05] grid grid-cols-2 gap-1">
              <button
                type="button"
                aria-pressed={draftVoiceEngine === 'neural'}
                onClick={() => {
                  controller.clearVoiceError();
                  setDraftVoiceEngine('neural');
                }}
                className={`min-h-[42px] px-3 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-2 whitespace-nowrap ${
                  draftVoiceEngine === 'neural'
                    ? 'bg-white dark:bg-[#1C2232] text-stone-900 dark:text-white shadow-xs'
                    : 'text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Voix humaine IA</span>
              </button>

              <button
                type="button"
                disabled={!controller.isBrowserSpeechSupported}
                aria-pressed={draftVoiceEngine === 'browser'}
                onClick={() => {
                  controller.clearVoiceError();
                  setDraftVoiceEngine('browser');
                }}
                className={`min-h-[42px] px-3 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-40 ${
                  draftVoiceEngine === 'browser'
                    ? 'bg-white dark:bg-[#1C2232] text-stone-900 dark:text-white shadow-xs'
                    : 'text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>Voix appareil</span>
              </button>
            </div>

            {controller.voiceError && (
              <div className="rounded-xl border border-rose-300/70 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{controller.voiceError}</span>
                </div>
                {controller.isBrowserSpeechSupported && draftVoiceEngine === 'neural' && (
                  <button
                    type="button"
                    onClick={() => {
                      controller.clearVoiceError();
                      setDraftVoiceEngine('browser');
                      controller.setVoiceEngine('browser');
                    }}
                    className="shrink-0 underline font-medium hover:opacity-80 whitespace-nowrap"
                  >
                    Voix appareil
                  </button>
                )}
              </div>
            )}

            {/* Profil de voix */}
            <div className="p-1 rounded-xl bg-stone-200/45 dark:bg-white/[0.04] grid grid-cols-2 sm:grid-cols-4 gap-1">
              {VOICE_PROFILES.map((voiceProfile) => {
                const active = draftVoiceId === voiceProfile.id;
                return (
                  <button
                    key={voiceProfile.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDraftVoiceId(voiceProfile.id)}
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-center transition-all ${
                      active
                        ? 'bg-white dark:bg-[#1C2232] text-stone-900 dark:text-white shadow-xs'
                        : 'text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="block text-xs font-medium">{voiceProfile.label}</span>
                    <span className="block text-[10px] opacity-65">{voiceProfile.tone}</span>
                  </button>
                );
              })}
            </div>

            {draftVoiceEngine === 'browser' && controller.frenchVoices.length > 1 && (
              <LisiereSelect
                ariaLabel="Voix système"
                sheetTitle="Voix du téléphone"
                value={draftVoiceURI}
                onChange={setDraftVoiceURI}
                options={[
                  { value: '', label: 'Voix système : Automatique' },
                  ...controller.frenchVoices.map((voice) => ({
                    value: voice.voiceURI,
                    label: voice.name,
                  })),
                ]}
                className="min-h-[42px] w-full px-3.5 py-1.5 rounded-xl border border-stone-200/80 dark:border-white/[0.08] bg-white dark:bg-[#121621] text-xs text-stone-800 dark:text-slate-200 hover:border-stone-400 dark:hover:border-white/20"
              />
            )}

            {/* Rythme de lecture */}
            <div className="flex items-center gap-3 pt-0.5">
              <span className="text-xs text-stone-500 dark:text-slate-400 shrink-0">
                Vitesse
              </span>
              <div className="flex-1 p-1 rounded-xl bg-stone-200/45 dark:bg-white/[0.04] grid grid-cols-4 gap-1">
                {SPEECH_RATES.map((rateOpt) => {
                  const active = draftRate === rateOpt.value;
                  return (
                    <button
                      key={rateOpt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDraftRate(rateOpt.value)}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-medium tabular-nums transition-all ${
                        active
                          ? 'bg-white dark:bg-white text-stone-900 dark:text-stone-950 shadow-xs'
                          : 'text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      {rateOpt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Écran d'écoute plein écran */}
          <div className="pt-4 border-t border-stone-200/70 dark:border-white/[0.07]">
            <button
              type="button"
              role="switch"
              aria-checked={draftOpenScreen}
              onClick={() => setDraftOpenScreen((prev) => !prev)}
              className="w-full min-h-[44px] py-1 text-left flex items-center justify-between gap-4 group"
            >
              <span className="flex items-center gap-3 min-w-0">
                <Headphones className="w-4 h-4 text-stone-400 dark:text-slate-500 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs sm:text-sm font-medium text-stone-800 dark:text-slate-200">
                    Écran d’écoute épuré
                  </span>
                  <span className="block text-[11px] text-stone-400 dark:text-slate-500 truncate">
                    Lecture immersive plein écran
                  </span>
                </span>
              </span>

              <span
                aria-hidden="true"
                className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 inline-flex items-center ${
                  draftOpenScreen
                    ? 'bg-stone-900 dark:bg-white'
                    : 'bg-stone-300/80 dark:bg-white/15'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full bg-white dark:bg-stone-950 shadow-xs transition-transform ${
                    draftOpenScreen ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      )}
    </AppModal>
  );
}
