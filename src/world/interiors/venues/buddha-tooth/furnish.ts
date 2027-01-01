import { Rng } from '../../../../core/rng';
import { R } from './atlas';
import type { B } from './ctx';
import { bbox, cbox, drape, M, orb, P, panel, petal, pillow, pipe, S, type G } from './geo';
import { ART, GILT, LAMP, strip } from './hall';
import * as L from './layout';

const CLOTH = S(0x74201c, 0.7, P.cloth), OCHRE = S(0xc09c50, 0.85, P.cloth), MAGENTA = S(0xa02c78, 0.65, P.cloth);

/** Table with pleated skirt, centred, front toward +Z. */
function skirted(g: G, w: number, h: number, dp: number, cloth = CLOTH) {
  g.use(cloth);
  drape(g, -w / 2, w / 2, 0.02, h, dp / 2);
  g.at(0, 0, 0, Math.PI, () => drape(g, -w / 2, w / 2, 0.02, h, dp / 2));
  for (const s of [-1, 1]) g.at(0, 0, 0, (s * Math.PI) / 2, () => drape(g, -dp / 2, dp / 2, 0.02, h, w / 2));
  pillow(g, 0, h - 0.04, 0, w + 0.06, 0.06, dp + 0.06, 0.005, 16);
}

function cushion(g: G, w = 0.55, h = 0.14) {
  pillow(g.use(OCHRE), 0, 0, 0, w, h, w, 0.025, 16);
  const k = w * 0.36, y = h + 0.024;
  g.use(S(0xffffff, 0.85, P.atlas)).quad([-k, y, k], [k, y, k], [k, y, -k], [-k, y, -k], R('cushion'));
}

function bloom(g: G, x: number, y: number, z: number, r: number, col: number, rng: Rng, n = 6) {
  g.push(x, y, z, rng.next() * 6, rng.range(-0.3, 0.3));
  g.use(S(col, 0.6, P.leaf));
  for (let i = 0; i < n; i++) petal(g, (i / n) * Math.PI * 2, r * 0.15, 0, r, r * 0.45, r * 0.6, 0.4, 2, 2);
  orb(g, 0, r * 0.3, 0, r * 0.4, r * 0.35, r * 0.4, 6, 3);
  g.pop();
}

export function bouquet(g: G, rng: Rng, cols: number[], s = 1) {
  g.push(0, 0, 0, 0, 0, 0, s);
  g.use(S(0xd8d4c8, 0.25, P.plain)).lathe(0, 0, 0, [[0.08, 0], [0.13, 0.12], [0.07, 0.28], [0.1, 0.34]], 10, true);
  g.use(M.blue).lathe(0, 0, 0, [[0.132, 0.1], [0.128, 0.15]], 10);
  orb(g.use(S(0x3a5a30, 0.7, P.grain)), 0, 0.46, 0, 0.15, 0.11, 0.15, 10, 6);
  for (let i = 0; i < 26; i++) {
    const t = i / 26, a = i * 2.4, e = Math.acos(1 - t * 1.2), r = 0.2 + rng.next() * 0.06;
    const x = Math.cos(a) * Math.sin(e) * r, z = Math.sin(a) * Math.sin(e) * r, y = 0.46 + Math.cos(e) * r * 0.85;
    g.push(x, y, z, -a, 0, -e * 0.8);
    bloom(g, 0, 0, 0, 0.075 + rng.next() * 0.03, cols[i % cols.length], rng);
    g.pop();
  }
  g.use(S(0x35582c, 0.5, P.leaf));
  for (let i = 0; i < 12; i++) petal(g, i * 0.52, 0.08, 0.34, 0.32, 0.4 + (i % 2) * 0.05, 0.05, 0.3, 2, 2);
  g.pop();
}

/** Dendrobium orchids: arching sprays of small blooms from a pot. */
function orchid(g: G, rng: Rng, col: number, s = 1) {
  g.push(0, 0, 0, 0, 0, 0, s);
  g.use(S(0x2a2624, 0.4, P.plain)).lathe(0, 0, 0, [[0.07, 0], [0.1, 0.14], [0, 0.13]], 10);
  g.use(S(0x3a5a30, 0.5, P.leaf));
  for (let i = 0; i < 7; i++) petal(g, i * 0.9, 0.03, 0.13, 0.2, 0.3, 0.04, 0.3, 2, 2);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.26 + rng.next() * 0.5, ca = Math.cos(a), sa = Math.sin(a), H = rng.range(0.5, 0.7);
    const at = (t: number) => [ca * (0.03 + 0.24 * t * t), 0.13 + H * Math.sin(t * 1.9), sa * (0.03 + 0.24 * t * t)];
    pipe(g.use(S(0x3a4a2a, 0.6, P.plain)), [0, 0.3, 0.6, 0.8, 1].map((t) => [...at(t), 0.006]), 3);
    for (let i = 0; i < 6; i++) {
      const p = at(0.55 + i * 0.09), o = i % 2 ? 0.03 : -0.03;
      g.push(p[0] - sa * o, p[1], p[2] + ca * o, -a, 0, -1.2);
      bloom(g, 0, 0, 0, 0.05, col, rng, 4);
      g.pop();
    }
  }
  g.pop();
}

function fruit(g: G, x: number, y: number, z: number, col: number, rng?: Rng) {
  g.use(S(0xc8c4b8, 0.2, P.plain, 0.3)).lathe(x, y, z, [[0.08, 0], [0.03, 0.05], [0.03, 0.12], [0.16, 0.16], [0, 0.15]], 10);
  for (let l = 0; l < 3; l++) { const n = [6, 3, 1][l], r = [0.085, 0.048, 0][l]; for (let i = 0; i < n; i++) {
    const k = rng ? rng.range(0.85, 1.1) : 1, q = 0.046 * (0.6 + 0.4 * k);
    orb(g.use(S(col, 0.35, P.grain)).tint(col, k), x + Math.cos((i / n) * 6.28 + l) * r, y + 0.2 + l * 0.068, z + Math.sin((i / n) * 6.28 + l) * r, q, q * 0.92, q, 9, 6);
  } }
}

/** Stack of boxed offerings. */
function stack(g: G, x: number, y: number, z: number, rng: Rng) {
  let h = 0;
  for (let i = 0; i < 3; i++) { const t = rng.range(0.05, 0.09); g.at(x + rng.range(-0.02, 0.02), y + h, z, rng.range(-0.2, 0.2), () => { g.use(S(rng.pick([0x8a2a22, 0xb89448, 0xc8b8a0, 0x7a4a30]), 0.6, P.grain)); cbox(g, 0, 0, 0, 0.24 - i * 0.03, t, 0.18 - i * 0.02, 0.006); }); h += t; }
}

/** Sign on a steel stand. */
function signStand(g: G) {
  g.use(M.steel).cyl(0, 0, 0, 0.16, 0.03, 12).tube([0, 0, 0], [0, 1.1, 0], 0.015, 6);
  g.push(0, 1.15, 0, 0, -0.5, 0, 0.75);
  g.use(M.dark).box(-0.27, -0.14, -0.02, 0.27, 0.14, 0);
  g.use(ART); panel(g, R('sign'), -0.25, -0.12, 0.5, 0.24, 0.005);
  g.pop();
}

function stanchion(g: G) { g.use(M.steel).cyl(0, 0, 0, 0.15, 0.03, 12).tube([0, 0, 0], [0, 0.95, 0], 0.025, 8).cyl(0, 0.9, 0, 0.035, 0.08, 8); }

function chair(g: G) {
  g.use(M.dark);
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) cbox(g, x, 0, z, 0.04, z > 0 ? 0.9 : 0.45, 0.04, 0.005, 0);
  cbox(g, 0, 0.43, 0, 0.46, 0.04, 0.46, 0.01, 3); cbox(g, 0, 0.7, 0.2, 0.42, 0.18, 0.03, 0.005, 3);
  pillow(g.use(S(0x8a6a48, 0.8, P.cloth)), 0, 0.47, 0, 0.4, 0.04, 0.4, 0.01, 12);
}

function censer(g: G, s = 1) {
  g.push(0, 0, 0, 0, 0, 0, s).use(M.bronze);
  for (let i = 0; i < 3; i++) g.cyl(Math.cos(i * 2.09) * 0.12, 0, Math.sin(i * 2.09) * 0.12, 0.025, 0.12, 6);
  g.lathe(0, 0.08, 0, [[0, 0], [0.16, 0.04], [0.2, 0.14], [0.17, 0.22], [0.2, 0.25], [0.16, 0.25]], 14, true);
  g.use(S(0x9a9080, 1, P.grain)).lathe(0, 0.3, 0, [[0.16, 0], [0, 0]], 12);
  g.use(M.bronze);
  for (const k of [-1, 1]) pipe(g, [[k * 0.17, 0.3, 0, 0.015], [k * 0.22, 0.4, 0, 0.015], [k * 0.17, 0.45, 0, 0.015], [k * 0.15, 0.33, 0, 0.015]], 4);
  g.pop();
}

export function* furnish(b: B): Generator<void> {
  const { a, d } = b, rng = new Rng('bt-furnish'), { ROWS, TABLE, OFFER } = L;
  const jit = (k: number) => rng.range(-k, k);
  // prayer benches and cushions
  const w = ROWS.x1 - ROWS.x0;
  const bench = b.group('benches', (g) => {
    skirted(g, w, 0.5, 0.4);
    g.use(S(0xa88a48, 0.7, P.cloth)).box(-w / 2 - 0.035, 0.44, -0.235, w / 2 + 0.035, 0.47, 0.235, 'yY');
  }, true);
  const book = b.group('books', (g) => {
    g.use(S(0x5a1a16, 0.8, P.cloth)).cube(0, 0, 0, 0.36, 0.025, 0.24, 'yY');
    g.use(ART).quad([-0.18, 0.025, 0.12], [0.18, 0.025, 0.12], [0.18, 0.025, -0.12], [-0.18, 0.025, -0.12], R('book'));
  });
  const pile = b.group('piles', (g) => { for (let i = 0; i < 3; i++) g.at(i * 0.01, i * 0.03, 0, i * 0.12, () => g.use(S(i % 2 ? 0xc8b8a0 : 0xa86a58, 0.8, P.grain)).cube(0, 0, 0, 0.26, 0.03, 0.18, 'y')); });
  const bag = b.group('bags', (g) => { pillow(g.use(S(0x3a3430, 0.8, P.cloth)), 0, 0, 0, 0.34, 0.24, 0.18, 0.03, 12); pipe(g, [[-0.08, 0.24, 0, 0.01], [0, 0.34, 0, 0.01], [0.08, 0.24, 0, 0.01]], 3); });
  const cush = b.group('cushions', (g) => cushion(g, 0.6, 0.13));
  const shade = (x: number, z: number, r: number, k = 0.55) => b.occ.push({ x0: x - r, z0: z - r, x1: x + r, z1: z + r, k });
  for (let r = 0; r < ROWS.n; r++) for (const s of [-1, 1]) {
    const z = ROWS.z0 + r * ROWS.step, x = (s * (ROWS.x0 + ROWS.x1)) / 2;
    bench(x + jit(0.03), 0, z + jit(0.02), jit(0.006));
    b.solid(x - w / 2, z - 0.2, x + w / 2, z + 0.2, 0.75);
    for (let i = 0; i < ROWS.seats; i++) {
      const cx = L.seatX(s, i) + jit(0.04), cz = z + 0.72 + jit(0.04);
      cush(cx, 0, cz, jit(0.08)); shade(cx, cz, 0.28);
      const q = rng.next();
      if (q < 0.5) book(cx + jit(0.05), 0.52, z + jit(0.03), jit(0.2));
      else if (q < 0.75) pile(cx + jit(0.08), 0.52, z, jit(0.4));
      if (rng.chance(0.1)) { bag(cx + 0.42, 0, cz + 0.2, rng.next() * 3); shade(cx + 0.42, cz + 0.2, 0.12); }
    }
  }
  // bowing cushions on the axis
  const big = b.group('bowing', (g) => cushion(g, 0.7, 0.2));
  for (let i = -1; i <= 1; i++) { big(i * 0.75, 0, 7.6, jit(0.03)); shade(i * 0.75, 7.6, 0.33); }
  const orch = b.group('orchids', (g) => orchid(g, rng, 0x9a3a88));
  const white = b.group('orchids2', (g) => orchid(g, rng, 0xe8e4dc));
  yield;

  // altar table
  const tz = (TABLE.z0 + TABLE.z1) / 2, th = 0.9;
  b.solid(-TABLE.x, TABLE.z0, TABLE.x, TABLE.z1, 0.8);
  a.use(M.redDeep); bbox(a, -TABLE.x, 0, TABLE.z0, TABLE.x, th - 0.08, TABLE.z1, 0.02); bbox(a, -TABLE.x - 0.08, th - 0.08, TABLE.z0 - 0.06, TABLE.x + 0.08, th, TABLE.z1 + 0.06, 0.02, 3);
  a.use(GILT); strip(a, 'altar', -TABLE.x + 0.1, TABLE.x - 0.1, 0.15, 0.58, 5.1, TABLE.z1 + 0.01);
  a.use(M.gold).box(-TABLE.x, th - 0.14, TABLE.z1, TABLE.x, th - 0.1, TABLE.z1 + 0.02, 'z');
  d.at(0, th, tz + 0.2, 0, () => censer(d, 1.1));
  for (const s of [-1, 1]) {
    d.at(s * 1.15, th, tz - 0.2, 0, () => bouquet(d, rng, [0xd8d4cc, 0x7a84b0, 0xc8bcd0], 1.0));
    yield;
    fruit(d, s * 0.6, th, tz + 0.15, s < 0 ? 0xc87830 : 0x98342a, rng);
    fruit(d, s * 1.05, th, tz + 0.3, 0x8a9a50, rng);
    stack(d, s * 0.8, th, tz - 0.35, rng);
    d.use(M.gold).lathe(s * 0.45, th, tz - 0.3, [[0.08, 0], [0.02, 0.08], [0.02, 0.3], [0.06, 0.33]], 8);
    d.use(S(0x982a22, 0.5)).cyl(s * 0.45, th + 0.33, tz - 0.3, 0.03, 0.25, 8);
    orb(d.use(LAMP), s * 0.45, th + 0.62, tz - 0.3, 0.015, 0.035, 0.015, 6, 3);
  }
  yield;
  for (let i = -3; i <= 3; i++) if (i) d.use(M.gold).lathe(i * 0.16, th, TABLE.z1 - 0.12, [[0.03, 0], [0.05, 0.05], [0, 0.04]], 8);

  // central offering table in the aisle, with a lectern and kneeler before it
  const oz = (OFFER.z0 + OFFER.z1) / 2, oh = 0.8;
  b.solid(-OFFER.x, OFFER.z0, OFFER.x, OFFER.z1, 0.8);
  a.at(0, 0, oz, 0, () => skirted(a, OFFER.x * 2, oh, OFFER.z1 - OFFER.z0, MAGENTA));
  d.at(0, oh + 0.02, oz - 0.2, 0, () => censer(d, 1.2));
  for (const s of [-1, 1]) {
    orch(s * 0.45, oh + 0.02, OFFER.z0 + 0.25, s, 1.1); orch(s * 0.48, oh + 0.02, oz, s * 2, 0.9);
    fruit(d, s * 0.42, oh + 0.02, OFFER.z1 - 0.3, s < 0 ? 0xc8a040 : 0x98342a, rng);
    stack(d, s * 0.25, oh + 0.02, OFFER.z0 + 0.2, rng);
  }
  fruit(d, 0, oh + 0.02, OFFER.z1 - 0.25, 0x8a9a50, rng);
  const lz = OFFER.z1 + 0.6;
  b.solid(-0.4, lz - 0.2, 0.4, lz + 0.2, 0.6);
  a.use(M.redDeep); for (const [x, z] of [[-0.35, -0.15], [0.35, -0.15], [-0.35, 0.15], [0.35, 0.15]]) cbox(a, x, 0, lz + z, 0.06, 0.7, 0.06, 0.01, 0);
  bbox(a, -0.42, 0.7, lz - 0.22, 0.42, 0.76, lz + 0.22, 0.015, 3);
  a.use(OCHRE); drape(a, -0.36, 0.36, 0.3, 0.7, lz + 0.23, 0.1, 0.01);
  book(0, 0.76, lz, 0.05);
  big(0, 0, lz + 0.75); shade(0, lz + 0.75, 0.33);
  d.at(-5.6, 0, 7.4, 0.3, () => chair(d)); b.post(-5.6, 7.4, 0.3);
  yield;

  for (const s of [-1, 1]) {
    // orchids on stands flanking the altar table, leaving the stage front in view
    b.post(s * 2.0, -11.6, 0.3);
    d.use(M.redDeep).lathe(s * 2.0, 0, -11.6, [[0.25, 0], [0.25, 0.06], [0.1, 0.15], [0.08, 0.8], [0.26, 0.9], [0.26, 0.95], [0, 0.95]], 12);
    white(s * 2.0, 0.95, -11.6, s, 1.4);
    orch(s * 4.3, L.DAIS.y, L.DAIS.z - 1.4, s, 1.6);
    // low offering stand beside the approach
    const x = s * 3.9, z = -11.7;
    b.solid(x - 0.7, z - 0.3, x + 0.7, z + 0.3);
    b.at(x, 0, z, 0, () => {
      skirted(a, 1.4, 0.6, 0.6, S(0x5a6a50, 0.75, P.cloth));
      fruit(d, -0.4, 0.62, 0, 0xc87830, rng); stack(d, 0.05, 0.62, 0.05, rng);
      d.at(0.42, 0.62, 0, 0, () => bouquet(d, rng, [0xc87a88, 0xe0d8cc, 0xd0a860], 0.7));
    });
    // rope line and sign near the entrance
    d.at(s * 5.0, 0, 10.9, Math.PI - s * 0.3, () => signStand(d)); b.post(s * 5.0, 10.9, 0.2);
    for (let i = 0; i < 3; i++) {
      const px = s * (5.6 + i * 1.1), pz = 10.4;
      d.at(px, 0, pz, 0, () => stanchion(d)); b.post(px, pz, 0.15);
      if (i) { d.use(S(0x7a1c1c, 0.8, P.cloth)).box(Math.min(px, px - s * 1.1), 0.88, pz - 0.005, Math.max(px, px - s * 1.1), 0.93, pz + 0.005); b.grid.box(px, pz - 0.05, px - s * 1.1, pz + 0.05); }
    }
    yield;
  }

  // vestibule: counter, shelves, benches and fittings
  b.solid(-8.2, 13.2, -7.4, 16.4);
  b.at(-7.8, 0, 14.8, Math.PI / 2, () => {
    a.use(M.redDeep); bbox(a, -1.6, 0, -0.4, 1.6, 1.0, 0.4, 0.02);
    a.use(GILT); strip(a, 'scroll', -1.5, 1.5, 0.2, 0.65, 2, 0.41);
    a.use(M.dark); bbox(a, -1.65, 1.0, -0.45, 1.65, 1.05, 0.45, 0.01, 3);
    stack(d, -1.0, 1.05, 0, rng); stack(d, 1.1, 1.05, 0.1, rng);
    d.use(M.black); cbox(d, 0.2, 1.05, -0.1, 0.45, 0.3, 0.04, 0.005, 3);
    for (let i = 0; i < 3; i++) {
      a.use(M.dark).box(-1.5, 1.4 + i * 0.5, -1.5, 1.5, 1.44 + i * 0.5, -1.2);
      for (let k = 0; k < 6; k++) { d.use(S(rng.pick([0x8a2a22, 0xb89448, 0xc8b8a0]), 0.6)); cbox(d, -1.25 + k * 0.5, 1.44 + i * 0.5, -1.35, 0.36, rng.range(0.15, 0.3), 0.22, 0.005); }
    }
  });
  orch(-7.8, 1.05, 15.3, 0, 1);
  for (const z of [13.6, 16.0]) { b.solid(8.5, z - 0.9, 9.0, z + 0.9); a.use(M.dark); bbox(a, 8.5, 0.4, z - 0.9, 9.0, 0.46, z + 0.9, 0.01, 3); for (const k of [-0.7, 0.7]) cbox(a, 8.75, 0, z + k, 0.4, 0.4, 0.06, 0.01, 0); }
  a.at(L.WX - 0.02, 0, 14.8, -Math.PI / 2, () => { a.use(ART); panel(a, R('mural'), -1.8, 1.3, 3.6, 1.2); });
  for (const s of [-1, 1]) {
    d.use(M.steel).cyl(s * 3.7, 0, 17.0, 0.18, 0.7, 12); d.use(M.black).cyl(s * 3.7, 0.7, 17.0, 0.16, 0.02, 12); b.post(s * 3.7, 17.0, 0.2);
    d.at(s * 3.6, 0, 13.0, s * 0.4, () => signStand(d)); b.post(s * 3.6, 13.0, 0.2);
    // air vents
    a.use(S(0x8a847a, 0.6, P.plain)).box(s * 4.5 - 0.4, L.VEST - 0.03, 14.6, s * 4.5 + 0.4, L.VEST, 15.4, 'Y');
    d.use(M.black); for (let i = -3; i <= 3; i++) d.box(s * 4.5 - 0.32, L.VEST - 0.04, 15 + i * 0.1 - 0.02, s * 4.5 + 0.32, L.VEST - 0.03, 15 + i * 0.1 + 0.02, 'Y');
    // corridor behind the altar
    a.at(s * 5.5, 0, L.ZB + 0.02, 0, () => { a.use(M.redDeep).box(-2.5, 0, 0, 2.5, 0.9, 0.02, 'zy'); a.use(GILT); strip(a, 'scroll', -2.2, 2.2, 1.3, 1.2, 2, 0.02); });
    a.at(s * 2.75, 0, L.ZC - 0.02, Math.PI, () => { a.use(ART); panel(a, R('sign'), -0.3, 1.5, 0.6, 0.28); });
  }
}
