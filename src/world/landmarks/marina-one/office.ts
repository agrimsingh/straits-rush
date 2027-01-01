import type { MeshBuilder, Surf } from '../_kit/kit';
import { OFFICE_FRONTS, WALKWAY, type Front } from './fronts';
import { GROUND, LINK, O, OF, officeBulge, officeCurve, officeLedge, officeOuter, officeRing, type P2 } from './layout';
import { cladBase, curvedLobby, framedGlass, lobby } from './lobby';
import { louvre, louvreFar } from './louvre';
import { corePodium, officePodium } from './marina-one-mat-podium';
import { C as MC, mark, remodels, T } from './marina-one-mat-tags';
import { CW, M } from './mats';
import { along, cheek, deck, edges, face, fin, fit, flat, glazed, levels, panel, pathLength, profile, sides, skin, slabOn, strip, tri, type Side } from './shapes';

/** Slim bevelled sunshade standing off the glass on brackets, with a spandrel behind it. */
export function sunshade(b: MeshBuilder, f: Side, y: number, depth = 1.5, u0 = 0, u1 = f.len) {
  if (!b.near) {
    face(b, M.shade, f.p(u0, y - 0.35, 0), f.p(u1, y - 0.35, 0), f.p(u1, y, depth), f.p(u0, y, depth), [f.out[0], -1, f.out[2]]);
    face(b, M.shade, f.p(u0, y + 0.35, 0), f.p(u1, y + 0.35, 0), f.p(u1, y, depth), f.p(u0, y, depth), [f.out[0], 1, f.out[2]]);
    return;
  }
  const g = 0.3;
  profile(b, M.shade, f, u0, u1, [[g, y + 0.1], [depth - 0.12, y + 0.08], [depth, y], [depth, y - 0.1]]);
  profile(b, M.shadeUnder, f, u0, u1, [[depth, y - 0.1], [depth - 0.15, y - 0.16], [g, y - 0.16]]);
  for (const [u, k] of [[u0, -1], [u1, 1]] as const) cheek(b, M.shade, f, u, y - 0.16, y + 0.1, g, depth, k);
  // Spandrel band over the slab edge.
  mark(T.hide, () => { strip(b, M.spandrel, f, u0, u1, y - 0.55, y + 0.5, 0, 0.14); });
  const n = Math.max(1, Math.round((u1 - u0) / 6)), w = (u1 - u0) / n;
  for (let i = 0; i < n; i++) {
    const u = u0 + (i + 0.5) * w;
    // Bracket: a tapered arm from the slab to the nose.
    for (const k of [-1, 1]) face(b, M.darkM, f.p(u + k * 0.04, y - 0.5, 0.05), f.p(u + k * 0.04, y - 0.22, depth - 0.2), f.p(u + k * 0.04, y - 0.1, depth - 0.2), f.p(u + k * 0.04, y - 0.05, 0.05), along(f, k));
  }
  b.detail(y < 120 ? 'high' : 'ultra', (d) => {
    // Secondary blade below the main shade and extra brackets.
    profile(d, M.shade, f, u0, u1, [[0.5, y - 0.75], [1.0, y - 0.85], [1.0, y - 0.92], [0.5, y - 0.82]]);
    for (let i = 0; i <= n; i++) {
      const u = u0 + i * w;
      tri(d, M.darkM, f.p(u, y - 1.0, 0.05), f.p(u, y - 0.16, 1.1), f.p(u, y - 0.16, 0.05), along(f), true);
    }
  });
}

/** A run of shaded office floors with modelled mullions. */
function shadedRun(b: MeshBuilder, f: Side, y0: number, y1: number, seed: number, depth = 1.5) {
  mark(T.keep, () => glazed(b, M.shaded, f, y0, y1, 0, CW, 0, f.len, seed), b.lod === 2 ? MC.officeFar : 0);
  if (b.lod === 2) return;
  for (let y = y0 + OF; y <= y1 + 0.01; y += OF) sunshade(b, f, y, depth);
  const n = Math.max(1, Math.round(f.len / CW)), w = f.len / n;
  if (!b.near) { mark(T.hide, () => { for (let i = 4; i < n; i += 8) fin(b, M.mullion, f, i * w, y0, y1, 0, 0.5, 0.6); }); return; }
  mark(T.hide, () => { for (let i = 0; i <= n; i++) fin(b, M.mullion, f, i * w, y0, y1, 0, i % 4 ? 0.14 : 0.34, i % 4 ? 0.3 : 0.8); });
  b.detail('ultra', (d) => {
    // Transoms and deeper caps on alternate mullions.
    for (let y = y0; y < y1 - 1; y += OF) strip(d, M.mullion, f, 0, f.len, y + 3.3, y + 3.38, 0, 0.08);
    for (let i = 2; i < n; i += 4) slabOn(d, M.mullion, f, i * w - 0.06, i * w + 0.06, y0, y1, 0, 0.26, 'tb');
  });
}

function roundColumn(b: MeshBuilder, f: Side, u: number, y0: number, y1: number, o: number, r = 0.95) {
  const [x, , z] = f.p(u, 0, o);
  b.cylinder(M.column, x, y0, z, r, y1 - y0, b.pick(16, 6), { top: false });
  if (b.near && y0 < 1) {
    mark(T.hide, () => { b.cylinder(M.plinth, x, 0, z, r + 0.08, 0.4, 16); });
    mark(T.hide, () => { b.cylinder(M.steel, x, 0.4, z, r + 0.03, 0.1, 16, { top: false }); });
    mark(T.hide, () => { for (let y = 4.8; y < Math.min(y1, 20); y += 4.8) b.cylinder(M.darkM, x, y, z, r + 0.03, 0.08, 12, { top: false }); });
    mark(T.hide, () => { b.cylinder(M.beam, x, y1 - 1.8, z, r + 0.05, 0.8, 12, { rTop: r + 0.3, top: false }); });
  }
}

/** Recessed storeys behind exposed round columns. */
function recess(b: MeshBuilder, f: Side, y0: number, y1: number, glass: Surf, depth: number, cw: number, from = y0, swap = 0, far = 0) {
  const d = b.lod < 2 ? -depth : 0;
  if (y1 > from) b.shade({ ao: 0.6 }, () => {
    if (from < 50) framedGlass(b, glass, f, 0, f.len, from, y1, d, OF, cw);
    else glazed(b, glass, f, from, y1, d, cw);
  });
  if (d === 0) return;
  b.shade({ ao: 0.6 }, () => {
    cheek(b, M.darkClad, f, 0, y0, y1, d, 0, 1);
    cheek(b, M.darkClad, f, f.len, y0, y1, d, 0, -1);
    deck(b, y0 < 1 && y1 < 20 ? M.soffit : M.soffitHi, f, 0, f.len, y1, d, 0, true);
    deck(b, y0 > 0 ? M.soil : M.forecourt, f, 0, f.len, y0 > 0 ? y0 : GROUND + 0.02, d, 0);
  });
  const n = Math.max(2, Math.round(f.len / 9.4));
  for (let i = 0; i <= n; i++) {
    const u = Math.min(f.len - 1.3, Math.max(1.3, (f.len * i) / n));
    mark(swap ? T.fatA : far ? T.farFat : T.keep, () => roundColumn(b, f, u, y0, y1, -1.5, y0 > 0 ? 0.7 : 0.95));
    // Cross beam from each column head back to the glass, over a pier that divides the recess into bays.
    if (b.near && y0 < 1) slabOn(b, M.beam, f, u - 0.5, u + 0.5, y1 - 1.0, y1, d, -0.8, 't');
    mark(swap || far, () => { if (y0 < 1 && i > 0 && i < n) slabOn(b, M.cladTile, f, u - 0.45, u + 0.45, from, y1, d, d + 1.3, 't'); });
  }
  if (y0 < 1) {
    // Transfer beam along the head of the colonnade.
    slabOn(b, M.beam, f, 0, f.len, y1 - 1.3, y1, -2.4, 0.1, 't', true);
    if (b.near) mark(T.hide, () => { for (let y = y0; y < y1 - 3; y += OF) for (const [u, k] of [[0, 1], [f.len, -1]] as const)
      slabOn(b, M.beam, f, Math.min(u, u + k * 0.3), Math.max(u, u + k * 0.3), y + 4.4, y + 4.8, d, 0, k > 0 ? 'lt' : 'rt'); });
  }
  if (y0 > 0) {
    for (let y = y0 + OF; y < y1 - 1; y += OF) sunshade(b, f, y, 1.2);
    if (b.near) {
      panel(b, M.railGlass, f, 0, f.len, y0, y0 + 1.2, -0.1);
      slabOn(b, M.steel, f, 0, f.len, y0 + 1.2, y0 + 1.28, -0.15, -0.05, 'lr');
      slabOn(b, M.hedge, f, 1, f.len - 1, y0, y0 + 0.9, d + 0.5, d + 2, 'b');
    }
  }
}

function front(b: MeshBuilder, f: Side, F: Front, tag: string) {
  const u0 = F.t0, u1 = f.len - F.t1, o = -F.inset;
  if (b.lod < 2) {
    if (u0 > 2) framedGlass(b, M.groundGlass, f, 0, u0, 0, F.top, o, OF, 2);
    else if (u0 > 0) panel(b, M.darkClad, f, 0, u0, 0, F.top, o);
    if (F.t1 > 0) framedGlass(b, M.groundGlass, f, u1, f.len, 0, F.top, o, OF, 2);
  }
  lobby(b, f, { u0: b.lod < 2 ? u0 : 0, u1: b.lod < 2 ? u1 : f.len, o: b.lod < 2 ? o : 0, depth: F.depth, top: F.top, mezz: F.mezz, doors: F.doors, kind: F.kind, far: M.groundGlass, seed: F.id + tag });
}

/** Slim dark blades crossing in front of the colonnade at every floor, and a low canopy through it. */
function colonnade(b: MeshBuilder, f: Side, F: Front, tag: string, canopy: boolean) {
  front(b, f, F, tag);
  const swap = remodels(b) && canopy ? T.oldA : T.keep;
  const far = b.lod === 1 && canopy ? T.oldA : T.keep;
  recess(b, f, 0, O.lobby, M.lobbyGlass, F.inset, 2, F.top, swap, far);
  officePodium(b, f, F);
  if (b.lod === 2) {
    for (let u = 1; u < f.len - 1; u += f.len / Math.round(f.len / 9.4)) panel(b, M.column, f, u, u + 1.6, 0, O.lobby, 0.15);
    return;
  }
  for (let y = 2 * OF; y < O.lobby - 1; y += OF) mark(swap ? T.oldThin : far ? T.farThin : T.thin, () => {
    if (b.near) {
      profile(b, M.blade, f, 0, f.len, [[-0.7, y + 0.16], [0.6, y + 0.08], [0.75, y - 0.04], [0.75, y - 0.2]]);
      profile(b, M.shadeUnder, f, 0, f.len, [[0.75, y - 0.2], [-0.7, y - 0.2]]);
      mark(T.hide, () => { profile(b, M.blade, f, 0, f.len, [[-0.4, y - 0.7], [0.3, y - 0.8], [0.3, y - 0.88], [-0.4, y - 0.8]]); });
      for (const [u, k] of [[0, -1], [f.len, 1]] as const) cheek(b, M.blade, f, u, y - 0.2, y + 0.12, -0.7, 0.75, k);
    } else slabOn(b, M.blade, f, 0, f.len, y - 0.3, y + 0.25, -0.7, 0.75, 'lrt');
  });
  if (!canopy) return;
  const { y, out, half } = WALKWAY, o = -F.inset, a = F.doors[0] - half, c = F.doors[0] + half;
  if (!b.near) { slabOn(b, M.canopy, f, a, c, y, y + 0.35, o, out, 'b'); deck(b, M.soffit, f, a, c, y, o, out, true); return; }
  // Layered edge around a recessed soffit carried on ribs.
  mark(swap, () => {
  slabOn(b, M.canopy, f, a, c, y + 0.2, y + 0.4, o, out, 'b');
  mark(T.keep, () => { deck(b, M.soffit, f, a, c, y + 0.2, o, out, true); }, MC.glazed);
  slabOn(b, M.canopy, f, a, c, y - 0.15, y + 0.2, out - 0.25, out, 't', true);
  for (const u of [a, c - 0.25]) slabOn(b, M.canopy, f, u, u + 0.25, y - 0.15, y + 0.2, o, out - 0.25, 'tf');
  slabOn(b, M.darkM, f, a, c, y + 0.4, y + 0.48, out - 0.3, out + 0.08, 'b');
  mark(T.hide, () => { for (let u = a + 1.4; u < c - 1; u += 2.4) slabOn(b, M.darkM, f, u - 0.07, u + 0.07, y - 0.1, y + 0.2, o, out - 0.25, 'tf'); });
  mark(T.hide, () => { slabOn(b, M.darkM, f, a + 0.25, c - 0.25, y - 0.05, y + 0.2, -3.6, -3.4, 'tlr'); });
  deck(b, M.lampSoft, f, a + 0.5, c - 0.5, y + 0.18, out - 0.7, out - 0.55, true);
  b.detail('high', (d) => { for (let u = a + 2.6; u < c - 1; u += 2.4) slabOn(d, M.steel, f, u - 0.04, u + 0.04, y + 0.05, y + 0.2, o, out - 0.25, 'tf'); });
  });
}

function officeFace(b: MeshBuilder, f: Side, i: number, F: Front, tag: string) {
  colonnade(b, f, F, tag, true);
  shadedRun(b, f, O.lobby, O.garden0, i * 60);
  recess(b, f, O.garden0, O.garden1, M.plainGlass, 5, CW);
  shadedRun(b, f, O.garden1, O.roof, i * 60);
}

/** Face over the gap between the office towers: fins, floor bands and a clad service spine. */
function gapFace(b: MeshBuilder, f: Side) {
  glazed(b, M.plainGlass, f, 0, O.roof, 0, CW, 0, f.len, 360);
  if (b.lod === 2) return;
  const n = Math.round(f.len / CW), w = f.len / n;
  mark(T.oldC, () => { for (let i = 0; i <= n; i += b.near ? 3 : 6) slabOn(b, M.shade, f, i * w - 0.15, i * w + 0.15, LINK.top, O.roof, 0, 0.9, 'tb'); });
  if (b.near) {
    mark(T.oldC, () => { for (let i = 0; i < n; i++) if (i % 3) fin(b, M.mullion, f, i * w, LINK.top, O.roof, 0, 0.1, 0.15); });
    mark(T.hide, () => { for (let y = LINK.top + OF; y < O.roof; y += OF) strip(b, M.spandrel, f, 0, f.len, y - 0.5, y + 0.5, 0, 0.12); });
  }
  // Pale clad spine with louvred vents, as seen from the courtyard.
  const a = 34, c = 45;
  slabOn(b, M.paleClad, f, a, c, LINK.top, O.roof - OF * 2, 0, 1.4, 'b');
  for (let y = LINK.top + OF * 2; y < O.roof - OF * 4; y += OF * 4) {
    panel(b, M.plant, f, a + 2, c - 2, y, y + OF * 1.5, 1.45);
    if (b.near) slabOn(b, M.darkM, f, a + 1.8, c - 1.8, y - 0.2, y, 1.4, 1.8);
  }
}

function capsule(cx: number, cz: number, r: number, half: number, n: number): P2[] {
  const out: P2[] = [];
  for (const [s, a0] of [[1, 0], [-1, Math.PI]]) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * Math.PI;
    out.push([cx + Math.cos(a) * r, cz + s * half + Math.sin(a) * r]);
  }
  return out;
}

/** Vertical flutes around a capsule shaft. */
function flutes(b: MeshBuilder, s: Surf, cx: number, cz: number, r: number, half: number, y0: number, y1: number, pitch: number) {
  const put = (x: number, z: number, nx: number, nz: number) => {
    const tx = -nz * 0.11, tz = nx * 0.11, d = 0.26;
    for (const k of [-1, 1]) face(b, s, [x + tx * k, y0, z + tz * k], [x + nx * d, y0, z + nz * d], [x + nx * d, y1, z + nz * d], [x + tx * k, y1, z + tz * k], [nx + tx * k * 6, 0, nz + tz * k * 6]);
  };
  const n = Math.round((Math.PI * r) / pitch);
  for (const [sg, a0] of [[1, 0], [-1, Math.PI]]) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * Math.PI, nx = Math.cos(a), nz = Math.sin(a);
    put(cx + nx * (r - 0.03), cz + sg * half + nz * (r - 0.03), nx, nz);
  }
  const m = Math.max(1, Math.round((2 * half) / pitch));
  for (let i = 1; i < m; i++) for (const k of [-1, 1]) put(cx + k * (r - 0.03), cz - half + (2 * half * i) / m, k, 0);
}

export function officeTower(b: MeshBuilder, tag: string) {
  const H = -1 as const, n = b.pick(16, 8, 4);
  const F = edges(officeOuter, H);
  // 0 courtyard end, 1 street, 2-3 notch, 4 Straits View, 5 gap
  const [straits, street, court] = OFFICE_FRONTS;
  b.shade({ ao: (_x, y) => Math.min(1, 0.85 + y / 250) }, () => {
    officeFace(b, F[1], 1, street, tag); officeFace(b, F[4], 4, straits, tag);
    colonnade(b, F[0], court, tag, false);
    shadedRun(b, F[0], O.lobby, O.roof, 300, 1.3);
    gapFace(b, F[5]);
  });
  b.shade({ ao: 0.8 }, () => {
    for (const f of [F[2], F[3]]) {
      mark(T.keep, () => panel(b, M.darkClad, f, 0, f.len, 0, O.roof), MC.notch);
      if (b.lod < 2) mark(T.hide, () => cladBase(b, M.cladTile, f, 0, f.len, 3 * OF));
      if (b.lod < 2) mark(T.hide, () => { for (let u = 3; u < f.len - 1; u += 4.5) slabOn(b, M.beam, f, u, u + 0.4, 3 * OF, O.roof, 0, 0.8, 'tb'); });
      if (b.near) mark(T.hide, () => {
        for (let y = 4 * OF; y < O.lobby; y += 2 * OF) {
          slabOn(b, M.beam, f, 0, f.len, y, y + 0.4, 0, 0.6, 'lr');
          for (let u = 4; u < f.len - 4; u += 9) slabOn(b, M.plant, f, u, u + 3, y + 1.5, y + 5.5, 0, 0.25, 't');
        }
      });
    }
  });
  if (b.lod < 2) for (const f of F) panel(b, M.stone, f, 0, f.len, -3, 0);

  // Curved inner facade leaning into the courtyard.
  const ys = levels(0, O.roof, b.pick(OF * 2, OF * 4, OF * 14));
  const w = fit(pathLength(officeCurve(n)), CW);
  b.shade({ ao: (_x, y) => Math.min(1, 0.75 + y / 300) }, () => {
    if (!b.near) skin(b, M.groundGlass, [0, 2 * OF].map((y) => ({ y, p: officeCurve(n, officeBulge(y)) })), H, w);
    skin(b, M.innerGlass, [2 * OF, ...ys.filter((y) => y > 2 * OF + 0.1)].map((y) => ({ y, p: officeCurve(n, officeBulge(y)) })), H, w);
  });
  skin(b, M.stone, [{ y: -3, p: officeCurve(n, officeBulge(0)) }, { y: 0, p: officeCurve(n, officeBulge(0)) }], H);
  if (b.near) {
    // Rooms behind the curved ground storey and a canopy over it.
    curvedLobby(b, officeCurve(n, officeBulge(0)), H, 2 * OF, 6, M.darkM, 'office' + tag);
    const a = officeCurve(n, officeBulge(0) - 0.2), e = officeLedge(n, officeBulge(0), 3.5);
    louvre(b, { inner: a, outer: e, y: () => 2 * OF, hand: H, blades: 4, rise: 0.5, every: 2, both: true });
  }
  // Louvred ribbons over the lower half, one per storey, each sweeping a little differently.
  if (b.lod < 2) {
    const m = b.pick(14, 7);
    for (let y = OF * 3; y < O.garden1; y += OF * b.pick(1, 2)) {
      const off = officeBulge(y), ph = y * 0.07;
      const inner = officeCurve(m, off - 0.3), outer = officeLedge(m, off, 4.5 + 1.0 * Math.sin(y * 0.05), 1.8, ph);
      const Y = (i: number) => y + 0.7 * Math.sin((i / m) * Math.PI * 2 + ph) * Math.sin((i / m) * Math.PI);
      if (b.near) {
        louvre(b, { inner, outer, y: Y, hand: H, blades: y < 60 ? 4 : 3, rise: 1.6, every: y < 60 ? 2 : 3 });
        b.detail('high', (d) => louvre(d, { inner, outer, y: (i) => Y(i) - 0.3, hand: H, blades: 2, rise: 1.0, every: 99, chord: 0.2 }));
      } else louvreFar(b, inner, outer, Y, H, 1.8);
    }
    for (const y of [O.roof - OF * 2, O.roof, O.roof + 4]) {
      const inner = officeCurve(m, officeBulge(y) + (y > O.roof ? 1 : -0.3)), outer = officeLedge(m, officeBulge(y), 3);
      if (b.near) louvre(b, { inner, outer, y: () => y, hand: H, blades: 3, rise: 1, every: 2 });
      else louvreFar(b, inner, outer, () => y, H, 1);
    }
  } else skin(b, M.screen, [OF * 3, O.garden1].map((y) => ({ y, p: officeCurve(n, officeBulge(y) + 3) })), H);
  b.cap(M.roof, officeRing(n, officeBulge(O.roof)), O.roof);
  if (b.lod < 2) {
    b.box(M.plant, [-70, O.roof, 28], [-44, O.roof + 4, 56], { top: M.roof });
    b.box(M.plant, [-50, O.roof, 66], [-22, O.roof + 3, 78], { top: M.roof });
    for (const f of [F[0], F[1], F[4], F[5]]) slabOn(b, M.darkClad, f, 0, f.len, O.roof, O.roof + 1.2, -0.4, 0, 'b', true);
  }

  // Glass core with lattice crown.
  const [cx0, cz0, cx1, cz1] = O.core;
  const C = sides(cx0, cz0, cx1, cz1);
  for (const f of [C.s, C.w, C.e]) {
    glazed(b, M.coreGlass, f, 0, O.coreTop);
    panel(b, M.stone, f, 0, f.len, -3, 0);
    mark(T.hide, () => { if (b.lod < 2) cladBase(b, M.cladTile, f, 0, f.len, 2.4, 1.5, 1.4); });
    if (b.near) mark(T.hide, () => {
      // Modelled joints up the lower core.
      const k = Math.round(f.len / CW), cw = f.len / k;
      for (let i = 0; i <= k; i++) fin(b, M.steel, f, i * cw, 2.4, O.lobby, 0, i % 2 ? 0.1 : 0.16, i % 2 ? 0.2 : 0.32);
      for (let y = OF; y <= O.lobby + 0.01; y += OF) strip(b, M.steel, f, 0, f.len, y - 0.12, y + 0.12, 0, 0.22);
      b.detail('high', (d) => { for (let i = 0; i <= k; i++) fin(d, M.steel, f, i * cw, O.lobby, O.coreTop, 0, 0.1, 0.18); });
    });
  }
  panel(b, M.darkClad, C.n, 0, C.n.len, 0, O.coreTop);
  flat(b, M.roof, cx0, cz0, cx1, cz1, O.coreTop);
  if (b.lod === 2) b.box(M.crownLattice, [cx0, O.coreTop, cz0], [cx1, O.crown, cz1], { top: false });
  else {
    const t = b.near ? 0.22 : 0.4, rows = 3, hgt = (O.crown - O.coreTop) / rows;
    for (const f of [C.n, C.s, C.w, C.e]) {
      const m = Math.round(f.len / 3), cw = f.len / m;
      for (let j = 1; j <= rows; j++) b.beam(M.crownM, f.p(0, O.coreTop + j * hgt), f.p(f.len, O.coreTop + j * hgt), t);
      for (let i = 0; i < m; i++) {
        b.beam(M.crownM, f.p(i * cw, O.coreTop), f.p(i * cw, O.crown), t);
        if (b.near) for (let j = 0; j < rows; j++) b.beam(M.crownM, f.p(i * cw, O.coreTop + j * hgt), f.p((i + 1) * cw, O.coreTop + (j + 1) * hgt), 0.14);
      }
    }
  }
  // Mast and its link to the tower.
  b.extrude(M.mastClad, capsule(O.mast[0], O.mast[1], 2.1, 2.2, b.pick(8, 3, 1)), -3, O.tip, { smooth: 70, top: M.roof });
  mark(T.keep, () => {
    b.box(M.darkClad, [cx1, -3, O.nz], [O.nx, O.roof, 77.5], { top: M.roof });
    b.box(M.darkClad, [cx0 + 3, -3, O.nz], [cx1 - 3, O.roof - 2, cz0], { top: M.roof });
  }, MC.notch);
  if (b.lod < 2) {
    b.extrude(M.plinth, capsule(O.mast[0], O.mast[1], 2.4, 2.2, b.pick(8, 3)), -1, 1.2, { smooth: 70 });
    const S = sides(cx1, O.nz, O.nx, 77.5).s;
    mark(T.hide, () => { cladBase(b, M.cladTile, S, 0, S.len, 3 * OF); });
  }
  if (b.near) {
    flutes(b, M.mastClad, O.mast[0], O.mast[1], 2.1, 2.2, 1.2, O.lobby, 0.6);
    b.detail('high', (d) => flutes(d, M.mastClad, O.mast[0], O.mast[1], 2.1, 2.2, O.lobby, O.tip, 0.6));
  }
  if (b.lod < 2) {
    // Entrance canopy at the foot of the core.
    const w = C.w, y = 4.4, swap = remodels(b) ? T.oldE : T.keep;
    corePodium(b, w, C.s);
    mark(swap, () => {
    slabOn(b, M.canopy, w, 3, w.len - 3, y, y + 0.3, 0, 4.2, 'b');
    deck(b, M.soffit, w, 3, w.len - 3, y, 0, 4.2, true);
    });
    if (b.near) {
      mark(swap, () => { for (let u = 4.5; u < w.len - 4; u += 1.5) slabOn(b, M.darkM, w, u - 0.06, u + 0.06, y - 0.25, y, 0, 4.1, 't'); });
      // Framed entrance under the canopy.
      const m = w.len / 2;
      panel(b, M.groundGlass, w, m - 2.2, m + 2.2, 0, 3.6, 0.4);
      for (const u of [m - 2.5, m + 2.2]) slabOn(b, M.darkM, w, u, u + 0.3, 0, 3.9, 0, 0.9, 'b');
      slabOn(b, M.darkM, w, m - 2.5, m + 2.5, 3.6, 3.95, 0, 0.9);
      for (const u of [-1.1, 0, 1.1]) slabOn(b, M.darkM, w, m + u - 0.05, m + u + 0.05, 0, 3.6, 0.4, 0.5, 'tb');
      slabOn(b, M.darkM, w, m - 2.2, m + 2.2, 2.7, 2.85, 0.4, 0.5, 'lr');
    }
    for (const u of [3.6, w.len - 3.6]) { const [x, , z] = w.p(u, 0, 3.6); b.cylinder(M.darkM, x, 0, z, 0.14, y, b.pick(8, 4), { top: false }); }
  }

  // Detached stair shaft on the courtyard side.
  b.extrude(M.bronzeClad, capsule(O.stair[0], O.stair[1], 2.3, 3.2, b.pick(8, 3, 1)), -3, O.stairTop, { smooth: 70, top: M.roof });
  if (b.lod < 2) {
    b.extrude(M.plinth, capsule(O.stair[0], O.stair[1], 2.55, 3.2, b.pick(8, 3)), -1, 1.0, { smooth: 70 });
    for (let y = OF * 3; y < O.roof; y += OF * (b.near ? 1 : 3)) b.box(M.darkM, [O.x1, y, 71.5], [0.5, y + (b.near ? 0.5 : 1.5), 73.5], { bottom: true });
  }
  if (b.near) {
    flutes(b, M.flute, O.stair[0], O.stair[1], 2.3, 3.2, 1.0, O.lobby, 0.45);
    b.detail('high', (d) => flutes(d, M.flute, O.stair[0], O.stair[1], 2.3, 3.2, O.lobby, O.stairTop, 0.6));
  }
}
