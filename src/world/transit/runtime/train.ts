/** A resident train: model, doors, walkable interior and route display. */
import * as THREE from 'three';
import type { Carrier } from '../../../explore/api';
import { Atlas } from '../kit/atlas';
import { makeGlass, makeMaterial, toGeometry, type Shared } from '../kit/material';
import { leafGlass, mirrorZ } from '../kit/moving';
import { CAB_Z } from '../kit/train-shell';
import { detailedCars } from '../kit/train-types';
import { drawDest } from '../kit/signs';
import { carSigns, drawDisplay, type CarSigns } from '../kit/train-signs';
import { CAR, DOORS, DOOR_W, consist } from '../kit/stock';
import { STYLES, buildCar, type CarGeo, type Seat } from '../kit/train';
import type { MeshArrays } from '../kit/mesh';
import type { Network, TrainState } from '../network';
import { Frame, WalkModel } from '../walk';
import { BakedCabin, clearCabinCache, hasCabin } from './cabin/index';
import { APPROACH, PoleSlide, displayState, sway } from './ride';
import { CarEnv, cabinLayout, type CabinLayout } from './cabin';
import { carMaterial } from './ride-materials';
import { canvasTexture } from './texture';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);

/** Shared car geometry; atlas rectangles are identical for every train. */
const cache = new Map<string, { g: THREE.BufferGeometry }>();
function cached(key: string, make: () => MeshArrays) {
  let c = cache.get(key); if (!c) cache.set(key, (c = { g: toGeometry(make()) })); return c.g;
}
export function clearTrainCache() { for (const c of cache.values()) c.g.dispose(); cache.clear(); cars.clear(); clearCabinCache(); }
const cars = new Map<string, CarGeo>(), layouts = new Map<string, CabinLayout>();

export class TrainModel {
  readonly root = new THREE.Group();
  readonly frame = new Frame(0, 0, 0, 0);
  readonly walk = new WalkModel(this.frame);
  readonly carrier: Carrier;
  readonly seats: Seat[] = [];
  readonly length: number;
  open = 0;
  private own = new THREE.Vector4(0, 0, 1, 0);
  private mats: THREE.Material[];
  private leaves: THREE.InstancedMesh[];
  private doorsAt: number[] = []; private polesAt: number[];
  private signs: CarSigns;
  readonly env = new CarEnv();
  readonly stock: string;
  private sw = { x: 0, y: 0, roll: 0 };
  /** Turns body sway off, for reduced motion. */
  calm = false;
  private tex: THREE.CanvasTexture;
  private shown = -1; private painted = '';
  private hi: THREE.Object3D[][] = []; private lo: THREE.Object3D[][] = [];
  private zs: number[] = [];
  cabin: BakedCabin | null = null;
  /** Changes whenever `seats` is replaced. */
  seating = 0;

  constructor(readonly line: string, carsN: number, readonly side: number, id: string, shared: Shared, private net: Network, detail: boolean) {
    const st = STYLES[line] ?? STYLES.DTL; this.stock = st.id;
    const atlas = new Atlas(1024);
    this.signs = carSigns(atlas, net, line);
    this.env.state.y = side;
    this.tex = canvasTexture(atlas.canvas);
    const sh: Shared = { ...shared, uAtlas: { value: this.tex } };
    const mat = carMaterial(makeMaterial(sh, this.own), this.env, false), glass = carMaterial(makeGlass(sh, this.own), this.env, true);
    for (const m of [mat, glass]) m.defines = { ...m.defines, SR_NO_DIRECT: '' };
    this.mats = [mat, glass];
    const layout = consist(carsN);
    this.length = carsN * CAR;
    let leaf: ReturnType<typeof buildCar>['leaf'] | null = null;
    layout.forEach((c, i) => {
      const car = (lod: number) => { const k = `${st.id}${i % 3}${c.cab}${lod}`; let q = cars.get(k); if (!q) cars.set(k, (q = buildCar(st, i % 3, c.cab, this.signs, lod))); return q; };
      const hi = car(detail ? 0 : 1); leaf ??= hi.leaf;
      if (i === 1 || (i === 0 && carsN === 1)) { let L = layouts.get(st.id); if (!L) layouts.set(st.id, (L = cabinLayout(hi.body))); this.env.setup(L, this.length, st.id); }
      const pair = (lod: number) => { const q = car(lod), k = `${st.id}${i % 3}${c.cab}${lod}`; return [new THREE.Mesh(cached(k + 'b', () => q.body), mat), new THREE.Mesh(cached(k + 'g', () => q.glass), glass)].map((m) => { m.position.z = c.z; this.root.add(m); return m as THREE.Object3D; }); };
      this.hi.push(pair(detail ? 0 : 1)); this.lo.push(detail ? pair(1) : []); this.zs.push(c.z);
      for (const s of hi.seats) this.seats.push({ ...s, z: s.z + c.z });
      for (const d of DOORS) this.doorsAt.push(c.z + d);
      this.furnish(c.z, c.cab);
    });
    this.leaves = [cached(st.id + 'l', () => leaf!), cached(st.id + 'm', () => mirrorZ(leaf!)), cached('lg', leafGlass), cached('lg', leafGlass)].map((l, i) => { const m = new THREE.InstancedMesh(l, i < 2 ? mat : glass, this.doorsAt.length * 2); m.frustumCulled = false; this.root.add(m); return m; });
    this.carrier = { id, heading: 0, vel: { x: 0, y: 0, z: 0 }, toWorld: (l, o) => this.frame.toWorld(l, o), toLocal: (w, o) => this.frame.toLocal(w, o) };
    this.walk.carrier = this.carrier;
    this.polesAt = [...this.doorsAt];
    const poles = new PoleSlide(this.frame, this.polesAt, st.pole === 'tri' ? 0.1 : 0.03), walls = this.walk.wallAt.bind(this.walk);
    this.walk.wallAt = (p, r, h) => walls(p, r, h) ?? poles.hit(p, r);
    this.root.rotation.order = 'YXZ';
    this.setDoors(0);
    if (detail && hasCabin(st.id)) this.cabin = new BakedCabin({ root: this.root, style: st, cars: carsN, shared, net, signs: this.signs, hi: this.hi, lo: this.lo, leaves: this.leaves, inst: this.own, env: this.env, live: this.tex, poles: this.polesAt, seats: this.seats, reseated: () => { this.seating++; } });
  }

  private furnish(z: number, cab: number) {
    const W = this.walk, a = z - CAR / 2 - 0.05, b = z + CAR / 2 + 0.05;
    W.flat(-1.0, a, 1.0, b, 0, 2.15, 'tile');
    const k = this.side; let p = a;
    for (const d0 of DOORS) {
      const d = z + d0, e0 = d - DOOR_W / 2, e1 = d + DOOR_W / 2;
      W.solid(k * 0.98, -1, p, k * 1.7, 3, e0); p = e1;
      W.flat(k * 0.9, e0, k * 2.0, e1, 0, 2.0, 'metal');
      W.solid(k * 1.45, -1, e0, k * 1.62, 3, e1, () => this.open < 0.7);
    }
    W.solid(k * 0.98, -1, p, k * 1.7, 3, b); W.solid(-k * 0.98, -1, a, -k * 1.7, 3, b);
    if (cab) W.solid(-1, -1, z + cab * (CAB_Z - 0.1), 1, 3, z + cab * (CAR / 2 + 1));
  }

  place(x: number, y: number, z: number, h: number, speed: number, outside: number, phase: number) {
    this.frame.set(x, y, z, h); this.carrier.heading = h;
    // Sway moves the model only; the carrier frame stays steady.
    const w = sway(phase, this.calm ? 0 : speed, this.sw), { c, s } = this.frame;
    this.root.position.set(x + w.x * c, y + w.y, z - w.x * s); this.root.rotation.set(0, h, w.roll); this.root.updateMatrixWorld(true);
    this.env.pose.set(x, y, z, h); this.env.state.x = outside;
    const v = this.carrier.vel!; v.x = -Math.sin(h) * speed; v.z = -Math.cos(h) * speed;
    this.own.set(0, phase || 0.001, 1, (1 - outside) * 0.8);
  }

  /** Centre of the car nearest z along the train. */
  carAt(z: number) { return this.zs.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a)); }

  /** Show detailed cars near the viewer. */
  lod(camZ: number, near: number) {
    if (!this.lo[0].length) return;
    const on = detailedCars(this.zs, camZ, near);
    this.zs.forEach((_, i) => { const d = on[i]; for (const o of this.hi[i]) o.visible = d; for (const o of this.lo[i]) o.visible = !d; });
    this.cabin?.sync(camZ, near);
  }

  setDoors(v: number) {
    if (Math.abs(v - this.shown) < 1e-3) return;
    this.shown = v; this.open = v; this.env.state.z = v;
    let i = 0;
    const put = (mesh: THREE.InstancedMesh, k: number, side: number, z: number) => {
      _q.setFromAxisAngle(_up, side > 0 ? 0 : Math.PI);
      mesh.setMatrixAt(k, _m.compose(_p.set(side * 1.52, 0, z), _q, _s));
    };
    for (const d of this.doorsAt) {
      for (const side of [1, -1]) {
        const o = DOOR_W / 4 + (side === this.side ? v * (DOOR_W / 2 - 0.03) : 0);
        for (let j = 0; j < 4; j++) put(this.leaves[j], i, side, d + (j % 2 ? -1 : 1) * side * o); i++;
      }
    }
    for (const l of this.leaves) l.instanceMatrix.needsUpdate = true;
  }

  display(st: TrainState, from: string) {
    const key = `${st.route.id}|${st.trip}|${st.stop}|${st.dwelling}|${st.u >= APPROACH}`;
    if (key === this.painted) return;
    this.painted = key;
    const d = displayState(this.net, st, from);
    if (!d) return;
    this.signs.slots.forEach((s, i) => s.paint((g, w, h) => drawDisplay(g, w, h, d, (i === 0) === (this.side > 0), this.line, i === 0)));
    this.signs.destSlot.paint((g, w, h) => drawDest(g, w, h, st.head));
    this.tex.needsUpdate = true;
    this.cabin?.display(d);
  }

  dispose() {
    this.root.removeFromParent(); this.cabin?.dispose();
    for (const m of this.mats) m.dispose(); for (const l of this.leaves) l.dispose();
    this.tex.dispose();
  }
}
