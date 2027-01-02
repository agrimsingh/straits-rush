/** Menu-facing content: roster, classes, modes, items, tracks and cups, merged from every available source. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import data from './roster.json';
import type { TrackDef, TrackRuntime } from '../../sim/trackTypes';
import type { UiContent } from '../api';

export type StatId = 'speed' | 'acceleration' | 'weight' | 'handling' | 'driftCharge';
export type StatLine = Record<StatId, number>;
export const STATS = data.stats as { id: StatId; label: string }[];
export const TERMS = data.terms;
export const DRIFT_LEVELS = data.driftLevels;
export const DEFAULTS = data.defaults;

export interface RacerInfo { id: string; name: string; number: number; kind: string; role: string; home: string; weightClass: string; stats: StatLine; blurb: string; tagline: string; bio: string; color: string; palette: { body: string; primary: string; secondary: string; accent: string }; favoredKarts: string[]; reserve: boolean; portrait?: string }
export interface KartInfo { id: string; name: string; role: string; statMods: StatLine; blurb: string; design: string; paint: { primary: string; secondary: string; trim: string }; portrait?: string }
export interface ItemInfo { id: string; family: string; name: string; role: string; set: string; description: string; color: string; charges: number }
export interface ModeInfo { id: string; /** Engine mode passed to game.start. */ mode: string; name: string; kind: string; tagline: string; description: string; available: boolean; unavailableReason?: string }
export interface SpeedClassInfo { id: string; name: string; pips: number; scale: number; description: string }
export interface TrackInfo {
  id: string; name: string; area: string; tagline: string; description: string;
  layout: 'circuit' | 'sprint' | 'open'; laps: number; length: number;
  timeOfDay?: number; weather?: string; inCity: boolean; stub: boolean; version: string;
  /** Identity id for art lookup, e.g. 'flyer_lights'. */
  artId: string; preview?: string; def: TrackDef;
  /** Centreline samples in world x/z (and y). */
  outline: { x: number; y: number; z: number }[];
  start: { x: number; y: number; z: number; heading: number };
}
export interface CupInfo { id: string; name: string; color: string; trackIds: string[]; ratingGaps?: [number, number, number]; /** The gameplay definition, kept whole. */ source?: Record<string, any> }

export const prettify = (id: string) => id.replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

const ITEM_ALIAS: Record<string, string> = { boost: 'kopi_boost', coins: 'guli_tin', otter_rush: 'sky_toll', parade_glow: 'showtime', token_tin: 'guli_tin', ice_blast: 'ice_kacang' };
const MODE_ALIAS: Record<string, string> = { open_heat: 'race', island_series: 'gp', clock_run: 'timetrial', lepak_cruise: 'freeroam', last_train: 'knockout', versus: 'race' };
export const engineMode = (m: string) => MODE_ALIAS[m] ?? m;

function merge<T extends { id: string }>(base: T[], extra: (Partial<T> & { id: string })[] | undefined, blank: (id: string) => T): T[] {
  if (!extra?.length) return base;
  return extra.map((e) => ({ ...(base.find((b) => b.id === e.id) ?? blank(e.id)), ...e }));
}
const zero = (v: number): StatLine => ({ speed: v, acceleration: v, weight: v, handling: v, driftCharge: v });

export function trackInfo(def: TrackDef, runtime?: (d: TrackDef) => TrackRuntime): TrackInfo {
  const key = norm(def.id);
  const alt = norm(String(def.params?.rosterId ?? ''));
  const meta = data.tracks.find((t) => (alt && (norm(t.id) === alt || t.aliases.some((a) => norm(a) === alt))) || norm(t.id) === key || t.aliases.some((a) => norm(a) === key));
  let pts = (def.main?.points ?? []).map((p) => ({ x: p.x, y: p.y, z: p.z }));
  let length = 0;
  let start = { x: 0, y: 0, z: 0, heading: 0 };
  let rt: TrackRuntime | null = null;
  if (runtime && (pts.length < 24 || !def.main)) { try { rt = runtime(def); } catch { rt = null; } }
  if (rt && rt.length > 0) {
    length = rt.length;
    const n = 120; pts = [];
    for (let i = 0; i <= n; i++) { const p = rt.sampleAt((i / n) * length).center; pts.push({ x: p.x, y: p.y, z: p.z }); }
  } else {
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (def.layout === 'circuit' && pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; length += Math.hypot(a.x - b.x, a.z - b.z); }
    const stride = Math.ceil(pts.length / 160);
    if (stride > 1) pts = pts.filter((_, i) => i % stride === 0 || i === pts.length - 1);
  }
  if (pts.length > 1) start = { ...pts[0], heading: Math.atan2(-(pts[1].x - pts[0].x), -(pts[1].z - pts[0].z)) };
  const P = def.params ?? {};
  return {
    id: def.id, name: def.name || meta?.name || prettify(def.id),
    area: P.area ?? P.district ?? meta?.area ?? (def.inCity ? 'Singapore' : 'Test circuit'),
    tagline: P.tagline ?? meta?.tagline ?? '', description: def.description ?? meta?.concept ?? '',
    layout: def.layout, laps: def.laps || 1, length, timeOfDay: def.env?.timeOfDay, weather: def.env?.weather,
    inCity: !!def.inCity, stub: !!def.stub, version: def.version ?? '0', artId: meta?.id ?? def.id, preview: P.preview, def, outline: pts, start,
  };
}

export class Catalog {
  racers: RacerInfo[];
  karts: KartInfo[];
  items: ItemInfo[];
  modes: ModeInfo[];
  speedClasses: SpeedClassInfo[];
  /** Raceable tracks (no open layouts; stubs only when nothing else exists). */
  tracks: TrackInfo[];
  allTracks: TrackInfo[];
  cups: CupInfo[];
  coinCap = data.coinCap;
  private statFn?: UiContent['stats'];
  controls: NonNullable<UiContent['controls']> = [];

  constructor(defs: TrackDef[] = [], content: UiContent[] = [], opts: { runtime?: (d: TrackDef) => TrackRuntime; hasKnockout?: boolean; assemble?: (defs: TrackDef[]) => CupInfo[] } = {}) {
    this.racers = data.racers as RacerInfo[];
    this.karts = data.karts as KartInfo[];
    this.items = data.items as ItemInfo[];
    this.speedClasses = data.speedClasses as SpeedClassInfo[];
    this.modes = data.modes.map((m) => ({ ...m, available: m.mode !== 'knockout' || !!opts.hasKnockout, unavailableReason: m.mode === 'knockout' ? 'Coming soon' : undefined }));
    const cupOverrides: Partial<CupInfo>[] = [];
    for (const c of content) {
      this.racers = merge(this.racers, c.racers, (id) => ({ ...(this.racers[0]), id, name: prettify(id), bio: '', tagline: '', blurb: '', reserve: false }));
      this.karts = merge(this.karts, c.karts, (id) => ({ ...(this.karts[0]), id, name: prettify(id), statMods: zero(0), blurb: '', design: '' }));
      this.items = merge(this.items, c.items, (id) => this.unknownItem(id));
      this.speedClasses = merge(this.speedClasses, c.speedClasses, (id) => ({ id, name: prettify(id), pips: 2, scale: 1, description: '' }));
      for (const m of c.modes ?? []) {
        const mode = engineMode(m.mode), cur = this.modes.find((x) => x.mode === mode);
        if (cur) Object.assign(cur, { available: true }, m, { mode });
        else this.modes.push({ id: mode, name: prettify(mode), kind: '', tagline: '', description: '', available: true, ...m, mode });
      }
      if (c.cups) cupOverrides.push(...c.cups);
      if (c.stats) this.statFn = c.stats;
      if (c.controls) this.controls = [...this.controls.filter((x) => !c.controls!.some((y) => y.action === x.action)), ...c.controls];
    }
    if (this.statFn && content.some((c) => c.stats)) this.externalStats = true;
    this.externalStats ||= content.some((c) => !!c.racers?.length);

    this.allTracks = defs.map((d) => trackInfo(d, d.layout === 'open' ? undefined : opts.runtime));
    const raceable = this.allTracks.filter((t) => t.layout !== 'open' && !t.def.params?.hidden);
    const real = raceable.filter((t) => !t.stub);
    const ord = (t: TrackInfo) => t.def.params?.order ?? (data.trackOrder.indexOf(t.artId) + 1 || 50);
    this.tracks = (real.length ? real : raceable).sort((a, b) => ord(a) - ord(b));
    this.cups = this.buildCups(cupOverrides);
    if (!cupOverrides.length && opts.assemble && this.tracks.length) try { const c = opts.assemble(this.tracks.map((t) => t.def)); if (c.length) this.cups = c; } catch { /* keep built-in grouping */ }
    for (const m of this.modes) if (m.mode !== 'freeroam' && !this.tracks.length) { m.available = false; m.unavailableReason = 'No tracks yet'; }
    if (isPhone()) phoneHud.catalog?.(this);
  }
  /** True when another module owns racer stats, so the UI should not pass its own. */
  externalStats = false;

  private buildCups(over: Partial<CupInfo>[]): CupInfo[] {
    const ids = this.tracks.map((t) => t.id);
    const base = (id: string, i: number) => data.cups.find((c) => c.id === id) ?? { ...data.cups[i % data.cups.length] };
    const given = over.filter((c) => c.trackIds?.length).map((c, i) => {
      const b = base(c.id ?? '', i);
      return { id: c.id ?? b.id, name: c.name ?? b.name, color: c.color ?? b.color, ratingGaps: c.ratingGaps, trackIds: c.trackIds!.filter((t) => ids.includes(t)) };
    }).filter((c) => c.trackIds.length);
    if (given.length) return given;
    const tagged = this.tracks.filter((t) => t.def.cup);
    if (tagged.length) {
      const keys = [...new Set(tagged.map((t) => t.def.cup!))];
      return keys.map((k, i) => {
        const b = data.cups.find((c) => norm(c.id) === norm(k) || norm(c.name) === norm(k));
        return { id: b?.id ?? k, name: b?.name ?? prettify(k).replace(/(?<! Cup)$/, ' Cup'), color: base(k, i).color, trackIds: tagged.filter((t) => t.def.cup === k).map((t) => t.id) };
      });
    }
    if (!ids.length) return [];
    const n = ids.length <= 5 ? 1 : Math.ceil(ids.length / (ids.length < 8 ? 3 : 4));
    const out: CupInfo[] = [];
    for (let i = 0, at = 0; i < n; i++) {
      const size = Math.ceil((ids.length - at) / (n - i));
      out.push({ ...base('', i), trackIds: ids.slice(at, at + size) }); at += size;
    }
    return out;
  }

  get selectableRacers() { return this.racers.filter((r) => !r.reserve); }
  racer(id: string): RacerInfo { return this.racers.find((r) => r.id === id) ?? this.racers[id ? hash(id) % this.racers.length : 0]; }
  hasRacer(id: string) { return this.racers.some((r) => r.id === id); }
  kart(id: string): KartInfo { return this.karts.find((k) => k.id === id) ?? this.karts[0]; }
  track(id: string): TrackInfo | undefined { return this.allTracks.find((t) => t.id === id) ?? (id ? this.allTracks.find((t) => t.artId === id) : undefined); }
  cup(id: string): CupInfo | undefined { return this.cups.find((c) => c.id === id); }
  speedClass(id: string): SpeedClassInfo { return this.speedClasses.find((c) => c.id === id) ?? { id, name: prettify(id), pips: 2, scale: 1, description: '' }; }
  mode(m: string): ModeInfo { const e = engineMode(m); return this.modes.find((x) => x.mode === e) ?? { id: e, mode: e, name: prettify(e), kind: '', tagline: '', description: '', available: true }; }
  hasItem(id: string) { return this.items.some((i) => i.id === (ITEM_ALIAS[id] ?? id)); }
  item(id: string): ItemInfo { const k = ITEM_ALIAS[id] ?? id; return this.items.find((i) => i.id === k) ?? this.unknownItem(id); }
  private unknownItem(id: string): ItemInfo { return { id, family: id, name: prettify(id || 'item'), role: 'unknown', set: 'extra', description: '', color: '#0FA3A0', charges: 1 }; }
  /** Roulette candidates. */
  get rouletteItems() { return this.items.filter((i) => i.id === i.family && i.set === 'core'); }

  stats(racerId: string, kartId: string): StatLine {
    if (this.statFn) try { return this.statFn(racerId, kartId); } catch { /* fall through */ }
    const r = this.racer(racerId).stats, k = this.kart(kartId).statMods, out = zero(5);
    for (const s of STATS) out[s.id] = Math.max(1, Math.min(10, (r[s.id] ?? 5) + (k[s.id] ?? 0)));
    return out;
  }
}
