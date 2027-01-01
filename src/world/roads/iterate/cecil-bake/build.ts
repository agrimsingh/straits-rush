// Places the baked streetscape along Cecil Street and the bridge over McCallum Street and Robinson Road.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { clearanceMask, type Track } from '../../../../sim/track';
import { getBuildingIndex } from '../../../buildings/api';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import type { Trackside, TracksideCut } from '../../../trackside/types';
import { FLAG as OPEN, openOf } from '../../../trackside/it/cecil-rails/flag';
import { cecilBoundary } from '../../../trackside/it/cecil-rails/open';
import { addClearance, lineOf, registry, resolvePlant, type ResolvedPlant, type XYZ } from '../../../vegetation/core/api';
import type { Roads } from '../../sim/api';
import { BED, BRIDGE, CUTS, FRASERS_ALONG, GROUND_END, PROPS, RUNS, S0, S1, SPANS, TREES, frasers, type Run, type Variant } from './layout';
import { bakedMaterial, leafMaterial, leafSheet } from './material';
import { createFit } from '../cecil-fit/fit';
import { fitVariant } from '../cecil-fit/flag';
import { cecilEdges, openEntry } from '../edges-fix/cecil';
import { FLAG as EDGES, variantOf as edgesOf } from '../edges-fix/plan';
import { LEAVES, PACK, merge, readPack, type Frame, type Placement } from './pack';
import { signSheet } from './signs';

export const OWNER = 'roads-it:cecil-bake';
type XZ = [number, number];
type V3 = [number, number, number];
export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

/** Height of each modelled tree and the stock species that stands in for it. */
const OWN: Record<string, number> = { gnetum: 8.5, keruntum: 6.5 };
const STOCK: Record<string, string> = { gnetum: 'sterculia', keruntum: 'young-street-tree' };

const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export async function buildCecil(ctx: WorldContext, race: RaceSession, t: Track, variant: Variant): Promise<Live | null> {
  const t0 = performance.now();
  const ts = ctx.services.get<Trackside>('trackside');
  const [buf, leafBuf] = await Promise.all([assetIO.tryRead(PACK), variant === 'grove' ? assetIO.tryRead(LEAVES) : null]);
  if (!buf || !ts?.cut) return null;
  const [pack, leaves] = await Promise.all([readPack(buf), leafBuf ? leafSheet(leafBuf) : null]);
  const fv = leaves ? fitVariant(ctx.params.raw.get('roadsit.cecil-fit')) : null, fit = fv ? createFit(pack, fv) : null;
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = getBuildingIndex();
  const mask = clearanceMask(t);
  const undo: (() => void)[] = [];
  const garden = variant === 'garden';
  const rich = ctx.quality.tier !== 'medium' && ctx.quality.tier !== 'low';

  // ---- stations every half metre along both edges
  const A = S0 - 10, B = GROUND_END + 10, STEP = 0.5;
  const table: Record<number, Frame[]> = { 1: [], [-1]: [] };
  for (const side of [1, -1]) for (let s = A; s <= B; s += STEP) {
    const f = t.frameAt(0, s), d = side > 0 ? f.L : -f.R;
    const x = f.x + f.fz * d, z = f.z - f.fx * d;
    table[side]!.push({ x, y: t.pointAt(0, s, d).y, z, ax: f.fx, az: f.fz, ox: f.fz * side, oz: -f.fx * side });
  }
  const edge = (s: number, side: number, out: Frame = { x: 0, y: 0, z: 0, ax: 0, az: 0, ox: 0, oz: 0 }): Frame => {
    const T = table[side]!, u = Math.min(T.length - 1.001, Math.max(0, (s - A) / STEP)), i = Math.floor(u), k = u - i, a = T[i]!, b = T[i + 1]!;
    out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
    out.ax = a.ax + (b.ax - a.ax) * k; out.az = a.az + (b.az - a.az) * k; out.ox = a.ox + (b.ox - a.ox) * k; out.oz = a.oz + (b.oz - a.oz) * k;
    return out;
  };
  const at = (s: number, side: number, e: number, h = 0): V3 => { const f = edge(s, side); return [f.x + f.ox * e, f.y + h, f.z + f.oz * e]; };
  const ground = (x: number, z: number, y: number) => {
    const h = roads?.surfaceAt(x, z, y)?.y ?? ctx.world.groundHeight(x, z);
    return Math.abs(h - y) < 1 ? h : y;
  };
  const loc = (x: number, z: number) => t.locateOn(0, x, 4, z);
  const near = (x: number, z: number, r = 20) => { const l = loc(x, z); return l.s > A && l.s < B && l.outside < r; };

  // ---- what already stands here
  const fixed: V3[] = [];
  for (const p of ts.edgeCover?.posts ?? []) if (near(p.x, p.z)) fixed.push([p.x, p.z, p.sign ? 0.5 : 0.6]);
  for (const p of ts.footprints ?? []) if (p.kind && near(p.x, p.z)) fixed.push([p.x, p.z, Math.min(p.r, 1)]);
  const signs = (ts.edgeCover?.posts ?? []).filter((p) => p.sign && near(p.x, p.z, 6));
  // Event flags and posts of the track's own dressing.
  const pieces = ts.group.getObjectByName('chinatown-set-pieces');
  const ev = (pieces?.getObjectByName('park-cut') as THREE.Mesh | undefined)?.geometry.attributes.position;
  const cells = new Set<number>(), tall = new Set<number>();
  const cues: { s: number; side: number }[] = [];
  if (ev) for (let i = 0; i < ev.count; i++) {
    const x = ev.getX(i), z = ev.getZ(i), c = (Math.round(x) + 4096) * 8192 + Math.round(z) + 4096;
    if (x < -730 || x > -540 || z < 420 || z > 640) continue;
    const high = ev.getY(i) > 6.5 && !tall.has(c);
    if (cells.has(c) && !high) continue;
    if (high) tall.add(c);
    const first = !cells.has(c); cells.add(c);
    if (!near(x, z, 10)) continue;
    if (first) fixed.push([x, z, 0.6]);
    if (high) { const l = loc(x, z); if (l.outside < 6) cues.push({ s: l.s, side: l.offset > 0 ? 1 : -1 }); }
  }
  for (const p of ts.footprints ?? []) if ((p.kind === 'sign' || p.kind === 'flag') && near(p.x, p.z, 6)) { const l = loc(p.x, p.z); cues.push({ s: l.s, side: l.offset > 0 ? 1 : -1 }); }
  /** Whether a crown here would stand between drivers and a flag, banner or board. */
  const hides = (s: number, side: number) => cues.some((q) => q.side === side && s > q.s - 13 && s < q.s + 2.5);
  const fans: { s: number; side: number; e: number }[] = [];
  for (const p of (pieces?.userData.fans ?? []) as CrowdSpot[]) {
    if (!near(p.pos.x, p.pos.z, 8)) continue;
    const l = loc(p.pos.x, p.pos.z); fans.push({ s: l.s, side: l.offset > 0 ? 1 : -1, e: l.outside });
  }
  const blocked = (x: number, z: number, r: number) => fixed.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r);
  const solid = (x: number, y: number, z: number, r = 0.2, h = 1.5) => !!blds?.resolveCircle(x, y + 0.3, z, r, h).hit;

  const placed: (Placement & { s: number })[] = [], plants: ResolvedPlant[] = [], spots: CrowdSpot[] = [];
  const crowds = ctx.services.get<CrowdsService>('crowds');
  let zones = 0;
  const band = (s0: number, s1: number, side: number, e0: number, e1: number): XZ[] => {
    const r: XZ[] = [], n = Math.max(1, Math.ceil((s1 - s0) / 4));
    for (let i = 0; i <= n; i++) { const p = at(s0 + ((s1 - s0) * i) / n, side, e0); r.push([p[0], p[2]]); }
    for (let i = n; i >= 0; i--) { const p = at(s0 + ((s1 - s0) * i) / n, side, e1); r.push([p[0], p[2]]); }
    return r;
  };
  const hush = (ring: XZ[]) => { if (crowds) undo.push(crowds.suppress(`${OWNER}:${zones++}`, { ring, minY: 2, maxY: 9 })); };
  const clear = (polygon: XZ[], affects: 'all' | 'understory' | 'trees', margin = 0) => { const h = addClearance({ polygon, affects, clearGrass: false, margin }); undo.push(() => h.remove()); };

  /** Unmirrored frame at a point beside the route; +x runs with traffic. */
  const rigid = (s: number, side: number, e: number, y?: number): Frame => {
    const f = edge(s, side), x = f.x + f.ox * e, z = f.z + f.oz * e;
    return { x, y: y ?? ground(x, z, f.y), z, ax: f.ax, az: f.az, ox: -f.az, oz: f.ax };
  };
  const grow = (species: string, p: XYZ, height: number, crown?: number, variant?: number) => plants.push(resolvePlant({ species, position: p, height, crown, variant }));

  // ---- furniture first, so planting keeps clear of it
  const surface = (s: number, side: number) => (RUNS.some((r) => r.side === side && s >= r.s0 && s <= r.s1) ? 0.2 : null);
  for (const [model, s, side, e] of fit?.props ?? PROPS) {
    const f = edge(s, side), lift = surface(s, side);
    let fr = rigid(s, side, e, lift === null ? undefined : f.y + lift);
    if (model === 'taxi') {
      const a = at(s, side, e), b = at(s + 6, side, e), L = Math.hypot(b[0] - a[0], b[2] - a[2]), ax = (b[0] - a[0]) / L, az = (b[2] - a[2]) / L;
      fr = { x: a[0], y: f.y + 0.23, z: a[2], ax, az, ox: -az, oz: ax };
      hush(band(s - 2, s + 9, side, 0, e + 2.6)); clear(band(s - 2, s + 9, side, 0, e + 3.5), 'all', 1);
      for (let u = -1; u <= 8; u += 1.5) fixed.push([a[0] + ax * u - az * 0.9, a[2] + az * u + ax * 0.9, 1.4]);
      [[2.6, 0.9, 'wait'], [3.7, 1.1, 'phone'], [5.2, 0.8, 'cheer']].forEach(([u, w, pose]) => spots.push({
        pos: { x: a[0] + ax * (u as number) - az * (w as number), y: fr.y, z: a[2] + az * (u as number) + ax * (w as number) }, heading: Math.atan2(-az, ax), pose: pose as string,
      }));
    } else if (model === 'handrail') {
      for (let u = 0; u <= 6; u += 1.5) fixed.push([fr.x + fr.ax * u, fr.z + fr.az * u, 0.5]);
    } else {
      if (model === 'cabinet') fr = { ...fr, ox: f.ox, oz: f.oz, ax: f.oz, az: -f.ox };
      fixed.push([fr.x, fr.z, model === 'cabinet' ? 1 : 0.3]);
    }
    placed.push({ model, frame: fr, s });
  }

  // ---- trees
  const trunks: XZ[] = [];
  const tree = (species: string, s: number, side: number, e: number, h: number, w: number | undefined, y: number, stakes = false) => {
    for (const ds of [0, 1.2, -1.2, 2.4, -2.4]) {
      const own = OWN[species];
      if (own && hides(s + ds, side)) continue;
      const p = at(s + ds, side, e, y);
      if (blocked(p[0], p[2], 0.9) || solid(p[0], p[1], p[2], 0.8, 5) || mask.distance(p[0], p[2], 5) < 0.9) continue;
      if (fans.some((q) => q.side === side && s + ds > q.s - (own ? 6 : 1.6) && s + ds < q.s + 1.6 && Math.abs(q.e - e) < (own ? 2.4 : 1.4))) continue;
      if (trunks.some(([a, b]) => Math.hypot(a - p[0], b - p[2]) < 3)) continue;
      trunks.push([p[0], p[2]]);
      if (fit && own) placed.push(fit.tree(species, s + ds, p, h, stakes));
      else if (leaves && own) {
        const a = hash(s, 5) * 6.283, k = h / own, g = k * (0.9 + hash(s, 7) * 0.2);
        placed.push({ model: species + (trunks.length % 3), s, frame: { x: p[0], y: p[1], z: p[2], ax: Math.cos(a), az: Math.sin(a), ox: -Math.sin(a), oz: Math.cos(a) }, sx: g, sy: k, sz: g, tone: 0.88 + hash(s, 3) * 0.2 });
      } else {
        // Sink stock broadleaf trunks so their crowns start nearer the surveyed 2 m.
        const sink = own ? 1.3 : 0;
        grow(own ? STOCK[species]! : species, [p[0], p[1] - sink, p[2]], h + sink, w, Math.floor(hash(s, side) * 2));
      }
      if (stakes) placed.push({ model: 'stakes', frame: rigid(s + ds, side, e, p[1]), s });
      return true;
    }
    return false;
  };
  for (const [sp, s, side, e, h] of fit?.trees ?? TREES) tree(sp, s, side, e, h, undefined, 0.25);

  // ---- verges
  const tmp = edge(S0, 1);
  const lay = (model: string, s0: number, s1: number, side: number, k: number) => {
    const n = Math.max(1, Math.round((s1 - s0) / 6)), L = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * L;
      placed.push({ model, s: a, frame: edge(a, side), bend: (u) => edge(a + u, side, tmp), sx: L / 6, sz: k, u0: a - S0 });
    }
  };
  const cap = (model: string, s: number, side: number, k: number, dir: 1 | -1) => {
    const f = edge(s, side);
    placed.push({ model: model + 'cap', s, frame: { ...f, ax: f.ax * dir, az: f.az * dir }, sz: k });
  };
  const line = (s0: number, s1: number, side: number, e: number, h: number): XYZ[] => {
    const n = Math.max(1, Math.ceil((s1 - s0) / 3));
    return Array.from({ length: n + 1 }, (_, i) => at(s0 + ((s1 - s0) * i) / n, side, e, h));
  };
  const row = (sp: string, pts: XYZ[], o: Parameters<typeof lineOf>[2] = {}, variant?: number) => {
    for (const p of lineOf(sp, pts, o)) { if (variant !== undefined) p.variant = variant; plants.push(p); }
  };
  const plantBed = (kind: Run['plants'], s0: number, s1: number, side: number, W: number, H: number, model: string, k: number, low: boolean) => {
    if (leaves && kind) { lay(`${model}-${kind}${low && model === 'narrow' ? '-low' : ''}`, s0, s1, side, k); return; }
    const c = 0.28 + W / 2, flip = side < 0, wide = W > 1.6;
    const seg = (sp: string, e: number, h: number, k: number, v?: number) => row(sp, line(s0 + 0.2, s1 - 0.2, side, e, h), { flip, scale: [k, k] }, v);
    const dots = (sp: string, e: number, h: number, gap: number, k0: number, k1: number, j = 0.15) => row(sp, line(s0 + 0.4, s1 - 0.4, side, e, h), { spacing: gap, jitter: j, scale: [k0, k1] });
    const top = H - 0.22;
    if (kind === 'hedge') {
      seg(garden ? 'hero-hedge' : 'hedge-low', c, top, wide ? 1.25 : 1.0);
      if (wide) seg('hedge-low', c + 0.5, top - 0.1, 1.0);
    } else if (kind === 'strap') {
      seg('hero-bed', c, top - 0.05, wide ? 1.15 : 0.8);
      dots('groundcover', 0.28 + W * 0.22, top - 0.12, 1.1, 0.9, 1.2);
      if (wide) dots(garden ? 'fern-clump' : 'hero-shrub', 0.28 + W * 0.72, top - 0.1, 1.6, 0.7, 1.0, 0.25);
    } else if (kind === 'shrub') {
      seg(garden ? 'bed-layered' : 'hero-bed', c, top - 0.05, wide ? 1.05 : 0.75, garden ? 4 : undefined);
      if (wide) dots('hero-shrub', c + 0.3, top - 0.1, 2.2, 0.7, 0.95, 0.2);
    } else if (kind === 'layered') {
      seg('hero-bed', c - 0.2, top - 0.05, wide ? 1.2 : 0.8);
      if (wide) { seg('bed-layered', c + 0.6, top - 0.1, 1.0, 5); dots('groundcover', 0.6, top - 0.15, 1.2, 0.9, 1.1); }
    }
  };

  let metres = 0;
  for (const r of fit?.runs ?? RUNS) {
    const k = r.k ?? 1, [W0, H0] = BED[r.bed] ?? [0, 0.22], W = W0 * k;
    // Split the run where spectators stand in the bed.
    const here = fans.filter((q) => q.side === r.side && q.s > r.s0 - 2 && q.s < r.s1 + 2 && q.e < W + 1.2);
    const parts: { a: number; b: number; busy: boolean }[] = [];
    for (let s = r.s0; s < r.s1; s += 1) {
      const busy = !!r.busy && here.some((q) => Math.abs(q.s - s - 0.5) < 2.5), last = parts[parts.length - 1];
      if (last && last.busy === busy) last.b = Math.min(r.s1, s + 1); else parts.push({ a: s, b: Math.min(r.s1, s + 1), busy });
    }
    for (const p of parts) if (!p.busy && p.b - p.a < 4 && parts.length > 1) p.busy = true;
    const joined: typeof parts = [];
    for (const p of parts) { const l = joined[joined.length - 1]; if (l && l.busy === p.busy) l.b = p.b; else joined.push({ ...p }); }
    for (const p of joined) {
      const model = p.busy ? r.busy! : r.bed, bed = BED[model];
      const kk = p.busy && model !== r.bed ? 0.85 : k;
      lay(model, p.a, p.b, r.side, kk);
      metres += p.b - p.a;
      if (bed) {
        const w = bed[0] * kk;
        if (p.a === r.s0) cap(model, p.a, r.side, kk, 1);
        if (p.b === r.s1) cap(model, p.b, r.side, kk, -1);
        plantBed(r.plants, p.a, p.b, r.side, w, bed[1], model, kk, p.busy || !!r.low);
        hush(band(p.a, p.b, r.side, 0, w + 0.5));
        clear(band(p.a, p.b, r.side, 0, w + (model === 'mound' ? 3.3 : 0.6)), 'understory');
      } else clear(band(p.a, p.b, r.side, 0, model === 'lawn' ? 6.5 : 3 * kk), 'understory');
      if (model === 'mound' && !p.busy && p.b - p.a > 10) {
        // Onlookers on the footway behind the bed.
        for (let s = p.a + 3 + hash(p.a) * 6; s < p.b - 3; s += 14 + hash(s) * 10) {
          const n = 3 + Math.floor(hash(s, 2) * 4);
          for (let i = 0; i < n && s + i < p.b - 1; i++) {
            const q = at(s + i * 0.9, r.side, W + 1.0 + hash(s, i) * 0.8, 0.23), f = edge(s, r.side);
            if (solid(q[0], q[1], q[2], 0.3)) continue;
            spots.push({ pos: { x: q[0], y: q[1], z: q[2] }, heading: Math.atan2(f.ox, f.oz) + (hash(i, s) - 0.5) * 0.7, pose: ['cheer', 'watch', 'clap', 'photo', 'cheer'][i % 5] });
          }
        }
      }
    }
    if (r.trees) {
      const T = r.trees, sp = T.species;
      clear(band(r.s0, r.s1, r.side, 0, T.out + 4.5), 'trees', 0.5);
      for (let s = r.s0 + 2.5; s < Math.min(r.s1 - 1.5, T.until ?? Infinity); s += T.gap * (0.88 + hash(s, 9) * 0.24)) {
        const v = 0.88 + hash(s, r.side) * 0.24;
        tree(sp, s, r.side, T.out, T.h * v, T.w * v, H0 - 0.15, T.stakes);
      }
    }
  }

  // ---- fittings under the Frasers Tower shelter
  {
    const [x, z] = frasers(51.5, 4.8), ax = -FRASERS_ALONG[0], az = -FRASERS_ALONG[1], y = ground(x, z, 4);
    placed.push({ model: 'stopfit', s: 1690, frame: { x, y: y + 0.14, z, ax, az, ox: -az, oz: ax } });
  }

  fit?.dress({ t, placed, spots, fans, trunks, frasersY: blds?.getBuilding('w627103707')?.groundY ?? 4, edge, at, rigid, blocked, solid, clearOf: (x, z) => mask.distance(x, z, 5), hides, hush, clear, band });

  const edges = edgesOf(ctx.params.raw.get(EDGES));
  const host = { t, ts, pack, placed, spots, cut: !!fit?.fence.length, entry: openEntry(ctx.params.raw), edge };
  const open = edges === 'bars' && fit ? openOf(ctx.params.raw.get(OPEN)) : null, bound = open ? cecilBoundary(host, open) : null;
  const railM = bound ? bound.metres : edges ? cecilEdges(host, edges) : 0;

  // ---- the kit's balustrade goes; its plinth, lamps and corner boards stay
  const box = new THREE.Box3();
  for (let s = S0; s <= GROUND_END; s += 10) for (const side of [1, -1]) box.expandByPoint(new THREE.Vector3(...at(s, side, 0)));
  for (const f of fit?.fence ?? []) box.expandByPoint(new THREE.Vector3(f.x, f.y, f.z));
  box.expandByScalar(3);
  const cut: TracksideCut = {
    layers: ['solid', 'detail', 'fence'], box,
    hit(x, y, z) {
      if (fit?.cut(x, y, z) && !ts.edgeCover?.posts?.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < Math.min(p.r, 0.35) ** 2)) return true;
      const l = t.locateOn(0, x, y, z), up = y - l.y, side = l.offset > 0 ? 1 : -1;
      if (up < 0.27 || up > 1.3 || l.outside > 0.5 || Math.abs(l.offset) < l.halfWidth - 0.1) return false;
      if (!CUTS.some(([a, b, sd]) => sd === side && l.s > a && l.s < b)) return false;
      return !signs.some((p) => Math.abs(p.x - x) < 0.35 && Math.abs(p.z - z) < 0.35);
    },
  };
  let uncut = ts.cut(cut);
  undo.push(() => uncut());

  ctx.exclusions.addMask(OWNER, { replaces: SPANS.map((g) => `span/${g}`), appliesTo: ['walks'] });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));

  const show = () => { if (!registry.plants.has(plants)) { registry.plants.add(plants); registry.version++; } };
  const hide = () => { if (registry.plants.delete(plants)) registry.version++; };
  show(); undo.push(hide);
  if (crowds && spots.length) {
    const h = crowds.place({ id: `${OWNER}:people`, owner: 'roads', count: spots.length, style: 'spectator', inRaces: true, radius: 160, spots });
    if (h) undo.push(() => h.release());
  }

  // ---- meshes
  const sheet = signSheet(); fit?.signs(sheet);
  const mat = bakedMaterial(sheet, { light: 1.0, glow: 0.8, lift: 0.12 }, fit?.shade);
  undo.push(() => { mat.dispose(); sheet.dispose(); });
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';
  const live: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Sphere; reach: number }[] = [];
  let tris = 0;
  const leafMat = leaves ? leafMaterial(leaves, fit?.leafGain ?? 1.2, 0.6) : null;
  if (leafMat) undo.push(() => { leafMat.dispose(); leaves!.dispose(); });
  const mesh = (g: THREE.BufferGeometry, cast: boolean, material: THREE.Material = mat) => {
    const m = new THREE.Mesh(g, material); m.name = 'roads-it-cecil-bake'; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = cast && !!ctx.quality.shadows; m.userData.shadowCascades = 1; m.userData.noReflection = true;
    root.add(m); undo.push(() => g.dispose()); return m;
  };
  const add = (list: Placement[], reach: number, cast: boolean) => {
    const g = merge(pack, list), f = merge(pack, list, '_far');
    if (!g || !f) return;
    tris += g.index!.count / 3;
    live.push({ near: mesh(g, cast), far: mesh(f, false), c: g.boundingSphere!, reach });
    const lg = leafMat && merge(pack, list, '', true), lf = leafMat && merge(pack, list, '_far', true);
    if (leafMat && lg && lf) { tris += lg.index!.count / 3; live.push({ near: mesh(lg, false, leafMat), far: mesh(lf, false, leafMat), c: lg.boundingSphere!, reach: reach * 0.8 }); }
  };
  const spans = [[0, 1600], [1600, 1680], [1680, 9999]] as const;
  const chunks = spans.map(([a, b]) => { const n = live.length; add(placed.filter((p) => p.s >= a && p.s < b), rich ? 120 : 70, rich); return live.slice(n); });
  if (bound) undo.push(bound.bind(spans, chunks));
  add([{ model: fit?.bridge ?? 'bridge', frame: BRIDGE }], 220, rich);
  race.root.add(root);
  const update = (cam: THREE.Camera) => {
    for (const l of live) {
      const d = l.c.center.distanceTo(cam.position) - l.c.radius;
      l.near.visible = d < l.reach; l.far.visible = d >= l.reach && d < 600;
    }
  };
  update(ctx.camera);
  return {
    stats: {
      variant, fit: fit?.variant, span: [S0, S1], tris, models: placed.length, plants: plants.length, trees: trunks.length, cues: cues.length, people: spots.length, fans: fans.length, metres: Math.round(metres), railM, buildMs: Math.round(performance.now() - t0),
      swap: (on: boolean) => { root.visible = on; uncut(); uncut = on ? ts.cut!(cut) : () => {}; if (on) show(); else hide(); },
    },
    update,
    dispose() { root.removeFromParent(); for (const u of undo.splice(0).reverse()) u(); },
  };
}
