// Central Telephone Exchange, 4 George Street: rounded panelled cores at the corners, a recessed slot
// beside each core, louvre bands over rows of small vents, and a vaulted covered walkway at the base.
import { TV, claddingSpec, louvreBand, noise, pieces, plan2, ringIn, roundedPath, skin, tones } from './calib-relief';
import type { LouvreLook, Station } from './calib-relief';
import { bevelBox, closeOnly, closeSwap, railing, revealBox, trimBox, windowFrame } from './detail';
import { orient } from './geom';
import type { BuildCtx } from './kit';
import { wallWithHoles } from './shapes';
import type { Opening } from './shapes';
import { F_ALL, F_BOTTOM, F_FRONT, F_LEFT, F_NOBACK, F_RIGHT, F_TOP, at, frameBetween } from './sink';
import type { Frame, Surf } from './sink';
import type { Vec2, Vec3 } from './types';

const CLAD = '#eef0f2';
const clad: Surf = { mat: 'paint', scan: 'paint', color: CLAD, rough: -0.1 };
const core: Surf = { mat: 'metal', scan: 'aluminium', color: '#e2e7ec', rough: 0.45 };
const coreTones = tones(core, ['#e2e7ec', '#dde2e8', '#e6eaee']);
const joint: Surf = { mat: 'paint', scan: 'none', color: '#c9cdd1', rough: 0.4 };
const groove: Surf = { mat: 'paint', scan: 'none', color: '#a2a8ae', rough: 0.5 };
const inner: Surf = { mat: 'concrete', scan: 'concrete', color: '#c2c7cc', rough: 0.4 };
const LOUVRE: LouvreLook = {
  blade: { mat: 'paint', scan: 'paint', color: '#b4b9be', rough: 0.6 },
  flat: { mat: 'louvre', scan: 'louvre', color: '#c4c9ce', rough: 0.6 },
  back: { mat: 'paint', scan: 'none', color: '#5a5f65', rough: 0.8 },
  post: { mat: 'metal', scan: 'aluminium', color: '#c0c5ca', rough: 0.4 },
  reveal: { mat: 'paint', scan: 'paint', color: '#d4d8dc', rough: 0.2 },
};
const vent: Surf = { mat: 'glass', color: '#23272c', rough: 0.2 };
const frameS: Surf = { mat: 'metal', scan: 'aluminium', color: '#8e949a', rough: 0.4 };
const stone: Surf = { mat: 'granite', scan: 'granite', color: '#b9b6b0', rough: 0.3 };

// Dimensions in metres.
const CORE_L = 5.0, CORE_E = 4.6, R_OUT = 2.9, R_IN = 1.5;
const FACE = -0.8, END = -0.6, SLOT_W = 2.4, SLOT_D = 1.6, LOUVRE_D = 0.35, VENT_D = 0.35;
const GROUND = 6.4, SETBACK = 3.2, MOD = 12.6, MODS = 4, START = 7.2;
const ROOF = START + MOD * MODS + 1.4, CORE_TOP = ROOF + 2.0, CORE_BACK = 3.9;

export function buildExchange(ctx: BuildCtx) {
  const { g, b, lod } = ctx, part = ctx.parts[0], Y = b.groundY;
  // Front faces South Canal Road (bearing 26).
  const e = part.edges.reduce((m, q) => (Math.abs(((q.bearing - 26 + 540) % 360) - 180) < Math.abs(((m.bearing - 26 + 540) % 360) - 180) ? q : m));
  const L = e.len, W = part.edges[(e.i + 1) % part.edges.length].len;
  const F: Frame = { x: e.a[0], y: Y, z: e.a[1], tx: e.t[0], tz: e.t[1], nx: e.n[0], nz: e.n[1], len: L };
  const C = [plan2(F, 0, 0), plan2(F, L, 0), plan2(F, L, -W), plan2(F, 0, -W)];
  // 0 front, 1 west end, 2 rear, 3 east end
  const sides = C.map((c, i) => frameBetween(c, C[(i + 1) % 4], Y));
  g.baseSlot = ctx.spec(part.p, { glowMode: 'none', wear: 0.25, grime: 0.7 });

  const deck = deckOf(F, L, W);

  sides.forEach((f, i) => {
    const long = i % 2 === 0;
    coreAt(ctx, f, long ? CORE_L : CORE_E, long ? CORE_E : CORE_L);
    if (long) longFace(ctx, f, i); else endFace(ctx, f, i);
  });

  // roof deck and parapet
  g.surf({ mat: 'membrane', color: '#7d7f80' }); g.cap(deck, Y + ROOF - 1);
  if (lod < 2) {
    const ring = deck;
    g.surf(clad); g.sweep(ring, Y + ROOF - 1, [[0, 0], [0, 1], [-0.35, 1], [-0.35, 0]]);
    g.surf(frameS); g.sweep(ring, Y + ROOF, [[0.06, -0.12], [0.06, 0.05], [-0.4, 0.05]]);
    ctx.addRoof({ poly: ringIn(F, CORE_L + 1, -W + 3, L - CORE_L - 1, -3), holes: [], y: Y + ROOF - 1, parapet: 1, part, blocked: [], kind: 'plant' });
  }
  base(ctx, F, sides, L, W);
  if (lod < 2) walkway(ctx, F, L, W);
}

/** Outline of the shaft between the cores, with its corners cut back inside them. */
function deckOf(F: Frame, L: number, W: number): Vec2[] {
  const s0 = -END, s1 = L + END, d0 = -W - FACE, d1 = FACE, k = 2.5;
  return orient(([[s0 + k, d1], [s1 - k, d1], [s1, d1 - k], [s1, d0 + k], [s1 - k, d0], [s0 + k, d0], [s0, d0 + k], [s0, d1 - k]] as Vec2[]).map(([s, d]) => plan2(F, s, d)));
}

/** The core at the left end of face f, wrapping onto the previous face. */
function coreAt(ctx: BuildCtx, f: Frame, a: number, c: number) {
  const { g, lod } = ctx, Y = f.y, seg = [8, 3, 2][lod];
  const path = roundedPath(f, [[CORE_BACK, -c, 0], [0, -c, R_IN], [0, 0, R_OUT], [a, 0, R_IN], [a, -CORE_BACK, 0]], seg);
  const top: Vec2[] = orient([...path.map((p) => [p.x, p.z] as Vec2), plan2(f, a, -c)]);
  const y0 = ctx.skirtY, y1 = Y + CORE_TOP;
  g.surf(core); skin(g, path, y0, Y, 0, 0, 0.7, 0.8);
  const rows = Math.round(CORE_TOP / 1.8), rh = CORE_TOP / rows, len = path[path.length - 1].u;
  const cols = Math.max(4, Math.round(len / 1.5));
  if (lod === 2) skin(g, path, Y, y1);
  else if (lod === 1) {
    skin(g, path, Y, y1);
    g.surf(joint); for (let j = 4; j < rows; j += 4) skin(g, path, Y + j * rh - 0.04, Y + j * rh + 0.04, 0.03);
  } else {
    const vert = pieces(path, cols, 1, 0);
    const fine = pieces(path, cols, 2, 0.04);
    for (let k = 0; k < rows; k += 8) {
      const k1 = Math.min(rows, k + 8), h0 = Y + k * rh, h1 = Y + k1 * rh;
      closeSwap(ctx, () => {
        g.surf(core); skin(g, path, h0, h1, 0, 0, k ? 1 : 0.8, 1);
        g.surf(joint);
        for (let j = Math.max(1, k); j < k1; j++) if (j % 2 === 0) skin(g, path, Y + j * rh - 0.03, Y + j * rh + 0.03, 0.02);
        for (let i = 1; i < cols; i++) skin(g, strip(vert[i][0], 0.03), h0, h1, 0.02);
      }, () => {
        g.surf(groove); skin(g, path, h0, h1, -0.03);
        for (let j = k; j < k1; j++) for (let i = 0; i < cols; i++) {
          const q = fine[i], lo = Y + j * rh + 0.03, hi = Y + (j + 1) * rh - 0.03;
          g.surf(coreTones[Math.floor(noise(i, j, f.x) * 3)]);
          skin(g, q, lo - 0.02, lo + 0.02, -0.02, 0.02, 0.75, 1);
          skin(g, q, lo + 0.02, hi, 0.02, 0.02, j ? 1 : 0.8, 1);
        }
      }, { shadow: 'keep' });
    }
  }
  g.surf(frameS);
  if (lod < 2) skin(g, path, y1 - 0.25, y1, 0.08);
  g.surf({ mat: 'membrane', color: '#8a8c8e' }); g.cap(top, y1);
  // close the hidden inner sides above the roof and below the shaft
  g.surf(clad);
  const p0 = plan2(f, CORE_BACK, -c), p1 = plan2(f, a, -c), p2 = plan2(f, a, -CORE_BACK);
  for (const [m, n] of [[p2, p1], [p1, p0]]) { const q = frameBetween(m, n, Y); g.rect(q, 0, -3, q.len, CORE_TOP); }
}
const strip = (p: Station, w: number): Station[] => [-w, w].map((o) => ({ ...p, x: p.x + p.nz * o, z: p.z - p.nx * o, u: p.u + o }));

/** Cladding between openings, on one grid for the whole face. */
function cladding(ctx: BuildCtx, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Opening[]) {
  ctx.g.facade(claddingSpec(ctx, CLAD, 1.5, 2.1));
  wallWithHoles(ctx, f, s0, h0, s1, h1, holes, d, (a, b, c, e) => ctx.g.rect(f, a, b, c, e, d, [0, -START]));
}

function vents(ctx: BuildCtx, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, n: number, seed: number) {
  const g = ctx.g, w = (s1 - s0) / n, vw = Math.min(0.8, w * 0.55);
  const holes: Opening[] = Array.from({ length: n }, (_, i) => ({ s0: s0 + (i + 0.5) * w - vw / 2, s1: s0 + (i + 0.5) * w + vw / 2, h0, h1 }));
  if (ctx.lod === 2) { g.surf({ ...clad, color: '#8c9196' }); g.rect(f, s0, h0, s1, h1, d); return; }
  if (ctx.lod > 0) {
    cladding(ctx, f, s0, h0, s1, h1, d, []);
    g.surf(vent); for (const o of holes) g.rect(f, o.s0, o.h0, o.s1, o.h1, d + 0.06);
    return;
  }
  cladding(ctx, f, s0, h0, s1, h1, d, holes);
  g.surf({ ...LOUVRE.reveal, color: '#8e949a' }); for (const o of holes) revealBox(g, f, o, VENT_D, { d, ao: 0.4 });
  holes.forEach((o, i) => {
    const r = noise(i, seed, h0);
    g.surf(r < 0.12 ? { ...vent, color: '#4a5058' } : vent); g.rect(f, o.s0, o.h0, o.s1, o.h1, d - VENT_D, undefined, 0.9, 0.6);
  });
  closeOnly(ctx, () => {
    g.surf(frameS);
    for (const o of holes) { windowFrame(g, f, o.s0, o.h0, o.s1, o.h1, d - VENT_D, 0.06, 0.06); trimBox(g, f, o.s0 - 0.04, o.h0 - 0.06, d - 0.02, o.s1 + 0.04, o.h0, d + 0.07, F_NOBACK); }
  }, { shadow: 'none', reach: 0.7 });
}

function band(ctx: BuildCtx, f: Frame, o: Opening, d: number) {
  const g = ctx.g;
  if (ctx.lod === 0) { louvreBand(ctx, f, o, d, LOUVRE_D, LOUVRE); return; }
  g.surf(LOUVRE.flat); g.rect(f, o.s0, o.h0, o.s1, o.h1, d - (ctx.lod === 1 ? LOUVRE_D : 0), undefined, 0.95, 0.85);
  if (ctx.lod === 1) { g.surf(LOUVRE.reveal); revealBox(g, f, o, LOUVRE_D, { d, ao: 0.5 }); }
}

function longFace(ctx: BuildCtx, f: Frame, side: number) {
  const g = ctx.g, d = FACE, a = CORE_L, c = f.len - CORE_L, s0 = a + SLOT_W, s1 = c - SLOT_W, top = ROOF - 1;
  g.surf({ ...clad, color: '#c4c9ce' });
  g.rect(f, a - R_IN, GROUND, a, ROOF, d - SLOT_D, undefined, 0.6, 0.6); g.rect(f, c, GROUND, c + R_IN, ROOF, d - SLOT_D, undefined, 0.6, 0.6);
  cladding(ctx, f, a, GROUND, c, START, d, []);
  for (let m = 0; m < MODS; m++) {
    const h = START + m * MOD, seed = side * 10 + m;
    // from the bottom: cladding, vents, cladding, louvres, cladding
    cladding(ctx, f, s0, h, s1, h + 6.2, d, []);
    vents(ctx, f, s0, s1, h + 6.2, h + 7.5, d, 19, seed);
    cladding(ctx, f, s0, h + 7.5, s1, h + 9.0, d, []);
    band(ctx, f, { s0, s1, h0: h + 9.0, h1: h + 11.8 }, d);
    cladding(ctx, f, s0, h + 11.8, s1, h + MOD, d, []);
    for (const [p, q] of [[a, s0], [s1, c]]) slot(ctx, f, p, q, h, d, seed);
  }
  cladding(ctx, f, a, START + MOD * MODS, c, top, d, []);
}

/** Recessed slot with two openings per module, bridged by clad cross bands. */
function slot(ctx: BuildCtx, f: Frame, p: number, q: number, h: number, d: number, seed: number) {
  const g = ctx.g, i = d - SLOT_D;
  const open: [number, number][] = [[h + 0.6, h + 7.6], [h + 8.8, h + 12.1]];
  let y = h;
  for (const [lo, hi] of open) {
    cladding(ctx, f, p, y, q, lo, d, []);
    const o = { s0: p, s1: q, h0: lo, h1: hi };
    if (ctx.lod === 2) { g.surf({ ...inner, color: '#5c6167' }); g.rect(f, p, lo, q, hi, d); }
    else {
      g.surf({ ...clad, color: '#c8cdd2' }); revealBox(g, f, o, SLOT_D, { d, ao: 0.55 });
      g.surf(inner); g.rect(f, p, lo, q, hi, i, undefined, 0.85, 0.6);
      if (ctx.lod === 0) {
        g.surf(vent); g.rect(f, p + 0.7, lo + 0.3, q - 0.7, lo + 2.3, i + 0.02, undefined, 0.7, 0.6);
        if (hi - lo > 5) g.rect(f, p + 0.8, h + 6.2, q - 0.8, h + 7.4, i + 0.02, undefined, 0.6, 0.5);
        closeOnly(ctx, () => { g.surf(frameS); const s = noise(seed, p) < 0.5 ? p + 0.35 : q - 0.35; trimBox(g, f, s - 0.06, lo, i, s + 0.06, hi, i + 0.14, TV); }, { shadow: 'none', reach: 0.6 });
      }
    }
    y = hi;
  }
  cladding(ctx, f, p, y, q, h + MOD, d, []);
}

function endFace(ctx: BuildCtx, f: Frame, side: number) {
  const g = ctx.g, d = END, a = CORE_E, c = f.len - CORE_E, top = ROOF - 1, m0 = 1.6;
  const s0 = a + m0, s1 = c - m0;
  // fill between the cladding and the rounded cores
  g.surf({ ...clad, color: '#d6dade' });
  g.rect(f, a - R_IN, GROUND, a, ROOF, d, undefined, 0.85, 0.85); g.rect(f, c, GROUND, c + R_IN, ROOF, d, undefined, 0.85, 0.85);
  cladding(ctx, f, a, GROUND, c, START, d, []);
  cladding(ctx, f, a, START, s0, START + MOD * MODS, d, []);
  cladding(ctx, f, s1, START, c, START + MOD * MODS, d, []);
  for (let m = 0; m < MODS; m++) {
    const h = START + m * MOD, seed = side * 10 + m;
    cladding(ctx, f, s0, h, s1, h + 6.2, d, []);
    vents(ctx, f, s0, s1, h + 6.2, h + 7.5, d, 6, seed);
    cladding(ctx, f, s0, h + 7.5, s1, h + 9.0, d, []);
    band(ctx, f, { s0, s1, h0: h + 9.0, h1: h + 11.8 }, d);
    cladding(ctx, f, s0, h + 11.8, s1, h + MOD, d, []);
  }
  cladding(ctx, f, a, START + MOD * MODS, c, top, d, []);
}

/** Ground storey set back under the shaft. */
function base(ctx: BuildCtx, F: Frame, sides: Frame[], L: number, W: number) {
  const { g, lod } = ctx, Y = F.y;
  const deck = deckOf(F, L, W);
  g.surf({ mat: 'concrete', scan: 'concrete', color: '#b4b6b6', ao: 0.55 }); g.cap(deck, Y + GROUND, [], true);
  const ring = ringIn(F, SETBACK, -W + SETBACK, L - SETBACK, -SETBACK);
  if (lod === 2) { g.surf({ ...stone, color: '#6e6e6c' }); g.walls(ring, ctx.skirtY, Y + GROUND); return; }
  const glass = ctx.spec(ctx.parts[0].p, { glass: '#3a4248', interior: 'lobby', lit: 0.8, warm: 0.6, glowMode: 'none', rooms: 'lobby' });
  sides.forEach((f, i) => {
    const a = SETBACK, c = f.len - SETBACK, d = -SETBACK, mid = 3.9;
    g.surf(stone); g.rect(f, a, -3, c, 0, d, undefined, 0.7, 0.7);
    const n = Math.max(1, Math.round((c - a) / 7)), w = (c - a) / n;
    for (let k = 0; k < n; k++) {
      const s = a + k * w, o = { s0: s + 1.1, s1: s + w - 1.1, h0: 0.15, h1: 3.2 };
      g.surf(stone); wallWithHoles(ctx, f, s, 0, s + w, mid, [o], d, (p, q, r, t) => g.rect(f, p, q, r, t, d, undefined, 0.75, 0.6));
      revealBox(g, f, o, 0.4, { d, ao: 0.45 });
      const door = i === 0 && k === Math.floor(n / 2);
      if (door || (i === 0 && k % 2 === 0)) g.pane(f, glass, o.s0, o.h0, o.s1, o.h1, d - 0.4, { seed: k * 37 });
      else { g.surf({ mat: 'shutter', color: '#8c8f92', rough: 0.4 }); g.rect(f, o.s0, o.h0, o.s1, o.h1, d - 0.4, undefined, 0.7, 0.5); }
      if (lod === 0) { g.surf({ mat: 'metal', scan: 'steel-dark', color: '#4a4e52' }); windowFrame(g, f, o.s0, o.h0, o.s1, o.h1, d - 0.4, 0.08, 0.08, door ? 4 : 3); }
    }
    // louvred mezzanine under the overhang
    g.surf({ ...LOUVRE.flat, color: '#6f6a64' }); g.rect(f, a, mid, c, GROUND, d, undefined, 0.6, 0.4);
    if (lod === 0) {
      g.surf(stone); trimBox(g, f, a, mid - 0.15, d, c, mid + 0.15, d + 0.2, F_FRONT | F_TOP | F_BOTTOM);
      for (let k = 0; k <= n; k++) { const s = a + k * w; bevelBox(g, f, s - 0.4, -1, d, s + 0.4, GROUND, d + 0.45, { bevel: 0.05, faces: TV }); }
      for (let k = 0; k < n; k++) { const s = a + (k + 0.5) * w; g.light('#ffe2b8', 2.5); g.box(f, s - 0.6, GROUND - 0.06, d + 1.2, s + 0.6, GROUND, d + 1.5, F_BOTTOM); }
      if (i === 0) g.spill.push({ pos: at(f, f.len / 2, 4, d + 2), dir: [f.nx * 0.4, -1, f.nz * 0.4], color: '#ffe2b8', intensity: 18, range: 14 });
    }
  });
}

/** Barrel-vaulted covered walkway along the front, wrapping round onto the east end. */
function walkway(ctx: BuildCtx, F: Frame, L: number, W: number) {
  const { g, lod } = ctx, Y = F.y, off = 1.7, hw = 1.4, eave = 2.8, rise = 0.9;
  const path = roundedPath(F, [[-off, -W + 1, 0], [-off, off, off + 0.5], [L + 1, off, 0]], lod ? 3 : 6);
  const seg = lod ? 4 : 8;
  const P = (p: Station, k: number, grow = 0): Vec3 => {
    const t = (k / seg) * Math.PI, o = -Math.cos(t) * (hw + grow);
    return [p.x + p.nx * o, Y + eave + Math.sin(t) * (rise + grow), p.z + p.nz * o];
  };
  const shell = (run: Station[], grow: number, under: boolean) => {
    for (let i = 0; i + 1 < run.length; i++) for (let k = 0; k < seg; k++) {
      const A = P(run[i], k, grow), B = P(run[i + 1], k, grow), C = P(run[i + 1], k + 1, grow), D = P(run[i], k + 1, grow);
      // A->B runs along the path; k grows outward
      if (under) g.quad(A, B, C, D, [0.6, 0.6, 0.6, 0.6]); else g.quad(B, A, D, C);
    }
  };
  g.surf({ mat: 'metal', scan: 'bronze', color: '#6e5a50', rough: 0.3 }); shell(path, 0, false);
  g.surf({ mat: 'paint', color: '#6a5448', rough: 0.5 }); shell(path, -0.06, true);
  const len = path[path.length - 1].u, n = Math.round(len / 3.2), bays = pieces(path, n, 1);
  g.surf({ mat: 'metal', scan: 'aluminium', color: '#c8c8c4', rough: 0.3 });
  for (let i = 0; i <= n; i++) {
    const p = i < n ? bays[i][0] : bays[n - 1][1];
    if (lod === 0) shell(strip(p, 0.06), 0.04, false);
    const x = p.x + p.nx * (hw - 0.15), z = p.z + p.nz * (hw - 0.15);
    g.cyl(x, Y - 0.5, z, 0.08, eave + 0.75, lod ? 4 : 6, 0.08, false);
  }
  if (lod > 0) return;
  // edge beams and a handrail along the outer side
  for (let i = 0; i < n; i++) {
    const [p, q] = bays[i];
    const o = (r: Station, k: number): Vec2 => [r.x + r.nx * k, r.z + r.nz * k];
    const f = frameBetween(o(p, hw - 0.15), o(q, hw - 0.15), Y);
    g.surf({ mat: 'metal', scan: 'aluminium', color: '#b8b8b4', rough: 0.3 });
    g.box(f, 0, eave - 0.05, -0.06, f.len, eave + 0.2, 0.06, F_ALL & ~F_LEFT & ~F_RIGHT, 0.8);
    if (i % 6 !== 3) railing(g, f, 0, f.len, 0, 0, { rails: 2, post: 3.2 });
    if (i % 2 === 0) { g.light('#fff0d8', 2); g.box(f, f.len / 2 - 0.5, eave + rise - 0.25, -1.45, f.len / 2 + 0.5, eave + rise - 0.15, -1.25, F_BOTTOM | F_FRONT); }
  }
}
