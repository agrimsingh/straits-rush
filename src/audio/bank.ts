// Shape of the generated banks in ./banks/*.json, written by tools/audio/.
// Additive changes only.

export type BusId = 'music' | 'engine' | 'sfx' | 'ui' | 'ambience';

export interface SampleRef {
  /** Path under /__cursor/assets/audio/. */
  file: string;
  /** Seconds of content. For loops, the length of one cycle. */
  dur: number;
  /** Loop points in seconds. Playback starts at loopStart (only sfx/ambience loops and music use these). */
  loopStart?: number;
  loopEnd?: number;
}

export interface CueDef {
  bus: BusId;
  /** dB. */
  gain: number;
  /** 0..100, higher survives voice stealing. */
  pri: number;
  /** Variations, picked at random without immediate repeats. */
  samples: SampleRef[];
  /** Max random pitch offset, +/- semitones. */
  pitchVar?: number;
  /** Max random gain offset, +/- dB. */
  gainVar?: number;
  maxVoices?: number;
  /** Minimum seconds between triggers. */
  cooldown?: number;
  /** Reverb send 0..1. */
  reverb?: number;
  /** Distance in metres at which a positional instance is silent. */
  range?: number;
  /** dB (positive number) by which music and ambience dip while this plays. */
  duck?: number;
  /** MIDI note the tonal content was authored at; runtime may transpose to the music key. */
  keyRoot?: number;
}

export interface EngineLayer {
  /** Engine speed 0..1 this loop was authored at. */
  rpm: number;
  /** load: on = throttle down, off = overrun. Layers are crossfaded by rpm and load. */
  load: 'on' | 'off';
  sample: SampleRef;
  /** Firing frequency of this loop. Runtime rate = targetHz / hz, targetHz interpolated over the layers. */
  hz: number;
  gain?: number;
}

export interface EngineDef {
  layers: EngineLayer[];
  gain: number;
  /** Share (0.1..1) of the gap between neighbouring layers spent crossfading. Default 0.4. */
  crossfade?: number;
}

export interface MusicDef {
  main: SampleRef;
  final?: SampleRef;
  /** Beats per minute and beats per bar for main and final. */
  bpm: number;
  finalBpm?: number;
  /** MIDI tonic of `final` when it differs from `key`. */
  finalKey?: number;
  beatsPerBar: number;
  /** MIDI note of the tonic, e.g. 62 = D. */
  key: number;
  scale: 'major' | 'minor' | 'dorian' | 'mixolydian';
  gain: number;
  /** 'night' | 'garden' | 'river' | 'heritage' | 'skyline': lets unknown tracks of that mood borrow this music. */
  mood?: string;
  /** Tempo-locked percussion overlay for invincibility: whole bars at `bpm`, started in phase with main. */
  overlay?: SampleRef;
  /** Stingers rendered in this track's key; override the global ones. */
  stingers?: Partial<Record<StingerId, SampleRef>>;
}

export type StingerId = 'intro' | 'finalLap' | 'finishWin' | 'finishMid' | 'finishLow' | 'record' | 'cupWin';

export interface SoundBank {
  cues?: Record<string, CueDef>;
  /** Keyed by kart id; 'quayside' is the default. */
  engines?: Record<string, EngineDef>;
  /** Keyed by track id, plus 'menu', 'roam', 'results', 'greybox'. */
  music?: Record<string, MusicDef>;
  stingers?: Partial<Record<StingerId, SampleRef>>;
}
