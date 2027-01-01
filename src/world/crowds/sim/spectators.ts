/** Static race spectators: clustered layout, view-aware streaming and cheap reactions to passing karts. */
import { Rng } from '../../../core/rng';
import type { CrowdGroup, CrowdHandle } from '../api';
import { BLEND_TIME, BODY, CLIP, FLAG, poseClip, styleIndex, type CrowdBuffer } from '../shared/contract';
import { clamp, hash01, hash32, headingOf, wrap } from './geom';
import { plantedIn, type PlantSource } from './planting';
import { S } from './profiles';
import { barrierLine } from './barrierline';
import { authored, crowdHotspots, hotspotAt, type Hotspot, type SignShadow } from './crowdplan';
import type { LineSpot } from './onlookers';

export const WATCH: number = (CLIP as any).watch ?? CLIP.look;
export const SIT_CHEER: number = (CLIP as any).sitCheer ?? -1;
/** Id prefix of onlooker groups derived by this module. */
export const OWN = 'crowds:onlookers:';
const SEATED = 1, WORKER = 2, STAYS = 4, PERCH = 8, WALL = 16, STOOL = 32, STROLL = 64, STILL = 128;
/** How a person answers a passing kart. */
const CHEER = 0, CLAP = 1, FILM = 2, CALM = 3, POINT = 4, SELFIE = 5, LEAN = 6, CHAT = 7;

interface V { x: number; y: number; z: number }
/** Shape of the trackside kit's spectator areas; read defensively. */
export interface KitArea { id: string; kind?: string; path?: string; s0?: number; s1?: number; side?: number; footprint?: [number, number][]; covered?: boolean; rows: { points: V[]; heading: number; count: number; pose?: string; seatHeight?: number }[] }
export interface RouteLike { length: number; loop: boolean; project(p: V, hint?: number): { s: number }; sampleAt(s: number): { center: V; tangent: V } }

interface Spot { x: number; y: number; z: number; h: number; kind: number; seat: number; party?: number; order?: number; front?: boolean; chat?: boolean; keen?: boolean; walk?: number; still?: number; dress?: number }
type Fan = Spot & { rank: number; k: number; mood: number; clan: number };

export function isGrandstand(g: CrowdGroup) {
  return !!g.inRaces && !g.parent && !g.indoor && g.style === 'spectator' && !!g.spots?.length && !g.paths?.length && !g.areas?.length && (g.owner === 'tracks' || g.spots.length >= 40);
}

/** Groups whose people keep to their own pose and dress and pay no heed to passing karts, such as diners beside the course. */
const stillGroups = new WeakSet<CrowdGroup>();
export function keepStill(g: CrowdGroup) { stillGroups.add(g); return g; }

const calmStand = [WATCH, CLIP.stand, CLIP.talk, CLIP.wait, CLIP.phone, CLIP.browse, CLIP.look, CLIP.queue];
// Variant slots of the people renderer. Each role owns one slot and the clips that give it its poses.
const ROLE_REST = [CLIP.watch, CLIP.talk, CLIP.look, CLIP.stand, CLIP.cheer, CLIP.wait, CLIP.watch, CLIP.look, CLIP.stand, CLIP.queue];
const ROLE_HOT = [CLIP.cheer, CLIP.clap, CLIP.cheer, CLIP.photo, CLIP.cheer, CLIP.cheer, CLIP.cheer, CLIP.cheer, CLIP.clap, CLIP.cheer];
const ROLE_MOOD = [CHEER, CLAP, CHEER, FILM, LEAN, CHEER, CHEER, CHEER, CLAP, CHEER];
// How often each role turns up: watching, chatting, cheering, filming, leaning, ...
const ROLE_MIX = [0, 2, 3, 5, 1, 6, 8, 7, 9, 0, 2, 5, 6, 3, 1, 7];
const calmSit = [CLIP.sit, CLIP.sit, CLIP.sit, CLIP.sit, CLIP.sit, CLIP.sit, CLIP.sit, CLIP.sitphone];

/** Smooth value noise along a line. */
function noise(seed: number, t: number) {
  const i = Math.floor(t), f = t - i, a = hash01(seed + i * 7919), b = hash01(seed + (i + 1) * 7919), u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

class Set_ {
  n: number;
  x: Float32Array; y: Float32Array; z: Float32Array; h: Float32Array; seat: Float32Array; rank: Float32Array;
  role: Int8Array; mood: Uint8Array; kind: Uint8Array; body: Uint8Array; style: Uint8Array; zeal: Float32Array;
  seed: Uint32Array; uid: Uint32Array;
  clip: Uint8Array; prev: Uint8Array; t0: Float32Array; p0: Float32Array; until: Float32Array; look: Float32Array; lookT: Float32Array;
  fade: Float32Array; live: Int8Array; // 1 on, -1 leaving
  still: Uint8Array | null = null;
  chunks: Chunk[] = [];
  count = 1; visible = true; shown = 0; covered: boolean; stand = false;
  handle!: CrowdHandle;
  constructor(readonly id: string, list: Fan[], uid0: number, rng: Rng, covered: boolean) {
    // Grid order keeps chunks compact.
    const key = (s: Spot) => Math.floor(s.x / 14) * 100000 + Math.floor(s.z / 14);
    list.sort((a, b) => key(a) - key(b) || a.rank - b.rank);
    const n = (this.n = list.length), f = () => new Float32Array(n), u = () => new Uint8Array(n);
    this.covered = covered;
    this.x = f(); this.y = f(); this.z = f(); this.h = f(); this.seat = f(); this.rank = f(); this.zeal = f();
    this.role = new Int8Array(n).fill(-1); this.kind = u(); this.mood = u(); this.body = u(); this.style = u(); this.clip = u(); this.prev = u();
    this.seed = new Uint32Array(n); this.uid = new Uint32Array(n);
    this.t0 = f(); this.p0 = f(); this.until = f(); this.look = f(); this.lookT = f(); this.fade = f(); this.live = new Int8Array(n);
    let c: Chunk | null = null, ck = NaN;
    // Roles already given out nearby, so neighbours differ.
    const near = new Map<number, number[]>(), cellOf = (x: number, z: number) => Math.floor(x / 2) * 65536 + Math.floor(z / 2);
    list.forEach((s, i) => {
      this.x[i] = s.x; this.y[i] = s.y; this.z[i] = s.z; this.h[i] = s.h; this.seat[i] = s.seat; this.kind[i] = s.kind; this.rank[i] = s.rank;
      this.seed[i] = rng.u32(); this.uid[i] = uid0 + i;
      const clan = hash01(s.clan), fam = clan < 0.25 && s.kind !== WORKER && s.still === undefined;
      this.style[i] = s.kind === WORKER ? S.staff : fam ? S.family : clan < 0.34 ? S.mixed : clan < 0.44 ? S.tourist : clan < 0.52 ? S.jogger : clan < 0.57 ? S.nightlife : S.spectator;
      const r = rng.next();
      this.body[i] = s.kind === WORKER ? BODY.adult : fam && s.k > 0 && r < 0.55 ? BODY.child : r > 0.9 || (clan > 0.95 && r > 0.3) ? BODY.senior : BODY.adult;
      this.zeal[i] = s.keen ? clamp(0.45 + s.mood * 0.2 + rng.next() * 0.6, 0, 1) : clamp(s.mood * 0.3 + rng.next() * 0.8, 0, 1);
      if (s.walk) { this.kind[i] = STROLL; this.seat[i] = s.walk; }
      const m = rng.next() - (this.zeal[i] - 0.6) * 0.3;
      this.mood[i] = m < 0.18 ? CHEER : m < 0.4 ? CLAP : m < 0.5 ? FILM : m < 0.64 ? POINT : m < 0.67 && this.body[i] !== BODY.child ? SELFIE : CALM;
      if (s.kind & SEATED) this.stand = this.stand || !(s.kind & PERCH);
      if (s.still !== undefined) {
        (this.still ??= u())[i] = s.still; this.style[i] = s.dress ?? S.mixed; this.mood[i] = CALM; this.zeal[i] = 0;
      } else if (s.kind !== WORKER && tint) {
        let used = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const l = near.get(cellOf(s.x + a * 2, s.z + b * 2));
          if (l) for (const j of l) if ((this.x[j] - s.x) ** 2 + (this.z[j] - s.z) ** 2 < 2.6) used |= 1 << this.role[j];
        }
        let role = s.front && !s.keen && rng.chance(0.2) ? 4 : ROLE_MIX[rng.int(0, ROLE_MIX.length)];
        for (let t = 0; t < 10 && used & (1 << role); t++) { role = (role + 3) % 10; if (role === 4 && !s.front) role = 7; }
        this.role[i] = role;
        const ck2 = cellOf(s.x, s.z), l = near.get(ck2); if (l) l.push(i); else near.set(ck2, [i]);
        if (!(s.kind & SEATED)) this.mood[i] = role !== 4 && role !== 3 && m > (s.keen ? 0.7 : 0.5) ? (m > 0.97 && this.body[i] !== BODY.child ? SELFIE : m > 0.8 ? POINT : CALM) : ROLE_MOOD[role];
        this.seed[i] = tint(this.seed[i], this.style[i], this.body[i], role, !!s.keen && this.mood[i] !== CALM && (this.seed[i] & 1) !== 0);
      }
      if (s.chat || s.walk) this.mood[i] = CHAT;
      const q = key(s);
      if (q !== ck || (c && c.b - c.a >= 48)) { ck = q; c = { set: this, a: i, b: i, x: 0, y: 0, z: 0, s: 0, score: 0, heat: 0, kx: 0, kz: 0, kd: 1e9, cap: 1, on: false, keen: 0 }; this.chunks.push(c); }
      if (s.keen) c!.keen++;
      c!.b = i + 1; c!.x += s.x; c!.y += s.y; c!.z += s.z;
    });
    for (const q of this.chunks) { const m = q.b - q.a; q.x /= m; q.y /= m; q.z /= m; }
    // Rank within the chunk, so partial fills keep the best-placed fans.
    for (const q of this.chunks) for (let i = q.a; i < q.b; i++) this.rank[i] = (i - q.a + 0.5) / (q.b - q.a);
  }
}
interface Chunk { set: Set_; a: number; b: number; x: number; y: number; z: number; s: number; score: number; heat: number; kx: number; kz: number; kd: number; cap: number; on: boolean; keen: number; primed?: boolean; leaving?: boolean; shed?: boolean }
interface Burst { x: number; z: number; r: number; level: number; t: number; dur: number }

const MAXK = 16;

/** Whether the people renderer lets this look raise its arms when asked to cheer (mirrors `mood` in people/anim.ts). */
export function keenLook(phase: number, idle: number) {
  let h = Math.imul(Math.floor(phase * 16777216) ^ (idle * 40503), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296 < 0.18;
}

let tint: ((seed: number, style: number, body: number, role: number, keen?: boolean) => number) | null = null;
/** Bias spectator seeds toward mid-tone and coloured tops, given a way to read a seed's top colour and pose variant. */
export function tintSpectators(top: ((seed: number, style: number, body: number) => number) | null, variant?: (seed: number, style: number, body: number) => number, keen?: () => boolean) {
  if (!top) { tint = null; return; }
  const pools = new Map<number, number[][]>();
  tint = (seed, style, body, role, eager) => {
    const k = style * 4 + body;
    let pool = pools.get(k);
    if (!pool) {
      pool = Array.from({ length: 20 }, () => []);
      for (let n = 0, got = 0; n < 2400 && got < (keen ? 480 : 320); n++) {
        const q = hash32(n * 2654435761 + k * 977), c = top(q, style, body), r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        const hi = Math.max(r, g, b), lo = Math.min(r, g, b), u = hash01(q + 5);
        // Keep most coloured tops, some mid greys and a few pale and dark ones.
        const keep = hi - lo > 45 ? 1 : lo > 150 ? 0.3 : hi < 75 ? 0.35 : 0.8;
        if (u < keep) { const v = variant ? clamp(variant(q, style, body) | 0, 0, 9) : n % 10; pool[v].push(q); if (keen?.()) pool[v + 10].push(q); got++; }
      }
      pools.set(k, pool);
    }
    const l = eager && pool[role + 10].length ? pool[role + 10] : pool[role].length ? pool[role] : pool.find((q) => q.length);
    return l ? l[seed % l.length] : seed;
  };
}

export class Spectators {
  sets = new Map<string, Set_>();
  private chunks: Chunk[] = [];
  private order: Chunk[] = [];
  shown = 0;
  limit = 1000; far = 210;
  route: RouteLike | null = null;
  /** Rejects positions on the driving surface. */
  blocked: ((x: number, y: number, z: number) => boolean) | null = null;
  kit: KitArea[] | null = null;
  /** Planting that standing lines keep out of. */
  plants: PlantSource | null = null;
  /** Ground height where a fan may step back from a line, or NaN. */
  footing: ((x: number, y: number, z: number) => number) | null = null;
  weeded = 0;
  /** Keeps standing fans clear of drawn walls; may also adjust height. */
  fit: ((spots: { x: number; y: number; z: number }[]) => { floor(x: number, y: number, z: number): number; blocked(x: number, z: number): boolean; ledge?(x: number, y: number, z: number): number } | null) | null = null;
  /** Corner boards nobody stands behind. */
  signs: SignShadow | null = null;
  private hotspots: Hotspot[] | null = null;
  /** Where derived spectators give way to suppression zones and groups authored for the race. */
  private giveWay: ((x: number, y: number, z: number) => boolean) | null = null;
  giveWayDirty = false;
  claims: (() => ((x: number, y: number, z: number) => boolean) | null) | null = null;
  /** Moves spectators off ground another layer has built on. */
  rehouse: ((id: string, fans: { x: number; y: number; z: number; h: number; kind: number; walk?: number; chat?: boolean }[]) => void) | null = null;
  /** Id prefix of authored groups that leave the ground around them to derived spectators. */
  guests: string | null = null;
  /** Drops the hooks race layers chained here. A layer removed from below another leaves its hook behind, and that hook keeps its race alive. */
  clearHooks() { if (!this.rehouse && !this.guests) return; this.rehouse = null; this.guests = null; this.rebuild(); }
  /** Lay every group out again. */
  rebuild() { for (const w of this.waiting.values()) if (w.s) { this.hide(w.s); this.sets.delete(w.def.id); w.s = null; this.pending.push(w.def); } this.settle = Math.max(this.settle, 0.5); this.claim(); this.build(); }
  private claim() {
    const g = this.guests ? [...this.waiting.values()].filter((w) => w.def.id.startsWith(this.guests!)) : [];
    for (const w of g) this.waiting.delete(w.def.id);
    const c = this.claims?.() ?? null;
    for (const w of g) this.waiting.set(w.def.id, w);
    return (this.giveWay = c);
  }
  private isLine(def: CrowdGroup) {
    const a = this.kit?.find((q) => q && `tracks:${q.id}` === def.id);
    if (authored(def)) return false;
    return a ? a.kind === 'line' : def.spots!.every((s) => s.pose !== 'sit' && !s.seatHeight);
  }
  setGround(plants: PlantSource | null, footing: Spectators['footing']) {
    this.plants = plants; this.footing = footing; this.weeded = 0;
    for (const w of this.waiting.values()) if (w.s && !w.def.id.startsWith(OWN) && this.isLine(w.def)) { this.hide(w.s); this.sets.delete(w.def.id); w.s = null; this.pending.push(w.def); }
    this.reindex();
  }
  onCheer?: (pos: V, count: number) => void;
  scale = 1; rain = 0;
  /** Extra fullness on the high quality tiers. */
  rich = 0;
  /** Light zone carrying the circuit's floodlight fill. */
  zone = 0;
  time = 0; base = 0;
  private nextUid = 0x40000000;
  private round = 0; private selT = 0; private tick = 0; private slice = 0; private fresh = true; private settle = 0; private cheerAt = -9;
  private kn = 0; private K = new Float32Array(MAXK * 5);
  private bursts: Burst[] = [];
  private v: V = { x: 0, y: 0, z: 0 };
  private hint = NaN;
  fx = 0; fz = 0; dx = 0; dz = -1;
  private sx = 1e9; private sz = 1e9; private sdx = 0; private sdz = -1;
  private pending: CrowdGroup[] = [];

  add(def: CrowdGroup): CrowdHandle {
    this.remove(def.id);
    const st = { def, s: null as Set_ | null, count: def.count, visible: true, gone: false };
    const seats = Math.max(1, def.spots!.length);
    const waiting = this.waiting;
    waiting.set(def.id, st);
    this.pending.push(def);
    if (authored(def)) this.giveWayDirty = true;
    const self = this;
    return {
      setCount(n) { st.count = Math.max(0, Number.isFinite(n) ? n : 0); if (st.s) { st.s.count = Math.min(1, st.count / seats); self.selT = 0; } },
      release() { if (st.gone) return; st.gone = true; if (waiting.get(def.id) === st) self.remove(def.id); },
      get active() { return st.s ? st.s.shown : 0; },
      setVisible(on) { st.visible = !!on; if (st.s) { st.s.visible = !!on; if (!on) self.hide(st.s); self.selT = 0; } },
    };
  }
  private waiting = new Map<string, { def: CrowdGroup; s: Set_ | null; count: number; visible: boolean; gone: boolean }>();
  unsettled() { return this.fresh || this.settle > 0 || this.pending.length > 0; }
  waitingAny() { return this.waiting.size > 0; }
  /** True when a track handed spectators over. */
  hosted() { for (const [id, w] of this.waiting) if (!id.startsWith(OWN) && !authored(w.def)) return true; return false; }
  dropOwn() { for (const id of [...this.waiting.keys()]) if (id.startsWith(OWN)) this.remove(id); }
  /** True when a handed-over group has people within r. */
  hostedNear(x: number, z: number, r: number) {
    for (const [id, w] of this.waiting) if (!id.startsWith(OWN) && !authored(w.def)) { const l = w.def.spots!; for (let i = 0; i < l.length; i += 6) { const p = l[i]?.pos; if (p && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true; } }
    return false;
  }
  *defs() { for (const w of this.waiting.values()) yield w.def; }
  has(id: string) { return this.waiting.has(id); }
  remove(id: string) {
    const w = this.waiting.get(id);
    if (!w) return;
    w.gone = true; this.waiting.delete(id);
    if (authored(w.def)) this.giveWayDirty = true;
    this.pending = this.pending.filter((d) => d.id !== id);
    if (w.s) { this.hide(w.s); this.sets.delete(id); this.reindex(); }
  }
  setRace(route: RouteLike | null, blocked: Spectators['blocked']) {
    this.route = route; this.hotspots = null; this.blocked = blocked; this.hint = NaN; this.bursts.length = 0; this.kn = 0; this.base = 0;
    for (const w of this.waiting.values()) { if (w.s) { this.hide(w.s); w.s = null; this.pending.push(w.def); } }
    this.sets.clear(); this.reindex(); this.fresh = true; this.settle = 1.5;
  }
  refresh() { for (const s of this.sets.values()) this.hide(s); this.fresh = true; this.settle = 1.5; this.selT = 0; this.hint = NaN; }
  private hide(s: Set_) {
    if (!s.shown) return;
    s.live.fill(0); this.shown -= s.shown; s.shown = 0;
    for (const c of s.chunks) { c.on = false; c.heat = 0; c.primed = false; c.leaving = false; c.shed = false; }
  }
  private reindex() {
    this.chunks = [];
    for (const s of this.sets.values()) for (const c of s.chunks) this.chunks.push(c);
    this.plan();
    this.selT = 0;
  }
  /** Thin evenly over each view window so streaming never has to cut whole blocks. */
  private plan() {
    const C = this.chunks, R2 = (this.far * 0.45) ** 2;
    for (const c of C) {
      let sum = 0;
      const keep = c.set.stand || c.keen * 2 > c.b - c.a;
      for (const d of C) { const q = (d.x - c.x) ** 2 + (d.z - c.z) ** 2; if (q < R2) sum += (d.b - d.a) * (c.set.stand ? (d.set.stand ? 1 : 0.1) : keep && !d.set.stand && !d.keen ? 0.2 : 1); }
      // Stands and hotspots stay full; the crowd around them gives way first.
      c.cap = Math.min(1, (this.limit * (c.set.stand ? 2.4 : keep ? 1.8 : 1.2)) / Math.max(1, sum));
    }
  }
  setLimit(n: number, far: number) { if (n !== this.limit || far !== this.far) { this.limit = n; this.far = far; this.plan(); } }

  private build() {
    for (const def of this.pending) {
      const w = this.waiting.get(def.id);
      if (!w || w.def !== def) continue;
      const area = this.kit?.find((a) => a && `tracks:${a.id}` === def.id && Array.isArray(a.rows));
      const rng = new Rng(def.seed ?? def.id);
      let spots = area ? fromKit(area) : fromDef(def);
      if (!spots.length) spots = fromDef(def);
      // Groups other teams author keep every spot where it was put.
      const own = def.id.startsWith(OWN), exact = authored(def), line = !own && !exact && (area ? area.kind === 'line' : spots.every((p) => !p.kind));
      let weed: ((x: number, y: number, z: number) => boolean) | null = null;
      if (line && this.plants && spots.length) {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const p of spots) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
        weed = plantedIn(this.plants, x0 - 4, z0 - 4, x1 + 4, z1 + 4);
      }
      const foot = line ? this.footing : null, drawn = foot && spots.length ? this.fit?.(spots) ?? null : null;
      const room = foot ? (x: number, y: number, z: number) => { let h = foot(x, y, z); if (h === h && drawn) h = drawn.blocked(x, z) ? NaN : drawn.floor(x, h, z); return h === h && !weed?.(x, h, z) && !this.blocked?.(x, h, z) ? h : NaN; } : null;
      const R = this.route;
      if (R && !this.hotspots) try { this.hotspots = crowdHotspots(R); } catch { this.hotspots = []; }
      const mid = area?.s0 !== undefined ? (area.s0 + (area.s1 ?? area.s0)) / 2 : NaN;
      const hot = !!R && mid === mid && !!hotspotAt(this.hotspots!, R, mid);
      const fill = area && !own && !line ? this.standFill(area, spots.length) : 1;
      const list = (area && line && room ? kitLine(area, rng, room, this.scale, this.rich, drawn?.ledge ? (x, y, z) => drawn.ledge!(x, y, z) : null, hot, this.signs) : null) ?? layout(spots, rng, !own && !exact && (!!area || spots.length >= 30), this.scale, this.rich, fill);
      let kept = this.blocked ? list.filter((p) => !this.blocked!(p.x, p.y, p.z)) : list;
      if (own && this.giveWay) kept = kept.filter((p) => !this.giveWay!(p.x, p.y, p.z));
      if (line && this.signs && !(area && room)) kept = kept.filter((p) => !this.signs!.hides(p.x, p.y, p.z, Math.sin(p.h), Math.cos(p.h)));
      if (drawn) for (const p of kept) if (!p.kind || p.kind === WALL) p.y = drawn.floor(p.x, p.y, p.z);
      if (weed) { const n = kept.length; kept = kept.filter((p) => p.kind || !weed!(p.x, p.y, p.z)); this.weeded += n - kept.length; }
      if (this.rehouse && !(area && !line)) this.rehouse(def.id, kept);
      const s = (w.s = new Set_(def.id, kept, this.nextUid, rng, !!area?.covered));
      this.nextUid += kept.length;
      if (exact) for (const c of s.chunks) c.keen = c.b - c.a;
      s.visible = w.visible; s.count = Math.min(1, w.count / Math.max(1, def.spots!.length));
      if (this.route) try { for (const c of s.chunks) c.s = this.route.project({ x: c.x, y: c.y, z: c.z }).s; } catch { this.route = null; }
      this.sets.set(def.id, s);
    }
    this.pending = [];
    this.reindex();
  }

  /** Headline stands by the start sell out; the rest fill in patches. */
  private standFill(a: KitArea, seats: number) {
    const L = this.route?.length ?? 1e9, loop = !!this.route?.loop;
    const off = (q: KitArea) => { const s = ((q.s0 ?? 1e4) + (q.s1 ?? q.s0 ?? 1e4)) / 2; return loop ? Math.min(Math.abs(s), Math.abs(L - s)) : Math.abs(s); };
    const size = (q: KitArea) => q.rows.reduce((n, r) => n + (r?.count || 0), 0);
    let top = 0, nearest = Infinity;
    for (const q of this.kit ?? []) if (q && q.kind === 'stand' && Array.isArray(q.rows)) { top = Math.max(top, size(q)); nearest = Math.min(nearest, off(q)); }
    const d = off(a);
    if (d < 450 || (d <= nearest && seats >= 800)) return 1;
    return seats >= top * 0.95 && seats >= 800 ? 0.7 : 0.5 + 0.12 * hash01(seats * 31 + Math.round(a.s0 ?? 0));
  }

  // ---- inputs
  clearKarts() { this.kn = 0; }
  kart(x: number, y: number, z: number, vx: number, vz: number) {
    if (this.kn >= MAXK) return;
    const o = this.kn++ * 5, K = this.K; K[o] = x; K[o + 1] = y; K[o + 2] = z; K[o + 3] = vx; K[o + 4] = vz;
  }
  excite(x: number, z: number, level: number, r = 120, dur = 3.5) {
    if (this.bursts.length > 6) this.bursts.shift();
    this.bursts.push({ x, z, r, level, t: this.time, dur });
    let n = 0, best: Chunk | null = null, bd = r;
    for (const c of this.chunks) if (c.on) { const d = Math.hypot(c.x - x, c.z - z); if (d < r) { n += c.b - c.a; if (d < bd) { bd = d; best = c; } } }
    if (best) this.cheer(best, n, true);
  }
  private cheer(c: Chunk, n: number, force: boolean) {
    if (!force && this.time - this.cheerAt < 2.5) return;
    this.cheerAt = this.time;
    this.onCheer?.({ x: c.x, y: c.y, z: c.z }, n);
  }

  // ---- frame
  update(dt: number, fx: number, fy: number, fz: number, dx: number, dz: number, room: number) {
    if (this.giveWayDirty) {
      this.giveWayDirty = false;
      const was = this.giveWay, now = this.claim();
      if (was || now) for (const w of this.waiting.values()) {
        if (!w.s || !w.def.id.startsWith(OWN)) continue;
        if (!was && !w.def.spots!.some((q) => now!(q.pos.x, q.pos.y, q.pos.z))) continue;
        this.hide(w.s); this.sets.delete(w.def.id); w.s = null; this.pending.push(w.def); this.settle = Math.max(this.settle, 0.5);
      }
    }
    if (this.pending.length) { const was = this.sets.size; this.build(); if (!was) { this.fresh = true; this.settle = 1.5; } }
    if (!this.chunks.length) return;
    if ((fx - this.sx) ** 2 + (fz - this.sz) ** 2 > 60 * 60 && this.sx < 1e8) this.refresh();
    else if (this.sx < 1e8 && !this.fresh) {
      // A cut of the camera, or any move while the clock is frozen, shows the new view's crowd at once.
      const moved = (fx - this.sx) ** 2 + (fz - this.sz) ** 2, turn = dx * this.sdx + dz * this.sdz;
      if (dt <= 0 ? moved > 1 || turn < 0.995 : (fx - this.fx) ** 2 + (fz - this.fz) ** 2 > (15 + dt * 150) ** 2 || (dx * this.dx + dz * this.dz < 0.3 && dt < 0.15)) this.refresh();
    }
    this.fx = fx; this.fz = fz; this.dx = dx; this.dz = dz;
    this.time += dt;
    this.selT -= dt;
    if (this.selT <= 0) {
      // Anything arriving just after a start or a cut appears at once.
      const snap = this.fresh || this.settle > 0 || dt <= 0;
      this.fresh = snap;
      this.select(fx, fy, fz, Math.min(this.limit, room)); this.selT = 0.2; this.fresh = false;
      if (snap) for (const c of this.order) if (!c.primed) { c.primed = true; this.prime(c); }
    }
    if (this.settle > 0) this.settle -= dt;
    this.tick += dt;
    if (this.tick >= 1 / 30) {
      // Each chunk thinks about seven times a second.
      const el = Math.min(0.5, this.tick) * 4;
      this.tick = 0; this.slice = (this.slice + 1) & 3;
      if (this.bursts.length && this.time - this.bursts[0].t > this.bursts[0].dur) this.bursts.shift();
      this.round++;
      for (let i = this.slice; i < this.order.length; i += 4) {
        const c = this.order[i];
        if (c.score < 100 || c.leaving) this.think(c, el); else if (!(((this.round >> 2) + (i >> 2)) & 1)) this.think(c, el * 2);
      }
    }
  }

  private select(fx: number, fy: number, fz: number, cap: number) {
    this.sx = fx; this.sz = fz; this.sdx = this.dx; this.sdz = this.dz;
    let s0 = NaN, sg = 1;
    const R = this.route;
    if (R) try {
      this.v.x = fx; this.v.y = fy; this.v.z = fz;
      s0 = this.route!.project(this.v, Number.isNaN(this.hint) ? undefined : this.hint).s; this.hint = s0;
      const q = R.sampleAt(s0); if (q.tangent.x * this.dx + q.tangent.z * this.dz < -0.5) sg = -1;
    } catch { s0 = NaN; this.hint = NaN; }
    const far = this.far, O = this.order; O.length = 0;
    for (const c of this.chunks) {
      const rx = c.x - fx, rz = c.z - fz, d = Math.sqrt(rx * rx + rz * rz);
      let score = Infinity;
      if (d < far + (c.on ? 30 : 10) && c.set.visible && c.set.count > 0) {
        const along = rx * this.dx + rz * this.dz;
        let ahead = along;
        if (!Number.isNaN(s0)) {
          ahead = (c.s - s0) * sg;
          if (R!.loop) { if (ahead > R!.length / 2) ahead -= R!.length; else if (ahead < -R!.length / 2) ahead += R!.length; }
        }
        // Distance with a cheap stretch ahead and a costly one behind.
        // Skip blocks behind the camera, and distant ones well off to the side unless the route leads there.
        if ((along < -20 && ahead < -20 && d > 28) || (along < -12 && d > 60)) score = -1;
        else if (d > 90 && along < d * (c.on ? 0.3 : 0.4) && (Number.isNaN(s0) || ahead < 0 || ahead > 160 + this.rich * 80)) score = -1;
        else score = Math.max(0, d - 25) + Math.max(0, -ahead) * (d < 120 ? 0.5 : 3) + (c.on ? 0 : 30);
        if (Math.abs(c.y - fy) > 60) score += 80;
        if (along < -18 && ahead >= -18) score += 40;
      }
      if ((c.set.stand || c.keen) && score >= 0 && score < Infinity) score = Math.max(0, score - (c.set.stand ? 90 : 25));
      c.score = score;
      if (score >= 0 && score < Infinity) { O.push(c); if (!c.shed) c.leaving = false; }
      else if (c.on) { if (this.inView(c, fx, fz)) { this.dismiss(c); O.push(c); } else this.drop(c); }
    }
    O.sort(byScore);
    let want = 0;
    for (const c of O) if (!c.leaving) want += (c.b - c.a) * c.cap * c.set.count;
    let left = cap;
    for (const c of O) {
      if (c.leaving) continue;
      const S0 = c.set, m = c.b - c.a;
      // When over budget the nearest blocks stay fullest.
      let share = c.cap * S0.count;
      // Distant blocks read as a crowd with fewer people.
      const dist = Math.hypot(c.x - fx, c.z - fz);
      const thin = 160 + this.rich * 100;
      if (dist > thin && m > 12) share *= Math.max(0.65 + this.rich * 0.1, 1 - (dist - thin) / 150);
      if (want > cap) share = Math.min(S0.count, share * clamp(1.5 - c.score / 90, S0.stand || c.keen ? 1 : 0.7, 1.4));
      const n = Math.min(m, Math.round(m * share), left);
      left -= n;
      if (n <= 0 && !c.on) continue;
      for (let i = c.a; i < c.b; i++) {
        const st = S0.live[i];
        if (i - c.a < n) {
          if (st === 0) {
            // Top up a block already in view only where it is hard to notice.
            const rx = S0.x[i] - fx, rz = S0.z[i] - fz;
            if (!this.fresh && c.on && rx * rx + rz * rz < far * far * 0.3 && rx * this.dx + rz * this.dz > 0) continue;
            this.wake(S0, i);
          } else S0.live[i] = 1;
        } else if (st === 1 && i - c.a >= Math.round(m * S0.count)) S0.live[i] = -1;
      }
      c.on = true;
    }
    if (this.shown > cap + 60) {
      // Shed from the least useful blocks, out of sight first; blocks in view fade.
      let over = this.shown - cap;
      for (let k = O.length - 1; k >= 0 && over > 0; k--) if (O[k].on && !this.inView(O[k], fx, fz)) { over -= O[k].b - O[k].a; this.drop(O[k]); }
      for (let k = O.length - 1; k >= 0 && over > 0; k--) if (O[k].on) { over -= O[k].b - O[k].a; O[k].shed = true; this.dismiss(O[k]); }
    }
    let j = 0; for (let k = 0; k < O.length; k++) if (O[k].on) O[j++] = O[k];
    O.length = j;
  }
  private inView(c: Chunk, fx: number, fz: number) {
    const rx = c.x - fx, rz = c.z - fz, d = Math.sqrt(rx * rx + rz * rz);
    return !this.fresh && d < this.far + 40 && rx * this.dx + rz * this.dz > d * 0.3 - 8;
  }
  private dismiss(c: Chunk) {
    const s = c.set;
    c.leaving = true;
    for (let i = c.a; i < c.b; i++) if (s.live[i] === 1) s.live[i] = -1;
  }
  private drop(c: Chunk) {
    const s = c.set; c.leaving = false; c.shed = false;
    for (let i = c.a; i < c.b; i++) if (s.live[i]) { s.live[i] = 0; s.shown--; this.shown--; }
    c.on = false; c.heat = 0; c.primed = false;
  }
  private wake(s: Set_, i: number) {
    s.live[i] = 1; s.shown++; this.shown++;
    s.fade[i] = this.fresh ? 1 : 0;
    const r = hash32(s.seed[i]);
    const c = s.kind[i] & STILL ? s.still![i] : s.kind[i] & WORKER ? CLIP.work : s.kind[i] & STROLL ? CLIP.walk : this.rest(s, i, r);
    s.clip[i] = s.prev[i] = c; s.t0[i] = s.p0[i] = this.time - (r >>> 8 & 255) / 30 - 1; s.until[i] = this.time + ((r >>> 16) & 255) / 30;
    s.look[i] = s.lookT[i] = 0;
  }
  /** Pose between passes; a few keen fans stay up and keep going. */
  private rest(s: Set_, i: number, r: number): number {
    const u = (r >>> 12 & 1023) / 1024, z = s.zeal[i], lively = 0.05 + 0.15 * z + (z > 0.75 ? 0.2 : 0) + this.base * 0.4, role = s.role[i], mood = s.mood[i];
    if (s.kind[i] & WALL) return CLIP.lean;
    if (mood === CHAT) return u < 0.7 ? CLIP.talk : u < 0.85 ? CLIP.look : CLIP.stand;
    if (s.kind[i] & PERCH) return u < 0.2 ? CLIP.sitphone : CLIP.sit;
    if (s.kind[i] & SEATED) {
      if (u < lively * 0.8) {
        if (SIT_CHEER >= 0 && u >= lively * 0.4) { s.kind[i] = SEATED; return SIT_CHEER; }
        s.kind[i] |= STAYS; return u < lively * 0.4 ? CLIP.cheer : CLIP.clap;
      }
      s.kind[i] = SEATED; return calmSit[r & 7];
    }
    if (mood === LEAN) return CLIP.cheer;
    if (mood === FILM && role >= 0 && u < 0.45) return CLIP.photo;
    if (u < lively && mood !== CALM && mood !== SELFIE) return mood === POINT ? CLIP.look : role >= 0 ? ROLE_HOT[role] : mood === CHEER ? CLIP.cheer : mood === FILM ? CLIP.photo : CLIP.clap;
    if (role >= 0) return (r >>> 5 & 3) ? ROLE_REST[role] : (r >>> 7 & 7) === 0 && s.body[i] === BODY.adult ? CLIP.drinkStand : calmStand[(role + (r >>> 9 & 1) * 3) & 7];
    // Each person keeps a couple of habits of their own.
    const own = s.seed[i] >>> 20;
    if (own % 9 === 0 && s.body[i] === BODY.adult && (r & 1)) return CLIP.drinkStand;
    return calmStand[(own + (r >>> 3 & 1) * 3) & 7];
  }
  /** Start a freshly shown block already reacting to nearby karts. */
  private prime(c: Chunk) {
    this.think(c, 0.5, true);
    const s = c.set;
    for (let i = c.a; i < c.b; i++) if (s.live[i] && s.t0[i] === this.time) { s.prev[i] = s.clip[i]; s.t0[i] = s.p0[i] = this.time - 0.5 - (s.seed[i] & 7) * 0.2; }
    for (let i = c.a; i < c.b; i++) s.look[i] = s.lookT[i];
  }
  private pose(s: Set_, i: number, c: number) {
    if (s.clip[i] === c) return;
    s.prev[i] = s.clip[i]; s.p0[i] = s.t0[i]; s.clip[i] = c; s.t0[i] = this.time;
  }

  private think(c: Chunk, dt: number, prime = false) {
    if (!c.on) return;
    // Nearest approaching kart.
    let drive = 0, bd = 70 * 70, bi = -1;
    const K = this.K;
    for (let k = 0; k < this.kn; k++) {
      const o = k * 5;
      if (K[o + 1] - c.y > 40 || c.y - K[o + 1] > 20) continue;
      const rx = c.x - K[o], rz = c.z - K[o + 2], sp = Math.sqrt(K[o + 3] * K[o + 3] + K[o + 4] * K[o + 4]);
      // The wave runs ahead of the kart so the driver sees it.
      const lead = sp > 4 ? Math.min(3, 75 / sp) : 0;
      const t = sp > 4 ? clamp((rx * K[o + 3] + rz * K[o + 4]) / (sp * sp), 0, lead) : 0;
      const ex = rx - K[o + 3] * t, ez = rz - K[o + 4] * t, e2 = ex * ex + ez * ez;
      if (sp > 4 && e2 < 2500) drive += (1 - Math.sqrt(e2) / 50) * (k === 0 ? 1.5 : 0.5);
      // A kart waiting nearby draws some attention too.
      else if (k === 0 && sp <= 4 && e2 < 3600) drive += 0.45 * (1 - Math.sqrt(e2) / 60);
      const q = rx * rx + rz * rz - (k === 0 ? 300 : 0);
      if (q < bd) { bd = q; bi = o; }
    }
    for (const b of this.bursts) {
      const d = Math.hypot(c.x - b.x, c.z - b.z), age = this.time - b.t - d / 60;
      if (d < b.r && age > 0) drive = Math.max(drive, b.level * clamp((b.dur - (this.time - b.t)) / 1.5, 0, 1) * (1.2 - (0.5 * d) / b.r));
    }
    drive = Math.min(1, drive);
    const was = c.heat;
    c.heat += (drive - c.heat) * (prime ? 1 : Math.min(1, dt * (drive > c.heat ? 5 : 0.7)));
    if (bi >= 0) { c.kx = K[bi]; c.kz = K[bi + 2]; c.kd = Math.max(0, bd); } else c.kd = 1e9;
    if (was < 0.5 && c.heat >= 0.5 && Math.hypot(c.x - this.fx, c.z - this.fz) < 60) this.cheer(c, c.set.shown, false);
    else if (c.heat < 0.2 && this.time - this.cheerAt > 6 && c.set.shown > 4 && Math.hypot(c.x - this.fx, c.z - this.fz) < 40) this.cheer(c, c.set.shown, false);

    const s = c.set, heat = Math.max(c.heat, this.base), T = this.time;
    if (c.leaving) {
      let any = false;
      for (let i = c.a; i < c.b; i++) if (s.live[i]) { s.fade[i] -= dt * 1.6; if (s.fade[i] <= 0) { s.live[i] = 0; s.shown--; this.shown--; } else any = true; }
      if (!any) this.drop(c);
      return;
    }
    const closeness = Math.hypot(c.x - this.fx, c.z - this.fz);
    for (let i = c.a; i < c.b; i++) {
      const st = s.live[i];
      if (!st) continue;
      if (st < 0) { s.fade[i] -= dt * 1.6; if (s.fade[i] <= 0) { s.live[i] = 0; s.shown--; this.shown--; continue; } }
      else if (s.fade[i] < 1) s.fade[i] = Math.min(1, s.fade[i] + dt * 1.8);
      const kind = s.kind[i], seated = kind & SEATED, z = s.zeal[i];
      if (closeness < 70) {
        let tgt = 0;
        if (c.kd < 3600 && !(s.seed[i] % 7 === 0 && heat < 0.6) && s.clip[i] !== CLIP.phone && s.clip[i] !== CLIP.sitphone) tgt = clamp(wrap(headingOf(c.kx - s.x[i], c.kz - s.z[i]) - s.h[i]), -1.15, 1.15);
        else tgt = (hash01(s.seed[i] + (((T * 0.2 + z * 9) | 0) << 3)) - 0.5) * 0.8;
        s.lookT[i] = tgt;
      } else s.lookT[i] = 0;
      if (kind & STILL) { s.lookT[i] *= 0.3; continue; }
      if (kind & (WORKER | WALL)) continue;
      const cur = s.clip[i], mood = s.mood[i], role = s.role[i];
      if (mood === LEAN || kind & STROLL) continue;
      if (mood === CHAT) { s.lookT[i] *= 0.3; if (T > s.until[i]) { s.until[i] = T + 3 + hash01(s.seed[i] + (T | 0)) * 5; this.pose(s, i, this.rest(s, i, hash32(s.seed[i] + (T | 0) * 131))); } continue; }
      const hot = cur === CLIP.cheer || cur === CLIP.clap || cur === SIT_CHEER;
      // Thresholds and delays differ per person, so reactions ripple through a group.
      const go = mood !== CALM && heat > 0.95 - z * 0.95;
      const busy = (cur === CLIP.photo || cur === CLIP.selfie || (cur === CLIP.look && mood === POINT)) && T < s.until[i];
      if (go && !hot && !busy && T - s.t0[i] > 0.5 && hash01(s.seed[i] + ((T * 7) | 0) * 31) < (prime ? 0.6 : 0.1 + z * 0.3)) {
        const r = hash01(s.seed[i] ^ ((T | 0) * 977));
        if (kind & PERCH) { if (SIT_CHEER < 0 || mood === FILM) continue; this.pose(s, i, SIT_CHEER); }
        else if (seated) {
          if (mood === FILM && heat < 0.8) continue;
          if (SIT_CHEER >= 0 && !(mood === CHEER && z > 0.55)) this.pose(s, i, SIT_CHEER);
          else if (z > 0.5 || (heat > 0.9 && r < 0.35)) { s.kind[i] = kind | STAYS; this.pose(s, i, mood === CHEER ? CLIP.cheer : CLIP.clap); }
          else continue;
        } else if (mood === POINT && heat < 0.85) { this.pose(s, i, CLIP.look); s.until[i] = T + 1.5 + r * 1.5; continue; }
        else if (mood === SELFIE) { this.pose(s, i, CLIP.selfie); s.until[i] = T + 2 + r * 2; continue; }
        else if (mood === FILM) { this.pose(s, i, CLIP.photo); s.until[i] = T + 2 + r * 3; continue; }
        else if (role >= 0) this.pose(s, i, ROLE_HOT[role]);
        else this.pose(s, i, (mood === CHEER ? r < 0.8 : r > 0.85) ? CLIP.cheer : CLIP.clap);
        s.until[i] = T + 1.2 + hash01(r * 1e6 | 0) * 2.4;
      } else if (T > s.until[i]) {
        const r = hash32(s.seed[i] + ((T * 10) | 0) * 131), u = (r & 1023) / 1024;
        if (hot && heat > 0.55 && go && u < 0.7) {
          // Some switch between cheering and clapping mid-pass.
          if (!seated && role < 0 && u < 0.2) this.pose(s, i, cur === CLIP.cheer ? CLIP.clap : CLIP.cheer);
          s.until[i] = T + 0.8 + u; continue;
        }
        this.pose(s, i, hot && !(kind & PERCH) && (seated || role < 0) ? (seated ? ((s.kind[i] = SEATED), calmSit[r & 7]) : calmStand[r & 7]) : this.rest(s, i, r));
        const nc = s.clip[i], brief = nc === CLIP.photo || nc === CLIP.cheer || nc === CLIP.clap || nc === SIT_CHEER;
        s.until[i] = T + (brief ? 1.5 + ((r >>> 14) & 255) / 90 : 3 + ((r >>> 14) & 255) / 35);
      }
    }
  }

  write(B: CrowdBuffer, o: number, out: Int32Array, dt: number): number {
    const T = this.time, k = Math.min(1, dt * 6), wet = this.rain > 0.15;
    for (let q = 0; q < this.order.length; q++) {
      const c = this.order[q]; if (!c.on) continue;
      const s = c.set;
      for (let i = c.a; i < c.b; i++) {
        if (!s.live[i]) continue;
        if (o >= B.capacity) return o;
        const cl = s.clip[i], age = T - s.t0[i];
        s.look[i] += (s.lookT[i] - s.look[i]) * k;
        let x = s.x[i], z = s.z[i], h = s.h[i], sp = 0, gone = 0;
        if (s.kind[i] & STAYS) { x -= Math.sin(s.h[i]) * 0.3; z -= Math.cos(s.h[i]) * 0.3; }
        else if (s.kind[i] & STROLL) {
          // Back and forth along a clear lane; companions share the phase.
          const half = s.seat[i], lap = half * 4;
          sp = 1.15; gone = T * sp + ((Math.round(half * 1000) * 7.31) % lap);
          const ph = gone % lap, back = ph > half * 2, off = (back ? lap - ph : ph) - half;
          x -= Math.sin(h) * off; z -= Math.cos(h) * off;
          if (back) h = wrap(h + Math.PI);
        }
        B.x[o] = x; B.y[o] = s.y[i]; B.z[o] = z; B.heading[o] = h;
        let f = s.covered ? FLAG.sheltered : 0;
        if (!f && wet && !(s.kind[i] & (SEATED | WALL)) && (s.seed[i] & 15) < 10) f = FLAG.umbrella;
        // Diners and stall keepers sit close to their furniture, where a cast shadow adds little.
        if (s.kind[i] & STILL) f |= FLAG.noShadow;
        B.flags[o] = f; B.zone[o] = this.zone; B.fade[o] = s.fade[i];
        B.uid[o] = s.uid[i]; B.seed[o] = s.seed[i]; B.style[o] = s.style[i]; B.body[o] = s.body[i];
        B.speed[o] = sp; B.travel[o] = gone; B.turn[o] = 0; B.slope[o] = 0;
        B.clip[o] = cl; B.clipTime[o] = age; B.prevClip[o] = s.prev[i]; B.prevTime[o] = T - s.p0[i];
        B.blend[o] = cl === s.prev[i] || age >= BLEND_TIME ? 1 : age / BLEND_TIME;
        B.seat[o] = sp ? 0.42 : s.seat[i]; B.lookYaw[o] = s.look[i];
        out[o] = -1;
        o++;
      }
    }
    return o;
  }

  count(x: number, y: number, z: number, r: number, band: number) {
    let n = 0;
    for (const c of this.order) if (c.on && (c.x - x) ** 2 + (c.z - z) ** 2 < (r + 16) ** 2) for (let i = c.a; i < c.b; i++) {
      const s = c.set; if (s.live[i] && (s.x[i] - x) ** 2 + (s.z[i] - z) ** 2 <= r * r && (band === Infinity || Math.abs(s.y[i] - y) <= band)) n++;
    }
    return n;
  }
  each(fn: (s: Set_, i: number) => void) { for (const c of this.order) if (c.on) for (let i = c.a; i < c.b; i++) if (c.set.live[i]) fn(c.set, i); }
  /** Calls back for every shown spectator sitting on a stool of their own. */
  eachStool(fn: (x: number, y: number, z: number, h: number) => void) {
    for (const c of this.order) if (c.on) { const s = c.set; for (let i = c.a; i < c.b; i++) if (s.live[i] && s.kind[i] & STOOL && s.fade[i] > 0.5 && (s.x[i] - this.fx) ** 2 + (s.z[i] - this.fz) ** 2 < 120 * 120) fn(s.x[i], s.y[i], s.z[i], s.h[i]); }
  }
  activeSets() { let n = 0; for (const s of this.sets.values()) if (s.shown) n++; return n; }
}
const byScore = (a: Chunk, b: Chunk) => a.score - b.score;

function fromKit(a: KitArea): Spot[] {
  const out: Spot[] = [];
  for (const r of a.rows) {
    const p = r?.points?.[0], q = r?.points?.[r.points.length - 1];
    if (!p || !q || !(r.count > 0)) continue;
    const kind = r.pose === 'sit' ? SEATED : r.pose === 'work' ? WORKER : 0;
    for (let i = 0; i < r.count; i++) {
      const t = (i + 0.5) / r.count;
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, h: r.heading || 0, kind, seat: r.seatHeight ?? 0.42 });
    }
  }
  return out;
}
function fromDef(def: CrowdGroup): Spot[] {
  const own = def.id.startsWith(OWN), still = stillGroups.has(def);
  return (def.spots as LineSpot[]).filter((s) => s?.pos).map((s) => {
    const kind = s.pose === 'sit' || (s.seatHeight ?? 0) > 0 ? SEATED : s.pose === 'work' ? WORKER : 0;
    const o: Spot = { x: s.pos.x, y: s.pos.y, z: s.pos.z, h: s.heading || 0, kind, seat: s.seatHeight ?? 0.42 };
    if (still) { o.kind = kind | STILL; o.still = poseClip(s.pose, kind === SEATED); o.dress = styleIndex(s.style); }
    if (own) { o.kind = kind === SEATED ? SEATED | PERCH : s.pose === 'lean' ? WALL : kind; o.party = s.party; o.order = s.rank; o.front = s.lean; o.chat = s.chat; o.keen = s.keen; o.walk = s.walk; if (s.stool) o.kind |= STOOL; }
    return o;
  });
}

type Room = (x: number, y: number, z: number) => number;

/** Rearrange a kit line into parties along its front row. Null when the rows don't chain up. */
function kitLine(a: KitArea, rng: Rng, room: Room, scale: number, rich: number, ledge: Room | null, hot: boolean, signs: SignShadow | null): Fan[] | null {
  interface Seg { p: V; q: V; h: number; len: number; at: number; deep: number; n: number }
  const runs: Seg[][] = [];
  for (const r of a.rows) {
    const p = r?.points?.[0], q = r?.points?.[r.points.length - 1];
    if (!p || !q || !(r.count > 0)) continue;
    if (r.pose === 'sit' || r.pose === 'work') return null;
    const h = r.heading || 0, len = Math.hypot(q.x - p.x, q.z - p.z);
    if (len < 0.5) continue;
    const run = runs[runs.length - 1], last = run?.[run.length - 1];
    if (last && Math.abs(wrap(last.h - h)) < 0.05) {
      const behind = (p.x - last.p.x) * Math.sin(h) + (p.z - last.p.z) * Math.cos(h);
      if (behind > 0.4 && Math.hypot(p.x - last.p.x, p.z - last.p.z) < 6) { last.deep++; last.n += r.count; continue; }
    }
    const seg: Seg = { p, q, h, len, at: 0, deep: 0, n: r.count };
    if (last && Math.hypot(p.x - last.q.x, p.z - last.q.z) < 2.5) { seg.at = last.at + last.len; run.push(seg); } else runs.push([seg]);
  }
  if (!runs.length) return null;
  const out: Fan[] = [], seed = rng.u32();
  for (const run of runs) {
    const end = run[run.length - 1], total = end.at + end.len;
    let n = 0, deep = 0;
    for (const g of run) { n += g.n; deep = Math.max(deep, g.deep); }
    // The grid and key corners fill as one band; other long runs break into a few gatherings.
    const grid = a.s0 !== undefined && a.s0 < 120 && (a.s1 ?? 0) > -80;
    const perM = n / total, whole = grid || hot || perM > 2.4 || hash01(seed) < 0.5;
    let part = 0;
    for (let u0 = 0; u0 < total - 3; part++) {
      let len = whole ? Math.min(total, grid ? total : 48) : rng.range(18, 34);
      if (total - u0 - len < 12) len = total - u0;
      const draw = rng.next(), full = whole && (part === 0 || grid) ? 2 : draw > 0.3 ? 1.2 : 0.5;
      const rear = full >= 1.8 ? Math.max(2, Math.min(3, deep)) : 0;
      const places = barrierLine(rng, { len, busy: full, rear: rear + (rich && full > 1 ? 1 : 0), rich, taper: !grid });
      const base = rng.u32() & 0xffffff, first = out.length;
      for (const pl of places) {
        const u = u0 + pl.u;
        if (u < 0 || u > total || (scale < 1 && hash01(base + pl.party) > 0.5 + 0.5 * scale)) continue;
        let g = run[0];
        for (const c of run) { if (c.at > u) break; g = c; }
        const t = clamp((u - g.at) / g.len, 0, 1), bx = Math.sin(g.h), bz = Math.cos(g.h);
        const x0 = g.p.x + (g.q.x - g.p.x) * t, y0 = g.p.y + (g.q.y - g.p.y) * t, z0 = g.p.z + (g.q.z - g.p.z) * t;
        // Step up to the barrier where the ground allows.
        let d = pl.d, x = x0 + bx * d, z = z0 + bz * d, y = room(x, y0, z);
        if (y !== y && pl.row === 0) { d = 0; x = x0; z = z0; y = y0; }
        if (y !== y || signs?.hides(x, y, z, bx, bz)) continue;
        const ux = (g.q.x - g.p.x) / g.len, uz = (g.q.z - g.p.z) / g.len, ct = Math.cos(pl.turn), st = Math.sin(pl.turn);
        if (pl.walk) {
          let ok = true;
          for (let r = -pl.walk; r <= pl.walk && ok; r += 1) ok = Math.abs(room(x + ux * r, y, z + uz * r) - y) < 0.12;
          if (!ok) continue;
        }
        let free = true;
        for (let i = Math.max(0, first - 20); i < out.length && free; i++) free = (out[i].x - x) ** 2 + (out[i].z - z) ** 2 > 0.27;
        if (!free) continue;
        const clan = hash32(base + pl.party);
        const stool = pl.row === 6 && !pl.chat && hash01(clan + 3) < 0.3;
        out.push({ x, y, z, h: wrap(headingOf(-bx * ct + ux * st, -bz * ct + uz * st) + (pl.walk ? 0 : rng.range(-0.12, 0.12))), kind: stool ? SEATED | PERCH | STOOL : 0, seat: stool ? 0.4 : 0.42, front: pl.row === 0 && !pl.chat, chat: pl.chat, keen: pl.keen, walk: pl.walk, rank: stool ? 0 : pl.rank, k: pl.k, mood: 0.2 + 0.5 * hash01(clan) + 0.3 * noise(seed, u / 20), clan });
        if (ledge && pl.row === 0 && !pl.keen && !pl.chat && rng.chance(0.3)) for (let r = 2; r < 4; r += 0.5) {
          const lx = x + bx * r, lz = z + bz * r, top = ledge(lx, y, lz);
          if (top !== top) continue;
          if (room(lx - bx * 0.6, y, lz - bz * 0.6) === room(lx - bx * 0.6, y, lz - bz * 0.6) && !out.some((o) => (o.x - lx) ** 2 + (o.z - lz) ** 2 < 1.2))
            out.push({ x: lx, y, z: lz, h: g.h, kind: SEATED | PERCH, seat: top - y, rank: 0, k: 0, mood: 0.5, clan });
          break;
        }
      }
      u0 += len + rng.range(1.5, 5);
    }
  }
  return out;
}

/** Choose who turns up: friends and families side by side, with the odd empty seat scattered through a stand. */
function layout(spots: Spot[], rng: Rng, shape: boolean, scale: number, rich = 0, fill = 1) {
  const out: Fan[] = [];
  if (!spots.length) return out;
  const seed = rng.u32();
  let minY = Infinity, maxY = -Infinity;
  for (const s of spots) { minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y); }
  let left = 0, clan = 0, mood = 0, luck = 0, k = 0, tierBias = 0;
  // A part-filled stand gathers in a few clusters, fullest low down.
  const pull = (s: Spot) => { const u = s.x * Math.cos(s.h) - s.z * Math.sin(s.h), t = maxY - minY > 1 ? (s.y - minY) / (maxY - minY) : 0; return noise(seed + 41, u / 8) * 0.75 + noise(seed + 43, u / 3 + t * 2.2) * 0.25 - t * 0.18; };
  let cut = -Infinity;
  if (fill < 1 && shape) { const v = spots.filter((s) => s.kind & SEATED).map(pull).sort((p, q) => q - p); if (v.length) cut = v[Math.min(v.length - 1, Math.floor(v.length * Math.min(1, fill + rich * 0.1)))]; }
  for (const s of spots) {
    if (s.kind === WORKER) { out.push({ ...s, rank: 0, k: 0, mood: 0, clan: seed }); continue; }
    if (s.kind & STILL) { out.push({ ...s, rank: out.length, k: 0, mood: 0, clan: hash32(seed + out.length) }); continue; }
    const rx = Math.cos(s.h), rz = -Math.sin(s.h), u = s.x * rx + s.z * rz, depth = s.x * Math.sin(s.h) + s.z * Math.cos(s.h);
    if (s.party !== undefined) {
      if (clan !== hash32(s.party)) { clan = hash32(s.party); k = 0; mood = 0.2 + 0.8 * hash01(clan); }
      out.push({ ...s, h: s.walk ? s.h : wrap(s.h + rng.range(-0.12, 0.12)), rank: s.order ?? 0, k: k++, mood, clan });
      continue;
    }
    if (left <= 0) {
      left = 1 + Math.floor(rng.next() * (s.kind ? 5 : 4.2)); clan = rng.u32(); k = 0;
      luck = rng.next();
      mood = 0.2 + 0.5 * rng.next() + 0.3 * noise(seed, u / 20);
      tierBias = maxY - minY > 1 ? (s.y - minY) / (maxY - minY) : 0;
    }
    left--;
    const field = noise(seed + 17, u / 9 + Math.floor(depth / 6) * 3.1), wave = noise(seed + 5, u / 30);
    let keep: number, rank: number, roll = luck;
    if (s.kind & SEATED && cut > -Infinity) { keep = pull(s) + (luck - 0.5) * 0.12 >= cut ? 0.97 : 0.03; rank = luck * 0.6 + rng.next() * 0.4; }
    else if (s.kind & SEATED) { keep = 0.995 - 0.06 * tierBias; rank = rng.next() * 0.7 + luck * 0.15 + tierBias * 0.4; roll = rng.next(); }
    else { keep = clamp(-0.1 + 1.9 * field + 0.5 * (wave - 0.5), 0, 1); rank = luck * 0.5 + (1 - field) * 0.5 + rng.next() * 0.05; }
    if (scale < 1) keep *= 0.5 + 0.5 * scale;
    else if (rich && cut === -Infinity) keep += 0.45 * rich;
    if (!shape || roll < keep) {
      let { x, z, h } = s;
      if (!(s.kind & SEATED)) {
        if (shape) { const a = rng.range(-0.12, 0.12), b = rng.range(-0.1, 0.3) + (1 - field) * 0.8; x += rx * a + Math.sin(h) * b; z += rz * a + Math.cos(h) * b; }
        h = wrap(h + rng.range(-0.35, 0.35));
      } else h = wrap(h + rng.range(-0.08, 0.08));
      out.push({ x, y: s.y, z, h, kind: s.kind, seat: s.seat, rank: shape ? rank : out.length, k, mood, clan });
    }
    k++;
  }
  return out;
}
