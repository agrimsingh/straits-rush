import { defineBuild, offsetRing, ringEdges, SignAtlas, type MeshBuilder, type Ring, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import { edgeOf, faces, faceTo, ledge, slab } from '../uob-plaza/shared-facade';
import { headingOf } from '../uob-plaza/shared-plan';
import { FIT_GRIDS, fitPalette, loadFit } from './orp-fit';
import { H1, HBASE, HLOW, HPOD, NE, NW, LOW_TREES, POD, roofA, roofB, ROOF_TREES, SE, SQ, SW, T1, T1FOOT, T1LOW, T1PIER, T2A, T2B, T2SQ } from './plan';

// Tags 1-6: aluminium faces of Tower 1 (uv.x = metres from the left edge). Tag 10: Tower 2 glass. Tag 11: podium glass. Tag 12: Tower 2 roof. Tag 13: exposed diagonal of Tower 2.
const LAYOUT = /* glsl */`
weatherK = 0.0; scallopK = 0.0; coatK = 0.8;
if (fTag > 0.5 && fTag < 6.5) {
  float g0 = 12.5, ncol = 6.0, topY = 280.0, slit = -100.0, stack = -100.0;
  if (fTag < 1.5) { g0 = 14.0; }                                  // north
  else if (fTag < 2.5) { g0 = 13.0; stack = 5.5; }                // west
  else if (fTag < 3.5) { g0 = 14.5; ncol = 9.0; slit = 44.0; }    // diagonal
  else if (fTag < 4.5) { g0 = 6.8; ncol = 8.0; topY = 215.0; }    // east, low
  else if (fTag < 5.5) { g0 = 10.0; ncol = 6.0; topY = 215.0; }    // south, low
  else g0 = -100.0;
  float cw = fTag < 2.5 ? 3.0 : fTag < 3.5 ? 2.6 : fTag < 4.5 ? 2.35 : 2.5;
  float g1 = g0 + ncol * cw;
  float x = uv.x, y = uv.y;
  const float PITCH = 58.0, Y0 = 36.0, CH = 4.0;
  float k = clamp(floor((y - Y0 + 5.0) / PITCH), 0.0, topY > 250.0 ? 3.0 : 2.0);
  float by0 = Y0 + k * PITCH, by1 = min(by0 + 48.0, topY - 8.0);
  float inX = fIn(x, g0, g1, fw.x);
  // fine panel joints
  vec2 pc = vec2(cw * 0.5, 2.0);
  vec2 pg = vec2(x - g0, y) / pc;
  float jv = max(fCov(pg.x, -0.015, 0.015, fw.x / pc.x), fCov(pg.y, -0.008, 0.008, fw.y / pc.y));
  float pa = 1.0 - smoothstep(0.4, 1.2, max(fw.x / pc.x, fw.y / pc.y));
  wall *= (1.0 - 0.5 * jv) * (1.0 + (lmH(floor(pg) + fTag) - 0.5) * 0.05 * pa);
  cell = vec2(cw, CH); fill = vec2(0.8, 0.62); cy = 0.5;
  revealK = 0.75;
  // smooth wash: a low floor, soft uplight at the foot and a rise that peaks at the sign
  float rise = smoothstep(0.45, 1.0, y / topY);
  flood = 0.03 + 0.03 * exp(-max(y - 4.0, 0.0) / 30.0) + 0.06 * rise * rise + (topY > 250.0 ? 0.25 * exp(-abs(y - 276.0) / 8.0) : 0.0);
  mask = inX * fIn(y, by0, by1, fw.y);
  uv.x = x - g0;
  float dotY = min(abs(y - (by0 - 2.0)), abs(y - (by1 + 2.0)));
  float crownTop = topY > 250.0 ? 1.0 : 0.0;
  if (crownTop > 0.5 && y > 262.0) {
    // six tall slots under the sign
    float sw = (g1 - g0) / (fTag > 2.5 ? 8.0 : 6.0);
    cell = vec2(sw, 12.0); fill = vec2(0.78, 0.58); uv.y = y - 262.0;
    mask = inX * fIn(y, 263.0, 273.0, fw.y); lit = 0.0; litC *= 0.0;
    extra += vec3(0.05, 0.045, 0.04) * inX * fIn(y, 264.0, 271.0, fw.y);
  } else if (dotY < 1.2 && x > g0 - 1.0 && x < g1 + 1.0) {
    float c0 = abs(y - (by0 - 2.0)) < 1.2 ? by0 - 2.0 : by1 + 2.0;
    cell = vec2(cw, 4.0); uv.y = y - c0 + 2.0; fill = vec2(0.2, 0.17); mask = inX; lit = 0.0;
  } else if (slit > 0.0 && x > g1 + 1.0) {
    cell = vec2(2.2, CH); uv.x = x - slit; fill = vec2(0.4, 0.74); glassC *= 0.75;
    mask = (y < 34.0 ? fIn(y, 10.0, 30.0, fw.y) : fIn(y, by0, by1, fw.y)) * fIn(x, slit - 2.2, slit + 2.2, fw.x); lit *= 0.6;
  } else if (stack > 0.0 && x < g0 - 1.0) {
    cell = vec2(4.0, 9.0); uv.x = x - stack + 2.0; fill = vec2(0.55, 0.62);
    mask = fIn(y, 36.0, 270.0, fw.y) * fIn(x, stack - 2.0, stack + 2.0, fw.x); lit = 0.0;
  }
}
if (abs(fTag - 10.0) < 0.5) {
  // zigzag bracing across each face of Tower 2; fPhase runs 0..1 across
  const float ZP = 84.0;
  float yy = uv.y - 20.0;
  float tri = abs(fract(yy / ZP) * 2.0 - 1.0);
  float d = abs((fPhase - 0.05) / 0.9 - tri) * 30.0;
  float pw = max(fw.x, fw.y) * 0.8 + 0.03;
  float ln = 1.0 - smoothstep(0.12, 0.12 + pw, d);
  float lnW = clamp(0.5 / (0.44 + pw), 0.0, 1.0);
  float band = 1.0 - smoothstep(0.15, 0.15 + pw, abs(fract(yy / 42.0 + 0.5) - 0.5) * 42.0);
  float lim = step(18.0, uv.y) * (1.0 - step(150.0, uv.y));
  float lines = max(ln, band) * lim;
  mask = 1.0 - lines;
  wall = mix(wall, vec3(0.24, 0.26, 0.28), lines);
  extra += vec3(0.75, 0.85, 1.0) * lines * lnW * 0.12;
  float dots = fCov(uv.x / 3.0, 0.44, 0.56, fw.x / 3.0) * fCov(yy / 42.0, 0.04, 0.05, fw.y / 42.0) * lim * step(0.3, fPhase) * step(fPhase, 0.7);
  extra += vec3(1.0, 0.9, 0.7) * dots * 0.8;
  // a few vertical clusters of lit rooms
  float colI = floor(fPhase * 6.0), segI = floor(yy / 42.0);
  float pick = lmH(vec2(colI + side, segI + 4.1));
  float within = fIn(fract(fPhase * 6.0), 0.2, 0.8, 0.05);
  lit = pick > 0.6 ? 0.75 * within : 0.02;
  // bright floor edge under each spandrel
  wall *= 0.7 + 1.1 * fCov(uv.y / 4.8, 0.02, 0.1, fw.y / 4.8);
  // sky-garden storeys
  float garden = fIn(fract(yy / 42.0) * 42.0, 38.0, 42.0, fw.y) * lim;
  glassC *= 1.0 - 0.5 * garden; lit *= 1.0 - garden;
}
if (abs(fTag - 13.0) < 0.5) {
  wall *= 0.8 + 0.5 * fCov(uv.y / 4.8, 0.0, 0.12, fw.y / 4.8);
  lit *= step(0.7, lmH(vec2(floor(fPhase * 5.0), 8.0))) * 4.0;
}
if (abs(fTag - 12.0) < 0.5) flood = 0.02;
if (abs(fTag - 11.0) < 0.5) {
  uv.y -= 6.5;
  float band = fCov(uv.y / 2.25, 0.0, 0.04, fw.y / 2.25);
  mask = 1.0 - band;
  wall = mix(wall, vec3(0.32), band);
  extra += vec3(0.9, 0.95, 1.0) * fCov(uv.y / 4.5, 0.02, 0.07, fw.y / 4.5) * 0.2;
}
`;

function mats() {
  const P = fitPalette('one-raffles-place', LAYOUT, 20, (f) => (f.tag && f.tag !== 11 ? f.tag : 0));
  const al = { wall: 0xc8c6c0, glass: 0x4c565e, cell: [3, 4] as const, fill: [0.8, 0.62] as const, recess: 0.6, rough: 0.55, metal: 0.08, reflect: 0.4, lit: 0.32, cluster: 3, glow: 1.0, light: 0xffeed6, light2: 0xdde8ff, variation: 0.2, flood: 0xf0f0f0 };
  const alS = { color: 0xc4c2bc, pattern: 'panels' as const, cell: [1.5, 4] as const, roughness: 0.55, metalness: 0.08, variation: 0.2 };
  return {
    f: [1, 2, 3, 4, 5].map((tag) => P.f({ ...al, tag })),
    t2: P.f({ tag: 10, wall: 0x6a6e72, glass: 0x62686e, cell: [1.5, 4.8], fill: [0.96, 0.7], centre: 0.6, recess: 0, rough: 0.35, metal: 0.3, reflect: 0.7, lit: 0.28, cluster: 3, glow: 0.6, light: 0xe6ecf4, light2: 0xc4d8ff, variation: 0.3 }),
    t2d: P.f({ tag: 13, wall: 0xa4a8aa, glass: 0xc4c6c4, cell: [1.5, 4.8], fill: [0.96, 0.76], centre: 0.58, recess: 0, rough: 0.4, metal: 0.1, reflect: 0.3, lit: 0.1, cluster: 3, glow: 0.5, light: 0xe6ecf4, light2: 0xc4d8ff, variation: 0.2 }),
    silver: P.s({ color: 0xa8adb1, pattern: 'panels', cell: [1.2, 2.25], roughness: 0.35, metalness: 0.6 }),
    silver2: P.s({ color: 0x6c7278, pattern: 'panels', cell: [1.2, 2.25], roughness: 0.4, metalness: 0.5 }),
    steel: P.s({ color: 0x9a9ea2, pattern: 'brushed', metalness: 0.7 }),
    planter: P.s({ color: 0x5e5c58, pattern: 'stone', cell: [1.2, 0.6], roughness: 0.7 }),
    deck: P.s({ color: 0x7a6450, pattern: 'planks', cell: [2, 0.3], roughness: 0.7 }),
    lamp: P.s({ color: 0xd8d0c0, glow: { mode: 'emit', color: 0xffd8a8, intensity: 1.6, day: 0.1 } }),
    podGlass: P.f({ tag: 11, wall: 0x6d7276, glass: 0x3f4a52, cell: [2.0, 4.5], fill: [0.96, 0.9], centre: 0.54, recess: 0, metal: 0.5, rough: 0.35, reflect: 0.6, lit: 0.6, cluster: 3, glow: 0.35, day: 0.06, light: 0xffeed8, light2: 0xe0e8f4 }),
    lobby: P.f({ lobby: true, wall: 0x6e7276, glass: 0x30383c, cell: [2, 6], fill: [0.95, 0.97], recess: 0, metal: 0.5, rough: 0.35, reflect: 0.55, lit: 1, glow: 0.24, day: 0.25, light: 0xffe4c0, light2: 0xffe4c0 }),
    core: P.f({ ...al, tag: 6 }),
    al: P.s(alS),
    fin: P.f({ ...al, tag: 7, fill: [0.5, 0], lit: 0 }),
    soffit: P.wash({ color: 0x8e8d8a, pattern: 'panels', cell: [1.5, 1.5], roughness: 0.5 }, 0xffe0b8, 0.5),
    roof: P.s({ color: 0x77787a, pattern: 'concrete', cell: [4, 4] }),
    roof2: P.f({ tag: 12, wall: 0x8a8e90, glass: 0x8a9094, cell: [1.5, 3], fill: [0.94, 0.9], recess: 0, rough: 0.5, metal: 0.3, reflect: 0.5, lit: 0.08, glow: 0.4 }),
    green: P.s({ color: 0x465f2c, pattern: 'foliage', cell: [0.6, 0.6] }),
    sign: P.s({ color: 0x1c5a36, pattern: 'panels', cell: [3, 1.5], roughness: 0.5, glow: { mode: 'emit', color: 0x2fbf60, intensity: 0.25 } }),
    white: P.wash({ color: 0xc8cacc, roughness: 0.4, metalness: 0.2 }, 0xe8f0ff, 1.0),
    dark: P.s({ color: 0x30343a, roughness: 0.45, metalness: 0.5 }),
    paving: P.s({ color: 0x6f6d6a, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.6 }),
    beacon: P.s({ color: 0x802020, glow: { mode: 'emit', color: 0xff2010, intensity: 4 } }),
  };
}
type Mats = ReturnType<typeof mats>;

/** Exposed wall from a to b with u measured from a, in metres. */
const wall1 = (b: MeshBuilder, s: Surface, a: Vec2, c: Vec2, y0: number, y1: number, uOffset = 0) => faces(b, s, [a, c], y0, y1, { open: true, fit: false, uOffset });

/** Projecting fins and spandrels so the openings read as recessed up close. */
function fins(b: MeshBuilder, m: Mats, tag: number, a: Vec2, c: Vec2, from: number) {
  const e = edgeOf(a, c), [g0, n, cw] = FIT_GRIDS[tag - 1];
  b.at(a[0], 0, a[1], e.rotY, () => {
    for (let k = 0; k < (tag < 4 ? 4 : 3); k++) {
      const by = Math.max(from, 36 + k * 58), ty = Math.min(84 + k * 58, tag < 4 ? H1 : HLOW - 8);
      if (ty <= by) continue;
      for (let i = 0; i <= n; i++) b.box(m.fin, [g0 + i * cw - 0.2, by, -0.05], [g0 + i * cw + 0.2, ty, 0.4], { top: false });
      for (let y = Math.ceil(by / 4) * 4 + 4; y < ty; y += 4) b.shade({ ao: 0.95 }, () => b.box(m.fin, [g0, y - 0.65, -0.05], [g0 + n * cw, y + 0.65, 0.28], { bottom: true }));
    }
  });
}

/** Lobby glazing from a to c with deep mullions, a mezzanine edge and entrance doors. */
function hall(b: MeshBuilder, m: Mats, a: Vec2, c: Vec2, top: number, doors = 1) {
  faces(b, m.lobby, [a, c], -3, top, { open: true, ao: (_x, y) => (y > top * 0.6 ? 0.6 : 0.9), rows: [top * 0.5] });
  if (b.lod === 2) return;
  const e = edgeOf(a, c);
  b.at(a[0], 0, a[1], e.rotY, () => {
    const n = Math.max(2, Math.round(e.len / (b.near ? 2.2 : 4.4)));
    for (let i = 0; i <= n; i++) { const u = (i * e.len) / n; b.box(m.dark, [u - 0.07, 0, 0], [u + 0.07, top, 0.5], { top: false }); }
    b.box(m.planter, [0, -1, 0], [e.len, 0.7, 0.3]);
    b.box(m.dark, [0, 4, 0], [e.len, 4.4, 0.6], { bottom: true });
    for (let y = 10; y < top - 1; y += 6) {
      b.box(m.al, [0, y, 0], [e.len, y + 0.9, 0.9], { bottom: m.soffit });
      if (b.near) b.box(m.steel, [0, y + 1.9, 0.7], [e.len, y + 2, 0.8]);
    }
    for (let i = 0; i < doors; i++) {
      const u = ((i + 0.5) / doors) * e.len;
      b.box(m.steel, [u - 2.4, 3.6, 0], [u + 2.4, 4.2, 1.6], { bottom: m.lamp });
      for (const s of [-1, 1]) b.box(m.steel, [u + s * 2 - 0.15, 0, 0], [u + s * 2 + 0.15, 3.6, 1.0], { top: false });
      if (b.near) {
        for (const d of [-0.7, 0.7]) b.box(m.steel, [u + d - 0.05, 0, 0.5], [u + d + 0.05, 3.6, 0.7], { top: false });
        for (const d of [-1.35, 0, 1.35]) b.box(m.steel, [u + d - 0.03, 1.1, 0.6], [u + d + 0.03, 2.3, 0.75]);
      }
    }
  });
}

/** Planter bed with a low hedge; trees come from planting.ts. */
function bed(b: MeshBuilder, m: Mats, x: number, y: number, z: number, w: number, d: number) {
  b.block(m.planter, x, y, z, w, 0.7, d);
  b.block(m.green, x, y + 0.7, z, w - 0.3, 0.5, d - 0.3, { bevel: 0.2 });
}

function towerOne(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const [nw, sw, ne] = T1, se = T1LOW[1], j = T1LOW[2];
  const ao = (_x: number, y: number) => 0.55 + 0.45 * Math.min(1, Math.max(0, (HBASE - y) / 10));
  // the slit strip on the diagonal and the tip leg come down to the street; the rest is undercut
  const halls: [Vec2, Vec2, number][] = [[[0, 4], [0, 30], 1], [[11, 38], [22.5, 38], 0], [[22.5, 38], [22.5, 19], 2], [[34, 6], [12, 6], 2]];
  const same = (p: Vec2, q: Vec2) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 0.01;
  faces(b, m.core, T1FOOT, -3, HBASE, { face: (e) => ((e.n[0] > 0.6 && e.n[1] > 0.6 && e.len > 10) || halls.some(([a, c]) => same(a, e.a) && same(c, e.b)) ? null : m.core), ao, rows: [14] });
  wall1(b, m.f[2], j, ne, -3, HLOW, Math.hypot(j[0] - sw[0], j[1] - sw[1]));
  faces(b, m.core, T1PIER, -3, HBASE, { ao, rows: [14] });
  for (const [a, c, d] of halls) hall(b, m, a, c, HBASE, d);
  // portal on Battery Road: a deep lintel between the tip leg and the west pier
  const lintel: Vec2[] = [[12, 0], [12, 6], [34, 6], [34, 0]];
  faces(b, m.core, lintel, HBASE - 3, HBASE, { face: (e) => (e.n[1] < -0.9 ? m.core : null) });
  b.cap(m.soffit, lintel, HBASE - 3, true);
  if (b.lod < 2) {
    b.cap(m.soffit, T1, HBASE, true); b.cap(m.soffit, T1LOW, HBASE, true);
    // recessed frame around the west hall
    b.at(0, 0, 4, edgeOf([0, 4], [0, 30]).rotY, () => {
      for (const u of [0, 24.5]) b.box(m.al, [u, -1, 0], [u + 1.5, HBASE, 1.2], { top: false });
      b.box(m.al, [0, HBASE - 3, 0], [26, HBASE, 1.2], { bottom: m.soffit, top: false });
    });
    // canopy over the plaza entrance
    b.box(m.dark, [22.5, 5, 22], [27.5, 5.5, 33], { bottom: m.soffit });
    if (b.near) {
      for (let x = 15; x < 32; x += 4) b.cap(m.lamp, [[x, 2.5], [x, 3.5], [x + 1, 3.5], [x + 1, 2.5]], HBASE - 3.05, true);
      for (let z = 20; z < 36; z += 4) b.cap(m.lamp, [[26, z], [26, z + 1], [27, z + 1], [27, z]], HBASE - 0.05, true);
    }
  }
  b.cap(m.paving, [nw, sw, se, j, ne], 0.15);
  const y0 = HBASE, deckY = H1 - 1.2;
  // gap in the north parapet where the take-off run leaves the roof
  const gap = b.lod < 2 ? [1.5, 10.5] : [0, 0];
  const walls: [number, Vec2, Vec2, number, number][] = [[1, ne, nw, y0, b.lod < 2 ? deckY : H1], [2, nw, sw, y0, H1], [3, sw, ne, HLOW, H1], [5, sw, se, y0, HLOW], [4, se, j, y0, HLOW]];
  for (const [t, a, c, lo, hi] of walls) {
    wall1(b, m.f[t - 1], a, c, lo, hi);
    if (b.near) fins(b, m, t, a, c, t === 2 ? 210 : lo);
  }
  b.cap(m.roof, T1, b.lod < 2 ? deckY : H1);
  b.cap(m.green, T1LOW, HLOW);
  if (b.lod === 2) {
    b.extrude(m.green, [[12, 1], [12, 26], [37, 1]], H1, H1 + 1.6);
    b.extrude(m.green, [[8, 40], [28.5, 40], [28.5, 18]], HLOW, HLOW + 1.6);
  } else {
    wall1(b, m.f[0], ne, [gap[1], 0], deckY, H1);
    wall1(b, m.f[0], [gap[0], 0], nw, deckY, H1, ne[0] - gap[0]);
    // inner parapet walls and coping
    const inn = offsetRing(T1, -0.5);
    const near = (p: Vec2) => inn.reduce((q, r) => (Math.hypot(r[0] - p[0], r[1] - p[1]) < Math.hypot(q[0] - p[0], q[1] - p[1]) ? r : q));
    const [inw, isw, ine] = T1.map(near);
    const run: Vec2[] = [[gap[0], inw[1]], inw, isw, ine, [gap[1], ine[1]]];
    faces(b, m.al, run.slice().reverse(), deckY, H1, { open: true });
    for (const x of gap) b.box(m.al, [x - 0.1, deckY, 0], [x + 0.1, H1, inw[1]]);
    b.cap(m.al, [nw, sw, ne, [gap[1], 0], [gap[1], ine[1]], ine, isw, inw, [gap[0], inw[1]], [gap[0], 0]], H1);
    ledge(b, m.al, T1LOW, HLOW, 0, 1.1, 0.4, (x, z) => z > 40 || x > 29);
    if (b.near) for (const e of ringEdges(T1)) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
      const spans = e.n[1] < -0.9 ? [[-e.len / 2, e.mid[0] - gap[1]], [e.mid[0] - gap[0], e.len / 2]] : [[-e.len / 2, e.len / 2]];
      for (const [u0, u1] of spans) b.box(m.al, [u0, H1 - 0.6, -0.2], [u1, H1, 0.25], { bottom: true });
    });
    for (const p of T1) b.block(m.beacon, p[0] * 0.97 + 0.4, H1, p[1] * 0.97 + 0.4, 0.6, 0.6, 0.6);
    b.block(m.roof, 18, deckY, 11, 5, 1.8, 3, { rotY: Math.PI / 4 });
    // timber run with a marked lip
    b.cap(m.deck, [[2.5, 0], [2.5, 30], [9.5, 30], [9.5, 0]], deckY + 0.03);
    b.shade({ glow: 0.4 }, () => {
      b.cap(m.white, [[gap[0], 0], [gap[0], 0.8], [gap[1], 0.8], [gap[1], 0]], deckY + 0.06);
      for (const x of [2.5, 9.3]) b.cap(m.white, [[x, 0.8], [x, 30], [x + 0.2, 30], [x + 0.2, 0.8]], deckY + 0.06);
    });
    // planters along the parapet and under each tree
    bed(b, m, 21, deckY, 3, 18, 3);
    bed(b, m, 1.5, deckY, 16, 1.2, 24);
    bed(b, m, 13.5, deckY, 17, 3, 14);
    for (const [x, z] of ROOF_TREES.slice(5)) bed(b, m, x, deckY, z, 3, 3);
    bed(b, m, 27.3, HLOW, 28, 2.4, 16);
    bed(b, m, 19, HLOW, 38.8, 18, 2.2);
    for (const [x, z] of LOW_TREES.slice(6)) bed(b, m, x, HLOW, z, 3, 3);
  }
  if (signs) for (const [a, c, u, w] of [[ne, nw, 23, 26], [nw, sw, 22, 26], [sw, ne, 26.2, 28]] as const) {
    const e = edgeOf(a, c), t = u / e.len;
    signs.place(0, a[0] + (c[0] - a[0]) * t + e.n[0] * 0.3, 275.6, a[1] + (c[1] - a[1]) * t + e.n[1] * 0.3, e.heading, w);
  }
}

function slopedWall(b: MeshBuilder, s: Surface, a: Vec2, c: Vec2, y0: number, top: (x: number, z: number) => number) {
  faces(b, s, [a, c], y0, 300, { open: true, phase: true, roofAt: top });
}

function towerTwo(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const y0 = 14;
  slopedWall(b, m.t2, SW, SE, y0, roofA);
  slopedWall(b, m.t2, SE, NE, y0, roofA);
  slopedWall(b, m.t2d, NE, SW, 149, roofA);
  slopedWall(b, m.t2, NE, NW, y0, roofB);
  slopedWall(b, m.t2, NW, SW, y0, roofB);
  faceTo(b, m.roof2, T2A.map(([x, z]) => [x, roofA(x, z), z]), [0, 1, 0]);
  faceTo(b, m.roof2, T2B.map(([x, z]) => [x, roofB(x, z), z]), [0, 1, 0]);
  // base
  const inner = b.lod < 2 ? offsetRing(T2SQ, -3) : T2SQ;
  if (b.lod < 2) for (const e of ringEdges(inner)) hall(b, m, e.a, e.b, y0, 2);
  else faces(b, m.lobby, inner, -3, y0);
  if (b.lod < 2) {
    b.cap(m.soffit, T2SQ, y0, true);
    b.cap(m.paving, T2SQ, 0.15);
    for (const e of ringEdges(T2SQ)) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
      for (let i = 0; i < 5; i++) {
        const x = -e.len / 2 + 1.5 + (i * (e.len - 3)) / 4;
        b.block(m.dark, x, -2, -1.2, 1.4, y0 + 2, 1.4, { top: false });
        b.block(m.steel, x, -1, -1.2, 1.6, 2.2, 1.6);
      }
    });
    const lift = (r: Ring, f: (x: number, z: number) => number, d = 0) => r.map(([x, z]): Vec3 => [x, f(x, z) + d, z]);
    b.shade({ glow: 0.1 }, () => {
      b.beam(m.white, [NE[0], roofA(...NE), NE[1]], [SW[0], roofA(...SW), SW[1]], 0.5);
      for (const p of lift([NW, SW], roofB)) b.beam(m.white, [p[0], y0, p[2]], p, 0.5);
      b.beam(m.white, [NE[0], 149, NE[1]], [NE[0], roofA(...NE), NE[1]], 0.6);
      b.beam(m.white, ...lift([NE, NW], roofB) as [Vec3, Vec3], 0.5);
    });
    if (b.near) {
      // mullion fins every few bays on the north and west faces
      for (const [a, c] of [[NE, NW], [NW, SW]] as const) {
        const e = edgeOf(a, c), n = Math.round(e.len / 9);
        for (let i = 1; i < n; i++) {
          const x = a[0] + (c[0] - a[0]) * i / n, z = a[1] + (c[1] - a[1]) * i / n;
          b.block(m.dark, x, y0, z, 0.25, roofB(x, z) - y0, 0.5, { rotY: e.rotY, top: false });
        }
      }
    }
    // entrance canopy on Chulia Street
    b.box(m.dark, [SQ.x0 + 12, 7, SQ.z0 - 3.5], [SQ.x1 - 12, 7.6, SQ.z0 + 3], { bottom: m.soffit });
  }
  b.block(m.beacon, NE[0] - 0.5, 208.5, NE[1] + 0.5, 0.5, 0.8, 0.5);
  if (signs) {
    const e = edgeOf(NE, SW);
    signs.place(1, NE[0] + (SW[0] - NE[0]) * 0.5 + e.n[0] * 0.3, 183, NE[1] + (SW[1] - NE[1]) * 0.5 + e.n[1] * 0.3, e.heading, 30);
  }
}

function podium(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const G = 6.5;
  // the section beside the tower is clad in faceted silver
  const clad = (x: number, z: number) => x > 29.4 && z < 38.1;
  faces(b, m.podGlass, POD, G, HPOD, { face: (e) => (clad(e.mid[0], e.mid[1]) ? m.silver : m.podGlass) });
  for (const e of ringEdges(POD)) {
    if (!clad(e.mid[0], e.mid[1])) continue;
    b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
      const n = Math.max(2, Math.round(e.len / b.pick(1.8, 2.6, 4))), w = e.len / n;
      for (let i = 0; i < n; i++) {
        const u0 = -e.len / 2 + i * w, u1 = u0 + w, um = u0 + w * 0.65, d = 0.7;
        const top = HPOD + 0.6 - (i % 2) * 1.2;
        faceTo(b, m.silver, [[u0, G, 0], [um, G, d], [um, top, d], [u0, top, 0]], [-0.4, 0, 1]);
        faceTo(b, m.silver2, [[um, G, d], [u1, G, 0], [u1, top, 0], [um, top, d]], [0.7, 0, 1]);
        faceTo(b, m.silver, [[u0, top, 0], [um, top, d], [u1, top, 0]], [0, 1, 0]);
        faceTo(b, m.dark, [[u0, G, 0], [um, G, d], [u1, G, 0]], [0, -1, 0]);
      }
    });
  }
  if (b.lod < 2) {
    const inner = offsetRing(POD, -2.5);
    for (const e of ringEdges(inner)) {
      if (e.len > 12 && !(e.mid[1] < 45 && e.mid[0] < 33)) hall(b, m, e.a, e.b, G, Math.floor(e.len / 20));
      else faces(b, m.lobby, [e.a, e.b], -3, G, { open: true, ao: () => 0.7 });
    }
    b.cap(m.soffit, POD, G, true);
    for (const e of ringEdges(POD)) {
      if (e.len < 12 || (e.mid[1] < 42 && e.mid[0] < 29.6)) continue;
      b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
        const n = Math.round(e.len / 8), step = e.len / n;
        for (let i = 0; i < n; i++) b.block(m.dark, -e.len / 2 + (i + 0.5) * step, -2, -0.8, 1, G + 2, 1, { top: false });
        if (e.n[0] < 0.9) for (let y = G; y < HPOD - 1; y += 2.25) b.box(m.al, [-e.len / 2, y, 0], [e.len / 2, y + 0.2, 0.3], { bottom: true });
      });
    }
    ledge(b, m.dark, POD, HPOD, 0.1, 0.8, 0.3);
    for (const [z, w] of [[62, 12], [80, 8], [100, 14]] as const) b.block(m.roof, 24, HPOD, z, 12, 2.5, w);
    if (b.near) for (let i = 0; i < 6; i++) b.cylinder(m.al, 20 + (i % 3) * 4, HPOD + 2.5, 96 + Math.floor(i / 3) * 6, 1.2, 1, 10);
  } else faces(b, m.lobby, POD, -3, G);
  b.cap(m.roof, POD, HPOD);
  b.cap(m.paving, POD, 0.12);

  // Folded front on Raffles Place. In this frame u runs north from the south end and depth points east.
  const zS = 117.4, U = (z: number) => zS - z;
  const zc = 52, hw = 11, top = HPOD + 0.8, tip = 7, out = 1.0;
  b.at(42, 0, zS, Math.PI / 2, () => {
    const uc = U(zc);
    // two glazed wings either side of the triangle, leaning out toward the roof edge
    const wing = (u0: number, u1: number, s0: number, s1: number) => {
      // u0..u1 at the foot, s0..s1 at the head
      const A: Vec3 = [u0, G, 0.15], B: Vec3 = [u1, G, 0.15], C: Vec3 = [s1, top, out], D: Vec3 = [s0, top, out];
      b.quad(m.podGlass, A, B, C, D, [u0, G, u1, top]);
      faceTo(b, m.dark, [D, C, [s1, top, 0], [s0, top, 0]], [0, 1, 0]);
      faceTo(b, m.dark, [A, [u0, G, 0], [s0, top, 0], D], [-1, 0, 0]);
      faceTo(b, m.dark, [B, [u1, G, 0], [s1, top, 0], C], [1, 0, 0]);
      if (b.lod === 2) return;
      const rows = b.pick(10, 6);
      for (let i = 0; i <= rows; i++) {
        const t = i / rows, y = G + (top - G) * t, d = 0.15 + (out - 0.15) * t;
        b.box(m.steel, [u0 + (s0 - u0) * t, y - 0.08, d - 0.1], [u1 + (s1 - u1) * t, y + 0.08, d + 0.25], { bottom: true });
      }
    };
    const spread = (y: number) => (hw * (y - tip)) / (top - tip);
    wing(uc + spread(G), U(38), uc + hw, U(38));
    wing(U(72), uc - spread(G), U(72), uc - hw);
    // southern run folds back the other way
    const fold = (u0: number, u1: number, d0: number, d1: number) => {
      b.quad(m.podGlass, [u0, G, d0], [u1, G, d1], [u1, top, d1], [u0, top, d0], [u0, G, u1, top]);
      faceTo(b, m.dark, [[u0, top, d0], [u1, top, d1], [u1, top, 0], [u0, top, 0]], [0, 1, 0]);
      faceTo(b, m.dark, [[u0, G, d0], [u1, G, d1], [u1, G, 0], [u0, G, 0]], [0, -1, 0]);
      if (b.lod < 2) for (let y = G; y <= top; y += b.pick(1.5, 2.9)) b.beam(m.steel, [u0, y, d0 + 0.1], [u1, y, d1 + 0.1], 0.18);
    };
    fold(0.01, U(95), 0.1, 0.9);
    fold(U(95), U(72), 0.9, 0.1);
    // green inverted triangle, its braces running on to the ground
    const d = out + 0.15;
    slab(b, m.sign, [[uc, tip], [uc + hw, top], [uc - hw, top]], 0, d, false);
    if (b.lod < 2) b.shade({ glow: 0.3 }, () => {
      for (const s of [-1, 1]) b.beam(m.white, [uc + s * hw, top, d + 0.1], [uc + s * spread(0), 0, d + 0.1], 0.4);
      b.beam(m.white, [uc - hw, top, d + 0.1], [uc + hw, top, d + 0.1], 0.4);
      for (let y = tip + 2.2; y < top - 1; y += 2.2) if (Math.abs(y - (HPOD - 2)) > 1.5) b.box(m.steel, [uc - spread(y), y, d], [uc + spread(y), y + 0.14, d + 0.2], { bottom: true });
    });
  });
  signs?.place(1, 42 + out + 0.6, HPOD - 2, zc, headingOf(1, 0), 12);
}

export default defineBuild({
  async build(b, lod) {
    await loadFit();
    const m = mats();
    const signs = lod < 2 ? SignAtlas.create([
      { text: 'one raffles place', heightM: 4, color: '#a9aaa8', weight: 600, glow: 4, spacing: 0.02 },
      { text: 'one raffles place', heightM: 3, color: '#d6d6d3', weight: 500, glow: 2, spacing: 0.02 },
    ]) : null;
    towerOne(b, m, signs);
    towerTwo(b, m, signs);
    podium(b, m, signs);
    if (signs) b.add(signs.mesh());
  },
});
