/** Draws every free-roam marker with one merged prop mesh and one batch of light marks. */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import type { MaterialService } from '../../../core/world-types';
import type { SimEntity } from '../../../sim/types';
import { fxColor } from '../../../render/fx/lib';
import { Mark, MarkBatch } from '../../../render/fx/roam/marks';
import { makeLightInfo } from '../../core/renderBridge';
import { Geo } from './geo';
import { roamDepth, roamMaterial, roamUniforms } from './material';
import { PAL, START_COL, areaPost, gantry, gate, gateCol, goal, kiosk, parcel, postcard, startState, zoneMast } from './props';

export const ROAM_TYPES = ['trackEntry', 'errandStart', 'errandGoal', 'errandPickup', 'errandGate', 'errandArea', 'errandZone', 'collectible'];

export interface RoamEnv {
  materials?: MaterialService;
  shadow?: boolean;
  ground?: (x: number, y: number, z: number) => number | null;
  blocked?: (x: number, y: number, z: number, r: number) => boolean;
  /** Heading that lines a marker up with its approach, when the entity has none. */
  facing?: (e: SimEntity) => number | null;
  /** Whether the player is standing in this marker. */
  engaged?: (e: SimEntity) => boolean;
  /** Share of the running errand completed. */
  progress?: () => number;
  /** Interpolated position of a moving entity. */
  posOf?: (e: SimEntity) => Vec3;
}

interface Placed { e: SimEntity; y: number; yaw: number; half: number; seed: number; spots: Vec3[] }

const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 1000) / 1000; };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BLACK = new THREE.Color(0, 0, 0);

export class RoamWorld {
  readonly root = new THREE.Group();
  readonly light = makeLightInfo();
  readonly props: THREE.Mesh;
  readonly marks = new MarkBatch(512);
  private geo = new Geo();
  private placed = new Map<number, Placed>();
  private key = '';
  private count = 0;
  private cam = new THREE.Vector3();

  constructor(private env: RoamEnv = {}) {
    this.root.name = 'roam'; this.root.userData.perfLayer = 'vehicles';
    this.props = new THREE.Mesh(new THREE.BufferGeometry(), roamMaterial(env.materials));
    this.props.name = 'roam-props'; this.props.frustumCulled = false; this.props.visible = false;
    this.props.castShadow = this.props.receiveShadow = env.shadow ?? true;
    this.props.customDepthMaterial = roamDepth();
    this.props.userData.noMerge = true;
    this.root.add(this.props, this.marks.mesh);
  }

  private gy(x: number, y: number, z: number) { const g = this.env.ground?.(x, y, z); return g != null && Math.abs(g - y) < 3 ? g : y; }
  /** Largest half-width up to `r` that keeps both sides clear. */
  private fit(p: Vec3, yaw: number, r: number, min: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let h = r; h > min; h -= 0.5) if (!this.env.blocked?.(p.x + c * h, p.y, p.z - s * h, 0.6) && !this.env.blocked?.(p.x - c * h, p.y, p.z + s * h, 0.6)) return h;
    return min;
  }

  private place(e: SimEntity): Placed {
    const p = e.pos, y = this.gy(p.x, p.y, p.z), yaw = this.env.facing?.(e) ?? e.heading, r = e.radius;
    const o: Placed = { e, y, yaw, half: r, seed: hash(String(e.data.ref ?? e.id) + (e.data.index ?? '')), spots: [] };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    if (e.type === 'errandStart') {
      // Stand the kiosk on the rim so the kart can stop in the middle.
      const off = Math.max(3, r - 1.5);
      let side = 1;
      if (this.env.blocked?.(p.x + c * off, y, p.z - s * off, 0.8)) side = -1;
      const x = p.x + c * off * side, z = p.z - s * off * side;
      o.spots.push({ x, y: this.gy(x, y, z), z }); o.half = side;
    } else if (e.type === 'trackEntry') o.half = this.fit(p, yaw, Math.min(r, 9), 5);
    else if (e.type === 'errandGate') o.half = this.fit(p, yaw, Math.min(r, 8), 3.5);
    else if (e.type === 'errandGoal') o.half = this.fit(p, yaw + Math.PI / 4, r, 4);
    else if (e.type === 'errandArea') {
      const n = Math.min(24, Math.max(8, Math.round((r * Math.PI * 2) / 28)));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        const g = this.env.ground ? this.env.ground(x, y, z) : y;
        if (g != null && Math.abs(g - y) < 15 && !this.env.blocked?.(x, g, z, 0.6)) o.spots.push({ x, y: g, z });
      }
    }
    return o;
  }

  private build(list: Placed[]) {
    const g = this.geo; g.reset();
    for (const m of list) {
      const { e, y, yaw, half, seed } = m, { x, z } = e.pos, d = e.data;
      g.par = [0, 0, 0, seed];
      switch (e.type) {
        case 'errandStart': { const s = m.spots[0]; kiosk(g, s.x, s.y, s.z, yaw - half * 0.6, d, seed); break; }
        case 'trackEntry': gantry(g, x, y, z, yaw, half, 7.5, PAL.channel, false, 1); break;
        case 'errandGate': gate(g, x, y, z, yaw, half, d); break;
        case 'errandGoal': goal(g, x, y, z, half, yaw); break;
        case 'errandPickup': parcel(g, x, y, z, seed); break;
        case 'errandZone': zoneMast(g, x, y, z); break;
        case 'collectible': postcard(g, x, y, z, seed); break;
        case 'errandArea': m.spots.forEach((s, i) => areaPost(g, s.x, s.y, s.z, Math.atan2(s.x - x, s.z - z), i)); break;
      }
    }
    this.props.geometry.dispose();
    this.props.geometry = g.geometry();
    this.props.visible = g.ni > 0;
  }

  update(ents: Iterable<SimEntity>, cam: THREE.Camera, t: number, targets: Iterable<SimEntity> = []) {
    this.cam.setFromMatrixPosition(cam.matrixWorld);
    let key = '';
    const live: Placed[] = [];
    for (const e of ents) {
      if (!e.alive || !e.active) continue;
      let m = this.placed.get(e.id);
      if (!m || m.e !== e) this.placed.set(e.id, (m = this.place(e)));
      live.push(m);
      key += `${e.id}:${e.data.next ? 1 : 0}${e.type === 'errandStart' ? startState(e.data) : ''},`;
    }
    if (key !== this.key) {
      this.key = key;
      for (const [id, m] of this.placed) if (!m.e.alive) this.placed.delete(id);
      this.build(live);
    }
    const L = this.light;
    roamUniforms.rTime.value = t % 3600;
    roamUniforms.rLook.value.set(L.exposureComp * (0.9 + 0.3 * L.night), L.night);
    this.count = live.length;
    for (const m of live) this.mark(m);
    for (const e of targets) if (e.alive && e.active) this.target(e, t);
    this.marks.flush(L, t);
  }

  private mark(m: Placed) {
    const { e, y, yaw, half } = m, { x, z } = e.pos, d = e.data, B = this.marks, gy = y + 0.06;
    const dist = Math.hypot(this.cam.x - x, this.cam.z - z);
    const far = smooth(20, 70, dist), on = this.env.engaged?.(e) ? 1 : 0;
    switch (e.type) {
      case 'errandStart': {
        const st = startState(d), c = fxColor(START_COL[st]), s = m.spots[0];
        B.add(Mark.Ring, x, gy, z, e.radius, c, (st === 0 ? 0.3 : 0.5) + on * 0.3, yaw, on ? 2 : st >= 2 ? 0 : 1);
        B.add(Mark.Beam, s.x, s.y + 4.8, s.z, 0.7, fxColor(st === 0 ? PAL.beacon : START_COL[st]), far * (st >= 2 ? 0.3 : 0.7), 0, 0, 50);
        B.add(Mark.Shadow, s.x, s.y + 0.04, s.z, 1.6, BLACK, 0.4);
        break;
      }
      case 'trackEntry': {
        const c = fxColor(on ? PAL.beacon : PAL.channel);
        B.add(Mark.Bay, x, gy, z, e.radius, c, 0.55 + on * 0.25, yaw, on ? 2 : 1);
        B.add(Mark.Beam, x, y + 9, z, 1.2, c, far * 0.7, 0, 0, 80);
        break;
      }
      case 'errandGate': {
        const c = fxColor(d.last && d.next ? PAL.beacon : gateCol(d));
        B.add(Mark.Strip, x, gy, z, half, c, d.next ? 0.85 : 0.35, yaw, d.next ? 1 : 0, 2.2);
        if (d.next) { B.add(Mark.Beam, x, y + 6, z, 1, c, far * 0.7, 0, 0, 60); B.add(Mark.Pip, x, y + 8, z, 0.8, c, far * 0.9); }
        break;
      }
      case 'errandGoal': {
        const c = fxColor(PAL.beacon);
        B.add(Mark.Ring, x, gy, z, e.radius, c, 0.9, yaw, 2);
        B.add(Mark.Beam, x, y, z, 2.2, c, 0.15 + far * 0.6, 0, 0, 120);
        B.add(Mark.Pip, x, y + 10, z, 1, c, far * 0.9);
        break;
      }
      case 'errandPickup': {
        const c = fxColor(PAL.beacon);
        B.add(Mark.Shadow, x, gy, z, 0.9, BLACK, 0.45);
        B.add(Mark.Ring, x, gy, z, 1.3, c, 0.5, 0, 1);
        B.add(Mark.Beam, x, y + 1.8, z, 0.5, c, far * 0.5, 0, 0, 25);
        break;
      }
      case 'errandZone': {
        const f = d.fill ?? 0, c = fxColor(f > 0 ? PAL.channel : PAL.beacon);
        B.add(Mark.Zone, x, gy, z, e.radius, c, 0.9, 0, f);
        // Stand the gauge just in front of the mast.
        const ox = ((this.cam.x - x) / (dist || 1)) * 0.2, oz = ((this.cam.z - z) / (dist || 1)) * 0.2;
        B.add(Mark.Gauge, x + ox, y + 3.1, z + oz, 0.28, c, 0.95, 0, f, 1.7);
        B.add(Mark.Beam, x, y + 5.8, z, 0.9, c, far * 0.6, 0, 0, 40);
        break;
      }
      case 'collectible':
        // Postcards are meant to be searched for, so they carry no long-range column.
        B.add(Mark.Shadow, x, gy, z, 1.1, BLACK, 0.4);
        B.add(Mark.Ring, x, gy, z, 1.3, fxColor(PAL.sail), 0.45 * (1 - smooth(40, 90, dist)), 0, 1);
        break;
      case 'errandArea': {
        const c = fxColor(PAL.channel);
        m.spots.forEach((s, i) => {
          const o = m.spots[(i + 1) % m.spots.length], dx = o.x - s.x, dz = o.z - s.z, l = Math.hypot(dx, dz);
          if (l > 1 && l < 45 && Math.abs(o.y - s.y) < 0.5) B.add(Mark.Edge, (s.x + o.x) / 2, Math.max(s.y, o.y) + 0.08, (s.z + o.z) / 2, 0.4, c, 0.6, Math.atan2(dx, dz), 0, l / 2);
        });
        for (const s of m.spots) {
          B.add(Mark.Ring, s.x, s.y + 0.06, s.z, 1.2, c, 0.6, 0, 0);
          B.add(Mark.Beam, s.x, s.y + 5, s.z, 0.8, c, 0.5, 0, 0, 30);
        }
        break;
      }
    }
  }

  /** Cues that travel with a chased or shadowed kart. */
  private target(e: SimEntity, t: number) {
    const p = this.env.posOf?.(e) ?? e.pos, d = e.data, B = this.marks, y = p.y + 0.1;
    const dist = Math.hypot(this.cam.x - p.x, this.cam.z - p.z), far = smooth(30, 80, dist);
    if (d.shadow) {
      if (d.done) return;
      const c = fxColor(d.inside ? PAL.channel : PAL.coral), f = this.env.progress?.() ?? 0;
      B.add(Mark.Zone, p.x, y, p.z, e.radius, c, d.inside ? 0.95 : 0.7 + 0.25 * Math.sin(t * 6), e.heading, f);
      B.add(Mark.Ring, p.x, y, p.z, 2.6, c, 0.8, 0, d.inside ? 0 : 2);
      B.add(Mark.Pip, p.x, p.y + 3, p.z, 0.6, c, 0.9);
      return;
    }
    const burst = !!d.burst, c = fxColor(burst ? PAL.coral : PAL.beacon);
    B.add(Mark.Ring, p.x, y, p.z, burst ? 2.4 : Math.min(e.radius, 8), c, burst ? 0.5 + 0.4 * Math.sin(t * 18) : 0.55, 0, burst ? 1 : 2);
    B.add(Mark.Pip, p.x, p.y + 3 + (burst ? Math.sin(t * 14) * 0.1 : 0), p.z, 0.6, c, burst ? 0.5 + 0.5 * Math.sin(t * 18) : 0.9);
    B.add(Mark.Beam, p.x, p.y + 3.6, p.z, 0.7, c, far * 0.5, 0, 0, 30);
  }

  stats() {
    const tris = this.props.visible ? (this.props.geometry.index?.count ?? 0) / 3 : 0;
    return { draws: (this.props.visible ? 1 : 0) + (this.marks.mesh.visible ? 1 : 0), triangles: tris, marks: (this.marks.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount, markers: this.count };
  }
  dispose() { this.root.removeFromParent(); this.props.geometry.dispose(); this.marks.dispose(); }
}
