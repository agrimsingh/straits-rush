// Chamber block: colonnade over a terrace facing the river.
import type { HeroFrame } from '../../api';
import { ALL, Kit, OUTB, dir, faces, rectR } from './kit';
import type { Side } from './kit';
import { DECK, Face, LAMP, PAVE, PLINTH, SHADE, STEEL, STONE, STONE_B, STONE_HEX, TERRACE, TRIM, WARM, column, cornice, curtain, downlights, hedge, hipRoof, interior, mass, resetSeed, screen } from './parts';

const U0 = 19.2, U1 = 71, V0 = 0, V1 = 33.5;
const FLOOR = 4.9, HEAD = 12.9, TOP = 16.2, REC = 3.4;
const BAYS = 11, PITCH = 4.25;

/** Ground storey under a colonnade: recessed openings between piers. */
function ground(q: Face, a: number, n: number, pitch: number, entry: number[], cheap: boolean) {
  const k = q.k, f = q.f;
  for (let i = 0; i < n; i++) {
    const c = a + (i + 0.5) * pitch, hw = pitch / 2 - 0.85;
    if (entry.includes(i)) {
      q.recess(c - hw, 0.3, c + hw, 3.6, 1.2, () => {
        screen(k, f, c - hw, 0.3, c + hw, 3.6, -1.2, 1, 1.3);
        interior(k, f, c - hw - 0.6, c + hw + 0.6, 0.3, 4.2, -1.25, 6, 'gallery');
        if (k.near) { k.use(SHADE); k.box(f, c - hw - 0.6, 0.3, -1.3, c - hw, 4.2, -1.25, 2); k.box(f, c + hw, 0.3, -1.3, c + hw + 0.6, 4.2, -1.25, 2); k.box(f, c - hw, 3.6, -1.3, c + hw, 4.2, -1.25, 2); }
        downlights(k, f, c - 1, c + 1, 3.6, -0.6, 2, 1);
      });
      if (k.near) q.add(() => { k.use(PLINTH); k.box(f, c - hw - 0.3, -0.3, -1.2, c + hw + 0.3, 0.3, 0.5, 29); k.box(f, c - hw - 0.5, -0.3, 0.5, c + hw + 0.5, 0.15, 0.9, 29); });
    } else q.slot(c, 0.9, 3.5, hw * 2, { dep: 0.6, tr: 0.7, share: 0.3, room: i % 2 ? 'meeting' : 'office', lamp: false, cheap });
  }
}

/** One colonnaded elevation. Columns stand at a + i * pitch; the recess runs from r0 to r1. */
function colonnade(k: Kit, f: HeroFrame, a: number, r0: number, r1: number, col: (s: number) => [number, number], entry: number[], main: boolean) {
  const n = BAYS, pitch = PITCH;
  const q = new Face(k, f, -0.6, TOP - 0.1);
  q.recess(r0, FLOOR, r1, HEAD, REC, () => {
    curtain(k, f, r0, FLOOR, r1, HEAD, -REC, { px: pitch / 3, py: (HEAD - FLOOR) / 4, rows: 2, cols: 12, share: 0.14, room: 'meeting' });
    if (k.near) {
      k.use(TERRACE); k.box(f, r0, FLOOR - 0.1, -REC, r1, FLOOR + 0.02, 0, 16);
      k.use(TRIM);
      for (let i = 0; i <= n; i++) k.box(f, a + i * pitch - 0.25, HEAD - 0.3, -REC, a + i * pitch + 0.25, HEAD, -1.4, 44);
      k.box(f, r0, HEAD - 0.3, -1.7, r1, HEAD, 0, 34);
      downlights(k, f, a, a + n * pitch, HEAD, -2.5, pitch, 0);
      for (let i = 0; i < n; i += main ? 2 : 4) k.light(k.p(f, a + (i + 0.5) * pitch, HEAD - 0.8, -2.4), WARM, 0.9, 9);
    }
  });
  ground(q, a, n, pitch, entry, !main);
  q.band(4.1, 0.25).band(HEAD + 0.45, 0.2).plinth();
  q.done();
  if (k.far) k.pane(f, a - pitch / 2, FLOOR, a + (n + 0.5) * pitch, HEAD, 0.1, { room: 'meeting', tint: '#2c343a', lit: 0.4, kelvin: 3200, reflect: 0.5, cell: [pitch, HEAD - FLOOR], litShare: 0.14, frame: [0.28, 0], frameColor: STONE_HEX, bars: [3, 4] });
  else for (let i = 0; i <= n; i++) {
    const s = a + i * pitch, [u, v] = col(s);
    column(k, u, v, FLOOR, HEAD - (k.near ? 0.3 : 0), 0.6);
    if (k.near && (main || i % 3 === 0)) k.light(k.p(f, s, FLOOR + 0.9, 0.6), WARM, 0.9, 10, [-f.n[0] * 0.2, 1, -f.n[1] * 0.2], 0.45);
  }
  // terrace parapet with railing and planting
  k.use(TRIM); if (k.near) k.box(f, r0, FLOOR, -0.3, r1, FLOOR + 0.5, 0.1, ALL); else k.rect(f, r0, FLOOR, r1, FLOOR + 0.5, 0.05);
  if (k.near && main) {
    k.use(STEEL); k.box(f, r0, FLOOR + 1.05, -0.18, r1, FLOOR + 1.11, -0.12, 51);
    for (let s = r0 + 0.3; s < r1; s += 1.6) k.box(f, s - 0.03, FLOOR + 0.5, -0.18, s + 0.03, FLOOR + 1.05, -0.12, 13);
    k.box(f, r0, FLOOR + 0.76, -0.17, r1, FLOOR + 0.8, -0.13, 17);
  }
  if (main) for (let i = 0; i < n; i++) if (i >= n - 5 || i === 1) hedge(k, f, a + i * pitch + 0.8, a + (i + 1) * pitch - 0.8, FLOOR + 0.5, 0.2, 0.6, 0.6, true);
}

export function chamber(k: Kit) {
  resetSeed(2);
  const fs = faces(U0, V0, U1, V1), L = U1 - U0;
  // dark glazed joint against the Front Hall, then twelve free-standing columns
  const a = 3.6;
  colonnade(k, fs.S, a, 0, L - 0.5, (s) => [U0 + s, V0 + 1.0], [2, 7], true);
  colonnade(k, fs.N, 2.2, 0.8, L - 0.8, (s) => [U1 - s, V1 - 1.0], [], false);
  if (!k.far) {
    curtain(k, fs.S, 0, 0.6, 1.3, FLOOR - 0.3, 0.09, { rows: 1, share: 0, px: 1.3 });
    curtain(k, fs.S, 0, HEAD, 1.3, TOP - 1.3, 0.09, { rows: 1, share: 0, px: 1.3 });
  }

  // west return, against the Front Hall
  k.use(STONE); k.rect(fs.W, 0, -0.6, fs.W.len, TOP - 0.1);
  const e = new Face(k, fs.E, -0.6, TOP - 0.1);
  e.slots(3.6, 2, 2.2, 6.5, 12.6, 1.0, { cheap: true }).slots(3.6, 2, 2.2, 1.2, 3.6, 1.0, { tr: 0, cheap: true });
  e.band(4.1).band(HEAD + 0.45).plinth().done();
  for (const s of ['S', 'E', 'N'] as Side[]) cornice(k, fs[s], TOP, s === 'S' ? 0 : 1, s === 'N' ? 0 : 1);
  k.use(DECK); k.cap(rectR(U0, V0, U1, V1), TOP - 0.45);

  // clerestory and main roof
  const cu0 = U0 + 3.2, cu1 = U1 - 1.8, cv0 = 4.0, cv1 = V1 - 3.6, eave = TOP + 1.2, cl = faces(cu0, cv0, cu1, cv1);
  for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
    const q = new Face(k, cl[s], TOP - 0.5, eave);
    if (s !== 'S' && !k.far) { const m = Math.floor(q.len / 4.8); q.slots(q.mid, m, 4.8, TOP + 0.05, eave - 0.15, 1.5, { tr: 0, dep: 0.25, cheap: true }); }
    q.done();
  }
  hipRoof(k, cu0 - 0.3, cv0 - 0.3, cu1 + 0.3, cv1 + 0.3, eave, 3.4, { hip: 14, bare: true, wash: ['S', 'W'] });

  // east annex
  const annex = (q: Face) => {
    const n = Math.max(1, Math.floor((q.len - 2) / 2.4));
    q.slots(q.mid, n, 2.4, 6.2, 11.6, 1.0, { cheap: true }).slots(q.mid, n, 2.4, 1.2, 3.6, 1.0, { tr: 0, cheap: true });
  };
  mass(k, U1, 6.8, 79, 29.3, 14.2, { skip: ['W'], dress: { S: annex, N: annex, E: (q) => { q.slots(1.9, 1, 2, 6.2, 11.6, 0.9, { cheap: true }); q.slots(q.len - 2.7, 2, 2.2, 6.2, 11.6, 0.9, { cheap: true }); } }, bands: [4.2, 8.4], sc: 0.8, surf: STONE_B });
  mass(k, 79, 10.5, 82.9, 23.9, 11.6, { skip: ['W'], dress: { E: (q) => q.slots(q.mid, 4, 2.4, 5.6, 9.8, 1.0, { cheap: true }), S: (q) => q.flutes(q.mid, 3, 6, 9), N: (q) => q.flutes(q.mid, 3, 6, 9) }, bands: [4.2], sc: 0.7, surf: STONE_B });
  hipRoof(k, U1 + 0.5, 9, 77.5, 27, 14.3, 2.2);

  // apron along the river front
  k.use(PAVE); k.block(U0, -2.2, U1, 0, -0.4, 0.06);
  if (k.near) {
    k.light(k.wp(U0 + a + 2.5 * PITCH, -1.5, 3.6), WARM, 1.6, 12, dir(0, -0.4, -1), 1.2, true);
    for (let i = 0; i < BAYS; i++) if (i !== 2 && i !== 7) {
      const c = a + (i + 0.5) * PITCH;
      k.use(PLINTH); k.box(fs.S, c - 1.6, 0, 0.3, c + 1.6, 0.5, 1.5, OUTB);
      hedge(k, fs.S, c - 1.5, c + 1.5, 0.5, 1.4, 0.7, 1.0);
    }
    k.spill(k.wp(U0 + a + 7.5 * PITCH, -1.8, 3.4), WARM);
    k.spill(k.wp(U0 + a + 10 * PITCH, -2.0, 3.6), WARM, 1.1, 12);
    for (const i of [2, 7]) for (const g of [-1, 1]) { const c = a + (i + 0.5) * PITCH + g * 1.7; k.use(STEEL); k.box(fs.S, c - 0.1, 2.55, 0, c + 0.1, 3.05, 0.08, OUTB); k.use(LAMP); k.rect(fs.S, c - 0.07, 2.62, c + 0.07, 2.98, 0.09); }
  }
}

/** Solid masses for collision: [u0, v0, u1, v1, bottom, top]. */
export const chamberSolids = (): [number, number, number, number, number, number][] => [[U0, V0, U1, V1, -3, TOP], [U1, 6.8, 79, 29.3, -3, 14.2], [79, 10.5, 82.9, 23.9, -3, 11.6]];
