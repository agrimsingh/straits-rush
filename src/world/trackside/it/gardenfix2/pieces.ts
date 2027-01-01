// Built pieces for the edges in front of the Heritage Gardens pens: a low planter wall, a slim garden rail,
// small event plaques and a lit wayfinding post.
import * as THREE from 'three';
import { GAME_TITLE } from '../../../../core/brand';
import { add, Geo, GLOW, lift, mix, mul, pbr, PLAIN, Rng, SCAN, SIGN, type V } from '../garden/geo';
import { coping, endCap, frame, IRON, M, masonry, P, slats, sweep, WARM, type St } from '../garden/kit';

export const HONED = pbr('granite-honed');
export const TEAK: V = [0.21, 0.125, 0.07];
export const BRONZE: V = [0.075, 0.07, 0.065];

// ---------------------------------------------------------------- lettering
const SW = 1024, SH = 768;
const CELLS: Record<string, [number, number, number, number]> = {
  race0: [0, 0, 512, 128], race1: [512, 0, 512, 128], race2: [0, 128, 512, 128],
  way0: [0, 256, 512, 256], way1: [512, 256, 512, 256], info: [0, 512, 1024, 128], chinese: [0, 640, 512, 128],
};
const cell = (k: string): [number, number, number, number] => { const [x, y, w, h] = CELLS[k]; return [(x + 2) / SW, 1 - (y + h - 2) / SH, (x + w - 2) / SW, 1 - (y + 2) / SH]; };

export function plaqueTexture() {
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#14161a'; g.fillRect(0, 0, SW, SH);
  const box = (k: string, bg: string, f: (w: number, h: number) => void) => { const [x, y, w, h] = CELLS[k]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, w, h); f(w, h); g.restore(); };
  const text = (s: string, x: number, y: number, px: number, col = '#ece8de', w = 600, max = 460, align: CanvasTextAlign = 'left') => { g.fillStyle = col; g.font = `${w} ${px}px Helvetica, Arial, sans-serif`; g.textBaseline = 'middle'; g.textAlign = align; g.fillText(s, x, y, max); };
  const arrow = (x: number, y: number, r: number, a: number) => {
    g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = '#ecebe6'; g.lineWidth = r * 0.28; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(r * 0.2, -r * 0.8); g.lineTo(r, 0); g.lineTo(r * 0.2, r * 0.8); g.stroke(); g.restore();
  };
  const race = (k: string, bg: string, bar: string, s: string) => box(k, bg, (w, h) => {
    g.fillStyle = bar; g.fillRect(0, 0, 16, h); g.fillRect(0, h - 10, w, 10);
    text(s, w / 2 + 6, h / 2 - 3, 54, '#e9e4d8', 700, w - 70, 'center');
  });
  race('race0', '#1b3a31', '#c9a24a', GAME_TITLE.toUpperCase());
  race('race1', '#3b2740', '#c98a4a', 'CANOPY CUP');
  race('race2', '#23262b', '#a8402f', 'GARDEN RUSH');
  const name = (k: string, a: string, b: string) => box(k, '#2a1c30', (w, h) => {
    g.fillStyle = '#8a5aa0'; g.fillRect(20, 22, 10, h - 44);
    text(a, 50, 50, 46, '#f0ece6', 600, w - 70); text(b, 52, 96, 26, '#c4bcc8', 500, w - 70);
  });
  name('chinese', 'Chinese Garden', 'Heritage Gardens');
  const ahead = -1.57, left = 3.14, right = 0;
  const ways: [string, number][][] = [
    [['Chinese Garden', ahead], ['Supertree Grove', right], ['Dragonfly Lake', ahead], ['Visitor Centre', left]],
    [['Dragonfly Lake', ahead], ['Silver Garden', ahead], ['Supertree Grove', right], ['Malay Garden', left]],
  ];
  ways.forEach((rows, i) => box('way' + i, '#1b2744', (w) => rows.forEach(([s, a], j) => {
    g.fillStyle = '#0d1018'; g.fillRect(0, j * 64 + 60, w, 4);
    text(s, 24, j * 64 + 32, 34, '#ecebe6', 500, w - 110); arrow(w - 46, j * 64 + 32, 14, a);
  })));
  box('info', '#17141c', (w, h) => text('I N F O R M A T I O N', w / 2, h / 2, 78, '#f4f4f4', 700, w - 60, 'center'));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

type Fr = ReturnType<typeof frame>;
const face = (g: Geo, Q: Fr, k: string, x0: number, y0: number, x1: number, y1: number, z: number, gain: number) =>
  g.use(SIGN, [gain, gain, gain]).panel(Q.at(x0, y0, z), Q.at(x1, y0, z), Q.at(x1, y1, z), Q.at(x0, y1, z), cell(k));
const slab = (g: Geo, Q: Fr, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, ch = 0.015) =>
  g.beam(Q.at(x0, (y0 + y1) / 2, (z0 + z1) / 2), Q.at(x1, (y0 + y1) / 2, (z0 + z1) / 2), z1 - z0, y1 - y0, { ch, seg: 2, skip: 0 });

/** Small framed event plaque hung under a handrail. */
export function plaque(g: Geo, o: V, dir: V, k: number, y0: number, w = 1.5, legs = false) {
  const Q = frame(o, dir), h = w / 4;
  g.use(M.paint, BRONZE, 0.4);
  if (legs) for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) g.tube([Q.at(x, -0.3, -0.05), Q.at(x, y0 + h, -0.05)], 0.025, 6);
  slab(g, Q, -w / 2 - 0.03, w / 2 + 0.03, y0 - 0.03, y0 + h + 0.03, -0.03, 0.02, 0.008);
  face(g, Q, 'race' + (k % 3), -w / 2, y0, w / 2, y0 + h, 0.028, 0.8);
}

/** Wayfinding post: a dark monolith with lit lettering and direction blades, as on the real path. */
export function wayPost(g: Geo, o: V, dir: V, k: number, H = 2.7, reach = 1) {
  const Q = frame(o, dir), B = frame(o, mul(dir, -1));
  g.use(HONED, [0.2, 0.195, 0.19], 0.2); slab(g, Q, -0.42, 0.42, -0.6, 0.14, -0.28, 0.28, 0.03);
  g.use(M.paint, [0.045, 0.035, 0.055], 0.45); slab(g, Q, -0.26, 0.26, 0.1, H, -0.12, 0.12, 0.03);
  g.use(M.brushed, [0.35, 0.35, 0.37], 0.7); slab(g, Q, -0.28, 0.28, H, H + 0.04, -0.14, 0.14, 0.01);
  const [u0, v0, u1, v1] = cell('info');
  for (const S of [Q, B]) {
    // The lettering runs down the post.
    const y0 = H - 2.0, y1 = H - 0.2, i = g.count;
    g.use(SIGN, [1.1, 1.1, 1.1]);
    g.vert(S.at(-0.12, y1, 0.13), S.f, u0, v0); g.vert(S.at(-0.12, y0, 0.13), S.f, u1, v0); g.vert(S.at(0.12, y0, 0.13), S.f, u1, v1); g.vert(S.at(0.12, y1, 0.13), S.f, u0, v1);
    g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const x0 = reach > 0 ? 0.26 : -1.56, x1 = x0 + 1.3, y1 = H - 0.12, y0 = y1 - 0.65;
  g.use(M.paint, [0.03, 0.04, 0.09], 0.4); slab(g, Q, x0, x1, y0 - 0.02, y1 + 0.02, -0.04, 0.04, 0.01);
  face(g, Q, 'way' + (k % 2), x0 + 0.02, y0, x1 - 0.02, y1, 0.05, 0.85);
  face(g, B, 'way' + ((k + 1) % 2), -x1 + 0.02, y0, -x0 - 0.02, y1, 0.05, 0.7);
}

/** Waist-high garden name on a stone plinth. */
export function nameStone(g: Geo, o: V, dir: V, k: string) {
  const Q = frame(o, dir), w = 0.9;
  g.use(HONED, [0.2, 0.195, 0.19], 0.2); slab(g, Q, -w - 0.08, w + 0.08, -0.6, 0.62, -0.2, 0.2, 0.03);
  g.use(M.paint, [0.05, 0.035, 0.06], 0.4); slab(g, Q, -w, w, 0.62, 1.12, -0.08, 0.08, 0.02);
  face(g, Q, k, -w + 0.05, 0.66, w - 0.05, 1.085, 0.09, 0.9);
}

// ---------------------------------------------------------------- edges
export interface WallLook { body: number; tone: V; cap: number; capTone: V; wood: boolean }

/** Low planter along the route from `o` to `o + D`: a recessed body in separate blocks under an overhanging cap. */
export function planter(g: Geo, R: Rng, st: St[], o: number, D: number, H: number, W: WallLook, far: boolean) {
  const t = 0.09, w = 0.3, body = H - t, ins = o + 0.05, foot = -0.8;
  if (far) { g.use(W.body, W.body === M.timber ? TEAK : W.tone, 0.1); sweep(g, st, [[ins, foot, 0.5], [ins, body, 0.9]]); }
  else if (W.body === M.timber) slats(g, R, st, ins, -0.2, body, mul(TEAK, 1.2), 0.11);
  else if (W.body === M.stone) masonry(g, R, st, ins, -0.2, body, M.stone, W.tone, 0.18, 0.25);
  else {
    g.use(W.body, mul(W.tone, 0.45), 0.1);
    sweep(g, st, [[ins + 0.02, foot, 0.4], [ins + 0.02, 0, 0.5], [ins + 0.02, body, 0.7]]);
    for (let i = 0; i < st.length - 1; i++) {
      const a = P(st[i], ins + 0.08, body / 2 - 0.1), b = P(st[i + 1], ins + 0.08, body / 2 - 0.1), L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const n = Math.max(1, Math.round(L / 0.9));
      for (let j = 0; j < n; j++) g.use(W.body, mul(W.tone, R.r(0.85, 1.12)), 0.12).beam(mix(a, b, j / n + 0.008 / L), mix(a, b, (j + 1) / n - 0.008 / L), 0.16, body + 0.2, { ch: 0.012, u0: R.r(0, 20), seg: 2, caps: false, ao0: 0.5, ao1: 0.95 });
    }
  }
  if (far) { g.use(W.cap, W.capTone, 0.2); sweep(g, st, [[o, body, 0.8], [o, H], [o + w, H], [o + w, H - 0.15, 0.6]]); }
  else coping(g, R, st, o + w / 2, body, w, t, W.cap, W.capTone, W.wood ? 2.2 : 1.2);
  g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[o + w - 0.04, H - 0.08, 0.5], [o + (w + D) / 2, H, 0.7], [o + D, H - 0.08, 0.5]], 0.6, true);
  g.use(M.concrete, mul(W.tone, 0.8), 0.05); sweep(g, st, [[o + D, H - 0.04, 0.8], [o + D, foot, 0.4]]);
  for (const [q, d] of [[st[0], -1], [st[st.length - 1], 1]] as [St, number][]) {
    g.use(W.body, W.body === M.timber ? TEAK : W.tone, 0.1); endCap(g, q, ins, o + D, foot, body, d);
    g.use(W.cap, W.capTone, 0.2).beam(P(q, o, body + t / 2), P(q, o + D, body + t / 2), 0.16, t, { ch: 0.015 });
  }
}

/** Recessed light in a wall face. */
export function wallLight(g: Geo, q: St, o: number, h: number) {
  const p = P(q, o, h);
  g.use(PLAIN, IRON, 0.4).beam(add(p, q.f, -0.15), add(p, q.f, 0.15), 0.04, 0.1, { ch: 0 });
  const l = add(p, q.out, -0.022);
  g.use(GLOW, mul(WARM, 2.4)).beam(add(l, q.f, -0.11), add(l, q.f, 0.11), 0.02, 0.045, { ch: 0, skip: 0 });
}

/** Slim garden rail: round dark posts, a timber handrail and one mid rail. */
export function gardenRail(g: Geo, st: St[], o: number, H: number, far: boolean) {
  g.use(M.timber, mul(TEAK, 1.6), 0.3);
  sweep(g, st, [[o - 0.06, H - 0.03, 0.6], [o - 0.06, H + 0.02], [o - 0.04, H + 0.04], [o + 0.04, H + 0.04], [o + 0.06, H + 0.02], [o + 0.06, H - 0.03, 0.6], [o - 0.06, H - 0.03, 0.5]]);
  g.use(M.paint, BRONZE, 0.5);
  g.tube(st.map((q) => P(q, o, H * 0.62)), far ? 0.022 : 0.016, 4);
  for (const q of st) g.tube([P(q, o, -0.3), P(q, o, H)], 0.032, far ? 4 : 8, (i) => (i ? 1 : 0.6));
}

/** Open dark steel rail behind a planted verge. */
export function lowRail(g: Geo, st: St[], o: number, H: number, far: boolean) {
  g.use(M.paint, [0.16, 0.16, 0.165], 0.5);
  g.tube(st.map((q) => P(q, o, H)), far ? 0.045 : 0.035, far ? 4 : 8);
  g.use(M.paint, BRONZE, 0.5);
  g.tube(st.map((q) => P(q, o, H * 0.55)), far ? 0.022 : 0.016, 4);
  for (const q of st) g.tube([P(q, o, -0.3), P(q, o, H)], 0.03, far ? 4 : 8, (i) => (i ? 1 : 0.6));
}
