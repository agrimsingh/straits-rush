/** Swaps a procedural train interior for the Blender-baked one when its assets are available. */
import * as THREE from 'three';
import { Atlas, type G } from '../../kit/atlas';
import { toGeometry, type Shared } from '../../kit/material';
import { CAR, consist } from '../../kit/stock';
import type { Seat, StockStyle, TrainSigns } from '../../kit/train';
import { buildShell, outerEnd } from '../../kit/train-body';
import { Geo } from '../../kit/train-geo';
import { bakeCabin } from '../../kit/train-light';
import { buildNose, cabInterior } from '../../kit/train-nose';
import { CAB_Z, CEIL_Y, END_Z } from '../../kit/train-shell';
import type { Network } from '../../network';
import type { CarEnv } from '../cabin';
import type { DisplayState } from '../ride';
import { canvasTexture } from '../texture';
import { paintArt } from './art';
import { proveShaders, watchShader } from './guard';
import { cabinWanted, freeCabin, loadCabin, type CabinAssets } from './load';
import { bakedLook } from './look';
import { cabinGlass, cabinMaterial, specOf } from './material';
import { Residency } from './residency';
import { cabinDetail, cabinLayout, cabinPoles, cabinSeats, type CabinSpec } from './spec';
import { CABIN_STOCKS, type Displays } from './stocks';

export { cabinLayout, cabinPoles };
export { hasCabin } from './stocks';

export interface CabinHost {
  root: THREE.Object3D; style: StockStyle; cars: number; shared: Shared; net: Network; signs: TrainSigns;
  /** Per car, the procedural [body, glass] near and far. */
  hi: THREE.Object3D[][]; lo?: THREE.Object3D[][];
  leaves: THREE.InstancedMesh[];
  inst: THREE.Vector4; env: CarEnv; live: THREE.Texture;
  /** z of the centre poles that block walking; edited in place. */
  poles: number[];
  /** Passenger places; edited in place, then `reseated` is called. */
  seats?: Seat[]; reseated?(): void;
}

interface Slot { car: number; m: THREE.Matrix4 }
interface Group { mesh: THREE.InstancedMesh; slots: Slot[]; level: number }
interface Resident extends CabinAssets { art: THREE.CanvasTexture; artBytes: number }

const canvasBytes = (c: HTMLCanvasElement) => Math.round(c.width * c.height * 4 * 1.33);
const geoBytes = (g: THREE.BufferGeometry) => Object.values(g.attributes).reduce((s, a) => s + a.array.byteLength, g.index?.array.byteLength ?? 0);

type Shells = [THREE.BufferGeometry, THREE.BufferGeometry];
const shells = new Map<string, Shells>();
function dropShells(stock?: string) {
  for (const [k, s] of shells) if (!stock || k.startsWith(stock + ':')) {
    for (const g of s) { residency.add(-geoBytes(g)); g.dispose(); }
    shells.delete(k);
  }
}

/** Loaded cabins by stock type. The network and numbers of the first train of a type fill its artwork. */
const painters = new Map<string, (a: CabinAssets) => HTMLCanvasElement>();
const residency = new Residency<Resident>(
  async (id) => {
    const paint = painters.get(id)!, a = await loadCabin(id);
    if (!a) return null;
    try {
      const c = paint(a);
      return { ...a, meta: { ...a.meta, artH: c.height }, art: canvasTexture(c), artBytes: canvasBytes(c) };
    } catch (e) { console.warn('[transit] baked cabin unavailable', e); freeCabin(a); return null; }
  },
  (r) => ({ bytes: r.gpu + r.artBytes, tex: r.tex + r.artBytes }),
  (r) => { dropShells(r.meta.stock ?? 'c951'); freeCabin(r); r.art.dispose(); },
);
/** GPU memory held by baked cabins. */
export const cabinMemory = () => residency.usage();
export function watchCabinMemory(fn: (() => void) | null) { residency.changed = fn; }
if (typeof window !== 'undefined') Object.assign(window, { __cabinMemory: () => ({ ...residency.usage(), resident: residency.resident }) });

/** Exterior and cab front of one car, from the procedural kit. */
function shell(st: StockStyle, spec: CabinSpec, idx: number, cab: number, sg: TrainSigns) {
  const key = `${st.id}:${idx}${cab}`;
  let s = shells.get(key);
  if (s) return s;
  const b = new Geo(), g = new Geo(), zA = cab < 0 ? -CAB_Z : -END_Z, zB = cab > 0 ? CAB_Z : END_Z;
  buildShell(b, g, st, zA, zB, cab, 0, sg.stickers?.fade);
  const glass = new Geo();
  for (const e of [-1, 1]) {
    const zE = e < 0 ? zA : zB;
    if (cab === e) {
      let front: (x: number, y: number) => number = () => 0;
      b.ext(() => { front = buildNose(b, glass, st, e, zE, sg, 0); });
      cabInterior(b, glass, st, e, zE, front, { c: 0xc6c3bc, r: 0.32 }, CEIL_Y, spec.closedCab ? 1 : 0);
    } else {
      b.ext(() => {
        outerEnd(b, e, zE + e * 0.02);
        // outer bellows
        for (const k of [-1, 1]) b.rx({ c: 0x1a1b1c, r: 0.7 }, k * 1.02, 0, 2.2, zE, e * 11.5, k);
        b.ry({ c: 0x1a1b1c, r: 0.7 }, 2.2, -1.02, 1.02, zE, e * 11.5, 1);
        b.box({ c: 0x2c2c2c, r: 0.75 }, -0.15, -0.6, zE - e * 0.3, 0.15, -0.4, e * 11.4);
      });
    }
  }
  const L = { zA, zB, lx: 0.88, ly: CEIL_Y, lamp0: zA + 0.35, pitch: 1.43, lit: 1.4, tint: [1, 0.995, 1.01] as [number, number, number], seat: st.seats[idx % 3], seed: idx * 17 + cab * 5, benches: [], contacts: [], gain: 0.9 };
  const body = b.build(), gl = glass.build();
  // The cab floor starts behind the baked one.
  if (cab && spec.cabFloor) for (let i = 0; i < body.pos.length; i += 3) {
    const z = body.pos[i + 2] * cab;
    if (Math.abs(body.pos[i + 1]) < 1e-4 && body.nrm[i + 1] > 0.99 && z > CAB_Z - 1e-3 && z < spec.cabFloor) body.pos[i + 2] = cab * spec.cabFloor;
  }
  bakeCabin(body, L, false); bakeCabin(gl, L, true);
  shells.set(key, (s = [toGeometry(body), toGeometry(gl)]));
  for (const q of s) residency.add(geoBytes(q));
  return s;
}

/** Drops cached shells of types no train uses. */
export function clearCabinCache() { for (const id of Object.keys(CABIN_STOCKS)) if (!residency.resident.includes(id)) dropShells(id); }

/** Live displays of one train, stored at three quarters of their drawing size. */
class Screens {
  readonly slots; readonly tex: THREE.CanvasTexture; readonly bytes: number;
  constructor(private d: Displays) {
    const k = 0.75, list = [d.door, d.door, d.ceiling, d.ceiling].map(([w, h]) => [w, h, Math.round(w * k), Math.round(h * k)]);
    const A = new Atlas(Math.max(...list.map((q) => q[2])) + 8, list.reduce((s, q) => s + q[3] + 8, 0));
    this.slots = list.map(([w, h, sw, sh]) => {
      const q = A.slot(sw, sh);
      return { uv: q.uv, paint: (draw: (g: G, w: number, h: number) => void) => q.paint((g) => { g.scale(sw / w, sh / h); draw(g, w, h); }) };
    });
    this.tex = canvasTexture(A.canvas); this.bytes = canvasBytes(A.canvas);
  }
  paint(s: DisplayState, side: number) {
    this.slots.forEach((q, i) => q.paint((g, w, h) => this.d.paint(g, i, w, h, s, side)));
    this.tex.needsUpdate = true;
  }
}

export class BakedCabin {
  private groups: Group[] = [];
  private skins: THREE.InstancedMesh[] = [];
  private mats: THREE.Material[] = [];
  private old: [THREE.Mesh, THREE.BufferGeometry][] = [];
  /** Detail per car: 2 full, 1 reduced, 0 procedural. */
  private on: number[];
  private view: [number, number] | null = null;
  private spec: CabinSpec | null = null;
  private poles: number[] = [];
  private seats: Seat[] | null = null;
  private screens: Screens | null = null;
  private shown: DisplayState | null = null;
  private dead = false;
  private look: { release(): void } | null = null;
  private release: () => void;
  /** True while the baked interior is shown. */
  active = false;
  readonly ready: Promise<boolean>;

  constructor(private h: CabinHost) {
    this.on = h.hi.map((p) => (p[0].visible ? 2 : 0));
    const id = h.style.id;
    if (typeof document === 'undefined' || !cabinWanted()) { this.release = () => {}; this.ready = Promise.resolve(false); return; }
    painters.set(id, (a) => { const s = specOf(a.meta); return paintArt(a.meta.art, h.net, h.signs.stickers?.num ?? s.numbers, CABIN_STOCKS[id]?.art, s.codes); });
    const lease = residency.acquire(id);
    painters.delete(id);
    this.release = lease.release;
    this.ready = lease.ready.then(async (a) => {
      if (!a || this.dead) return false;
      try {
        await this.install(a);
        return this.active;
      } catch (e) { this.fail(e); return false; }
    });
  }

  private fail(e: unknown) {
    if (this.dead) return;
    console.warn('[transit] baked cabin unavailable', e);
    this.dispose();
  }

  private async install(a: Resident) {
    const h = this.h, layout = consist(h.cars), spec = (this.spec = specOf(a.meta)), stock = CABIN_STOCKS[h.style.id] ?? {};
    const tx = { light: a.light, probes: a.probes, art: a.art };
    if (stock.displays) {
      this.screens = new Screens(stock.displays); residency.add(this.screens.bytes, this.screens.bytes);
      if (this.shown) this.screens.paint(this.shown, h.env.state.y);
    }
    const live = this.screens ? { live: this.screens.tex, slots: this.screens.slots.map((q) => q.uv) } : { live: h.live, slots: [h.signs.map[0], h.signs.map[1], h.signs.dest, h.signs.dest] };
    const u = { inst: h.inst, env: h.env, ...live, cars: h.cars };
    const body = cabinMaterial(a.meta, tx, h.shared, u), glass = cabinGlass(a.meta, tx, h.shared, u);
    this.mats = [body, glass];
    const trial = [new THREE.InstancedMesh(a.meshes.core, body, 1), new THREE.InstancedMesh(a.meshes.glass, glass, 1)];
    try { await proveShaders(h.root, trial); } finally { for (const m of trial) m.dispose(); }
    if (this.dead) return;
    const watch = (m: THREE.Mesh) => watchShader(m, () => this.fail(new Error('cabin shader failed to compile')));
    const matFor = (k: string) => (k.startsWith('glass') ? glass : body);
    for (const [k, list] of Object.entries(cabinLayout(layout, spec))) {
      if (!list.length) continue;
      const slots = list.map(({ car, turn }) => ({ car, m: new THREE.Matrix4().makeRotationY(turn ? Math.PI : 0).setPosition(0, 0, layout[car].z) }));
      const far = spec.lod ? a.meshes[`${k}_far`] : undefined;
      // level 0 marks a module shared by both levels
      const levels: [string, number][] = far ? [[k, 2], [`${k}_far`, 1]] : [[k, spec.lod ? 0 : 2]];
      for (const [name, level] of levels) {
        const mesh = new THREE.InstancedMesh(a.meshes[name], matFor(k), list.length);
        mesh.name = `cabin-${name}`;
        slots.forEach((s, i) => mesh.setMatrixAt(i, s.m));
        mesh.computeBoundingSphere();
        watch(mesh); h.root.add(mesh); this.groups.push({ mesh, slots, level });
      }
    }
    layout.forEach((c, i) => {
      const geo = shell(h.style, spec, i % 3, c.cab, h.signs);
      h.hi[i].forEach((o, j) => { const m = o as THREE.Mesh; this.old.push([m, m.geometry]); m.geometry = geo[j]; });
    });
    // Door skins ride on the matrices of the procedural leaves.
    ['leaf0', 'leaf1', 'glass_leaf', 'glass_leaf'].forEach((k, i) => {
      const src = h.leaves[i], m = new THREE.InstancedMesh(a.meshes[k], matFor(k), src.count);
      m.instanceMatrix = src.instanceMatrix; m.frustumCulled = false; m.name = `cabin-${k}`;
      watch(m); h.root.add(m); this.skins.push(m);
      if (i >= 2) src.visible = false;
    });
    this.poles = [...h.poles]; h.poles.splice(0, h.poles.length, ...cabinPoles(layout, spec));
    const seats = h.seats ? cabinSeats(layout, spec, h.seats) : null;
    if (seats && h.seats) { this.seats = h.seats.splice(0, h.seats.length, ...seats); h.reseated?.(); }
    this.active = true;
    this.look = bakedLook(h.root, (h.cars * CAR) / 2, () => this.active, stock.look);
    if (spec.lod && this.view) this.choose();
    this.apply();
    h.root.userData.cabin = { stock: h.style.id, download: a.download, gpu: a.gpu + a.artBytes };
  }

  private apply() {
    for (const { mesh, slots, level } of this.groups) {
      let n = 0;
      for (const s of slots) { const l = this.on[s.car]; if (level ? l === level : l > 0) mesh.setMatrixAt(n++, s.m); }
      mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Types with their own levels also decide which procedural shells show. */
  private choose() {
    const zs = consist(this.h.cars).map((c) => c.z), next = cabinDetail(zs, this.view![0], this.view![1], this.spec!.lod!);
    next.forEach((l, i) => { for (const o of this.h.hi[i]) o.visible = l > 0; for (const o of this.h.lo?.[i] ?? []) o.visible = l === 0; });
    const changed = next.some((l, i) => l !== this.on[i]);
    this.on = next;
    return changed;
  }

  /** Follows the per-car detail choice of the train, or makes its own. */
  sync(camZ?: number, near?: number) {
    if (camZ !== undefined && near !== undefined) this.view = [camZ, near];
    if (this.active && this.spec?.lod && this.view) { if (this.choose()) this.apply(); return; }
    let changed = false;
    this.h.hi.forEach((p, i) => { const l = p[0].visible ? 2 : 0; if (l !== this.on[i]) { this.on[i] = l; changed = true; } });
    if (changed) this.apply();
  }

  display(d: DisplayState) {
    this.shown = d;
    this.screens?.paint(d, this.h.env.state.y);
  }

  dispose() {
    this.dead = true; this.active = false;
    this.look?.release(); this.look = null;
    for (const [m, g] of this.old) m.geometry = g;
    for (const { mesh } of this.groups) { mesh.removeFromParent(); mesh.dispose(); }
    for (const m of this.skins) m.removeFromParent();
    if (this.poles.length) this.h.poles.splice(0, this.h.poles.length, ...this.poles);
    this.poles = [];
    if (this.seats && this.h.seats) { this.h.seats.splice(0, this.h.seats.length, ...this.seats); this.seats = null; this.h.reseated?.(); }
    if (this.skins.length) for (const l of this.h.leaves.slice(2)) l.visible = true;
    for (const m of this.mats) m.dispose();
    if (this.screens) { this.screens.tex.dispose(); residency.add(-this.screens.bytes, -this.screens.bytes); this.screens = null; }
    this.groups = []; this.skins = []; this.mats = []; this.old = [];
    this.release();
  }
}
