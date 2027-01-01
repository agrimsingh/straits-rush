// Millenia Walk (Kevin Roche, 1996): a rose granite podium with pale bands, a spine of truncated silver
// pyramids and an open entrance portico under the southernmost one.
import { frameOn } from '../../../buildings/hero/api';
import type { HeroFrame, HeroWindow } from '../../../buildings/hero/api';
import { centroid, cleanRing, orient, pointInPoly, shadeHex } from '../../../buildings/core/geom';
import type { Building, Vec2, Vec3 } from '../../../buildings/core/types';
import { S, SIDES, edges, hash, lin, mix3 } from './kit';
import type { Kit, Surf, Wash } from './kit';
import { look } from './look';

const SE: Vec2[] = [[759.7, -963.9], [801.4, -962], [801.4, -951.5], [820.8, -959.9], [821, -963.4], [833.9, -969.1], [835.5, -1003.4], [802.1, -1005], [761.3, -1027.5], [764.3, -1089], [750.6, -1096.7], [750.7, -1099], [742.8, -1099.3]];
const SIGN: Vec2[] = [[786.8, -962.8], [786, -946.8], [801.2, -946.1], [801.4, -962]];
const WESTW: Vec2[] = [[712, -966], [744, -964.6], [729.3, -1080.9], [717.5, -1082.7]];
const ROOF = 17;

export function millenia(k: Kit, b: Building) {
  const g = look.wash * look.mw, WARM = lin('#ffc890');
  const part = (id: string) => b.src.parts.find((p) => p.id === id)!;
  const pyr = b.src.parts.filter((p) => p.roofShape === 'pyramidal');
  const spine = orient([[744, -964.6], [759.7, -963.9], [742.8, -1099.3], [727, -1100.1]]);
  const spineN = orient([[729.5, -1131.6], [745.8, -1130.8], [738.3, -1183.1], [722.5, -1183.9]]);
  const hall = orient(part('r10346754').poly);
  const bodies: Vec2[][] = [orient(SE), orient(WESTW), ...['w750435169', 'w750435171', 'w750435172'].map((id) => orient(cleanRing(part(id).poly, k.far ? 1.5 : 0.6)))];
  const solids = [...bodies, spine, spineN, hall, orient(SIGN), orient(part('w750435170').poly)];
  const inside = (x: number, z: number) => solids.some((r) => pointInPoly(x, z, r));

  const up: Wash = (x, h, z, _nx, ny) => {
    const sc = 0.75 + 0.25 * Math.sin(x * 0.7 + z * 0.7);
    return mix3(WARM, g * (ny > 0.5 ? 0.01 : (0.025 + 0.09 * Math.exp(-Math.max(0, h - 4) / 5)) * sc));
  };
  const gr = look.granite;
  const M = {
    gran: S('granite', gr, { wear: 0.18, rough: 0.6, scale: 1.5, flood: up, split: 8 }),
    granD: S('granite', shadeHex(gr, 0.9), { wear: 0.2, rough: 0.6, flood: up }),
    band: S('limestone', '#c8c4bc', { wear: 0.2, rough: 0.7, flood: up }),
    white: S('paint', '#d4d6d4', { rough: 0.5, metal: 0.2, detail: 0.2, flood: () => mix3(WARM, 0.04 * g) }),
    canopy: S('panel', '#a9b4b4', { rough: 0.25, metal: 0.3, flood: () => mix3(WARM, 0.06 * g) }),
    roof: S('roof', '#8e8a84', { wear: 0.35 }),
    dark: S('paint', '#2c2a2a', { rough: 0.6, detail: 0 }),
  };
  const shop: HeroWindow = { room: 'shop', lit: 0.5 * look.win, kelvin: 3200, cell: [6, 4.6], litShare: 0.95, bars: [4, 1], frame: [0.06, 0], frameColor: '#c8c8c4', tint: '#4a5050' };

  const P = (f: HeroFrame, s: number, h: number, d: number): Vec3 => [f.o[0] + f.t[0] * s + f.n[0] * d, h, f.o[1] + f.t[1] * s + f.n[1] * d];
  const exposed = (f: HeroFrame) => { const p = P(f, f.len / 2, 0, 1.5); return !inside(p[0], p[2]); };

  const front = (f: HeroFrame, rich: boolean) => {
    const L = f.len;
    if (!exposed(f)) { k.use(M.granD).rect(f, 0, 0, L, ROOF); return; }
    if (L < 4) { k.use(M.gran).rect(f, 0, -3, L, ROOF); return; }
    k.use(M.granD).rect(f, 0, -3, L, 0.2);
    k.pane(f, 0, 0.2, L, 4.8, -0.4, shop);
    k.use(M.gran).rect(f, 0, 4.8, L, ROOF - 1.4);
    const bs = k.far ? SIDES.front : SIDES.front | SIDES.top | SIDES.bottom | SIDES.left | SIDES.right;
    k.use(M.band).box(f, 0, 12, 0, L, 13.4, 0.6, bs);
    k.box(f, 0, ROOF - 1.4, -0.5, L, ROOF + 0.3, 0.35, k.far ? SIDES.front : bs | SIDES.back);
    if (rich || !k.far) {
      k.use(M.canopy).quad(P(f, 0, 4.4, 3.2), P(f, L, 4.4, 3.2), P(f, L, 5.6, 0), P(f, 0, 5.6, 0));
      k.quad(P(f, L, 4.4, 3.2), P(f, 0, 4.4, 3.2), P(f, 0, 5.6, 0), P(f, L, 5.6, 0));
      if (!k.far) {
        k.use(M.white).box(f, 0, 4.2, 3.1, L, 4.5, 3.3, SIDES.front | SIDES.bottom);
        const n = Math.max(1, Math.round(L / 6));
        for (let i = 0; i <= n; i++) { const s = Math.min(L - 0.15, Math.max(0.15, (i * L) / n)); k.box(f, s - 0.15, 0, 2.9, s + 0.15, 4.3, 3.2, SIDES.front | SIDES.left | SIDES.right); }
      }
    }
  };
  bodies.forEach((r, i) => {
    for (const f of edges(r)) front(f, i < 2);
    k.use(M.roof).cap(r, ROOF);
  });
  for (const r of [spine, spineN]) { k.use(M.granD).prism(r, -3, ROOF, false); k.use(M.roof).cap(r, ROOF); }

  // entrance glazing behind a white steel lattice, between portico and sign tower
  const ent = frameOn(SE[0], SE[1]);
  const EL = 26.5;
  k.pane(ent, 0.5, 5.5, EL, ROOF - 1.6, 0.1, { room: 'lobby', lit: 0.5 * look.win, kelvin: 3200, cell: [5, 5], litShare: 1, bars: [3, 3], frameColor: '#c8c8c4' });
  k.use(M.white);
  const step = [1.6, 2.6, 5.2][k.lod], bw = k.far ? 0.35 : 0.16;
  for (let s = 0.5; s <= EL; s += step) k.box(ent, s - bw, 5.5, 1.6, s + bw, ROOF - 1, 1.6 + bw * 2, k.near ? SIDES.outer : SIDES.front);
  for (let h = 5.5; h <= ROOF - 1; h += step) k.box(ent, 0.5, h - bw, 1.6, EL, h + bw, 1.6 + bw * 2, k.near ? SIDES.outer : SIDES.front);
  k.box(ent, 0.5, 5.2, 0, EL, 5.6, 1.8, SIDES.front | SIDES.bottom | SIDES.top);

  // sign tower
  const sr = orient(SIGN);
  for (const f of edges(sr)) {
    k.use(M.gran).rect(f, 0, -3, f.len, 19.6);
    if (f.n[1] > 0.9) {
      for (let i = 0; i < 3; i++) { const s = 2.5 + i * 3.8; k.pane(f, s, 0, s + 2.4, 4.2, 0.06, { room: 'lobby', lit: 0.7 * look.win, kelvin: 3000, seed: i + 3 }); }
      k.label(f, f.len - 5, 15.5, 7, 1.3, 0.1, { text: 'MILLENIA WALK', color: '#3f8fb0', glow: 1.5 * look.sign, font: 'sans', weight: 700 });
    }
  }
  k.use(M.roof).cap(sr, 19.6);

  // west wing: white colonnade and lattice above
  const ww = edges(orient(WESTW)).find((f) => f.n[0] < -0.9)!;
  k.pane(ww, 2, 6, ww.len - 2, 11.5, 0.1, { room: 'cafe', lit: 0.15 * look.win, kelvin: 3000, cell: [6, 5.5], litShare: 0.5, bars: [4, 3], frame: [0.15, 0.1], frameColor: '#d0d0cc' });
  if (!k.far) { k.use(M.white); for (let s = 3; s < ww.len; s += 8) k.box(ww, s - 0.4, 0, 3.4, s + 0.4, 12, 4.2, SIDES.outer); k.box(ww, 2, 12, 0, ww.len - 2, 12.8, 4.3, SIDES.outer | SIDES.bottom); }

  // central hall and west end block
  for (const f of edges(hall)) {
    k.use(M.gran).rect(f, 0, -3, f.len, 24.5);
    for (let i = 0; i < 5; i++) { const s = (f.len / 5) * (i + 0.5); k.pane(f, s - 0.8, 8, s + 0.8, 13, 0.06, { room: 'shop', lit: 0.5 * look.win, kelvin: 3000, seed: i }); }
    k.use(M.band).box(f, 0, 23.3, 0, f.len, 24.7, 0.3, k.far ? SIDES.front : SIDES.outer);
  }
  k.use(M.roof).cap(hall, 24.5);
  const wb = orient(part('w750435170').poly);
  k.use(M.gran).prism(wb, -3, 30, false); k.use(M.band).prism(wb, 30, 32, false); k.use(M.roof).cap(wb, 32);

  // pyramids
  pyr.forEach((p, i) => { if (p.y0 > 0) pyramid(k, orient(p.poly), p.y0, p.y1 - p.y0, i, p.id === 'w460264255'); });

  // portico
  const pr = orient(part('w460264255').poly), c = centroid(pr);
  for (const q of pr) {
    const x = q[0] + (c[0] - q[0]) * 0.12, z = q[1] + (c[1] - q[1]) * 0.12;
    k.use(M.gran).prism([[x - 0.9, z - 0.9], [x + 0.9, z - 0.9], [x + 0.9, z + 0.9], [x - 0.9, z + 0.9]], -3, ROOF, false);
  }
  for (const f of edges(pr)) {
    k.use(M.gran).box(f, 0, ROOF - 2.2, -1.6, f.len, ROOF, 0, SIDES.front | SIDES.back | SIDES.bottom);
    k.box(f, 0, 5, -1.4, f.len, 6.2, -0.3, SIDES.front | SIDES.back | SIDES.bottom | SIDES.top);
  }
  k.pane(edges(spine).find((f) => f.n[1] > 0.9)!, 0.5, 0, 15, ROOF - 2.2, 0.08, { room: 'lobby', lit: 0.55 * look.win, kelvin: 3200, cell: [5, 5], litShare: 1, bars: [3, 3], frameColor: '#c8c8c4' });
}

function pyramid(k: Kit, r: Vec2[], y0: number, H: number, id: number, p0: boolean) {
  const c = centroid(r), g = look.wash * look.pyr;
  const base = p0 ? 1 : 0.9;
  const at = (t: number): Vec2[] => { const q = base * (1 - 0.75 * t); return r.map(([x, z]) => [c[0] + (x - c[0]) * q, c[1] + (z - c[1]) * q]); };
  const wash: Wash = (_x, h, _z, nx, _ny, nz) => { const t = Math.min(1, Math.max(0, (h - y0) / H)); return mix3(lin('#fffaf4'), g * (0.8 + 0.3 * nz + 0.15 * nx) * (0.1 + 0.36 * (1 - t) ** 1.3)); };
  const tones = ['#c6c8ca', '#bcbfc2', '#cfd0d1', '#b6b9bd'].map((t): Surf => S('aluminium', t, { rough: 0.45, metal: 0.35, wear: 0.25, scale: 2, flood: wash }));
  const rows = [4, 3, 1][k.lod], cols = [4, 2, 1][k.lod];
  const L = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length;
    for (let y = 0; y < rows; y++) {
      const t0 = y / rows, t1 = (y + 1) / rows, A = at(t0), B = at(t1);
      for (let x = 0; x < cols; x++) {
        const u0 = x / cols, u1 = (x + 1) / cols;
        k.use(tones[Math.floor(hash(id, i * 7 + y, x) * (cols > 1 ? 4 : 1))]).slope(L(A[i], A[j], u0), L(A[i], A[j], u1), y0 + H * t0, L(B[i], B[j], u1), L(B[i], B[j], u0), y0 + H * t1);
      }
    }
    if (!k.far) { const T = at(1), F = at(0); k.use(tones[1]).beam([F[i][0], y0, F[i][1]], [T[i][0], y0 + H, T[i][1]], 0.35); }
  }
  k.use(S('panel', '#6f7a80', { rough: 0.3, metal: 0.4, glow: 0.05 * look.glow * look.pyr, glowColor: '#fffaf4' })).cap(at(1), y0 + H);
  if (p0) k.use(S('panel', '#8a8478', { flood: () => mix3(lin('#ffd8a8'), 0.12 * g) })).cap(r, y0, true);
}
