import { defineBuild, offsetRing, pointInRing, ringEdges, SignAtlas, type Edge, type MeshBuilder, type Surface, type Vec3 } from '../_kit/kit';
import { fitPalette, loadFit } from '../one-raffles-place/orp-fit';
import { faces, faceTo, ledge, type Facade } from '../uob-plaza/shared-facade';
import { headingOf } from '../uob-plaza/shared-plan';
import { A, CROWN, D0, D1, D2, GRID_ROT, H2, HLINK, LINK, NORTH_DOOR, T0, half, HPOD, octa, PODIUM, SITE, T_II, T2, T_II_TOP, Y_CAP, Y_LOW, Y_MID, Y_MIDTOP, Y_SHOULDER, Y_TOP } from './plan';

const CH = 5.5; // half-width of the glass channel
const PW = 5.2, PTOP = 76; // portal half-width and head
const LIFT = 4, NOTCH = 20;

// uv.x is metres from the middle of a tower face. Tags: 1 granite axis face, 2 granite corner,
// 3 glass, 4 glass inside a notch, 5 portal glass, 6 crown, 7 Tower II glass, 8 glass with painted notches (far LOD).
const LAYOUT = /* glsl */`
blindsK = 0.3;
if (fTag > 0.5 && fTag < 2.5) {
  float edge = fPhase - abs(uv.x);
  float m = fTag < 1.5 ? mix(1.9, 2.8, smoothstep(4.0, 8.0, fPhase)) : 1.3;
  mask = fIn(edge, m, 100.0, max(fw.x, 0.05)) * fIn(uv.y, 4.0, ${Y_SHOULDER - 3}.0, fw.y);
  if (fTag < 1.5 && uv.y < ${Y_LOW}.0 + 1.0) {
    if (vLmInfo.y > 0.5) mask = max(mask, fIn(abs(uv.x), -1.0, ${PW}, fw.x) * fIn(uv.y, 0.0, ${PTOP}.0, fw.y));
    else mask *= 1.0 - fIn(abs(uv.x), -1.0, ${(PW + 2.4).toFixed(1)}, fw.x) * fIn(uv.y, -10.0, ${PTOP + 2}.0, fw.y);
  }
  flood = 0.0;
}
if (abs(fTag - 3.0) < 0.5 || abs(fTag - 8.0) < 0.5) {
  // pale transom under each floor and fine vertical mullions
  wall *= 1.0 + 0.2 * fCov(uv.y / 4.0, 0.12, 0.17, fw.y / 4.0);
  float mull = fCov(uv.x / 1.5, -0.05, 0.05, fw.x / 1.5);
  glassC = mix(glassC, vec3(0.2, 0.24, 0.29), mull * 0.7);
  coatK = 0.8; reflK = 1.0 - 0.5 * mull;
}
if (abs(fTag - 8.0) < 0.5) {
  float c = fIn(abs(uv.x), -1.0, ${CH}, fw.x);
  float n = max(max(fIn(uv.y, ${Y_MID + LIFT}.0, ${Y_MID + LIFT + NOTCH}.0, fw.y), fIn(uv.y, ${Y_TOP + LIFT}.0, ${Y_TOP + LIFT + NOTCH}.0, fw.y)), step(${Y_SHOULDER - 12}.0, uv.y));
  glassC *= 1.0 - c * (0.35 + 0.4 * n); wall *= 1.0 - c * (0.35 + 0.4 * n);
}
if (abs(fTag - 4.0) < 0.5) {
  // louvred plant inside the notches
  float ny = mod(uv.y - ${Y_MID + LIFT}.0, ${Y_TOP - Y_MID}.0);
  float band = fIn(ny, 3.0, 10.0, fw.y) * step(uv.y, 230.0);
  float louv = fCov(uv.y / 0.5, 0.0, 0.5, fw.y / 0.5);
  float grid = max(fCov(uv.x / 2.75, -0.06, 0.06, fw.x / 2.75), fCov(ny / 3.5, -0.05, 0.05, fw.y / 3.5));
  wall = mix(wall, vec3(0.13, 0.115, 0.1) * (0.7 + 0.6 * louv) * (1.0 - 0.7 * grid), band);
  mask = 1.0 - band;
  extra += vec3(0.03, 0.024, 0.016) * band * (1.0 - grid);
}
if (abs(fTag - 5.0) < 0.5) {
  float t = fCov(uv.y / 0.5 + 0.2, 0.0, 0.25, fw.y / 0.5) * fCov(uv.y / 4.0, 0.0, 0.3, fw.y / 4.0);
  wall *= 0.8 + 0.8 * t;
  extra += vec3(1.0, 0.72, 0.45) * 0.06 * exp(-uv.y / 30.0) * (0.4 + fCov(uv.y / 4.0, 0.2, 0.9, fw.y / 4.0));
}
if (abs(fTag - 6.0) < 0.5) {
  // three lit steps of the crown
  float y = uv.y;
  float y0s = y < ${Y_CAP}.0 ? ${Y_SHOULDER}.0 : y < 271.5 ? ${Y_CAP}.0 : y < 275.0 ? 271.5 : 275.0;
  float hgt = y < ${Y_CAP}.0 ? 4.0 : y < 275.0 ? 3.5 : 5.0;
  float g = clamp((y - y0s) / hgt, 0.0, 1.0);
  cell.y = hgt; uv.y = g * hgt;
  float mid = fIn(y, 271.8, 273.3, fw.y);
  wall = mix(wall, vec3(0.24, 0.24, 0.24), mid); mask *= 1.0 - mid;
  float rib = 0.6 + 0.8 * fCov(uv.x / 1.2, 0.25, 0.75, fw.x / 1.2);
  float steps = y > ${Y_CAP}.0 ? 1.0 : 0.2;
  extra += vec3(0.04, 1.0, 0.22) * steps * rib * mix(1.0, 0.55, g) * fIn(g, 0.24, 0.76, fw.y / hgt) * 0.55;
}
if (abs(fTag - 7.0) < 0.5) {
  wall *= 1.0 + 0.4 * fCov(uv.y / 4.0, 0.0, 0.3, fw.y / 4.0);
}
`;

const GRANITE = 0x9a867c, BLUE = 0x3f5a7c;
const FIT_KIND: Record<number, number> = { 1: 20, 2: 21, 3: 23, 4: 25, 5: 27, 6: 28, 7: 31, 8: 29 };
const fitKind = (f: Facade) => f.tag === 3 && f.glass !== BLUE ? 24 : f.tag ? FIT_KIND[f.tag] : f.glass === 0x5c7086 ? 22 : f.glass === 0x566c88 ? 26 : f.glass === 0x4a525c ? 30 : 0;

function mats() {
  const P = fitPalette('republic-plaza', LAYOUT, 20, fitKind);
  const light = { light: 0xfff0dc, light2: 0xdfe9ff };
  const stone = { ...light, wall: GRANITE, glass: 0x5c7086, cell: [1.5, 4] as const, fill: [0.95, 0.43] as const, centre: 0.52, recess: 0.12, rough: 0.4, reflect: 0.5, joints: [1, 3] as const, lit: 0.14, cluster: 3, glow: 0.9, variation: 0.45 };
  const glass = { ...light, wall: 0x3c5068, glass: BLUE, cell: [1.5, 4] as const, fill: [0.95, 0.74] as const, centre: 0.56, recess: 0, rough: 0.35, metal: 0.3, reflect: 0.6, lit: 0.17, cluster: 3, glow: 0.8, variation: 0.4 };
  return {
    axis: P.f({ ...stone, tag: 1 }),
    corner: P.f({ ...stone, tag: 2 }),
    plain: P.f({ ...stone, fill: [0.5, 0], lit: 0 }),
    glass: P.f({ ...glass, tag: 3 }),
    glassFar: P.f({ ...glass, tag: 8 }),
    channel: P.f({ ...glass, glass: 0x2c4260, wall: 0x2a3a4e, tag: 3 }),
    inner: P.f({ ...glass, glass: 0x26384e, wall: 0x283444, tag: 4, lit: 0.15 }),
    raked: P.f({ ...glass, glass: 0x566c88, wall: 0x4c5e74, lit: 0, reflect: 0.4 }),
    portal: P.f({ ...glass, glass: 0x3c5066, wall: 0x262c33, cell: [1.6, 4], fill: [0.95, 0.72], centre: 0.62, tag: 5, lit: 0.12, cluster: 2 }),
    crown: P.f({ ...glass, wall: 0x6c7884, glass: 0x56697e, cell: [1.2, 4], fill: [0.84, 0.8], centre: 0.52, tag: 6, lit: 0, metal: 0.4 }),
    lobby: P.f({ lobby: true, wall: 0x2a2e32, glass: 0x2f3d44, cell: [2.4, 6], fill: [0.96, 0.97], recess: 0, metal: 0.5, rough: 0.35, reflect: 0.6, lit: 1, glow: 0.25, day: 0.2, light: 0xffdcae, light2: 0xffdcae }),
    hall: P.f({ wall: 0x3a3c3c, glass: 0x3e4c52, cell: [1.6, 4], fill: [0.95, 0.9], centre: 0.52, recess: 0, metal: 0.4, rough: 0.35, reflect: 0.6, lit: 0.5, cluster: 6, glow: 0.3, day: 0.05, light: 0xffdcae, light2: 0xffe8cc }),
    pod: P.f({ ...stone, wall: 0x95837a, glass: 0x4a525c, cell: [2.2, 4], fill: [0.96, 0.36], recess: 0.3, joints: [2, 3], lit: 0.25 }),
    podGlass: P.f({ ...light, wall: 0x302e2e, glass: 0x46403e, cell: [1.6, 4], fill: [0.95, 0.86], recess: 0, metal: 0.3, rough: 0.3, reflect: 0.65, lit: 0.25, glow: 0.6, cluster: 4 }),
    iiGlass: P.f({ ...stone, wall: 0x887870, glass: 0x5e7084, cell: [2, 4], fill: [0.96, 0.56], centre: 0.6, recess: 0, joints: [0, 1], tag: 7, reflect: 0.6, glow: 0.75, lit: 0.22 }),
    soffit: P.wash({ color: 0x7a6e68, pattern: 'panels', cell: [1.5, 1.5], roughness: 0.5 }, 0xffd0a0, 0.3),
    dark: P.s({ color: 0x33383e, roughness: 0.45, metalness: 0.5 }),
    trim: P.s({ color: 0x747e88, roughness: 0.45, metalness: 0.4 }),
    roof: P.s({ color: 0x67686a, pattern: 'concrete', cell: [4, 4] }),
    plant: P.s({ color: 0x6a6c6e, pattern: 'louvres', cell: [3, 0.4] }),
    paving: P.s({ color: 0x77716b, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.6 }),
    green: P.s({ color: 0x465f2c, pattern: 'foliage', cell: [0.6, 0.6] }),
    beacon: P.s({ color: 0x702828, glow: { mode: 'emit', color: 0xff2010, intensity: 3 } }),
  };
}
type Mats = ReturnType<typeof mats>;
type V = readonly [x: number, y: number, z: number, ph?: number];

/** Flat facade quad in the current face frame (x across, z out from the centre), any winding. */
function panel(b: MeshBuilder, s: Surface, q: readonly [V, V, V, V], n: Vec3, o: { ao?: number; glow?: number; depthU?: boolean } = {}) {
  const [a, c, d, e] = q;
  let u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
  let cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  let L = Math.hypot(...cr);
  if (L < 1e-6) {
    u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; L = Math.hypot(...cr) || 1;
  }
  const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0, k = (flip ? -1 : 1) / L;
  let ph = 0;
  b.shade({ ao: o.ao ?? 1, glow: o.glow ?? 0, phase: () => ph }, () => {
    b.begin(s);
    const ids = q.map((p) => { ph = p[3] ?? 0; return b.vert(p[0], p[1], p[2], cr[0] * k, cr[1] * k, cr[2] * k, o.depthU ? p[2] : p[0], p[1]); });
    if (flip) ids.reverse();
    b.tri(ids[0], ids[1], ids[2]); b.tri(ids[0], ids[2], ids[3]);
  });
}
const OUT: Vec3 = [0, 0, 1];
const rect = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, ph = 0, ao = 1, glow = 0) =>
  panel(b, s, [[x0, y0, z, ph], [x1, y0, z, ph], [x1, y1, z, ph], [x0, y1, z, ph]], OUT, { ao, glow });
/** Side wall of a recess at x, facing `dir`. */
const jamb = (b: MeshBuilder, s: Surface, x: number, dir: number, y0: number, y1: number, z0: number, z1: number, yBack = y0) =>
  panel(b, s, [[x, y0, z1], [x, yBack, z0], [x, y1, z0], [x, y1, z1]], [dir, 0, 0], { ao: 0.7, depthU: true });

const k = (d: number) => half(A, d);
const k2 = (d: number) => A * Math.SQRT2 - d;

/** Diagonal distance along the lower, gently curved transition. */
const curve = (t: number) => D1 + (D0 - D1) * (1 - t) ** 1.25;
function profile(b: MeshBuilder): [number, number][] {
  const n = b.pick(6, 3, 1), p: [number, number][] = [];
  for (let i = 0; i <= n; i++) p.push([Y_LOW + ((Y_MID - Y_LOW) * i) / n, curve(i / n)]);
  return [...p, [Y_MIDTOP, D1], [Y_TOP, D2], [Y_SHOULDER, D2]];
}

/** Centred strip from half-width w0 at (y0, z0) to w1 at (y1, z1). */
const taper = (b: MeshBuilder, s: Surface, w0: number, w1: number, y0: number, y1: number, z0: number, z1: number) =>
  panel(b, s, [[-w0, y0, z0, w0], [w0, y0, z0, w0], [w1, y1, z1, w1], [-w1, y1, z1, w1]], OUT);

function axisFace(b: MeshBuilder, m: Mats, east: boolean) {
  const h = k(D0), base = east ? 36 : 8;
  if (b.lod === 2) rect(b, m.axis, -h, h, -3, Y_LOW, A, h, 1, 1);
  else {
    const side = h - 2.2;
    // glazing at the foot of the face
    if (east) {
      rect(b, m.axis, -h, -side, -3, base, A, h); rect(b, m.axis, side, h, -3, base, A, h);
      const z = A - 0.8;
      for (const [x0, x1] of [[-side, -PW], [PW, side]]) {
        rect(b, m.lobby, x0, x1, -3, 8, z, 0, 0.9); rect(b, m.hall, x0, x1, 8, base, z, 0, 0.95);
        rect(b, m.axis, x0, x1, base, Y_LOW, A, h);
        panel(b, m.soffit, [[x0, base, z], [x1, base, z], [x1, base, A], [x0, base, A]], [0, -1, 0]);
        if (b.near) for (let y = 12; y < base; y += 8) b.box(m.dark, [x0, y, z], [x1, y + 0.3, z + 0.4], { bottom: true });
      }
      jamb(b, m.plain, -side, 1, -3, base, z, A); jamb(b, m.plain, side, -1, -3, base, z, A);
    } else {
      rect(b, m.axis, -h, -PW, base, Y_LOW, A, h); rect(b, m.axis, PW, h, base, Y_LOW, A, h);
      for (const s of [-1, 1]) {
        rect(b, m.axis, s < 0 ? -h : side, s < 0 ? -side : h, -3, base, A, h);
        rect(b, m.lobby, s < 0 ? -side : PW, s < 0 ? -PW : side, -3, base, A - 0.6, 0, 0.85);
        panel(b, m.soffit, [[s * side, base, A - 0.6], [s * PW, base, A - 0.6], [s * PW, base, A], [s * side, base, A]], [0, -1, 0]);
        jamb(b, m.plain, s * side, -s, -3, base, A - 0.6, A);
      }
    }
    const z = A - 5;
    jamb(b, m.plain, -PW, 1, -3, PTOP, z, A); jamb(b, m.plain, PW, -1, -3, PTOP, z, A);
    panel(b, m.soffit, [[-PW, PTOP, z], [PW, PTOP, z], [PW, PTOP, A], [-PW, PTOP, A]], [0, -1, 0]);
    rect(b, m.axis, -PW, PW, PTOP, Y_LOW, A, h);
    if (east) {
      // canted glass prow projecting from the foot of the portal
      const top = base + 4, f = 2.6, zf = A + 0.6, zb = z;
      const faceQ = (s: Surface, y0: number, y1: number) => {
        rect(b, s, -f, f, y0, y1, zf);
        for (const d of [-1, 1]) panel(b, s, [[d * f, y0, zf], [d * PW, y0, A - 2.4], [d * PW, y1, A - 2.4], [d * f, y1, zf]], [d, 0, 1]);
      };
      faceQ(m.lobby, -3, 8); faceQ(m.hall, 8, top);
      rect(b, m.portal, -PW, PW, top, PTOP, zb, 0, 0.75);
      faceTo(b, m.dark, [[-f, top, zf], [f, top, zf], [PW, top, A - 2.4], [PW, top, zb], [-PW, top, zb], [-PW, top, A - 2.4]], [0, 1, 0]);
      if (b.near) for (const d of [-1, 1]) b.beam(m.dark, [d * f, 0, zf], [d * f, top, zf], 0.25);
    } else {
      rect(b, m.lobby, -PW, PW, -3, 12, z, 0, 0.8); rect(b, m.portal, -PW, PW, 12, PTOP, z, 0, 0.75);
      b.box(m.dark, [-PW, 6.5, z], [PW, 7.2, A + 3], { bottom: m.soffit });
      b.cap(m.paving, [[-PW, z - 0.1], [PW, z - 0.1], [PW, A + 0.1], [-PW, A + 0.1]], 0.14);
    }
    if (b.near) for (let y = east ? base + 8 : 16; y < PTOP; y += 4) b.box(m.dark, [-PW, y, z], [PW, y + 0.25, z + 0.35], { bottom: true });
  }
  const p = profile(b);
  for (let i = 0; i + 1 < p.length; i++) {
    const [y0, d0] = p[i], [y1, d1] = p[i + 1];
    taper(b, m.axis, k(d0), k(d1), y0, y1, A, A);
  }
  // sloped granite cap
  const [ca, cd] = CROWN[0], w = k(D2), c = half(ca, cd);
  panel(b, m.plain, [[-w, Y_SHOULDER, A], [w, Y_SHOULDER, A], [c, Y_CAP, ca], [-c, Y_CAP, ca]], [0, 1, 1]);
}

/** One glazed stage of a diagonal face: a deep notch with a sloped floor, then a shallow channel. */
function stage(b: MeshBuilder, m: Mats, d: number, y0: number, y1: number, open: boolean) {
  const w = k2(d), n0 = y0 + LIFT, top = n0 + NOTCH, deep = d - 3.6, shal = d - 0.9, rise = 3;
  if (b.lod === 2) { rect(b, m.glassFar, -w, w, y0, y1, d); return; }
  rect(b, m.glass, -w, -CH, y0, y1, d); rect(b, m.glass, CH, w, y0, y1, d);
  rect(b, m.glass, -CH, CH, y0, n0, d);
  panel(b, m.inner, [[-CH, n0, d], [CH, n0, d], [CH, n0 + rise, deep], [-CH, n0 + rise, deep]], [0, 1, 1], { ao: 0.9 });
  rect(b, m.inner, -CH, CH, n0 + rise, top, deep, 0, 0.85);
  for (const s of [-1, 1]) jamb(b, m.inner, s * CH, -s, n0, top, deep, d, n0 + rise);
  panel(b, m.inner, [[-CH, top, deep], [CH, top, deep], [CH, top, shal], [-CH, top, shal]], [0, -1, 0], { ao: 0.5, depthU: true });
  const end = open ? Y_SHOULDER - 14 : y1;
  rect(b, m.channel, -CH, CH, top, end, shal, 0, 0.92);
  for (const s of [-1, 1]) jamb(b, m.channel, s * CH, -s, top, end, shal, d);
  if (b.near) for (const s of [-1, 1]) b.box(m.dark, [s * CH - 0.1, n0, d - 0.1], [s * CH + 0.1, y1, d + 0.1], { top: false });
  if (open) {
    // raked glass climbing back to the foot of the crown
    const e0 = end + 2, cd = CROWN[0][1];
    rect(b, m.inner, -CH, CH, end, e0, shal, 0, 0.8);
    panel(b, m.raked, [[-CH, e0, shal], [CH, e0, shal], [CH, Y_SHOULDER, cd], [-CH, Y_SHOULDER, cd]], [0, 1, 1], { ao: 0.9 });
    for (const s of [-1, 1]) {
      panel(b, m.glass, [[s * CH, end, d], [s * CH, end, shal], [s * CH, e0, shal], [s * CH, e0, d]], [-s, 0, 0], { ao: 0.75, depthU: true });
      panel(b, m.glass, [[s * CH, e0, d], [s * CH, e0, shal], [s * CH, Y_SHOULDER, cd], [s * CH, Y_SHOULDER, d]], [-s, 0, 0], { ao: 0.8, depthU: true });
    }
  }
}

function diagonalFace(b: MeshBuilder, m: Mats) {
  rect(b, m.corner, -k2(D0), k2(D0), -3, Y_LOW, D0, k2(D0));
  const p = profile(b);
  for (let i = 0; i + 1 < p.length; i++) {
    const [y0, d0] = p[i], [y1, d1] = p[i + 1];
    if (d0 !== d1) taper(b, m.glass, k2(d0), k2(d1), y0, y1, d0, d1);
  }
  stage(b, m, D1, Y_MID, Y_MIDTOP, false);
  stage(b, m, D2, Y_TOP, Y_SHOULDER, true);
}

function crown(b: MeshBuilder, m: Mats) {
  let [a, d] = CROWN[0], y = Y_CAP;
  b.cap(m.roof, T2, Y_SHOULDER - 0.05);
  faces(b, m.crown, octa(a, d), Y_SHOULDER - 0.05, Y_CAP);
  for (const [a1, d1, top] of CROWN.slice(1)) {
    const r = octa(a1, d1), r0 = octa(a, d);
    b.cap(m.roof, r0, y);
    faces(b, m.crown, r, y, top);
    if (b.lod < 2) {
      ledge(b, m.trim, r, top - 0.35, 0.1, 0.3, 0.3);
      for (const [x, z] of r) b.block(m.trim, x, y, z, 0.4, top - y, 0.4, { rotY: Math.PI / 4, top: false });
      if (b.near) for (const e of ringEdges(r)) if (e.len > 8) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
        const n = Math.round(e.len / 2.4);
        for (let i = 1; i < n; i++) { const u = -e.len / 2 + (i * e.len) / n; b.box(m.trim, [u - 0.07, y, 0], [u + 0.07, top - 0.3, 0.3], { top: false }); }
      });
    }
    a = a1; d = d1; y = top;
  }
  b.cap(m.roof, octa(a, d), y);
  octa(a + 0.2, d + 0.2).forEach(([x, z], i) => { if (i % 2) b.block(m.beacon, x, y - 1, z, 0.4, 0.4, 0.4); });
}

function podium(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const G = 6;
  b.cap(m.paving, SITE, 0.12);
  for (const [ring, top, wall] of [[PODIUM, HPOD, m.pod], [LINK, HLINK, m.podGlass]] as const) {
    const hidden = (e: Edge) => ring === LINK && e.mid[1] < -36;
    const pick = (s: Surface) => (e: Edge) => (hidden(e) ? null : s);
    faces(b, wall, ring, G, top, { face: pick(wall), margin: 0.8, plain: wall === m.pod ? m.plain : undefined });
    b.cap(m.roof, ring, top);
    if (b.lod === 2) { faces(b, m.lobby, ring, -3, G, { face: pick(m.lobby) }); continue; }
    faces(b, m.lobby, offsetRing(ring, -2.2), -3, G, { ao: (_x, y) => (y > 3 ? 0.6 : 0.9) });
    b.cap(m.soffit, ring, G, true);
    ledge(b, m.dark, ring, top, 0.1, 1, 0.35);
    for (const e of ringEdges(ring)) {
      if (hidden(e) || e.len < 7 || pointInRing(e.mid[0], e.mid[1], ring === LINK ? T0 : LINK)) continue;
      b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
        const n = Math.round(e.len / 8);
        for (let i = 0; i < n; i++) b.block(m.plain, -e.len / 2 + ((i + 0.5) * e.len) / n, -2, -0.7, 1.1, G + 2, 1.1, { top: false });
      });
      if (ring === PODIUM && e.n[1] < -0.9) {
        const t = (NORTH_DOOR - e.a[0]) / (e.b[0] - e.a[0]), x = NORTH_DOOR, z = e.a[1] + (e.b[1] - e.a[1]) * t;
        b.at(x, 0, z, e.rotY, () => b.box(m.dark, [-6, G, -1], [6, G + 0.6, 3], { bottom: m.soffit }));
        signs?.place(0, x + e.n[0] * 0.25, 12.1, z + e.n[1] * 0.25, e.heading, 12);
      }
    }
  }
  b.block(m.plant, -4, HPOD, -47, 16, 3.5, 14, { rotY: GRID_ROT });
  if (b.near) {
    for (let i = 0; i < 6; i++) b.ellipsoid(m.green, [-18 + i * 6, HPOD + 1.6, -62 + i * 0.56], [2.6, 1.6, 1.8], 8, 4);
    for (let i = 0; i < 5; i++) b.ellipsoid(m.green, [-20 + i * 6.5, HLINK + 1.2, -27], [2.4, 1.2, 1.6], 8, 4);
    // planted beds on the Cecil Street forecourt
    for (const [x, z] of [[-24, 25], [20, 27.5]]) {
      b.block(m.plain, x, 0, z, 8, 0.7, 3, { top: m.green });
      for (const o of [-2.5, 0, 2.5]) b.ellipsoid(m.green, [x + o, 1.3, z], [1.6, 1.0, 1.3], 8, 4);
    }
  }
}

function towerTwo(b: MeshBuilder, m: Mats) {
  const top = H2 - 4;
  for (const e of ringEdges(T_II)) {
    // the glazed cap reaches lower on the long faces
    const split = e.len > 15 ? 60 : 68;
    faces(b, m.pod, [e.a, e.b], HPOD, split, { open: true, margin: 1.4, plain: m.plain });
    faces(b, m.iiGlass, [e.a, e.b], split, top, { open: true, margin: 1.4, plain: m.plain });
  }
  b.cap(m.roof, T_II, top);
  if (b.lod < 2) ledge(b, m.trim, T_II, top - 0.4, 0.1, 0.6, 0.3);
  faces(b, m.plant, T_II_TOP, top, H2);
  b.cap(m.roof, T_II_TOP, H2);
}

/** Face index 0 looks east (+X), then counter-clockwise seen from above. */
const turnTo = (i: number) => Math.PI / 2 + (i * Math.PI) / 4;

export default defineBuild({
  async build(b, lod) {
    await loadFit();
    const m = mats();
    const signs = lod < 2 ? SignAtlas.create([{ text: 'REPUBLIC PLAZA', heightM: 0.9, color: '#e4dccd', weight: 600, glow: 1.6, spacing: 0.12 }]) : null;
    for (let i = 0; i < 8; i++) b.at(0, 0, 0, turnTo(i), () => (i % 2 ? diagonalFace(b, m) : axisFace(b, m, i === 0)));
    if (lod < 2) b.box(m.dark, [A - 1, 6, -8], [A + 2.5, 7.6, 8], { bottom: m.soffit });
    signs?.place(0, A + 2.6, 6.8, 0, headingOf(1, 0), 11);
    crown(b, m);
    podium(b, m, signs);
    towerTwo(b, m);
    if (signs) b.add(signs.mesh());
  },
});
