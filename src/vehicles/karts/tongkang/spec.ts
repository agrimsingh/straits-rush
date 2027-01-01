/**
 * Tongkang: a river lighter on wheels. Clinker-planked teak hull with an upswept sheer, a
 * raised blunt bow and a flat transom, painted deck boards and canvas-covered stern lockers.
 */
import {
  Geo, bolt, box, clamp01, curve, decal, defineSurface, disc, ellipseProfile, extrude, fillet, headlamp, lathe, linspace, mix, mix3, panels, path, poly, projector, slab, smooth, stations, surface, sweep, tube,
  type Builder, type KartSpec, type MaterialRef, type P3, type PartOpts, type SurfFn, type V2, type V3,
} from '../kit';

const TEAK: MaterialRef = { base: 'wood', color: '#9a5f34', roughness: 0.42, clearcoat: 0.85 };
const TEAK_B: MaterialRef = { base: 'wood', color: '#8c5530', roughness: 0.45, clearcoat: 0.8 };
const TEAK_C: MaterialRef = { base: 'wood', color: '#a86c3c', roughness: 0.4, clearcoat: 0.85 };
const DARK_WOOD: MaterialRef = { base: 'wood', color: '#5e3820', roughness: 0.45, clearcoat: 0.7 };
const PLANKED: MaterialRef = { base: 'planks', color: '#94603a', roughness: 0.45, clearcoat: 0.7 };
const PAINT: MaterialRef = { base: 'secondary', roughness: 0.45 };
const CREAM: MaterialRef = { base: 'primarySolid', slot: 'fixed', color: '#d9cdb4' };
const CANVAS: MaterialRef = { base: 'fabric', color: '#cfc3a8', roughness: 0.9 };
const BRASS: MaterialRef = { base: 'brass', color: '#c9a25a' };
const NEAR: PartOpts = { maxLod: 1 }, FINE: PartOpts = { maxLod: 0, noOcclude: true };
const both = (p: V3): V3[] => [[-p[0], p[1], p[2]], p];

// ---------------- hull form ----------------
const BOW = -1.02, STERN = 0.98;
const Z = [-1.02, -0.95, -0.85, -0.7, -0.55, -0.42, -0.2, 0.1, 0.35, 0.55, 0.8, 0.98];
const H = stations(Z, {
  beam: [0.03, 0.24, 0.36, 0.44, 0.475, 0.51, 0.57, 0.575, 0.52, 0.475, 0.455, 0.435],
  sheer: [0.74, 0.72, 0.68, 0.61, 0.545, 0.495, 0.48, 0.48, 0.482, 0.5, 0.52, 0.53],
  keel: [0.4, 0.25, 0.16, 0.125, 0.115, 0.11, 0.11, 0.11, 0.115, 0.13, 0.17, 0.21],
}, { monotone: true });

/** Moulded section at girth fraction g, measured along the section so strakes keep even widths. */
const G = 48;
function section(z: number): V2[] {
  const w = H.beam(z), k = H.keel(z), t = H.sheer(z);
  // Full bilge amidships, finer entry forward.
  const e = 2 / mix(2.3, 3.6, smooth(-0.95, -0.72, z));
  const raw = linspace(0, 1, 96).map((c): V2 => {
    const a = c * Math.PI * 0.5;
    return [w * Math.pow(Math.sin(a), e) * (1 - 0.025 * smooth(0.8, 1, c)), k + (t - k) * (1 - Math.pow(Math.max(0, Math.cos(a)), e))];
  });
  const acc = [0];
  for (let i = 1; i < raw.length; i++) acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  let j = 0;
  return linspace(0, acc[96], G).map((d) => {
    while (j < 95 && acc[j + 1] < d) j++;
    const f = clamp01((d - acc[j]) / (acc[j + 1] - acc[j] || 1));
    return [mix(raw[j][0], raw[j + 1][0], f), mix(raw[j][1], raw[j + 1][1], f)] as V2;
  });
}
const ROWS = 240;
let table: V2[][] | null = null;
/** Point on the moulded hull. g runs 0 at the keel to 1 at the sheer. */
function hull(z: number, g: number): P3 {
  table ??= linspace(BOW, STERN, ROWS).map(section);
  const fi = clamp01((z - BOW) / (STERN - BOW)) * ROWS, i = Math.min(ROWS - 1, Math.floor(fi)), u = fi - i;
  const fj = clamp01(g) * G, j = Math.min(G - 1, Math.floor(fj)), v = fj - j;
  const A = table[i], B = table[i + 1];
  const at = (c: 0 | 1) => mix(mix(A[j][c], A[j + 1][c], v), mix(B[j][c], B[j + 1][c], v), u);
  return [at(0), at(1), z];
}
const skin = defineSurface((z, g) => hull(z, g), { domain: [BOW, STERN, 0, 1], face: [1, -0.3, 0], center: [0, 0.6] });
/** Height of the deck: cambered, and kept under the tail channel aft. */
const CAMBER = 0.018;
function deckY(x: number, z: number) {
  const w = H.beam(z), r = clamp01(Math.abs(x) / w);
  const y = H.sheer(z) + CAMBER * (1 - r * r);
  const aft = smooth(0.3, 0.44, z) * (1 - smooth(0.17, 0.4, Math.abs(x)));
  return mix(y, Math.min(y, 0.478), aft);
}
const deckAt = (x: number, z: number, l = 0): P3 => [x, deckY(x, z) + l, z];
/** Stations packed toward the bow, where the hull turns hardest. */
const along = (n: number) => linspace(0, 1, n).map((s) => mix(BOW, STERN, mix(s, s * s, 0.55)));

/** One clinker strake: its lower edge laps over the strake beneath. */
function strake(zs: number[], g0: number, g1: number, lap: number, seed: number, fine = true): Geo {
  const f: SurfFn = (z, v) => {
    const g = mix(g0, g1, clamp01(v)), fade = smooth(BOW, BOW + 0.12, z);
    return skin.at(z, g, lap * fade * (1 - clamp01(v)));
  };
  const face = surface(f, 1, 1, { us: zs, vs: fine ? [0, 0.6, 1] : [0, 1], face: [1, -0.3, 0], uv: (z, v) => [z + seed * 0.37, v * 0.08 + seed * 0.21] });
  // Shade from the moulded hull so highlights run unbroken along each plank.
  for (let i = 0; i < face.count; i++) {
    const n = skin.normal(face.pos[i * 3 + 2], mix(g0, g1, (face.uv[i * 2 + 1] - seed * 0.21) / 0.08));
    face.nrm[i * 3] = n[0]; face.nrm[i * 3 + 1] = n[1]; face.nrm[i * 3 + 2] = n[2];
  }
  // Seams darken under each lap, and the lowest strakes carry water staining.
  face.shade((p, _, uv) => (1 - 0.3 * smooth(0.04, 0.08, uv[1] - seed * 0.21)) * mix(0.72, 1, smooth(0.12, 0.3, p[1])));
  if (lap <= 0) return face;
  const lip = surface((z, v) => mix3(skin.at(z, g0, -0.002), f(z, 0), clamp01(v)), 1, 1, { us: zs, vs: [0, 1], face: [0.3, -1, 0], uv: (z, v) => [z + seed, v * 0.01] });
  return face.merge(lip.shade(0.45));
}

function planking(b: Builder) {
  const zs = along(b.pick(30, 16, 9));
  if (b.lo) {
    b.pair(PLANKED, skin.mesh(1, 1, { us: zs, vs: [0, 0.25, 0.5, 0.7, 0.86], uv: (z, g) => [z, g * 0.8] }));
    b.pair(PAINT, skin.mesh(1, 1, { us: zs, vs: [0.86, 1] }));
  } else {
    const N = b.hi ? 9 : 5, tones = [TEAK, TEAK_B, TEAK_C, TEAK_B];
    for (let i = 0; i < N; i++) {
      const g0 = (i / N) * 0.86, g1 = ((i + 1) / N) * 0.86;
      b.pair(tones[i % 4], strake(zs, g0, g1, i ? 0.012 : 0, i + 1, b.hi && i > 2));
    }
    // Painted sheer strake.
    b.pair(PAINT, strake(zs, 0.86, 1, 0.008, 9, false));
  }
  // Rubbing strake, capping rail and stem.
  const rail = (g: number, l: number) => zs.map((z) => skin.at(z, g, l));
  const sec = (w: number, h: number): V2[] => (b.hi ? [[-w, -h], [w * 0.6, -h], [w, -h * 0.4], [w, h * 0.4], [w * 0.6, h], [-w, h]] : [[-w, -h], [w, -h], [w, h], [-w, h]]);
  if (!b.lo) b.pair(PAINT, sweep(rail(0.865, 0.008), 0, 0, { profile: sec(0.014, 0.016), up: [0, 1, 0] }));
  b.pair(DARK_WOOD, sweep(rail(1, 0.002), 0, 0, { profile: sec(0.022, 0.012), up: [0, 1, 0] }).mapUv((_, uv) => [uv[1], uv[0]]));
  if (b.hi) b.pair(CREAM, skin.mesh(1, 1, { us: zs, vs: [0.925, 0.94], lift: 0.0055 }), FINE);

  // Close the bow and carry a stem timber down under the forefoot.
  const ring = linspace(0, 1, 6).map((g) => hull(BOW, g));
  b.add(DARK_WOOD, poly([...ring, ...ring.slice(1).reverse().map(([x, y, z]) => [-x, y, z] as P3)], [0, 0, -1]));
  const top = H.sheer(BOW) + 0.045, keel = H.keel(BOW);
  const stem = path([[0, top, BOW - 0.03], [0, top - 0.12, BOW - 0.018], [0, keel + 0.06, BOW - 0.012], ...[-0.98, -0.92, -0.84, -0.72].map((z) => [0, H.keel(z) - 0.01, z - 0.012] as P3)], b.pick(16, 7, 4));
  b.add(DARK_WOOD, sweep(stem, 0, 0, { profile: ellipseProfile(0.032, 0.03, 12, 3), up: [0, -0.5, -1] }).mapUv((_, uv) => [uv[1], uv[0]]));
  if (b.hi) {
    // Brass stem band along the leading face.
    const band = stem.slice(1, 13).map((p, i) => { const a = stem[i], c = stem[i + 2], dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dy, dz); return [0, p[1] - (dz / l) * 0.03, p[2] + (dy / l) * 0.03] as P3; });
    b.add(BRASS, sweep(band, 0, 0, { profile: ellipseProfile(0.013, 0.004, 6), up: [0, -0.5, -1] }), FINE);
  }
}

// ---------------- deck and cockpit ----------------
const C0 = -0.5, C1 = 0.47, FLOOR = 0.15;
const openX = curve([[C0, 0], [-0.49, 0.15], [-0.46, 0.26], [-0.41, 0.31], [-0.365, 0.33], [0, 0.345], [0.37, 0.335], [0.43, 0.3], [0.46, 0.22], [C1, 0]], { monotone: true });
const edge = (z: number) => (z > C0 && z < C1 ? openX(z) : 0);

function deck(b: Builder) {
  const extra = b.lo ? [C0, -0.42, 0.4, C1] : [C0, -0.495, -0.485, -0.46, -0.41, -0.365, 0.37, 0.43, 0.45, 0.46, C1];
  const zs = [...along(b.pick(26, 14, 8)), ...extra].sort((p, q) => p - q).filter((z, i, a) => i === 0 || z - a[i - 1] > 0.002);
  const K = b.pick([0, 0.2, 0.4, 0.6, 0.8, 1], [0, 0.35, 0.7, 1], [0, 0.5, 1]);
  const rows = zs.map((z) => K.map((k) => deckAt(mix(edge(z), hull(z, 1)[0], k), z)));
  const d = new Geo().merge(...panels(rows, { closed: false, face: [0, 1, 0] })).mapUv((p) => [p[2], p[0] + 0.045]);
  // Painted boards: the plank pattern keeps its seams under the livery colour.
  b.pair({ base: 'planks', slot: 'secondary', color: '#ffffff', roughness: 0.5, clearcoat: 0.35 }, d);

  const cz = zs.filter((z) => z >= C0 - 1e-6 && z <= C1 + 1e-6);
  const liner = panels(cz.map((z) => {
    const e = edge(z), y = deckY(e, z), fw = smooth(-0.28, -0.4, z), bk = smooth(0.36, C1, z) * 0.03;
    const x = mix(e, 0.24, fw), fz = mix(z + bk, -0.81, fw), rz = mix(z + bk, Math.min(z, -0.48), fw);
    return [[e, y, z], [x, mix(0.4, 0.44, fw), rz], [x, mix(0.28, 0.44, fw), mix(z + bk, -0.81, fw * fw)], [x, FLOOR, fz], [0, FLOOR, fz]] as P3[];
  }), { closed: false, crease: [3], face: [-1, 0.4, 0] });
  b.pair({ base: 'planks', color: '#7a4c2c', roughness: 0.6, clearcoat: 0.2 }, new Geo().merge(...liner).mapUv((p) => [p[2], p[1] + p[0]]).shade((p) => 0.5 + 0.5 * smooth(FLOOR, 0.5, p[1])));
  // Raised coaming.
  if (!b.lo) {
    const r = cz.map((z) => deckAt(edge(z), z, -0.006 * smooth(-0.52, -0.45, z)));
    const loop = [...r, ...r.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z] as P3)];
    b.add(TEAK_C, sweep(loop, 0, 0, { profile: b.hi ? [[-0.012, -0.015], [0.012, -0.015], [0.012, 0.01], [0.006, 0.016], [-0.006, 0.016], [-0.012, 0.01]] : [[-0.012, -0.01], [0.012, -0.01], [0.008, 0.016], [-0.008, 0.016]], closed: true, up: () => [0, 1, 0] }).mapUv((_, uv) => [uv[1], uv[0]]));
  }
}

// ---------------- fittings ----------------
/** Brass horn cleat lying along z. */
function cleat(b: Builder, at: P3) {
  if (!b.hi) return;
  const [x, y, z] = at;
  b.add(BRASS, box(0.022, 0.008, 0.06, 0.003, 1).move(x, y + 0.003, z), FINE);
  b.add(BRASS, box(0.012, 0.02, 0.03, 0, 1).move(x, y + 0.015, z), FINE);
  b.add(BRASS, lathe([[0, -0.055], [0.005, -0.05], [0.008, -0.015], [0.008, 0.015], [0.005, 0.05], [0, 0.055]], 8).rot(Math.PI / 2).move(x, y + 0.028, z), FINE);
}
/** Flat coil of rope. */
function coil(b: Builder, at: P3, r: number) {
  if (b.lo) return;
  const turns = b.hi ? 3.5 : 2, n = Math.round(turns * b.pick(12, 8, 6)), pts: P3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = t * turns * Math.PI * 2, q = mix(r * 0.35, r, t);
    const x = at[0] + Math.cos(a) * q, z = at[2] + Math.sin(a) * q;
    pts.push([x, deckY(x, z) + 0.011 + (t < 0.3 ? 0.008 : 0), z]);
  }
  b.add('rope', tube(pts, 0.011, 6), { noOcclude: true });
}
/** Rope fender hung from the rail. */
function fender(b: Builder, z: number) {
  if (b.lo) return;
  const top = skin.at(z, 1, 0.02), mid = skin.at(z, 0.72, 0.05);
  b.pair('rope', lathe([[0, -0.09], [0.025, -0.08], [0.04, -0.04], [0.042, 0.03], [0.028, 0.075], [0, 0.09]], 12, { crease: 80 }).scaleUv(2).move(mid));
  if (b.hi) b.pair('rope', tube([top, [mid[0], mid[1] + 0.13, z], [mid[0], mid[1] + 0.08, z]], 0.006, 5, { caps: false }), FINE);
}

const LAMP: P3 = (() => { const p = skin.at(-0.93, 0.7, 0.012); return [p[0], p[1], p[2]]; })();
function bow(b: Builder) {
  // Brass lamps on brackets either side of the stem.
  for (const s of [-1, 1]) {
    const at: P3 = [LAMP[0] * s, LAMP[1], LAMP[2] - 0.02];
    headlamp(b, at, [0.25 * s, 0, -1], { radius: 0.045, bezel: BRASS, housing: BRASS, depth: 0.07 });
  }
  coil(b, deckAt(-0.13, -0.7), 0.1);
  for (const s of [-1, 1]) cleat(b, deckAt(s * 0.27, -0.78));
  // Foredeck hatch.
  const hz = -0.86;
  const hatch = surface((u, v) => deckAt(mix(-0.12, 0.12, u), mix(hz - 0.06, hz + 0.05, v), 0.012), 4, 2, { face: [0, 1, 0], uv: (_, __, p) => [p[0], p[2]] });
  if (!b.lo) {
    b.add(PLANKED, hatch);
    const rim = [[-0.12, hz - 0.06], [0.12, hz - 0.06], [0.12, hz + 0.05], [-0.12, hz + 0.05]].map(([x, z]) => deckAt(x, z, 0.008));
    b.add(DARK_WOOD, tube(rim, 0.012, 6, { closed: true }), { noOcclude: true });
  }
}

const TAIL_Y = 0.43, TAIL_X = 0.325;
/** Caged brass stern lantern facing aft. */
function lantern(b: Builder, x: number, y: number, z: number) {
  const r = 0.036, put = (g: Geo) => g.rot(Math.PI / 2).move(x, y, z);
  if (b.lo) { b.add('tailLens', put(disc(r, 8))); return; }
  b.add(BRASS, put(lathe([[0, -0.03], [r * 1.25, -0.03], [r * 1.25, -0.012], [r * 1.05, -0.006], [r, 0]], 18)));
  b.add({ base: 'tailLens', glow: 1.3 }, put(disc(r, 18, { rings: 2, dome: 0.018 })));
  if (!b.hi) return;
  for (const d of [-0.016, 0.016]) {
    const w = Math.sqrt(r * r - d * d);
    b.add(BRASS, tube(linspace(-1, 1, 6).map((k) => [x + k * w, y + d, z + 0.006 + 0.018 * (1 - ((k * w) ** 2 + d * d) / (r * r))] as P3), 0.003, 4, { caps: false }), FINE);
  }
}

function transom(b: Builder) {
  const N = b.pick(12, 6, 4);
  const right = linspace(0, 1, N).map((g) => hull(STERN, g));
  const top = linspace(1, 0, N).slice(1).map((k) => deckAt(right[N][0] * k, STERN));
  const half = [...right, ...top];
  const ring = [...half, ...half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z] as P3)];
  b.add(PLANKED, poly(ring, [0, 0, 1], (p) => [p[0], p[1]]));
  if (!b.lo) {
    b.add(DARK_WOOD, tube(linspace(-1, 1, 10).map((k) => deckAt(right[N][0] * k, STERN, 0.004)), 0.015, 6));
    // Painted name board across the transom.
    b.add(PAINT, extrude(fillet([[-0.36, 0.38], [0.36, 0.38], [0.38, 0.478], [-0.38, 0.478]], 0.015, 2, true) as [number, number][], 0.012, { bevel: b.hi ? 0.004 : 0, steps: 1 }).move(0, 0, STERN - 0.002));
  }
  const zb = STERN + 0.012;
  for (const s of [-1, 1]) lantern(b, s * TAIL_X, TAIL_Y, zb + 0.028);
  decal(b, 'badge', poly([[-0.2, 0.38, zb], [0.2, 0.38, zb], [0.2, 0.48, zb], [-0.2, 0.48, zb]], [0, 0, 1]), [0, TAIL_Y, zb], [0, 0, 1], 0.075);
  // Transom-hung rudder on brass pintles.
  const blade = fillet([[0.012, 0.37], [0.05, 0.37], [0.058, 0.3], [0.1, 0.25], [0.1, 0.15], [0.06, 0.13], [0.012, 0.15]], [0.005, 0.01, 0.02, 0.03, 0.03, 0.02, 0.01], 2, true) as [number, number][];
  b.add(DARK_WOOD, slab(blade, -0.016, 0.016, { bevel: 0.006, steps: 1 }).move(0, 0, STERN).mapUv((p) => [p[1], p[2]]), NEAR);
  if (b.hi) for (const y of [0.25, 0.33]) b.add(BRASS, box(0.04, 0.018, 0.06, 0.004, 1).move(0, y, STERN + 0.028), FINE);
}

/** Single dry exhaust stack on the starboard quarter, elbowed aft under a rain flap. */
const SX = 0.215, SZ = STERN + 0.05, EXH: V3 = [SX, 0.84, SZ + 0.065];
function stack(b: Builder) {
  const r = 0.03;
  const run = path([[SX, 0.29, STERN - 0.02], [SX, 0.295, SZ - 0.012], [SX, 0.34, SZ], [SX, 0.6, SZ], [SX, 0.78, SZ], [SX, 0.83, SZ + 0.015], [SX, EXH[1], EXH[2]]], b.pick(22, 10, 6));
  b.add('heatTint', tube(run, r, 14, { caps: b.lo }).mapUv((p, uv) => [uv[0], 1 - 0.75 * smooth(0.6, 0.84, p[1])]));
  if (b.lo) return;
  // Bolted flange through the transom.
  b.add('castMetal', lathe([[0.056, -0.005], [0.056, 0.008], [0.048, 0.014], [r, 0.016]], 16).rot(Math.PI / 2).move(SX, 0.29, STERN));
  if (b.hi) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; bolt(b, [SX + Math.cos(a) * 0.045, 0.29 + Math.sin(a) * 0.045, STERN + 0.013], [0, 0, 1], 0.006, BRASS); }
  // Perforated heat shield between brass bands.
  b.add({ base: 'perforated', color: '#b0a698' }, lathe([[0.046, 0.4], [0.046, 0.7]], 16).move(SX, 0, SZ));
  for (const y of [0.4, 0.7]) b.add(BRASS, lathe(b.hi ? [[r, y - 0.014], [0.05, y - 0.012], [0.05, y + 0.012], [r, y + 0.014]] : [[0.05, y - 0.012], [0.05, y + 0.012]], 16).move(SX, 0, SZ));
  // Stay back to the locker.
  b.add('castMetal', box(0.02, 0.025, 0.06, 0).move(SX, 0.55, STERN + 0.005));
  // Open mouth and a hinged rain flap.
  const [x, y, z] = EXH;
  b.add('heatTint', lathe([[r, -0.012], [r + 0.005, -0.004], [r + 0.004, 0.002], [r - 0.004, 0.002]], 16).mapUv((_, uv) => [uv[0], 0.05]).rot(Math.PI / 2).move(x, y, z));
  b.add('castMetal', lathe([[r - 0.004, 0.002], [r - 0.004, -0.03]], 16).rot(Math.PI / 2).move(x, y, z).shade(0.3));
  b.add('boostGlow', disc(r - 0.003, 16).rot(Math.PI / 2).move(x, y, z - 0.004));
  b.add('castMetal', lathe([[0, 0], [r + 0.008, 0], [r + 0.008, 0.005], [0, 0.005]], 16).move(0, 0, r + 0.008).rot(-0.6).move(x, y + r + 0.004, z - 0.002));
  if (b.hi) b.add(BRASS, tube([[x - 0.014, y + r + 0.004, z - 0.002], [x + 0.014, y + r + 0.004, z - 0.002]], 0.006, 6), FINE);
}

/** Short stern locker with a lashed canvas cover, one each side of the tail channel. */
const LK = { x0: 0.18, x1: 0.415, z0: 0.75, z1: 0.965, y0: 0.46, y1: 0.67 };
function lockers(b: Builder) {
  const { x0, x1, z0, z1, y0, y1 } = LK, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  b.pair(PLANKED, box(w, y1 - y0, d, b.hi ? 0.012 : 0, 1).move(cx, (y0 + y1) / 2, cz));
  b.pair(DARK_WOOD, box(w + 0.012, 0.025, d + 0.012, b.hi ? 0.005 : 0, 1).move(cx, y1 - 0.1, cz), NEAR);
  // Canvas stretched over an arched frame. k runs -1..1 across; the outer fifth hangs as a skirt.
  const ties = [z0 + 0.045, z1 - 0.045];
  const cover = (k: number, z: number, grow = 0): P3 => {
    const a = Math.abs(k), s = Math.sign(k), hw = w / 2 + 0.014 + grow;
    const pinch = ties.reduce((m, t) => Math.max(m, Math.exp(-(((z - t) / 0.018) ** 2))), 0);
    const sag = 0.007 * Math.exp(-(((z - cz) / 0.04) ** 2)) + 0.004 * pinch;
    const end = smooth(d / 2 - 0.03, d / 2 + 0.016, Math.abs(z - cz));
    const q = Math.min(1, a / 0.8), drop = clamp01((a - 0.8) / 0.2);
    const arch = 0.058 * Math.sqrt(Math.max(0, 1 - q ** 3)) - sag * (1 - q * q) - 0.02 * end;
    const fold = 0.003 * Math.sin(z * 110) * drop;
    return [cx + s * (hw * Math.sin(q * Math.PI * 0.5) + fold), y1 + arch + grow - drop * 0.06, z];
  };
  const zs = linspace(z0 - 0.016, z1 + 0.016, b.pick(9, 4, 2));
  const ks = b.pick([-1, -0.9, ...linspace(-0.8, 0.8, 12), 0.9, 1], [-1, ...linspace(-0.8, 0.8, 6), 1], [-1, -0.8, -0.5, 0, 0.5, 0.8, 1]);
  b.pair(CANVAS, surface((z, k) => cover(k, z), 1, 1, { us: zs, vs: ks, face: [0, 1, 0], uv: (z, k) => [z, k * 0.18] }));
  for (const z of [zs[0], zs[zs.length - 1]]) b.pair(CANVAS, poly(ks.map((k) => cover(k, z)), [0, 0, Math.sign(z - cz)]).shade(0.85));
  if (b.hi) {
    for (const z of ties) b.pair('rope', tube(ks.map((k) => cover(k, z, 0.005)), 0.007, 5, { caps: false }), { noOcclude: true });
    b.pair(BRASS, box(0.01, 0.035, 0.05, 0.003, 1).move(x0 - 0.004, y1 - 0.075, cz), FINE);
    b.add(BRASS, box(0.06, 0.02, 0.01, 0).move(-cx, y1 - 0.075, z1 + 0.004), FINE);
  }
}

function body(b: Builder) {
  planking(b); deck(b); bow(b); transom(b); stack(b); lockers(b);
  fender(b, -0.27); fender(b, 0.27);
  for (const s of [-1, 1]) cleat(b, deckAt(s * 0.43, 0.6));
  const pr = projector(skin.mesh(30, 8, { lift: 0.012 }).both(), surface((u, v) => { const z = mix(-0.8, -0.5, v); return deckAt(mix(-0.3, 0.3, u), z); }, 6, 6, { face: [0, 1, 0] }));
  for (const s of [-1, 1]) decal(b, 'roundel', pr, [s * 0.55, 0.33, 0], [s, -0.1, 0], 0.19);
  decal(b, 'roundel', pr, [0.14, 0.55, -0.66], [0, 1, -0.3], 0.17, { up: [0, 0, 1] });
}

const LIFT_F = deckAt(0.36, -0.6, 0.01), LIFT_R = deckAt(0.42, 0.36, 0.01);
export const tongkang: KartSpec = {
  id: 'tongkang',
  body,
  wheels: { style: 'classic', radius: 0.25, rearRadius: 0.265, width: 0.23, rearWidth: 0.27, track: 0.635, rearTrack: 0.62, rim: 0.64, face: { base: 'secondary', roughness: 0.4 }, lip: { base: 'brass', color: '#a88a52', roughness: 0.36 }, nut: BRASS, maxSteer: 0.3 },
  anchors: { headlights: both(LAMP), taillights: both([TAIL_X, TAIL_Y, STERN + 0.04]), exhausts: [EXH], liftPoints: [...both(LIFT_F), ...both(LIFT_R)] },
  headlamps: false, tailbar: false, exhausts: false, liftPoints: BRASS,
  seat: { back: 'notched', height: 0.7, mat: { base: 'leather', color: '#8a6446' }, shell: DARK_WOOD },
  steering: { rim: DARK_WOOD, spokes: BRASS, marker: 'secondary' },
  suspension: { inner: 0.36, rearInner: 0.36, spread: 0.1, spring: 'secondary' },
  undertray: { y: 0.09, halfWidth: 0.36, front: -0.8, rear: 0.8, noseWidth: 0.18, tailWidth: 0.25 },
  glider: { mount: [0.3, deckY(0.3, 0.62) + 0.012, 0.62], podLength: 0.19, pod: PAINT, fairing: DARK_WOOD, sail: { base: 'sail', slot: 'secondary' } },
  foils: { accent: CREAM, mat: PAINT, reach: 0.3 },
  grime: 0.2,
};
