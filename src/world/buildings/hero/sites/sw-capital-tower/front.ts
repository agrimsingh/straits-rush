// South-west entrance front: coursed granite piers, stepped curtain wall, lobby and cable-stayed canopy.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { ALL, DN, F, FR, LOOK, LT, M, P, P3, POD, RT, S_, UP, Y, art, beam, cub, cyl, face, hash, lit, mir, wall, wallOn } from './kit';
import type { K, Wall } from './kit';
import { COURSE, PLINTH, coursed, curtain, ledge, ribbons } from './parts';
import { column, coping, recess, shopfront } from './podium';

const FL = 0.12, H = P.inner, LOB = 3 * F, PIER_TOP = Y.low0, FRONT = -2.4, PO = 0.9;
const WARM: Hex = '#ffe4c8';

function lobby(k: K, w: Wall) {
  const lod = k.lod;
  const room = { room: 'lobby' as const, tint: '#6a7074' as Hex, lit: 0.7, kelvin: 3400, reflect: 0.35, photo: 'shop', depth: 10, cell: [11.2, 6.4] as [number, number], litShare: 1 };
  if (lod === 2) { w.pane(-H, H, 0, LOB, -1, room); return; }
  w.rev('dark', -H, H, 0, LOB, FRONT, -1.8, UP);
  w.h('paveR', -H, H, FL, FRONT, 0);
  if (lod || LOOK.mapped) w.pane(-H, H, FL, LOB, FRONT, room);
  else {
    recess(w, -H, H, FL, LOB, FRONT, 4, 'lobby', LOOK.lobby, WARM, M.clear, 'iwall2');
    // columns inside the hall
    const col = S_('marble', '#b8b0a4', { indoor: 0.5, rough: 0.4 });
    for (const u of [-6.5, 6.5]) w.box(col, u - 0.5, u + 0.5, FL, LOB, FRONT - 3.0, FRONT - 2.0, FR | LT | RT);
    w.light(-5, 6, FRONT - 1.5, 0.8, 12, WARM); w.light(5, 6, FRONT - 1.5, 0.8, 12, WARM);
  }
  if (!lod) {
    for (let i = 0; i <= 8; i++) { const u = -H + (2 * H * i) / 8; w.box(M.mull, u - 0.04, u + 0.04, FL, LOB, FRONT - 0.1, FRONT + 0.1, FR | LT | RT); }
    for (const y of [3.2, 8.0]) w.box(M.mull, -H, H, y - 0.05, y + 0.05, FRONT - 0.08, FRONT + 0.08, FR | UP | DN);
  }
  // faceted glass vestibule
  const z0 = P.bz + FRONT, top = 10.6;
  const pts: Vec2[] = [[-6.5, z0], [-4.4, z0 + 1.8], [4.4, z0 + 1.8], [6.5, z0]];
  for (let i = 0; i < 3; i++) {
    const v = wallOn(k, pts[i], pts[i + 1]), L = v.f.len;
    if (lod || LOOK.mapped) v.pane(0, L, FL, top, 0, { ...room, cell: [4.6, 5.3] });
    else {
      v.q(M.clear, 0, L, FL, top, 0);
      const n = Math.max(1, Math.round(L / 2.2));
      for (let j = 0; j <= n; j++) { const u = (L * j) / n; v.box(M.mull, u - 0.04, u + 0.04, FL, top, -0.05, 0.06, FR | LT | RT); }
      for (const y of [3.0, top - 0.1]) v.box(M.mull, 0, L, y - 0.05, y + 0.05, -0.05, 0.06, FR | UP | DN);
      if (i === 1) for (const u of [L / 2 - 2.3, L / 2 + 2.3]) for (const q of [-0.15, 0.15]) v.box(M.steel, u + q - 0.02, u + q + 0.02, 0.9, 2.0, 0.1, 0.14, FR | LT | RT);
    }
  }
  face(k, M.canopy, pts.map(([x, z]) => P3(k, x, top, z)), [0, 1, 0]);
  w.light(-4, 5, 1.5, 1.0, 12, WARM, true); w.light(4, 5, 1.5, 1.0, 12, WARM, true);
}

/** Folded glass canopy hung from two splayed cables. */
function canopy(k: K) {
  const lod = k.lod, x = 9.5, z0 = P.bz - 1.2, z1 = P.bz + 8, y = 6.0, folds = lod === 2 ? 2 : 6;
  const at = (i: number, z: number): Vec3 => P3(k, -x + (2 * x * i) / folds, y + (i % 2 ? 0.7 : 0) + (z - z0) * 0.05, z);
  for (let i = 0; i < folds; i++) {
    const q = [at(i, z0), at(i + 1, z0), at(i + 1, z1), at(i, z1)];
    if (lod) { face(k, M.canopy, q, [0, 1, 0]); face(k, M.soffit, q, [0, -1, 0]); }
    else face(k, M.canopyG, q, [0, 1, 0]);
  }
  if (lod === 2) return;
  for (let i = 0; i <= folds; i++) beam(k, M.canopy, at(i, z0), at(i, z1), 0.14, 0.3);
  for (const z of [P.bz + 0.6, (z0 + z1) / 2 + 1, z1]) for (let i = 0; i < folds; i++) beam(k, M.canopy, at(i, z), at(i + 1, z), 0.16, 0.3);
  const yz = (z: number) => y + (z - z0) * 0.05;
  beam(k, M.canopy, P3(k, -x, yz(z1 - 1.5) - 0.2, z1 - 1.5), P3(k, x, yz(z1 - 1.5) - 0.2, z1 - 1.5), 0.3, 0.4);
  for (const s of [-1, 1]) {
    beam(k, M.stay, P3(k, s * 3.6, 17.0, P.bz - 1.1), P3(k, s * 6.5, yz(z1 - 1.5), z1 - 1.5), 0.2);
    beam(k, M.stay, P3(k, s * 3.6, 17.0, P.bz - 1.1), P3(k, s * 2.4, yz(P.bz + 2.5), P.bz + 2.5), 0.16);
    if (!lod) {
      cub(k, M.steel, s * 3.6 - 0.3, 16.7, P.bz - 1.8, s * 3.6 + 0.3, 17.3, P.bz - 1.0, ALL);
      for (const z of [P.bz + 2, P.bz + 5]) for (const px of [3, 6.3]) {
        cub(k, M.lamp, s * px - 0.15, yz(z) - 0.35, z - 0.15, s * px + 0.15, yz(z) - 0.25, z + 0.15, 47);
        k.m.light({ pos: P3(k, s * px, yz(z) - 0.8, z), color: WARM, intensity: 0.6, range: 9, spill: false });
      }
    }
  }
}

/** Panel of perforated granite set into the coursing. */
function perf(w: Wall, u0: number, u1: number, y0: number, y1: number, o: number) {
  if (w.k.lod === 2) return;
  w.q('perf', u0, u1, y0, y1, o + 0.03, 3);
  if (!w.k.lod) {
    const t = 0.08;
    w.box(M.pink, u0 - t, u1 + t, y1, y1 + t, o, o + 0.1, FR | UP | DN | LT | RT); w.box(M.pink, u0 - t, u1 + t, y0 - t, y0, o, o + 0.1, FR | UP | DN | LT | RT);
    w.box(M.pink, u0 - t, u0, y0, y1, o, o + 0.1, FR | LT | RT); w.box(M.pink, u1, u1 + t, y0, y1, o, o + 0.1, FR | LT | RT);
  }
}

export function front(k: K) {
  const lod = k.lod, w = wall(k, 's', P.bz);
  lobby(k, w);

  // curtain wall stepping out three times between the piers
  const HEAD = PIER_TOP - 1.0, fh = (HEAD - LOB) / 6;
  const steps: [number, number, number][] = [[LOB, 1, -1.8], [LOB + fh, 1, -1.2], [LOB + 2 * fh, 1, -0.6], [LOB + 3 * fh, 3, 0]];
  let prev = FRONT;
  for (const [y0, n, o] of steps) {
    curtain(w, -H, H, y0, n, o, 'base', {
      spand: 0.8, pitch: 1.5, run: 5.6, fh,
      win: (i, u) => (lod === 2 ? { lit: LOOK.base * 0.8, litShare: 0.35 } : { lit: hash(y0 + i, Math.round(u), 3) < 0.6 ? 0.05 : +(LOOK.base * (0.7 + 0.6 * hash(y0 + i, Math.round(u)))).toFixed(2), kelvin: 4600, blind: 0 }),
    });
    w.h(M.dark, -H, H, y0, prev, o, true);
    if (!lod) {
      w.box(M.mullD, -H, H, y0 - 0.12, y0 + 0.18, o - 0.1, o + 0.22, FR | UP | DN);
      for (let i = 0; i < n; i++) w.box(M.fine, -H, H, y0 + i * fh + 2.4, y0 + i * fh + 2.48, o, o + 0.1, FR | UP | DN);
    }
    prev = o;
  }
  // dark head course and the projecting ledge
  w.q('dark', -H, H, HEAD, PIER_TOP, 0, 2);
  ledge(w, -H - 0.3, H + 0.3, PIER_TOP + 0.2, 3.2, 0);
  if (!lod) {
    for (const u of [-7, 0, 7]) w.graze(u, HEAD - 1.4, 1.5, 0.5, 8, WARM, -1);
    for (let u = -9; u <= 9; u += 3) w.h(M.lamp, u - 0.15, u + 0.15, PIER_TOP - 0.6, 1.6, 1.9, true);
  }

  for (const s of [-1, 1]) {
    const outer = s > 0 ? RT : LT;
    // main pier
    const [a, c] = mir(s, H, P.edge);
    coursed(w, a, c, -1.5, PIER_TOP, FRONT - 0.2, PO);
    if (lod < 2) {
      w.box(M.sill, a - 0.05, c + 0.05, -1, 0.5, -0.5, PO + 0.05, FR | UP | LT | RT);
      for (let i = 3; i < 9; i++) perf(w, ...mir(s, P.edge - 0.9, P.edge - 0.5), i * F + 0.1, i * F + COURSE - 0.1, PO);
      perf(w, ...mir(s, P.edge - 0.9, P.edge - 0.5), 6.6, PLINTH - 0.1, PO);
    }
    w.graze(s * (H + 3.4), 0.6, PO + 1.8, 1.1, 16);
    w.graze(s * (H + 3.4), POD.low + 0.5, PO + 1.6, 0.6, 14);
    w.fill(s * 18, 16, 12, 0.6, 34); w.fill(s * 18, 30, 12, 0.45, 30);

    // lower pink block: plain base, one tall grille under the dark band and a short one above it
    const [b0, b1] = mir(s, P.edge, POD.lx), bo = 0.3;
    coursed(w, b0, b1, -1.5, POD.low, POD.zu - P.bz, bo, FR | outer | UP);
    const [g0, g1] = mir(s, P.edge + 1.6, POD.lx - 0.9);
    perf(w, g0, g1, 6.6, PLINTH - 0.1, bo);
    perf(w, g0, g1, 3 * F + 0.1, 3 * F + COURSE - 0.1, bo);
    w.graze(s * (P.edge + 3.3), 0.6, 2.4, 0.9, 14);

    // white ribbon corner rising straight off the block
    ribbons(w, ...mir(s, P.edge, P.bx), 4 * F, 5, 'bandW', -P.back, outer);
    const r = wall(k, s > 0 ? 'e' : 'w', P.bx);
    ribbons(r, ...mir(-s, POD.zu, P.bz - P.back), 4 * F, 4, 'bandW', 0, s < 0 ? RT : LT);

    // lower grey corner block
    const cw = wall(k, 's', POD.z1), [c0, c1] = mir(s, POD.lx, POD.cx);
    column(cw, c0, c1, POD.walk, POD.low, 40 + s, 0.75);
    const [x0, x1] = mir(s, POD.lx, POD.cx);
    cub(k, M.roof, x0, 0, POD.zu, x1, POD.low, POD.z1, UP);
    cornerGround(cw, c0, c1, s);

    // upper inset column set back
    const uw = wall(k, 's', POD.zu), [u0, u1] = mir(s, P.bx, POD.ux);
    if (lod === 2) uw.q('grey', u0, u1, POD.low, POD.top);
    else { column(uw, u0, u1, POD.low, POD.c0, 50 + s, 0.45); coping(uw, u0, u1, 0, outer); }
  }
  if (lod < 2) {
    w.q(art('name'), H + 0.6, H + 5.4, 5.0, 6.2, PO + 0.03);
    w.q(art('addr'), H + 0.6, H + 5.4, 3.6, 4.2, PO + 0.03);
    for (let x = -9; x <= 9; x += 3) if (Math.abs(x) > 2 && !lod) cyl(k, M.steel, x, 27, 0.1, FL, 1.0, 8);
  }
  canopy(k);
}

function cornerGround(w: Wall, c0: number, c1: number, s: number) {
  const a = c0 + (s < 0 ? 0.9 : 0.6), u1 = c1 - (s < 0 ? 0.6 : 0.9);
  const shop = { img: 'dine2', room: 'restaurant' as const, c: '#ffe6cc' as Hex, g: 0.75, k: 3200 };
  if (w.k.lod === 2) { shopfront(w, c0, c1, 0, POD.walk, shop); return; }
  const set = -0.6;
  w.box('grey', c0, a, -1.5, POD.walk, set, 0, FR | RT); w.box('grey', u1, c1, -1.5, POD.walk, set, 0, FR | LT);
  w.h(M.soffit, a, u1, POD.walk, set, 0, true); w.h('pave', a, u1, FL, set, 0);
  shopfront(w, a, u1, set, POD.walk, shop, 0.7);
}
