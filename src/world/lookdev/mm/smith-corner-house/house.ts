import type { CornerLot } from '../../../../tracks/chinatown-sprint/facade';
import { SIGN, at, child, frame, mix, P, up, type F, type Mesh, type V } from '../../../../tracks/chinatown-sprint/kit';
import { rng, shopRoom, table } from '../../../../tracks/chinatown-sprint/props';

const WALL = 0xe6cc9c, TRIM = 0x8a3038, BAND = 0x6a2832, EAVE = 0x5a2430, ROOF = 0xc8683a, AWNING = 0x7a3038;
/** Shutters on the front, and in each bay along Smith Street from the corner. */
const FRONT = 0xe87c28, SIDE = [0xd8b02c, 0xd8b02c, 0x84365e, 0x3c5294, 0x84365e];
/** Height of an upper storey, and how far the corner stands forward of the earlier wall line. */
const FH = 4.0, FWD = 0.8;
/** Baked lamp light on the walls, the share left under the eaves, and the share carried as emission, which holds up at dusk. */
const FILL = 2.0, FALL = 0.6, GLOW = 0.06, ROOF_FILL = 1.5;
/** Brightness of the shop rooms and of the two lit windows. */
const SHOP = 0.85, LIT = 0.5;
const GF = 4.3, REV = 0.22, TIMBER = 0x4a2420;
type Hole = [number, number, number, number];

/** Scales the light of everything `draw` adds. */
function dim(g: Mesh, k: number, draw: () => void) {
  const i0 = g.mat.length; draw();
  for (let i = i0; i < g.mat.length; i += 4) { g.mat[i + 1] *= k; g.mat[i + 2] *= k; }
}

/**
 * 268 South Bridge Road as repainted in late 2026: cream render between broad maroon pilasters, a thin
 * maroon band between floors, orange shutters on the two-window front and yellow, plum and blue ones
 * along Smith Street, under an orange hipped roof.
 */
export function cornerHouse(g: Mesh, lot: CornerLot, rich: boolean) {
  const { f, w: W, d: D, end, rec } = lot, R = rng(2680);
  const H = GF + 2 * FH, back = -D + 0.15;
  // u runs from the South Bridge corner toward the rear.
  const X = (u: number) => end * (W / 2 - u);
  const zAt = (u: number) => FWD * (1 - u / W);
  const Q = (u: number, y: number, z: number) => at(f, X(u), y, z);
  const C = Q(W / 2, H / 2, back / 2);
  /** Frame on the wall from a to b, +z away from the core. */
  const wallFrame = (a: V, b: V): [F, number] => {
    const c = mix(a, b, 0.5), dx = b[0] - a[0], dz = b[2] - a[2];
    let nx = -dz, nz = dx;
    if (nx * (c[0] - C[0]) + nz * (c[2] - C[2]) < 0) { nx = -nx; nz = -nz; }
    return [frame(c, Math.atan2(nx, nz)), Math.hypot(dx, dz)];
  };
  const [S, SW] = wallFrame(Q(0, 0, zAt(0)), Q(W, 0, 0));
  const [E, EW] = wallFrame(Q(0, 0, zAt(0)), Q(0, 0, back));
  const [B, BW] = wallFrame(Q(W, 0, 0), Q(W, 0, back));
  // Sign of local x on each frame that points away from the corner.
  const away = (fr: F, p: V) => ((p[0] - fr.x) * fr.c - (p[2] - fr.z) * fr.s > 0 ? 1 : -1);
  const sdir = away(S, Q(W, 0, 0)), edir = away(E, Q(0, 0, back));

  // Street light reaches the walls from below and from the junction, fading toward the eaves.
  // Faces turned toward the junction catch more of it, which keeps the relief readable.
  const corner = Q(0, 0, 0), lx = S.s * 0.75 + E.s * 0.66, lz = S.c * 0.75 + E.c * 0.66;
  let m0 = g.pos.length / 3;
  const light = (level = 0) => {
    for (let i = m0; i < g.pos.length / 3; i++) {
      const pat = Math.floor(g.mat[i * 4]);
      if (g.mat[i * 4 + 3] > 0.9) continue;
      let e = level;
      if (!level) {
        const h = g.pos[i * 3 + 1] - f.y, t = Math.min(1, Math.max(0, (h - GF + 0.5) / (H - GF + 0.5)));
        const far = Math.hypot(g.pos[i * 3] - corner[0], g.pos[i * 3 + 2] - corner[2]);
        const pool = 0.85 + 0.3 * Math.exp(-((far - 1.5) ** 2) / 60) + 0.12 * Math.sin(far * 0.65);
        const nx = g.nor[i * 3], ny = g.nor[i * 3 + 1], nz = g.nor[i * 3 + 2];
        const face = 0.5 + 0.7 * Math.max(0, nx * lx + nz * lz) + 0.3 * Math.max(0, -ny) + 0.1 * Math.max(0, ny);
        e = FILL * (1 - (1 - FALL) * t) * pool * face * (h < 1 ? 0.8 : 1);
      }
      g.mat[i * 4 + 2] = e;
      if (pat !== P.sign && pat !== P.window && pat !== P.shop && pat !== P.glow) g.mat[i * 4 + 1] += e * GLOW;
    }
    m0 = g.pos.length / 3;
  };
  g.cover = 0.1; g.fill = FILL;

  const nrm = (fr: F): V => [fr.s, 0, fr.c];
  /** Subdivided rectangle of wall with soft shading toward its edges. */
  const patch = (fr: F, x0: number, x1: number, a: number, b: number, z = 0, k0 = 1, k1 = 1, step = 1.2, ao?: (x: number, y: number) => number) => {
    if (x1 - x0 < 0.01 || b - a < 0.01) return;
    const nu = Math.max(1, Math.ceil((x1 - x0) / step)), nv = Math.max(1, Math.ceil((b - a) / step)), n = nrm(fr), i0 = g.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const x = x0 + ((x1 - x0) * i) / nu, y = a + ((b - a) * j) / nv;
      g.vert(at(fr, x, y, z), n, x, y, (k0 + ((k1 - k0) * j) / nv) * (ao ? ao(x, y) : 1));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = i0 + j * (nu + 1) + i, l = k + nu + 1; g.idx.push(k, k + 1, l + 1, k, l + 1, l); }
  };
  /** Box standing out from a wall, without its back. */
  const slab = (fr: F, x0: number, x1: number, a: number, b: number, z0: number, z1: number, k0 = 1, k1 = 1, caps = 3): void => {
    // Long pieces are cut so the baked light can vary along them.
    if (b - a > 2.6 || x1 - x0 > 6) {
      const nu = x1 - x0 > 6 ? Math.ceil((x1 - x0) / 5) : 1, nv = b - a > 2.6 ? Math.ceil((b - a) / 2) : 1, u0 = g.pos.length / 3;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) slab(fr, x0 + ((x1 - x0) * i) / nu, x0 + ((x1 - x0) * (i + 1)) / nu, a + ((b - a) * j) / nv, a + ((b - a) * (j + 1)) / nv, z0, z1, k0 + ((k1 - k0) * j) / nv, k0 + ((k1 - k0) * (j + 1)) / nv, (j === nv - 1 ? caps & 1 : 0) | (j === 0 ? caps & 2 : 0));
      for (let i = u0; i < g.pos.length / 3; i++) {
        const dx = g.pos[i * 3] - fr.x, dz = g.pos[i * 3 + 2] - fr.z;
        g.uv[i * 2] = dx * fr.c - dz * fr.s + dx * fr.s + dz * fr.c; g.uv[i * 2 + 1] = g.pos[i * 3 + 1] - fr.y;
      }
      return;
    }
    const A = (x: number, y: number, z: number) => at(fr, x, y, z), m = A((x0 + x1) / 2, (a + b) / 2, (z0 + z1) / 2);
    g.quad(A(x0, a, z1), A(x1, a, z1), A(x1, b, z1), A(x0, b, z1), m, k0, k1);
    g.quad(A(x0, a, z0), A(x0, a, z1), A(x0, b, z1), A(x0, b, z0), m, k0 * 0.85, k1 * 0.85);
    g.quad(A(x1, a, z1), A(x1, a, z0), A(x1, b, z0), A(x1, b, z1), m, k0 * 0.85, k1 * 0.85);
    if (caps & 1) g.quad(A(x0, b, z1), A(x1, b, z1), A(x1, b, z0), A(x0, b, z0), m);
    if (caps & 2) g.quad(A(x0, a, z0), A(x1, a, z0), A(x1, a, z1), A(x0, a, z1), m, 0.6, 0.6);
  };
  /** One storey of wall pierced by openings that share a sill and a head. */
  const pierced = (fr: F, w: number, a: number, b: number, holes: Hole[], posts: number[] = []) => {
    const [, , s0, s1] = holes[0];
    // Soft shade beside the pilasters and rain marks under the sills.
    const ao = (x: number, y: number) => {
      let k = 1;
      for (const p of posts) k *= 1 - 0.22 * Math.exp(-(((x - p) / 0.7) ** 2));
      if (y <= s0) for (const [h0, h1] of holes) { const d = Math.max(h0 - x, x - h1, 0); k *= 1 - 0.12 * Math.exp(-((d / 0.3) ** 2)) * (0.4 + 0.6 * ((y - a) / (s0 - a))); }
      return k;
    };
    const st = posts.length ? 0.6 : 1.2;
    g.m(WALL, P.plaster);
    patch(fr, -w / 2, w / 2, a, s0, 0, 0.9, 1, st, ao);
    patch(fr, -w / 2, w / 2, s1, b, 0, 1, 0.75, st, ao);
    let x = -w / 2;
    for (const [h0, h1] of [...holes, [w / 2, w / 2]]) { patch(fr, x, h0, s0, s1, 0, 1, 0.97, st, ao); x = h1; }
    for (const [h0, h1] of holes) {
      const A = (xx: number, y: number, z: number) => at(fr, xx, y, z), o = A((h0 + h1) / 2, (s0 + s1) / 2, -REV / 2);
      const out = (p: V, q: V): V => { const m = mix(p, q, 0.5); return [2 * m[0] - o[0], 2 * m[1] - o[1], 2 * m[2] - o[2]]; };
      const side = (p: V, q: V, r: V, s: V, k0: number, k1: number) => g.quad(p, q, r, s, out(p, r), k0, k1);
      side(A(h0, s0, 0), A(h0, s1, 0), A(h0, s1, -REV), A(h0, s0, -REV), 0.85, 0.6);
      side(A(h1, s0, 0), A(h1, s1, 0), A(h1, s1, -REV), A(h1, s0, -REV), 0.85, 0.6);
      side(A(h0, s1, 0), A(h1, s1, 0), A(h1, s1, -REV), A(h0, s1, -REV), 0.6, 0.45);
      side(A(h0, s0, 0), A(h1, s0, 0), A(h1, s0, -REV), A(h0, s0, -REV), 1, 0.8);
    }
  };
  /** Louvred leaf from x0 to x1 in frame fr, with stiles and rails; `solid` is the share panelled below. */
  const leaf = (fr: F, x0: number, x1: number, a: number, b: number, col: number, solid = 0, both = true) => {
    const w = x1 - x0, h = b - a, t = 0.07, m = a + h * solid, cx = (x0 + x1) / 2;
    g.m(col, P.shutters).box(fr, cx, m, 0, w - 0.04, b - m, 0.03, 0.9, 0);
    if (solid > 0) {
      g.m(col, P.wood, 0, 0.92).box(fr, cx, a, 0, w - 0.04, m - a, 0.03, 0.9, 0);
      g.m(col, P.wood, 0, 1.05).box(fr, cx, a + 0.16, 0, w - 0.3, m - a - 0.3, 0.05, 0.95, 3);
    }
    g.m(col, P.wood, 0, 1.08);
    for (const x of [x0 + t / 2, x1 - t / 2]) g.box(fr, x, a, 0, t, h, 0.06, 0.95, 0);
    for (const y of [a, b - t, ...(solid > 0 ? [m - t / 2] : rich ? [a + h * 0.55] : [])]) g.box(fr, cx, y, 0, w, t, 0.065, 1, both ? 3 : 0);
  };
  /** Glazed casement in its reveal, with a curtain behind and a pair of leaves folded back. */
  const casement = (fr: F, [h0, h1, s0, s1]: Hole, col: number, o: { rail?: boolean; lit?: number; open?: number; lw?: number; frameCol?: number } = {}) => {
    const w = h1 - h0, h = s1 - s0, cx = (h0 + h1) / 2, z = -REV + 0.02, lit = o.lit ?? 0, fc = o.frameCol ?? col;
    if (lit > 0) g.m(0xffd0a0, P.window, lit).panel(fr, cx, s0, z, w, h);
    else {
      g.m(0x2a2c30, P.lacquer).panel(fr, cx, s0, z, w, h);
      // Curtain drawn behind the glass.
      const c = 0.35 + R() * 0.5, sd = R() < 0.5 ? -1 : 1;
      g.m(0x8c8478, P.awning, 0, 0.55).panel(fr, cx + sd * (w * (1 - c)) / 2, s0 + 0.05, z + 0.01, w * c, h - 0.1);
    }
    g.m(fc, P.wood, 0, 0.85);
    for (const x of [h0 + 0.04, h1 - 0.04]) slab(fr, x - 0.04, x + 0.04, s0, s1, z, z + 0.06, 1, 1, 0);
    for (const y of [s0, s1 - 0.08, s0 + h * 0.62]) slab(fr, h0, h1, y, y + 0.08, z, z + 0.06);
    if (o.rail) {
      g.m(col, P.wood, 0, 1.05);
      const ry = s0 + h * 0.34;
      slab(fr, h0, h1, ry, ry + 0.07, -0.08, -0.02);
      for (let i = 1; i < 5; i++) { const x = h0 + (w * i) / 5; slab(fr, x - 0.025, x + 0.025, s0, ry, -0.07, -0.03, 0.9, 1, 0); }
    } else slab(fr, cx - 0.03, cx + 0.03, s0, s0 + h * 0.62, z, z + 0.05, 1, 1, 0);
    const lw = o.lw ?? w / 2;
    for (const s of [-1, 1]) {
      const ang = (o.open ?? 2.6) + (R() - 0.5) * 0.3;
      const c = child(fr, s < 0 ? h0 : h1, s0, 0.05, s * ang);
      if (s < 0) leaf(c, 0, lw, 0, h, col); else leaf(c, -lw, 0, 0, h, col);
    }
  };
  /** Tall pair of closed French shutters, louvred above and panelled below. */
  const french = (fr: F, [h0, h1, s0, s1]: Hole, col: number) => {
    const cx = (h0 + h1) / 2, c = child(fr, 0, 0, -0.1, 0);
    g.m(0x201814).panel(fr, cx, s0, -REV + 0.02, h1 - h0, s1 - s0);
    leaf(c, h0, cx, s0, s1, col, 0.42, false); leaf(c, cx, h1, s0, s1, col, 0.42, false);
    g.m(col, P.wood, 0, 1.0);
    for (const x of [h0 - 0.05, h1 + 0.05]) slab(fr, x - 0.05, x + 0.05, s0, s1 + 0.1, 0, 0.04, 1, 1, 0);
    slab(fr, h0 - 0.1, h1 + 0.1, s1, s1 + 0.1, 0, 0.04);
  };
  const vent = (fr: F, x: number, y: number) => g.m(0x2a2422, P.plain).panel(fr, x, y, 0.012, 0.13, 0.13);
  const pilaster = (fr: F, x: number, w: number, d = 0.2) => {
    g.m(TRIM, P.plaster);
    slab(fr, x - w / 2, x + w / 2, GF, H - 0.5, 0, d, 1, 0.85, 0);
    slab(fr, x - w / 2 - 0.06, x + w / 2 + 0.06, GF - 0.12, GF + 0.14, 0, d + 0.07);
    slab(fr, x - w / 2 - 0.05, x + w / 2 + 0.05, H - 0.75, H - 0.5, 0, d + 0.06);
    // Timber bracket carrying the eaves.
    g.m(EAVE, P.wood);
    slab(fr, x - 0.14, x + 0.14, H - 0.5, H, 0, 0.4, 0.8, 0.7, 2);
  };
  const band = (fr: F, w: number) => {
    g.m(BAND, P.plaster); slab(fr, -w / 2, w / 2, GF + FH - 0.07, GF + FH + 0.07, 0, 0.05);
    g.m(TRIM, P.plaster); slab(fr, -w / 2, w / 2, GF - 0.1, GF + 0.06, 0, 0.1);
  };

  // ---- South Bridge front: two windows a floor.
  const pw = Math.min(0.6, EW * 0.13), clear = EW - 2 * pw, gap = clear * 0.2, fw = (clear - gap * 2.2) / 2, fx = (fw + gap) / 2;
  for (let l = 0; l < 2; l++) {
    const a = GF + l * FH, s0 = a + (l ? 0.75 : 0.4), s1 = a + FH - 0.75;
    const holes: Hole[] = [-fx, fx].map((x) => [x - fw / 2, x + fw / 2, s0, s1]);
    pierced(E, EW, a, a + FH, holes);
    for (const h of holes) {
      if (l) casement(E, h, FRONT, { open: 2.95, lw: Math.min(fw / 2, gap * 0.55), rail: true });
      else french(E, h, FRONT);
    }
    for (const x of [-clear / 2 + 0.15, 0, clear / 2 - 0.15]) vent(E, x, a + 0.16);
  }
  band(E, EW);
  for (const s of [-1, 1]) pilaster(E, s * (EW / 2 - pw / 2 + 0.04), pw + 0.08, 0.2);

  // ---- Smith Street side.
  const nb = SIDE.length, bw = SW / nb, sx = (u: number) => sdir * (u - SW / 2);
  const posts = Array.from({ length: nb + 1 }, (_, i) => sx(bw * i));
  for (let l = 0; l < 2; l++) {
    const a = GF + l * FH, s0 = a + (l ? 0.8 : 1.15), s1 = a + FH - 0.75, ww = 1.25;
    const list = SIDE.map((col, i) => {
      const x = sx(bw * (i + 0.5));
      return { h: [x - ww / 2, x + ww / 2, s0, s1] as Hole, col, i };
    });
    list.sort((p, q) => p.h[0] - q.h[0]);
    pierced(S, SW, a, a + FH, list.map((q) => q.h), posts);
    for (const { h, col, i } of list) {
      const lit = (i === 2 && l === 1) || (i === 3 && l === 0) ? LIT : 0;
      casement(S, h, col, { rail: l === 1, lit, open: 2.3, frameCol: 0x8a6a48 });
      g.m(col, P.wood, 0, 0.95); slab(S, h[0] - 0.08, h[1] + 0.08, s0 - 0.08, s0, -0.05, 0.07);
      if (l) for (const s of [-1, 1]) vent(S, (h[0] + h[1]) / 2 + s * 0.75, a + 0.4);
      else if (i) for (const s of [-1, 1]) vent(S, (h[0] + h[1]) / 2 + s * 0.75, a + 0.5);
    }
  }
  band(S, SW);
  pilaster(S, sx(0.32), 0.8, 0.2);
  for (let i = 1; i < nb; i++) {
    if (i % 2 === 1) {
      // Paired pilasters with a downpipe between them, cranked out to the gutter.
      const x = sx(bw * i), A = (y: number, z: number) => at(S, x, y, z);
      for (const s of [-0.24, 0.24]) pilaster(S, x + s, 0.3, 0.18);
      g.m(TRIM, P.iron, 0, 1.3);
      g.beam(A(GF + 0.1, 0.1), A(H - 1.1, 0.1), 0.1, 0.1); g.beam(A(H - 1.1, 0.1), A(H - 0.5, 0.65), 0.1, 0.1); g.beam(A(H - 0.5, 0.65), A(H - 0.1, 0.65), 0.1, 0.1);
    } else pilaster(S, sx(bw * i), 0.6);
  }
  pilaster(S, sx(SW - 0.25), 0.5);
  // Name board under the first window.
  {
    const x0 = Math.min(sx(0.8), sx(bw - 0.4)), x1 = Math.max(sx(0.8), sx(bw - 0.4));
    g.m(0x3a1418, P.lacquer); slab(S, x0 - 0.04, x1 + 0.04, GF + 0.28, GF + 0.98, 0, 0.06);
    g.sign(SIGN.nanyangZh, 0.35).panel(S, (x0 + x1) / 2, GF + 0.32, 0.07, x1 - x0, 0.62);
  }

  // ---- Rear end and party wall.
  g.m(WALL, P.plaster, 0, 0.9);
  patch(B, -BW / 2, BW / 2, -0.5, H, 0, 0.7, 1, 3);
  g.quad(Q(0, -0.5, back), Q(W, -0.5, back), Q(W, H, back), Q(0, H, back), C, 0.7, 1);
  band(B, BW);

  // ---- Ground floor.
  const pier = (fr: F, x: number, z: number, w: number, d: number) => {
    g.m(0x8a8074, P.stone).box(fr, x, -0.4, z, w + 0.06, 0.75, d + 0.06, 0.8, 1);
    g.m(WALL, P.plaster).prism(fr, x, 0.35, z, w, GF - 0.6, d, 0.05, 0.8);
    g.m(WALL, P.plaster, 0, 1.05).box(fr, x, GF - 0.4, z, w + 0.12, 0.3, d + 0.12, 0.85, 2);
    g.contact(at(fr, x, 0.08, z), 0.75);
  };
  // Soffit, floor and kerb of the walkway. Spectators and stalls stand in it, so its back wall stays put.
  g.m(0x8a7a68, P.boards).quad(Q(0, GF - 0.75, -rec), Q(W, GF - 0.75, -rec), Q(W, GF - 0.75, 0), Q(0, GF - 0.75, zAt(0)), C, 0.6, 0.75);
  g.m(0x9a6450, P.clay).quad(Q(0, 0.08, zAt(0)), Q(W, 0.08, 0), Q(W, 0.08, -rec), Q(0, 0.08, -rec), up(C, -20));
  g.m(0x8a8680, P.stone).box(S, 0, -0.4, 0.02, SW, 0.48, 0.12, 1, 1);
  g.m(WALL, P.plaster); slab(S, -SW / 2, SW / 2, GF - 0.75, GF - 0.1, -0.3, 0, 0.85, 1, 2);
  g.m(WALL, P.plaster, 0, 0.8).panel(S, 0, GF - 0.75, -0.3, SW, 0.65, -1);
  g.m(WALL, P.plaster, 0, 1.06); slab(S, -SW / 2, SW / 2, GF - 0.8, GF - 0.68, -0.32, 0.05, 0.9, 1, 3);
  g.m(WALL, P.plaster, 0, 0.82); for (let i = 0; i < nb; i++) g.panel(S, sx(bw * (i + 0.5)), GF - 0.58, 0.01, bw - 1.2, 0.36);
  // Piers keep to the earlier line wherever the wall above has come forward past the first bay.
  for (let i = 0; i <= nb; i++) {
    const u = Math.max(0.35, Math.min(W - 0.3, (i * W) / nb)), z = i === 0 ? zAt(u) : 0;
    pier(f, X(u), z - 0.32, i === 0 ? 0.7 : 0.56, i === 0 ? 0.7 : 0.56);
  }
  // Brass plaque on the corner pier.
  g.m(0xb08a40, P.lacquer).panel(E, -edir * (EW / 2 - 0.35), 1.0, 0.05, 0.3, 1.3);

  const roomD = Math.max(1.2, D - rec - 0.5), oh = 2.95;
  for (let i = 0; i < nb; i++) {
    const c = child(f, X((W / nb) * (i + 0.5)), 0.05, -rec, 0), w = W / nb, ow = w - 1.0;
    g.m(WALL, P.plaster, 0, 0.92);
    for (const s of [-1, 1]) g.box(c, s * (w / 2 - 0.25), -0.4, -0.15, 0.5, oh + 0.4, 0.3, 0.7, 0);
    g.box(c, 0, oh, -0.15, w, GF - 0.75 - oh + 0.05, 0.3, 0.85, 2);
    g.m(TIMBER, P.wood).box(c, 0, oh - 0.12, -0.2, ow, 0.12, 0.14, 1, 2);
    for (const s of [-1, 1]) g.box(c, s * (ow / 2 - 0.06), 0, -0.2, 0.12, oh, 0.14, 1, 0);
    dim(g, SHOP, () => shopRoom(g, child(c, 0, 0, -0.3, 0), ow, oh, roomD, 30 + i, rich && i < 2, 5));
    g.m(TIMBER, P.wood); g.box(c, 0, oh - 0.6, -0.2, ow, 0.1, 0.12);
    for (let k = 1; k < 6; k++) g.box(c, -ow / 2 + (ow * k) / 6, oh - 0.5, -0.2, 0.05, 0.4, 0.05, 1, 0);
    g.m(TRIM, P.boards, 0, 0.8); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) g.box(child(c, s * (ow / 2 - 0.18 - k * 0.09), 0, -0.55, s * 0.12), 0, 0.03, 0, 0.05, oh - 0.65, 0.5, 0.8, 0);
    g.m(0xffffff, P.peranakan); for (const s of [-1, 1]) g.panel(c, s * (w / 2 - 0.25), 0.15, 0.01, 0.46, 1.2);
    g.m(0x3a1418, P.lacquer).box(c, 0, oh + 0.04, 0.04, 2.7, 0.46, 0.08);
    g.sign(i % 2 ? SIGN.nanyang : SIGN.nanyangZh, 0.6).panel(c, 0, oh + 0.07, 0.09, 2.6, 0.4);
    g.m(0xffe8c8, P.glow, 2.2).box(c, 0, GF - 0.82, rec * 0.5, 0.4, 0.05, 0.25, 1, 2);
    if (i < 2) {
      const x = sx(bw * (i + 0.5)), aw = bw - 0.9, y = GF - 0.8, o = 0.7, A = (dx: number, dy: number, z: number) => at(S, x + dx, y + dy, z);
      const a = A(-aw / 2, 0, -0.05), b = A(aw / 2, 0, -0.05), cc = A(aw / 2, -0.4, o), d = A(-aw / 2, -0.4, o);
      g.m(AWNING, P.awning, 0.02);
      g.quad(d, cc, b, a, A(0, -5, 0)); g.quad(d, cc, b, a, A(0, 5, 0), 0.6, 0.6);
      g.panel(S, x, y - 0.62, o, aw, 0.22); g.panel(S, x, y - 0.62, o, aw, 0.22, -1);
      g.m(0xb8b4ac, P.iron); g.beam(A(-aw / 2, -0.4, o), A(aw / 2, -0.4, o), 0.05, 0.05, 3);
      for (const s of [-1, 1]) g.beam(A(s * (aw / 2 - 0.1), -0.9, -0.1), A(s * (aw / 2 - 0.1), -0.4, o), 0.03, 0.03, 3);
    }
    if (rich) table(g, child(f, X((W / nb) * (i + 0.5)) + 0.6, 0.08, -rec / 2 - 0.1, 0), i, true, 2, 0.6);
  }

  // Front entrance: a lit doorway beside a roller shutter, under the red name board.
  {
    const ow = EW - 1.3, cx = edir * 0.1, top = GF - 0.95, c = child(E, cx, 0, 0, 0);
    g.m(WALL, P.plaster); slab(E, -EW / 2, EW / 2, top, GF - 0.1, -0.3, 0, 0.85, 1, 2);
    g.m(0x3a1418, P.lacquer); slab(c, -ow / 2, ow / 2, top + 0.08, GF - 0.14, 0, 0.06);
    g.sign(SIGN.nanyang, 0.5).panel(c, 0, top + 0.12, 0.07, ow - 0.1, GF - 0.18 - top - 0.12);
    pier(E, edir * (EW / 2 - 0.25), -0.3, 0.5, 0.6);
    const z = -0.35, dw = ow * 0.42, dx = edir * (ow / 2 - dw / 2), rx = -edir * (dw / 2);
    g.m(TIMBER, P.wood).box(c, 0, -0.3, z - 0.1, ow + 0.4, top + 0.3, 0.1, 0.8, 0);
    g.m(0xa8aaac, P.shutters).panel(c, rx, 0.1, z - 0.03, ow - dw - 0.1, top - 0.5);
    g.m(0xc8a888, P.shop, 0.5 * SHOP).panel(c, dx, 0.1, z - 0.03, dw - 0.1, top - 0.5);
    g.m(TIMBER, P.wood).box(c, dx, 0.1, z, dw - 0.1, 0.7, 0.06, 0.8, 1); g.box(c, dx, 0.8, z, 0.06, top - 1.2, 0.06, 1, 0);
    g.m(TIMBER, P.wood).box(c, 0, top - 0.4, z, ow, 0.12, 0.12);
    g.m(0x9a6450, P.clay).quad(at(E, -EW / 2, 0.09, 0), at(E, EW / 2, 0.09, 0), at(E, EW / 2, 0.09, -0.6), at(E, -EW / 2, 0.09, -0.6), up(C, -20));
    // Close the gap between the entrance and the walkway.
    g.m(WALL, P.plaster, 0, 0.85).box(f, X(0.75), -0.3, (back - rec) / 2, 0.2, GF - 0.4, -rec - back, 0.7, 0);
  }

  // ---- Hipped clay roof on dark eaves.
  light(); g.cover = 0;
  const o = 0.75, rh = 1.9, rz = back + 0.4, ry = H + rh;
  const e0 = Q(-o, H, zAt(-o) + o), e1 = Q(W + o, H, o), e2 = Q(W + o, H, back - 0.1), e3 = Q(-o, H, back - 0.1);
  const r0 = Q(3.2, ry, rz), r1 = Q(W - 3.2, ry, rz);
  g.m(ROOF, P.roof);
  g.quad(e0, e1, r1, r0, C, 0.95, 1.05); g.quad(e2, e3, r0, r1, C); g.tri(e3, e0, r0, C); g.tri(e1, e2, r1, C);
  g.m(ROOF, P.stone, 0, 0.85);
  g.beam(up(r0, 0.05), up(r1, 0.05), 0.28, 0.2); g.beam(e0, r0, 0.22, 0.16); g.beam(e1, r1, 0.22, 0.16);
  light(ROOF_FILL);
  g.m(EAVE, P.boards).quad(e0, e1, e2, e3, up(C, 20), 0.7, 0.7);
  g.m(EAVE, P.wood);
  for (const [p, q] of [[e0, e1], [e1, e2], [e3, e0]]) g.quad(up(p, -0.2), up(q, -0.2), up(q, 0.03), up(p, 0.03), C);
  // Rafter tails.
  g.m(EAVE, P.wood, 0, 1.3);
  const step = rich ? 0.45 : 0.7;
  for (const [fr, w] of [[S, SW], [E, EW]] as [F, number][]) for (let x = -w / 2 + 0.3; x < w / 2; x += step) slab(fr, x - 0.04, x + 0.04, H - 0.12, H, 0, o - 0.05, 0.7, 0.7, 2);
  light(FILL * FALL * 0.7);

  g.fill = 0; g.cover = 0;
}
