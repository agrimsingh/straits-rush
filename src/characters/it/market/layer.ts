/** Vendors, shoppers and people carrying bags on market streets by day, drawn with the fitted pedestrians. */
import { freeMesh } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { gaitFor, gaitRows } from '../../../world/crowds/people/anim';
import { crowdFocusFade } from '../../../world/crowds/people/focus';
import { cycleLength } from '../../../world/crowds/people/gait';
import { CLIP, type LightZone } from '../../../world/crowds/shared/contract';
import type { FootShadows } from '../../runtime/contact';
import { POSE_SIZE, PoseSolver } from '../../runtime/pose';
import { INST, type SeamFrame, type SeamHost } from '../../shared/seam';
import { loadAtlas } from '../../trial/r2/textures';
import { bake as bakeSeat, hold as holdSeat, sample, type Baked } from '../pedfit/acts';
import type { Thrift } from '../dinegroup2';
import { Batch, type Piece } from '../pedfit/batch';
import { decode, type Manifest as Bodies, type Person } from '../pedfit/format';
import type { Gather } from '../pedfit/gather';
import { straighten, tailor } from '../pedfit/posture';
import type { Held as SeatHeld } from '../pedfit/props';
import { rnd } from '../pedfit/scenes';
import { lasts, Pace } from '../trim2/pace';
import { bake, carry, hold, type Clip } from './acts';
import { Caster, type Part } from './cast';
import { Crowd, type Settings, type Walker } from './crowd';
import { Market, PACK, type Manifest, type Spot } from './data';
import { marketProps } from './props';

/** Named looks for review. */
export const LOOKS: Record<string, Settings> = {
  base: { share: 0.95, walk: 22, bags: 0.65 },
  mid: { share: 0.6, walk: 14, bags: 0.55 },
  few: { share: 0.35, walk: 10, bags: 0.55 },
};

export interface Host {
  host: SeamHost; batch: Batch; feet: Pick<FootShadows, 'add'>; people: readonly Person[];
  gather: Gather | null; cascades: boolean;
  blocked: (x: number, y: number, z: number) => boolean;
  save?: Thrift | null;
  /** How much is left of someone as dusk hands the street over. */
  left?: (key: number, x: number, y: number, z: number, still: boolean) => number;
  /** How far the crowd's figure `uid` is drawn from where the crowd has it. */
  shift?: (uid: number) => { dx: number; dz: number; lift: number } | null;
  /** Calls `f` with the body and place of each pedestrian nearby. */
  worn?: (f: (i: number, x: number, z: number) => void) => void;
  /** A lighter copy of a body, where one will do. */
  lean?: (i: number, lvl: number, d: number) => Piece | null;
}
/** What the frame allows. */
export interface Budget { dist: readonly number[]; tris: number; shadows: number; extra: number }

interface Fig { p: Part; s?: Spot; w?: Walker; clip: Baked | null; x: number; y: number; z: number; d: number; fade: number; lvl: number; clock: number; pace?: Pace }

const OUT: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };
const col = new THREE.Color();
/** Market people bring their own allowance, so nobody the pedestrians draw is coarsened or dropped for them. */
const FREE: Piece = { index: new Uint32Array(0) };

export async function createMarket(H: Host): Promise<MarketLayer | null> {
  const m = await assetIO.tryJson<Manifest>(`${PACK}/market.json`);
  if (!m || m.v !== 1) return null;
  const M = await Market.load(m, await assetIO.read(`${PACK}/market.bin`));
  // Hawkers in aprons have a small atlas of their own.
  let cooks: { batch: Batch; people: Person[]; tex: THREE.Texture[] } | null = null;
  try {
    const bm = await assetIO.tryJson<Bodies>(`${PACK}/pedfit.json`);
    if (bm?.people?.length) {
      const [bin, alb, msk] = await Promise.all(['pedfit.bin', 'pedfit.webp', 'mask.webp'].map((f) => assetIO.read(`${PACK}/${f}`)));
      const r = H.host.ctx.renderer;
      const [geo, A, K] = await Promise.all([decode(bm, bin!), loadAtlas(r, alb!, true, false, 1, false, true), loadAtlas(r, msk!, false, false, 1, false, true)]);
      tailor(bm, geo);
      const batch = new Batch(bm, geo, A.tex, K.tex, 32, 60000, H.cascades, marketProps().filter(([n]) => /fan|skewers|carrierR|trinket/.test(n)));
      freeMesh(geo, 'market'); batch.settle();
      batch.mesh.name = 'characters-market';
      batch.thrift(H.save ?? null);
      H.host.root.add(batch.mesh, batch.caster);
      cooks = { batch, people: bm.people, tex: [A.tex, K.tex] };
    }
  } catch (err) { console.warn('[characters] market hawkers unavailable', err); }
  return new MarketLayer(H, M, cooks);
}

export class MarketLayer {
  private crowd: Crowd;
  private caster: Caster;
  private figs = new Map<number, Fig | null>();
  private queue: Fig[] = [];
  private extra: number[] = [];
  private solver: PoseSolver;
  private pose = new Float32Array(POSE_SIZE); private rec = new Float32Array(INST); private tuck = [0, 0];
  private frustum = new THREE.Frustum(); private M4 = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.4);
  private F!: SeamFrame; private B!: Budget;
  private next = 0; private time = 0; private casters = 0; private tris = 0; private drawn = 0; private on = false; private live = false;
  private frame = 0; private clock = 0; private paced = false; private zoom = 1;
  private cpu = 0; private spent = 0; private hidden = false;
  private seen = (x: number, y: number, z: number) => { this.ball.center.set(x, y + 0.9, z); return this.frustum.intersectsSphere(this.ball); };

  constructor(private H: Host, private M: Market, private cooks: { batch: Batch; people: Person[]; tex: THREE.Texture[] } | null) {
    const q = H.host.ctx.params?.raw?.get('marketLook');
    this.crowd = new Crowd(M, LOOKS[q ?? ''] ?? LOOKS.base!, H.blocked);
    if (H.shift) this.crowd.shift = H.shift;
    this.caster = new Caster(H.people, cooks?.people ?? []);
    if (H.worn) this.caster.worn = H.worn;
    this.solver = new PoseSolver(H.host.bank);
    this.on = true;
    (globalThis as { __market?: unknown }).__market = {
      set: (look: string | Partial<Settings> | null) => {
        this.on = look !== null && look !== 'off';
        if (this.on) this.crowd.set = typeof look === 'string' ? LOOKS[look] ?? LOOKS.base! : { ...LOOKS.base!, ...look };
        this.reset();
      },
      reset: () => this.reset(),
      /** Leaves everyone out of the frame without disturbing them. */
      hide: (h: boolean) => { this.hidden = h; },
      stats: () => {
        const acts: Record<string, number> = {};
        for (const f of this.queue) if (f.lvl >= 0) { const k = f.s?.role ?? 'walk'; acts[k] = (acts[k] ?? 0) + 1; }
        return { figures: this.drawn, triangles: this.tris, groups: this.crowd.live.size, walkers: this.crowd.walkers.length, cpuMs: +this.cpu.toFixed(3), acts };
      },
      list: () => this.queue.filter((f) => f.lvl >= 0).map((f) => ({ x: f.x, y: f.y, z: f.z, yaw: f.s?.yaw ?? f.w!.yaw, act: f.p.act, lvl: f.lvl, held: [f.p.held.meshL, f.p.held.meshR].filter(Boolean).join(' ') })),
    };
  }

  reset() { this.crowd.reset(); this.caster.reset(); this.figs.clear(); this.queue.length = 0; this.next = 0; }

  /** People of ours standing about, for others to walk around. */
  get standing() { return this.crowd.standing; }

  begin(F: SeamFrame, B: Budget | null) {
    const t0 = performance.now();
    this.cpu += (this.spent - this.cpu) * 0.1; this.spent = 0;
    this.queue.length = 0; this.next = 0; this.casters = 0; this.tris = 0; this.drawn = 0;
    const cam = F.frame.camera, e = cam.matrixWorld.elements, cx = e[12]!, cy = e[13]!, cz = e[14]!;
    this.cooks?.batch.begin(cx, cy, cz);
    const was = this.live;
    this.live = !!B && this.on && this.M.near(cx, cz, 70);
    if (!this.live) { if (was) this.reset(); return; }
    this.F = F; this.B = B!; this.crowd.scale = B!.extra;
    this.time = F.frame.time % 3600;
    this.frame++; this.clock += F.frame.dt;
    this.paced = F.frame.dt > 0 && F.frame.dt < 0.1 && F.forceLod < 0;
    this.zoom = Math.min(1, Math.tan((cam.fov * Math.PI) / 360) / 0.52);
    this.frustum.setFromProjectionMatrix(this.M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const E = this.extra; E.length = 0;
    if (this.H.gather) for (const p of this.H.gather.parties.values()) if (p.on) for (const g of p.guests) E.push(g.x, g.y, g.z);
    if (this.crowd.follow(F.buf, E, cx, cz, Math.min(F.frame.dt, 0.1), this.seen)) { this.figs.clear(); this.caster.reset(); }
    const far = B!.dist[2]!;
    const add = (key: number, x: number, y: number, z: number, fade: number, make: () => Fig | null) => {
      const d = Math.hypot(x - cx, y + 0.9 - cy, z - cz);
      if (d > far || fade <= 0.01 || (d > 4 && !this.seen(x, y, z))) return;
      fade *= Math.min(1, (far - d) / 6);
      if (d < 16) fade *= F.focus ? crowdFocusFade(x, y, z, false, key >>> 0) : cy < y + 2.2 ? Math.min(1, Math.max(0, (Math.hypot(x - cx, z - cz) - 0.8) / 0.6)) : 1;
      if (fade <= 0.01) return;
      let f = this.figs.get(key);
      if (f === undefined) { f = make(); this.figs.set(key, f); }
      if (!f) return;
      f.x = x; f.y = y; f.z = z; f.d = d; f.fade = fade; this.queue.push(f);
    };
    const bags = this.crowd.set.bags;
    this.caster.ex = cx; this.caster.ez = cz;
    for (const l of this.crowd.live.values()) {
      const g = l.g;
      if (l.fade <= 0.01 || Math.abs(g.x - cx) > far + 5 || Math.abs(g.z - cz) > far + 5) continue;
      const k = l.fade * (this.H.left?.(g.key, g.x, g.y, g.z, true) ?? 1);
      if (k <= 0.01) continue;
      g.spots.forEach((s, n) => add((g.key + n * 7919) | 0, s.x, s.y, s.z, k, () => {
        const p = this.caster.member(g, n, bags);
        if (!p) return null;
        const clip = p.seat ? bakeSeat(p.seat, p.flip, 0.46 / p.look.scale, 0.4) : bake(p.act, p.flip, p.bag);
        return { p, s, clip, x: 0, y: 0, z: 0, d: 0, fade: 1, lvl: -1, clock: rnd(p.key, 78) * 20 };
      }));
    }
    for (const w of this.crowd.walkers) add(w.key, w.x, w.y, w.z, w.fade * (this.H.left?.(w.party, w.x, w.y, w.z, false) ?? 1), () => {
      const p = this.caster.walker(w.key, w.x, w.z, w.lane.area.m.food, bags);
      return p && { p, w, clip: null, x: 0, y: 0, z: 0, d: 0, fade: 1, lvl: -1, clock: 0 };
    });
    this.queue.sort((a, b) => a.d - b.d);
    if (this.figs.size > 600) { const keep = new Set(this.queue.map((f) => f)); for (const [k, f] of this.figs) if (!f || !keep.has(f)) this.figs.delete(k); }
    this.spent += performance.now() - t0;
  }

  /** Draws everyone nearer than `upTo`. */
  draw(upTo: number) {
    if (this.hidden || this.next >= this.queue.length) return;
    const t0 = performance.now();
    while (this.next < this.queue.length && this.queue[this.next]!.d <= upTo) this.one(this.queue[this.next++]!);
    this.spent += performance.now() - t0;
  }

  private put(b: Batch, o: number, a: number, c: number, d: number, e: number) { const D = b.inst; D[o] = a; D[o + 1] = c; D[o + 2] = d; D[o + 3] = e; }
  private tint(b: Batch, o: number, hex: number) { col.setHex(hex); this.put(b, o, col.r, col.g, col.b, 0); }

  private one(f: Fig) {
    const P = this.pose, B = this.B, Z = this.F.buf.zones[0] ?? OUT;
    const p = f.p, own = p.hawker && this.cooks, b = own ? own.batch : this.H.batch, body = (own ? own.people : this.H.people)[p.c.i]!;
    if (own && !b.proven) { f.lvl = -1; return; }
    const pieces = b.bodies[p.c.i]!;
    let lvl = -1;
    for (let k = 0; k < 3; k++) {
      const h = f.lvl >= 0 && f.lvl <= k ? 1.12 : 1, n = pieces[k]!.index.length / 3;
      if (f.d < B.dist[k]! * h && (this.tris + n <= B.tris * h || (k === 2 && this.tris < B.tris * 1.4))) { lvl = k; break; }
    }
    f.lvl = lvl;
    if (lvl < 0 || !b.fits(pieces[lvl]!)) { f.lvl = -1; return; }
    const scale = p.look.scale, K = p.held, tuck = this.tuck;
    const yaw = f.s ? f.s.yaw : f.w!.yaw, pace = (f.pace ??= new Pace());
    const again = this.paced && pace.holds(this.clock, this.frame, lasts(f.d * this.zoom, !f.s), 0, f, p.key & 1023) && b.holds(f);
    if (again) pace.frame = this.frame;
    else {
      pace.stamp(this.clock, this.frame, 0, f);
      this.solve(f, body);
    }
    const o = b.open(again ? null : P, tuck[0]!, tuck[1]!, f), c = p.c;
    this.put(b, o, f.x, f.y, f.z, yaw); this.put(b, o + 4, scale, f.fade, 0, c.gain);
    this.put(b, o + 8, 0, 0, p.seat ? 0 : Math.min(p.look.stoop, body.kind === 'senior' ? 0.05 : 0.015) * 0.6, 0);
    this.put(b, o + 12, c.dye[0], c.dye[1], c.dye[2], c.dye[3]); this.put(b, o + 16, Z.r, Z.g, Z.b, Z.indoor);
    const tl = body.topLin;
    this.put(b, o + 20, Z.skyVis, 0.2126 * tl[0] + 0.7152 * tl[1] + 0.0722 * tl[2], body.hem > 0 ? (p.seat ? -1 : Math.min(0.7, Math.max(0.3, body.hem))) : 0, 0);
    const mesh = (!own && this.H.lean?.(c.i, lvl, f.d)) || pieces[lvl]!;
    b.add(mesh, FREE); this.tris += mesh.index.length / 3; this.drawn++;
    const shade = this.casters < B.shadows && f.d < 28 && f.fade > 0.5;
    if (shade) { this.casters++; b.cast(pieces[2]!); }
    const prop = (name: string | undefined, at: number, tint: number, big: boolean) => {
      if (!name || (lvl > 1 && !big)) return;
      const piece = b.props.get(name); if (!piece) return;
      this.tint(b, o + at, tint); b.add(piece, FREE); this.tris += piece.index.length / 3;
      if (shade && big) b.cast(piece);
    };
    prop(K.meshL, 24, K.tintL, !p.seat);
    prop(K.meshR, 28, K.tintR, K.right === 'bag' || K.right === 'offer');
    if (f.d < 22) { if (again) b.bones(o, P); this.H.feet.add(P, f.x, f.y, f.z, yaw, scale, f.fade * 0.9, true, f.s?.roofed ? 0.5 : 0); }
  }

  private solve(f: Fig, body: Person) {
    const P = this.pose, p = f.p, scale = p.look.scale, K = p.held, tuck = this.tuck;
    if (f.s) {
      sample(f.clip!, this.time * (0.92 + 0.16 * rnd(p.key, 77)) + f.clock, P, tuck);
      for (let j = 0; j < 3; j++) { P[(5 + j) * 8 + 4] -= body.shoulder; P[(8 + j) * 8 + 4] += body.shoulder; }
      if (p.seat) holdSeat(P, f.clip!.act.right as SeatHeld, f.clip!.act.left as SeatHeld);
      else hold(P, K.right, (f.clip as Clip).left);
    } else {
      const w = f.w!, rec = this.rec;
      const kind = gaitFor(CLIP.walk, p.c.worn), L = cycleLength(kind, w.pace, scale, 1), ph = (w.travel / L + p.look.phase) % 1;
      rec.fill(0);
      gaitRows(this.H.host.bank, kind, ph, L / scale, rec, 8);
      rec[11] = 1; rec[14] = 1; rec[23] = body.shoulder;
      if (w.pair) rec[16] = w.pair * 0.35 * Math.max(0, Math.sin(this.time * 0.5 + (w.key & 255)));
      else rec[16] = 0.5 * Math.sin(this.time * 0.35 + (w.key & 255)) * Math.max(0, Math.sin(this.time * 0.21 + (w.key & 63)));
      this.solver.solve(rec, 0, P);
      straighten(P, body.kind === 'senior' ? 0.4 : 0.8);
      tuck[0] = this.solver.hands[0]!; tuck[1] = this.solver.hands[1]!;
      const sw = 0.07 * Math.sin(ph * Math.PI * 2);
      for (const l of K.loads) {
        carry(l, P, l === 'bagR' ? -sw : sw);
        if (l !== 'bagR' && l !== 'cupR') tuck[0] = 0;
        if (l === 'bagR' || l === 'cupR' || l === 'both') tuck[1] = 0;
      }
      hold(P, K.right, K.left, sw * 1.2);
    }
  }

  /** Offset that takes a passer-by around our people. */
  clear(x: number, y: number, z: number, yaw: number) { return this.live && !this.hidden ? this.crowd.clear(x, y, z, yaw) : null; }

  end() {
    this.draw(Infinity);
    const b = this.cooks?.batch;
    if (!b) return 0;
    if (!this.live && b.proven) { b.mesh.visible = false; b.caster.visible = false; return 0; }
    return b.end();
  }

  dispose() {
    if (this.cooks) { this.cooks.batch.dispose(); for (const t of this.cooks.tex) t.dispose(); }
    this.reset();
  }
}
