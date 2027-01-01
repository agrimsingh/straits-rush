/** Adapter for gameplay's Lepak Cruise session (`sim.services.freeroam`, app service `uiRoam`). */
import type { MapMarker, UiFreeRoam } from '../api';
import type { Ui } from '../core/types';
import { playArea } from './edge';
import { cumulative, flatten, type Line } from './geom';

export interface Spot { x: number; y?: number; z: number; radius?: number; heading?: number }
export interface CruiseEntry extends Spot { trackId: string; name: string; aliases?: string[]; exit?: Spot }
export interface CruiseErrand { id: string; district?: string; name: string; description?: string; time: number; gold?: number | null; difficulty?: number; start?: Spot; route?: Spot[]; theme?: string; objective: { type: string; area?: Spot; line?: Spot[]; path?: Spot[] }; best?: number | null; grade?: string | null }
export interface CruiseRun { id: string; name: string; kind: string; status: 'countdown' | 'running' | string; countdown: number; elapsed: number; remaining: number; target: { x: number; y: number; z: number } | null; targetDistance: number; onGold?: boolean; gold?: number | null; knocks?: number; combo?: number; progress?: number; goal?: number }
export interface RivalDef { id: string; name: string; district?: string; patrol: Spot[]; duel: CruiseErrand }
export interface Rival { def: RivalDef; x: number; z: number; heading: number; resting: boolean }
export type RewardKind = 'livery' | 'paint' | 'horn' | 'trim';
export type RewardSlot = 'body' | 'trim' | 'horn';
export interface Livery { primary?: string; secondary?: string; trim?: string }
export interface Reward { id: string; name: string; kind: RewardKind; need: { type: 'credits' | 'district' | 'golds' | 'cards'; district?: string }; livery?: Livery; horn?: string; unlocked: boolean; have: number; want: number }
export interface Loadout { livery: Livery; horn: string | null; equipped: Record<string, string> }
export interface Wardrobe { rewards?(): Reward[]; equip?(id: string | null, slot?: RewardSlot): boolean; loadout?(): Loadout | null }
export interface DistrictTotal { id: string; name: string; errands: number; passed: number; gold: number; discovered: number; collectibles: number; collected: number; complete: boolean }
export interface CruiseMarker extends MapMarker { ref?: string; errand?: string; radius?: number }

export interface Cruise extends Wardrobe {
  credits?: number; rivals?: RivalDef[];
  kart?: number; revision: number;
  active: CruiseRun | null; def?: CruiseErrand | null;
  offer?: string | null; entry: CruiseEntry | null; entries?: CruiseEntry[]; last?: { id: string } | null; canRetry?: boolean;
  entryFor(trackId: string): CruiseEntry | undefined;
  exitOf?(e: CruiseEntry): Spot;
  errand?(id: string): CruiseErrand | undefined;
  status?(id: string): CruiseErrand | null;
  markers?(): CruiseMarker[];
  districts?(): DistrictTotal[];
  objective?(): { title: string; detail?: string; time?: number; progress?: number; goal?: number; done?: number } | null;
  headingFor?(e: CruiseErrand): number;
  progress?: any; errands?: CruiseErrand[]; collectibles?: { id: string; district: string }[];
}
export interface CruiseService extends UiFreeRoam, Wardrobe { districts?(): DistrictTotal[]; start?(id?: string): unknown; enter?(mode?: string): Promise<unknown>; ownsTrackEntries?: boolean }

export const CRUISE_PROMPT = 'modes:errand';
export const ERRAND_KINDS: Record<string, [label: string, glyph: string]> = { reach: ['Delivery', 'food'], collect: ['Pickup run', 'parcel'], gates: ['Gate run', 'gate'], chase: ['Chase', 'go'], shadow: ['Shadow', 'route'], claim: ['Claim', 'locate'], stunts: ['Stunts', 'errand'] };
const THEMES: Record<string, [label: string, glyph: string]> = { rail: ['Rail run', 'route'], glide: ['Glide', 'aerial'], water: ['Water run', 'transit'], drift: ['Drift run', 'errand'], bus: ['Bus tail', 'ride'], duel: ['Duel', 'duel'] };
/** Label and glyph for an errand, preferring its theme. */
export const errandKind = (kind?: string, theme?: string): [string, string] | undefined => (theme && THEMES[theme]) || (kind ? ERRAND_KINDS[kind] : undefined);

/** The roaming rival behind a duel id. */
export const rivalOf = (c: Cruise | null | undefined, id: string | null | undefined) => (id ? c?.rivals?.find((r) => r.duel.id === id) : undefined);

/** Where each roaming rival is now. Distant rivals have no entity, so read the session's own trackers when present. */
export function rivalsNow(c: Cruise | null | undefined, ents?: readonly { alive: boolean; type: string; pos: Spot; heading: number; data: any }[]): Rival[] {
  if (!c?.rivals?.length) return [];
  const out: Rival[] = [], tracked: any[] = Array.isArray((c as any).cruisers) ? (c as any).cruisers : [];
  for (const def of c.rivals) {
    const t = tracked.find((q) => q?.def === def);
    const e = t?.ent ?? ents?.find((q) => q.alive && q.type === 'errandTarget' && q.data?.roaming && q.data.ref === def.duel.id);
    if (e) { out.push({ def, x: e.pos.x, z: e.pos.z, heading: e.heading, resting: t?.rest > 0 }); continue; }
    let q: { x: number; z: number; heading: number } | null = null;
    try { if (t?.path?.at) q = t.path.at(t.s); } catch { q = null; }
    const p = def.patrol[0], n = def.patrol[1] ?? p;
    out.push({ def, x: q?.x ?? p.x, z: q?.z ?? p.z, heading: q?.heading ?? Math.atan2(p.x - n.x, p.z - n.z), resting: t?.rest > 0 });
  }
  return out;
}

const lines = new WeakMap<object, { l: Line; c: Line }>();
export function lineOf(pts: Spot[] | undefined) {
  if (!pts || pts.length < 2) return null;
  let v = lines.get(pts);
  if (!v) { const l = flatten(pts.map((p) => [p.x, p.z] as const)); lines.set(pts, (v = { l, c: cumulative(l) })); }
  return v;
}
/** Suggested driving line of an errand. */
export const guideOf = (e: CruiseErrand | null | undefined, preview = false) => lineOf(e?.objective.line ?? e?.route ?? (preview ? e?.objective.path : undefined));

// Optional: only present once gameplay's modes are installed.
const mods = import.meta.glob<any>(['../../sim/race/modes/roam/runtime.ts', '../../sim/race/modes/roam/content.ts', '../../sim/race/modes/storage.ts', '../../sim/race/modes/tuning.ts'], { eager: true });
const mod = (n: string) => mods[`../../sim/race/modes/${n}`] ?? {};
const { FreeRoam, goldOf } = mod('roam/runtime.ts');
const { contentFor } = mod('roam/content.ts');
const { getModeStore, memoryStore } = mod('storage.ts');
const tune = mod('tuning.ts').MODES_TUNING?.roam ?? {};
export const ENTRY_RADIUS: number = tune.entryRadius ?? 12;
export const goldFor = (e: CruiseErrand): number | null => { try { return goldOf ? goldOf(e) : e.gold ?? null; } catch { return null; } };

const isCruise = (s: any): s is Cruise => !!s && typeof s.entryFor === 'function' && 'revision' in s;

export const cruiseService = (ui: Ui) => ui.svc<CruiseService>('uiRoam', 'freeroam');

/** The running session, if gameplay owns free roam. */
export function liveCruise(ui: Ui): Cruise | undefined {
  const s = (ui.race?.sim.services as any)?.freeroam;
  return isCruise(s) ? s : undefined;
}

/** Read-only view of the city's errands and entries while no session runs. Works on a copy of the save. */
export function previewCruise(ui: Ui, dress?: (c: Cruise) => void, persist = false): Cruise | undefined {
  if (!FreeRoam || !contentFor || !getModeStore || !cruiseService(ui)) return undefined;
  try {
    const saved = ui.demo ? null : getModeStore(), seed: Record<string, string> = {};
    for (const k of saved?.keys('roam|') ?? []) { const v = saved.get(k); if (v !== null) seed[k] = v; }
    const def = ui.ctx.game.tracks.find((t) => t.layout === 'open') ?? { id: 'freeroam', layout: 'open', inCity: true };
    const sim = { karts: [{ id: 0, kind: 'player', heading: 0, pos: { x: 0, y: 0, z: 0 }, ext: {} }], entities: [], time: 0 };
    const c = new FreeRoam(sim, contentFor({ def, length: 0 }), { world: 'city', bounds: playArea(ui), store: persist && saved ? saved : memoryStore(seed), hasTrack: (id: string) => ui.ctx.game.tracks.some((t) => t.id === id) });
    dress?.(c);
    return c;
  } catch (e) { console.warn('[map] roam preview', e); return undefined; }
}
