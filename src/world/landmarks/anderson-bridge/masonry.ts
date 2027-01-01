import type { MeshBuilder } from '../_kit/kit';
import { bx, face, place, plate, range, type P2, type P3 } from '../_river-bridges/shape';
import { boss, eachFace, mould, NZ, sheet } from './geom';
import { curl, iron, lantern } from './lamps';
import { ABUT, ARCH_C, ARCH_D, ARCH_TOP, ARCH_W, BED, EDGE, OPEN, PIER_D, PIER_TOP, PIER_W, SPRING } from './layout';
import { S } from './look';

const COURSE = 0.34, GAP = 0.035, RELIEF = 0.045;
const PLINTH = 1.75, BELT = 5.35, FRIEZE = 5.75;

/** Dentil course around a rectangle. */
function dentils(b: MeshBuilder, cx: number, cz: number, hw: number, hd: number, y: number, only?: number[]) {
  eachFace(b, cx, cz, hw, hd, (w) => {
    const n = Math.max(2, Math.round((2 * w) / 0.24));
    for (let i = 0; i < n; i++) {
      const x = -w + ((i + 0.5) * 2 * w) / n;
      bx(b, S.trim, x - 0.07, y, -0.01, x + 0.07, y + 0.13, 0.09, 'tz');
    }
  }, only);
}

/** Rusticated courses wrapped around a rectangular pier. */
function courses(b: MeshBuilder, cx: number, hw: number, hd: number, y0: number, y1: number, skip: number[] = []) {
  const n = Math.max(1, Math.round((y1 - y0) / COURSE)), h = (y1 - y0) / n;
  mould(b, S.groove, cx, 0, hw - RELIEF, hd - RELIEF, [[0, y0], [0, y1]], { skip });
  for (let i = 0; i < n; i++) {
    const a = y0 + i * h + GAP / 2, c = a + h - GAP;
    b.shade({ tint: 0.97 + 0.03 * b.rand() }, () => mould(b, S.stone, cx, 0, hw, hd, [[-RELIEF, a - 0.012], [0, a + 0.015], [0, c - 0.015], [-RELIEF, c + 0.012]], { skip }));
  }
}

const plinthCap = (y: number): P2[] => [[0, y], [0.04, y + 0.02], [0.04, y + 0.08], [0.1, y + 0.14], [0.16, y + 0.24], [0.18, y + 0.26], [0.18, y + 0.34], [0.02, y + 0.42]];
const cornice = (y: number, k = 1): P2[] => ([[0, 0], [0.05, 0.02], [0.05, 0.08], [0.1, 0.1], [0.1, 0.26], [0.3, 0.3], [0.34, 0.34], [0.34, 0.42], [0.42, 0.5], [0.42, 0.58], [0.1, 0.62], [0.1, 0.74], [-0.3, 0.86]] as P2[]).map(([o, h]) => [o * k, y + h * k]);

/** Granite archway over a footway, centred on the origin with +z toward the bank. */
function archway(b: MeshBuilder) {
  const lod = b.lod, r = OPEN / 2, W = ARCH_W / 2, D = ARCH_D / 2;
  const pw = (W - r) / 2, pc = r + pw; // pier half width and centre
  const seg = b.pick(13, 8, 5);
  const arc = (rr: number, n = seg): P2[] => range(0, Math.PI, n).map((a) => [Math.cos(a) * rr, SPRING + Math.sin(a) * rr]);
  const outline = (hw: number, top: number, rr = r): P2[] => [[-hw, -0.3], [-rr, -0.3], ...arc(rr).reverse(), [rr, -0.3], [hw, -0.3], [hw, top], [-hw, top]];
  const top = ARCH_TOP - 0.86;

  if (lod === 2) {
    plate(b, S.coursed, outline(W, top + 0.3), [], ARCH_D, undefined, true);
    bx(b, S.trim, -W - 0.35, top + 0.3, -D - 0.35, W + 0.35, ARCH_TOP - 0.2, D + 0.35);
    return;
  }
  if (lod === 1) {
    plate(b, S.coursed, outline(W - 0.1, top), [], ARCH_D - 0.2);
    for (const s of [-1, 1]) {
      const c = s * (pc + 0.1), hw = pw - 0.1;
      mould(b, S.coursed, c, 0, hw, D, [[0, -0.3], [0, top]]);
      mould(b, S.trim, c, 0, hw, D, [[0, PLINTH - 0.2], [0.16, PLINTH + 0.1], [0.16, PLINTH + 0.2], [0, PLINTH + 0.3]]);
      mould(b, S.trim, c, 0, hw, D, [[0, BELT], [0.18, BELT + 0.25], [0.18, BELT + 0.35], [0, FRIEZE]]);
      mould(b, S.trim, c, 0, hw, D, [[0, top + 0.1], [0.4, top + 0.4], [0.4, top + 0.58], [-0.1, top + 0.7]], { top: true });
    }
    mould(b, S.trim, 0, 0, W - 0.1, D - 0.1, [[0, top + 0.1], [0.4, top + 0.4], [0.4, top + 0.58], [-0.2, ARCH_TOP - 0.05]], { top: true });
    bracketLamp(b, D - 0.1);
    return;
  }

  // Core of the archway; the pilasters stand proud of it.
  const core = D - 0.16;
  b.shade({ ao: (_x, y, z) => (Math.abs(z) < core - 0.01 && y > 1 ? 0.85 : 1) }, () => plate(b, S.groove, outline(W - 0.1, top, r + 0.03), [], 2 * core));
  // Voussoirs running through the barrel
  const V = 13, R1 = r + 0.42;
  for (let i = 0; i < V; i++) {
    const g = 0.012, a0 = (i / V) * Math.PI + g, a1 = ((i + 1) / V) * Math.PI - g, key = i === 6;
    const ro = key ? R1 + 0.12 : R1, P = (a: number, q: number): P2 => [Math.cos(a) * q, SPRING + Math.sin(a) * q];
    b.shade({ tint: 0.97 + 0.03 * b.rand() }, () => plate(b, key ? S.trim : S.stone, [P(a0, r), P(a0, ro), P((a0 + a1) / 2, ro), P(a1, ro), P(a1, r), P((a0 + a1) / 2, r)], [], 2 * (core + (key ? 0.1 : 0.05))));
  }
  // Jamb courses through the passage and spandrel courses on both faces
  const n = Math.round((SPRING - 1.4) / COURSE), h = (SPRING - 1.4) / n;
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) bx(b, S.stone, s * r, 1.4 + i * h + GAP / 2, -core - 0.04, s * (r + 0.3), 1.4 + (i + 1) * h - GAP / 2, core + 0.04, s > 0 ? 'X' : 'x');
    bx(b, S.stone, s * r, -0.3, -core - 0.04, s * (r + 0.3), 1.4 - GAP / 2, core + 0.04, 'b' + (s > 0 ? 'X' : 'x'));
  }
  for (const f of [0, Math.PI]) b.at(0, 0, 0, f, () => {
    b.begin(S.stone);
    for (let y = SPRING; y < top - 0.1; y += COURSE) {
      const y0 = y + GAP / 2, y1 = Math.min(top, y + COURSE - GAP / 2);
      const dy = y1 - SPRING, xi = dy < R1 - 0.1 ? Math.sqrt((R1 - 0.1) ** 2 - dy ** 2) : 0;
      for (const s of [-1, 1]) {
        const xo = r + 0.25;
        if (xi === 0) { if (s > 0) boss(b, -xo, y0, xo, y1, core, 0.025, 0.015); }
        else if (xi < xo - 0.05) boss(b, s > 0 ? Math.min(xi, xo) : -xo, y0, s > 0 ? xo : -Math.min(xi, xo), y1, core, 0.025, 0.015);
      }
    }
  });
  for (const s of [-1, 1]) {
    const c = s * (pc + 0.1), hw = pw - 0.1;
    mould(b, S.stone, c, 0, hw, D, [[0.08, -0.4], [0.08, 0.32], [0.02, 0.4], [0.02, PLINTH - 0.12]]);
    mould(b, S.trim, c, 0, hw, D, plinthCap(PLINTH - 0.12));
    courses(b, c, hw, D, PLINTH + 0.28, BELT);
    mould(b, S.trim, c, 0, hw, D, [[0, BELT], [0.05, BELT + 0.03], [0.05, BELT + 0.1], [0.12, BELT + 0.16], [0.2, BELT + 0.26], [0.2, BELT + 0.34], [0, FRIEZE]]);
    mould(b, S.stone, c, 0, hw, D, [[0, FRIEZE], [0, top]]);
    mould(b, S.trim, c, 0, hw, D, cornice(top, 0.95), { top: true });
    dentils(b, c, 0, hw + 0.095, D + 0.095, top + 0.11);
  }
  mould(b, S.trim, 0, 0, W - 0.1, core, cornice(top), { top: true });
  dentils(b, 0, 0, r + 0.2, core + 0.1, top + 0.12, [0, 2]);
  bracketLamp(b, core + 0.1);
}

/** Wrought-iron bracket carrying two lanterns in front of the keystone. */
function bracketLamp(b: MeshBuilder, z: number) {
  const y = SPRING + OPEN / 2 + 0.3, k = 0.95, drop = 1.75;
  if (b.lod) {
    iron(b, [[0, y, z], [0, y, z + 0.8], [0, y - drop + 0.6, z + 0.8]], 0.05);
    lantern(b, 0, y - drop, z + 0.8, k);
    return;
  }
  bx(b, S.iron, -0.12, y - 0.25, z - 0.02, 0.12, y + 0.2, z + 0.05, 'z');
  iron(b, [[0, y + 0.1, z], [0, y + 0.18, z + 0.5], [0, y + 0.05, z + 0.9], [0, y - 0.3, z + 0.95]], 0.035, 8);
  b.at(0, 0, z, Math.PI / 2, () => {
    // local x runs outward from the wall
    iron(b, curl(-0.4, y - 0.12, 0, 0.24, Math.PI / 2, 5.5), 0.02);
    iron(b, [[0, y - 0.2, 0], [-0.3, y - 0.35, 0], [-0.7, y - 0.05, 0]], 0.022, 6);
    iron(b, [[-0.95, y - 0.25, 0], [-0.95, y - 0.75, 0]], 0.03);
    iron(b, curl(-0.95, y - 0.55, 0, 0.16, 0, 6), 0.018);
    for (const [o, d] of [[-1.3, 0], [-0.62, -0.25]]) {
      const s = o < -0.95 ? -1 : 1;
      iron(b, [[-0.95, y - 0.75, 0], [-0.95 + s * 0.2, y - 0.68, 0], [o, y - 0.8 + d, 0], [o, y - drop + d + 0.68, 0]], 0.022, 7);
    }
  });
  lantern(b, 0, y - drop, z + 1.3, k);
  lantern(b, 0, y - drop - 0.25, z + 0.62, k);
}

/** Recessed flutes with rounded ends on a face at z = 0. */
function flutes(b: MeshBuilder, half: number, y0: number, y1: number) {
  const n = Math.round((2 * half - 0.2) / 0.27), pitch = (2 * half - 0.24) / n, fw = pitch * 0.55, d = 0.035;
  const m = 0.12, a = y0 + 0.25, c = y1 - 0.3;
  b.begin(S.stone);
  const q = (x0: number, ya: number, x1: number, yb: number) => face(b, [[x0, ya, 0], [x1, ya, 0], [x1, yb, 0], [x0, yb, 0]], NZ);
  q(-half, y0, half, a); q(-half, c, half, y1);
  let x = -half;
  for (let i = 0; i < n; i++) {
    const cx = -half + m + (i + 0.5) * pitch, x0 = cx - fw / 2, x1 = cx + fw / 2;
    q(x, a, x0, c); x = x1;
    const prof: [number, number][] = [[-1, 0], [-0.6, -0.8], [0, -1], [0.6, -0.8], [1, 0]];
    const rows = [[a, 0.35, 0.2], [a + 0.07, 1, 1], [c - 0.07, 1, 1], [c, 0.35, 0.2]].map(([y, sw, sd]) => prof.map(([u, v]): P3 => [cx + (u * fw * sw) / 2, y, v * d * sd]));
    b.shade({ tint: 0.9 }, () => sheet(b, S.stone, rows, NZ));
    b.begin(S.stone);
    for (const [r0, r1] of [[rows[0], rows[1]], [rows[2], rows[3]]]) {
      face(b, [[x0, r0[0][1], 0], r0[0], r1[0], [x0, r1[0][1], 0]], NZ);
      face(b, [r0[4], [x1, r0[0][1], 0], [x1, r1[0][1], 0], r1[4]], NZ);
    }
  }
  q(x, a, half, c);
}

export const NAME_Y = 2.02, NAME_D = PIER_D / 2 + 0.06;

/** Fluted centre pier crowned by a triple lamp standard. */
function centrePier(b: MeshBuilder, plaque: boolean) {
  const lod = b.lod, hw = PIER_W / 2, hd = PIER_D / 2, top = PIER_TOP - 0.86;
  if (lod === 2) {
    bx(b, S.fluted, -hw, -0.3, -hd, hw, top + 0.3, hd, 'bt');
    bx(b, S.trim, -hw - 0.4, top + 0.3, -hd - 0.4, hw + 0.4, PIER_TOP - 0.2, hd + 0.4);
    return;
  }
  if (lod === 1) {
    mould(b, S.stone, 0, 0, hw, hd, [[0.05, -0.3], [0.05, 1.6], [0.2, 1.8], [0.06, 1.9], [0.06, 2.15], [-0.04, 2.3]]);
    mould(b, S.fluted, 0, 0, hw - 0.04, hd - 0.04, [[0, 2.3], [0, top]]);
    mould(b, S.trim, 0, 0, hw - 0.04, hd - 0.04, [[0, top], [0.42, top + 0.4], [0.42, top + 0.58], [-0.2, PIER_TOP]], { top: true });
  } else {
    mould(b, S.stone, 0, 0, hw, hd, [[0.12, -0.4], [0.12, 0.14], [0.07, 0.2], [0.07, 0.26], [0.03, 0.3], [0.03, 1.38]]);
    mould(b, S.trim, 0, 0, hw, hd, [[0.03, 1.38], [0.06, 1.4], [0.06, 1.46], [0.04, 1.48], [0.04, 1.56], [0.08, 1.6], [0.16, 1.7], [0.2, 1.74], [0.2, 1.84], [0.06, 1.88]]);
    mould(b, S.stone, 0, 0, hw, hd, [[0.06, 1.88], [0.06, 2.16]]);
    mould(b, S.trim, 0, 0, hw, hd, [[0.06, 2.16], [0.08, 2.2], [0.06, 2.25], [0, 2.28], [0, 2.36], [-0.04, 2.42]]);
    eachFace(b, 0, 0, hw - 0.04, hd - 0.04, (w) => flutes(b, w, 2.42, top));
    mould(b, S.trim, 0, 0, hw - 0.04, hd - 0.04, cornice(top), { top: true });
    dentils(b, 0, 0, hw + 0.06, hd + 0.06, top + 0.12);
    if (plaque) {
      b.begin(S.trim); boss(b, -0.5, 0.42, 0.5, 1.28, hd + 0.03, 0.04, 0.03);
      b.begin(S.plaque); boss(b, -0.42, 0.5, 0.42, 1.2, hd + 0.07, 0.015, 0.01);
    } else eachFace(b, 0, 0, hw + 0.03, hd + 0.03, (w, k) => {
      // Shallow cartouche on the pedestal
      if (k % 2) plate(b, S.trim, [[0, 0.55], [0.12, 0.85], [0.16, 1.1], [0, 1.28], [-0.16, 1.1], [-0.12, 0.85]], [], 0.04, place(0, 0, 0.01));
      else { b.begin(S.trim); boss(b, -w + 0.15, 0.5, w - 0.15, 1.2, 0, 0.02, 0.02); }
    });
  }
  standard(b, PIER_TOP);
}

/** Triple lamp standard with scrolled arms. */
function standard(b: MeshBuilder, y: number) {
  const arm = 1.35, k = 1.0;
  if (b.lod) {
    b.lathe(S.iron, [[0.25, 0], [0.08, 0.8], [0.06, 1.9]], 0, y, 0, 4);
    iron(b, [[-arm, y + 1.2, 0], [-arm, y + 1.55, 0], [arm, y + 1.55, 0], [arm, y + 1.2, 0]], 0.05);
  } else {
    b.lathe(S.iron, [[0.34, -0.05], [0.34, 0.08], [0.26, 0.14], [0.2, 0.4], [0.13, 0.7], [0.16, 0.76], [0.09, 0.84], [0.07, 1.2], [0.11, 1.25], [0.07, 1.3], [0.06, 1.7], [0.1, 1.75], [0.05, 1.95]], 0, y, 0, 8);
    for (const s of [-1, 1]) {
      iron(b, [[0, y + 1.72, 0], [s * 0.5, y + 1.62, 0], [s * 1.05, y + 1.82, 0], [s * arm, y + 1.6, 0], [s * arm, y + 1.2, 0]], 0.03, 12);
      iron(b, [[0, y + 1.05, 0], [s * 0.45, y + 1.1, 0], [s * 0.8, y + 1.4, 0], [s * 1.05, y + 1.8, 0]], 0.025, 10);
      iron(b, curl(s * 0.36, y + 1.36, 0, 0.22, -Math.PI / 2, s * 6.5, 12), 0.018);
      iron(b, curl(s * 1.1, y + 1.58, 0, 0.17, Math.PI / 2, -s * 6, 10), 0.018);
      iron(b, curl(s * 0.72, y + 1.55, 0, 0.1, Math.PI / 2, s * 5.5, 8), 0.016);
    }
  }
  lantern(b, 0, y + 1.95, 0, k);
  for (const s of [-1, 1]) lantern(b, s * arm, y + 0.52, 0, k);
}

/** Masonry of one end, built with +z toward the bank and the origin on the pier line. */
export function endMasonry(b: MeshBuilder, north: boolean) {
  centrePier(b, north);
  for (const s of [-1, 1]) { b.at(s * ARCH_C, 0, 0, 0, () => archway(b)); }
}

/** Granite abutment under one end; +z toward the bank, origin at mid-span. */
export function abutment(b: MeshBuilder, back: number) {
  const w = EDGE + 2.2, seat = -1.75;
  if (b.lod === 2) { bx(b, S.quay, -w, BED, ABUT, w, -0.05, back, 'bZ'); return; }
  b.box(S.quay, [-w, BED, ABUT], [w, seat, back], { top: S.quay });
  b.box(S.quay, [-w, seat, ABUT + 1.6], [w, -0.02, back], { top: false });
  for (const s of [-1, 1]) {
    // Flanking cheeks that close the gap beside the footways
    b.box(S.quay, [Math.min(s * (EDGE + 0.1), s * w), seat, ABUT], [Math.max(s * (EDGE + 0.1), s * w), 0, ABUT + 1.6], { top: false });
    b.block(S.quay, s * (EDGE + 1.15), -0.05, ABUT + 0.8, 2.3, 0.2, 1.8, { bottom: true, bevel: 0.04 });
  }
  if (b.lod === 0) b.block(S.quay, 0, seat - 0.3, ABUT, 2 * w + 0.1, 0.3, 0.16, { bottom: true, bevel: 0.03 });
}
