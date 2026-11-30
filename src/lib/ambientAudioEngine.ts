import { useCallback, useEffect, useRef, useState } from 'react';

export type AmbientSoundId = 'rain' | 'fireplace' | 'cafe' | 'train' | 'waves';

export interface AmbientSoundOption {
  id: AmbientSoundId;
  label: string;
  description: string;
}

export const AMBIENT_SOUND_OPTIONS: AmbientSoundOption[] = [
  {
    id: 'rain',
    label: 'Pluie sur la vitre',
    description: 'Averse douce et régulière',
  },
  {
    id: 'fireplace',
    label: 'Cheminée',
    description: 'Foyer chaud et légers crépitements',
  },
  {
    id: 'cafe',
    label: 'Café calme',
    description: 'Murmure feutré d’une salle tranquille',
  },
  {
    id: 'train',
    label: 'Train de nuit',
    description: 'Roulement rythmé sur les rails',
  },
  {
    id: 'waves',
    label: 'Vagues',
    description: 'Ressac lent sur le rivage',
  },
];

export type AmbientLevelsMap = Record<AmbientSoundId, number>;

export const DEFAULT_AMBIENT_LEVELS: AmbientLevelsMap = {
  rain: 0,
  fireplace: 0,
  cafe: 0,
  train: 0,
  waves: 0,
};

interface ChannelNodeHandle {
  gain: GainNode;
  cleanup: () => void;
}

function createNoiseBuffer(ctx: AudioContext, seconds: number, color: 'pink' | 'brown'): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (color === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
    return buffer;
  }

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = Math.max(-1, Math.min(1, out * 0.11));
  }
  return buffer;
}

function createCrackleBuffer(ctx: AudioContext, seconds = 6): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let decay = 0;
  for (let i = 0; i < length; i += 1) {
    if (Math.random() < 0.0018) {
      decay = (Math.random() * 0.7 + 0.2) * (Math.random() > 0.5 ? 1 : -1);
    }
    data[i] = decay;
    decay *= 0.92;
  }
  return buffer;
}

function buildChannel(
  ctx: AudioContext,
  master: GainNode,
  id: AmbientSoundId
): ChannelNodeHandle {
  const channelGain = ctx.createGain();
  channelGain.gain.value = 0;
  channelGain.connect(master);

  const sources: AudioBufferSourceNode[] = [];
  const oscillators: OscillatorNode[] = [];
  const timers: number[] = [];

  if (id === 'rain') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 5, 'pink');
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.65;

    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = createNoiseBuffer(ctx, 5, 'brown');
    lowSrc.loop = true;

    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.35;

    src.connect(filter);
    filter.connect(channelGain);
    lowSrc.connect(lowGain);
    lowGain.connect(channelGain);

    src.start();
    lowSrc.start();
    sources.push(src, lowSrc);
  } else if (id === 'fireplace') {
    const rumble = ctx.createBufferSource();
    rumble.buffer = createNoiseBuffer(ctx, 6, 'brown');
    rumble.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 260;

    const crackle = ctx.createBufferSource();
    crackle.buffer = createCrackleBuffer(ctx, 6);
    crackle.loop = true;

    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'bandpass';
    crackleFilter.frequency.value = 2800;
    crackleFilter.Q.value = 1.2;

    const crackleGain = ctx.createGain();
    crackleGain.gain.value = 0.45;

    rumble.connect(rumbleFilter);
    rumbleFilter.connect(channelGain);
    crackle.connect(crackleFilter);
    crackleFilter.connect(crackleGain);
    crackleGain.connect(channelGain);

    rumble.start();
    crackle.start();
    sources.push(rumble, crackle);
  } else if (id === 'cafe') {
    const murmur = ctx.createBufferSource();
    murmur.buffer = createNoiseBuffer(ctx, 6, 'pink');
    murmur.loop = true;

    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'bandpass';
    lowFilter.frequency.value = 460;
    lowFilter.Q.value = 0.85;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.28;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(lowFilter.frequency);

    const warmth = ctx.createGain();
    warmth.gain.value = 0.72;

    murmur.connect(lowFilter);
    lowFilter.connect(warmth);
    warmth.connect(channelGain);

    murmur.start();
    lfo.start();
    sources.push(murmur);
    oscillators.push(lfo);
  } else if (id === 'train') {
    const bed = ctx.createBufferSource();
    bed.buffer = createNoiseBuffer(ctx, 6, 'brown');
    bed.loop = true;

    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 220;

    const pulseGain = ctx.createGain();
    pulseGain.gain.value = 0.65;

    bed.connect(bedFilter);
    bedFilter.connect(pulseGain);
    pulseGain.connect(channelGain);
    bed.start();
    sources.push(bed);

    // Classic two-beat rail cadence: ta-dum ... ta-dum
    const triggerRailPulse = () => {
      if (ctx.state !== 'running') return;
      const now = ctx.currentTime;
      pulseGain.gain.cancelScheduledValues(now);
      pulseGain.gain.setValueAtTime(0.58, now);
      pulseGain.gain.linearRampToValueAtTime(0.95, now + 0.06);
      pulseGain.gain.linearRampToValueAtTime(0.6, now + 0.16);
      pulseGain.gain.linearRampToValueAtTime(0.9, now + 0.25);
      pulseGain.gain.linearRampToValueAtTime(0.58, now + 0.42);
    };
    const interval = window.setInterval(triggerRailPulse, 1350);
    timers.push(interval);
  } else if (id === 'waves') {
    const surf = ctx.createBufferSource();
    surf.buffer = createNoiseBuffer(ctx, 7, 'pink');
    surf.loop = true;

    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 620;

    const swellGain = ctx.createGain();
    swellGain.gain.value = 0.45;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11; // ~9s ocean swell

    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 0.35;
    lfo.connect(lfoAmp);
    lfoAmp.connect(swellGain.gain);

    const lfoFreq = ctx.createGain();
    lfoFreq.gain.value = 380;
    lfo.connect(lfoFreq);
    lfoFreq.connect(surfFilter.frequency);

    surf.connect(surfFilter);
    surfFilter.connect(swellGain);
    swellGain.connect(channelGain);

    surf.start();
    lfo.start();
    sources.push(surf);
    oscillators.push(lfo);
  }

  return {
    gain: channelGain,
    cleanup: () => {
      timers.forEach((t) => window.clearInterval(t));
      sources.forEach((s) => {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // Ignore already-stopped nodes
        }
      });
      oscillators.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // Ignore already-stopped oscillators
        }
      });
      try {
        channelGain.disconnect();
      } catch {
        // Ignore
      }
    },
  };
}

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channels = new Map<AmbientSoundId, ChannelNodeHandle>();
  private muted = false;
  private levels: AmbientLevelsMap = { ...DEFAULT_AMBIENT_LEVELS };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Browser autoplay policy may require direct gesture
      });
    }
    return this.ctx;
  }

  public setLevel(id: AmbientSoundId, rawLevel: number): void {
    const level = Math.max(0, Math.min(1, rawLevel));
    this.levels[id] = level;

    if (level <= 0.005) {
      const existing = this.channels.get(id);
      if (existing && this.ctx) {
        const now = this.ctx.currentTime;
        existing.gain.gain.setTargetAtTime(0, now, 0.08);
        window.setTimeout(() => {
          if (this.levels[id] <= 0.005) {
            existing.cleanup();
            this.channels.delete(id);
          }
        }, 280);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    let handle = this.channels.get(id);
    if (!handle) {
      handle = buildChannel(ctx, this.masterGain, id);
      this.channels.set(id, handle);
    }
    const now = ctx.currentTime;
    // Gentle non-linear curve so low sliders remain very soft under music
    const targetGain = Math.pow(level, 1.4) * 0.45;
    handle.gain.gain.setTargetAtTime(targetGain, now, 0.12);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.08);
    }
  }

  public stopAll(): void {
    this.levels = { ...DEFAULT_AMBIENT_LEVELS };
    this.channels.forEach((handle) => handle.cleanup());
    this.channels.clear();
  }

  public dispose(): void {
    this.stopAll();
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore close errors
      });
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export function useAmbientSoundscapes(active: boolean) {
  const [levels, setLevels] = useState<AmbientLevelsMap>({ ...DEFAULT_AMBIENT_LEVELS });
  const [muted, setMuted] = useState(false);
  const engineRef = useRef<AmbientAudioEngine | null>(null);

  if (!engineRef.current) {
    engineRef.current = new AmbientAudioEngine();
  }

  useEffect(() => {
    if (!active) {
      engineRef.current?.stopAll();
      setLevels({ ...DEFAULT_AMBIENT_LEVELS });
    }
  }, [active]);

  useEffect(() => {
    const engine = engineRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  const setChannelLevel = useCallback((id: AmbientSoundId, level: number) => {
    const clamped = Math.max(0, Math.min(1, level));
    setLevels((prev) => ({ ...prev, [id]: clamped }));
    engineRef.current?.setLevel(id, clamped);
  }, []);

  const toggleChannel = useCallback((id: AmbientSoundId) => {
    setLevels((prev) => {
      const nextLevel = prev[id] > 0 ? 0 : 0.45;
      engineRef.current?.setLevel(id, nextLevel);
      return { ...prev, [id]: nextLevel };
    });
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const stopAll = useCallback(() => {
    setLevels({ ...DEFAULT_AMBIENT_LEVELS });
    engineRef.current?.stopAll();
  }, []);

  const activeCount = Object.values(levels).filter((v) => v > 0.01).length;

  return {
    levels,
    muted,
    activeCount,
    setChannelLevel,
    toggleChannel,
    toggleMuted,
    stopAll,
  };
}
