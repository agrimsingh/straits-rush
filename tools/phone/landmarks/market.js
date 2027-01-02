// Hawker stalls, tables and pendant lamps inside Lau Pa Sat, modelled cleanly for the drive through the hall.
import { isDrinks, menuFor, N_SIGNS, signTexture } from '../../../src/world/landmarks/lau-pa-sat/atlas';
import { loadPhotos } from '../../../src/world/landmarks/lau-pa-sat/photos';
import { COLUMNS, CORES, edgeDist, LAMPS, ORIGIN, ROT, STALLS, TABLES } from '../../../src/world/landmarks/lau-pa-sat/plan';
import { Atlas, code, F, Front, grey, hex, mulc, rnd, sc, WARM } from './frontkit.js';

const C = Math.cos(ROT), S = Math.sin(ROT);
const inPoly = (x, z, r) => { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) o = !o; return o; };

/** Whether a baked triangle belongs to the furniture rebuilt here. */
export function inMarket(wx, wy, wz) {
  const y = wy - ORIGIN[1];
  if (y < 0.06 || y > 4.8) return false;
  const dx = wx - ORIGIN[0], dz = wz - ORIGIN[2], x = dx * C - dz * S, z = dx * S + dz * C;
  if (Math.hypot(x, z) > 40) return false;
  if (COLUMNS.some((c) => Math.abs(c.x - x) < 0.4 && Math.abs(c.z - z) < 0.4)) return false;
  for (const s of STALLS) {
    const c = Math.cos(s.rot), n = Math.sin(s.rot), a = x - s.x, b = z - s.z;
    const u = a * c - b * n, v = a * n + b * c;
    if (Math.abs(u) < s.w / 2 + 0.3 && v > -s.d / 2 - 0.3 && v < s.d / 2 + 0.9) return true;
  }
  if (CORES.some((r) => inPoly(x, z, r))) return true;
  if (y < 1.3 && edgeDist(x, z) < 1.6 && edgeDist(x, z) > -1) return true;
  return y < 1.3 && TABLES.some((t) => Math.abs(t.x - x) < 1.4 && Math.abs(t.z - z) < 1.4);
}

const lit = (h, k = 0.9, o = {}) => { const c = hex(h); return { m: code(F.flat, 1), c, g: mulc(c, sc(WARM, k)), ...o }; };
const COUNTERS = [0x8a5a34, 0x5a3a26, 0x2f5a4a, 0xa8763e, 0x7a2e26, 0x3a4a5e, 0xc8b89a];
const FOOD = [0xb8561e, 0xd8a040, 0x8a2a1a, 0x6a8a3a, 0xe0d0b0];

export async function buildMarket() {
  await loadPhotos();
  const img = signTexture().image, k = img.width / 2048, src = (x, y, w, h) => [x * k, y * k, w * k, h * k];
  const A = new Atlas();
  A.put(null, img, src(0, 0, 2048, 2048), [0, 0, 2048, 2048]);
  // Kitchens go where the dial and tags were.
  for (let i = 0; i < 4; i++) A.put('k' + i, img, src((i % 2) * 1024 + 170, 2560 + Math.floor(i / 2) * 384, 680, 384), [1536 + (i % 2) * 256, Math.floor(i / 2) * 256, 256, 256]);
  A.put('k4', img, src(170, 2560, 680, 384), [1536, 512, 512, 256]);
  const sign = (i) => [(i % 3) * 512, Math.floor(i / 3) * 128, 512, 128];
  const menu = (i) => [(i % 4) * 512, 1024 + Math.floor((i % 8) / 4) * 256, 512, 256];
  const panel = (i, j) => [(i % 4) * 512 + (j % 2) * 256, 1024 + Math.floor((i % 8) / 4) * 256, 256, 256];
  const blade = (i) => [(i % 8) * 256, 1792, 256, 256];

  const K = new Front(ORIGIN, ROT);
  const frame = (x, z, rot) => K.frame([x, 0, z], [Math.sin(rot), 0, Math.cos(rot)]);
  const black = lit(0x1e1c1a), steel = lit(0xa8aaac, 1.0), walnut = lit(0x5a3a26, 0.9), wall = lit(0x8a6446, 0.9, { m: F.panel, a: [1.2, 1.1] });
  const bulb = { m: F.lamp, c: [2.2, 1.7, 1.1], g: [1.6, 1.15, 0.7] };
  const glowPic = { c: grey(1.1), g: grey(1.3) };

  for (const s of STALLS) {
    const R = frame(s.x, s.z, s.rot), hw = s.w / 2, zf = s.d / 2, zb = -zf, H = 3.55, id = s.id, sg = (id * 5) % N_SIGNS, r = rnd(id + 3);
    const zk = zf - Math.min(1.8, s.d - 0.4), rich = s.near || s.out;
    R.box(wall, -hw, hw, 0, H, zb, zf - 0.1, 'fb', lit(0x4a4440, 0.5));
    R.fy(lit(0x4a4440, 0.5), -hw, hw, zb, zf, H);
    R.fz(lit(0x6a4a30, 0.9, { m: F.louvre, a: [0.2, 0] }), -hw, hw, 0, 1.0, zb - 0.03, -1);
    const inner = lit(0xd8d0c0, 1.6, { m: F.panel, a: [0.3, 0.3] });
    R.reveal(inner, -hw + 0.12, hw - 0.12, 0, 2.45, zf - 0.1, zk, false);
    R.pic(A, 'k' + (isDrinks(sg) ? 2 : [0, 1, 3, 4][id % 4]), -hw + 0.12, hw - 0.12, 0.9, 2.45, zk, { c: grey(0.9), g: grey(1.2), flip: id % 2 === 0 });
    R.fz(black, -hw, hw, 0, 0.9, zk);
    // Posts and header.
    for (const x of [-hw + 0.08, hw - 0.08]) R.post(walnut, x, 0.16, 0, H, zf - 0.3, zf);
    R.box(walnut, -hw, hw, 2.45, H, zf - 0.3, zf - 0.05, 'kt', lit(0xd8c8b0, 1.8));
    const bw = Math.min(hw - 0.15, 1.9), bh = bw / 4;
    R.box(black, -bw - 0.04, bw + 0.04, 3.0 - bh - 0.04, 3.0 + bh + 0.04, zf - 0.05, zf + 0.08, 'k');
    R.pic(A, sign(sg), -bw, bw, 3.0 - bh, 3.0 + bh, zf + 0.1, glowPic);
    // Counter.
    const cc = COUNTERS[id % COUNTERS.length];
    R.box(lit(cc, 1.0, id % 2 ? { m: F.louvre, a: [0.14, 0] } : { m: F.panel, a: [0.8, 0.8] }), -hw + 0.16, hw - 0.16, 0, 0.92, zf - 0.7, zf - 0.12, 'ktb');
    R.box(lit(0x3a3836, 1.6), -hw + 0.16, hw - 0.16, 0.92, 0.99, zf - 0.75, zf - 0.02, 'k');
    if (!s.out) R.fz(lit(0x8a8c8e, 0.8, { m: F.louvre, a: [0.12, 1.5] }), -hw, hw, H, H + 0.7, zf - 0.6);
    if (!rich) continue;
    const mw = Math.min(0.8, hw * 0.45), mx = (id % 2 ? 1 : -1) * (hw - mw - 0.3);
    R.pic(A, menu(menuFor(sg, id)), mx - mw, mx + mw, 1.75, 1.75 + mw, zf - 0.35, glowPic);
    const n = 3 + (id % 3), x0 = id % 2 ? -hw + 0.35 : hw - 0.35 - n * 0.36;
    R.box(steel, x0 - 0.04, x0 + n * 0.36 + 0.04, 0.99, 1.08, zf - 0.65, zf - 0.2, 'b');
    for (let i = 0; i < n; i++) R.box(lit(FOOD[Math.floor(r() * FOOD.length)], 1.6), x0 + i * 0.36 + 0.03, x0 + i * 0.36 + 0.33, 1.08, 1.13 + r() * 0.05, zf - 0.6, zf - 0.25, 'b');
    for (const x of [x0, x0 + n * 0.36]) R.box(steel, x - 0.02, x + 0.02, 1.08, 1.6, zf - 0.24, zf - 0.2, 'tb');
    R.box(steel, x0, x0 + n * 0.36, 1.58, 1.64, zf - 0.65, zf - 0.2, '');
    for (const x of [-hw * 0.4, hw * 0.4]) { R.box(black, x - 0.01, x + 0.01, 2.25, 2.45, zf - 0.91, zf - 0.89, 'tb'); R.cyl(bulb, x, zf - 0.9, 2.08, 2.26, 0.14, 6, 0.05); }
    // Blade sign facing traffic.
    const bx = hw - 0.1, b = blade(id);
    for (const sd of [-1, 1]) {
      const M = { m: F.pic, ...glowPic }, [u0, u1] = sd > 0 ? [1, 0] : [0, 1];
      R.fx(M, bx + sd * 0.03, zf + 0.1, zf + 0.75, 2.6, 3.25, sd, [A.uv(b, u0, 0), A.uv(b, u1, 0), A.uv(b, u1, 1), A.uv(b, u0, 1)]);
    }
    for (const sd of [-1, 1]) {
      const c = Math.cos(s.rot), q = Math.sin(s.rot);
      if (STALLS.some((o) => o !== s && Math.hypot(o.x - (s.x + sd * s.w * c), o.z - (s.z + sd * s.w * q)) < 0.3)) continue;
      const p = panel(menuFor(sg, id), id), [u0, u1] = sd > 0 ? [1, 0] : [0, 1], e = Math.min(0.6, zf - 0.3);
      R.fx({ m: F.pic, c: grey(0.8), g: grey(0.8) }, sd * (hw + 0.03), -e, e, 1.4, 1.4 + 2 * e, sd, [A.uv(p, u0, 0), A.uv(p, u1, 0), A.uv(p, u1, 1), A.uv(p, u0, 1)]);
      R.fx(lit(0x6a4a30, 0.9, { m: F.louvre, a: [0.2, 0] }), sd * (hw + 0.03), zb, zf - 0.1, 0, 1.0, sd);
    }
  }
  for (const ring of CORES) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    K.quad(wall, [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 3.5, b[1]], [a[0], 3.5, a[1]]], [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l]);
  });

  const SEATS = [0xb8402c, 0x2e6a8a, 0xd8a030, 0x3a7a4a].map((h) => lit(h, 1.0)), top = lit(0xd8d2c4, 1.2), timber = lit(0x9a6a40, 1.2, { m: F.louvre, a: [0.15, 0] });
  for (const t of TABLES) {
    const R = frame(t.x, t.z, t.rot), seat = SEATS[t.tone % 4];
    if (t.long) {
      R.box(timber, -0.95, 0.95, 0.72, 0.78, -0.4, 0.4, '');
      for (const x of [-0.75, 0.75]) R.box(black, x - 0.04, x + 0.04, 0, 0.72, -0.3, 0.3, 'tb');
      for (const z of [-0.7, 0.7]) { R.box(timber, -0.95, 0.95, 0.42, 0.47, z - 0.15, z + 0.15, ''); for (const x of [-0.75, 0.75]) R.box(black, x - 0.03, x + 0.03, 0, 0.42, z - 0.1, z + 0.1, 'tb'); }
    } else {
      K.cyl(black, t.x, t.z, 0, 0.74, 0.05, 4); K.disc(top, t.x, t.z, 0.76, 0.55, 10); K.cyl(top, t.x, t.z, 0.71, 0.76, 0.55, 10);
      for (const [x, z] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { R.cyl(seat, x, z, 0.4, 0.46, 0.18, 6); const p = R.p(x, 0, z); K.disc(seat, p[0], p[2], 0.46, 0.18, 6); R.cyl(black, x, z, 0, 0.4, 0.04, 3); }
    }
  }
  const shade = lit(0x2a4a3a, 1.0);
  for (const [x, y, z, hang] of LAMPS) {
    K.cyl(black, x, z, y + 0.2, hang, 0.015, 3);
    K.cyl(shade, x, z, y, y + 0.25, 0.32, 8, 0.08);
    K.disc(bulb, x, z, y - 0.01, 0.28, 8, -1);
  }
  return { mesh: K.D, textures: [{ name: 'market', img: A.pixels(), w: 2048, h: 2048 }] };
}
