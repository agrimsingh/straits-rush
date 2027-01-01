// Temporary race hardware for the grove: crowd barriers with printed banners, chevron boards, feather flags,
// gazebos and a truss arch, after photos of Singapore street events.
import * as THREE from 'three';
import { GAME_TITLE } from '../../../../core/brand';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { CrowdSpot } from '../../../crowds/api';
import type { Lamp } from '../../stretch/nature/field';
import { GLOW, Rng, UP, scale3, v3, type C3, type Mesh, type V } from '../../stretch/nature/mesh';
import { groundMaterial, type U } from '../../stretch/nature/shading';
import { beam, fixWinding, paint, panel } from './fittings';
import type { Site } from './plant';
import { MAT } from './shading';

const STEEL: C3 = [0.42, 0.43, 0.45], DARK: C3 = [0.05, 0.05, 0.055], CANVAS: C3 = [0.6, 0.6, 0.58];
const up = (o: V, h: number) => v3(o.x, o.y + h, o.z);

/** Runs of crowd barrier: [s0, s1, side, rows]. */
export const PENS: [number, number, number, number][] = [
  [526, 542, 1, 2], [526, 542, -1, 2], [554, 573, 1, 2], [556, 576, -1, 2], [583, 602, 1, 3], [584, 604, -1, 2], [607, 622, 1, 2], [610, 626, -1, 2],
  [636, 660, -1, 2], [650, 673, 1, 2], [676, 714, 1, 3], [680, 739, -1, 3],
  [744, 768, 1, 2], [774, 792, -1, 3], [800, 816, -1, 2],
];
/** Chevron boards on the outside of bends: [s, side]. */
export const BOARDS: [number, number][] = [[578, 1], [664, -1], [676, -1], [744, -1], [758, -1], [770, -1], [796, 1]];
export const ARCH = 548;
const PEN_OUT = 1.0;

/** True where event hardware or its spectators stand. */
export function eventGround(s: number, side: number, d: number) {
  if (Math.abs(s - ARCH) < 2.5 && d < 3) return true;
  if (d < 8 && PENS.some(([a, b, k, rows]) => k === side && s > a - 1.5 && s < b + 1.5 && d < 3 + rows)) return true;
  return d < 3.5 && BOARDS.some(([a, k]) => k === side && Math.abs(s - a) < 2.5);
}

type Art = 'chevL' | 'chevR' | 'ban0' | 'ban1' | 'ban2' | 'ban3' | 'arch' | 'ticket';
const ART: Record<Art, [number, number, number, number]> = {
  chevL: [0, 0, 512, 192], chevR: [512, 0, 512, 192],
  ban0: [0, 192, 512, 128], ban1: [512, 192, 512, 128], ban2: [0, 320, 512, 128], ban3: [512, 320, 512, 128],
  arch: [0, 448, 1024, 64], ticket: [0, 512, 1024, 128],
};
const AH = 640;

/** Printed faces, drawn once into a small atlas and lit like the rest of the scene. */
export class Prints {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = [];
  /** A sheet bowed by `sag` metres along its normal. */
  face(k: Art, bl: V, br: V, tr: V, tl: V, sag = 0, turned = false) {
    const [x, y, w, h] = ART[k], u0 = (x + 2) / 1024, u1 = (x + w - 2) / 1024, v0 = 1 - (y + h - 2) / AH, v1 = 1 - (y + 2) / AH, b = this.pos.length / 3;
    const n = br.clone().sub(bl).cross(tl.clone().sub(bl)).normalize(), C = sag ? 6 : 1, Rw = sag ? 2 : 1;
    for (let j = 0; j <= Rw; j++) for (let i = 0; i <= C; i++) {
      const s = i / C, t = j / Rw, bow = Math.sin(s * Math.PI) * (0.4 + 0.6 * Math.sin(t * Math.PI));
      const p = bl.clone().lerp(br, s).lerp(tl.clone().lerp(tr, s), t).addScaledVector(n, sag * bow);
      const q = n.clone().addScaledVector(br.clone().sub(bl).normalize(), -sag * 3 * Math.cos(s * Math.PI)).normalize();
      this.pos.push(p.x, p.y, p.z); this.nor.push(q.x, q.y, q.z);
      const [a, c] = turned ? [t, 1 - s] : [s, t];
      this.uv.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * c);
    }
    for (let j = 0; j < Rw; j++) for (let i = 0; i < C; i++) { const a = b + j * (C + 1) + i, d = a + C + 1; this.idx.push(a, a + 1, d + 1, a, d + 1, d); }
  }
  build(u: U) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = AH;
    const g = cv.getContext('2d')!;
    const box = (k: Art, bg: string, fn: (w: number, h: number) => void) => {
      const [x, y, w, h] = ART[k]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, w, h); fn(w, h);
      // Hem and eyelets.
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 8; g.strokeRect(0, 0, w, h);
      g.fillStyle = 'rgba(220,220,220,0.8)'; for (let i = 12; i < w; i += 122) for (const e of [9, h - 9]) { g.beginPath(); g.arc(i, e, 3, 0, 6.3); g.fill(); }
      g.restore();
    };
    const text = (s: string, x: number, y: number, px: number, col: string, max: number) => { g.fillStyle = col; g.font = `bold ${px}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
    for (const [k, sg] of [['chevL', -1], ['chevR', 1]] as const) box(k, '#b3261e', (w, h) => {
      g.fillStyle = '#f4f1ea';
      for (let i = 0; i < 3; i++) {
        const c = w / 2 + (i - 1) * 150, X = (o: number) => c + o * sg;
        g.beginPath(); g.moveTo(X(-50), 22); g.lineTo(X(0), 22); g.lineTo(X(55), h / 2); g.lineTo(X(0), h - 22); g.lineTo(X(-50), h - 22); g.lineTo(X(5), h / 2); g.closePath(); g.fill();
      }
    });
    const title = GAME_TITLE.toUpperCase();
    box('ban0', '#1d3b34', (w, h) => { g.fillStyle = '#e8b33a'; g.fillRect(0, h - 16, w, 16); text(title, w / 2, h / 2 - 6, 58, '#f4f1ea', w - 50); });
    box('ban1', '#dcd8cf', (w, h) => { g.fillStyle = '#7a2f6b'; g.fillRect(0, 0, 22, h); g.fillRect(w - 22, 0, 22, h); text('CANOPY AFTERGLOW', w / 2, h / 2, 44, '#2a2a30', w - 80); });
    box('ban2', '#5b2a5e', (w, h) => { g.fillStyle = '#f0a04b'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(50 + i * 26, h / 2, 10, 0, 6.3); g.fill(); } text('NIGHT RACE', w / 2 + 40, h / 2, 56, '#f4f1ea', w - 180); });
    box('ban3', '#a3302a', (w, h) => { g.fillStyle = '#f4f1ea'; g.beginPath(); g.moveTo(40, 90); g.lineTo(80, 38); g.lineTo(120, 90); g.fill(); text('GARDEN GRAND PRIX', w / 2 + 40, h / 2, 46, '#f4f1ea', w - 170); });
    box('arch', '#1d3b34', (w, h) => { g.fillStyle = '#e8b33a'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); text(`${title}  ·  CANOPY AFTERGLOW`, w / 2, h / 2 + 2, 40, '#f4f1ea', w - 80); });
    box('ticket', '#2a2a2e', (w, h) => text('TICKETING COUNTER', w / 2, h / 2, 84, '#e8e6e0', w - 60));
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx); geo.computeBoundingSphere();
    const mat = groundMaterial('grove-prints', u, true, 'varying vec2 vP;', 'vP = uv;', 'varying vec2 vP; uniform sampler2D gPrint;', `
nAlb = texture2D(gPrint, vP).rgb * 0.75 * (0.88 + 0.2 * nNoise(vW.xz * 1.3 + vW.y));
nRough = 0.6; nLampK = 1.6;`);
    extendMaterial(mat, {
      id: 'grove-prints-x', uniforms: { gPrint: { value: tex } },
      // A little fill keeps the cues readable between lamps.
      apply(s) { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += nAlb * 0.22 * nFill.w;'); },
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'grove-prints'; mesh.matrixAutoUpdate = false; mesh.userData.noReflection = true; mesh.receiveShadow = true;
    return { mesh, dispose() { geo.dispose(); mat.dispose(); tex.dispose(); } };
  }
}

/** Feather flag: cloth rippling off a sleeved pole, printed in two colours, on a weighted base. */
function flag(m: Mesh, o: V, dir: V, c: C3, c2: C3, ph: number) {
  const n = v3(-dir.z, 0, dir.x), H = 3.6, N = 10, M = 3;
  const spine = (t: number) => o.clone().addScaledVector(UP, 0.7 + t * (H - 0.7)).addScaledVector(dir, 0.5 * Math.max(0, t - 0.6) ** 2 * 6);
  paint(m, DARK, MAT.rubber); m.tube([up(o, -0.1), up(o, 0.08), up(o, 0.14), up(o, 0.15)], [0.3, 0.28, 0.12, 0.01], 8);
  paint(m, STEEL, MAT.metal); m.tube([o, spine(0), spine(0.6), spine(0.85), spine(1)], [0.025, 0.022, 0.02, 0.016, 0.01], 5);
  const P = (t: number, u: number) => {
    const w = 0.8 * (t > 0.75 ? Math.sqrt(Math.max(0.02, 1 - ((t - 0.75) / 0.25) ** 2)) : 1);
    const wave = Math.sin(t * 9 + u * 2.5 + ph) * 0.09 * u + Math.sin(t * 4 + ph) * 0.06 * u;
    return spine(t).addScaledVector(dir, w * u).addScaledVector(n, wave).addScaledVector(UP, -0.25 * u * (1 - t));
  };
  paint(m, c, MAT.cloth);
  for (const sg of [1, -1]) {
    const b = m.count;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const t = i / N, u = j / M, p = P(t, u);
      const q = P(t, Math.min(1, u + 0.2)).sub(P(t, Math.max(0, u - 0.2))).cross(P(Math.min(1, t + 0.05), u).sub(P(Math.max(0, t - 0.05), u))).normalize();
      if (q.dot(n) * sg < 0) q.negate();
      const stripe = t + u * 0.25 > 0.42 && t + u * 0.25 < 0.62;
      m.vert(p, q, u, t, 0.75 + 0.25 * t, 0, stripe ? c2 : c);
    }
    const from = m.idx.length; m.grid(b, N + 1, M + 1); fixWinding(m, from);
  }
}

function gazebo(m: Mesh, o: V, rot: number) {
  const P = (x: number, y: number, z: number) => v3(o.x + x * Math.cos(rot) + z * Math.sin(rot), o.y + y, o.z - x * Math.sin(rot) + z * Math.cos(rot));
  const C = [[-1.5, 1.5], [1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]];
  paint(m, STEEL, MAT.metal);
  for (const [x, z] of C) m.tube([P(x, -0.5, z), P(x, 2.4, z)], [0.03, 0.03], 4);
  paint(m, CANVAS, MAT.cloth);
  const top = P(0, 3.6, 0);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [C[i], C[(i + 1) % 4]];
    const A = P(a[0], 2.4, a[1]), B = P(b[0], 2.4, b[1]), n = B.clone().sub(A).cross(top.clone().sub(A)).normalize(), f = v3(n.x, 0, n.z).normalize();
    const mid = A.clone().lerp(B, 0.5).lerp(top, 0.45).addScaledVector(n, -0.12);
    for (const [q, k] of [[n, 1], [n.clone().negate(), 0.5]] as [V, number][]) {
      panel(m, A, B, mid, mid, q, k, k); panel(m, B, top, mid, mid, q, k, k); panel(m, top, A, mid, mid, q, k, k);
      panel(m, up(A, -0.28), up(B, -0.28), B, A, k < 1 ? f.clone().negate() : f, k, k);
    }
  }
  const back = P(0, 0, -1).sub(P(0, 0, 0));
  panel(m, P(1.5, 0, -1.5), P(-1.5, 0, -1.5), P(-1.5, 2.2, -1.5), P(1.5, 2.2, -1.5), back, 0.6, 0.9);
  panel(m, P(-1.5, 0, -1.5), P(1.5, 0, -1.5), P(1.5, 2.2, -1.5), P(-1.5, 2.2, -1.5), back.clone().negate(), 0.4, 0.6);
  paint(m, [0.3, 0.18, 0.1], MAT.timber); m.box(P(0, 0.8, 0.8), 2.2, 0.06, 0.7, rot);
  paint(m, [0.08, 0.2, 0.17], MAT.cloth); m.box(P(0, 0, 1.1), 2.2, 0.8, 0.04, rot);
  paint(m, [4, 3.4, 2.6], GLOW); m.box(P(0, 2.5, 0), 0.3, 0.15, 0.3, rot);
}

export interface Event { spots: CrowdSpot[]; lights: [number, number, number][] }

export function buildEvent(S: Site, prints: Prints, open: (x: number, z: number, r: number) => boolean, reserve: (x: number, z: number, r: number) => void): Event {
  const { solid: m, lamps } = S, R = new Rng(77), spots: CrowdSpot[] = [], lights: [number, number, number][] = [];
  const G = (s: number, side: number, out: number) => { const p = S.beside(s, side, out); p.y = S.y(p.x, p.z); return p; };
  const heading = (dx: number, dz: number) => Math.atan2(-dx, -dz);
  const light = (p: V, power: number, range: number, h = 3.5) => lamps.push({ x: p.x, y: p.y + h, z: p.z, c: [1, 0.9, 0.78], power, range, kind: 1 } satisfies Lamp);
  const FLAGS: C3[] = [[0.5, 0.06, 0.04], [0.7, 0.4, 0.05], [0.04, 0.22, 0.18], [0.3, 0.06, 0.28]];
  const BANS: Art[] = ['ban0', 'ban1', 'ban2', 'ban3'];

  /** One panel of steel crowd barrier from A to B. */
  const barrier = (A: V, B: V, inward: V, bare: boolean) => {
    const P = (t: number, h: number, o = 0) => A.clone().lerp(B, t).addScaledVector(UP, h).addScaledVector(inward, o);
    paint(m, STEEL, MAT.metal);
    const r = 0.028;
    m.tube([P(0.02, 0.1), P(0.02, 1.1), P(0.98, 1.1), P(0.98, 0.1)], [r, r, r, r], 5);
    m.tube([P(0.02, 0.2), P(0.98, 0.2)], [0.022, 0.022], 4);
    for (const t of [0.15, 0.85]) beam(m, P(t, 0.03, -0.35), P(t, 0.03, 0.35), 0.06, 0.05);
    const bars = S.lite ? (bare ? 7 : 3) : 11;
    for (let k = 1; k < bars; k++) m.tube([P(k / bars, 0.2), P(k / bars, 1.1)], [0.012, 0.012], 3);
    return P;
  };

  PENS.forEach(([a, b, side, depth], pi) => {
    // Higher tiers fill the crowd deeper, as the city's own onlookers do.
    const rows = S.lite ? depth : depth + (a > 630 && a < 740 ? 1 : 0), per = S.lite ? 3 : 4;
    const n = Math.round((b - a) / 2.4), at = (i: number) => a + ((b - a) * i) / n;
    const ok = Array.from({ length: n }, (_, i) => {
      const A = G(at(i), side, PEN_OUT), B = G(at(i + 1), side, PEN_OUT), back = G(at(i + 0.5), side, PEN_OUT + 2.2);
      return open(A.x, A.z, 0.2) && open(B.x, B.z, 0.2) && open(back.x, back.z, 0.5);
    });
    let run = 0, steward = false;
    for (let i = 0; i < n; i++) {
      if (!ok[i]) continue;
      const s = at(i), e = at(i + 1), first = !ok[i - 1], last = !ok[i + 1];
      const A = G(s, side, PEN_OUT), B = G(e, side, PEN_OUT);
      const along = B.clone().sub(A).setY(0).normalize(), inward = v3(-along.z, 0, along.x);
      if (inward.dot(S.beside(s, side, 0).sub(A)) < 0) inward.negate();
      // Runs of one sponsor, with the odd bare panel.
      const bare = R.next() < 0.15, art = BANS[(pi + Math.floor(i / 3)) % 4];
      const P = barrier(A, B, inward, bare);
      if (!bare) {
        // Seen from the track, left to right runs against travel on the right side.
        const [l, r] = side > 0 ? [0.05, 0.95] : [0.95, 0.05];
        prints.face(art, P(l, 0.38, 0.045), P(r, 0.38, 0.045), P(r, 1.0, 0.045), P(l, 1.0, 0.045), 0.03);
        paint(m, [0.16, 0.16, 0.17], MAT.cloth); panel(m, P(0.05, 0.38, 0.04), P(0.95, 0.38, 0.04), P(0.95, 1.0, 0.04), P(0.05, 1.0, 0.04), inward.clone().negate(), 0.6, 0.8);
      }
      // Returns close off each run.
      for (const [end, q] of [[first, s], [last, e]] as [boolean, number][]) if (end) {
        const X = G(q, side, PEN_OUT), Y = G(q, side, PEN_OUT + 1.2 + rows * 0.8);
        if (open(Y.x, Y.z, 0.2)) barrier(X, Y, along, true);
      }
      reserve(A.x, A.z, 1.2);
      S.shade(P(0.5, 0, -0.3), along, 1.5, 0.7);
      if (i % 3 === 1) light(P(0.5, 0, 1.0), 14, 7);
      if (i % 5 === 2) { const l = P(0.5, 4, 1.5); lights.push([l.x, l.y, l.z]); }
      const face = heading(inward.x - along.x * 0.4, inward.z - along.z * 0.4);
      if (!steward) {
        steward = true;
        const w = G(s + 0.6, side, PEN_OUT + 0.7);
        spots.push({ pos: { x: w.x, y: w.y, z: w.z }, heading: face, pose: 'work' });
      }
      // Loose groups with gaps between them, kept inside the run.
      if (run <= 0 && (i === 0 || R.next() < (S.lite ? 0.7 : 0.9))) run = 2 + Math.floor(R.r(0, 3));
      if (run-- > 0) for (let row = 0; row < rows; row++) for (let k = 0; k < per; k++) {
        if (R.next() > (S.lite ? 0.75 - row * 0.2 : 0.97 - row * 0.08) || (row > 1 && (first || last))) continue;
        const q = s + ((k + R.r(0.2, 0.8)) * (e - s)) / per;
        if ((first && q < s + 0.8) || (last && q > e - 0.8)) continue;
        const p = G(q, side, PEN_OUT + 0.65 + row * (S.lite ? 0.9 : 0.8) + R.r(0, 0.3));
        if (!open(p.x, p.z, 0.4)) continue;
        spots.push({ pos: { x: p.x, y: p.y, z: p.z }, heading: face + R.r(-0.3, 0.3) });
        S.shade(p, along, 0.45, 0.45);
      }
      if (first || last) {
        const f = G(last ? e + 0.8 : s - 0.8, side, PEN_OUT + 0.8);
        if (open(f.x, f.z, 0.3)) { flag(m, f, along, FLAGS[(pi + (last ? 1 : 0)) % 4], CANVAS, R.r(0, 6)); reserve(f.x, f.z, 0.6); S.shade(f, along, 0.5, 0.5); }
      }
    }
    if (a === 584 || a === 774) {
      const t = G((a + b) / 2, side, 9), c = S.beside((a + b) / 2, side, 0);
      if (open(t.x, t.z, 2.2) && S.edge(t.x, t.z) > 0) { gazebo(m, t, Math.atan2(c.x - t.x, c.z - t.z)); light(t, 14, 6, 2.3); reserve(t.x, t.z, 2.4); S.shade(t, v3(1, 0, 0), 2.2, 2.2); }
    }
  });

  for (const [s, side] of BOARDS) {
    const o = G(s, side, 2.2);
    if (!open(o.x, o.z, 0.5)) continue;
    const eye = S.beside(s - 22, side, -6), f = eye.sub(o).setY(0).normalize(), r = v3(f.z, 0, -f.x);
    const P = (x: number, h: number, d = 0) => o.clone().addScaledVector(r, x).addScaledVector(UP, h).addScaledVector(f, d);
    // Framed board on braced posts with concrete ballast.
    paint(m, [0.3, 0.31, 0.32], MAT.metal);
    beam(m, P(-1.36, 1.78, -0.03), P(1.36, 1.78, -0.03), 0.08, 1.08);
    paint(m, DARK);
    beam(m, P(-1.4, 2.34, 0.02), P(1.4, 2.34, 0.02), 0.14, 0.06); beam(m, P(-1.4, 1.22, 0.02), P(1.4, 1.22, 0.02), 0.14, 0.06);
    for (const x of [-1.38, 1.38]) beam(m, P(x, 1.2, 0.02), P(x, 2.36, 0.02), 0.14, 0.06);
    for (const x of [-1, 1]) {
      paint(m, STEEL, MAT.metal);
      m.tube([P(x, 0, -0.12), P(x, 2.2, -0.12)], [0.04, 0.04], 5); m.tube([P(x, 1.5, -0.12), P(x, 0.1, -0.9)], [0.03, 0.03], 4);
      paint(m, [0.3, 0.3, 0.29], MAT.concrete); beam(m, P(x, 0.1, 0.2), P(x, 0.1, -1.0), 0.4, 0.25);
    }
    // A board on the left marks a right turn.
    prints.face(side > 0 ? 'chevR' : 'chevL', P(-1.3, 1.3, 0.02), P(1.3, 1.3, 0.02), P(1.3, 2.26, 0.02), P(-1.3, 2.26, 0.02));
    light(P(0, 0, 2.5), 16, 6, 3);
    reserve(o.x, o.z, 1.8); S.shade(o, r, 1.6, 0.8);
  }

  // Truss arch over the approach.
  {
    const L = S.beside(ARCH, 1, 1.2), Rt = S.beside(ARCH, -1, 1.2), fw = S.beside(ARCH + 1, 1, 1.2).sub(L).setY(0).normalize();
    const y = Math.max(L.y, Rt.y) + 6.4, W = L.distanceTo(Rt);
    const P = (t: number, h: number, d: number) => { const p = L.clone().lerp(Rt, t).addScaledVector(fw, d); p.y = h; return p; };
    paint(m, STEEL, MAT.metal);
    for (const t of [0, 1]) {
      const foot = (t ? Rt.y : L.y) - 1;
      for (const [o, d] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]) m.tube([P(t + o / W, foot, d), P(t + o / W, y + 1.2, d)], [0.03, 0.03], 4);
      for (let h = foot + 1; h < y + 0.8; h += S.lite ? 1.2 : 0.6) m.tube([P(t - 0.2 / W, h, -0.2), P(t + 0.2 / W, h + 0.6, -0.2)], [0.015, 0.015], 3);
      paint(m, [0.3, 0.3, 0.29], MAT.concrete); m.box(P(t, foot + 0.6, 0), 1.1, 0.8, 1.1, Math.atan2(fw.x, fw.z)); paint(m, STEEL, MAT.metal);
      reserve(P(t, 0, 0).x, P(t, 0, 0).z, 1.2);
    }
    for (const [h, d] of [[0, -0.2], [0, 0.2], [1.2, -0.2], [1.2, 0.2]]) m.tube([P(0, y + h, d), P(1, y + h, d)], [0.03, 0.03], 4);
    prints.face('arch', P(0.03, y + 0.05, -0.25), P(0.97, y + 0.05, -0.25), P(0.97, y + 1.15, -0.25), P(0.03, y + 1.15, -0.25));
    prints.face('arch', P(0.97, y + 0.05, 0.25), P(0.03, y + 0.05, 0.25), P(0.03, y + 1.15, 0.25), P(0.97, y + 1.15, 0.25));
    for (let i = 1; i < 6; i++) {
      const p = P(i / 6, y - 0.05, -0.2);
      paint(m, DARK); m.tube([p, up(p, -0.2)], [0.12, 0.14], 6);
      paint(m, scale3([1, 0.92, 0.8], 8), GLOW); m.tube([up(p, -0.2), up(p, -0.24)], [0.12, 0.01], 6);
      if (i % 2) lamps.push({ x: p.x, y: p.y - 0.3, z: p.z, c: [1, 0.92, 0.8], power: 120, range: 14, kind: 1 });
    }
  }
  return { spots, lights };
}
