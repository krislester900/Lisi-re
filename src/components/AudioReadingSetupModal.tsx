import React, { useEffect, useRef, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  BookOpen,
  CarFront,
  Check,
  Headphones,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { AppModal } from './AppModal';
import {
  AUDIO_READING_FORMATS,
  AudioReadingFormat,
  SPEECH_RATES,
  StoryAudioDescriptionController,
  VOICE_PROFILES,
  VoiceEngineMode,
  VoiceProfileId,
} from './ReadingAudioDescriptionBar';

interface AudioThemePalette {
  kicker: string;
  canvasClass: string;
  headerClass: string;
  footerClass: string;
  kickerClass: string;
  titleClass: string;
  closeBtnClass: string;
  cardIdleClass: string;
  cardActiveClass: string;
  primaryBtnClass: string;
  secondaryBtnClass: string;
  badgeBoxClass: string;
}

const FORMAT_THEMES: Record<AudioReadingFormat, AudioThemePalette> = {
  story: {
    kicker: 'Livre audio',
    canvasClass: 'bg-[#0F172A] text-slate-100 border-[#24344D]',
    headerClass: 'bg-[#152036] border-[#24344D]',
    footerClass: 'bg-[#152036] border-[#24344D]',
    kickerClass: 'text-sky-300',
    titleClass: 'text-white',
    closeBtnClass:
      'border-[#2D4160] bg-[#1C2A45] text-slate-200 hover:text-white hover:border-sky-400/60',
    cardIdleClass:
      'bg-[#17233B]/80 border-[#283B5C] text-slate-100 hover:border-sky-400/50',
    cardActiveClass:
      'bg-[#1E3256] border-sky-400 text-white ring-1 ring-sky-400',
    primaryBtnClass:
      'bg-sky-400 text-slate-950 border-sky-400 hover:bg-sky-300 font-semibold',
    secondaryBtnClass:
      'bg-[#1A2742] text-slate-100 border-[#2E4266] hover:border-sky-400/60',
    badgeBoxClass: 'bg-sky-400/15 text-sky-300 border border-sky-400/30',
  },
  complete: {
    kicker: 'Lecture complète',
    canvasClass:
      'bg-[#FBF9F5] dark:bg-[#1A1714] text-stone-900 dark:text-stone-100 border-stone-200 dark:border-stone-800',
    headerClass:
      'bg-white dark:bg-[#141210] border-stone-200 dark:border-stone-800',
    footerClass:
      'bg-white dark:bg-[#141210] border-stone-200 dark:border-stone-800',
    kickerClass: 'text-[#1B365D] dark:text-sky-300',
    titleClass: 'text-stone-900 dark:text-stone-100',
    closeBtnClass:
      'border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white',
    cardIdleClass:
      'bg-white dark:bg-stone-900/90 border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100 hover:border-[#1B365D]/60 dark:hover:border-sky-400/60',
    cardActiveClass:
      'bg-[#F3F6FA] dark:bg-[#1E2A3C] border-[#1B365D] dark:border-sky-400 text-stone-900 dark:text-white ring-1 ring-[#1B365D] dark:ring-sky-400',
    primaryBtnClass:
      'bg-[#1B365D] dark:bg-sky-500 text-white dark:text-slate-950 border-[#1B365D] dark:border-sky-400 hover:bg-[#132744] dark:hover:bg-sky-400 font-semibold',
    secondaryBtnClass:
      'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-[#1B365D]',
    badgeBoxClass:
      'bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 border border-[#CBD6E6] dark:border-stone-700',
  },
  audiodescription: {
    kicker: 'Audiodescription',
    canvasClass:
      'bg-[#EDF5F1] dark:bg-[#0F211C] text-[#112621] dark:text-[#E5F2ED] border-[#C6DDD2] dark:border-[#1E3B33]',
    headerClass:
      'bg-[#F7FBF9] dark:bg-[#122822] border-[#C6DDD2] dark:border-[#1E3B33]',
    footerClass:
      'bg-[#F7FBF9] dark:bg-[#122822] border-[#C6DDD2] dark:border-[#1E3B33]',
    kickerClass: 'text-[#135D4B] dark:text-emerald-300',
    titleClass: 'text-[#0E241E] dark:text-emerald-50',
    closeBtnClass:
      'border-[#BDD6CA] dark:border-[#24483E] bg-white/80 dark:bg-[#17332B] text-[#134E40] dark:text-emerald-100 hover:border-[#135D4B]',
    cardIdleClass:
      'bg-white/90 dark:bg-[#142D26] border-[#C6DDD2] dark:border-[#214239] text-[#112621] dark:text-emerald-50 hover:border-[#145344] dark:hover:border-emerald-300',
    cardActiveClass:
      'bg-[#DCEEE5] dark:bg-[#1A3B32] border-[#145344] dark:border-emerald-300 text-[#0C201B] dark:text-white ring-1 ring-[#145344] dark:ring-emerald-300',
    primaryBtnClass:
      'bg-[#145344] dark:bg-emerald-300 text-white dark:text-stone-950 border-[#145344] dark:border-emerald-300 hover:bg-[#0F4236] dark:hover:bg-emerald-200 font-semibold',
    secondaryBtnClass:
      'bg-white dark:bg-[#163129] text-[#112621] dark:text-emerald-100 border-[#BDD6CA] dark:border-[#24483E] hover:border-[#145344]',
    badgeBoxClass:
      'bg-[#DCEEE5] dark:bg-[#1A3B32] text-[#135D4B] dark:text-emerald-300 border border-[#B7D6C7] dark:border-[#275447]',
  },
};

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

  const theme = FORMAT_THEMES[draftFormat];
  const HeaderIcon = FORMAT_ICONS[draftFormat];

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

  const footerContent = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${theme.secondaryBtnClass}`}
        >
          Annuler
        </button>

        {isUpdatingActiveSession && controller.isPlaying && (
          <>
            <button
              type="button"
              onClick={() => {
                controller.restartWithDescription();
                onClose();
              }}
              aria-label="Reprendre depuis le début"
              title="Reprendre depuis le début"
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${theme.secondaryBtnClass}`}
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
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${theme.secondaryBtnClass}`}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span className="hidden sm:inline">Arrêter</span>
            </button>
          </>
        )}
      </div>

      <button
        type="button"
        disabled={!controller.isSupported}
        onClick={handleConfirmOk}
        className={`min-h-[44px] px-5 py-2 rounded-xl border text-xs sm:text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50 ${theme.primaryBtnClass}`}
      >
        <Check className="w-4 h-4 shrink-0" />
        <span>OK</span>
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
      kicker={theme.kicker}
      title={storyTitle}
      iconSlot={
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center ${theme.badgeBoxClass}`}
        >
          <HeaderIcon className="w-4 h-4" />
        </div>
      }
      footer={footerContent}
      canvasClassName={theme.canvasClass}
      headerClassName={theme.headerClass}
      footerClassName={theme.footerClass}
      kickerClassName={theme.kickerClass}
      titleClassName={theme.titleClass}
      closeButtonClassName={theme.closeBtnClass}
      closeLabel="Fermer"
    >
      {!controller.isSupported ? (
        <div className={`p-4 rounded-xl border text-sm leading-relaxed ${theme.cardIdleClass}`}>
          Synthèse vocale indisponible sur ce navigateur.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Format */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold">Format</span>
            <div className="grid grid-cols-1 gap-2">
              {AUDIO_READING_FORMATS.map((fmt) => {
                const active = draftFormat === fmt.id;
                const Icon = FORMAT_ICONS[fmt.id];
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectFormat(fmt.id)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center gap-3 ${
                      active ? theme.cardActiveClass : theme.cardIdleClass
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? theme.primaryBtnClass : theme.badgeBoxClass
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{fmt.shortLabel}</span>
                      <span className="block text-xs opacity-75 truncate">{fmt.description}</span>
                    </div>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Engine + Profile + Speed */}
          <div className="space-y-2.5 pt-3 border-t border-current/15">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Voix</span>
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
                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60 ${theme.secondaryBtnClass}`}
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

            {/* Voice Quality Engine */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={draftVoiceEngine === 'neural'}
                onClick={() => {
                  controller.clearVoiceError();
                  setDraftVoiceEngine('neural');
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-all flex items-center gap-2 ${
                  draftVoiceEngine === 'neural' ? theme.cardActiveClass : theme.cardIdleClass
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <div className="min-w-0">
                  <span className="block text-xs font-semibold truncate">Voix humaine IA</span>
                  <span className="block text-[11px] opacity-75 truncate">
                    Naturelle & expressive
                  </span>
                </div>
              </button>

              <button
                type="button"
                disabled={!controller.isBrowserSpeechSupported}
                aria-pressed={draftVoiceEngine === 'browser'}
                onClick={() => {
                  controller.clearVoiceError();
                  setDraftVoiceEngine('browser');
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-all flex items-center gap-2 disabled:opacity-40 ${
                  draftVoiceEngine === 'browser' ? theme.cardActiveClass : theme.cardIdleClass
                }`}
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <div className="min-w-0">
                  <span className="block text-xs font-semibold truncate">Voix appareil</span>
                  <span className="block text-[11px] opacity-75 truncate">
                    Locale & hors ligne
                  </span>
                </div>
              </button>
            </div>

            {controller.voiceError && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200 flex items-start justify-between gap-2">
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

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {VOICE_PROFILES.map((voiceProfile) => {
                const active = draftVoiceId === voiceProfile.id;
                return (
                  <button
                    key={voiceProfile.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDraftVoiceId(voiceProfile.id)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-center transition-all ${
                      active ? theme.cardActiveClass : theme.cardIdleClass
                    }`}
                  >
                    <span className="block text-xs font-semibold">{voiceProfile.label}</span>
                    <span className="block text-[10px] opacity-70">{voiceProfile.tone}</span>
                  </button>
                );
              })}
            </div>

            {draftVoiceEngine === 'browser' && controller.frenchVoices.length > 1 && (
              <select
                aria-label="Voix système"
                value={draftVoiceURI}
                onChange={(e) => setDraftVoiceURI(e.target.value)}
                className={`min-h-[38px] w-full px-3 py-1.5 rounded-xl border text-xs ${theme.secondaryBtnClass}`}
              >
                <option value="">Voix système : Automatique</option>
                {controller.frenchVoices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-4 gap-2 pt-1">
              {SPEECH_RATES.map((rateOpt) => {
                const active = draftRate === rateOpt.value;
                return (
                  <button
                    key={rateOpt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDraftRate(rateOpt.value)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
                      active ? theme.cardActiveClass : theme.cardIdleClass
                    }`}
                  >
                    {rateOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Car / Listening Screen toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={draftOpenScreen}
            onClick={() => setDraftOpenScreen((prev) => !prev)}
            className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
              draftOpenScreen ? theme.cardActiveClass : theme.cardIdleClass
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Headphones className="w-4 h-4 shrink-0" />
              <span className="text-xs font-medium">Écran d’écoute (voiture)</span>
            </span>
            <span className="text-[11px] font-semibold whitespace-nowrap shrink-0">
              {draftOpenScreen ? 'Activé' : 'Désactivé'}
            </span>
          </button>
        </div>
      )}
    </AppModal>
  );
}
