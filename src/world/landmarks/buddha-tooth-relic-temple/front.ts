// Forecourt: mountain gate, bell and drum towers and the walled wings that join them to the main block.
import type { Vec2 } from '../_kit/kit';
import type { G, P } from './g';
import { M } from './mats';
import { BELL, COURT_X, GATE, GFZ, Y, rect, sq } from './plan';
import { cap, edges, skirt, xieshan } from './roof';
import { bay, balcony, column, cornerSet, dougong, run, type Run } from './walls';
import { plaque } from './signs';

const SX = [-1, 1];
export const WING = { x0: GATE.b + 0.3, x1: COURT_X, z0: GFZ - 0.5, z1: BELL.z + BELL.h + 0.6, h: 4.6 };

function bellTower(g: G, s: number) {
  const { x, z, h } = BELL, cx = s * x, r = sq(cx, z, h), y = Y.s0 + 0.1;
  const st: Run = { h: 3.1, br: 0.85, out: 1.0, sill: 0.6, head: 0, light: 0.95, rich: true };
  // white core under the tower
  g.ao = 0.8; g.li = 0.5;
  g.box(M.cream, cx - h + 0.2, cx + h - 0.2, WING.h, y - 0.6, z - h + 0.2, z + h - 0.2, 'tb');
  balcony(g, r, y, 0.95, { t: 0.6, corbels: 2.5 });
  for (const e of edges(r)) g.along(e.a, e.b, y, (len) => {
    const H = 2.75;
    bay(g, 0, len, 'w', { h: H + 0.3, br: 0, sill: 0.7, head: 0, col: 0.7, detail: 1 }, 1.1);
    g.ao = 0.7; g.li = 0.9;
    g.box(M.red, 0, len, H, H + 0.5, -0.1, 0.15, 'kt');
    if (g.lod < 2) {
      g.front(M.redDark, 0, len, H + 0.5, H + 1.8, 0);
      column(g, 0, 0, 0, H + 0.3, 0.25, 1, true);
      dougong(g, 0, H + 0.4, 0, st.br, 1.1, 1, s < 0 || e.b[0] > e.a[0]);
      for (const bx of [0.5, len / 2]) g.light('eave', 0.9, [bx - 0.5, H + 0.3, 1.6], [bx - 0.5, H + 2, 0.2], [bx + 0.5, H + 0.3, 1.6]);
      dougong(g, len / 2, H + 0.4, 0, st.br, 1.1, 1);
      g.ao = 0.6; g.li = 1;
      g.box(M.red, -1.2, len + 1.2, H + 1.1, H + 1.4, 0.95, 1.25, 'kt');
    } else g.front(M.red, 0, len, H, H + 1.8, 0);
    cornerSet(g, 0, 0, H + 0.45, -Math.PI / 4, 0.9, 1.0, 1);
  });
  cap(g, M.redDark, r, y + 4.4, true);
  const o = h + 1.95;
  g.at(cx, 0, z, Math.PI / 2, () => xieshan(g, 0, 0, y + 4.15, o, o, { rise: 2.6, split: 0.55, lift: 0.5, reach: 4.3, soffit: 2.0, chiwen: 0.8, light: 0.9, fine: s < 0 }));
}

function wing(g: G, s: number) {
  const { x0, x1, z0, z1, h } = WING;
  const [a, b] = s > 0 ? [x0, x1] : [-x1, -x0];
  const r = rect(a, b, z0, z1);
  for (const e of edges(r)) g.along(e.a, e.b, 0, (len) => {
    g.ao = 0.85; g.li = 0.6;
    g.front(M.stoneDark, -0.1, len + 0.1, -3, 0.6, 0.08);
    g.flat(M.stone, 0, len, 0, 0.08, 0.6);
    g.push(0, Y.floor, 0);
    const outer = Math.abs(Math.abs(e.a[0]) - x1) < 0.01 && Math.abs(Math.abs(e.b[0]) - x1) < 0.01;
    const H = h - Y.floor;
    if (e.b[0] < e.a[0]) { g.pop(); return; } // buried in the main block
    if (outer) run(g, len, { h: H, br: 0, n: 4, fill: s > 0 ? 'rwdr' : 'pdpr', head: 3.2, sill: 0.15, light: 0.6, detail: s < 0 ? 2 : 1 });
    else if (e.b[0] > e.a[0]) {
      // plain front wall with a side door at its outer end
      g.at(s > 0 ? 0 : len * 0.62, 0, 0, 0, () => run(g, len * 0.38, { h: H, br: 0, n: 1, fill: 'd', head: 3.0, light: 0.7, detail: 2 }));
      g.ao = 0.95; g.li = 0.8;
      g.light('up', 0.8, [s > 0 ? len * 0.69 : len * 0.31, 0.3, 1.0], [s > 0 ? len * 0.69 : len * 0.31, H, 0]);
      const [p, q] = s > 0 ? [len * 0.38, len] : [0, len * 0.62];
      g.front(M.cream, p, q, 0, H, 0);
      if (g.lod === 0) {
        g.bar(M.red, p, q, H - 0.3, H, 0, 0.1);
        g.bar(M.trim, p, q, 3.0, 3.2, 0, 0.08);
        g.bar(M.trim, (p + q) / 2 - 0.08, (p + q) / 2 + 0.08, 3.2, H - 0.3, 0, 0.06);
        const k = s > 0 ? q - 0.15 : p + 0.15;
        g.cyl(M.red, k, 0.05, 0, H, 0.2, 7, 0.2, -2, 2);
      } else g.front(M.red, p, q, H - 0.3, H, 0.1);
    } else {
      // inner face toward the court, with commemorative tablet
      run(g, len, { h: H, br: 0, n: 3, fill: 'pwp', head: 3.0, sill: 1.0, light: 0.7, detail: 2 });
    }
    g.pop();
  });
  skirt(g, r, h + 0.15, { over: 1.3, run: 2.4, rise: 1.15, lift: 0.3, capTop: M.deck, light: 0.6, fine: true, skip: (e) => e.b[0] < e.a[0] });
}

/** Vajra guardian: bare-chested, one fist raised, a carved ribbon looping behind the head. */
function guardian(g: G, x: number, z: number, s: number) {
  g.at(x, 0, z, 0, () => {
    g.ao = 0.9; g.li = 0.7;
    g.light('up', 0.8, [0, 0.2, 1.3], [0, 2.5, 0]);
    g.box(M.stoneDark, -0.6, 0.6, -0.5, 0.75, -0.5, 0.5, 'b');
    if (g.lod === 2) return;
    const st = M.carved;
    if (g.lod === 1) { g.cyl(st, 0, 0, 0.75, 2.5, 0.4, 6, 0.3); g.blob(st, 0, 2.7, 0, 0.18, 0.2, 0.18, 6, 3); return; }
    const tube = (m: typeof st, pts: P[], r: number, r1 = r, radial = 10) => g.kit((b) => b.tube(m, pts, (t) => r + (r1 - r) * t, { radial, caps: true }));
    // rough rock plinth
    g.loft(st, [[0.75, 0.56, 0.46], [0.9, 0.6, 0.48], [1.02, 0.5, 0.4], [1.1, 0.36, 0.28], [1.12, 0.01, 0.01]], 14, 0.1);
    // legs in a wide stance
    for (const k of SX) {
      const fz = k === s ? 0.12 : -0.02;
      g.loft(st, [[1.05, 0.09, 0.17, k * 0.3, fz + 0.08], [1.14, 0.08, 0.1, k * 0.3, fz], [1.35, 0.12, 0.12, k * 0.29, fz - 0.02], [1.55, 0.12, 0.13, k * 0.26, fz + 0.04], [1.8, 0.17, 0.18, k * 0.18, 0]], 10);
    }
    // draped skirt
    g.loft(st, [[1.22, 0.4, 0.28], [1.3, 0.43, 0.3], [1.5, 0.41, 0.3], [1.7, 0.37, 0.28], [1.88, 0.31, 0.25]], 21, 0.06);
    g.loft(st, [[1.84, 0.32, 0.26], [1.9, 0.35, 0.28], [1.96, 0.32, 0.26]], 14);
    g.plate(st, [[0, 1.3], [0.1, 1.45], [0.14, 1.86], [-0.14, 1.86], [-0.1, 1.45]], 0.27, 0.32);
    // torso: belly, chest, shoulders, neck and head as one form
    g.loft(st, [[1.94, 0.31, 0.25], [2.05, 0.32, 0.28, 0, 0.03], [2.16, 0.31, 0.25, 0, 0.01], [2.3, 0.37, 0.26], [2.42, 0.4, 0.22], [2.5, 0.26, 0.17], [2.56, 0.12, 0.12, 0, 0.02],
      [2.62, 0.13, 0.15, 0, 0.05], [2.72, 0.16, 0.18, 0, 0.05], [2.82, 0.15, 0.17, 0, 0.04], [2.9, 0.09, 0.1, 0, 0.03], [2.93, 0.01, 0.01, 0, 0.03]], 16);
    for (const k of SX) {
      g.blob(st, k * 0.15, 2.31, 0.2, 0.14, 0.1, 0.08, 10, 6);
      g.blob(st, k * 0.38, 2.4, 0, 0.14, 0.14, 0.14, 10, 6);
      g.blob(st, k * 0.16, 2.72, 0.04, 0.03, 0.06, 0.04, 6, 4);
    }
    g.blob(st, 0, 2.71, 0.23, 0.03, 0.05, 0.04, 6, 4);
    g.blob(st, 0, 2.77, 0.2, 0.11, 0.025, 0.04, 8, 3);
    g.loft(st, [[2.88, 0.08, 0.08, 0, 0.02], [2.98, 0.07, 0.07, 0, 0.02], [3.06, 0.01, 0.01, 0, 0.02]], 8);
    // one hand on the hip, the other raised overhead
    tube(st, [[s * 0.4, 2.4, 0], [s * 0.56, 2.2, 0.02], [s * 0.6, 2.05, 0.06]], 0.12, 0.1);
    tube(st, [[s * 0.6, 2.05, 0.06], [s * 0.48, 1.98, 0.14], [s * 0.34, 1.95, 0.18]], 0.1, 0.07);
    g.blob(st, s * 0.6, 2.05, 0.06, 0.1, 0.1, 0.1, 8, 5);
    tube(st, [[-s * 0.4, 2.42, 0], [-s * 0.55, 2.6, 0.05], [-s * 0.6, 2.78, 0.1]], 0.12, 0.1);
    tube(st, [[-s * 0.6, 2.78, 0.1], [-s * 0.52, 2.98, 0.14], [-s * 0.4, 3.12, 0.16]], 0.1, 0.075);
    g.blob(st, -s * 0.6, 2.78, 0.1, 0.1, 0.1, 0.1, 8, 5);
    g.blob(st, -s * 0.37, 3.16, 0.16, 0.09, 0.09, 0.09, 8, 6);
    // flat carved ribbon
    const ribbon = (pts: P[], w: number) => {
      const E = pts.map((A, i) => {
        const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
        const at = (k: number, dz = 0): P => [A[0] - (dy / l) * w * k, A[1] + (dx / l) * w * k, A[2] + dz];
        return [at(-1), at(1), at(0.5, 0.01), at(1, 0.01)];
      });
      for (let i = 0; i < E.length - 1; i++) {
        const [A, B] = [E[i], E[i + 1]];
        g.quad2(st, A[0], B[0], B[1], A[1]);
        g.quad(M.frame, A[3], B[3], B[2], A[2]);
      }
    };
    const loop: P[] = [];
    for (let i = 0; i <= 28; i++) { const t = -0.6 + (i / 28) * (Math.PI + 1.2), rr = 0.5 + 0.03 * Math.sin(t * 6); loop.push([Math.cos(t) * rr, 2.78 + Math.sin(t) * rr * 1.1, -0.16]); }
    ribbon(loop, 0.05);
    for (const k of SX) {
      const tail: P[] = [];
      for (let i = 0; i <= 20; i++) { const t = i / 20; tail.push([k * (0.42 + 0.14 * Math.sin(t * 7) + 0.1 * t), 2.5 - t * 1.4, -0.16 + 0.3 * t]); }
      ribbon(tail, 0.05);
    }
  });
}

function gate(g: G) {
  const { z, back, a, b, eave } = GATE, H = 4.75, F = 0.2;
  const cx = [-b, -a, a, b];
  // floor and step
  g.ao = 0.9; g.li = 0.6;
  g.box(M.granite, -b - 0.3, b + 0.3, -3, F, back - 0.5, z + 1.0, 'b');
  for (const zz of [z, back]) for (const x of cx) {
    g.at(0, F, 0, 0, () => {
      column(g, x, zz, 0, H, 0.3, 1.1, true);
      if (g.lod === 2) { g.ao = 0.8; g.li = 0.8; g.box(M.red, x - 0.3, x + 0.3, 0, H, zz - 0.3, zz + 0.3, 'tb'); }
      if (g.lod === 0) { g.ao = 0.8; g.li = 0.5; g.lathe(M.stone, x, 0, zz, [[0.45, 0], [0.47, 0.15], [0.32, 0.3]], 10); }
    });
  }
  // beams and side walls
  g.ao = 0.75; g.li = 0.9;
  for (const zz of [z, back]) g.box(M.red, -b - 0.2, b + 0.2, H - 0.45, H + 0.15, zz - 0.2, zz + 0.2, 't');
  for (const s of SX) {
    g.box(M.red, s * b - 0.15, s * b + 0.15, H - 0.45, H + 0.15, back, z, 't');
    if (g.lod === 0) { g.box(M.red, s * a - 0.15, s * a + 0.15, H - 0.4, H, back, z, 't'); }
  }
  g.ao = 1; g.li = 0.9;
  g.flat(M.coffer, -b, b, back, z, H + 0.1, false);
  const frame = rect(-b, b, back, z);
  for (const e of edges(frame)) g.along(e.a, e.b, H + 0.15, (len) => {
    g.ao = 0.7; g.li = 0.9;
    g.front(M.redDark, 0, len, 0, eave - H + 0.9, -0.05);
    const br = eave - H + 0.25;
    const xs = len > 8 ? [0, b - a, b + a] : [0];
    for (const x of xs) dougong(g, x, 0.05, 0, Math.min(1.4, br), 1.5, 1.1, true, 1.15);
    cornerSet(g, 0, 0, 0.05, -Math.PI / 4, 1.4, 1.3, 1.1);
    for (const x of xs) { const bx = Math.max(0.6, x); g.light('eave', 1.1, [bx - 0.6, -0.1, 1.9], [bx - 0.6, 2, 0.2], [bx + 0.6, -0.1, 1.9]); }
    g.ao = 0.6; g.li = 1.1;
    if (g.lod < 2) {
      g.box(M.red, -1.6, len + 1.6, 1.25, 1.6, 1.3, 1.65, 'kt');
      if (g.lod === 0) g.box(M.red, -0.4, len + 0.4, 0.6, 0.85, 0, 0.6, 'kt');
    }
  });
  const hz = (z - back) / 2 + 2.4, hx = b + 2.4;
  g.light('down', 1.2, [-b + 1, H - 0.3, (z + back) / 2], [-b + 1, 0, (z + back) / 2], [b - 1, H - 0.3, (z + back) / 2]);
  xieshan(g, 0, (z + back) / 2, eave, hx, hz, { rise: 2.9, split: 0.54, lift: 0.5, reach: 5.5, chiwen: 1.45, soffit: 2.5, light: 1.1, fine: true });
  plaque(g, 0, 0, H + 0.85, z + 0.75, 0, 2.3);
  // five-colour bunting: three repeats of broad hanging panels
  const n = g.lod === 2 ? 5 : 15, w = (2 * b - 0.3) / n;
  for (let i = 0; i < n; i++) {
    const x0 = -b + 0.15 + i * w, y1 = H - 0.42, drop = 1.0 + 0.03 * Math.sin(i * 2.3), zz = z + 0.36;
    g.ao = 0.9; g.li = 0.9;
    const m = M.cloth[i % 5];
    if (g.lod > 0) { g.quad2(m, [x0, y1 - drop, zz], [x0 + w, y1 - drop, zz], [x0 + w, y1, zz], [x0, y1, zz]); continue; }
    const P = (u: number, v: number): P => {
      const sag = Math.sin(u * Math.PI);
      return [x0 + u * (w - 0.01), y1 - drop * v - 0.05 * sag * v, zz + v * (0.05 * Math.sin(u * 9 + i) + 0.04 * sag) + 0.03 * v * Math.sin(i * 1.7)];
    };
    for (let k = 0; k < 6; k++) for (let j = 0; j < 2; j++) g.quad2(m, P(k / 6, (j + 1) / 2), P((k + 1) / 6, (j + 1) / 2), P((k + 1) / 6, j / 2), P(k / 6, j / 2));
  }
  for (const s of SX) guardian(g, s * (b + 1.25), z + 0.9, s);
}

function censer(g: G, x: number, z: number) {
  if (g.lod > 0) return;
  g.ao = 0.8; g.li = 0.8;
  g.push(0, 0.2, 0);
  g.cyl(M.stone, x, z, 0, 0.35, 0.8, 10, 0.7);
  for (let i = 0; i < 3; i++) { const t = (i * Math.PI * 2) / 3; g.cyl(M.bronze, x + Math.sin(t) * 0.4, z + Math.cos(t) * 0.4, 0.35, 0.9, 0.09, 5, 0.12); }
  g.lathe(M.bronze, x, 0.8, z, [[0.01, 0], [0.55, 0.15], [0.68, 0.45], [0.55, 0.75], [0.62, 0.85]], 12);
  g.lathe(M.bronze, x, 2.0, z, [[0.75, 0], [0.4, 0.35], [0.45, 0.4], [0.1, 0.8], [0.12, 0.9], [0, 1.1]], 10);
  for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2; g.cyl(M.bronze, x + Math.sin(t) * 0.5, z + Math.cos(t) * 0.5, 1.6, 2.05, 0.05, 4); }
  g.pop();
}

export function forecourt(g: G) {
  for (const s of SX) { wing(g, s); bellTower(g, s); }
  gate(g);
  // paved court between gate and hall door
  const cz0 = 17.5;
  g.ao = 0.85; g.li = 0.6;
  const court: Vec2[] = rect(-WING.x0, WING.x0, cz0, GATE.back);
  g.flat(M.granite, court[0][0], court[1][0], cz0, GATE.back - 0.4, 0.2);
  censer(g, 0, 24.5);
  // apron before the gate
  if (g.lod < 2) { g.ao = 0.95; g.li = 0.3; g.box(M.granite, -14.1, 14.1, -0.6, 0.16, WING.z1, 39.1, 'b'); for (const s of SX) g.box(M.granite, s > 0 ? WING.x1 : -14.1, s > 0 ? 14.1 : -WING.x1, -0.6, 0.16, 27.1, WING.z1, 'b'); }
}
