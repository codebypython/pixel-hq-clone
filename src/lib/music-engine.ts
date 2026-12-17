import type { AmbientChannels, ChiptunePreset } from './types';

export const CHIPTUNE_PRESETS: Array<{
  id: ChiptunePreset;
  name: string;
  bpm: number;
  description: string;
}> = [
  {
    id: 'lofi-8bit',
    name: 'Lo-fi 8-bit',
    bpm: 76,
    description: 'Warm triangle chords and mellow pixel melodies for steady coding.',
  },
  {
    id: 'cyber-sprint',
    name: 'Cyber Sprint',
    bpm: 118,
    description: 'Bright square-wave arpeggios and a driving retro bassline.',
  },
  {
    id: 'night-study',
    name: 'Night Study',
    bpm: 62,
    description: 'Sparse, dreamy 8-bit notes for quiet late-night focus.',
  },
];

type AmbientChannel = keyof AmbientChannels;
type NoiseColor = 'white' | 'pink' | 'brown';

interface ChiptunePattern {
  roots: readonly number[];
  melody: readonly (number | null)[];
  waveform: 'triangle' | 'square';
  noteLength: number;
  bassLength: number;
}

const AMBIENT_CHANNELS: readonly AmbientChannel[] = [
  'rain',
  'cafe',
  'ocean',
  'brown',
  'keystrokes',
];

const PATTERNS: Record<ChiptunePreset, ChiptunePattern> = {
  'lofi-8bit': {
    roots: [48, 45, 41, 43],
    melody: [
      72, null, 76, 79, null, 76, 74, null,
      72, 76, null, 81, 79, null, 76, null,
      69, null, 72, 76, null, 72, 69, null,
      71, 74, null, 79, 76, null, 74, null,
    ],
    waveform: 'triangle',
    noteLength: 1.25,
    bassLength: 3.4,
  },
  'cyber-sprint': {
    roots: [45, 41, 48, 43],
    melody: [
      69, 72, 76, 81, 76, 72, 76, 79,
      65, 69, 72, 77, 72, 69, 72, null,
      67, 72, 76, 79, 84, 79, 76, 72,
      67, 71, 74, 79, 74, 71, 74, null,
    ],
    waveform: 'square',
    noteLength: 0.78,
    bassLength: 1.65,
  },
  'night-study': {
    roots: [45, 41, 48, 43],
    melody: [
      76, null, null, 72, null, 69, null, null,
      72, null, 69, null, null, 65, null, null,
      67, null, null, 72, null, 76, null, null,
      74, null, 71, null, null, 67, null, null,
    ],
    waveform: 'triangle',
    noteLength: 2.2,
    bassLength: 5.5,
  },
};

const SCHEDULER_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SECONDS = 0.12;
const MIN_GAIN = 0.0001;

function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function midiFrequency(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function stopSource(source: AudioScheduledSourceNode): void {
  source.onended = null;
  try {
    source.stop();
  } catch {
    // A source may already have ended or never have started.
  }
  source.disconnect();
}

/** Owns all persistent nodes belonging to one ambient channel. */
class AmbientVoice {
  readonly output: GainNode;

  private readonly nodes = new Set<AudioNode>();
  private readonly sources = new Set<AudioScheduledSourceNode>();

  constructor(
    private readonly context: AudioContext,
    destination: AudioNode,
  ) {
    this.output = this.own(context.createGain());
    this.output.gain.value = 0;
    this.output.connect(destination);
  }

  own<T extends AudioNode>(node: T): T {
    this.nodes.add(node);
    return node;
  }

  source<T extends AudioScheduledSourceNode>(node: T): T {
    this.sources.add(node);
    return node;
  }

  setVolume(volume: number): void {
    const now = this.context.currentTime;
    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setTargetAtTime(volume, now, 0.025);
  }

  disconnect(): void {
    for (const source of this.sources) {
      stopSource(source);
    }
    this.sources.clear();

    for (const node of this.nodes) {
      node.disconnect();
    }
    this.nodes.clear();
  }
}

/**
 * Offline procedural audio engine. Constructing it does not allocate an
 * AudioContext, start playback, or access browser-only globals.
 */
export class PixelAudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private chiptuneGain: GainNode | null = null;

  private readonly ambient = new Map<AmbientChannel, AmbientVoice>();
  private readonly noiseBuffers = new Map<NoiseColor, AudioBuffer>();
  private readonly activeNotes = new Map<OscillatorNode, GainNode>();

  private sequencerTimer: ReturnType<typeof setInterval> | null = null;
  private currentPreset: ChiptunePreset | null = null;
  private chiptuneVolume = 0.5;
  private step = 0;
  private nextStepTime = 0;
  private stepDuration = 0;

  /** Call from a click, keypress, or other trusted user gesture. */
  ensureContext(): AudioContext {
    if (this.context?.state === 'closed') {
      this.stopAll();
      this.disconnectGraph();
    }

    if (!this.context) {
      if (typeof window === 'undefined') {
        throw new Error('Web Audio is only available in a browser.');
      }

      const browser = window as Window & {
        webkitAudioContext?: typeof AudioContext;
      };
      const Context = window.AudioContext ?? browser.webkitAudioContext;

      if (!Context) {
        throw new Error('This browser does not support the Web Audio API.');
      }

      const context = new Context();
      const master = context.createGain();
      const chiptuneGain = context.createGain();

      // Leave headroom for all five ambient voices and overlapping notes.
      master.gain.value = 0.72;
      chiptuneGain.gain.value = this.chiptuneVolume;
      chiptuneGain.connect(master);
      master.connect(context.destination);

      this.context = context;
      this.master = master;
      this.chiptuneGain = chiptuneGain;
    }

    const context = this.context;
    if (context.state === 'suspended') {
      // Resume synchronously within the gesture. A blocked attempt can be
      // retried by calling ensureContext() on the next user gesture.
      void context.resume().catch(() => undefined);
    }

    return context;
  }

  setAmbientChannel(channel: AmbientChannel, volume01: number): void {
    const volume = clampVolume(volume01);
    const existing = this.ambient.get(channel);

    if (volume === 0) {
      if (existing) {
        existing.disconnect();
        this.ambient.delete(channel);
      }
      return;
    }

    const context = this.ensureContext();
    const master = this.master;
    if (!master) return;

    const current = this.ambient.get(channel);
    if (current) {
      current.setVolume(volume);
      return;
    }

    const voice = new AmbientVoice(context, master);

    try {
      switch (channel) {
        case 'rain':
          this.createRain(context, voice);
          break;
        case 'cafe':
          this.createCafe(context, voice);
          break;
        case 'ocean':
          this.createOcean(context, voice);
          break;
        case 'brown':
          this.createBrown(context, voice);
          break;
        case 'keystrokes':
          this.createKeystrokes(context, voice);
          break;
      }

      voice.setVolume(volume);
      this.ambient.set(channel, voice);
    } catch (error) {
      voice.disconnect();
      throw error;
    }
  }

  setAllAmbient(channels: AmbientChannels): void {
    for (const channel of AMBIENT_CHANNELS) {
      this.setAmbientChannel(channel, channels[channel]);
    }
  }

  startChiptune(preset: ChiptunePreset, volume01: number): void {
    const definition = CHIPTUNE_PRESETS.find((item) => item.id === preset);
    if (!definition) {
      throw new Error(`Unknown chiptune preset: ${preset}`);
    }

    const context = this.ensureContext();
    this.stopChiptune();
    this.setChiptuneVolume(volume01);

    this.currentPreset = preset;
    this.step = 0;
    this.stepDuration = 60 / definition.bpm / 2;
    this.nextStepTime = context.currentTime + 0.025;

    this.scheduleChiptune();
    this.sequencerTimer = setInterval(() => {
      this.scheduleChiptune();
    }, SCHEDULER_INTERVAL_MS);
  }

  stopChiptune(): void {
    if (this.sequencerTimer !== null) {
      clearInterval(this.sequencerTimer);
      this.sequencerTimer = null;
    }

    this.currentPreset = null;
    this.step = 0;
    this.nextStepTime = 0;
    this.stepDuration = 0;

    for (const [oscillator, envelope] of this.activeNotes) {
      stopSource(oscillator);
      envelope.disconnect();
    }
    this.activeNotes.clear();
  }

  setChiptuneVolume(volume01: number): void {
    this.chiptuneVolume = clampVolume(volume01);

    if (!this.context || !this.chiptuneGain) return;

    const now = this.context.currentTime;
    const gain = this.chiptuneGain.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(this.chiptuneVolume, now, 0.018);
  }

  /** Stops every source and timer while retaining the reusable audio context. */
  stopAll(): void {
    this.stopChiptune();

    for (const voice of this.ambient.values()) {
      voice.disconnect();
    }
    this.ambient.clear();
    this.noiseBuffers.clear();
  }

  /** Releases the entire graph, including the underlying AudioContext. */
  async dispose(): Promise<void> {
    const context = this.context;
    this.stopAll();
    this.disconnectGraph();

    if (context && context.state !== 'closed') {
      await context.close();
    }
  }

  private disconnectGraph(): void {
    this.chiptuneGain?.disconnect();
    this.master?.disconnect();
    this.chiptuneGain = null;
    this.master = null;
    this.context = null;
    this.noiseBuffers.clear();
  }

  private getNoiseBuffer(
    context: AudioContext,
    color: NoiseColor,
  ): AudioBuffer {
    const cached = this.noiseBuffers.get(color);
    if (cached) return cached;

    const length = Math.floor(context.sampleRate * 8);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const samples = buffer.getChannelData(0);

    let brown = 0;
    let pink0 = 0;
    let pink1 = 0;
    let pink2 = 0;
    let peak = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      let sample: number;

      switch (color) {
        case 'pink':
          pink0 = 0.99765 * pink0 + white * 0.099046;
          pink1 = 0.963 * pink1 + white * 0.2965164;
          pink2 = 0.57 * pink2 + white * 1.0526913;
          sample = (pink0 + pink1 + pink2 + white * 0.1848) * 0.2;
          break;
        case 'brown':
          brown = (brown + white * 0.02) / 1.02;
          sample = brown * 3.5;
          break;
        default:
          sample = white;
      }

      samples[i] = sample;
      peak = Math.max(peak, Math.abs(sample));
    }

    // Normalize and taper the loop boundary to prevent periodic clicks.
    const scale = peak > 0 ? 0.95 / peak : 1;
    const fade = Math.floor(context.sampleRate * 0.006);

    for (let i = 0; i < length; i += 1) {
      const edge = Math.min(1, i / fade, (length - 1 - i) / fade);
      samples[i] *= scale * edge;
    }

    this.noiseBuffers.set(color, buffer);
    return buffer;
  }

  private createNoiseSource(
    context: AudioContext,
    voice: AmbientVoice,
    color: NoiseColor,
  ): AudioBufferSourceNode {
    const source = voice.source(context.createBufferSource());
    source.buffer = this.getNoiseBuffer(context, color);
    source.loop = true;
    return source;
  }

  private createFilter(
    context: AudioContext,
    voice: AmbientVoice,
    type: BiquadFilterType,
    frequency: number,
    resonance: number,
  ): BiquadFilterNode {
    const filter = voice.own(context.createBiquadFilter());
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = resonance;
    return filter;
  }

  private createGain(
    context: AudioContext,
    voice: AmbientVoice,
    value: number,
  ): GainNode {
    const gain = voice.own(context.createGain());
    gain.gain.value = value;
    return gain;
  }

  private modulate(
    context: AudioContext,
    voice: AmbientVoice,
    target: AudioParam,
    frequency: number,
    depth: number,
  ): void {
    const oscillator = voice.source(context.createOscillator());
    const amount = this.createGain(context, voice, depth);
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    oscillator.connect(amount);
    amount.connect(target);
    oscillator.start();
  }

  private createRain(context: AudioContext, voice: AmbientVoice): void {
    const noise = this.createNoiseSource(context, voice, 'pink');
    const highpass = this.createFilter(context, voice, 'highpass', 420, 0.55);
    const lowpass = this.createFilter(context, voice, 'lowpass', 6500, 0.45);
    const level = this.createGain(context, voice, 0.34);

    noise.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(level);
    level.connect(voice.output);
    noise.start(0, Math.random() * 4);
  }

  private createCafe(context: AudioContext, voice: AmbientVoice): void {
    const noise = this.createNoiseSource(context, voice, 'pink');
    const highpass = this.createFilter(context, voice, 'highpass', 130, 0.6);
    const lowpass = this.createFilter(context, voice, 'lowpass', 1050, 0.65);
    const murmur = this.createFilter(context, voice, 'peaking', 430, 0.85);
    const level = this.createGain(context, voice, 0.32);

    murmur.gain.value = 3;
    noise.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(murmur);
    murmur.connect(level);
    level.connect(voice.output);

    this.modulate(context, voice, lowpass.frequency, 0.17, 230);
    this.modulate(context, voice, murmur.frequency, 0.31, 95);
    this.modulate(context, voice, level.gain, 0.23, 0.055);
    noise.start(0, Math.random() * 4);
  }

  private createOcean(context: AudioContext, voice: AmbientVoice): void {
    const noise = this.createNoiseSource(context, voice, 'pink');
    const highpass = this.createFilter(context, voice, 'highpass', 55, 0.55);
    const lowpass = this.createFilter(context, voice, 'lowpass', 780, 0.65);
    const level = this.createGain(context, voice, 0.3);

    noise.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(level);
    level.connect(voice.output);

    this.modulate(context, voice, lowpass.frequency, 0.085, 560);
    this.modulate(context, voice, level.gain, 0.085, 0.12);
    noise.start(0, Math.random() * 4);
  }

  private createBrown(context: AudioContext, voice: AmbientVoice): void {
    const noise = this.createNoiseSource(context, voice, 'brown');
    const highpass = this.createFilter(context, voice, 'highpass', 28, 0.55);
    const lowpass = this.createFilter(context, voice, 'lowpass', 850, 0.5);
    const level = this.createGain(context, voice, 0.32);

    noise.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(level);
    level.connect(voice.output);
    noise.start(0, Math.random() * 4);
  }

  private createKeystrokes(context: AudioContext, voice: AmbientVoice): void {
    // Render a repeating mechanical typing pattern directly into an audio
    // buffer. No per-keystroke timers or short-lived nodes are necessary.
    const sampleRate = context.sampleRate;
    const duration = 12;
    const buffer = context.createBuffer(
      1,
      Math.floor(sampleRate * duration),
      sampleRate,
    );
    const samples = buffer.getChannelData(0);

    const addClick = (
      time: number,
      frequency: number,
      amplitude: number,
    ): void => {
      const start = Math.floor(time * sampleRate);
      const length = Math.floor(sampleRate * 0.045);

      for (let i = 0; i < length && start + i < samples.length; i += 1) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.001);
        const body = Math.sin(2 * Math.PI * frequency * t) * Math.exp(-105 * t);
        const transient = (Math.random() * 2 - 1) * Math.exp(-240 * t);
        const resonance =
          Math.sin(2 * Math.PI * frequency * 2.1 * t) * Math.exp(-165 * t);

        samples[start + i] +=
          amplitude * attack * (body * 0.48 + transient * 0.38 + resonance * 0.14);
      }
    };

    const rhythm = [0.13, 0.16, 0.12, 0.21, 0.14, 0.18, 0.32, 0.15];
    let time = 0.12;
    let index = 0;

    while (time < duration - 0.15) {
      const frequency = 460 + Math.random() * 260;
      const amplitude = 0.42 + Math.random() * 0.22;
      addClick(time, frequency, amplitude);
      addClick(time + 0.055 + Math.random() * 0.02, frequency * 1.28, amplitude * 0.32);

      time += (rhythm[index % rhythm.length] ?? 0.16) + Math.random() * 0.035;
      index += 1;
      if (index % 11 === 0) time += 0.48;
    }

    const source = voice.source(context.createBufferSource());
    const lowpass = this.createFilter(context, voice, 'lowpass', 3200, 0.55);
    const level = this.createGain(context, voice, 0.26);
    source.buffer = buffer;
    source.loop = true;
    source.connect(lowpass);
    lowpass.connect(level);
    level.connect(voice.output);
    source.start();
  }

  private scheduleChiptune(): void {
    const context = this.context;
    const preset = this.currentPreset;

    if (!context || !preset || !this.chiptuneGain || this.stepDuration <= 0) {
      return;
    }

    if (context.state === 'closed') {
      this.stopAll();
      this.disconnectGraph();
      return;
    }

    const now = context.currentTime;
    const pattern = PATTERNS[preset];

    // Skip missed steps after background-tab throttling rather than playing
    // an accumulated burst of notes when the tab becomes active again.
    if (this.nextStepTime < now) {
      const missed = Math.ceil((now - this.nextStepTime) / this.stepDuration);
      this.step = (this.step + missed) % pattern.melody.length;
      this.nextStepTime += missed * this.stepDuration;
    }

    while (this.nextStepTime < now + SCHEDULE_AHEAD_SECONDS) {
      const beat = this.step % 8;
      const rootIndex = Math.floor(this.step / 8) % pattern.roots.length;
      const root = pattern.roots[rootIndex];
      const melody = pattern.melody[this.step];
      const start = this.nextStepTime;

      if (root !== undefined) {
        const playBass = preset === 'cyber-sprint'
          ? beat % 2 === 0
          : preset === 'night-study'
            ? beat === 0
            : beat % 4 === 0;

        if (playBass) {
          this.playNote(
            root - 12,
            start,
            this.stepDuration * pattern.bassLength,
            'triangle',
            0.105,
          );
        }

        if (beat === 0 && preset !== 'cyber-sprint') {
          this.playNote(root, start, this.stepDuration * 5.8, 'triangle', 0.045);
          this.playNote(root + 7, start, this.stepDuration * 5.8, 'triangle', 0.032);
        }
      }

      if (melody !== null && melody !== undefined) {
        this.playNote(
          melody,
          start,
          this.stepDuration * pattern.noteLength,
          pattern.waveform,
          pattern.waveform === 'square' ? 0.042 : 0.085,
        );

        if (preset === 'lofi-8bit' && beat === 2) {
          this.playNote(melody - 12, start, this.stepDuration * 0.7, 'square', 0.014);
        }
      }

      this.step = (this.step + 1) % pattern.melody.length;
      this.nextStepTime += this.stepDuration;
    }
  }

  private playNote(
    midi: number,
    start: number,
    duration: number,
    waveform: 'triangle' | 'square',
    amplitude: number,
  ): void {
    const context = this.context;
    const destination = this.chiptuneGain;
    if (!context || !destination) return;

    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const attack = Math.min(0.018, duration * 0.15);
    const release = Math.min(0.12, duration * 0.35);
    const end = start + duration;

    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(midiFrequency(midi), start);

    envelope.gain.setValueAtTime(MIN_GAIN, start);
    envelope.gain.linearRampToValueAtTime(amplitude, start + attack);
    envelope.gain.exponentialRampToValueAtTime(amplitude * 0.68, end - release);
    envelope.gain.exponentialRampToValueAtTime(MIN_GAIN, end);
    envelope.gain.setValueAtTime(0, end + 0.005);

    oscillator.connect(envelope);
    envelope.connect(destination);
    this.activeNotes.set(oscillator, envelope);

    oscillator.onended = () => {
      oscillator.onended = null;
      oscillator.disconnect();
      envelope.disconnect();
      this.activeNotes.delete(oscillator);
    };

    try {
      oscillator.start(start);
      oscillator.stop(end + 0.01);
    } catch (error) {
      stopSource(oscillator);
      envelope.disconnect();
      this.activeNotes.delete(oscillator);
      throw error;
    }
  }
}
