// The hotel block: timber-lined balconies between flared glass corners, under a glazed crown.
import { Matrix4 } from 'three';
import type { Surface } from '../_kit/kit';
import { bx, chamfer, facet, flat, front, ledge, panel, pierced, reveal, side, type G, type Hole } from './geo';
import { M, pane } from './look';
import { CORE, CORE_TOP, DECK, ELEVS, ends, faceOf, H, hash, HOTEL, LANDING_Y, lvl, PODIUM, PORCH, WATER, type Elev } from './plan';
import { armchair, glassRail, lounger, onFace, table } from './props';

/** Run fn in the leaning frame of an elevation. */
export function onElev(b: G, e: Elev, fn: () => void) {
  onFace(b, e, () => {
    const k = e.lean / (H.roof - DECK);
    if (k) b.transform(new Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, k, 1, -k * H.roof, 0, 0, 0, 1));
    fn();
  });
}
export const CLEAR = H.storey - H.slab;
export const bayX = (e: Elev, i: number) => e.s0 + i * e.pitch;
export const roomSeed = (e: Elev, i: number, l: number) => hash(e.i * 101 + i * 7.3 + l * 31.7);
export const roomLit = (e: Elev, i: number, l: number) => { const r = hash(e.i * 57 + i * 13.1 + l * 3.9); return r < 0.12 ? 0.4 + 3 * r : 0; };

/** Tapered glazing between the face ends and the balcony run, or across the whole face. */
function curtain(b: G, e: Elev, y0: number, y1: number, part: 'l' | 'r' | 'all', m: Surface, far: Surface, rows: number, z = 0) {
  const span = (y: number): [number, number] => { const [a, c] = ends(e, y); return part === 'l' ? [a, e.s0] : part === 'r' ? [e.s1, c] : [a, c]; };
  const [a0, c0] = span(y0), [a1, c1] = span(y1);
  if (c1 - a1 < 0.05) return;
  panel(b, b.lod ? far : m, [[a0, y0], [c0, y0], [c1, y1], [a1, y1]], z, 0, DECK);
  if (b.lod) return;
  const d = z + 0.07;
  for (let x = Math.ceil(a1 / 1.4) * 1.4; x < c1 - 0.1; x += 1.4) {
    // mullions stop where the raking edge crosses them
    let lo = y0;
    if (x < a0) lo = y0 + ((a0 - x) / (a0 - a1)) * (y1 - y0);
    if (x > c0) lo = y0 + ((x - c0) / (c1 - c0)) * (y1 - y0);
    if (x > a1 + 0.1) bx(b, M.mullion, x - 0.035, x + 0.035, lo, y1, z, d, 'flr');
  }
  const n = Math.max(1, Math.round((y1 - y0) / rows));
  for (let j = 0; j <= n; j++) {
    const y = y0 + ((y1 - y0) * j) / n, [a, c] = span(y);
    bx(b, M.mullion, a, c, y - 0.035, y + 0.035, z, d, 'ftb');
  }
  // raking corner posts
  if (part !== 'r') b.beam(M.mullion, [a0 + 0.05, y0, z], [a1 + 0.05, y1, z], 0.14);
  if (part !== 'l') b.beam(M.mullion, [c0 - 0.05, y0, z], [c1 - 0.05, y1, z], 0.14);
}

/** Dividers are thick timber walls that widen toward the soffit. */
const DIV = 0.2;

function room(b: G, e: Elev, i: number, l: number) {
  const x0 = bayX(e, i), x1 = x0 + e.pitch, y = lvl(l), z = -H.depth, seed = roomSeed(e, i, l), lit = roomLit(e, i, l);
  const g0 = x0 + DIV, g1 = x1 - DIV, w = g1 - g0;
  const glass = pane(w, CLEAR, b.lod > 0);
  if (b.lod) { b.shade({ glow: lit, phase: seed, ao: 0.85 }, () => front(b, glass, g0, g1, y, y + CLEAR, z, [g0, y])); return; }
  // Upright side lights beside a wide leaf that rakes back toward its head.
  const gm = g0 + w * 0.42, k = 0.14;
  const leaf = (a: number, c: number, ts: number[]) => {
    b.shade({ glow: lit, phase: seed, ao: 0.85 }, () => front(b, glass, a, c, y, y + CLEAR, z, [g0, y]));
    for (const t of ts) { const x = g0 + t * w; bx(b, M.frame, x - 0.04, x + 0.04, y, y + CLEAR, z, z + 0.08, 'flr'); }
    for (const t of [0.04, CLEAR - 0.36, CLEAR - 0.04]) bx(b, M.frame, a, c, y + t - 0.04, y + t + 0.04, z, z + 0.07, 'ftb');
  };
  leaf(g0, gm, [0, 0.2, 0.42]);
  b.save().transform(new Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, -k, 1, k * y + 0.1, 0, 0, 0, 1));
  leaf(gm, g1, [1]);
  b.restore();
  b.shade({ glow: 0.12 + lit * 0.8 }, () => flat(b, M.down, x0 + 1.8, x1 - 1.8, y + CLEAR - 0.01, z + 0.7, z + 0.78, false));
  const r = hash(seed * 31), j = (hash(seed * 17) - 0.5) * 0.25;
  b.shade({ glow: -0.03 - lit * 0.25, ao: 0.8 }, () => {
    if (l === 0) {
      // ground suites: full-width privacy screen, paired loungers, plunge pools at both ends
      bx(b, M.timberBit, x0, x1, y, y + 1.25, 0.6, 0.75, 'fkt');
      if (i === 0 || i === e.bays - 1) {
        bx(b, M.plinth, x0 + 0.6, x1 - 0.6, y, y + 0.35, 1.8, 4.2, 'flrk');
        flat(b, M.pool, x0 + 0.6, x1 - 0.6, y + 0.35, 1.8, 4.2);
      } else {
        lounger(b, x0 + 1.6, y, 2.4 + j, 0.05); lounger(b, x0 + 2.8, y, 2.5, -0.05 + j * 0.3);
      }
    } else if (e.lower === 'pool') {
      lounger(b, x0 + 1.5 + j, y, z + 0.95, Math.PI / 2 + j * 0.3);
      if (r > 0.25) lounger(b, x1 - 1.5, y, z + 0.95, -Math.PI / 2 - j * 0.3);
    } else if (r > 0.15) {
      armchair(b, x0 + 1.3, y, z + 0.9, 0.5 + j); armchair(b, x0 + 3.1, y, z + 0.95, -0.6 + j);
      table(b, x0 + 2.2, y, z + 1.0, 0.5, 0.45);
    }
  });
}

function divider(b: G, e: Elev, i: number, l: number) {
  const x = bayX(e, i), y = lvl(l), z = -H.depth - 0.35, f = l === 0 ? 1.6 : -0.15, top = y + CLEAR;
  const glow = 0.9 + 0.15 * hash(i + l * 5 + e.i * 3);
  if (b.lod) {
    bx(b, M.timber, x - DIV, x + DIV, y, top, z, f, 'flr');
    b.shade({ glow }, () => front(b, M.strip, x - 0.18, x + 0.18, y + 0.1, top - 0.1, f + 0.02, [0, y + 0.1]));
    if (l === 0) front(b, M.timber, x - e.pitch, x, y, y + 1.25, 0.75);
    return;
  }
  b.shade({ glow: -0.05, tint: 0.94 + 0.12 * hash(i * 3 + l + e.i) }, () => {
    const lo = DIV - 0.06, hi = DIV + 0.06, ff = f - 0.3;
    for (const s of [-1, 1]) facet(b, M.timber, [[x + s * lo, y, z], [x + s * lo, y, ff], [x + s * hi, top, ff], [x + s * hi, top, z]], (p) => [p[2], p[1]], [s, 0, 0]);
    panel(b, M.timber, [[x - lo, y], [x + lo, y], [x + hi, top], [x - hi, top]], ff);
    if (l === 0) flat(b, M.timber, x - hi, x + hi, top, 0, ff);
  });
  // glass fin capping the wall, lit along its edge
  chamfer(b, M.fin, x - 0.14, x + 0.14, y, top, f - 0.3, f, 0.03, l === 0 ? 't' : '');
  b.shade({ glow }, () => {
    front(b, M.strip, x - 0.14, x + 0.14, y + 0.08, top - 0.08, f + 0.01, [0, y + 0.08]);
    for (const s of [-1, 1]) facet(b, M.strip, [[x + s * 0.15, y + 0.08, f - 0.25], [x + s * 0.15, y + 0.08, f], [x + s * 0.15, top - 0.08, f], [x + s * 0.15, top - 0.08, f - 0.25]], (p) => [p[2], p[1] - y], [s, 0, 0]);
  });
}

function balconies(b: G, e: Elev) {
  const z = -H.depth - 0.35;
  for (let l = e.first; l < H.levels; l++) {
    const y = lvl(l), ground = l === 0;
    b.shade({ glow: -0.04, ao: 0.75 }, () => {
      flat(b, ground ? M.deck : M.floor, e.s0, e.s1, y + (ground ? 0.02 : 0), z, ground ? 5 : 0);
      flat(b, M.soffit, e.s0, e.s1, y + CLEAR, z, 0, false);
    });
    if (!ground) {
      if (!(e.lower === 'porch' && l === e.first)) b.shade({ glow: -0.03 }, () => {
        if (b.lod) front(b, M.edge, e.s0, e.s1, y - H.slab, y, 0.02);
        else ledge(b, M.edge, e.s0, e.s1, y - H.slab, y, -0.3, 0.02);
      });
      glassRail(b, e.s0, e.s1, y, -0.06);
    }
    for (let i = 0; i < e.bays; i++) room(b, e, i, l);
    for (let i = 1; i < e.bays; i++) divider(b, e, i, l);
    side(b, M.timber, e.s0, y, y + CLEAR, z, 0, 1); side(b, M.timber, e.s1, y, y + CLEAR, z, 0, -1);
    front(b, M.timber, e.s0, e.s0 + DIV, y, y + CLEAR, -0.2); front(b, M.timber, e.s1 - DIV, e.s1, y, y + CLEAR, -0.2);
  }
  if (!b.lod) {
    bx(b, M.mullion, e.s0 - 0.08, e.s0 + 0.04, lvl(e.first), H.crown, -0.1, 0.08, 'flr');
    bx(b, M.mullion, e.s1 - 0.04, e.s1 + 0.08, lvl(e.first), H.crown, -0.1, 0.08, 'flr');
  }
}

function porch(b: G, e: Elev) {
  const top = lvl(e.first), under = top - PORCH.beam, d = -PORCH.depth, { s0, s1 } = e, F = PORCH.floor;
  b.shade({ glow: -0.08 }, () => {
    if (b.lod) bx(b, M.beam, s0, s1, under, top, -0.8, 0.05, 'fb');
    else ledge(b, M.beam, s0, s1, under, top, -0.8, 0.05, 0.06);
    flat(b, M.porchCeil, s0, s1, under, d, -0.8, false);
    side(b, M.beam, s0, F, under, d, 0, 1); side(b, M.beam, s1, F, under, d, 0, -1);
    flat(b, M.plinth, s0, s1, F + 0.01, d, 0);
  });
  front(b, b.lod ? M.hallFar : M.hall, s0, s1, F, under, d, [0, F]);
  for (const t of PORCH.cols) {
    const x = s0 + (s1 - s0) * t;
    b.shade({ glow: -0.5 }, () => b.cylinder(M.column, x, F, -1.2, 0.7, under - F, b.pick(20, 8), { top: false }));
  }
  if (b.lod) return;
  for (let x = s0 + 1.4; x < s1; x += 1.4) bx(b, M.mullion, x - 0.04, x + 0.04, F, under, d, d + 0.1, 'flr');
  bx(b, M.mullion, s0, s1, F + 3.4, F + 3.48, d, d + 0.1, 'ftb');
  b.shade({ glow: 1 }, () => { for (let x = s0 + 1.5; x < s1 - 1; x += 2.6) for (const z of [-2.4, -5, -7.4]) flat(b, M.down, x - 0.1, x + 0.1, under - 0.02, z - 0.1, z + 0.1, false); });
  b.shade({ glow: -0.2 }, () => {
    for (let i = 0; i < 4; i++) {
      const x = s0 + 4 + i * 7;
      armchair(b, x, F, d + 2.2, 0, M.rattan, M.cushion, 2.2); armchair(b, x - 1.8, F, d + 3.6, 1.4); armchair(b, x + 1.8, F, d + 3.6, -1.5);
      table(b, x, F, d + 3.6, 1.1, 0.42, M.dark, M.iron, 0.7);
    }
  });
}

/** Raised grey platform in front of the porch, in three stepped bays over a lower glazed level. */
function podium(b: G) {
  const F = PORCH.floor, base = LANDING_Y, lip = F - 0.6;
  PODIUM.forEach((r, k) => {
    b.shade({ glow: -0.05 }, () => {
      flat(b, M.plinth, r.x0, r.x1, F, r.z0, r.z1);
      bx(b, M.podClad, r.x0, r.x1, WATER - 1, F, r.z0, r.z1, b.lod === 2 ? 'flrk' : 'flr');
      if (b.lod === 2) return;
      bx(b, M.plinth, r.x0 - 0.2, r.x1 + 0.2, lip, F + 0.02, r.z0 - 0.9, r.z1, 'flrbt');
      for (const s of ['n', 'e', 'w'] as const) {
        const f = faceOf(r, s);
        onFace(b, f, () => {
          if (s === 'n') {
            const solid = k === 0 ? 5.2 : 1.6;
            const door: Hole = { x0: solid, x1: f.L - 0.5, y0: base, y1: lip };
            const win: Hole = { x0: 2.2, x1: 4.0, y0: base + 0.6, y1: base + 2.2 };
            const holes = k === 0 ? [win, door] : [door];
            front(b, M.quay, 0, f.L, WATER - 1, base, 0);
            pierced(b, M.podClad, 0, f.L, base, F, holes);
            for (const h of holes) {
              reveal(b, M.podClad, h, 0.5);
              front(b, M.hallFar, h.x0, h.x1, h.y0, h.y1, -0.5, [0, base]);
            }
            if (k === 0) for (const [a, c] of [[0.4, win.x0], [win.x1, solid]]) front(b, M.band, a, c, base + 0.6, base + 1.3, 0.02);
            if (!b.lod) for (let x = door.x0 + 1.3; x < door.x1 - 0.5; x += 1.3) bx(b, M.frame, x - 0.04, x + 0.04, base, lip, -0.5, -0.42, 'flr');
            glassRail(b, 0, f.L, F, 0.75, 1.1, M.railClear);
          } else {
            const nb = s === 'e' ? PODIUM[k - 1] : PODIUM[k + 1];
            const len = (nb ? nb.z0 : 24.5) - r.z0 + 0.75;
            if (len > 0.9) glassRail(b, s === 'e' ? f.L - len + 0.75 : -0.75, s === 'e' ? f.L + 0.75 : len - 0.75, F, 0.05, 1.1, M.railClear);
          }
        });
      }
    });
  });
}

/** Beige limestone core on the Collyer Quay front, grooved and lit at the groove ends. */
function core(b: G) {
  const { x0, x1, z0, z1 } = CORE;
  b.shade({ glow: -0.12 }, () => {
    bx(b, M.lime, x0, x1, DECK - 0.2, CORE_TOP, z0, z1, 'flk');
    flat(b, M.membrane, x0, x1, CORE_TOP, z0, z1);
    if (b.lod === 2) return;
    const f = faceOf(CORE, 'w');
    onFace(b, f, () => {
      const n = 30, h = (CORE_TOP - 1) / n, g = 3.6;
      for (let i = 0; i < n; i++) {
        const y = 1 + i * h;
        for (const [a, c, inner] of [[0, g, g], [f.L - g, f.L, f.L - g]]) {
          if (b.lod) { if (i % 2) continue; } else front(b, M.groove, a, c, y, y + 0.16, 0.02);
          b.shade({ glow: 0.7 }, () => front(b, M.cove, Math.min(inner, inner + (inner < 5 ? -1.3 : 1.3)), Math.max(inner, inner + (inner < 5 ? -1.3 : 1.3)), y + 0.03, y + 0.13, 0.04));
        }
      }
      if (!b.lod) for (const s of ['n', 's'] as const) {
        const q = faceOf(CORE, s);
        onFace(b, q, () => {
          const [a, c] = s === 'n' ? [q.L - 3, q.L] : [0, 3];
          for (let i = 0; i < n; i++) front(b, M.groove, a, c, 1 + i * h, 1.16 + i * h, 0.02);
        });
      }
    });
  });
}

function elevation(b: G, e: Elev) {
  onElev(b, e, () => {
    const y0 = lvl(e.first);
    if (e.lower === 'core') {
      curtain(b, e, DECK, H.crown - H.storey, 'l', M.hall, M.hallFar, 3.4); curtain(b, e, DECK, H.crown - H.storey, 'r', M.hall, M.hallFar, 3.4);
      curtain(b, e, H.crown - H.storey, H.roof, 'l', M.crown, M.crownFar, 2); curtain(b, e, H.crown - H.storey, H.roof, 'r', M.crown, M.crownFar, 2);
      return;
    }
    if (b.lod === 2) {
      const [a, c] = ends(e, DECK);
      if (e.first) panel(b, M.hallFar, [[a, DECK], [c, DECK], [ends(e, y0)[1], y0], [ends(e, y0)[0], y0]], 0, 0, DECK);
      panel(b, M.far, [[e.s0, y0], [e.s1, y0], [e.s1, H.crown], [e.s0, H.crown]], 0, e.s0, DECK, 1 / e.pitch);
      for (const p of ['l', 'r'] as const) curtain(b, e, y0, H.crown, p, M.glaze, M.glazeFar, 1.7);
      curtain(b, e, H.crown, H.roof, 'all', M.crown, M.crownFar, 2.5);
      return;
    }
    if (e.lower === 'porch') { porch(b, e); curtain(b, e, DECK, y0, 'l', M.glaze, M.glazeFar, 1.7); curtain(b, e, DECK, y0, 'r', M.glaze, M.glazeFar, 1.7); }
    else if (e.lower === 'glass') {
      curtain(b, e, DECK, lvl(2), 'all', M.hall, M.hallFar, 3.4);
      curtain(b, e, lvl(2), y0, 'all', M.glaze, M.glazeFar, 1.7);
    }
    curtain(b, e, y0, H.crown, 'l', M.glaze, M.glazeFar, 1.7);
    curtain(b, e, y0, H.crown, 'r', M.glaze, M.glazeFar, 1.7);
    balconies(b, e);
    curtain(b, e, H.crown, H.roof, 'all', M.crown, M.crownFar, 2.5);
    if (!b.lod) ledge(b, M.edge, 0, e.L, H.roof - 0.05, H.roof + 0.08, -0.4, 0.1, 0.03);
  });
}

export function hotel(b: G) {
  for (const e of ELEVS) elevation(b, e);
  core(b); podium(b);
  // roof deck, hidden behind the crown
  flat(b, M.membrane, HOTEL.x0 + 0.3, HOTEL.x1 - 0.3, H.roof - 0.3, HOTEL.z0 + 0.3, HOTEL.z1 - 0.3);
}
