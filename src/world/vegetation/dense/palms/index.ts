/** Dense palm kit: palms, cycads and bamboo grown at load and drawn from one geometry store in a single call. */
import {
  BufferAttribute, Color, DataTexture, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, RGBAFormat, RGBAIntegerFormat, Sphere, UnsignedIntType, Vector3,
  type Camera, type Material,
} from 'three';
import { assetIO } from '../../../../core/assets-io';
import { LIGHT_PRESETS } from '../../../../render/lighting/city/presets';
import { registeredLights } from '../../../../render/lighting/shared/hooks';
import { fieldInput } from '../../../../render/lighting/step/night-field/api';
import { inUplitZone } from '../../runtime/uplights';
import { denseHolds } from '../gate';
import { routeOf } from '../route';
import { uploadPaced } from '../stream';
import type { DenseBuild, DenseTree, V3 } from '../types';
import { canOffload, growPacked, offload, type Grown } from '../work';
import type { Model, Species } from './grow';
import { look, materials, STORE_W } from './material';

type Entry = DenseTree & { species?: string; look?: string };

const CHUNK = 64, STRIDE = 28;
const VARIANTS: Record<Species, number> = { coconut: 10, royal: 6, alexandra: 8, foxtail: 5, bismarck: 8, livistona: 8, macarthur: 4, cane: 4, wax: 2, oil: 3, cycad: 5, lady: 5, traveller: 3, bamboo: 5 };
/** Typical lean as a share of trunk height. */
const LEAN: Record<Species, [number, number]> = { coconut: [0.08, 0.24], royal: [0, 0.015], alexandra: [0.01, 0.05], foxtail: [0.01, 0.05], bismarck: [0, 0.02], livistona: [0.01, 0.06], macarthur: [0, 0], cane: [0, 0], wax: [0, 0], oil: [0, 0.03], cycad: [0, 0], lady: [0, 0], traveller: [0, 0], bamboo: [0, 0] };

const NAMES: [RegExp, Species][] = [
  [/cycas|cycad|sago|encephalartos|lepidozamia|zamia/i, 'cycad'], [/rhapis|lady/i, 'lady'], [/bamboo|bambusa|dendrocalamus/i, 'bamboo'],
  [/cocos|coco/i, 'coconut'], [/roystonea|royal/i, 'royal'], [/wodyetia|foxtail/i, 'foxtail'], [/elaeis|oil[- ]palm|^oil$|arenga/i, 'oil'], [/travel|ravenala/i, 'traveller'],
  [/bismarck|copernicia|latania|silver/i, 'bismarck'], [/livistona|sabal|saribus|licuala|borassus|palmyra|ribbon|fan/i, 'livistona'],
  [/cyrtostachys|sealing|^wax$/i, 'wax'], [/ptychosperma|macarthur/i, 'macarthur'], [/dypsis|chrysalidocarpus|cane|areca palm/i, 'cane'],
  [/archontophoenix|alexandra|carpentaria|areca|betel|carpoxylon/i, 'alexandra'],
];

const hash = (s: number) => { let h = Math.imul((s | 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const named = (s: unknown) => (typeof s === 'string' && s ? NAMES.find(([re]) => re.test(s))?.[1] : undefined);

/** Species of a layout entry: its `species`, then its `look`, then a choice that suits the form. */
export function speciesOf(t: Entry, track = ''): Species {
  const form = t.form ?? '', text = `${t.species ?? ''} ${t.look ?? ''}`, h = hash(Math.round(t.pos[0] / 40) * 7919 + Math.round(t.pos[2] / 40));
  const garden = track === 'supertree-loop';
  const own = named(t.species);
  if (own) return own === 'alexandra' && form === 'cluster-palm' ? 'cane' : own;
  const said = named(t.look);
  if (said && !(said === 'livistona' && form !== 'fan-palm')) return said;
  if (/cycad/i.test(form)) return 'cycad';
  if (/bamboo/.test(form)) return 'bamboo';
  if (form === 'fan-palm') return garden && h < 0.35 ? 'bismarck' : 'livistona';
  if (form === 'cluster-palm') return t.height < 3.2 ? 'lady' : h < 0.5 ? 'cane' : h < 0.9 ? 'macarthur' : 'wax';
  if (form === 'small-palm') return t.height < 3.2 ? 'cycad' : garden || h < 0.4 ? 'coconut' : 'foxtail';
  if (/slim|slender/i.test(text)) return t.height < 9.5 && h < 0.5 ? 'foxtail' : 'alexandra';
  return t.crown >= 7 || t.height >= 13 ? 'royal' : h < 0.6 ? 'alexandra' : 'royal';
}

// ---------- geometry store ----------

type Stored = Omit<Model, 'lods'> & { lods: [number, number][] };
const grown = new Map<string, Grown>();
let atlas: Promise<DataTexture> | null = null;
function loadAtlas(dir: string) {
  return (atlas ??= assetIO.read(dir + 'palms.webp').then((buf) => offload({ type: 'atlas', buf })).then((mips) => {
    const im = mips[0];
    const t = new DataTexture(im.data, im.w, im.h, RGBAFormat);
    t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4; t.generateMipmaps = false;
    t.mipmaps = mips.map((m) => ({ data: m.data, width: m.w, height: m.h })) as unknown as typeof t.mipmaps;
    t.needsUpdate = true;
    return t;
  }).catch((e) => { atlas = null; throw e; }));
}

class Batch {
  geo = new InstancedBufferGeometry(); mesh: Mesh; data: Float32Array; buf: InstancedInterleavedBuffer; n = 0; tris = 0;
  constructor(t: BufferAttribute[], idx: number[], mat: Material, cap: number) {
    this.geo.setAttribute('position', t[0]); this.geo.setAttribute('normal', t[1]); this.geo.setIndex(idx);
    this.data = new Float32Array(cap * STRIDE);
    this.buf = new InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(DynamicDrawUsage);
    for (let k = 0; k < STRIDE / 4; k++) this.geo.setAttribute(`pmI${k}`, new InterleavedBufferAttribute(this.buf, 4, k * 4));
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.userData.perfLayer = 'vegetation';
  }
  push(src: Float32Array, o: number, [start, count]: [number, number], f0: number, f1: number) {
    for (let v = 0; v < count; v += CHUNK * 2) {
      const d = this.n * STRIDE;
      if (d + STRIDE > this.data.length) return;
      for (let k = 0; k < STRIDE; k++) this.data[d + k] = src[o + k];
      this.data[d + 8] = start + v; this.data[d + 9] = Math.min(CHUNK * 2, count - v); this.data[d + 12] = f0; this.data[d + 13] = f1;
      this.n++;
    }
    this.tris += count / 2;
  }
  commit() {
    this.geo.instanceCount = this.n;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * STRIDE); this.buf.needsUpdate = true; }
  }
}

// ---------- lamps ----------

interface Lamp { p: V3; power: number; range: number; col: V3 }
const lampVersion = () => registeredLights().version * 4096 + fieldInput.version;

function lamps(): Lamp[] {
  const out: Lamp[] = [], c = new Color();
  const fix = (list: readonly { p: readonly number[]; to: readonly number[]; lux: number; range: number; color: readonly number[] }[]) => {
    for (const f of list) {
      const d2 = (f.to[0] - f.p[0]) ** 2 + (f.to[1] - f.p[1]) ** 2 + (f.to[2] - f.p[2]) ** 2;
      out.push({ p: [f.p[0], f.p[1], f.p[2]], power: f.lux * (d2 + 1.5), range: f.range, col: [f.color[0], f.color[1], f.color[2]] });
    }
  };
  if (fieldInput.route) fix(fieldInput.route.fixtures);
  for (const l of fieldInput.extra) fix(l);
  for (const b of registeredLights().batches) for (const l of b) {
    if (l.preset === 'interior' || l.preset === 'headlight' || l.preset === 'fx') continue;
    const pre = LIGHT_PRESETS[l.preset ?? 'street'] ?? LIGHT_PRESETS.street;
    c.set(l.color ?? pre.color);
    out.push({ p: [l.position.x, l.position.y, l.position.z], power: (l.intensity ?? pre.intensity) * (l.gain ?? 1), range: l.range ?? pre.range, col: [c.r, c.g, c.b] });
  }
  return out;
}

const G = 24, key = (x: number, z: number) => (Math.floor(x / G) + 4096) * 8192 + Math.floor(z / G) + 4096;
function grid<T>(items: T[], at: (t: T) => readonly number[]) {
  const g = new Map<number, T[]>();
  for (const it of items) { const p = at(it), k = key(p[0], p[2]); const l = g.get(k); if (l) l.push(it); else g.set(k, [it]); }
  return (x: number, z: number, f: (t: T) => void) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) g.get(key(x + a * G, z + b * G))?.forEach(f); };
}

interface Plant { t: Entry; sp: Species; m: Stored; seed: number; H: number; trunk: number; R: number; cy: number; hy: number; lean: [number, number] }

export const build: DenseBuild = async (p) => {
  const texP = loadAtlas(p.dir.endsWith('/') ? p.dir : p.dir + '/');
  texP.catch(() => {});
  const list = p.trees as Entry[];

  // Neighbours of one species take different variants.
  const chosen = new Map<Entry, { sp: Species; v: number }>();
  const near = grid(list, (t) => t.pos);
  for (const t of list) {
    const sp = speciesOf(t, p.track), n = VARIANTS[sp], used = new Set<number>();
    near(t.pos[0], t.pos[2], (o) => { const c = chosen.get(o); if (c && c.sp === sp && Math.hypot(o.pos[0] - t.pos[0], o.pos[2] - t.pos[2]) < 20) used.add(c.v); });
    let v = Math.floor(hash((Number(t.seed) || 1) * 31 + 7) * n);
    for (let k = 0; k < n && used.has(v); k++) v = (v + 1) % n;
    chosen.set(t, { sp, v });
  }
  const keys = [...new Set([...chosen.values()].map((c) => `${c.sp}/${c.v}`))];
  const todo = keys.filter((k) => !grown.has(k)).map((k) => { const [sp, v] = k.split('/'); return { k, species: sp as Species, variant: +v }; });
  if (canOffload()) await Promise.all(todo.map(async ({ k, species, variant }) => { grown.set(k, await offload({ type: 'palm', species, variant })); }));
  else for (const { k, species, variant } of todo) {
    grown.set(k, growPacked(species, variant));
    await p.stream?.breathe();
    if (p.signal?.aborted) throw new Error('aborted');
  }
  if (p.signal?.aborted) throw new Error('aborted');
  const tex = await texP;
  const total = keys.reduce((n, k) => n + grown.get(k)!.lods.reduce((a, l) => a + l.length / 8, 0), 0);
  const rows = Math.max(1, Math.ceil((total * 2) / STORE_W)), D = new Uint32Array(rows * STORE_W * 4), stored = new Map<string, Stored>();
  let at = 0;
  for (const k of keys) {
    const m = grown.get(k)!;
    stored.set(k, { ...m, lods: m.lods.map((l) => { D.set(l, at * 8); const r: [number, number] = [at, l.length / 8]; at += r[1]; return r; }) });
  }
  const store = new DataTexture(D, STORE_W, rows, RGBAIntegerFormat, UnsignedIntType);
  store.internalFormat = 'RGBA32UI'; store.minFilter = store.magFilter = NearestFilter; store.generateMipmaps = false; store.needsUpdate = true;
  const { lit, depth } = materials(store, tex);
  const sent = p.ctx.params && !denseHolds(p.ctx.params) ? Promise.all([uploadPaced(p.ctx.renderer, tex), uploadPaced(p.ctx.renderer, store)]) : null;
  sent?.catch(() => {});
  await p.stream?.breathe();

  const N = list.length, inst = new Float32Array(N * STRIDE), spheres: Sphere[] = [];
  const plants: Plant[] = list.map((t, i) => {
    const c = chosen.get(t)!, m = stored.get(`${c.sp}/${c.v}`)!, seed = hash((Number(t.seed) || i + 1) + 977);
    const H = t.height || m.height, multi = m.species === 'bamboo' || m.species === 'lady' || m.species === 'macarthur' || m.species === 'cane' || m.species === 'wax';
    // The crown keeps natural proportions; the trunk takes up the rest of the height.
    const depthM = m.height - m.top, width = (t.crown || m.crown) / m.crown;
    let sy = clamp(multi ? H / m.height : Math.sqrt(width * (H / m.height)), 0.45, 1.8), sx = clamp(width, sy * 0.8, sy * 1.25);
    let ty = (H - depthM * sy) / m.top;
    if (!multi && t.clear > 0) {
      // Honour a raised clear height, as over the racing surface.
      const need = (t.clear + (m.top - m.clear) * sy) / m.top;
      if (need > ty) ty = Math.min(need, (H * 1.1 - depthM * sy * 0.8) / m.top);
      if (ty * m.top + depthM * sy > H * 1.1) { sy = Math.max(sy * 0.8, (H * 1.1 - ty * m.top) / depthM); sx = Math.min(sx, sy * 1.25); }
    }
    if (multi) ty = sy;
    ty = clamp(ty, 0.3, 2.5);
    const Y = (y: number) => (y < m.top ? y * ty : m.top * ty + (y - m.top) * sy);
    let yaw = (t.heading || 0) + seed * 6.283;
    const tr = p.ctx.race?.track;
    if (m.species === 'traveller' && tr && t.s > 0) {
      // Turn the flat fan toward approaching drivers.
      const c = tr.sampleAt(Math.max(0, t.s - 30)).center;
      yaw = Math.atan2(c.x - t.pos[0], c.z - t.pos[2]) + (seed - 0.5) * 0.5;
    }
    const R = m.radius[0] * sx, cy = Y(m.centre[1]), hy = (Y(m.height) - Y(m.clear)) / 2;
    inst.set([t.pos[0], t.pos[1], t.pos[2], sx, Math.cos(yaw), Math.sin(yaw), ty, sy, 0, 0, m.top, seed, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1.5 + hash(i * 13 + 5) * 1.5, cy, R, hy, (hash(i * 17 + 3) - 0.5) * 0.5], i * STRIDE);
    return { t, sp: c.sp, m, seed, H: Y(m.height), trunk: m.top * ty, R, cy, hy, lean: [0, 0] };
  });

  // Lean away from neighbours and keep every pair of trunks apart.
  await p.stream?.breathe();
  const route = p.ctx.race?.track ? routeOf(p.ctx.race.track) : null, gap = { d: 0, y: 0 };
  const around = grid(plants, (q) => q.t.pos);
  for (let i = 0; i < plants.length; i++) {
    if (i % 64 === 63) await p.stream?.breathe();
    const q = plants[i];
    const [x, y, z] = q.t.pos, [lo, hi] = LEAN[q.sp];
    if (hi > 0) {
      let len = q.trunk * (lo + (hi - lo) * hash(i * 101 + (Number(q.t.seed) || 0)));
      let ax = 0, az = 0;
      const nb: Plant[] = [];
      around(x, z, (o) => {
        if (o === q || Math.abs(o.t.pos[1] - y) > 6) return;
        const dx = x - o.t.pos[0], dz = z - o.t.pos[2], d = Math.hypot(dx, dz) || 0.1;
        if (d > 14) return;
        nb.push(o); ax += dx / (d * d * d); az += dz / (d * d * d);
      });
      const a0 = nb.length ? Math.atan2(az, ax) + (q.seed - 0.5) * 1.6 : q.t.heading || q.seed * 6.283;
      const clearOf = (lx: number, lz: number) => {
        if (route && route.gap([x + lx, y, z + lz], q.H, gap).d < Math.min(1.5, route.gap(q.t.pos, q.H).d)) return false;
        for (const o of nb) {
          const d0 = Math.hypot(o.t.pos[0] - x, o.t.pos[2] - z), d1 = Math.hypot(o.t.pos[0] + o.lean[0] - x - lx, o.t.pos[2] + o.lean[1] - z - lz);
          if (d1 < Math.min(d0, Math.max(3, (q.R + o.R) * 0.6))) return false;
        }
        return true;
      };
      search: for (let s = 0; s < 4; s++, len *= 0.6) for (const da of [0, 0.6, -0.6, 1.2, -1.2, 2, -2]) {
        const lx = Math.cos(a0 + da) * len, lz = Math.sin(a0 + da) * len;
        if (clearOf(lx, lz)) { q.lean = [lx, lz]; break search; }
      }
    }
    inst[i * STRIDE + 14] = q.lean[0]; inst[i * STRIDE + 15] = q.lean[1];
    spheres.push(new Sphere(new Vector3(x + q.lean[0] / 2, y + q.H * 0.55, z + q.lean[1] / 2), Math.max(q.H * 0.6, q.R * 1.3) + 1));
  }

  // Each plant answers its strongest nearby lamp.
  let seen = -1, litCount = 0;
  const garden = p.track === 'supertree-loop';
  const relight = () => {
    seen = lampVersion(); litCount = 0;
    const find = grid(lamps(), (l) => l.p), taken = new Set<number>();
    plants.forEach((q, i) => {
      const [x, y, z] = q.t.pos, cx = x + q.lean[0], cy = y + q.cy, cz = z + q.lean[1], o = i * STRIDE + 16;
      let best: Lamp | null = null, score = 0;
      find(cx, cz, (l) => {
        const h = Math.hypot(l.p[0] - cx, l.p[2] - cz), d = Math.hypot(h, (l.p[1] - cy) * 0.6);
        const reach = Math.min(l.range, 16) + q.R * 0.5;
        if (d > reach || l.p[1] < y - 2) return;
        const e = (l.power / (d * d + 9)) * (1 - (d / reach) ** 2);
        if (e > score) { score = e; best = l; }
      });
      const l = best as Lamp | null;
      let k = l ? clamp((score - 0.1) / 0.6, 0, 1) : 0;
      // In gardens some crowns without a strong lamp have a spot at their foot.
      const cell = Math.floor(x / 14) * 4096 + Math.floor(z / 14);
      const spot = k < 0.6 && (garden || inUplitZone(x, z)) && !taken.has(cell) && hash(cell) < 0.5;
      // Silver fans read much brighter than green fronds under the same lamp.
      const g = q.sp === 'bismarck' ? 0.6 : 1;
      const F = fieldInput.route, tr = p.ctx.race?.track;
      if (F?.circuit && tr && q.t.s > 0 && k < 0.7) {
        // Spill from the circuit's floodlights reaches the road side of crowns beside the track.
        const m = tr.sampleAt(clamp(q.t.s - 6, 0, tr.length - 1e-3)), c = m.center, d = Math.hypot(c.x - cx, c.z - cz) || 1, e = d - m.halfWidth;
        if (e < 30 && Math.abs(c.y - y) < 8) {
          const w = g * (0.5 + 0.5 * (1 - clamp(e / 30, 0, 1))) * (0.8 + 0.4 * q.seed), r = Math.min(d, q.R + 6);
          inst.set([cx - x + ((c.x - cx) / d) * r, q.cy + 3, cz - z + ((c.z - cz) / d) * r, 1, w * (0.6 + 0.4 * F.color[0]), w * (0.52 + 0.4 * F.color[1]), w * (0.38 + 0.4 * F.color[2])], o);
          litCount++; return;
        }
      }
      if (l && k > 0.08 && !spot) {
        const mx = Math.max(l.col[0], l.col[1], l.col[2], 1e-3);
        // Pull strongly coloured sources halfway to warm white.
        inst.set([l.p[0] - x, Math.fround(l.p[1] - y) === Math.fround(0.3) ? 0.31 : l.p[1] - y, l.p[2] - z, 0.35 + 0.65 * Math.sqrt(k), g * (0.5 + (0.5 * l.col[0]) / mx), g * (0.43 + (0.5 * l.col[1]) / mx), g * (0.3 + (0.5 * l.col[2]) / mx)], o);
        litCount++; return;
      }
      if (spot) {
        taken.add(cell); k = 0.8; // The garden light kit knows stand-in spots by this height and strength.
        let a = q.seed * 40;
        const r = Math.max(1, q.R * 0.7), tr = p.ctx.race?.track;
        if (route && tr && Number.isFinite(q.t.s)) {
          // Stand on the road side, so drivers see the lit face.
          const c = tr.sampleAt(clamp(q.t.s, 0, tr.length - 1e-3)).center;
          if (Math.hypot(c.x - x, c.z - z) < 60) a = Math.atan2(c.z - z, c.x - x) + (q.seed - 0.5) * 1.2;
        }
        inst.set([q.lean[0] + Math.cos(a) * r, 0.3, q.lean[1] + Math.sin(a) * r, k, g, g * 0.82, g * 0.55], o);
        litCount++; return;
      }
      inst[o + 3] = 0;
    });
  };
  await p.stream?.breathe();
  relight();

  const budget = (p.budget?.tris || 100e3) * 0.92, lv = [1, 1, 1.25, 1.5, 1.8][p.level] ?? 1;
  const LOD = [38 * lv, 95 * lv], FAR = 450 * lv, SHADOW = 90, SHADOW_TRIS = 30e3;
  const tmpl = [new BufferAttribute(new Float32Array(CHUNK * 6), 3), new BufferAttribute(new Float32Array(CHUNK * 6), 3)];
  const Q = [0, 1, 2, 2, 1, 3], idx = Array.from({ length: CHUNK * 3 }, (_, k) => Math.floor(k / 6) * 4 + Q[k % 6]);
  const view = new Batch(tmpl, idx, lit, Math.ceil((budget * 1.8) / CHUNK) + 512), cast = new Batch(tmpl, idx, lit, Math.ceil((SHADOW_TRIS * 1.6) / CHUNK) + 128);
  view.mesh.name = 'dense-palms'; view.mesh.receiveShadow = true; view.mesh.renderOrder = -5;
  cast.mesh.name = 'dense-palms-casters'; cast.mesh.castShadow = true; cast.mesh.customDepthMaterial = depth; cast.mesh.userData.shadowAlways = true; cast.mesh.userData.casterOnly = true; cast.mesh.userData.noReflection = true;
  // Only the shadow cascades see this mesh. It carries the lit material so no second program is compiled for it.
  cast.mesh.frustumCulled = true; cast.mesh.receiveShadow = true;
  cast.geo.boundingSphere = new Sphere(new Vector3(), 1e6);
  cast.mesh.intersectsFrustum = (f) => !!(f as unknown as { shadowCascade?: boolean }).shadowCascade;
  const root = new Group(); root.name = 'dense-palms-root'; root.add(view.mesh, cast.mesh); root.userData.look = look;

  const fr = new Frustum(), M = new Matrix4(), eye = new Vector3(), last = new Vector3(1e9, 0, 0), dirv = new Vector3(), lastDir = new Vector3();
  const order: number[] = [], casters: number[] = [], dist = new Float32Array(N), byDist = (a: number, b: number) => dist[a] - dist[b];
  // Small plants drop detail sooner.
  const size = plants.map((q) => clamp(Math.sqrt(8 / Math.max(q.H, q.R * 2)), 0.8, 1.8));
  let scale = 1, goal = 1, wait = 0, held: Uint8Array | null = null;
  const pick = (d: number, k: number) => (d < LOD[0] * k ? 0 : d < LOD[1] * k ? 1 : 2);
  const update = (cam: Camera, dt = 0) => {
    wait -= dt;
    let dirty = false;
    if ((wait <= 0 || !dt) && lampVersion() !== seen) { relight(); dirty = true; wait = 2; }
    cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(dirv);
    const moved = eye.distanceToSquared(last);
    if (!dirty && moved < 1 && dirv.dot(lastDir) > 0.9995 && (scale === goal || !dt)) return;
    last.copy(eye); lastDir.copy(dirv);
    fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    order.length = casters.length = 0; cast.n = cast.tris = view.n = view.tris = 0;
    const omni = p.stream?.omni() ?? false, cap = budget * (p.stream?.scale() ?? 1);
    for (let i = 0; i < N; i++) {
      const s = spheres[i], d = s.center.distanceTo(eye);
      if (d > FAR || held?.[i]) continue;
      dist[i] = d * size[i];
      if (d < SHADOW) casters.push(i);
      if (omni || fr.intersectsSphere(s)) order.push(i);
    }
    order.sort(byDist); casters.sort(byDist);
    for (const i of casters) {
      if (cast.tris > SHADOW_TRIS) break;
      cast.push(inst, i * STRIDE, plants[i].m.lods[dist[i] < 30 ? 1 : 2], clamp((dist[i] / size[i] - SHADOW + 15) / 15, 0, 1), 1);
    }
    const cost = (k: number) => { let c = 0; for (const i of order) c += plants[i].m.lods[pick(dist[i], k)][1] / 2; return c; };
    goal = 1; while (goal > 0.2 && cost(goal) > cap) goal *= 0.9;
    scale = moved > 400 || Math.abs(goal - scale) < 0.01 ? goal : scale + (goal - scale) * Math.min(1, Math.max(dt, 0) * 2);
    for (const i of order) {
      const d = dist[i], l = pick(d, scale), L = plants[i].m.lods;
      if (l === 2 && view.tris > cap * 1.3) break;
      const band = LOD[l] * scale * 0.12, f = l < 2 ? (d - (LOD[l] * scale - band)) / band : 0;
      if (f > 0) { view.push(inst, i * STRIDE, L[l], f, 1); view.push(inst, i * STRIDE, L[l + 1], 0, f); }
      else view.push(inst, i * STRIDE, L[l], clamp((d / size[i] - FAR * 0.9) / (FAR * 0.1), 0, 1), 1);
    }
    view.commit(); cast.commit();
  };
  await sent;
  update(p.ctx.camera);
  let gone = false;
  return {
    object: root, update,
    withhold(skip) { held = skip ? Uint8Array.from(plants, (q) => +skip(q.t)) : null; last.x = 1e9; update(p.ctx.camera, 0); },
    stats: () => ({ tris: view.tris, draws: view.n ? 1 : 0, texMB: Math.round((D.byteLength + 2048 * 2048 * 4 * 1.33) / 1e5) / 10, models: keys.length, lit: litCount }),
    dispose() { if (gone) return; gone = true; root.removeFromParent(); for (const x of [view.geo, cast.geo, lit, depth, store]) x.dispose(); },
  };
};
