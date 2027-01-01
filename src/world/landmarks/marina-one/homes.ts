import { rng, type MeshBuilder } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { HOME_FRONTS, type Front } from './fronts';
import { GROUND, homeBulge, homeCurve, homeLedge, homeOuter, homeRing, R, RF } from './layout';
import { curvedLobby, framedGlass, lobby } from './lobby';
import { louvre, louvreFar } from './louvre';
import { homePodium, homeRemodelled } from './marina-one-mat-podium';
import { mark, T } from './marina-one-mat-tags';
import { BAY, M } from './mats';
import { cheek, deck, edges, face, fin, fit, glazed, levels, normals, panel, pathLength, sheet, skin, slabOn, strip, type Side } from './shapes';

const D = -2.6;

function balustrade(b: MeshBuilder, f: Side, p: number, q: number, y: number, o: number) {
  panel(b, M.railGlass, f, p, q, y + 0.15, y + 1.2, o);
  // Handrail as a two-sided ridge.
  face(b, M.steel, f.p(p, y + 1.18, o + 0.04), f.p(q, y + 1.18, o + 0.04), f.p(q, y + 1.26, o), f.p(p, y + 1.26, o), [f.out[0], 0.5, f.out[2]]);
  face(b, M.steel, f.p(p, y + 1.26, o), f.p(q, y + 1.26, o), f.p(q, y + 1.18, o - 0.04), f.p(p, y + 1.18, o - 0.04), [-f.out[0], 0.5, -f.out[2]]);
}

/** One multi-storey balcony frame. */
function frameBox(b: MeshBuilder, f: Side, p: number, q: number, k: number, len: number, o: number, dark: boolean, r: () => number) {
  const y0 = k * RF, y1 = (k + len) * RF, t = 0.55, s = dark ? M.frameDark : M.frame;
  if (b.lod === 1) {
    panel(b, s, f, p, q, y0 - 0.35, y0 + 0.35, o); panel(b, s, f, p, q, y1 - 0.35, y1 + 0.35, o);
    panel(b, s, f, p, p + 0.7, y0 + 0.35, y1 - 0.35, o); panel(b, s, f, q - 0.7, q, y0 + 0.35, y1 - 0.35, o);
    cheek(b, s, f, p, y0, y1, D, o, -1); cheek(b, s, f, q, y0, y1, D, o, 1);
    deck(b, s, f, p, q, y0, D, o, true);
    for (let j = 1; j < len; j++) panel(b, M.paleSlab, f, p + 0.7, q - 0.7, y0 + j * RF - 0.25, y0 + j * RF + 0.3, o - 0.3);
    return;
  }
  // Frames stacked on one another share the floor line, each keeping to its own half.
  slabOn(b, s, f, p, q, y0 + 0.02, y0 + 0.32, D, o);
  slabOn(b, s, f, p, q, y1 - 0.3, y1 - 0.02, D, o);
  // Projecting lip that catches light along the frame.
  if (k < 20) {
    slabOn(b, s, f, p, q, y1 - 0.42, y1 - 0.02, o, o + 0.2);
    slabOn(b, s, f, p, q, y0 + 0.02, y0 + 0.42, o, o + 0.2);
  }
  slabOn(b, s, f, p, p + t, y0 + 0.32, y1 - 0.3, D, o, 'tb');
  slabOn(b, s, f, q - t, q, y0 + 0.32, y1 - 0.3, D, o, 'tb');
  for (let j = 0; j < len; j++) {
    const y = y0 + j * RF;
    if (j > 0) slabOn(b, M.paleSlab, f, p + t, q - t, y - 0.25, y + 0.2, D, o - 0.25, 'lr');
    balustrade(b, f, p + t, q - t, y + (j ? 0.05 : 0.17), o - 0.32);
    const v = r();
    b.detail(k < 17 ? 'high' : 'ultra', (d) => furnish(d, f, p + t, q - t, y + (j ? 0.2 : 0.32), o, v));
  }
  b.detail('ultra', (d) => {
    // Projecting lip around the frame and a screen of fins on some bays.
    if (k >= 20) slabOn(d, s, f, p - 0.05, q + 0.05, y1 - 0.45, y1, o, o + 0.15);
    if (dark || k % 4 === 0) for (let u = p + t + 0.2; u < p + t + 1.6; u += 0.3) fin(d, M.frameDark, f, u, y0 + 0.32, y1 - 0.3, o - 0.2, 0.12, 0.15);
  });
  // Inner window frames.
  const m = Math.max(2, Math.round((q - p) / 1.8));
  mark(T.hide, () => { if (k < 20) for (let i = 1; i < m; i++) fin(b, M.mullion, f, p + ((q - p) * i) / m, y0 + 0.32, y1 - 0.3, D, 0.12, 0.22); });
}

function furnish(d: MeshBuilder, f: Side, p: number, q: number, y: number, o: number, v: number) {
  const mid = (p + q) / 2 + (v - 0.5) * (q - p) * 0.4;
  for (let u = p + 1.5; u < q - 0.5; u += 1.8) fin(d, M.steel, f, u, y, y + 1.0, o - 0.34, 0.06, 0.06);
  if (v < 0.4) {
    slabOn(d, M.wood, f, mid - 0.5, mid + 0.5, y + 0.7, y + 0.75, o - 1.5, o - 0.8, '', true);
    slabOn(d, M.darkM, f, mid - 0.04, mid + 0.04, y, y + 0.7, o - 1.2, o - 1.1, 'tb');
    for (const s of [-0.9, 0.9]) slabOn(d, M.paleSlab, f, mid + s - 0.25, mid + s + 0.25, y, y + 0.6, o - 1.4, o - 0.9, 'b');
  } else if (v < 0.75) slabOn(d, M.hedge, f, p + 0.1, p + 1.6, y, y + 0.8, D + 0.1, D + 0.7, 'b');
}

/** Cantilevered balcony outside the frames. */
function balcony(b: MeshBuilder, f: Side, p: number, q: number, k: number) {
  const y = k * RF, o = 1.3;
  if (b.lod === 1) { panel(b, M.paleSlab, f, p, q, y - 0.3, y + 0.9, o); deck(b, M.paleSlab, f, p, q, y - 0.3, D, o, true); return; }
  slabOn(b, M.paleSlab, f, p, q, y + 0.02, y + 0.35, D, o);
  balustrade(b, f, p + 0.05, q - 0.05, y + 0.2, o - 0.08);
  cheek(b, M.railGlass, f, p + 0.05, y + 0.35, y + 1.4, D, o - 0.08, -1);
  cheek(b, M.railGlass, f, q - 0.05, y + 0.35, y + 1.4, D, o - 0.08, 1);
}

/** One run of apartments: interlocking frames that step sideways every few storeys. */
function homeRun(b: MeshBuilder, f: Side, u0: number, u1: number, seed: number, swap = 0) {
  const r = rng(seed), rp = rng(seed + 1);
  const len = u1 - u0, d = b.lod < 2 ? D : 0;
  b.shade({ ao: d < 0 ? 0.8 : 1 }, () => glazed(b, b.near ? M.homeFront : M.homePainted, f, R.base, R.roof, d, BAY, u0, u1, Math.round(u0 / BAY) * BAY));
  if (d < 0) {
    b.shade({ ao: 0.75 }, () => { cheek(b, M.frameDark, f, u0, R.base, R.roof, d, 0, 1); cheek(b, M.frameDark, f, u1, R.base, R.roof, d, 0, -1); });
    deck(b, M.soffitHi, f, u0, u1, R.base, d, 0, true);
    // Stacks of frames climb in a zigzag. Each frame overlaps about half of the one below, and the
    // strips left between stacks stay flush glazing with the odd cantilevered balcony.
    mark(swap, () => {
    const stacks = Math.max(1, Math.round(len / 11)), sw = len / stacks;
    for (let i = 0; i < stacks; i++) {
      const s0 = u0 + i * sw + 0.15, s1 = s0 + sw - 0.3, room = s1 - s0;
      let k = 5, side = (i + Math.floor(r() * 2)) % 2;
      const dark = r() < 0.3;
      if (i % 2) { balcony(b, f, s0 + 1, s1 - 1, k); k += 1; }
      while (k < 35) {
        const pick = r();
        let h = pick < 0.4 ? 3 : pick < 0.85 ? 2 : 4;
        if (35 - k - h < 2) h = 35 - k;
        const w = room * (0.5 + r() * 0.32), v = r(), o = 0.4 + r() * 1.5, sub = rng(Math.floor(r() * 1e9));
        const slide = (room - w) * (side ? 1 - r() * 0.35 : r() * 0.35);
        const p = s0 + slide, q = p + w;
        frameBox(b, f, p, q, k, h, o, dark, sub);
        const [g0, g1] = side ? [s0 + 0.3, p - 0.3] : [q + 0.3, s1 - 0.3];
        if (g1 - g0 > 2.5 && v < 0.35) balcony(b, f, g0, g1, k + (v < 0.3 ? 0 : h - 1));
        side = 1 - side; k += h;
      }
    }
    });
    if (b.near) mark(T.hide, () => {
      // Window frames on the wall behind.
      const n = Math.round(len / BAY), w = len / n;
      for (let i = 1; i < n; i++) slabOn(b, M.frameDark, f, u0 + i * w - 0.25, u0 + i * w + 0.25, R.base, R.roof, d, d + 1.0, 'tb');
      for (let y = R.base + RF; y < R.roof - 0.1; y += RF) strip(b, M.spandrel, f, u0, u1, y - 0.3, y + 0.3, d, 0.3);
    });
  }
  // Roof portals of varying height over a lower penthouse.
  const n = Math.max(1, Math.round(len / BAY)), bw = len / n;
  for (let i = 0; i < n; i++) {
    const a = u0 + i * bw, c = a + bw, v = rp(), w2 = rp();
    const top = i === 0 && u0 === 0 ? R.top : w2 < 0.3 ? R.top : R.top - RF * (1 + Math.floor(w2 * 2));
    if (i === 0 || (v < 0.7 && i % 2 === 0)) {
      const bk = -3, t = 1.0;
      slabOn(b, M.frame, f, a, a + t, R.roof, top - t, bk, 0, 'tb', b.lod < 2);
      slabOn(b, M.frame, f, c - t, c, R.roof, top - t, bk, 0, 'tb', b.lod < 2);
      slabOn(b, M.frame, f, a, c, top - t, top, bk, 0, b.lod < 2 ? '' : 'tb', b.lod < 2);
    }
  }
  if (b.lod < 2) slabOn(b, M.bronzeClad, f, u0 + 1, u1 - 1, R.roof, R.roof + RF * 1.5, -9, -3.5, 'b');
}

function homeBase(b: MeshBuilder, f: Side, F: Front, tag: string) {
  if (b.lod === 2) { glazed(b, M.homeGround, f, 0, R.base, 0, 2); return; }
  const o = -F.inset, u0 = F.t0, u1 = f.len - F.t1;
  lobby(b, f, { u0, u1, o, depth: F.depth, top: F.top, doors: F.doors, kind: 'home', far: M.homeGround, seed: F.id + tag, bay: 2.4 });
  // Corner glazing continues around the building.
  const a = F.t0 >= -o ? -o : 0, c = F.t1 >= -o ? f.len + o : f.len;
  for (const [p, q] of [[a, u0], [u1, c]]) if (q - p > 0.01) framedGlass(b, M.homeGround, f, p, q, 0, F.top, o, 6, 2);
  b.shade({ ao: 0.75 }, () => framedGlass(b, M.homeLobby, f, a, c, F.top, R.base, o, 6, 2));
  mark(T.hide, () => { slabOn(b, M.frameDark, f, a, c, F.top - 0.2, F.top + 0.6, o, o + 0.9, 'lr'); });
  // Straight columns under a transfer beam.
  const n = Math.max(2, Math.round(f.len / 9)), w = f.len / n;
  const swap = homeRemodelled(b, F) ? T.oldA : T.keep;
  mark(swap, () => {
  for (let i = 0; i <= n; i++) {
    const [x, , z] = f.p(Math.min(f.len - 1.5, Math.max(1.5, i * w)), 0, -1.5);
    b.cylinder(M.homeColumn, x, 0, z, 0.7, R.base - 1, b.pick(12, 6), { top: false });
    if (b.near) {
      mark(T.hide, () => { b.cylinder(M.plinth, x, 0, z, 0.78, 0.5, 12); });
      mark(T.hide, () => { b.cylinder(M.homeColumn, x, R.base - 1.8, z, 0.72, 0.8, 12, { rTop: 1.0, top: false }); });
      const u = Math.min(f.len - 1.5, Math.max(1.5, i * w));
      slabOn(b, M.beam, f, u - 0.4, u + 0.4, R.base - 1.0, R.base, o, -2.2, 'tf');
    }
  }
  slabOn(b, M.frameDark, f, 0, f.len, R.base - 1.2, R.base, -2.2, -0.6);
  if (F.id === 'h-court' || F.id === 'h-street') {
    // Glazed canopy hung on tie rods along the entrance side.
    const p = F.id === 'h-court' ? 1 : 0, q = F.id === 'h-court' ? f.len : 16, y = 4.8, out = 1.2;
    if (b.near) {
      deck(b, M.railGlass, f, p, q, y + 0.15, o, out); deck(b, M.railGlass, f, p, q, y + 0.15, o, out, true);
      slabOn(b, M.canopy, f, p, q, y, y + 0.25, out - 0.2, out);
      const k = Math.round((q - p) / 2.4);
      for (let i = 0; i <= k; i++) slabOn(b, M.canopy, f, p + ((q - p) * i) / k - 0.06, p + ((q - p) * i) / k + 0.06, y, y + 0.2, o, out - 0.2);
      for (let i = 1; i < k; i += 3) b.strut(M.steel, f.p(p + ((q - p) * i) / k, y + 0.2, out - 0.1), f.p(p + ((q - p) * i) / k, y + 4.5, o), 0.04, 4);
      deck(b, M.lampSoft, f, p + 0.5, q - 0.5, y - 0.02, out - 0.18, out - 0.04, true);
    } else slabOn(b, M.canopy, f, p, q, y, y + 0.25, o, out, 'lr');
  }
  });
  deck(b, M.walk, f, 0, f.len, GROUND + 0.02, o, 0);
}

/** Outer residential face split into runs by dark full-height slots. */
function homeFace(b: MeshBuilder, f: Side, F: Front, slots: number[], r: () => number, tag: string) {
  const cuts = [0, ...slots.flatMap((s) => [s - 1.3, s + 1.3]), f.len];
  for (let i = 0; i < cuts.length; i += 2) homeRun(b, f, cuts[i], cuts[i + 1], Math.floor(r() * 1e9), homeRemodelled(b, F) ? T.oldA : T.keep);
  for (const s of slots) {
    const d = b.lod < 2 ? -6 : 0;
    b.shade({ ao: 0.6 }, () => {
      panel(b, M.darkClad, f, s - 1.3, s + 1.3, R.base, R.roof, d);
      if (d < 0) { cheek(b, M.frameDark, f, s - 1.3, R.base, R.roof, d, 0, 1); cheek(b, M.frameDark, f, s + 1.3, R.base, R.roof, d, 0, -1); }
    });
  }
  homeBase(b, f, F, tag);
  homePodium(b, f, F, slots);
}

const P = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];

/** Curved inner wall with balcony slabs, party walls and louvres. */
function innerWall(b: MeshBuilder) {
  const H = 1 as const, n = b.pick(18, 8, 4);
  const w = fit(pathLength(homeCurve(n)), BAY);
  const ys = levels(R.base, R.roof, b.pick(RF * 5, RF * 5, RF * 15));
  b.shade({ ao: (_x, y) => Math.min(1, 0.75 + y / 250) }, () => {
    if (!b.near) skin(b, M.homeGround, [0, 7.2].map((y) => ({ y, p: homeCurve(n, homeBulge(y) - 1) })), H, w);
    skin(b, b.near ? M.homeInner : M.homeInnerFar, [7.2, ...ys].map((y) => ({ y, p: homeCurve(n, homeBulge(y) - 1) })), H, w);
  });
  skin(b, M.stone, [{ y: -3, p: homeCurve(n, homeBulge(0) - 1) }, { y: 0, p: homeCurve(n, homeBulge(0) - 1) }], H);
  if (b.lod === 2) { skin(b, M.homeScreen, [R.base, 80].map((y) => ({ y, p: homeCurve(n, homeBulge(y) + 2.5) })), H); return; }
  const m = b.pick(16, 8);
  for (let k = 5; k <= 35; k += b.near ? 1 : 3) {
    const y = k * RF, off = homeBulge(y), ph = y * 0.08, grp = Math.floor((k - 5) / 3);
    const wall = homeCurve(m, off - 1.3), edge = homeLedge(m, off - 1, 2.3, 1.2, grp * 2.1), outer = homeLedge(m, off - 1, 5.2 + 0.8 * Math.sin(y * 0.06), 1.4, ph + 0.6);
    const Y = (i: number) => y + 0.5 * Math.sin((i / m) * 7 + ph) * Math.sin((i / m) * Math.PI);
    if (!b.near) { louvreFar(b, wall, outer, Y, H, 1.6); continue; }
    const N = normals(edge, H);
    sheet(b, M.paleSlab, wall.map((p) => P(p, y + 0.15)), edge.map((p) => P(p, y + 0.15)), () => [0, 1, 0]);
    sheet(b, M.paleSlab, wall.map((p) => P(p, y - 0.2)), edge.map((p) => P(p, y - 0.2)), () => [0, -1, 0]);
    sheet(b, M.frame, edge.map((p) => P(p, y - 0.2)), edge.map((p) => P(p, y + 0.15)), (i) => N[i]);
    if (k < 35) {
      sheet(b, M.railGlass, edge.map((p) => P(p, y + 0.15)), edge.map((p) => P(p, y + 1.2)), (i) => N[i]);
      sheet(b, M.steel, edge.map((p) => P(p, y + 1.18)), edge.map((p) => P(p, y + 1.27)), (i) => N[i]);
      // Party walls, staggered every three storeys.
      const top = homeCurve(m, homeBulge(y + RF) - 1.3), st = (grp * 2) % 3;
      for (let i = 1 + st; i < m; i += 3) {
        const t: Vec3 = [N[i][2], 0, -N[i][0]];
        for (const s of [1, -1]) face(b, M.frameDark, P(wall[i], y), P(edge[i], y), P(edge[i], y + RF), P(top[i], y + RF), [t[0] * s, 0, t[2] * s]);
      }
      b.detail('high', (d) => {
        for (let i = (k % 3) + 1; i < m - 1; i += 3) {
          const a = wall[i], c = edge[i], x = (a[0] + c[0]) / 2 + 1, z = (a[1] + c[1]) / 2;
          d.ellipsoid(M.hedge, [x, y + 0.6, z], [0.8, 0.6, 0.8], 5, 3);
        }
      });
    }
    louvre(b, { inner: edge, outer, y: Y, hand: H, blades: k < 20 ? 3 : 2, rise: 1.2, every: k < 20 ? 3 : 5, chord: k < 20 ? 0.4 : 0.5 });
  }
  if (b.near) {
    curvedLobby(b, homeCurve(n, homeBulge(0) - 1), H, 7.2, 5, M.frameDark, 'home');
    const c = homeCurve(30, homeBulge(0) - 1);
    for (let i = 1; i < 30; i++) b.beam(M.frameDark, P(c[i], 7.2), P(c[i], R.base), 0.2, 0.4);
    louvre(b, { inner: homeCurve(m, homeBulge(0) - 1.2), outer: homeLedge(m, homeBulge(0) - 1, 4), y: () => 7.2, hand: H, blades: 3, rise: 0.5, both: true });
  }
}

export function homeTower(b: MeshBuilder, seed: string) {
  const r = rng(seed), F = edges(homeOuter, 1);
  // 0 courtyard end, 1 street, 2 Marina Way, 3 gap
  const slots = [[], [22, 35.5], [R.z1 - 59.5, R.z1 - 34.5], []];
  F.forEach((f, i) => homeFace(b, f, HOME_FRONTS[i], slots[i], r, seed));
  if (b.lod < 2) {
    // Close the ends of the colonnade and its ceiling.
    cheek(b, M.frameDark, F[0], 0, 0, R.base, -5, 0, 1);
    cheek(b, M.frameDark, F[3], F[3].len, 0, R.base, -5, 0, -1);
    b.cap(M.soffitHi, [[R.x0, R.zm + 1], [R.x0, R.z1], [R.x1, R.z1], [R.x1, R.z0], [R.xm + 3, R.z0], [R.xm + 3, R.z0 + 5], [R.x1 - 5, R.z0 + 5], [R.x1 - 5, R.z1 - 5], [R.x0 + 5, R.z1 - 5], [R.x0 + 5, R.zm + 1]], R.base + 0.02, true);
  }
  innerWall(b);
  b.cap(M.roof, homeRing(b.pick(18, 8, 4), homeBulge(R.roof)), R.roof);
  if (b.lod < 2) b.box(M.plant, [62, R.roof, 30], [72, R.roof + 4, 50], { top: M.roof });
}
