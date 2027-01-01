// Neo-Palladian elevations: rusticated arched ground floor, pilastered upper storeys, modillion cornice.
import type { Surface } from '../_kit/kit';
import { arc, archivolt, back, bx, cb, chamfer, fan, flat, front, intrados, mould, pierced, reveal, side, spandrel, type G, type Hole } from './geo';
import { M, pane } from './look';
import { hash, TOWER_FACES, Y, type Face } from './plan';
import { ELEVS, LANTERN_Y, lanternX, sillOf, type Bay, type Elev } from './schedule';

type Prof = [number, number][];
const ends = (f: Face): [number, number] => [f.out0 ? 1 : -1, f.out1 ? 1 : -1];
export const onFace = (b: G, f: Face, fn: () => void) => b.at(f.o[0], 0, f.o[1], f.rot, fn);

const BAND: Prof = [[0, Y.band], [0.08, Y.band + 0.05], [0.08, Y.band + 0.25], [0.2, Y.band + 0.3], [0.42, Y.band + 0.5], [0.45, Y.band + 0.55], [0.45, Y.ledge - 0.06], [0.4, Y.ledge], [-0.05, Y.ledge]];
const cornice = (y: number, k = 1): Prof => [[0, y - 0.12], [0.1, y - 0.08], [0.14, y], [0.7 * k, y + 0.02], [0.72 * k, y + 0.3], [0.8 * k, y + 0.36], [0.9 * k, y + 0.5], [0.92 * k, y + 0.62], [0.86 * k, y + 0.65], [-0.4, y + 0.65]];
const simple = (y0: number, y1: number, d: number): Prof => [[0, y0], [d, y0 + 0.1], [d, y1], [-0.3, y1]];

function entablature(b: G, f: Face, cap: number, soffit: number, top: number, vents = false, k = 1) {
  const [e0, e1] = ends(f), L = f.L;
  front(b, M.trim, 0, L, cap, soffit, 0);
  if (b.lod === 0) {
    mould(b, M.trim, 0, L, [[0, cap - 0.1], [0.08, cap - 0.06], [0.08, cap + 0.08], [0, cap + 0.12]], e0, e1);
    mould(b, M.trim, 0, L, cornice(soffit, k), e0, e1);
    if (f.rank > 0) {
      const n = Math.round(L / 0.72);
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * L) / n;
        bx(b, M.bit, x - 0.13, x + 0.13, soffit - 0.2, soffit + 0.02, 0.1, 0.55 * k, f.rank === 2 ? 'flrb' : 'fb');
      }
    }
    if (vents) for (let i = 0; i < f.bays; i++) front(b, M.vent, i * f.pitch + 0.8, (i + 1) * f.pitch - 0.8, cap + 0.35, cap + 0.65, 0.015);
  } else {
    mould(b, M.trim, 0, L, simple(soffit - 0.15, soffit + 0.65, 0.85 * k), e0, e1);
    front(b, M.modil, 0, L, soffit - 0.3, soffit - 0.05, 0.3);
  }
  const y = soffit + 0.65;
  if (top > y + 0.05) {
    const a = f.out0 ? -0.1 : 0, c = f.out1 ? L + 0.1 : L;
    bx(b, M.trim, a, c, y, top, -0.35, 0.1, 'ftk');
    if (b.lod === 0) mould(b, M.trim, 0, L, [[0.1, top - 0.12], [0.16, top - 0.1], [0.16, top], [0.1, top]], e0, e1);
  }
}

function pilaster(b: G, x: number, w: number, y0: number, y1: number, hero: boolean, pedestal = true) {
  const h = w / 2, ped = pedestal ? y0 + 1.5 : y0;
  if (b.lod > 0) { bx(b, M.trim, x - h, x + h, y0, y1, 0, 0.14, 'flr'); return; }
  if (pedestal) {
    bx(b, M.trim, x - h - 0.12, x + h + 0.12, y0, y0 + 0.35, 0, 0.32, 'flrt');
    bx(b, M.trim, x - h - 0.06, x + h + 0.06, y0 + 0.35, ped - 0.2, 0, 0.26, 'flr');
    bx(b, M.trim, x - h - 0.14, x + h + 0.14, ped - 0.2, ped, 0, 0.34, 'flrtb');
    bx(b, M.bit, x - h - 0.05, x + h + 0.05, ped, ped + 0.14, 0, 0.22, 'flrt');
  }
  if (hero) chamfer(b, M.trim, x - h, x + h, ped, y1 - 0.4, 0, 0.16, 0.025, '');
  else bx(b, M.trim, x - h, x + h, ped, y1 - 0.4, 0, 0.16, 'flr');
  bx(b, M.bit, x - h - 0.04, x + h + 0.04, y1 - 0.42, y1 - 0.3, 0, 0.2, 'flrb');
  bx(b, M.bit, x - h - 0.1, x + h + 0.1, y1 - 0.3, y1 - 0.1, 0, 0.27, 'flrtb');
}

/** Joinery of a pair of casements with louvred lower panels. */
function joinery(b: G, h: Hole, z: number, louv: number, hero: boolean, leaves = 2) {
  const t = 0.1, d = z + 0.06, W = h.x1 - h.x0;
  bx(b, M.frame, h.x0, h.x0 + t, h.y0, h.y1, z, d, 'fr'); bx(b, M.frame, h.x1 - t, h.x1, h.y0, h.y1, z, d, 'fl');
  bx(b, M.frame, h.x0 + t, h.x1 - t, h.y1 - t, h.y1, z, d, 'fb'); bx(b, M.frame, h.x0 + t, h.x1 - t, h.y0, h.y0 + t, z, d, 'ft');
  for (let i = 1; i < leaves; i++) { const x = h.x0 + (W * i) / leaves; bx(b, M.frame, x - 0.07, x + 0.07, h.y0 + t, h.y1 - t, z, d, 'flr'); }
  const g0 = h.y0 + louv;
  if (louv > 0) {
    front(b, M.louvre, h.x0 + t, h.x1 - t, h.y0 + t, g0, z + 0.02);
    bx(b, M.frame, h.x0 + t, h.x1 - t, g0 - 0.06, g0 + 0.06, z, d, 'ftb');
  }
  const rows = Math.max(2, Math.round((h.y1 - g0) / 0.5));
  for (let j = 1; j < rows; j++) { const y = g0 + ((h.y1 - g0) * j) / rows; bx(b, M.frame, h.x0 + t, h.x1 - t, y - 0.025, y + 0.025, z, z + 0.035, hero ? 'ftb' : 'f'); }
  if (hero) for (let i = 0; i < leaves; i++) { const x = h.x0 + (W * (i + 0.5)) / leaves; bx(b, M.frame, x - 0.025, x + 0.025, g0, h.y1 - t, z, z + 0.035, 'flr'); }
}

function glazing(b: G, h: Hole, z: number, sill: number, seed: number, lit: number, drawn: boolean, louv = 0, leaves = 2) {
  const W = h.x1 - h.x0, H = h.y1 - h.y0;
  const m = pane(W, H, sill, leaves * 2, Math.max(2, Math.round((H - louv) / 0.5)), drawn, louv / H);
  b.shade({ glow: lit, phase: seed }, () => front(b, m, h.x0, h.x1, h.y0, h.y1, z, [h.x0, h.y0]));
}

function upperWindow(b: G, h: Hole, q: Bay, hero: boolean, tall: boolean) {
  const leaves = q.wide ? 4 : 2, louv = tall ? 1.15 : 0, sill = tall ? 0.4 : 5.2;
  if (b.lod > 0) {
    glazing(b, h, 0.05, sill, q.seed, q.lit, true, louv, leaves);
    front(b, M.trim, h.x0 - 0.2, h.x1 + 0.2, h.y0 - 0.12, h.y1 + 0.3, 0.015);
    if (tall) bx(b, M.trim, h.x0 - 0.3, h.x1 + 0.3, h.y1 + 0.3, h.y1 + 0.55, 0, 0.25, 'fbt');
    return;
  }
  const dep = 0.26;
  b.shade({ ao: 0.85 }, () => reveal(b, M.reveal, h, dep));
  glazing(b, { ...h, y0: h.y0 + louv }, -dep, sill + louv, q.seed, q.lit, false, 0, leaves);
  joinery(b, h, -dep, louv, hero, leaves);
  const a = 0.2;
  bx(b, M.trim, h.x0 - a, h.x0, h.y0, h.y1, 0, 0.06, 'flr'); bx(b, M.trim, h.x1, h.x1 + a, h.y0, h.y1, 0, 0.06, 'flr');
  if (tall) {
    bx(b, M.trim, h.x0 - a, h.x1 + a, h.y1, h.y1 + 0.4, 0, 0.08, 'flrb');
    mould(b, M.trim, h.x0 - a - 0.1, h.x1 + a + 0.1, hero
      ? [[0, h.y1 + 0.4], [0.14, h.y1 + 0.42], [0.26, h.y1 + 0.52], [0.28, h.y1 + 0.66], [0, h.y1 + 0.72]]
      : [[0, h.y1 + 0.4], [0.26, h.y1 + 0.48], [0.26, h.y1 + 0.66], [0, h.y1 + 0.7]], 0, 0, true);
    bx(b, M.trim, h.x0 - a - 0.05, h.x1 + a + 0.05, h.y0 - 0.12, h.y0, 0, 0.14, 'flrtb');
  } else {
    bx(b, M.trim, h.x0 - a, h.x1 + a, h.y1, h.y1 + a, 0, 0.06, 'flrtb');
    bx(b, M.trim, h.x0 - a - 0.08, h.x1 + a + 0.08, h.y0 - 0.16, h.y0, 0, 0.16, 'flrtb');
  }
}

/** Furnished room behind one ground-floor opening. */
function room(b: G, q: Bay, y0: number, z: number, half: number) {
  const fl = Math.max(0.15, y0 - 0.6), top = 5.3, a = q.c - half, c = q.c + half, bk = z - 3.4;
  const lost = (_x: number, _y: number, zz: number) => 0.7 * Math.min(1, Math.max(0, (z - zz) / 3.4));
  b.shade({ ao: 0.7, glow: q.litG > 0.1 ? q.litG : 0.06, phase: lost }, () => {
    front(b, q.ground === 'door' || q.seed > 0.85 ? M.inRed : M.inPanel, a, c, fl, top, bk);
    for (let i = 0; i < 3; i++) {
      const z0 = bk + (3.4 * i) / 3, z1 = bk + (3.4 * (i + 1)) / 3;
      flat(b, M.inFloor, a, c, fl, z0, z1); flat(b, M.inCeil, a, c, top, z0, z1, false);
      side(b, M.inWall, a, fl, top, z0, z1, 1); side(b, M.inWall, c, fl, top, z0, z1, -1);
    }
    pierced(b, M.inWall, a, c, fl, top, [{ x0: q.c - q.rx, x1: q.c + q.rx, y0, y1: q.spring + q.ry }], z - 0.05, back);
    b.at(q.c + 0.3, fl + 1.3, bk + 0.03, 0, () => front(b, M.inArt, 0, 0.9, 0, 1.5, 0));
    cb(b, M.inCase, q.c - 0.5, fl, z - 1.8, 0.7, 1.0, 0.7);
    b.lathe(q.seed > 0.5 ? M.inJade : M.inGold, [[0.1, 0], [0.2, 0.2], [0.18, 0.35], [0.08, 0.45], [0.1, 0.52]], q.c - 0.5, fl + 1.0, z - 1.8, 8);
    cb(b, M.inWood, q.c + 0.9, fl, bk + 0.4, 1.0, 0.85, 0.5);
    if (q.seed < 0.6 && q.ground !== 'door') front(b, M.inBlind, q.c - q.rx, q.c + q.rx, q.spring - 0.9, q.spring + q.ry, z - 0.12);
  });
}

function groundOpening(b: G, e: Elev, q: Bay, hero: boolean) {
  const { c, rx, ry, spring } = q, y0 = sillOf(q);
  const h: Hole = { x0: c - rx, x1: c + rx, y0, y1: spring };
  const n = hero ? 10 : 6;
  if (b.lod > 0) {
    if (q.ground === 'loggia') {
      // a real recess, so the arches keep their depth and their light from afar
      const D = 1.6;
      spandrel(b, M.base, c, spring, rx, ry, spring + ry, 0, 6);
      archivolt(b, M.baseTrim, c, spring, rx, ry, 0.28, 0, 0.07, 6);
      b.shade({ ao: 0.6, glow: -0.9 }, () => {
        intrados(b, M.inner, c, spring, rx, ry, -D, 0, 6);
        side(b, M.inner, h.x0, 0, spring + ry, -D, 0, 1); side(b, M.inner, h.x1, 0, spring + ry, -D, 0, -1);
        flat(b, M.inner, h.x0, h.x1, spring + ry, -D, 0, false);
        front(b, M.inner, h.x0, h.x1, 0, spring + ry, -D);
        front(b, M.door, c - 0.9, c + 0.9, 0.3, 3.2, -D + 0.04);
      });
      b.shade({ glow: 0.8, phase: q.seed }, () => front(b, pane(1.4, 2.2, 0.6, 2, 4, true), c - 0.7, c + 0.7, 0.7, 2.9, -D + 0.08, [c - 0.7, 0.7]));
      return;
    }
    glazing(b, h, 0.03, y0, q.seed, q.litG, true, 0.9);
    b.shade({ glow: q.litG, phase: q.seed }, () => fan(b, pane(rx * 2, ry, spring, 3, 1, true), c, spring, rx, ry, 0.03, 4));
    return;
  }
  spandrel(b, M.base, c, spring, rx, ry, spring + ry, 0, n);
  archivolt(b, M.baseTrim, c, spring, rx, ry, 0.28, 0, 0.07, n);
  if (q.ground === 'loggia') {
    const D = e.loggia || 2.6;
    b.shade({ ao: 0.7, glow: -0.9 }, () => {
      intrados(b, M.inner, c, spring, rx, ry, -0.9, 0, n);
      side(b, M.inner, h.x0, 0, spring, -0.9, 0, 1); side(b, M.inner, h.x1, 0, spring, -0.9, 0, -1);
      flat(b, M.paveIn, h.x0, h.x1, 0.04, -0.9, 0);
      if (!e.loggia) {
        front(b, M.inner, h.x0, h.x1, 0, spring + ry, -D);
        side(b, M.inner, h.x0, 0, spring + ry, -D, -0.9, 1); side(b, M.inner, h.x1, 0, spring + ry, -D, -0.9, -1);
        flat(b, M.inner, h.x0, h.x1, spring + ry, -D, -0.9, false); flat(b, M.paveIn, h.x0, h.x1, 0.04, -D, -0.9);
        front(b, M.door, c - 0.7, c + 0.7, 0, 2.8, -D + 0.03);
      }
    });
    for (const s of [-1, 1]) { const x = c + s * rx; bx(b, M.baseTrim, s < 0 ? x - 0.6 : x - 0.06, s < 0 ? x + 0.06 : x + 0.6, spring - 0.22, spring, -0.9, 0.1, 'flrtb'); }
    return;
  }
  const dep = 0.32;
  b.shade({ ao: 0.85 }, () => { reveal(b, M.reveal, h, dep); intrados(b, M.reveal, c, spring, rx, ry, -dep, 0, n); });
  if (q.ground === 'shutter') { front(b, M.shutter, h.x0, h.x1, 0, spring, -dep); fan(b, M.shutter, c, spring, rx, ry, -dep, n); return; }
  const louv = q.ground === 'door' ? 0.5 : 0.9;
  if (q.room) {
    front(b, M.clear, h.x0, h.x1, y0 + louv, spring, -dep);
    fan(b, M.clear, c, spring, rx, ry, -dep, n);
    room(b, q, y0, -dep, Math.min(1.9, e.f.pitch / 2 - 0.1));
  } else {
    glazing(b, { ...h, y0: y0 + louv }, -dep, y0 + louv, q.seed, q.litG, false);
    b.shade({ glow: q.litG, phase: q.seed }, () => fan(b, pane(rx * 2, ry, spring, 3, 1, false), c, spring, rx, ry, -dep, n));
  }
  joinery(b, h, -dep, louv, hero, rx > 1 ? 4 : 2);
  // radiating fanlight bars
  const bars = hero ? 5 : 3;
  for (let i = 1; i <= bars; i++) {
    const [x, y] = arc(c, spring, rx, ry, i / (bars + 1));
    b.quad(M.frame, [c + 0.02, spring, -dep + 0.03], [x + 0.02, y, -dep + 0.03], [x - 0.02, y, -dep + 0.03], [c - 0.02, spring, -dep + 0.03]);
  }
  if (q.ground === 'arch') bx(b, M.baseTrim, h.x0 - 0.1, h.x1 + 0.1, y0 - 0.12, y0, 0, 0.1, 'flrtb');
  else {
    if (q.raised) bx(b, M.kerb, h.x0 - 0.1, h.x1 + 0.1, Y.terrace, y0, 0, 0.3, 'flrt');
    else { bx(b, M.kerb, h.x0 - 0.15, h.x1 + 0.15, 0, 0.15, 0, 0.6, 'flrt'); bx(b, M.kerb, h.x0 - 0.1, h.x1 + 0.1, 0.15, 0.3, 0, 0.3, 'flrt'); }
    bx(b, M.bronze, c + 0.1, c + 0.14, y0 + 0.9, y0 + 1.3, -dep + 0.06, -dep + 0.12, 'flr');
  }
}

function lantern(b: G, x: number) {
  b.at(x, LANTERN_Y, 0, 0, () => {
    bx(b, M.iron, -0.06, 0.06, -0.45, -0.1, 0, 0.04, 'flrt');
    bx(b, M.iron, -0.02, 0.02, -0.32, -0.28, 0, 0.36, 'lrtb');
    b.cylinder(M.bulb, 0, -0.28, 0.36, 0.09, 0.36, 6, { rTop: 0.14, flat: true, top: false });
    b.cylinder(M.iron, 0, 0.08, 0.36, 0.17, 0.16, 6, { rTop: 0.02, flat: true, top: false });
  });
}

/** The open loggia behind the three arches of the east porch. */
function porchLoggia(b: G, e: Elev) {
  const L = e.f.L, D = e.loggia, top = 5.6, z = -0.9;
  const holes = e.bays.map((q) => ({ x0: q.c - q.rx, x1: q.c + q.rx, y0: 0, y1: q.spring + q.ry }));
  b.shade({ ao: 0.7, glow: -0.9 }, () => {
    pierced(b, M.inner, 0.9, L - 0.9, 0, top, holes, z, back);
    for (const q of e.bays) spandrel(b, M.inner, q.c, q.spring, q.rx, q.ry, q.spring + q.ry, z, 10, true);
    flat(b, M.paveIn, 0.9, L - 0.9, 0.04, -D, z);
    flat(b, M.inner, 0.9, L - 0.9, top, -D, z, false);
    front(b, M.inner, 0, L, 0, top + 0.2, -D);
    // returns either side of the side arches
    for (const [x, d] of [[0.9, 1], [L - 0.9, -1]] as const) {
      side(b, M.inner, x, 0, top, -1.75, z, d); side(b, M.inner, x, 0, top, -D, -5.75, d);
      side(b, M.inner, x, 4.85, top, -5.75, -1.75, d);
      b.at(x, 0, -3.75, (d * Math.PI) / 2, () => spandrel(b, M.inner, 0, 3.6, 2, 1.25, 4.85, 0, 10));
    }
    for (const q of e.bays) {
      for (let i = 0; i < 3; i++) bx(b, M.kerb, q.c - 1.5, q.c + 1.5, 0, 0.16 * (i + 1), -D, -D + 1.3 - i * 0.32, 'flrt');
      bx(b, M.door, q.c - 1.05, q.c + 1.05, 0.48, 3.3, -D, -D + 0.08, 'flr');
      archivolt(b, M.trim, q.c, 3.3, 1.05, 0.9, 0.25, -D, 0.1, 10);
      for (const s of [-1, 1]) bx(b, M.trim, q.c + s * 1.17 - 0.12, q.c + s * 1.17 + 0.12, 0.48, 3.3, -D, -D + 0.1, 'flr');
      for (const s of [-1, 1]) b.strut(M.steel, [q.c + s * 1.6, 1.0, -D + 1.3], [q.c + s * 1.6, 1.45, -D + 0.2], 0.025, 4);
    }
  });
  for (const q of e.bays) {
    b.shade({ glow: 0.9, phase: q.seed }, () => {
      const m = pane(0.8, 2.3, 0.7, 2, 4, false);
      for (const s of [-1, 1]) front(b, m, q.c + s * 0.5 - 0.4, q.c + s * 0.5 + 0.4, 0.8, 3.1, -D + 0.09, [q.c + s * 0.5 - 0.4, 0.8]);
      fan(b, pane(2.1, 0.9, 3.3, 4, 1, true), q.c, 3.3, 1.05, 0.9, -D + 0.03, 10);
    });
    cb(b, M.down, q.c, top - 0.03, -3.4, 0.3, 0.02, 0.3, 'b');
  }
}

function elevation(b: G, e: Elev) {
  const { f } = e, L = f.L, hero = f.rank === 2, near = b.lod === 0;
  const [e0, e1] = ends(f);
  const holesG: Hole[] = [], holesU: Hole[] = [];
  const wins: [Hole, Bay, boolean][] = [];
  for (const q of e.bays) {
    if (q.ground !== 'none' && q.ground !== 'blank' && (near || q.ground === 'loggia')) holesG.push({ x0: q.c - q.rx, x1: q.c + q.rx, y0: sillOf(q), y1: q.spring + q.ry });
    if (f.pitch < 2.6) continue;
    const t: Hole = { x0: q.c - q.w / 2, x1: q.c + q.w / 2, y0: Y.win0, y1: Y.win1 }, u: Hole = { x0: q.c - q.tw / 2, x1: q.c + q.tw / 2, y0: Y.top0, y1: Y.top1 };
    holesU.push(t, u); wins.push([t, q, true], [u, q, false]);
  }
  b.shade({ glow: e.light, phase: (x) => x / f.pitch }, () => {
    front(b, M.baseTrim, 0, L, Y.foot, 0);
    if (f.rank === 0) { front(b, M.wall, 0, L, 0, Y.eave); return; }
    pierced(b, M.base, 0, L, 0, Y.band + 0.1, holesG);
    pierced(b, M.wall, 0, L, Y.ledge - 0.05, Y.cap, near ? holesU : []);
    if (near) {
      mould(b, M.trim, 0, L, BAND, e0, e1);
      // plinth between openings that reach the ground
      let x = 0;
      const low = holesG.filter((h) => h.y0 < Y.plinth).concat({ x0: L, x1: L, y0: 0, y1: 0 });
      for (const h of low) { if (h.x0 - x > 0.05) mould(b, M.baseTrim, x, h.x0, [[0.14, -0.3], [0.14, Y.plinth - 0.1], [0, Y.plinth]], x === 0 ? e0 : 0, h.x0 === L ? e1 : 0, true); x = h.x1; }
    } else mould(b, M.trim, 0, L, simple(Y.band + 0.2, Y.ledge, 0.4), e0, e1);
    entablature(b, f, Y.cap, Y.soffit, Y.parapet, e.vents);
    for (let k = 0; k <= f.bays; k++) {
      const corner = (k === 0 && f.out0) || (k === f.bays && f.out1);
      const w = corner ? 1.1 : 0.8;
      pilaster(b, Math.min(L - w / 2 + 0.16, Math.max(w / 2 - 0.16, k * f.pitch)), w, Y.ledge, Y.cap, hero);
    }
    for (const [h, q, tall] of wins) upperWindow(b, h, q, hero, tall);
    for (const q of e.bays) if (q.ground !== 'none' && q.ground !== 'blank') groundOpening(b, e, q, hero);
    if (e.balcony) {
      const a = 0.6, c = L - 0.6;
      bx(b, M.trim, a, c, Y.ledge - 0.3, Y.ledge, 0, 1.5, 'flrtb');
      bx(b, M.iron, a, c, Y.ledge + 1.0, Y.ledge + 1.06, 1.4, 1.46, 'ftk');
      if (near) {
        for (let x = a; x <= c; x += 0.16) front(b, M.iron, x, x + 0.025, Y.ledge, Y.ledge + 1, 1.43);
        for (const [x, d] of [[a, -1], [c, 1]] as const) { side(b, M.iron, x, Y.ledge + 1, Y.ledge + 1.06, 0, 1.46, d); for (let z = 0.1; z < 1.4; z += 0.16) side(b, M.iron, x, Y.ledge, Y.ledge + 1, z, z + 0.025, d); }
      }
    }
    if (near) {
      for (const k of e.lanterns) lantern(b, lanternX(e, k));
      if (e.sign) {
        // thin white railing along the ledge
        const z = 0.38;
        for (const y of [0.2, 0.5]) bx(b, M.frame, 0.3, L - 0.3, Y.ledge + y, Y.ledge + y + 0.04, z - 0.02, z + 0.02, 'ftb');
        for (let x = 0.3; x <= L - 0.29; x += (L - 0.6) / 12) bx(b, M.frame, x - 0.02, x + 0.02, Y.ledge, Y.ledge + 0.54, z - 0.02, z + 0.02, 'flr');
      }
      // rainwater pipes; the entrance front has one just inside each corner pilaster
      if (e.sign) for (const x of [1.25, L - 1.25]) {
        b.cylinder(M.frame, x, 0, 0.2, 0.07, Y.soffit - 0.5, 6, { top: false });
        bx(b, M.bit, x - 0.16, x + 0.16, Y.soffit - 0.55, Y.soffit - 0.2, 0, 0.4, 'flrb');
      }
      const pipes = f.bays > 3 ? [f.pitch * Math.floor(f.bays / 2) + 0.62] : [];
      for (const x of pipes) {
        b.cylinder(M.frame, x, 0, 0.55, 0.07, Y.soffit - 0.5, 6, { top: false });
        bx(b, M.bit, x - 0.18, x + 0.18, Y.soffit - 0.55, Y.soffit - 0.2, 0.2, 0.7, 'flrb');
      }
      if (e.light > 0.7) for (const q of e.bays) for (const s of [-1, 1]) cb(b, M.iron, q.c + s * (q.w / 2 + 0.55), Y.ledge, 0.25, 0.2, 0.12, 0.14);
    }
  });
  if (near && e.loggia && f.side === 'e') porchLoggia(b, e);
}

function towerFace(b: G, f: Face) {
  const near = b.lod === 0, hero = f.rank === 2;
  const wins: [Hole, Bay][] = [];
  for (let i = 0; i < f.bays; i++) {
    const c = (i + 0.5) * f.pitch, wide = f.side !== 's' && i === (f.side === 'w' ? 1 : f.bays - 2), w = wide ? 2.8 : 1.5, seed = hash(f.i * 11 + i * 3.3 + 500);
    wins.push([{ x0: c - w / 2, x1: c + w / 2, y0: Y.up0, y1: Y.up1 }, { i, c, w, seed, wide, lit: seed < 0.15 ? 0.5 : 0.02 } as Bay]);
  }
  b.shade({ glow: 0.8, phase: (x) => x / f.pitch }, () => {
    pierced(b, M.wall, 0, f.L, Y.eave, Y.upCap, near ? wins.map((w) => w[0]) : []);
    front(b, M.trim, 0, f.L, Y.eave, Y.parapet + 0.3, 0.12);
    for (let k = 0; k <= f.bays; k++) pilaster(b, Math.min(f.L - 0.3, Math.max(0.3, k * f.pitch)), 0.9, Y.parapet + 0.3, Y.upCap, hero, false);
    for (const [h, q] of wins) {
      if (!near) { glazing(b, h, 0.03, 0.8, q.seed, q.lit, true, 0.7, q.wide ? 4 : 2); continue; }
      b.shade({ ao: 0.7 }, () => reveal(b, M.reveal, h, 0.3));
      glazing(b, { ...h, y0: h.y0 + 0.7 }, -0.3, 1.5, q.seed, q.lit, false, 0, q.wide ? 4 : 2);
      joinery(b, h, -0.3, 0.7, hero, q.wide ? 4 : 2);
      bx(b, M.trim, h.x0 - 0.2, h.x0, h.y0, h.y1, 0, 0.06, 'flr'); bx(b, M.trim, h.x1, h.x1 + 0.2, h.y0, h.y1, 0, 0.06, 'flr');
      bx(b, M.trim, h.x0 - 0.3, h.x1 + 0.3, h.y1, h.y1 + 0.25, 0, 0.18, 'flrtb'); bx(b, M.trim, h.x0 - 0.28, h.x1 + 0.28, h.y0 - 0.15, h.y0, 0, 0.16, 'flrtb');
    }
    entablature(b, f, Y.upCap, Y.upSoffit, Y.upEave + 0.6, false, 0.85);
  });
}

export function facades(b: G) {
  for (const e of ELEVS) onFace(b, e.f, () => elevation(b, e));
  for (const f of TOWER_FACES) onFace(b, f, () => towerFace(b, f));
}

/** Distant shell. */
export function farFace(b: G, f: Face, y0: number, y1: number, m: Surface = M.far) {
  onFace(b, f, () => {
    b.begin(m);
    const v = (x: number, y: number) => b.vert(x, y, 0, 0, 0, 1, x / f.pitch, y);
    const a = v(0, y0), c = v(f.L, y0), d = v(f.L, y1), e = v(0, y1);
    b.tri(a, c, d); b.tri(a, d, e);
    const [e0, e1] = ends(f);
    mould(b, M.trim, 0, f.L, [[0, y1 - 1.4], [0.8, y1 - 1.3], [0.8, y1 - 0.75], [0, y1 - 0.7]], e0, e1);
  });
}
