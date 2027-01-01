import * as THREE from 'three';
import type { Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';
import { buildMarkers } from './markers';
import { add, Batch, fp, frame, IDENT, mul, rgb, rng, up, v3, type RGB } from './geom';
import { BARRIER_W, CONCRETE, LEDGE_W, nearFreeWall, wallLift, type RoadOut } from './road';
import { signFace, type Signs } from './signs';
import { at, headingAt, hLeft, outer, type Occupancy, type Track } from './track';

const STEEL = rgb(0x5d6369);
const GALV = rgb(0x8d9296);
const DARK = rgb(0x2b2f33);
const ORANGE = rgb(0xc8641e);
const CREAM = rgb(0xc9c3b5);

export interface Placement { x: number; y: number; z: number; h: number; sx: number; sy: number; r: number; c: RGB }

export class Instances {
  list: Placement[] = [];
  constructor(readonly name: string, readonly geom: Batch, readonly mat: THREE.Material, readonly cast = true, readonly range = 450) {}
}

function post(): Batch {
  const b = new Batch(['aA']);
  b.cur.aA = [0, 0.5, 0, 0];
  b.box(IDENT, -0.15, 0, -0.08, 0.15, 1.8, 0.08, CREAM, 0.6, true);
  b.box(IDENT, -0.16, 1.8, -0.09, 0.16, 3.0, 0.09, ORANGE);
  return b;
}
function flagPole(): Batch {
  const b = new Batch(['aA']);
  b.cur.aA = [0, 0.4, 0.6, 0];
  b.cyl(v3(0, 0, 0), 0.07, 0.045, 6.5, GALV, 6);
  
  return b;
}
function flagCloth(): Batch {
  const b = new Batch();
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const g = Math.floor(i / 2) % 2 ? 0.75 : 1;
    b.vert(v3(0.06 + u * 2.2, 4.9, 0), v3(0, 0, 1), [g, g, g], u, 0);
    b.vert(v3(0.06 + u * 2.2, 6.35, 0), v3(0, 0, 1), [g, g, g], u, 1);
    if (i) { const k = i * 2 - 2; b.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
  }
  return b;
}
function lamp(): Batch {
  // arm reaches towards local -X (the road side)
  const b = new Batch(['aA']);
  b.cur.aA = [0, 0.45, 0.5, 0];
  b.cyl(v3(0, 0, 0), 0.16, 0.09, 10, GALV, 6, 0.6, false);
  b.tube(v3(0, 9.6, 0), v3(-0.9, 10.2, 0), 0.07, 0.07, GALV, 6);
  b.box(IDENT, -1.5, 10.1, -0.22, -0.7, 10.28, 0.22, DARK);
  b.cur.aA = [0, 0.3, 0, 0.6];
  b.box(IDENT, -1.45, 10.07, -0.17, -0.8, 10.1, 0.17, rgb(0xe0c090));
  b.cur.aA = [0, 0.6, 0, 0];
  b.cyl(v3(0, 0, 0), 0.24, 0.24, 1.2, ORANGE, 8, 0.7);
  return b;
}
function pylon(): Batch {
  // tall striped marker mast, unit 12 m, used in rows over the water
  const b = new Batch(['aA']);
  b.cur.aA = [0, 0.55, 0.2, 0];
  for (let i = 0; i < 4; i++) b.cyl(v3(0, i * 3, 0), 0.45 - i * 0.075, 0.375 - i * 0.075, 3, i % 2 ? CREAM : ORANGE, 6, 0.9, i === 3);
  b.cyl(v3(0, -0.6, 0), 1.1, 1.0, 0.6, CONCRETE, 10);
  return b;
}
function foliage(b: Batch, c: Vec3, rx: number, ry: number, col: RGB, R: () => number, detail = 1): void {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const seed = R() * 10;
  const i0 = b.count;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.22 * Math.sin(x * 5 + seed) * Math.sin(z * 4 + y * 3 + seed * 2);
    const shade = 0.55 + 0.55 * (y * 0.5 + 0.5);
    b.vert(v3(c.x + x * rx * k, c.y + y * ry * k, c.z + z * rx * k), v3(x * 0.7, y * 0.6 + 0.6, z * 0.7), mul(col, shade));
  }
  for (let i = 0; i < p.count; i += 3) b.tri(i0 + i, i0 + i + 1, i0 + i + 2);
  g.dispose();
}
function tree(): Batch {
  // broad tropical rain tree
  const b = new Batch();
  const R = rng(7);
  const bark = rgb(0x5a4a3c);
  b.tube(v3(0, -0.5, 0), v3(0.2, 3.2, 0), 0.45, 0.32, bark, 7, 0.6);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const d = i === 0 ? 0 : 1.8 + R() * 1.6;
    const c = v3(Math.cos(a) * d, 5.4 + R() * 1.4 - d * 0.2, Math.sin(a) * d);
    if (i && i < 4) b.tube(v3(0.2, 3, 0), up(c, -0.4), 0.2, 0.08, bark, 4);
    const g = 0.8 + R() * 0.4;
    foliage(b, c, 2.2 + R() * 0.8, 1.3 + R() * 0.5, rgb(0x3d5a26, g), R, 1);
  }
  for (let i = 0; i < 5; i++) {
    const a = R() * 6.28, d = 1 + R() * 3.2;
    foliage(b, v3(Math.cos(a) * d, 5.6 + R() * 2 - d * 0.3, Math.sin(a) * d), 1.1, 0.8, rgb(0x4c6a2c, 0.8 + R() * 0.5), R, 0);
  }
  return b;
}
function palm(): Batch {
  const b = new Batch();
  const R = rng(21);
  const bark = rgb(0x7a6a58);
  const pt = (t: number) => v3(t * t * 1.4, t * 8, 0);
  for (let i = 0; i < 3; i++) b.tube(pt(i / 3), pt((i + 1) / 3), 0.26 - i * 0.03, 0.23 - i * 0.03, mul(bark, i % 2 ? 0.9 : 1.05), 5);
  const top = pt(1);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.28 + R() * 0.3;
    const lift = 0.6 + R() * 1.0;
    const dir = v3(Math.cos(a), 0, Math.sin(a)), sd = v3(-dir.z, 0, dir.x);
    const P = (t: number) => up(add(top, dir, t * 3.6), lift * Math.sin(t * 2.4) - t * t * 1.6);
    const col = rgb(0x4a6628, 0.8 + R() * 0.4);
    for (let k = 0; k < 5; k++) {
      const t0 = k / 5, t1 = (k + 1) / 5;
      const w0 = Math.sin(Math.PI * (t0 * 0.9 + 0.1)) * 0.55, w1 = Math.sin(Math.PI * (t1 * 0.9 + 0.1)) * 0.55 + 0.02;
      for (const s of [1, -1]) b.quad(P(t0), P(t1), up(add(P(t1), sd, s * w1), -0.25), up(add(P(t0), sd, s * w0), -0.25), col);
    }
  }
  return b;
}

export function flagMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float ph = 0.0;
      #ifdef USE_INSTANCING
      ph = instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2;
      #endif
      float w = sin(uTime * 7.0 - uv.x * 5.0 + ph + uv.y);
      transformed.z += w * 0.28 * uv.x;
      transformed.y += sin(uTime * 5.0 - uv.x * 4.0 + ph) * 0.06 * uv.x - uv.x * 0.1;`);
  };
  return m;
}

export function leafMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLeaf;
      float lh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float ln(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(lh(i),lh(i+vec3(1,0,0)),f.x),mix(lh(i+vec3(0,1,0)),lh(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(lh(i+vec3(0,0,1)),lh(i+vec3(1,0,1)),f.x),mix(lh(i+vec3(0,1,1)),lh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float leafy = step(diffuseColor.r * 0.9, diffuseColor.g) ;
        float nz = ln(vLeaf * 4.5);
        float fade = 1.0 - smoothstep(60.0, 160.0, length(vViewPosition));
        diffuseColor.rgb *= mix(1.0, 0.6 + 0.9 * nz, leafy * (0.4 + 0.6 * fade));`);
  };
  return m;
}

export interface PropCtx {
  layout: GreyboxLayout;
  tracks: Track[];
  occ: Occupancy;
  road: RoadOut;
  solid: Batch;
  signs: Batch;
  atlas: Signs;
  startS: number;
  over: Batch;
}

function inPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function buildProps(c: PropCtx, structMat: THREE.Material, time: { value: number }): Instances[] {
  const { layout, tracks, occ, road, solid, signs, atlas } = c;
  const base = layout.baseY;
  const R = rng(4242);
  const used: { x: number; z: number; r: number }[] = [];
  const leaf = leafMaterial();
  const inst = {
    post: new Instances('posts', post(), structMat, false, 300),
    pole: new Instances('flagpoles', flagPole(), structMat, false, 400),
    flag: new Instances('flags', flagCloth(), flagMaterial(time), false, 400),
    lamp: new Instances('lamps', lamp(), structMat, true, 600),
    pylon: new Instances('pylons', pylon(), structMat, false, 700),
    tree: new Instances('trees', tree(), leaf, true, 450),
    palm: new Instances('palms', palm(), leaf, false, 550),
  };

  const free = (x: number, z: number, r: number, y0: number, y1: number) =>
    !occ.blocked(x, z, r + 0.3, y0, y1) && !nearFreeWall(layout, v3(x, y0, z), r + 1, true) &&
    !used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r + r) &&
    !layout.water.some((w) => Math.abs(w.y - y0) < 30 && inPoly(x, z, w.outline));

  const liftF = wallLift(layout);
  const S = (rough = 0.6, metal = 0, emis = 0, joints = 0) => { solid.cur.aA = [joints, rough, metal, emis]; };

  /** Finds a footing `gap` metres outside the edge; builds a pile when off the ledge. */
  const footing = (t: Track, s: number, sd: number, gap: number, r: number, h: number, allowPile: boolean, build = true): { p: Vec3; smp: RoadSample; pile: boolean } | null => {
    const [i] = t.find(t.sWrap(s));
    if (!t.solid(i)) return null;
    const smp = t.sample(s);
    const e = at(smp, sd * outer(smp, sd));
    const l = hLeft(smp);
    const onLedge = road.ledge[t.index][i][sd > 0 ? 1 : 0] && gap + r * 0.5 <= LEDGE_W;
    if (!onLedge && !allowPile) return null;
    const g = onLedge ? BARRIER_W + gap : Math.max(gap + r, 3.5 + r) + (t.wall(i, sd) ? BARRIER_W + LEDGE_W : 0);
    const p = add(e, onLedge ? smp.left : l, sd * g);
    p.y -= 0.04;
    const y0 = onLedge ? p.y : base;
    if (!free(p.x, p.z, r, y0, p.y + h)) return null;
    if (!onLedge && p.y - base > 60) return null;
    used.push({ x: p.x, z: p.z, r: Math.max(r, 0.5) });
    if (!onLedge && build && p.y > base) {
      S(0.7, 0.3);
      const pr = Math.min(0.6, Math.max(0.18, r * 0.4));
      solid.cyl(v3(p.x, base - 1, p.z), pr, pr, p.y - base + 1, STEEL, 6, 0.6);
      solid.box(frame(p, headingAt(smp)), -Math.max(0.5, r * 0.7), -0.2, -0.4, Math.max(0.5, r * 0.7), 0, 0.4, STEEL);
    }
    return { p, smp, pile: !onLedge };
  };
  const put = (I: Instances, p: Vec3, h: number, r: number, sx = 1, sy = sx, col: RGB = [1, 1, 1]) => I.list.push({ x: p.x, y: p.y, z: p.z, h, sx, sy, r, c: col });

  const main = tracks[0];
  // ---------------- start gantry
  if (main) {
    const s0 = main.sample(c.startS);
    const h = headingAt(s0);
    const f = frame(s0.pos, h);
    const wl = outer(s0, 1) + 1.6, wr = outer(s0, -1) + 1.6;
    const yL = at(s0, outer(s0, 1)).y, yR = at(s0, -outer(s0, -1)).y;
    const topY = Math.max(yL, yR, s0.pos.y) - s0.pos.y + 8;
    for (const sd of [1, -1]) {
      const x = sd > 0 ? -wl : wr;
      const fy = (sd > 0 ? yL : yR) - s0.pos.y;
      const w = fp(f, x, 0, 0);
      const lowBlocked = occ.blocked(w.x, w.z, 1.2, base, base + fy + s0.pos.y - base - 3);
      S(0.85, 0, 0, 1);
      solid.box(f, x - 1, lowBlocked ? fy - 1 : base - s0.pos.y - 1, -1.2, x + 1, fy + 0.6, 1.2, CONCRETE, 0.6);
      S(0.5, 0.6);
      for (const dx of [-0.5, 0.5]) for (const dz of [-0.6, 0.6]) solid.tube(fp(f, x + dx, fy, dz), fp(f, x + dx, topY + 2.2, dz), 0.14, 0.14, STEEL, 6);
      for (let y = fy + 0.6; y < topY + 1; y += 1.5) for (const dz of [-0.6, 0.6]) solid.tube(fp(f, x - 0.5, y, dz), fp(f, x + 0.5, y + 1.5, dz), 0.07, 0.07, STEEL, 4);
      used.push({ x: w.x, z: w.z, r: 3 });
    }
    S(0.5, 0.6);
    for (const y of [topY, topY + 2.2]) for (const dz of [-0.6, 0.6]) solid.tube(fp(f, -wl - 0.5, y, dz), fp(f, wr + 0.5, y, dz), 0.13, 0.13, STEEL, 6);
    const span = wl + wr, nB = Math.ceil(span / 2.2);
    for (let i = 0; i < nB; i++) {
      const xa = -wl + (span * i) / nB, xb = -wl + (span * (i + 1)) / nB;
      const ya = i % 2 ? topY : topY + 2.2;
      for (const dz of [-0.6, 0.6]) solid.tube(fp(f, xa, ya, dz), fp(f, xb, 2 * topY + 2.2 - ya, dz), 0.07, 0.07, STEEL, 4);
    }
    const bw = Math.min(span - 3, 20), cx = (wr - wl) / 2;
    S(0.6);
    solid.box(f, cx - bw / 2, topY - 0.15, -0.8, cx + bw / 2, topY + 2.35, 0.8, DARK);
    const tile = atlas.title(layout.name || 'Proving Ground');
    signFace(signs, f, cx, topY + 1.1, 0.83, bw, 2.5, tile);
    const back = frame(fp(f, cx, 0, 0), h + Math.PI);
    signFace(signs, back, 0, topY + 1.1, 0.83, bw, 2.5, tile);
    solid.box(f, cx - 4, topY - 1.6, 0, cx + 4, topY - 0.3, 0.6, DARK);
    S(0.3, 0, 1.4);
    for (let i = 0; i < 5; i++) solid.box(f, cx - 3.5 + i * 1.6, topY - 1.3, 0.6, cx - 2.9 + i * 1.6, topY - 0.6, 0.66, [0.1, 0.8, 0.3]);
    S();
  }

  buildMarkers({ ...c, reserve: (x, z, r) => used.push({ x, z, r }), isFree: (x, z) => !used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r) });
  S();

  // ---------------- signs along the main ribbon
  const board = (t: Track, s: number, sd: number, w: number, hgt: number, along = false) => {
    const F = footing(t, s, sd, along ? 0.8 : 1.4, along ? 0.6 : Math.min(w / 2, 0.9), liftF + hgt, true);
    if (!F) return null;
    const lift = F.pile ? 1.5 : liftF;
    // Corner chevrons run along the barrier; other boards face oncoming drivers, angled inwards.
    const h = headingAt(F.smp) + sd * (along ? 1.25 : Math.max(0.35, Math.acos(Math.min(1, 2.6 / w))));
    // re-check with the true half width
    const f = frame(F.p, h);
    for (const k of [-0.5, 0, 0.5]) {
      const q = fp(f, k * w, 0, 0);
      if (occ.blocked(q.x, q.z, 0.25, q.y, q.y + lift + hgt)) return null;
    }
    S(0.5, 0.5);
    for (const k of w > 1.6 ? [-0.35, 0.35] : [0]) solid.tube(fp(f, k * w, 0, -0.08), fp(f, k * w, lift + hgt * 0.8, -0.08), 0.07, 0.07, GALV, 5);
    if (w > 1.6 && F.pile) { solid.cur.aA = [0, 0.5, 0.5, 0]; solid.box(f, -w * 0.4, -0.15, -0.2, w * 0.4, 0, 0.1, STEEL); }
    S(0.6);
    solid.box(f, -w / 2, lift, -0.07, w / 2, lift + hgt, 0.05, DARK);
    return frame(up(f.o, lift + hgt / 2), h);
  };
  if (main) {
    const chev = atlas.chevron();
    const done: number[] = [];
    for (const cn of main.corners) {
      const s0 = main.sm[cn.i0].s;
      const len = main.delta(s0, main.sm[cn.i1].s) >= 0 ? main.delta(s0, main.sm[cn.i1].s) : main.delta(s0, main.sm[cn.i1].s) + main.L;
      const step = Math.max(9, Math.min(18, cn.radius * 0.4));
      const spacing = len > 400 ? step * 4 : step * 1.2;
      for (let d = 6; d <= len; d += spacing) {
        const n = cn.radius < 60 ? 3 : 2;
        const f = board(main, s0 + d, -cn.dir, n * 1.7, 1.7, true);
        if (!f) continue;
        const each = 1.7;
        for (let k = 0; k < n; k++) signFace(signs, f, (k - (n - 1) / 2) * each, 0, 0.07, each, 1.7, chev, cn.dir > 0);
      }
      if (cn.radius < 50) {
        [150, 100, 50].forEach((m, k) => {
          const s = s0 - m;
          if (s < 0 && !main.ribbon.closed) return;
          if (Math.abs(main.curv[main.find(main.sWrap(s))[0]]) > 1 / 120 || (main.delta(c.startS, s) > -60 && main.delta(c.startS, s) < 120)) return;
          if (done.some((o) => Math.abs(main.delta(o, s)) < 20)) return;
          done.push(s);
          const f = board(main, s, -cn.dir, 1.6, 1.6);
          if (f) signFace(signs, f, 0, 0, 0.07, 1.6, 1.6, atlas.brake(m, 3 - k));
        });
      }
    }
    // lap distance markers every 100 m
    const digs = atlas.digit();
    for (let s = 100; s < main.L - 20; s += 100) {
      const txt = String(s);
      const w = txt.length * 0.6 + 0.2;
      const f = board(main, s, 1, w, 1.1) ?? board(main, s + 6, -1, w, 1.1);
      if (!f) continue;
      [...txt].forEach((ch, k) => {
        const d = digs[+ch];
        const du = (d.u1 - d.u0) * 0.22;
        signFace(signs, f, (k - (txt.length - 1) / 2) * 0.6, 0, 0.07, 0.6, 1.0, { ...d, u0: d.u0 + du, u1: d.u1 - du });
      });
    }
  }

  // ---------------- structures near the start: grandstand and control tower, on their own platforms
  const platform = (t: Track, s: number, sd: number, depth: number, length: number, hgt: number) => {
    const [i] = t.find(t.sWrap(s));
    if (!t.solid(i)) return null;
    const smp = t.sample(s);
    const e = add(at(smp, sd * outer(smp, sd)), hLeft(smp), sd * (BARRIER_W + LEDGE_W + 2.5 + depth / 2));
    // local -X faces the road
    const f = frame(v3(e.x, e.y - 0.1, e.z), headingAt(smp) + (sd > 0 ? Math.PI : 0));
    for (let a = -depth / 2 + 2; a <= depth / 2 - 1.9; a += (depth - 4) / Math.ceil(depth / 5))
      for (let b = -length / 2 + 2; b <= length / 2 - 1.9; b += (length - 4) / Math.ceil(length / 5)) {
        const q = fp(f, a, 0, b);
        if (!free(q.x, q.z, 3, base, q.y + hgt)) return null;
      }
    const nC = Math.ceil(length / depth);
    for (let k = 0; k < nC; k++) {
      const q = fp(f, 0, 0, -length / 2 + (length * (k + 0.5)) / nC);
      used.push({ x: q.x, z: q.z, r: Math.max(depth, length / nC) * 0.6 });
    }
    const fy = base - f.o.y - 1;
    S(0.9, 0, 0, 1);
    if (-fy < 6) solid.box(f, -depth / 2, fy, -length / 2, depth / 2, 0, length / 2, CONCRETE, 0.6);
    else {
      solid.box(f, -depth / 2, -1.5, -length / 2, depth / 2, 0, length / 2, CONCRETE, 0.8);
      const nz = Math.max(2, Math.round(length / 12));
      for (let k = 0; k < nz; k++) for (const x of [-0.32, 0.32]) solid.cyl(fp(f, x * depth, fy, (k / (nz - 1) - 0.5) * (length - 5)), 1, 1, -fy - 1.4, CONCRETE, 8, 0.5, false);
    }
    S();
    return f;
  };
  const tryBoth = (t: Track, s: number, d: number, l: number, h: number, pref = 1) =>
    platform(t, s, pref, d, l, h) ?? platform(t, s, -pref, d, l, h);

  if (main) {
    // grandstand
    const g = tryBoth(main, c.startS - 25, 14, 44, 14, -1) ?? tryBoth(main, c.startS + 40, 14, 44, 14, -1);
    if (g) {
      S(0.85, 0, 0, 1);
      for (let k = 0; k < 8; k++) {
        S(0.9, 0, 0, 0.5);
        solid.box(g, -6 + k * 1.4, 0, -20, 6, 1 + k * 0.8, 20, CONCRETE);
        S(0.5);
        solid.box(g, -5.4 + k * 1.4, 1 + k * 0.8, -19.5, -5 + k * 1.4, 1.45 + k * 0.8, 19.5, k % 4 < 2 ? rgb(0x2c5a7a) : rgb(0xb0612c));
      }
      S(0.5, 0.5);
      for (let z = -20; z <= 20; z += 10) {
        solid.box(g, 6, 0, z - 0.25, 6.5, 12, z + 0.25, STEEL);
        solid.tube(fp(g, 6.2, 12, z), fp(g, -7, 13, z), 0.25, 0.15, STEEL, 6);
        solid.tube(fp(g, 6.2, 8, z), fp(g, 0, 12.4, z), 0.12, 0.12, STEEL, 4);
      }
      S(0.6);
      solid.box(g, -7.2, 12.9, -21, 7, 13.3, 21, CREAM, 0.8);
      const face = frame(fp(g, -6.1, 0, 0), Math.atan2(g.x.x, g.x.z) + Math.PI);
      for (let k = -4; k < 4; k++) signFace(signs, face, k * 4.8 + 2.4, 0.5, 0.05, 4.0 * 1, 1.0, atlas.banner(k + 4));
    }
    // control tower
    const tw = tryBoth(main, c.startS + 15, 12, 12, 24, 1) ?? tryBoth(main, c.startS + 60, 12, 12, 24, 1);
    if (tw) {
      S(0.9, 0, 0, 1);
      solid.box(tw, -3.5, 0, -3.5, 3.5, 16, 3.5, CONCRETE, 0.7);
      S(0.2, 0.7);
      solid.box(tw, -3.6, 2, -1, 3.6, 15, 1, rgb(0x34485a));
      solid.box(tw, -5, 16, -5, 5, 19.5, 5, rgb(0x3a5064));
      S(0.6);
      solid.box(tw, -5.4, 15.4, -5.4, 5.4, 16, 5.4, CREAM);
      solid.box(tw, -5.6, 19.5, -5.6, 5.6, 20.3, 5.6, CREAM);
      solid.box(tw, -5.65, 19.7, -5.65, 5.65, 20.1, 5.65, ORANGE);
      S(0.5, 0.6);
      solid.cyl(fp(tw, 1, 20, 1), 0.2, 0.07, 8, GALV, 6);
    }
  }

  // ---------------- mid-field: planted islands and service sheds
  const island = (t: Track, s: number, sd: number, rad: number, extra: number) => {
    const smp = t.sample(s);
    const e = at(smp, sd * outer(smp, sd));
    const p = add(e, hLeft(smp), sd * (rad * 1.3 + 10 + extra));
    if (!free(p.x, p.z, rad * 1.3 + 3, base, base + 20)) return;
    used.push({ x: p.x, z: p.z, r: rad * 1.2 });
    const H = 3 + (rad / 10) * R() * 3;
    const ph = R() * 10, rot = R() * 3, N = 20;
    const M = (a: number, f: number) => {
      const k = 1 + 0.15 * Math.sin(a * 2 + ph) + 0.1 * Math.sin(a * 3 + ph * 2);
      const u = Math.cos(a) * rad * k * f, v = Math.sin(a) * rad * 0.75 * k * f;
      const y = f > 1 ? -2 : f > 0.85 ? 0.8 : 1.5 + H * (1 - f * f);
      return v3(p.x + u * Math.cos(rot) - v * Math.sin(rot), base + y, p.z + u * Math.sin(rot) + v * Math.cos(rot));
    };
    S(1);
    const rings = [1.15, 0.95, 0.8, 0.5, 0.0];
    const cs = [rgb(0x6e675a), rgb(0x9a8c70), rgb(0x4a5a2c), rgb(0x38502a)];
    for (let r = 0; r < 4; r++) for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 6.2832, a1 = ((i + 1) / N) * 6.2832;
      solid.quadFace(M(a0, rings[r]), M(a1, rings[r]), M(a1, rings[r + 1]), M(a0, rings[r + 1]), mul(cs[r], 0.9 + 0.2 * R()), v3(0, 1, 0));
    }
    const n = Math.round(rad * 0.32);
    for (let k = 0; k < n; k++) {
      const f = 0.15 + R() * 0.62;
      const palms = f > 0.6;
      const sc = palms ? 1.2 + R() * 0.6 : 1.0 + R() * 0.6;
      put(palms ? inst.palm : inst.tree, up(M(R() * 6.28, Math.min(f, 0.75)), -0.3), R() * 6.28, 4, sc, sc * (0.9 + R() * 0.25), mul([1, 1, 0.95], 0.85 + R() * 0.3));
    }
  };
  if (main) {
    for (let s = 140, k = 0; s < main.L - 60; s += 340, k++) {
      const f = tryBoth(main, s, 12, 24, 12, k % 2 ? 1 : -1);
      if (!f) continue;
      S(0.7, 0.2, 0, 0.6);
      solid.box(f, -4.5, 0, -10, 5, 6, 10, CREAM, 0.7);
      S(0.2, 0.7);
      solid.box(f, -4.6, 2.2, -8.5, 5.1, 4.4, 8.5, rgb(0x30455a));
      S(0.5, 0.4);
      solid.box(f, -6, 6, -11, 5.8, 6.6, 11, k % 2 ? ORANGE : rgb(0x2c5a7a));
      solid.box(f, -4.7, 0, -7, -4.5, 2, -4, DARK);
      solid.box(f, -4.7, 0, 4, -4.5, 2, 7, DARK);
    }
    // Raised planter decks keep trees in the driver's eye line.
    for (let s = 180, k = 0; s < main.L - 40; s += 230, k++) {
      if (main.sample(s).pos.y - base < 6) break;
      const f = tryBoth(main, s, 16, 30, 14, k % 2 ? -1 : 1);
      if (!f) continue;
      S(0.9, 0, 0, 0.5);
      solid.box(f, -7.5, 0, -14.5, 7.5, 0.9, 14.5, CONCRETE, 0.8);
      S(1);
      solid.box(f, -7.1, 0.9, -14.1, 7.1, 0.95, 14.1, rgb(0x46602c));
      for (let q = 0; q < 4; q++) {
        const palmish = k % 2 === 1;
        const sc = palmish ? 1.0 + R() * 0.3 : 0.85 + R() * 0.2;
        put(palmish ? inst.palm : inst.tree, fp(f, (q % 2 ? 3 : 0) + 0.5, 0.95, -10 + q * 6.7), R() * 6.28, 3, sc, sc, mul([1, 1, 0.95], 0.85 + R() * 0.3));
      }
      S();
    }
    for (let s = 50, k = 0; s < main.L; s += 150, k++) island(main, s + R() * 40, k % 2 ? 1 : -1, 18 + R() * 16, 10 + R() * 60);
  }

  // ---------------- rhythmic near-field rows
  const cols = [rgb(0xc8641e), rgb(0x2c6a8a), rgb(0xc9c3b5), rgb(0xb03a2e)];
  for (const t of tracks) {
    for (const sd of [1, -1]) {
      for (let s = 3; s < t.L; s += 10) {
        if (t.index === 0 && Math.abs(t.delta(c.startS, s)) < 3) continue;
        const zone = Math.floor((s + (sd > 0 ? 60 : 0)) / 120) % 4;
        const k = Math.round(s / 10);
        const [i] = t.find(s);
        if (!t.solid(i)) continue;
        const onLedge = road.ledge[t.index][i][sd > 0 ? 1 : 0];
        if (onLedge) {
          if (k % 3 === 0 && zone !== 2) {
            const F = footing(t, s, sd, 1.5, 0.5, 11, false);
            if (F) put(inst.lamp, F.p, headingAt(F.smp) + (sd > 0 ? Math.PI : 0), 0.5);
          } else if (zone >= 2 && k % 2 === 0) {
            const F = footing(t, s, sd, 1.1, 0.4, 7, false);
            if (F) {
              const h = headingAt(F.smp) + (sd > 0 ? Math.PI + 0.5 : -0.5);
              put(inst.pole, F.p, h, 0.4);
              put(inst.flag, F.p, h, 0.4, 1, 1, cols[(k >> 1) % 4]);
            }
          } else {
            const F = footing(t, s, sd, 0.5, 0.25, 2, false);
            if (F) put(inst.post, F.p, headingAt(F.smp), 0.25);
          }
        } else if (t.index === 0 && k % 3 === 0) {
          // open edge: masts stand well clear so the drop stays legible
          const F = footing(t, s, sd, 14, 1.2, 8, true, false);
          if (F) put(inst.pylon, v3(F.p.x, base, F.p.z), 0, 1.2, 1.3, Math.max(10, F.p.y - base + 3) / 12);
        }
      }
      // a second, further row for parallax
      if (t.index === 0) for (let s = 10; s < t.L; s += 90) {
        const smp = t.sample(s);
        const p = add(at(smp, sd * outer(smp, sd)), hLeft(smp), sd * 26);
        if (!free(p.x, p.z, 1.5, base, p.y + 10) || occ.blocked(p.x, p.z, 8, base, p.y + 10)) continue;
        const h = Math.max(14, p.y - base + 10);
        used.push({ x: p.x, z: p.z, r: 2 });
        put(inst.pylon, v3(p.x, base, p.z), 0, 1.5, 1.6, h / 12);
      }
    }
  }
  return Object.values(inst);
}

/** One instanced draw whose contents are repacked to the props near the viewer. */
export class InstancedProps {
  readonly mesh: THREE.InstancedMesh;
  private mats: Float32Array;
  private cols: Float32Array;
  private n = 0;
  last = new THREE.Vector3(Infinity, 0, 0);

  constructor(readonly src: Instances) {
    const N = src.list.length;
    this.mats = new Float32Array(N * 16);
    this.cols = new Float32Array(N * 3);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    src.list.forEach((it, i) => {
      M.compose(p.set(it.x, it.y, it.z), q.setFromAxisAngle(Y, it.h), s.set(it.sx, it.sy, it.sx)).toArray(this.mats, i * 16);
      this.cols.set(it.c, i * 3);
    });
    this.mesh = new THREE.InstancedMesh(src.geom.build(), src.mat, N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = src.name;
    this.mesh.castShadow = src.cast;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.userData.footprints = src.list.map((it) => [it.x, it.y, it.z, it.r]);
    this.fill(null, 0);
  }

  cull(eye: THREE.Vector3, aboveGround: number): void {
    if (eye.distanceToSquared(this.last) < 400) return;
    this.last.copy(eye);
    // Overview cameras see everything.
    this.fill(aboveGround > 120 ? null : eye, this.src.range);
  }

  private fill(eye: THREE.Vector3 | null, r: number): void {
    const M = this.mesh.instanceMatrix.array as Float32Array, C = this.mesh.instanceColor!.array as Float32Array;
    this.n = 0;
    this.src.list.forEach((it, i) => {
      if (eye && (it.x - eye.x) ** 2 + (it.z - eye.z) ** 2 > r * r) return;
      M.set(this.mats.subarray(i * 16, i * 16 + 16), this.n * 16);
      C.set(this.cols.subarray(i * 3, i * 3 + 3), this.n * 3);
      this.n++;
    });
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
