// Bespoke set pieces: launch masts, the leap gate, colour-coded sky routes, marker airships and the finish arches.
import * as THREE from 'three';
import { disposeObject } from '../../core/materials';
import type { ModuleInstance, RaceSession, WorldContext } from '../../core/world-types';
import { addLights, type LocalLightDesc } from '../../render/lighting/shared';
import { applyRenderHooks } from '../../render/materials';
import type { Track } from '../../sim/track';
import { modeOf as archesOf } from '../../world/trackside/it/quay-finish-arches/flag';
import { mountArches } from '../../world/trackside/it/quay-finish-arches/live';
import { rng, Soup, surfMaterial, UP, up, v, type V } from './mesh';
import { flightAt, routeAt, skyPlan } from './sky-routes';
import { detailTier } from './tier';

const AQUA = 0x4fb8a8, GOLD = 0xd9ad5c, BLUE = 0x8fa3c4, WHITE = 0xbdbcb6, DARK = 0x3d4044, STONE = 0x8f8b84, STEEL = 0x8a8c8c;
/** Footprints of ground-standing parts: [x, z, radius]. */
export type Footing = [number, number, number];
type Sec = [number, number, number][];

/** I-section: two flanges `w` wide joined by a recessed web, `d` deep. */
const girder = (w: number, d: number, f = 0.28): Sec => {
  const i = d - f * d, k = w * 0.3;
  return [[-w, d, 1], [w, d, 1], [w, i, 1], [k, i, 0.45], [k, -i, 0.45], [w, -i, 1], [w, -d, 1], [-w, -d, 1], [-w, -i, 1], [-k, -i, 0.45], [-k, i, 0.45], [-w, i, 1]];
};
/** Plain rectangular section. */
const slab = (w: number, d: number): Sec => [[-w, d, 1], [w, d, 1], [w, -d, 0.8], [-w, -d, 0.8]];
/** Box section with chamfered corners. */
const beam = (w: number, d: number, c = 0.25): Sec => {
  const e = Math.min(w, d) * c;
  return [[-w + e, d, 1], [w - e, d, 1], [w, d - e, 1], [w, -d + e, 1], [w - e, -d, 0.8], [-w + e, -d, 0.8], [-w, -d + e, 1], [-w, d - e, 1]];
};

class Batch extends Soup {
  ball(p: V, r: number, color: THREE.ColorRepresentation) {
    this.add(new THREE.IcosahedronGeometry(r, 2).translate(p.x, p.y, p.z), color);
  }
  plinth(p: V, w: number, h: number, d: number, yaw: number) { this.use('concrete').box(p, w, h, d, yaw, STONE, 0.6); this.use('metal'); }
  /** Stepped plinth with a capping slab and a bolted base plate. */
  base(p: V, w: number, h: number, d: number, yaw: number, rich: boolean) {
    this.use('cast').box(p, w, h, d, yaw, STONE, 0.5);
    this.use('precast').box(up(p, h / 2 + 0.06), w + 0.16, 0.14, d + 0.16, yaw, 0xa09c94, 0.6, rich ? undefined : 0);
    this.use('iron').box(up(p, h / 2 + 0.18), w * 0.7, 0.1, d * 0.7, yaw, DARK, 0.7, 0);
    if (rich) for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const q = v(x * w * 0.28, h / 2 + 0.23, z * d * 0.28).applyAxisAngle(UP, yaw).add(p);
      this.use('galv').rod(q, up(q, 0.1), 0.04, 0.04, STEEL, 5, true);
    }
    this.use('metal');
  }
  /** Short collar around a member at index i. */
  collar(pts: V[], i: number, sec: Sec, side: V, r: number, len: number, color: THREE.ColorRepresentation) {
    const T = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    this.member([pts[i].clone().addScaledVector(T, -len / 2), pts[i].clone().addScaledVector(T, len / 2)], sec, side, r, r, color);
  }
  sweep(pts: V[], r0: number, r1: number, color: THREE.ColorRepresentation, seg = 8) { this.tube(pts, r0, r1, color, seg); }
  /** Points on the underside of a tube drawn along `pts`, from index `from` to `to`. */
  static under(pts: V[], r0: number, r1: number, from: number, to = pts.length - 1, k = 0.9): V[] {
    const n = pts.length - 1, out: V[] = [];
    for (let i = from; i <= to; i++) {
      const T = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      // Toward the inside of the bend, falling back to straight down on straight runs.
      const a = pts[Math.max(0, i - 3)], b = pts[Math.min(n, i + 3)];
      const bend = a.clone().add(b).multiplyScalar(0.5).sub(pts[i]);
      const dir = bend.length() > 0.02 ? bend : v(0, -1, 0);
      dir.addScaledVector(T, -dir.dot(T)).normalize();
      out.push(pts[i].clone().addScaledVector(dir, (r0 + ((r1 - r0) * i) / n) * k));
    }
    return out;
  }
  mesh(mat: THREE.Material, shadows: boolean) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = shadows; m.receiveShadow = shadows;
    return m;
  }
}

const curve = (a: V, c: V, b: V, n = 12) => new THREE.QuadraticBezierCurve3(a, c, b).getPoints(n);
const facing = (p: V, dir: V) => new THREE.Matrix4().lookAt(p, p.clone().add(dir), UP).setPosition(p);

/** Arrow head in the XZ plane pointing toward -Z, with a little thickness. */
function chevron(): THREE.BufferGeometry {
  const s = new THREE.Shape([[0, 1.6], [2.4, -0.8], [2.4, 0], [0, 2.4], [-2.4, 0], [-2.4, -0.8]].map(([x, y]) => new THREE.Vector2(x, y - 0.8)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }).rotateX(-Math.PI / 2);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}

/** Self-lit surface whose emission takes the vertex or instance colour. */
function glowMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x555555, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
  };
  m.customProgramCacheKey = () => 'skyline-glow';
  return applyRenderHooks(m, { wetness: 0.3, macro: 0 });
}

export function buildSetPieces(t: Track, race: RaceSession, ctx: WorldContext): ModuleInstance {
  const d = t.data, root = new THREE.Group();
  root.name = 'skyline-setpieces';
  const body = new Batch(), glow = new Batch(), lights: LocalLightDesc[] = [];
  const tier = detailTier(ctx.quality), rich = tier >= 2, seg = tier >= 3 ? 14 : rich ? 12 : 6;
  const feet: Footing[] = [], R = rng(909);
  const lite = rich ? beam : slab;
  const vary = (c: number, a = 0.06) => new THREE.Color(c).multiplyScalar(1 + (R() - 0.5) * 2 * a);
  const P = (s: number, o: number, h = 0) => { const p = t.pointAt(0, s, o, h); return v(p.x, p.y, p.z); };
  const G = (s: number, o: number, h = 0) => { const p = P(s, o); return p.setY(Math.min(p.y, ctx.world.groundHeight(p.x, p.z)) + h); };
  const yawAt = (s: number) => t.poseAt(0, s).heading;
  const hwAt = (s: number) => t.sampleAt(0, s).halfWidth;

  // Launch masts either side of the barrel, joined by a lit arch above it.
  for (const tr of d.transfers) {
    const s = tr.s0 - 4, yaw = yawAt(s), off = tr.halfWidth + 8, tops: V[] = [];
    for (const sg of [-1, 1]) {
      const foot = G(s, sg * off), back = G(s - 20, sg * (off + 2)), top = G(s + 6, sg * (off - 4), 40);
      const knee = G(s - 4, sg * (off + 1), 22);
      tops.push(top);
      body.foot = foot.y; feet.push([foot.x, foot.z, 4], [back.x, back.z, 3]);
      body.base(up(foot, 0.4), 6, 3.2, 6, yaw, false);
      body.use('iron').box(up(foot, 2.4), 4.4, 0.6, 4.4, yaw, DARK);
      body.base(up(back, 0.3), 3.8, 2.6, 3.8, yaw, false);
      const mast = curve(foot, knee, top, 20);
      const along = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize(), across = v(-along.z, 0, along.x);
      // The mast is built from separate shell segments with open joints over a dark core.
      body.use('iron').sweep(mast, 1.5, 0.5, DARK, rich ? seg : 5);
      const cut = rich ? 2 : 4;
      for (let i = 0; i < 20; i += cut) {
        const part = mast.slice(i, i + cut + 1).map((p) => p.clone());
        part[0].lerp(part[1], 0.06); part[cut].lerp(part[cut - 1], 0.06);
        body.use('metal').sweep(part, 1.7 - (1.1 * i) / 20, 1.7 - (1.1 * (i + cut)) / 20, vary(WHITE), seg);
      }
      // Stiffening fins down both flanks.
      for (const k of [-1, 1]) body.use('galv').member(mast.slice(1, 19).map((p, i) => p.clone().addScaledVector(along, k * (1.7 - (1.1 * (i + 1)) / 20))), lite(0.12, 0.3), across, 1, 0.6, STEEL);
      body.use('metal');
      const inward = P(s, -sg).sub(P(s, 0)).setY(0).normalize();
      glow.sweep(mast.slice(2).map((p, i) => p.clone().addScaledVector(inward, 1.68 - i * 0.058)), 0.22, 0.16, AQUA);
      const stay = curve(back, back.clone().lerp(mast[14], 0.5), mast[14], 6);
      body.use('iron').member(stay, girder(0.6, 1), along, 0.7, 0.45, DARK);
      body.use('metal');
      for (let i = 1; i < 6; i++) { body.rod(stay[i], mast[i * 2 + 2], 0.22, 0.22, DARK, 6); body.rod(stay[i - 1], mast[i * 2 + 2], 0.14, 0.14, STEEL, 5); }
      body.rod(top, up(top, 4), 0.3, 0.08, STEEL);
      glow.ball(up(top, 4), 0.6, AQUA);
      lights.push({ position: mast[3].clone().addScaledVector(inward, 3), preset: 'neon', color: AQUA, range: 20 });
    }
    const mid = tops[0].clone().lerp(tops[1], 0.5);
    const arch = curve(tops[0], up(mid, 10), tops[1], 20), low = curve(up(tops[0], -2.5), up(mid, 7), up(tops[1], -2.5), 20);
    // Twin chords front and back give the arch depth.
    const fwd = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize();
    for (const k of [-0.9, 0.9]) {
      const A2 = arch.map((p) => p.clone().addScaledVector(fwd, k)), L2 = low.map((p) => p.clone().addScaledVector(fwd, k));
      body.use('iron').member(A2, lite(0.8, 1), fwd, 0.4, 0.4, DARK);
      body.member(L2, lite(0.8, 1), fwd, 0.32, 0.32, DARK);
      body.use('galv');
      for (let i = 0; i < 20; i++) body.rod(i % 2 ? L2[i] : A2[i], i % 2 ? A2[i + 1] : L2[i + 1], 0.12, 0.12, STEEL, rich ? 4 : 3);
    }
    for (let i = 1; i < 20; i += rich ? 1 : 2) for (const c of [arch, low]) body.rod(c[i].clone().addScaledVector(fwd, -0.9), c[i].clone().addScaledVector(fwd, 0.9), 0.1, 0.1, STEEL, 4);
    body.use('iron').member(low.map((p) => up(p, -0.1)), lite(1.6, 0.5), fwd, 0.4, 0.4, DARK);
    glow.sweep(low.map((p) => up(p, -0.36)), 0.18, 0.18, AQUA);
    body.use('metal');
    // Lit ribs climbing the approach ramp.
    for (let q = s - 70, i = 0; q < s - 26; q += 11, i++) {
      const w = hwAt(q) + 0.6, h = 5 + i * 0.8;
      for (const sg of [-1, 1]) {
        const rib = curve(P(q, sg * w, -0.3), P(q, sg * (w + 1.2), h), P(q + 3, sg * (w - 2.5), h + 1), 12);
        const side = P(q + 1, 0).sub(P(q, 0)).setY(0).normalize();
        body.use('metal').member(rib, girder(0.65, 1), side, 0.5, 0.2, vary(WHITE));
        body.use('galv');
        for (let k = 2; k < 12; k += rich ? 2 : 3) body.collar(rib, k, lite(0.72, 0.8), side, 0.5 - (0.3 * k) / 12, 0.12, STEEL);
        body.use('iron').box(P(q, sg * (w + 0.1), 0.1), 0.9, 1, 1.3, yawAt(q), DARK);
        body.box(P(q, sg * (w + 0.1), 0.75), 0.75, 0.3, 1.1, yawAt(q), DARK, 0.75, 0);
        body.use('metal');
        glow.sweep(Batch.under(rib, 0.5, 0.2, 2), 0.14, 0.1, AQUA, 4);
      }
    }
  }

  const arrows: { m: THREE.Matrix4; c: THREE.Color; phase: number; route: string }[] = [];
  const plan = skyPlan(d);
  if (plan) {
    const g = plan.glide;
    const F = (f: number, o: number, h: number) => { const s = g.s0 + f * plan.length; return P(s, o).setY(flightAt(g, s) + h); };

    // Leap gate: swept wings rising from the edges of the deck strip.
    for (let i = 0; i < 3; i++) {
      const s = g.s0 - 34 + i * 10, w = hwAt(s) + 0.9, h = 5 + i * 2;
      for (const sg of [-1, 1]) {
        const wing = curve(P(s, sg * w, -0.2), P(s + 1, sg * (w + 0.8), h), P(s + 5, sg * (w - 2.2 - i * 0.6), h + 1.5), 14);
        const fwd = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize();
        // A deep blade with a raised spar and cross ribs on both faces.
        body.use('metal').member(wing, beam(4, 1, 0.6), fwd, 0.22, 0.07, vary(WHITE));
        body.use('alu').member(wing.slice(0, 13), lite(1, 1.35), fwd, 0.22, 0.09, STEEL);
        body.use('iron');
        for (let k = 2; k < 13; k += rich ? 2 : 3) body.collar(wing, k, lite(3.4, 1.2), fwd, 0.22 - (0.15 * k) / 14, 0.1, DARK);
        body.base(P(s, sg * w, 0.1), 0.6, 0.5, 2, yawAt(s), rich);
        glow.sweep(Batch.under(wing, 0.22, 0.07, 2, 14, 1.05), 0.12, 0.07, GOLD, 5);
      }
    }

    for (const r of plan.routes) {
      const col = new THREE.Color(r.color).lerp(new THREE.Color(0x9a9a9a), 0.25);
      const own = g.rings.filter((q) => q.id.startsWith(`${r.id}-`));
      for (const q of own) {
        const m = facing(v(q.pos.x, q.pos.y, q.pos.z), v(q.dir.x, q.dir.y, q.dir.z));
        for (const z of [-0.45, 0.45]) body.use('iron').add(new THREE.TorusGeometry(q.radius + 2.75, 0.16, rich ? 6 : 3, rich ? 64 : 32).translate(0, 0, z), DARK, m);
        const ties = rich ? 24 : 12;
        for (let k = 0; k < ties; k++) body.add(new THREE.BoxGeometry(0.14, 0.14, 0.9).translate(q.radius + 2.75, 0, 0).rotateZ((k / ties) * Math.PI * 2), STEEL, m);
        body.use('metal');
        for (let k = 0; k < 4; k++) {
          glow.add(new THREE.TorusGeometry(q.radius + 2.2, 0.3, 6, rich ? 16 : 10, 1.1).rotateZ((k * Math.PI) / 2 - 0.55), col, m);
          body.add(new THREE.BoxGeometry(1.1, 0.7, 1.4).translate(q.radius + 2.5, 0, 0).rotateZ((k * Math.PI) / 2), WHITE, m);
        }
      }
      let i = 0;
      for (let f = plan.fork + 0.04; f < plan.join - 0.04; f += 18 / plan.length, i++) {
        const s = g.s0 + f * plan.length;
        if (own.some((q) => Math.abs(q.s - s) < 7)) continue;
        const a = routeAt(r, f), b = routeAt(r, f + 0.01);
        const p0 = F(f, a.off, a.dy - 6), p1 = F(f + 0.01, b.off, b.dy - 6);
        arrows.push({ m: facing(p0, p1.sub(p0)), c: col, phase: i, route: r.id });
      }
      // Airship outside the corridor, marking this route's side.
      const f = plan.fork + (routeAt(r, plan.pick).off > 0 ? 0.3 : 0.2), sg = Math.sign(routeAt(r, plan.pick).off) || 1;
      const c = F(f, sg * (g.halfWidth + 26), sg > 0 ? -6 : 16), yaw = yawAt(g.s0 + f * plan.length);
      const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(c);
      const tint = col.clone().lerp(new THREE.Color(0x808080), 0.2);
      // Envelope of bulging gores between darker seams.
      const gores = rich ? 16 : 10, hull = new THREE.SphereGeometry(6, gores * 2, rich ? 18 : 12).rotateX(Math.PI / 2);
      const hp = hull.attributes.position;
      for (let k = 0; k < hp.count; k++) {
        const a = Math.atan2(hp.getY(k), hp.getX(k)), bulge = 1 - 0.035 * Math.abs(Math.cos((a * gores) / 2));
        hp.setXYZ(k, hp.getX(k) * bulge, hp.getY(k) * bulge, hp.getZ(k) * 2.6);
      }
      hull.computeVertexNormals();
      body.use('cloth').add(hull, WHITE, M, 0.6);
      body.add(new THREE.SphereGeometry(6.04, 32, 4, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.16).scale(1, 1, 2.6), tint, M);
      body.use('metal').add(new THREE.SphereGeometry(6.1, 24, 4, 0, Math.PI * 2, 0, 0.35).rotateX(-Math.PI / 2).scale(1, 1, 2.6), STEEL, M);
      if (rich) for (let z = -12; z <= 12; z += 3) body.add(new THREE.TorusGeometry(6.02 * Math.sqrt(1 - (z / 15.6) ** 2), 0.05, 4, 32).translate(0, 0, z), STEEL, M);
      const fin = new THREE.Shape([[9, 3.5], [15, 7.5], [16.5, 7.5], [15, 1]].map(([x, y]) => new THREE.Vector2(x, y)));
      for (let k = 0; k < 4; k++) {
        const turn = (k * Math.PI) / 2 + Math.PI / 4;
        body.use('cloth').add(new THREE.ExtrudeGeometry(fin, { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15).rotateY(-Math.PI / 2).rotateZ(turn), tint, M);
        for (const y of [4.5, 6]) body.use('alu').add(new THREE.BoxGeometry(0.5, 0.15, 15.8 - (9 + (y - 3.5) * 1.5)).translate(0, y, (15.8 + 9 + (y - 3.5) * 1.5) / 2).rotateZ(turn), STEEL, M);
      }
      body.use('metal');
      body.add(new THREE.CapsuleGeometry(1, 3.5, 4, 12).rotateX(Math.PI / 2).translate(0, -6.3, -1), DARK, M);
      for (const x of [-0.98, 0.98]) glow.add(new THREE.BoxGeometry(0.1, 0.4, 3.2).translate(x, -6.2, -1), 0x8a6a40, M);
      for (let z = -2.6; z <= 0.61; z += 0.8) body.add(new THREE.BoxGeometry(2.2, 0.5, 0.12).translate(0, -6.2, z), DARK, M);
      for (const x of [-2.4, 2.4]) { body.add(new THREE.CylinderGeometry(0.5, 0.4, 1.8, 10).rotateX(Math.PI / 2).translate(x, -6, 2), STEEL, M); body.add(new THREE.TorusGeometry(0.9, 0.12, 5, 16).translate(x, -6, 3), DARK, M); body.add(new THREE.BoxGeometry(2.4, 0.2, 0.6).translate(x / 2, -6, 2), DARK, M); }
      glow.add(new THREE.TorusGeometry(6.2, 0.22, 6, 40), col, M);
      glow.add(new THREE.TorusGeometry(5.1, 0.22, 6, 40).translate(0, 0, -8.5), col, M);
    }
  }

  // Finish avenue: a run of lit arches closing on the line. `quay-finish-arches` holds them apart; their footings stay reserved.
  const all = { body, glow, lights };
  const arches = archesOf(ctx.params?.raw.get('it.quay-finish-arches'));
  const held = { body: new Batch(), glow: new Batch(), lights: [] as LocalLightDesc[] };
  {
    const body = arches ? held.body : all.body, glow = arches ? held.glow : all.glow, lights = arches ? held.lights : all.lights;
    for (let i = 0; i < 5; i++) {
      const s = d.finishS - 62 + i * 12, w = hwAt(s) + 1.2, h = 11 + i * 0.8;
      body.foot = P(s, 0).y;
      const pts: V[] = [];
      const N = rich ? 32 : 20;
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * Math.PI, x = Math.cos(a), y = Math.sin(a);
        pts.push(P(s, w * Math.sign(x) * Math.abs(x) ** 0.6, h * y ** 0.8 - 0.2));
      }
      const fwd = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize();
      // A pair of flanged ribs braced together, so each arch has depth along the road.
      for (const k of [-0.45, 0.45]) {
        const rib = pts.map((p) => p.clone().addScaledVector(fwd, k));
        body.use('metal').member(rib, rich ? girder(0.6, 1.1) : slab(0.5, 1.1), fwd, 0.24, 0.24, vary(WHITE));
      }
      body.use('galv');
      for (let k = 1; k < N; k += rich ? 2 : 2) {
        body.rod(pts[k].clone().addScaledVector(fwd, -0.45), pts[k].clone().addScaledVector(fwd, 0.45), 0.06, 0.06, STEEL, 4);
        if (k + 2 < N) body.rod(pts[k].clone().addScaledVector(fwd, -0.45), pts[k + 2].clone().addScaledVector(fwd, 0.45), 0.04, 0.04, STEEL, 3);
      }
      body.use('iron').member(Batch.under(pts, 0.24, 0.24, 2, N - 2, 0.6), lite(1.4, 0.6), fwd, 0.16, 0.16, DARK);
      for (const e of [pts[0], pts[N]]) { body.base(up(e, 0.5), 1.1, 1.6, 1.8, yawAt(s), rich); feet.push([e.x, e.z, 1.2]); }
      const col = i % 2 ? BLUE : GOLD;
      glow.sweep(Batch.under(pts, 0.24, 0.24, 2, N - 2, 1.05), 0.11, 0.11, col, 5);
      if (i % 2 === 0) lights.push({ position: P(s, 0, h - 2), preset: 'neon', color: col, range: 18 });
    }
  }

  // Meadow lighting trusses, after the cable-stayed light gantries of the city circuit.
  // These stand in the lookdev-owned stretch, which reserves their footings.
  const A = d.paths[0].anchors;
  for (const off of A['hair-b'] !== undefined ? (rich ? [55, 120] : [55]) : []) {
    const s = A['hair-b'] + off, w = hwAt(s) + 2.6, H = 11, yaw = yawAt(s);
    const fwd = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize();
    body.foot = P(s, 0).y;
    for (const sg of [-1, 1]) {
      const foot = G(s, sg * w);
      feet.push([foot.x, foot.z, 1.5]);
      body.plinth(up(foot, 0.5), 1.6, 1.4, 1.6, yaw);
      body.use('galv').rod(up(foot, 1.2), up(foot, H + 3), 0.28, 0.2, STEEL, seg, true);
      body.rod(up(foot, H + 2.8), P(s, sg * w * 0.45, H + 0.3), 0.03, 0.03, DARK, 3);
      body.rod(up(foot, H + 2.8), G(s, sg * (w + 5)), 0.03, 0.03, DARK, 3);
      body.plinth(G(s, sg * (w + 5), 0.2), 0.8, 0.6, 0.8, yaw);
      body.use('metal').box(up(foot, 2), 0.7, 0.9, 0.7, yaw, 0x8d8f8c);
    }
    body.use('galv');
    const chord = (u: number, k: number) => P(s, -w + 2 * w * u, H + (k > 1 ? 0.5 : 0)).addScaledVector(fwd, k === 0 ? -0.3 : k === 1 ? 0.3 : 0);
    for (let k = 0; k < 3; k++) body.rod(chord(0, k), chord(1, k), 0.05, 0.05, STEEL, 5);
    const n = rich ? 40 : 24;
    for (let i = 0; i < n; i++) for (const k of [0, 1]) body.rod(chord(i / n, i % 2 ? 2 : k), chord((i + 1) / n, i % 2 ? k : 2), 0.025, 0.025, STEEL, 3);
    body.use('metal');
    for (let i = 1; i < 10; i++) {
      const c = up(chord(i / 10, 2), -0.85);
      body.box(c, 0.6, 0.3, 0.45, yaw, DARK);
      glow.box(up(c, -0.16), 0.5, 0.03, 0.35, yaw, 0xfff0d8, 1, 0);
    }
    if (rich) lights.push({ position: P(s, 0, H - 1.5), preset: 'flood', color: 0xfff0d8, range: 26 });
  }

  // Sturdier paired trusses beyond that stretch, after the light gantries of the city circuit (commons-142001516).
  // They span the main path and the Meadow Line beside it.
  const cut = d.paths.find((p) => p.id === 'meadow-cut');
  for (const off of A['cross-b'] !== undefined ? [80, 106] : []) {
    const s = A['cross-b'] + off, H = 10.5, yaw = yawAt(s), m = t.sampleAt(0, s);
    let right = hwAt(s);
    for (const q of cut?.samples ?? []) {
      const dx = q.pos.x - m.pos.x, dz = q.pos.z - m.pos.z;
      if (Math.abs(dx * m.tangent.x + dz * m.tangent.z) < 3) right = Math.max(right, -(dx * m.left.x + dz * m.left.z) + q.halfWidth);
    }
    const oL = hwAt(s) + 2.6, oR = -right - 2.6, mid = (oL + oR) / 2, w = (oL - oR) / 2;
    const fwd = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize();
    body.foot = P(s, 0).y;
    for (const sg of [-1, 1]) {
      const o = mid + sg * w, foot = G(s, o);
      feet.push([foot.x, foot.z, 1.5]);
      body.base(up(foot, 0.4), 1.8, 1.2, 1.8, yaw, rich);
      body.use('galv').rod(up(foot, 1.2), up(foot, 1.3), 0.55, 0.55, STEEL, seg, true);
      body.rod(up(foot, 1.2), up(foot, H + 3.2), 0.34, 0.24, STEEL, seg, true);
      // Gussets at the foot and splice flanges up the post.
      for (let k = 0; k < 4; k++) body.box(up(foot, 1.6).add(v(Math.cos(k * 1.5708 + 0.785) * 0.4, 0, Math.sin(k * 1.5708 + 0.785) * 0.4)), 0.2, 0.6, 0.05, -(k * 1.5708 + 0.785), STEEL, 0.6, 0);
      for (const h of [4.5, 8, H + 2.9]) { const r = 0.34 - (0.1 * h) / (H + 2) + 0.07; body.rod(up(foot, h), up(foot, h + 0.12), r, r, STEEL, seg, true); }
      // Stays run only inward, from the post head to the span.
      for (const k of rich ? [0.55, 0.2] : [0.45]) {
        const a = up(foot, H + 3), b = P(s, mid + sg * w * k, H + 1);
        body.rod(a, b, 0.04, 0.04, DARK, 3);
        body.rod(a.clone().lerp(b, 0.85), a.clone().lerp(b, 0.92), 0.08, 0.08, STEEL, 5);
      }
      body.use('metal').box(P(s, o, H + 0.5), 1.0, 1.4, 1.3, yaw, 0x77797a);
      body.use('iron').box(P(s, o, H + 1.25), 1.15, 0.1, 1.45, yaw, DARK, 0.8, 0);
      // Knee brace under the span.
      body.use('galv').rod(P(s, o, H - 1.8), P(s, o - sg * 2, H), 0.09, 0.09, STEEL, 5);
      // Switch cabinet with a door, a rain hood and a conduit up the post.
      const cab = up(foot, 2).addScaledVector(fwd, -0.6);
      body.use('metal').box(cab, 0.8, 1.1, 0.45, yaw, 0x8d8f8c);
      body.use('iron').box(up(cab, 0.6), 0.95, 0.08, 0.6, yaw, DARK, 0.8, 0);
      body.use('metal').box(cab.clone().addScaledVector(fwd, -0.24), 0.66, 0.94, 0.04, yaw, 0x9a9c98, 0.8, 0);
      body.use('louvre').box(up(cab, 0.25).addScaledVector(fwd, -0.27), 0.4, 0.2, 0.03, yaw, 0x55585a, 1, 0);
      body.use('iron').rod(up(cab, 0.6).addScaledVector(fwd, 0.15), up(foot, H - 0.2).addScaledVector(fwd, -0.36), 0.04, 0.04, DARK, 4);
    }
    body.use('galv');
    // Box truss: four chords laced on all faces.
    const chord = (u: number, k: number) => P(s, oR + 2 * w * u, H + (k > 1 ? 1 : 0)).addScaledVector(fwd, k % 2 ? 0.5 : -0.5);
    for (let k = 0; k < 4; k++) body.rod(chord(0, k), chord(1, k), 0.075, 0.075, STEEL, rich ? 6 : 4);
    const n = rich ? 40 : 22;
    for (let i = 0; i < n; i++) for (const k of [0, 1]) body.rod(chord(i / n, i % 2 ? k + 2 : k), chord((i + 1) / n, i % 2 ? k : k + 2), 0.035, 0.035, STEEL, 3);
    for (let i = 0; i < n; i += rich ? 1 : 2) {
      const j = Math.min(n, i + (rich ? 1 : 2));
      body.rod(chord(i / n, 0), chord(j / n, 1), 0.03, 0.03, STEEL, 3);
      if (rich) body.rod(chord(i / n, 3), chord(j / n, 2), 0.03, 0.03, STEEL, 3);
    }
    // Cable tray along the lower chords.
    body.use('iron').member([up(chord(0.02, 0), 0.12).addScaledVector(fwd, 0.5), up(chord(0.98, 0), 0.12).addScaledVector(fwd, 0.5)], beam(3, 0.5), fwd, 0.1, 0.1, DARK);
    body.use('metal');
    for (let i = 1; i < 12; i++) {
      const c = up(chord(i / 12, 0), -0.45).addScaledVector(fwd, 0.5);
      body.rod(up(c, 0.1), up(c, 0.55), 0.04, 0.04, DARK, 3);
      // Lamp housing with a visor around the lens.
      body.box(c, 0.8, 0.3, 0.6, yaw, DARK, 0.75, rich ? undefined : 0);
      for (const k of [-1, 1]) body.box(up(c, -0.2).addScaledVector(fwd, k * 0.29), 0.8, 0.14, 0.03, yaw, DARK, 1, 0);
      glow.box(up(c, -0.16), 0.68, 0.03, 0.5, yaw, 0xfff0d8, 1, 0);
    }
    if (rich && off === 80) lights.push({ position: P(s + 13, mid, H - 1.5), preset: 'flood', color: 0xfff0d8, range: 30 });
  }

  const tris = body.tris + glow.tris;
  const surf = surfMaterial(rich);
  root.add(body.mesh(surf, ctx.quality.shadows));
  const glowMat = glowMaterial();
  root.add(glow.mesh(glowMat, false));
  const release = addLights(lights);
  const unmount = arches ? mountArches(arches, t, root, { surf, glow: glowMat, shadows: ctx.quality.shadows, rich }, { body: held.body, glow: held.glow, light: () => addLights(held.lights) }) : null;

  let trail: THREE.InstancedMesh | null = null, flare = 0, chosen = '';
  const tmp = new THREE.Color();
  if (arrows.length) {
    trail = new THREE.InstancedMesh(chevron(), glowMat, arrows.length);
    arrows.forEach((a, i) => { trail!.setMatrixAt(i, a.m); trail!.setColorAt(i, a.c); });
    trail.computeBoundingSphere();
    trail.userData.reflection = false; trail.userData.noReflection = true;
    root.add(trail);
    race.onType('track:ring', (e) => { if (e.kart === race.focus) flare = 1; });
    race.onType('skyline:route', (e) => { if (e.kart === race.focus) chosen = e.route; });
  }
  return {
    object: root, triangles: tris, glow: glowMat, surf, feet,
    update(f) {
      if (!trail) return;
      flare = Math.max(0, flare - f.dt * 1.5);
      const picked = arrows.some((a) => a.route === chosen);
      for (let i = 0; i < arrows.length; i++) {
        const a = arrows[i], w = 0.5 + 0.5 * Math.sin(f.time * 6 - a.phase * 0.9);
        const k = picked && a.route !== chosen ? 0.3 : 0.55 + 0.7 * w * w + flare * 0.6;
        trail.setColorAt(i, tmp.copy(a.c).multiplyScalar(k));
      }
      trail.instanceColor!.needsUpdate = true;
    },
    dispose() { unmount?.(); release(); disposeObject(root); },
  };
}
