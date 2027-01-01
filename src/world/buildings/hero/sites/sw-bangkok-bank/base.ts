// Base: a deep white canopy wrapping the corner over a recessed, double-height banking hall.
import type { HeroFrame } from '../../api';
import { dir3, edges, G } from './kit';
import type { Kit, P2 } from './kit';
import { COOL, lamp, M, paint, WARM } from './look';
import { BASE } from './tower';

const SOF = 5.0, FL = 0.45, TR0 = 2.8, TR1 = 3.35;

const CANOPY: P2[] = [[0.2, -14], [0.2, 0.3], [26.5, 0.3], [28.6, -0.5], [34.2, -6.1], [35, -8.2], [35, -30], [15, -30], [15, -14]];
/** Ground-floor enclosure. */
const HALL: P2[] = [[2.8, -5.2], [21.5, -5.2], [27.5, -11.2], [27.5, -17.6], [32.6, -17.6], [32.6, -26.8], [15.4, -26.8], [15.4, -36.8], [2.8, -36.8]];

function down(k: Kit, u: number, v: number) {
  if (!k.near) return;
  k.use(lamp(WARM, 2.2)); k.floor(G, u - 0.12, v - 0.12, u + 0.12, v + 0.12, SOF - 0.02, true);
}

/** Square column leaning out toward the canopy edge. */
function column(k: Kit, f: HeroFrame, s: number, lean = 0.45) {
  if (k.far) return;
  const w = 0.3, d0 = 0.1, d1 = d0 + lean, t = 0.35;
  if (!k.near) { k.use(M.colS); k.box(f, s - w, 0, -0.1, s + w, SOF, d0 + lean / 2, 13); return; }
  const A = (x: number, h: number, d: number) => k.p(f, s + x, h, d);
  k.use(M.col); k.m.quad(A(-w, -0.2, d0 + t), A(w, -0.2, d0 + t), A(w, SOF, d1 + t), A(-w, SOF, d1 + t));
  k.use(M.colS);
  k.quadT(A(-w, -0.2, -0.1), A(-w, -0.2, d0 + t), A(-w, SOF, d1 + t), A(-w, SOF, -0.1), [-f.t[0], 0, -f.t[1]]);
  k.quadT(A(w, -0.2, -0.1), A(w, -0.2, d0 + t), A(w, SOF, d1 + t), A(w, SOF, -0.1), [f.t[0], 0, f.t[1]]);
}

/** Glazed wall with a stainless transom band. */
function glazing(k: Kit, f: HeroFrame, a: number, b: number, seed: number, door = false) {
  const h0 = door ? FL : 0.5;
  k.pane(f, a, h0, b, SOF, 0, { room: 'lobby', tint: '#3e5a5c', lit: 0.5, kelvin: 4500, depth: 8, seed, reflect: 0.7, see: 0.8, grade: { gain: 0.85, chroma: 0.2, steady: 0.5 }, ...(k.near ? {} : { bars: [Math.max(1, Math.round((b - a) / 1.5)), 2] as [number, number], frameColor: '#8a8e90' as const }) });
  if (k.far) return;
  if (!door) { k.use(M.plinth); k.box(f, a, -0.3, -0.2, b, h0, 0.25, 17); }
  k.use(M.band); k.box(f, a, TR0, -0.05, b, TR1, 0.06, 49);
  if (!k.near) return;
  k.use(M.steel);
  const n = Math.max(1, Math.round((b - a) / 1.5));
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; k.box(f, x - 0.04, h0, -0.05, x + 0.04, SOF, 0.07, 13); }
  k.box(f, a, h0, -0.05, b, h0 + 0.08, 0.07, 17);
  k.box(f, a, SOF - 0.1, -0.05, b, SOF, 0.07, 33);
}

function solid(k: Kit, f: HeroFrame, a: number, b: number, d = 0) { k.use(M.base); k.rectB(f, a, -0.3, b, SOF, 0, d); }

export function base(k: Kit) {
  // Canopy.
  const E = edges(CANOPY);
  k.use(M.fascia);
  E.forEach((f, i) => { if (i < 7) k.rectB(f, 0, SOF, f.len, BASE, SOF); });
  k.use(M.roof); k.cap(CANOPY, BASE);
  k.use(M.soffit); k.cap(CANOPY, SOF, true);
  if (k.near) {
    // Drip edge under the fascia.
    k.use(M.trim); for (let i = 0; i < 7; i++) { k.box(E[i], 0, SOF - 0.08, -0.15, E[i].len, SOF, 0, 33); k.box(E[i], 0, BASE - 0.12, -0.2, E[i].len, BASE + 0.04, 0.04, 49); }
  }
  const ch = E[3];
  if (!k.far) {
    k.pic('name', ch, ch.len / 2, SOF + 0.55, 0.85, 0.04, 0.6);
    k.pic('crest', ch, ch.len / 2, SOF + 1.85, 1.5, 0.04, 0.35);
  }

  // Pavement under the canopy.
  k.use(M.pave); k.cap(CANOPY, 0.12);

  const H = edges(HALL);
  // Cecil Street.
  const f = H[0], split = 13.2;
  for (let i = 0; i < 3; i++) glazing(k, f, (split * i) / 3, (split * (i + 1)) / 3, 11 + i * 10);
  for (const s of [0.3, 4.4, 8.8, split]) column(k, f, s);
  k.use(M.base); k.box(f, split, -0.3, -0.1, f.len, SOF, 1.0, 12);
  solid(k, f, split, f.len, 1.0);
  if (!k.far) k.pic('wallsign', f, (split + f.len) / 2, 2.7, 3.6, 1.03, 0.5);

  // Entrance on the chamfer.
  const e = H[1];
  glazing(k, e, 0.8, e.len - 0.8, 12, true);
  k.use(M.base); k.box(e, 0, -0.3, -0.1, 0.8, SOF, 0.5, 13); k.box(e, e.len - 0.8, -0.3, -0.1, e.len, SOF, 0.5, 13);
  if (!k.far) k.pic('door', e, e.len / 2, (TR0 + TR1) / 2, 0.56, 0.09, 0.5);
  k.use(M.step);
  for (let i = 0; i < 3; i++) k.box(e, 0, -0.2, -0.5, e.len, FL - i * 0.11, 1.6 + i * 0.4, 29);

  // McCallum side.
  const g = H[2];
  glazing(k, g, 0, g.len, 13);
  column(k, g, g.len - 0.4);
  glazing(k, H[3], 0, H[3].len, 14);
  glazing(k, H[4], 0, H[4].len, 15);
  column(k, H[4], 0.4); column(k, H[4], H[4].len / 2); column(k, H[4], H[4].len - 0.4);
  for (const i of [5, 6, 7]) { k.use(M.base); k.rectB(H[i], 0, -0.3, H[i].len, BASE, 0); }
  // South-west side: one glazed bay under the canopy return, solid beyond.
  const w = H[8];
  glazing(k, w, w.len - 8.4, w.len, 16);
  k.use(M.base); k.rectB(w, 0, -0.3, w.len - 8.4, BASE, 0);
  if (k.near) { k.use(paint('#6a6c6e')); k.rect(w, 10, 0, 11.8, 2.4, 0.03); }
  column(k, w, w.len - 8.4, 0.4);

  // Lighting under the canopy.
  for (let u = 2; u < 27; u += 3) { down(k, u, -1.2); down(k, u, -3.4); }
  for (let v = -9; v > -30; v -= 3) down(k, 33.8, v);
  for (let i = 0; i < 3; i++) down(k, 25.5 + i * 2.2, -4.5 - i * 2.2);
  for (const u of [5, 12, 19]) k.light(k.w(u, SOF - 0.6, -2.2), WARM, 0.6, 9);
  k.light(k.w(28, SOF - 0.6, -6), WARM, 0.9, 9);
  k.light(k.w(31, SOF - 0.6, -14), WARM, 0.7, 9);
  k.light(k.w(1.4, SOF - 0.6, -9.5), WARM, 0.7, 8);
  // Street light on the fascia.
  k.light(k.w(10, 3, 8), COOL, 0.25, 22);
  k.light(k.w(8, SOF - 1, -1.5), WARM, 0.8, 16, { live: true });
  k.light(k.w(19, SOF - 1, -1.5), WARM, 0.7, 16, { live: true });
  k.light(k.w(28.5, SOF - 1, -5.5), COOL, 0.8, 16, { live: true, dir: dir3(0, -1, 0), cone: 1.3 });
}
