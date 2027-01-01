// Data contract between ambience placement and the runtime mixer.

export type AmbienceZone = 'open' | 'street' | 'tunnel' | 'underpass' | 'station' | 'hawker' | 'hall' | 'fivefoot' | 'water' | 'sky';

export interface AmbienceEmitter {
  id: string;
  /** Cue id in banks/ambience.json. */
  cue: string;
  x: number;
  y: number;
  z: number;
  /** Inside this radius the emitter plays at full level; it fades to silence at radius + fade. */
  radius: number;
  fade: number;
  /** Extra dB. */
  gain?: number;
  /** Hours (0..24) when active; wraps past midnight. Omitted = always. */
  hours?: [number, number];
  /** For one-shot cues: random seconds between triggers [min, max]. Omitted = continuous loop. */
  every?: [number, number];
  /** One-shot fired once each time the listener approaches. Works without `every`; with it, `every[0]` is the minimum gap between firings. */
  onEnter?: boolean;
  /** 0..1 attenuation under heavy rain. */
  rainDuck?: number;
  /** Reverb/zone character applied when the listener is inside radius. */
  zone?: AmbienceZone;
  /** Restrict to these track ids (and 'roam'). Omitted = everywhere. */
  tracks?: string[];
}

export interface AmbienceBed {
  cue: string;
  gain?: number;
  hours?: [number, number];
  rainDuck?: number;
  tracks?: string[];
}

/** Reverb character per zone: decay seconds, wet 0..1, pre-delay seconds, high-frequency damping 0..1. */
export interface ZoneAcoustics {
  decay: number;
  wet: number;
  preDelay: number;
  damp: number;
  /** Low-pass in Hz applied to exterior beds while inside, 20000 = none. */
  exteriorCut: number;
}

export interface AmbienceMap {
  /** Non-positional stereo beds. */
  beds: AmbienceBed[];
  emitters: AmbienceEmitter[];
  zones: Record<AmbienceZone, ZoneAcoustics>;
  /** Rain cues whose level follows the 0..1 rain intensity: [cue, intensity at which it peaks]. */
  rain: { cue: string; peakAt: number; width: number; gain?: number; zone?: 'outdoor' | 'covered' }[];
  /** Occasional thunder when rain exceeds minRain. */
  thunder?: { cue: string; minRain: number; every: [number, number] };
  /** Default hour and zone per track id when the game does not supply them. */
  defaults: Record<string, { hour: number; zone: AmbienceZone }>;
}
