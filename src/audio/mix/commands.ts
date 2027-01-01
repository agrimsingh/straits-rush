import type { BusId, CueDef, EngineDef, MusicDef, SampleRef, SoundBank, StingerId } from '../bank';

export type Bus = 'master' | BusId;
export const BUSES: readonly BusId[] = ['music', 'engine', 'sfx', 'ui', 'ambience'];
export const ALL_BUSES: readonly Bus[] = ['master', ...BUSES];

/** A vector as [x, y, z]. */
export type V3 = [number, number, number];

export interface Listener {
  pos: V3;
  /** Unit forward vector. */
  fwd: V3;
  vel: V3;
  /** Stereo offset for this listener (split screen), -1..1. */
  pan?: number;
}

export interface Placement {
  /** World position. Omitted = non-positional. */
  pos?: V3;
  vel?: V3;
  /** -1 left .. 1 right for non-positional sounds. */
  pan?: number;
  /** Linear extra level, default 1. */
  level?: number;
  /** Override the cue range in metres. */
  range?: number;
  /** Full level inside this radius, fading over `range` beyond it. */
  radius?: number;
  /** Extra low-pass cutoff in Hz. */
  lp?: number;
  /** Index of the listener this sound belongs to (split screen). */
  at?: number;
  /** Doppler scale, default 1 positional. */
  dop?: number;
}

export type Cmd =
  | ({ c: 'play'; cue: string; /** semitones */ pitch?: number; delay?: number; pri?: number; /** Fade out after this many seconds. */ len?: number } & Placement)
  | ({ c: 'loop'; id: string; cue: string; rate?: number; fade?: number } & Placement)
  | ({ c: 'engine'; id: string; eng: string; rpm: number; load: number; lift?: number; lod?: number } & Placement)
  | { c: 'stop'; id: string; fade?: number }
  | { c: 'listen'; l: Listener[] }
  | { c: 'music'; id: string | null; /** Apply the in-race music trim. */ trim?: boolean; /** Only adopt this track's key. */ key?: string; seg?: 'main' | 'final'; fade?: number; delay?: number; offset?: number; level?: number }
  | { c: 'overlay'; on: boolean }
  | { c: 'stinger'; id: StingerId; delay?: number; duck?: number }
  | { c: 'duck'; db: number; dur: number; delay?: number; engine?: boolean }
  | { c: 'zone'; decay: number; wet: number; pre: number; damp: number }
  | { c: 'vol'; bus: Bus; v: number; /** Explicit linear gain overriding v². */ gain?: number }
  | { c: 'voices'; n: number }
  | { c: 'pause'; on: boolean }
  /** Stop every voice except, optionally, music. */
  | { c: 'reset'; keepMusic?: boolean; fade?: number };

export interface FullBank {
  cues: Record<string, CueDef>;
  engines: Record<string, EngineDef>;
  music: Record<string, MusicDef>;
  stingers: Partial<Record<StingerId, SampleRef>>;
}

/** Later banks override earlier ones on conflicting ids. */
export function mergeBanks(...banks: (SoundBank | null | undefined)[]): FullBank {
  const out: FullBank = { cues: {}, engines: {}, music: {}, stingers: {} };
  for (const b of banks) {
    if (!b) continue;
    Object.assign(out.cues, b.cues);
    Object.assign(out.engines, b.engines);
    Object.assign(out.music, b.music);
    Object.assign(out.stingers, b.stingers);
  }
  return out;
}

export function resolveEngine(b: FullBank, id: string | undefined): string | null {
  if (id && b.engines[id]?.layers?.length) return id;
  if (b.engines.quayside?.layers?.length) return 'quayside';
  const any = Object.keys(b.engines).sort().find((k) => b.engines[k]?.layers?.length);
  return any ?? null;
}

const TRACK_ALIAS: Record<string, string> = {
  floodlight_bay: 'marina-night', flyer_lights: 'marina-night',
  canopy_run: 'supertree-loop', canopy_afterglow: 'supertree-loop',
  quay_run: 'river-run', bumboat_bend: 'river-run',
  five_foot_dash: 'chinatown-sprint',
  skyline_leap: 'skyline-glide',
  freeroam: 'roam', lepak_cruise: 'roam',
};
export const trackAlias = (id: string) => TRACK_ALIAS[id] ?? id;

/** Track music, else marina-night, else any (sorted, preferring race music over menu/results). */
export function resolveMusic(b: FullBank, id: string | null | undefined): string | null {
  if (!id) return null;
  const has = (k: string) => !!b.music[k]?.main;
  if (has(id)) return id;
  const a = trackAlias(id);
  if (has(a)) return a;
  if (has('marina-night')) return 'marina-night';
  const keys = Object.keys(b.music).filter(has).sort();
  return keys.find((k) => k !== 'menu' && k !== 'results' && k !== 'roam') ?? keys[0] ?? null;
}

export function musicFiles(d: MusicDef | undefined): string[] {
  if (!d) return [];
  return [d.main, d.final, d.overlay, ...Object.values(d.stingers ?? {})].filter((s): s is SampleRef => !!s?.file).map((s) => s.file);
}

export const stingerRef = (b: FullBank, music: string | null, id: StingerId): SampleRef | undefined =>
  (music ? b.music[music]?.stingers?.[id] : undefined) ?? b.stingers[id];


export const cueFiles = (c: CueDef | undefined) => (c?.samples ?? []).map((s) => s.file);
