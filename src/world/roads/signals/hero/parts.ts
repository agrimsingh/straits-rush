// Detailed models of signals and sign hardware, shared by the generator and the view.
// A part key names a model and its dimensions, e.g. 'post:2.9:0.045'.
import type { MeshBuilder, MeshData } from '../../kit/mesh';
import type { Shape } from '../legend';
import { back, front, ngon, roundRect, slab } from '../shape';
import { alu, bakeAO, bbox, bend, bolt, COAT, dust, face, finer, galv, grime, inset, lathe, latheZ, mat, model, pipe, plate, rim, skin, visor } from './model';

/** Lens radius, aspect pitch and the distance from lens plane to pole axis. */
export const H_LENS = 0.125, H_PITCH = 0.32, H_OFF = 0.36, W_OFF = 0.32, W_HALF = 0.16, H_ARM = 0.32;
const BODY = 0x3a3c3f, BOARD = 0x2e3032, SHAFT = 0xb9bdc0, FOOT = 0x2c2e30, TRIM = 0xdedcd2;

/** Outline in metres, CCW seen from +Z, with rounded corners. */
export function heroOutline(shape: Shape, w: number, h: number, fine = true): number[][] {
  const r = Math.min(0.07, Math.min(w, h) * 0.07);
  const round = (pts: number[][], rad: number) => {
    const out: number[][] = [], n = pts.length, seg = fine ? 2 : 0;
    pts.forEach((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      const u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(u[0], u[1]), lv = Math.hypot(v[0], v[1]);
      const ang = Math.acos((u[0] * v[0] + u[1] * v[1]) / (lu * lv)), t = Math.min(rad / Math.tan(ang / 2), lu / 3, lv / 3);
      const A = [p[0] + (u[0] / lu) * t, p[1] + (u[1] / lu) * t], B = [p[0] + (v[0] / lv) * t, p[1] + (v[1] / lv) * t];
      if (!seg) { out.push(p); return; }
      for (let k = 0; k <= seg; k++) { const s = k / seg, q = 1 - s; out.push([q * q * A[0] + 2 * q * s * p[0] + s * s * B[0], q * q * A[1] + 2 * q * s * p[1] + s * s * B[1]]); }
    });
    return out;
  };
  const X = w / 2, Y = h / 2;
  switch (shape) {
    case 'disc': return ngon(0, 0, X, fine ? 24 : 12);
    case 'oct': return ngon(0, 0, X / Math.cos(Math.PI / 8), 8, Math.PI / 8);
    case 'tri': return round([[X, -Y], [0, Y], [-X, -Y]], 0.05);
    case 'itri': return round([[X, Y], [-X, Y], [0, -Y]], 0.05);
    default: return round([[X, -Y], [X, Y], [-X, Y], [-X, -Y]], r);
  }
}

/** One moulded aspect module. */
function module3(m: MeshBuilder, x: number, y: number, hi: boolean, s = H_PITCH, lens = H_LENS, depth = 0.2) {
  const o = roundRect(x, y, s, s - 0.008, hi ? 0.035 : 0, finer() ? 3 : 1);
  mat(m, 'plastic', BODY);
  if (!hi) { visor(m, x, y, 0.005, lens + 0.012, depth, 4, 0); return; }
  skin(m, inset(o, 0.008), 0, o, 0.008); skin(m, o, 0.008, o, 0.07);
  front(m, x - s / 2 + 0.008, y - s / 2 + 0.012, x + s / 2 - 0.008, y + s / 2 - 0.012, 0.001);
  const back = inset(o, 0.06);
  skin(m, inset(o, 0.012), 0.07, back, 0.21, 0.7, 1);
  plate(m, back, 0.21, 0.225, 0, 'back');
  // cooling ribs on the back and hinge knuckles on the side
  for (const k of [-1, 1]) m.box(x + k * 0.04, y - 0.07, 0.232, 0.014, 0.14, 0.016);
  m.box(x + s / 2 + 0.006, y - 0.04, 0.03, 0.02, 0.08, 0.02);
  // bezel and recessed lens seat
  mat(m, 'plastic', 0x3c3f43);
  latheZ(m, [[lens + 0.03, 0.002, 0.7], [lens + 0.024, -0.02], [lens + 0.004, -0.014, 0.7], [lens, 0.0, 0.5]], 12, x, y);
  if (finer()) {
    // door latches and a drip lip over the visor
    mat(m, 'stainless'); for (const k of [-1, 1]) m.box(x - s / 2 + 0.018, y + k * s * 0.36 - 0.012, -0.004, 0.018, 0.024, 0.012);
    mat(m, 'plastic', BODY); m.box(x, y + s / 2 - 0.03, -0.012, s * 0.7, 0.014, 0.03, true);
  }
  mat(m, 'plastic', BODY);
  visor(m, x, y, -0.012, lens + 0.014, depth, 8);
}

function backboard(m: MeshBuilder, w: number, h: number, hi: boolean) {
  mat(m, 'plastic', BOARD);
  if (!hi) {
    slab(m, roundRect(0, 0, w, h, 0), 0.05, 0.064, 'both', false);
    mat(m, 'paint', TRIM);
    const x = w / 2 - 0.025, y = h / 2 - 0.025, e = 0.045;
    front(m, -x, -y, x, -y + e, 0.04); front(m, -x, y - e, x, y, 0.04); front(m, -x, -y + e, -x + e, y - e, 0.04); front(m, x - e, -y + e, x, y - e, 0.04);
    return;
  }
  const o = roundRect(0, 0, w, h, 0.07, finer() ? 3 : 1);
  plate(m, o, 0.05, 0.064, finer() ? 0.004 : 0);
  // stiffening ribs across the back
  if (finer()) for (const k of [-0.3, 0.3]) w > h ? m.box(k * w, -h * 0.4, 0.072, 0.03, h * 0.8, 0.016) : m.box(0, k * h, 0.072, w * 0.8, 0.03, 0.016);
  mat(m, 'paint', TRIM);
  const a = inset(o, 0.025), b = inset(o, 0.07);
  skin(m, b, 0.047, a, 0.047);
}

function clamp(m: MeshBuilder, x: number, y: number, z: number, r: number, hi: boolean) {
  galv(m);
  if (!hi) return;
  lathe(m, [[r, y - 0.03, 0.6], [r + 0.012, y - 0.024], [r + 0.012, y + 0.024], [r, y + 0.03, 0.6]], 8, x, z);
  m.box(x, y - 0.035, z - r - 0.015, 0.09, 0.07, 0.03);
}

function vehicleHead(m: MeshBuilder, hi: boolean, flat: boolean) {
  const L = H_PITCH * 3 + 0.2, S = H_PITCH + 0.2;
  backboard(m, flat ? L : S, flat ? S : L, hi);
  if (!hi) { mat(m, 'plastic', BODY); m.box(0, flat ? -H_PITCH / 2 : -H_PITCH * 1.5, 0.105, flat ? H_PITCH * 3 : H_PITCH, flat ? H_PITCH : H_PITCH * 3, 0.19, true); }
  for (const i of [-1, 0, 1]) module3(m, flat ? i * H_PITCH : 0, flat ? 0 : i * H_PITCH, hi);
  if (flat) {
    // clamped to the arm behind
    galv(m);
    for (const x of [-0.3, 0.3]) { m.tube([x, 0, 0.18], [x, 0, H_ARM], 0.03, 0.03, hi ? 6 : 3); if (hi) m.box(x, -0.07, H_ARM, 0.06, 0.14, 0.14, true); }
    return;
  }
  for (const y of [-0.3, 0.3]) {
    if (!hi) break;
    galv(m); m.tube([0, y, 0.2], [0, y, H_OFF], 0.022, 0.022, 6);
    if (hi) clamp(m, 0, y, H_OFF, 0.075, true);
  }
  if (hi) { mat(m, 'rubber'); pipe(m, bend([0.06, -0.1, 0.22], [0.12, -0.3, 0.3], [0.04, -0.45, H_OFF - 0.04], 4), 0.012, 4); }
}

/** Red painted pole number, drawn as an outlined digit on the face of a shaft of radius r. */
function poleNumber(m: MeshBuilder, y: number, r: number, s: number) {
  mat(m, 'paint', 0xb02a2a);
  const z = -r - 0.004, w = s * 0.5, t = s * 0.16;
  for (const k of [0, 1, 2]) front(m, -w, y + k * (s - t / 2), w, y + k * (s - t / 2) + t, z);
  for (const x of [-w, w - t]) front(m, x, y, x + t, y + 2 * s, z - 0.001);
}

/** Pedestrian head: one upright rectangular housing with two flat square doors. */
function walkHead(m: MeshBuilder, hi: boolean) {
  const w = W_HALF * 2 + 0.03, h = W_HALF * 4 + 0.03;
  mat(m, 'plastic', BODY);
  if (!hi) {
    m.box(0, -h / 2, 0.11, w, h, 0.2, true);
    return;
  }
  plate(m, roundRect(0, 0, w, h, 0.012, 1), 0.012, 0.21, 0.008);
  for (const i of [-1, 1]) {
    const y = i * W_HALF;
    mat(m, 'plastic', 0x404245);
    plate(m, roundRect(0, y, w - 0.024, W_HALF * 2 - 0.014, 0.008, 1), 0.002, 0.014, 0, 'front');
    mat(m, 'plastic', 0x26282a);
    latheZ(m, [[0.148, 0.002, 0.7], [0.144, -0.012], [0.136, -0.01, 0.7], [0.134, 0.0, 0.5]], 12, 0, y);
    mat(m, 'plastic', BODY);
    // hinge knuckles
    m.box(w / 2 + 0.008, y - 0.05, 0.03, 0.02, 0.1, 0.025);
    if (finer()) { mat(m, 'stainless'); for (const k of [-1, 1]) m.box(-w / 2 + 0.024, y + k * 0.135 - 0.008, -0.002, 0.016, 0.016, 0.01); }
  }
  mat(m, 'plastic', BODY);
  for (const k of [-1, 1]) m.box(k * 0.06, -0.24, 0.218, 0.016, 0.48, 0.016);
  for (const y of [-0.22, 0.22]) {
    galv(m); m.tube([0, y, 0.2], [0, y, W_OFF], 0.022, 0.022, 6);
    clamp(m, 0, y, W_OFF, 0.075, true);
  }
}

function button(m: MeshBuilder) {
  mat(m, COAT, 0xd9a521);
  plate(m, roundRect(0, 0, 0.15, 0.3, 0.04, 1), -0.17, -0.07, 0.012, 'front');
  mat(m, 'plastic', 0x222222); front(m, -0.05, 0.03, 0.05, 0.11, -0.176);
  mat(m, 'stainless'); latheZ(m, [[0.04, -0.17, 0.7], [0.034, -0.184, 0.8], [0.024, -0.19], [0, -0.194]], 10, 0, -0.05);
  mat(m, 'paint', 0xeeeeee); front(m, -0.04, -0.13, 0.04, -0.105, -0.173);
  clamp(m, 0, 0, 0, 0.08, true);
}

/** Signal pole: black foot, light grey shaft, access door and domed cap. */
function pole(m: MeshBuilder, h: number, r: number, hi: boolean) {
  const seg = hi ? 12 : 6, top = r * 0.72, R = (y: number) => r + ((top - r) * y) / h;
  mat(m, COAT, FOOT);
  if (!hi) { m.cyl(0, -0.1, 0, r + 0.03, r + 0.01, 0.56, seg, false); mat(m, COAT, SHAFT); m.cyl(0, 0.46, 0, R(0.46), top, h - 0.46, seg, false); return; }
  lathe(m, [[r + 0.07, -0.1, 0.6], [r + 0.07, 0.03], [r + 0.012, 0.05, 0.7], [r + 0.01, 0.45], [R(0.46), 0.46]], seg);
  mat(m, COAT, SHAFT);
  lathe(m, [[R(0.46), 0.46], [R(1.2), 1.2], [top, h], [top * 0.7, h + 0.035], [0, h + 0.055]], seg);
  poleNumber(m, 1.5, R(1.5), 0.06);
  mat(m, COAT, 0xa9adb0); bbox(m, 0, 0.85, -R(0.85) + 0.004, r * 1.1, 0.36, 0.03, 0.008);
  mat(m, 'stainless'); m.box(0, 0.95, -R(0.85) - 0.012, 0.02, 0.02, 0.01);
  galv(m); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78; bolt(m, Math.cos(a) * (r + 0.04), 0.03, Math.sin(a) * (r + 0.04), 0.014); }
}

/** Mast column on a bolted flange. */
function column(m: MeshBuilder, h: number, hi: boolean) {
  const seg = hi ? 14 : 6;
  mat(m, 'concreteWeathered', 0xffffff, 0.9);
  const BAND = 0.85, rb = 0.16 - (0.01 * (BAND - 0.4)) / 2.1;
  if (!hi) {
    m.cyl(0, -0.2, 0, 0.42, 0.38, 0.31, seg, true);
    mat(m, COAT, FOOT); m.cyl(0, 0.11, 0, 0.175, rb + 0.01, BAND - 0.11, seg, false);
    mat(m, COAT, SHAFT); m.cyl(0, BAND, 0, rb, NECK_R, h - BAND, seg, false); return;
  }
  lathe(m, [[0.42, -0.2, 0.7], [0.4, 0.08], [0.37, 0.11], [0, 0.11, 0.8]], 10);
  // black base band, as on every signal pole
  mat(m, COAT, FOOT);
  lathe(m, [[0.27, 0.11, 0.7], [0.27, 0.15], [0.16, 0.15, 0.6], [0.16, 0.4], [rb, BAND]], seg);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (const k of [-1, 1]) face(m, [c * 0.15, 0.15, s * 0.15], [c * 0.25, 0.15, s * 0.25], [c * 0.25, 0.17, s * 0.25], [c * 0.155, 0.38, s * 0.155], [-s * k, 0, c * k]);
  }
  mat(m, COAT, SHAFT);
  lathe(m, [[rb, BAND], [0.15, 2.5], [NECK_R, h]], seg);
  galv(m); for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2; bolt(m, Math.cos(a) * 0.22, 0.15, Math.sin(a) * 0.22, 0.02); }
  mat(m, COAT, 0xa9adb0); bbox(m, 0, 1.2, -0.153, 0.16, 0.45, 0.04, 0.01);
  poleNumber(m, 1.85, 0.152, 0.09);
}

/** Drop from the arm axis to the foot of the curved neck, where it meets the column. */
export const NECK = 2.2;
/** Radius of the column where the neck joins it. */
const NECK_R = 0.115;

/**
 * Curved outreach arm along +X: the tube rises from the column, sweeps through a quarter bend and
 * runs level at y = 0. A pierced web braces the inside of the bend.
 */
function arm(m: MeshBuilder, len: number, hi: boolean) {
  const seg = hi ? 10 : 5, n = finer() ? 16 : hi ? 10 : 4, R = 1.7;
  // outer chord: centre (R, -R), angle from pointing -X to pointing +Y
  const outer = (t: number) => { const a = (t * Math.PI) / 2; return [R - R * Math.cos(a), -R + R * Math.sin(a)]; };
  // inner chord leaves the column lower and meets the arm further out
  const reach = Math.min(3.4, len - 1.5), low = -NECK + 0.05;
  const inner = (t: number) => { const a = (t * Math.PI) / 2; return [reach - (reach - 0.06) * Math.cos(a), low * (1 - Math.sin(a))]; };
  mat(m, COAT, SHAFT);
  const pts = [[0, -NECK - 0.05, 0], ...Array.from({ length: n + 1 }, (_, i) => [...outer(i / n), 0]), [len, 0, 0]];
  pipe(m, pts, pts.map((_, i) => (i === pts.length - 1 ? 0.065 : NECK_R - (0.02 * i) / (n + 1))), seg, true);
  const k = finer() ? 16 : hi ? 10 : 4;
  const brace = Array.from({ length: k + 1 }, (_, i) => [...inner(i / k), 0]);
  pipe(m, brace, 0.055, hi ? 6 : 3);
  const both = (a: number[], b: number[], c: number[], d: number[]) => { for (const s of [-1, 1]) face(m, [a[0], a[1], s * 0.012], [b[0], b[1], s * 0.012], [c[0], c[1], s * 0.012], [d[0], d[1], s * 0.012], [0, 0, s]); };
  if (!hi) { for (let i = 0; i < k; i++) both(outer(i / k), outer((i + 1) / k), inner((i + 1) / k), inner(i / k)); return; }
  // web cells, each pierced by a round hole sized to the gap between the chords
  const cells = 6;
  for (let i = 0; i < cells; i++) {
    const t0 = i / cells, t1 = (i + 1) / cells, A = outer(t0), B = outer(t1), C = inner(t1), D = inner(t0);
    const cx = (A[0] + B[0] + C[0] + D[0]) / 4, cy = (A[1] + B[1] + C[1] + D[1]) / 4;
    const gap = Math.hypot((A[0] + B[0] - C[0] - D[0]) / 2, (A[1] + B[1] - C[1] - D[1]) / 2), wid = Math.min(Math.hypot(B[0] - A[0], B[1] - A[1]), Math.hypot(C[0] - D[0], C[1] - D[1]));
    const r = Math.min(gap / 2 - 0.1, wid / 2 - 0.04);
    if (r < 0.04) { both(A, B, C, D); continue; }
    const ring: number[][] = [], Q = [A, B, C, D];
    for (let q = 0; q < 4; q++) for (let j = 0; j < 3; j++) { const P = Q[q], N = Q[(q + 1) % 4]; ring.push([P[0] + ((N[0] - P[0]) * j) / 3, P[1] + ((N[1] - P[1]) * j) / 3]); }
    const hole = ring.map((p) => { const l = Math.hypot(p[0] - cx, p[1] - cy); return [cx + ((p[0] - cx) / l) * r, cy + ((p[1] - cy) / l) * r]; });
    for (let j = 0; j < ring.length; j++) { const o = (j + 1) % ring.length; both(ring[j], ring[o], hole[o], hole[j]); }
  }
  // bolted splice where the neck meets the column
  lathe(m, [[NECK_R, -NECK - 0.12, 0.7], [NECK_R + 0.05, -NECK - 0.1], [NECK_R + 0.05, -NECK - 0.04], [NECK_R, -NECK - 0.02, 0.7]], 12);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; galv(m); m.box(Math.cos(a) * 0.14, -NECK - 0.14, Math.sin(a) * 0.14, 0.025, 0.12, 0.025); }
}

function signPost(m: MeshBuilder, h: number, r: number, hi: boolean) {
  const seg = hi ? 10 : 5;
  galv(m);
  if (!hi) { m.cyl(0, -0.1, 0, r, r, h + 0.1, seg, false); return; }
  lathe(m, [[r, -0.1], [r, 0.3], [r, 0.9], [r, h]], seg);
  mat(m, 'plastic', 0x55585a); lathe(m, [[r + 0.004, h - 0.02], [r + 0.004, h + 0.01], [r * 0.6, h + 0.025], [0, h + 0.03]], seg);
  mat(m, 'concrete', 0xe0e0e0, 0.9); lathe(m, [[r + 0.1, -0.1, 0.8], [r + 0.09, 0.02], [r + 0.07, 0.035], [r, 0.04, 0.5]], 10);
  if (finer() && r >= 0.05) {
    // bolted base plate and sleeve on the posts of a large board
    galv(m, 0.8); bbox(m, 0, 0.05, 0, r * 4, 0.03, r * 4, 0.006);
    lathe(m, [[r + 0.012, 0.06, 0.7], [r + 0.012, 0.5], [r, 0.52]], seg);
    for (const i of [-1, 1]) for (const j of [-1, 1]) bolt(m, i * r * 1.5, 0.065, j * r * 1.5, 0.014);
  }
}

/**
 * Back of a sign plate whose face lies at z = 0: folded aluminium edge, rear stiffener channels,
 * band clamps to each post at depth `gap`.
 */
function signBack(m: MeshBuilder, shape: Shape, w: number, h: number, posts: number, gap: number, hi: boolean) {
  const o = heroOutline(shape, w, h, hi), disc = shape === 'disc', t = 0.022;
  alu(m);
  if (!hi) { slab(m, o, 0.003, t, 'back', false); return; }
  plate(m, o, 0.004, t, 0, 'back', disc);
  rim(m, o, 0.006, 0.012, 0.012, disc);
  const xs = posts === 2 ? [-w * 0.3, w * 0.3] : [0];
  const rows = h > 1.3 ? [-0.32, 0, 0.32] : h > 0.45 ? [-0.24, 0.24] : [0];
  const pr = postRadius(posts === 2, w);
  for (const f of rows) {
    const y = f * h + (shape === 'tri' ? -h * 0.12 : 0);
    const half = shape === 'disc' || shape === 'oct' ? Math.sqrt(Math.max(0, (w / 2) ** 2 - y * y)) : shape === 'tri' ? (w / 2) * (0.5 - y / h) : shape === 'itri' ? (w / 2) * (0.5 + y / h) : w / 2;
    const cw = Math.max(0.15, half * 2 - 0.12);
    mat(m, 'aluminium', 0xd0d0d0, 0.9);
    // omega channel
    m.box(0, y - 0.02, t + 0.012, cw, 0.04, 0.024, true);
    back(m, -cw / 2, y - 0.035, cw / 2, y + 0.035, t + 0.004);
    for (const x of xs) {
      galv(m, 0.85);
      m.box(x, y - 0.03, (t + 0.024 + gap) / 2, 0.07, 0.06, Math.max(0.01, gap - t - 0.024), true);
      clamp(m, x, y, gap, pr, true);
    }
  }
  if (finer() && posts === 2 && shape === 'rect') {
    // extruded planks, uprights and cross bracing behind a large board
    mat(m, 'aluminium', 0x9a9c9c, 0.8);
    for (let y = -h / 2 + 0.3; y < h / 2 - 0.1; y += 0.3) back(m, -w / 2 + 0.03, y, w / 2 - 0.03, y + 0.012, t + 0.002);
    galv(m, 0.85);
    for (const x of [-w * 0.45, 0, w * 0.45]) m.box(x, -h / 2 + 0.06, t + 0.035, 0.05, h - 0.12, 0.03, true);
    m.tube([xs[0], -h * 0.3, gap + 0.02], [xs[1], h * 0.3, gap + 0.02], 0.018, 0.018, 4);
    m.tube([xs[0], h * 0.3, gap + 0.02], [xs[1], -h * 0.3, gap + 0.02], 0.018, 0.018, 4);
    if (w > 1.8) {
      // tie beam between the posts, seen from the road
      m.box(0, -h / 2 - 0.55, gap, w * 0.6, 0.08, 0.06, true);
      for (const x of xs) m.box(x, -h / 2 - 0.58, gap, 0.2, 0.14, 0.2, true);
    }
  }
  if (finer() && shape === 'rect' && w > 1.2) {
    // heavier frame standing around the face
    alu(m); rim(m, heroOutline('rect', w + 0.06, h + 0.06), 0.01, 0.03, 0.03);
  }
  // maker's label
  mat(m, 'paint', 0xd8d8d0); face(m, [-0.05 + w * 0.12, -0.03, t + 0.002], [0.05 + w * 0.12, -0.03, t + 0.002], [0.05 + w * 0.12, 0.03, t + 0.002], [-0.05 + w * 0.12, 0.03, t + 0.002], [0, 0, 1]);
}

/** Double-sided street name blade centred on the origin, with an extruded frame. */
function bladeBody(m: MeshBuilder, w: number, h: number, hi: boolean) {
  alu(m);
  const o = heroOutline('rect', w + 0.03, h + 0.03, hi);
  if (!hi) { m.box(0, -h / 2, 0, w, h, 0.03); return; }
  plate(m, o, -0.016, 0.016, 0);
  for (const s of [-1, 1]) m.box(0, s * (h / 2 + 0.012) - 0.011, 0, w + 0.03, 0.022, 0.044, true);
}

/** Bracket joining a blade to its post; the blade lies toward -X. */
function bladeMount(m: MeshBuilder, h: number, r: number) {
  for (const s of [-1, 1]) { clamp(m, 0, s * h * 0.3, 0, r, true); galv(m); m.box(-r - 0.04, s * h * 0.3 - 0.025, 0, 0.1, 0.05, 0.05, true); }
}

/** Radius of the posts carrying a plate `w` wide. */
export const postRadius = (twin: boolean, w: number) => (twin ? (w > 2.4 ? 0.075 : 0.05) : 0.04);

/** Zebra crossing beacon post: black and white bands under a collar. The globe is a lamp. */
function beacon(m: MeshBuilder, hi: boolean) {
  const n = 9, sh = BEACON_H / n, seg = hi ? 12 : 6;
  for (let i = 0; i < n; i++) {
    mat(m, COAT, i % 2 ? 0xf0f0ea : FOOT);
    const y = i * sh - (i ? 0 : 0.1);
    lathe(m, [[0.06, y], [0.06, (i + 1) * sh]], seg);
  }
  mat(m, COAT, FOOT);
  lathe(m, hi ? [[0.06, BEACON_H - 0.05], [0.075, BEACON_H - 0.04], [0.075, BEACON_H], [0.12, BEACON_H + 0.06], [0.12, BEACON_H + 0.09], [0, BEACON_H + 0.09]] : [[0.07, BEACON_H], [0.11, BEACON_H + 0.07]], seg);
  if (hi) lathe(m, [[0.13, -0.1, 0.6], [0.13, 0.03], [0.065, 0.06, 0.7]], seg);
}
export const BEACON_H = 2.75;

/** Enforcement camera housing on its post, with a cabinet behind. */
function camera(m: MeshBuilder, hi: boolean) {
  const b = hi ? 0.03 : 0, y = 3.35;
  mat(m, COAT, 0x8d9296); m.cyl(0, -0.1, 0, 0.12, 0.1, 3.5, hi ? 12 : 6, false);
  mat(m, COAT, 0xd9a02a); bbox(m, 0, y + 0.38, 0, 0.55, 0.75, 0.7, b);
  mat(m, COAT, 0xdddddd); bbox(m, 0, y + 0.78, -0.06, 0.65, 0.05, 0.92, hi ? 0.012 : 0);
  mat(m, 'glassOpaque', 0x888888); front(m, -0.2, y + 0.38, 0.2, y + 0.65, -0.356);
  mat(m, 'glassOpaque', 0xffffff); front(m, -0.16, y + 0.1, 0.16, y + 0.3, -0.356);
  if (!hi) return;
  mat(m, COAT, FOOT);
  for (const [w, y0, y1] of [[0.2, 0.38, 0.65], [0.16, 0.1, 0.3]]) {
    m.box(0, y + y1, -0.38, w * 2 + 0.06, 0.03, 0.07, true); m.box(0, y + y0 - 0.03, -0.365, w * 2 + 0.06, 0.03, 0.03);
    for (const s of [-1, 1]) m.box(s * (w + 0.015), y + y0, -0.365, 0.03, y1 - y0, 0.03);
  }
  galv(m); lathe(m, [[0.22, -0.1, 0.6], [0.22, 0.05], [0.13, 0.06, 0.7]], 10);
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78; bolt(m, Math.cos(a) * 0.18, 0.05, Math.sin(a) * 0.18, 0.018); }
  mat(m, COAT, 0x9c9a90); bbox(m, 0, 0.95, 0.29, 0.45, 0.7, 0.3, 0.015);
  mat(m, 'stainless'); m.box(0.15, 0.92, 0.445, 0.03, 0.08, 0.02);
  for (const yy of [0.75, 1.15]) clamp(m, 0, yy, 0, 0.115, true);
}

/** Footing of a gantry leg: plinth, flange, gussets, anchor bolts and an access hatch. */
function footing(m: MeshBuilder, r: number) {
  mat(m, 'concreteWeathered', 0xe0dcd4, 0.9); lathe(m, [[r + 0.22, -0.4, 0.7], [r + 0.2, 0.28], [r + 0.16, 0.33], [0, 0.33, 0.8]], 12);
  galv(m); lathe(m, [[r + 0.12, 0.33, 0.7], [r + 0.12, 0.38], [r, 0.38, 0.6]], 12);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    galv(m, 0.9);
    for (const k of [-1, 1]) face(m, [c * (r - 0.01), 0.38, s * (r - 0.01)], [c * (r + 0.11), 0.38, s * (r + 0.11)], [c * (r + 0.11), 0.41, s * (r + 0.11)], [c * (r - 0.01), 0.7, s * (r - 0.01)], [-s * k, 0, c * k]);
    const q = a + Math.PI / 8; bolt(m, Math.cos(q) * (r + 0.065), 0.38, Math.sin(q) * (r + 0.065), 0.022);
  }
  galv(m, 0.85, 0.85); bbox(m, 0, 1.6, -r + 0.01, r * 0.9, 0.45, 0.05, 0.01);
}

/** Board clamped in front of a mast arm whose axis runs through the origin along X. */
function armBoard(m: MeshBuilder, w: number, h: number, hi: boolean) {
  alu(m);
  if (!hi) { m.box(0, -h / 2, -0.16, w, h, 0.04, true); return; }
  plate(m, heroOutline('rect', w, h), -0.178, -0.15, 0, 'back');
  rim(m, heroOutline('rect', w + 0.03, h + 0.03), -0.17, 0.02, 0.025);
  galv(m, 0.85);
  for (const k of [-0.32, 0.32]) {
    m.box(k * w, -h * 0.42, -0.13, 0.06, h * 0.84, 0.04, true);
    m.box(k * w, -0.11, -0.02, 0.08, 0.22, 0.24, true);
  }
  if (finer()) {
    // outriggers above and below the board, visible from the road
    for (const s of [-1, 1]) m.tube([-w / 2 - 0.1, s * (h / 2 + 0.06), -0.12], [w / 2 + 0.1, s * (h / 2 + 0.06), -0.12], 0.03, 0.03, 6);
    for (const k of [-0.5, 0, 0.5]) m.tube([k * (w + 0.16), -h / 2 - 0.08, -0.12], [k * (w + 0.16), h / 2 + 0.08, -0.12], 0.03, 0.03, 6);
  }
}

/** Signal controller cabinet on a concrete plinth, doors facing -Z. */
function cabinet(m: MeshBuilder, hi: boolean) {
  const b = hi ? 0.02 : 0;
  mat(m, 'concreteWeathered', 0xe8e4dc, 0.9); bbox(m, 0, 0.02, 0, 1.3, 0.44, 0.7, b);
  mat(m, COAT, 0xa7ada8); bbox(m, 0, 0.94, 0, 1.1, 1.4, 0.52, b);
  mat(m, COAT, 0x9aa09b); bbox(m, 0, 1.67, 0, 1.2, 0.07, 0.62, hi ? 0.015 : 0);
  mat(m, 'paint', 0x3a3d3c); front(m, -0.008, 0.3, 0.008, 1.58, -0.264);
  mat(m, 'paint', 0xd8b030); front(m, 0.18, 1.2, 0.36, 1.36, -0.264);
  if (!hi) return;
  for (const s of [-1, 1]) {
    mat(m, COAT, 0xadb3ae); bbox(m, s * 0.27, 0.94, -0.265, 0.5, 1.26, 0.02, 0.006);
    mat(m, 'paint', 0x4a4e4c); for (let i = 0; i < 5; i++) m.box(s * 0.27, 0.42 + i * 0.05, -0.278, 0.3, 0.02, 0.012);
    mat(m, 'stainless'); m.box(s * 0.07, 0.95, -0.285, 0.025, 0.14, 0.025);
    for (const y of [0.5, 1.3]) m.box(s * 0.525, y, -0.27, 0.02, 0.1, 0.03);
  }
  mat(m, 'paint', 0xd8b030); front(m, 0.18, 1.2, 0.36, 1.36, -0.279);
  mat(m, 'paint', 0xe8e8e0); front(m, -0.38, 1.25, -0.16, 1.38, -0.279);
}

/** Traffic camera on a short bracket above a mast arm. */
function eye(m: MeshBuilder, hi: boolean) {
  galv(m); m.cyl(0, 0, 0, 0.035, 0.03, 0.5, hi ? 8 : 4, false);
  mat(m, COAT, 0xdcdcd8); bbox(m, 0, 0.58, -0.08, 0.18, 0.18, 0.46, hi ? 0.025 : 0);
  mat(m, 'glassOpaque', 0xffffff); front(m, -0.06, 0.52, 0.06, 0.64, -0.315);
  if (hi) { mat(m, COAT, 0xe6e6e2); m.box(0, 0.675, -0.12, 0.22, 0.015, 0.56, true); mat(m, 'rubber'); pipe(m, bend([0, 0.5, 0.12], [0.05, 0.2, 0.25], [0.2, 0.05, 0.05], 4), 0.012, 4); }
}

/** Junction box strapped to a mast column, with conduit running up to the arm. */
function junctionBox(m: MeshBuilder, hi: boolean) {
  mat(m, COAT, 0x9da3a0); bbox(m, 0, 0, -0.26, 0.34, 0.46, 0.2, hi ? 0.015 : 0);
  galv(m, 0.85); m.tube([0.08, 0.2, -0.2], [0.08, 1.6, -0.17], 0.025, 0.025, hi ? 6 : 3);
  if (!hi) return;
  m.tube([-0.08, -0.2, -0.2], [-0.08, -1.4, -0.2], 0.025, 0.025, 6);
  mat(m, 'paint', 0xd8b030); front(m, -0.06, 0.02, 0.06, 0.12, -0.364);
  mat(m, 'stainless'); m.box(0.12, -0.12, -0.365, 0.02, 0.06, 0.015);
}

/** Parts shared across the city; their occlusion is baked once. */
const SHARED = new Set(['cabinet', 'eye', 'jbox', 'head', 'hhead', 'walk', 'button', 'pole', 'beacon', 'camera', 'footing']);
export function warmParts(rich = false) { for (const k of ['head', 'hhead', 'walk', 'button', 'pole:3.75:0.085', 'pole:3.45:0.085', 'beacon']) part(k, true, rich); }

/** `rich` builds the finer variant used on the high tiers. */
export function part(key: string, hi: boolean, rich = false): MeshData {
  const [kind, ...a] = key.split(':'), n = a.map(Number), fine = hi && rich;
  return model(`${key}#${fine ? 2 : +hi}`, (m) => {
    switch (kind) {
      case 'head': vehicleHead(m, hi, false); break;
      case 'hhead': vehicleHead(m, hi, true); break;
      case 'walk': walkHead(m, hi); break;
      case 'button': if (hi) button(m); break;
      case 'pole': pole(m, n[0], n[1], hi); break;
      case 'column': column(m, n[0], hi); break;
      case 'arm': arm(m, n[0], hi); break;
      case 'post': signPost(m, n[0], n[1], hi); break;
      case 'back': signBack(m, a[0] as Shape, n[1], n[2], n[3], n[4], hi); break;
      case 'blade': bladeBody(m, n[0], n[1], hi); break;
      case 'mount': if (hi) bladeMount(m, n[0], n[1] || 0.04); break;
      case 'beacon': beacon(m, hi); break;
      case 'camera': camera(m, hi); break;
      case 'footing': if (hi) footing(m, n[0]); break;
      case 'board': armBoard(m, n[0], n[1], hi); break;
      case 'cabinet': cabinet(m, hi); break;
      case 'eye': eye(m, hi); break;
      case 'jbox': junctionBox(m, hi); break;
    }
  }, (d) => {
    if (kind === 'cabinet' || kind === 'post' || kind === 'pole' || kind === 'column' || kind === 'beacon') grime(d, kind === 'column' ? 1.2 : 0.8);
    if (hi && SHARED.has(kind)) bakeAO(d, 0.3, 0.7, kind === 'pole' || kind === 'beacon' || kind === 'camera' || kind === 'footing' || kind === 'cabinet');
    if (hi && (kind === 'head' || kind === 'hhead' || kind === 'walk' || kind === 'camera' || kind === 'eye')) dust(d);
    if (!SHARED.has(kind) && hi && (kind === 'column' || kind === 'post')) {
      // contact darkening without a per-size bake
      for (let v = 0; v < d.position.length / 3; v++) d.color[v * 4 + 3] *= 0.7 + 0.3 * Math.min(1, Math.max(0, d.position[v * 3 + 1]) / 0.5);
    }
  }, fine ? 1.5 : 1);
}
