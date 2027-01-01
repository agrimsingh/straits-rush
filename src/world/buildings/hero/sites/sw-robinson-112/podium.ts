// Podium: four bays of pale stone fins between broad piers, over an open colonnade.
import type { Kit } from './kit';
import { F, LEN, M, N, WARM, hash, slot } from './kit';

export const WALK = 0.22, HEAD = 4.0, SILL = 5.65, FH = 3.0, NF = 3, CROWN = SILL + FH * NF, TOP = CROWN + 0.5;
const TRANSOM = 3.3, BAR = 2.72;
const END = 1.6, MID = 1.0, FIN = 0.3;
const COUNTS = [5, 7, 7, 5];
const PITCH = (LEN - 2 * END - 3 * MID) / 24;
/** Depths behind the outer frame. */
const FACE = -0.12, GLASS = -0.42, DEEP = -1.3;

export const PIERS: [number, number][] = [];
export const BAYS: { a: number; b: number; n: number }[] = [];
{
  let s = 0;
  PIERS.push([0, END]); s = END;
  COUNTS.forEach((n, i) => {
    BAYS.push({ a: s, b: s + n * PITCH, n }); s += n * PITCH;
    const w = i < 3 ? MID : END; PIERS.push([s, s + w]); s += w;
  });
}

function lit(bay: number, n: number) {
  const q = hash(bay, n, 4);
  return q < 0.4 ? 0.2 + 0.2 * hash(bay, n, 9) : 0;
}

function pier(k: Kit, i: number) {
  const [a, b] = PIERS[i];
  const outer = i === 0 ? 1 : i === 4 ? -1 : 0;
  // The two end piers keep a raised outer jamb that carries the outline light.
  const j0 = outer === 1 ? a + 0.4 : a, j1 = outer === -1 ? b - 0.4 : b;
  if (outer) {
    const [o0, o1] = outer === 1 ? [a, j0] : [j1, b];
    k.use(M.stone); k.box(o0, -0.3, DEEP, o1, TOP, 0, 13);
    k.use(M.led); const x = outer === 1 ? j0 : j1 - 0.1; k.box(x, WALK + 0.1, FACE, x + 0.1, CROWN, -0.02, 13);
  }
  if (!k.near) {
    k.use(M.trim); k.box(j0, -0.3, DEEP, j1, CROWN, FACE, 13);
    if (!k.far) { k.use(M.led); k.rect(j0 + 0.1, WALK + 0.1, j0 + 0.22, CROWN, FACE + 0.02); }
    return;
  }
  // Washed from their edges over the full height.
  {
    const h0 = -0.3, h1 = CROWN;
    const r0 = j0 + 0.08, r1 = j1 - 0.08;
    k.use(M.pier); k.rectB(r0, h0, r1, h1, 0, FACE);
    k.use(M.led);
    if (outer !== 1) k.rect(j0, Math.max(h0, WALK + 0.1), r0, h1, FACE - 0.04);
    if (outer !== -1) k.rect(r1, Math.max(h0, WALK + 0.1), j1, h1, FACE - 0.04);
    k.use(M.trim);
    if (outer === 1) k.rect(j0, h0, r0, h1, FACE - 0.04);
    if (outer === -1) k.rect(r1, h0, j1, h1, FACE - 0.04);
  }
  k.use(M.stone);
  if (outer !== 1) k.side(a, DEEP, FACE, -0.3, HEAD, -1);
  if (outer !== -1) k.side(b, DEEP, FACE, -0.3, HEAD, 1);
  k.use(M.cheek);
  if (outer !== 1) k.side(a, GLASS, FACE, SILL, CROWN, -1);
  if (outer !== -1) k.side(b, GLASS, FACE, SILL, CROWN, 1);
  k.use(M.trim); k.back(a, -0.3, b, HEAD, DEEP);
}

function bay(k: Kit, i: number) {
  const { a, b, n } = BAYS[i];
  // Fascia.
  k.use(k.near ? M.band : M.trim); k.rectB(a, HEAD, b, SILL, HEAD, FACE - 0.06);
  k.use(M.trim); k.floor(a, DEEP, b, FACE - 0.06, HEAD, true);
  k.floor(a, GLASS, b, FACE - 0.06, SILL);
  if (k.far) {
    k.pane(a, SILL, b, CROWN, FACE - 0.1, slot(i, 0.6, { cell: [PITCH, FH], litShare: 0.3, frame: [0.35, 0], frameColor: '#c8c8c4' }));
    return;
  }
  // Glazing behind the fins.
  for (let f = 0; f < NF; f++) {
    const y = SILL + f * FH, l = lit(i, f);
    if (!k.near) { k.pane(a, y, b, y + FH, GLASS, slot(20 + i * 5 + f, l)); continue; }
    k.use(M.spandrel); k.rect(a, y, b, y + 0.55, GLASS);
    k.pane(a, y + 0.55, b, y + FH, GLASS, slot(20 + i * 5 + f, l, { kelvin: f === 1 ? 4000 : 5000, blind: hash(i, f, 2) < 0.25 ? 0.3 : 0 }));
    k.use(M.mull); k.box(a, y + 0.52, GLASS, b, y + 0.58, GLASS + 0.04, 49);
  }
  for (let j = 1; j < n; j++) {
    const c = a + j * PITCH, s0 = c - FIN / 2, s1 = c + FIN / 2;
    if (!k.near) {
      k.use(M.trim); k.box(s0, SILL, GLASS, s1, CROWN, FACE, 5);
      if (j === 1 || j === n - 1) k.box(s0, -0.3, DEEP, s1, HEAD, FACE, 13);
      continue;
    }
    k.use(M.fin); k.rect(s0, SILL, s1, CROWN, FACE);
    k.use(M.cheek); k.side(s0, GLASS, FACE, SILL, CROWN, -1); k.side(s1, GLASS, FACE, SILL, CROWN, 1);
    // Below, only the outer fins of each bay reach the ground.
    const foot = j === 1 || j === n - 1 ? -0.3 : TRANSOM;
    k.use(M.stone); k.box(s0, foot, DEEP, s1, HEAD, FACE - 0.06, 15);
  }
  k.use(M.trim);
  k.box(a, TRANSOM - 0.14, DEEP + 0.4, b, TRANSOM, FACE - 0.08, k.near ? 51 : 33);
  k.box(a + PITCH, BAR - 0.15, FACE - 0.36, b - PITCH, BAR, FACE - 0.08, k.near ? 51 : 33);
}

export function podium(k: Kit) {
  PIERS.forEach((_, i) => pier(k, i));
  BAYS.forEach((_, i) => bay(k, i));

  // Cornice with the outline light under it.
  k.use(k.near ? M.stone : M.trim); k.box(0, CROWN, -1.4, LEN, TOP, 0, 61);
  if (!k.far) { k.use(M.led); k.box(0.4, CROWN - 0.1, FACE - 0.02, LEN - 0.4, CROWN, -0.02, 33); }
  // Lettering across the middle of the fascia.
  if (!k.far) { const c = LEN / 2, h = (HEAD + SILL) / 2; k.m.sign(F, c - 3.1, k.g + h - 0.42, c + 3.1, k.g + h + 0.42, FACE + 0.04, { text: '112 ROBINSON', color: '#d8d2c4', glow: N.sign, font: 'serif', weight: 700 }); }

  // Returns toward the neighbours.
  k.use(M.stone); k.side(0, -6.5, DEEP, -0.3, HEAD, -1); k.side(LEN, -6.5, DEEP, -0.3, HEAD, 1);
  k.use(M.stone); k.side(0, -6.5, DEEP, HEAD, TOP, -1); k.side(LEN, -6.5, DEEP, HEAD, TOP, 1);

  // Spill from the walkway onto the pavement.
  for (const s of [5, 14.5, 24]) k.light(s, 2.8, -2.4, WARM, 0.7, 11, { live: true });
}
