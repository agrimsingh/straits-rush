// Event and bridge structures. Local frames: +z faces the road, y up.
import { I, M, S, scaleHex, type Xf } from '../../../lookdev/stretch/dress/geo';
import { ALU, DARK, LAMP, Line, ballast, board, cloth, column, conc, galv, girder, ladder, mesh, paint, rail, rod, scaffold, signal, stair, truss, type Yard } from './kit';

const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];
const ORANGE = 0xc8621e, WHITE = 0xc9c8c2, FRAME = 0x4b535c;

/** Catch fence along local x at z, top cranked toward +z. */
export function catchFence(Y: Yard, f: Xf, x0: number, x1: number, z: number, y0 = 0, H = 3.2) {
  const g = Y.g; g.f = f;
  const n = Math.max(1, Math.round((x1 - x0) / 4));
  galv(g, 0xa4a8ab);
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; g.tube([[x, y0, z], [x, y0 + H, z], [x, y0 + H + 0.6, z + 0.45]], 0.045, 5); }
  for (const [h, dz] of [[H, 0], [H * 0.6, 0], [H + 0.6, 0.45]]) rod(g, [x0, y0 + h, z + dz], [x1, y0 + h, z + dz], 0.025);
  mesh(Y, f, [x0, y0, z], [x1, y0, z], [x1, y0 + H, z], [x0, y0 + H, z]);
  mesh(Y, f, [x0, y0 + H, z], [x1, y0 + H, z], [x1, y0 + H + 0.6, z + 0.45], [x0, y0 + H + 0.6, z + 0.45]);
  g.f = I;
}

/** Scaffold TV tower with a railed deck, skirt, camera and operator. */
export function cameraTower(Y: Yard, f: Xf, H: number, side: number, brand: string, aim = 0.9) {
  const g = Y.g; g.f = f;
  const a = 1.5;
  for (const x of [-a, a]) for (const z of [-a, a]) ballast(g, x, 0, z, 0.9, 0.6, 0.9);
  galv(g); scaffold(g, -a, a, -a, a, 0.6, H, 3, 2, 0.045);
  // Mid landing and ladder.
  g.m(M.timber, 0x8a7458).bx(-a, H / 2, -a, a, H / 2 + 0.06, a);
  galv(g); ladder(g, 0.6, 0.6, H, a + 0.12);
  // Deck.
  g.m(M.timber, 0x8a7458).bx(-a - 0.4, H, -a - 0.4, a + 0.4, H + 0.1, a + 0.4);
  paint(g, 0x3c4248).bx(-a - 0.4, H - 0.2, -a - 0.4, a + 0.4, H, a + 0.4, 4);
  const e = a + 0.35, y = H + 0.1;
  galv(g);
  rail(g, [-e, y, e], [e, y, e]); rail(g, [e, y, e], [e, y, -e]); rail(g, [-e, y, -e], [-e, y, e]); rail(g, [-e, y, -e], [e, y, -e]);
  // Vinyl skirt on three faces.
  for (let k = 0; k < 4; k++) g.in(f.at(0, 0, 0, (k * Math.PI) / 2), () => {
    cloth(g, Y.img(brand), -e, H - 1.15, e, H - 0.2, e + 0.03, { em: 0.15 });
    if (k % 2 === 0) cloth(g, Y.img('tv'), -0.6, H - 2.6, 0.6, H - 1.65, a + 0.1, { em: 0.1 });
  });
  // Canopy on four posts.
  galv(g, 0x8c9094);
  for (const x of [-e, e]) for (const z of [-e, e]) rod(g, [x, y, z], [x, y + 2.5, z], 0.04);
  g.m(S.cloth, 0x3a4250).grid(4, 4, (u, v) => [-e - 0.2 + u * (2 * e + 0.4), y + 2.5 + 0.45 * (1 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2), e + 0.2 - v * (2 * e + 0.4)], 4, 4, true);
  g.m(S.cloth, 0x3a4250);
  for (let k = 0; k < 4; k++) g.in(f.at(0, 0, 0, (k * Math.PI) / 2), () => g.quad2([-e - 0.2, y + 2.2, e + 0.2], [e + 0.2, y + 2.2, e + 0.2], [e + 0.2, y + 2.5, e + 0.2], [-e - 0.2, y + 2.5, e + 0.2]));
  // Broadcast camera on a pedestal.
  const yaw = Line.up(side) * aim, cf = f.at(0, y, 0.5, yaw);
  g.in(cf, () => {
    g.flat(0x1c1d1f, 0.5);
    for (let k = 0; k < 3; k++) rod(g, [Math.cos(k * 2.1) * 0.4, 0, Math.sin(k * 2.1) * 0.4], [0, 1.2, 0], 0.03);
    g.flat(0x9a9da0, 0.5).bx(-0.16, 1.2, -0.4, 0.16, 1.55, 0.3);
    g.flat(0x202124, 0.4).bx(-0.2, 1.2, 0.3, 0.2, 1.58, 1.05);
    g.gloss(0x0a0c10).panel(-0.16, 1.24, 0.16, 1.54, 1.06);
    g.flat(0x202124).bx(-0.15, 1.58, -0.3, 0.15, 1.8, -0.05);
    g.glow(0xff2a1a, 4).bx(-0.04, 1.8, -0.2, 0.04, 1.88, -0.12);
    g.glow(0x7fb0ff, 1.2).back(-0.13, 1.6, 0.13, 1.78, -0.31);
  });
  Y.crew(cf, 0, 0, -0.85);
  g.f = f;
  g.flat(0x222428).bx(-1.5, y, -1.5, -0.7, y + 0.6, -0.9, 8);
  g.glow(LAMP, 5).bx(-0.5, y + 2.4, -0.05, 0.5, y + 2.45, 0.05);
  Y.lamp(f.p(0, y + 2.2, 0.3), 8, 6);
  Y.lamp(f.p(0, H * 0.6, 5), 40, 12); Y.lamp(f.p(Line.up(side) * 5, H * 0.7, 1), 30, 11);
  // Cable drop.
  g.flat(0x151515, 0.8).tube([[a + 0.05, H, -a], [a + 0.12, H * 0.5, -a - 0.05], [a + 0.1, 0.1, -a - 0.1], [a + 2, 0.05, -a - 0.5]], 0.04, 4);
}

/** Raised marshal post: clad cabin on a braced frame, flags, extinguishers and a signal panel. */
export function marshalPost(Y: Yard, f: Xf, side: number, plate: string, y0 = 1.8) {
  const g = Y.g; g.f = f;
  const w = 1.7, d = 1.1;
  galv(g); scaffold(g, -w, w, -d, d, 0, y0, 1.7, 2, 0.04);
  paint(g, 0x50565c).bx(-w - 0.1, y0 - 0.12, -d - 0.1, w + 0.1, y0, d + 0.1);
  // Lower cladding in panels with a gap between them.
  for (let i = 0; i < 4; i++) { const x = -w + (i * w) / 2; paint(g, i % 2 ? 0xbdbcb6 : WHITE).bx(x + 0.02, y0, d - 0.04, x + w / 2 - 0.02, y0 + 1.05, d + 0.04, 8, 0.8); }
  paint(g, ORANGE).bx(-w, y0 + 0.7, d + 0.04, w, y0 + 0.95, d + 0.07);
  paint(g, WHITE).bx(-w, y0, -d - 0.04, w, y0 + 2.4, -d + 0.04, 8, 0.7);
  for (const s of [-1, 1]) paint(g, WHITE).bx(s * w - 0.04, y0, -d, s * w + 0.04, y0 + 1.05, d, 8, 0.8);
  galv(g, 0x70757a);
  for (const x of [-w, w]) for (const z of [-d, d]) g.bx(x - 0.05, y0, z - 0.05, x + 0.05, y0 + 2.45, z + 0.05, 12);
  // Pitched corrugated roof with overhang.
  g.m(M.corrugated, 0x9aa0a6);
  g.quad2([-w - 0.35, y0 + 2.6, d + 0.5], [w + 0.35, y0 + 2.6, d + 0.5], [w + 0.35, y0 + 2.35, -d - 0.3], [-w - 0.35, y0 + 2.35, -d - 0.3]);
  paint(g, ORANGE).bx(-w - 0.38, y0 + 2.45, d + 0.48, w + 0.38, y0 + 2.68, d + 0.54);
  for (const x of [-w, 0, w]) paint(g, 0x50565c).bar([x, y0 + 2.52, d + 0.45], [x, y0 + 2.3, -d - 0.25], 0.06, 0.1);
  // Inside: desk, monitor, flag rack.
  g.fill = [0.5, 0.48, 0.44];
  g.flat(0x3a3d40).bx(-w + 0.1, y0 + 0.95, d - 0.5, w - 0.1, y0 + 1.0, d - 0.05);
  g.glow(0x6f9fe0, 0.8).back(0.6, y0 + 1.1, 1.1, y0 + 1.45, d - 0.3);
  [0xd8b81c, 0x2a8a48, 0xb3261e, 0x2a5aa8, 0xe8e8e8].forEach((c, i) => { g.m(S.cloth, c).bx(-1.4 + i * 0.3, y0 + 1.3, -d + 0.06, -1.18 + i * 0.3, y0 + 2.0, -d + 0.1); });
  g.fill = [0, 0, 0];
  g.glow(LAMP, 5).bx(-0.6, y0 + 2.36, -0.05, 0.6, y0 + 2.4, 0.05);
  Y.lamp(f.p(0, y0 + 2.1, 0.2), 8, 5); Y.lamp(f.p(Line.up(side) * 3, y0 + 3, 4), 25, 10);
  cloth(g, Y.img(plate), -1.5, y0 + 0.08, -0.75, y0 + 0.66, d + 0.08, { em: 0.1, sag: 0 });
  cloth(g, Y.img(plate), -0.6, y0 + 2.75, 0.6, y0 + 3.65, d + 0.3, { em: 0.15, sag: 0 });
  g.flat(DARK).bx(-0.64, y0 + 2.71, d + 0.22, 0.64, y0 + 3.69, d + 0.29);
  // Signal panel turned up the track.
  const u = Line.up(side);
  g.in(f.at(u * (w + 0.5), 0, d, u * 1.0), () => { galv(g).rod([0, 0, -0.15], [0, y0 + 2.2, -0.15], 0.06, 6); signal(g, 0, y0 + 2.0, 0); });
  g.f = f;
  galv(g); stair(g, -u * (w + 0.1 + y0 * 1.3), 0, -u * (w + 0.1), y0, -0.3, 0.9);
  for (let k = 0; k < 3; k++) { g.gloss(0xa82018).cyl(-1.2 + k * 0.35, 0, d + 0.35, 0.12, 0.7, 8); g.flat(0x151515).cyl(-1.2 + k * 0.35, 0.7, d + 0.35, 0.04, 0.12, 5); }
  cloth(g, Y.img('fire'), 0.2, 0.5, 0.9, 1.05, d + 0.06, { sag: 0 });
  Y.crew(f, -0.5, y0, 0.2, u * 0.4);
  Y.crew(f, 0.7, y0, 0.1, -u * 0.2);
}

export interface StandOpts {
  w: number; rows: number; y0: number; side: number;
  roof?: 'truss' | 'sail' | 'none';
  brand?: string; fascia?: string;
  seats?: [number, number];
  /** Share of seats taken. */
  fill?: number;
  /** Depth the legs reach below the frame origin. */
  drop?: number;
  skirt?: boolean;
  stair?: boolean;
  rise?: number;
  clear?: number;
  masts?: boolean;
}

/** Temporary grandstand: stepped decking on braced scaffold, optionally under a cantilevered truss roof. */
export function stand(Y: Yard, f: Xf, o: StandOpts) {
  const g = Y.g, R = Y.rng; g.f = f;
  const { w, rows, y0, side } = o, h = w / 2, run = 0.85, rise = o.rise ?? 0.42, D = rows * run + 0.5;
  const top = y0 + (rows - 1) * rise, lo = -(o.drop ?? 0), up = Line.up(side);
  const [c1, c2] = o.seats ?? [0x2c5590, 0xc29a34], brand = o.brand ?? 'b0', fill = o.fill ?? 0.85;
  const n = Math.max(1, Math.round(w / 3)), st = w / n, X = (i: number) => -h + i * st;
  const under = (k: number) => y0 - 0.35 + (k / run) * rise;
  const aisles = w > 14 ? [-w / 4, w / 4] : w > 8 ? [0] : [];

  // Decking, one bay at a time so the baked light varies along it.
  for (let i = 0; i < n; i++) {
    const a = X(i), b = X(i + 1);
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * rise, z = -r * run, z1 = r === rows - 1 ? -D : z - run;
      g.flat(0x5a5e63, 0.6).top(a, z1, b, z, y, 0.7);
      g.flat(0x3a3e44, 0.7).panel(a, y - (r ? rise : 0.3), b, y, z, 0.6, 0.9);
      g.flat(0x9a9da0, 0.45).panel(a, y - 0.05, b, y, z + 0.012);
    }
    paint(g, 0x2b3139).panel(a, top, b, top + 1.2, -D, 0.6, 1);
    g.back(a, top - 0.4, b, top + 1.2, -D - 0.05);
  }
  // Seats, aisles and spectators.
  const edges = [-h + 0.25, ...aisles.flatMap((x) => [x - 0.6, x + 0.6]), h - 0.25];
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rise, z = -r * run;
    for (let k = 0; k < edges.length; k += 2) {
      const a = edges[k], b = edges[k + 1], cnt = Math.max(1, Math.floor((b - a) / 0.62)), sp = (b - a) / cnt;
      g.flat(((k / 2 + (r >= rows / 2 ? 1 : 0)) % 3 === 1) ? c2 : c1, 0.45);
      g.bx(a + 0.04, y + 0.36, z - 0.72, b - 0.04, y + 0.43, z - 0.38, 8);
      g.bx(a + 0.04, y + 0.43, z - 0.78, b - 0.04, y + 0.74, z - 0.73, 8);
      for (let q = 0; q < cnt; q++) {
        if (!R.p(fill)) continue;
        const x = a + (q + 0.5) * sp + R.r(-0.04, 0.04), yaw = R.r(-0.25, 0.25) + up * 0.3;
        if (R.p(r === 0 ? 0.6 : 0.35)) Y.person(f, x, y, z - 0.28, yaw, R.pick(POSES));
        else Y.person(f, x, y, z - 0.5, yaw, R.p(0.35) ? 'sitCheer' : 'sit', 'spectator', 0.43);
      }
    }
    for (const x of aisles) if (r) {
      g.flat(0x6c7075, 0.55).bx(x - 0.55, y - rise, z, x + 0.55, y - rise / 2, z + run / 2, 8 | 32);
      g.flat(0xc8a030, 0.6).panel(x - 0.55, y - rise / 2 - 0.04, x + 0.55, y - rise / 2, z + run / 2 + 0.01);
    }
  }
  for (const x of aisles) { galv(g); rod(g, [x, y0 + 0.95, -0.4], [x, top + 0.95, -D + 0.6], 0.03); for (let r = 0; r < rows; r += 2) rod(g, [x, y0 + r * rise, -r * run - 0.4], [x, y0 + r * rise + 0.95, -r * run - 0.4], 0.025); }

  // Scaffold under the rake: standards, ledgers, rakers and cross bracing.
  const nk = Math.max(1, Math.round(D / 2.2)), K = (j: number) => 0.1 + ((D - 0.2) * j) / nk;
  galv(g, 0xa2a6aa);
  for (let i = 0; i <= n; i++) {
    const x = X(i);
    g.bar([x, under(0) + 0.1, 0], [x, under(D - 0.5) + 0.1, -D + 0.5], 0.08, 0.2);
    if (y0 - lo < 0.5 && rows < 3) continue;
    for (let j = 0; j <= nk; j++) g.tube([[x, lo, -K(j)], [x, Math.min(top - 0.3, under(K(j))), -K(j)]], 0.05, 4);
    const end = i === 0 || i === n;
    for (let j = 0; j < nk; j++) {
      for (let y = lo + 0.25; y < under(K(j)); y += 1.8) if (end || i % 2 === 0) rod(g, [x, y, -K(j)], [x, y, -K(j + 1)], 0.035);
      if (end || i % 3 === 1) {
        rod(g, [x, lo + 0.25, -K(j)], [x, under(K(j + 1)) - 0.1, -K(j + 1)], 0.035);
        if (end) rod(g, [x, lo + 0.25, -K(j + 1)], [x, under(K(j)) - 0.1, -K(j)], 0.035);
      }
    }
    if (i === n) break;
    for (const j of [0, nk]) {
      const yt = Math.min(top - 0.3, under(K(j)));
      for (let y = lo + 0.25; y < yt; y += 1.8) rod(g, [x, y, -K(j)], [x + st, y, -K(j)], 0.035);
      if (i % 2 === 0) { rod(g, [x, lo + 0.25, -K(j)], [x + st, yt - 0.1, -K(j)], 0.035); rod(g, [x + st, lo + 0.25, -K(j)], [x, yt - 0.1, -K(j)], 0.035); }
    }
  }
  // Guard rails.
  galv(g);
  rail(g, [-h, y0, 0.02], [h, y0, 0.02], 1.05, false);
  for (const x of [-h, h]) {
    rod(g, [x, y0 + 1.05, 0], [x, top + 1.05, -D + 0.5], 0.04); rod(g, [x, y0 + 0.55, 0], [x, top + 0.55, -D + 0.5], 0.03);
    for (let r = 0; r < rows; r += 2) rod(g, [x, y0 + r * rise, -r * run - 0.2], [x, y0 + r * rise + 1.1, -r * run - 0.2], 0.03);
  }
  // Front skirt of sponsor boards.
  if (o.skirt !== false && y0 - lo > 0.9) {
    const bh = Math.min(1.1, y0 - lo - 0.2), nb = Math.max(1, Math.round(w / (bh * 4))), bw = w / nb;
    g.flat(0x23272d, 0.85).panel(-h, Math.max(lo, y0 - bh - 0.5), h, y0 - 0.05, 0.06);
    for (let i = 0; i < nb; i++) cloth(g, Y.img(brand), -h + i * bw + 0.05, y0 - 0.12 - bh, -h + (i + 1) * bw - 0.05, y0 - 0.12, 0.08, { em: 0.1, sag: 0.02 });
  }

  const roof = o.roof ?? 'none', clear = o.clear ?? 2.9;
  const nb = Math.max(1, Math.round(w / 6)), bw = w / nb, B = (i: number) => -h + i * bw;
  if (roof !== 'none') {
    const yb = top + clear, yf = yb + 0.9, zf = 0.9, zb = -D - 0.5;
    const ry = (z: number) => yb + ((yf - yb) * (z - zb)) / (zf - zb);
    for (let i = 0; i <= nb; i++) {
      const x = B(i);
      // Rear mast with a raking back stay.
      paint(g, 0x8e959c); column(g, x, lo, yb + 1.6, zb, 0.36, 0.4);
      if (o.drop === undefined) { g.bar([x, yb - 1.2, zb], [x, lo, zb - 2.2], 0.18, 0.22); g.bar([x, lo + 0.3, zb], [x, lo + 0.3, zb - 2.2], 0.16); }
      else g.bar([x, yb - 2.4, zb], [x, yb - 0.9, zb + 1.6], 0.16, 0.2);
      if (o.drop === undefined) conc(g).cbox(x, lo, zb - 1.1, 0.9, 0.5, 3.0, 0.04, 0.7);
      // Tapered cantilever rafter.
      galv(g, ALU);
      girder(g, [x, yb - 1.3, zb], [x, yf - 0.35, zf], [x, yb, zb], [x, yf, zf], 7, 0.14, 0.07);
      rod(g, [x, yb + 1.6, zb], [x, ry(zf - 1.5), zf - 1.5], 0.035);
    }
    galv(g, 0xa8acb0);
    for (let k = 1; k <= 4; k++) { const z = zb + ((zf - zb) * k) / 5; g.bx(-h, ry(z) - 0.02, z - 0.05, h, ry(z) + 0.12, z + 0.05); }
    for (let i = 0; i < nb; i++) {
      const a = B(i), b = B(i + 1);
      if (roof === 'sail') g.m(S.cloth, 0xb4b2ab).grid(5, 4, (u, v) => { const z = zf + (zb - zf) * v; return [a + u * bw, ry(z) + 0.14 + 0.7 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), z]; }, bw, D, true);
      else g.m(M.corrugated, scaleHex(0x8f959b, R.r(0.92, 1.05))).grid(3, 3, (u, v) => { const z = zf + (zb - zf) * v; return [a + u * bw, ry(z) + 0.14, z]; }, bw, D, true);
      // Batten lights under the roof.
      for (const t of [0.35, 0.72]) {
        const z = zb + (zf - zb) * t, y = ry(z) - 0.25;
        g.flat(0x30343a).bx(a + bw * 0.3, y, z - 0.08, b - bw * 0.3, y + 0.08, z + 0.08);
        g.glow(LAMP, 5).under(a + bw * 0.32, z - 0.06, b - bw * 0.32, z + 0.06, y - 0.01);
        Y.lamp(f.p((a + b) / 2, y - 0.6, z + 0.4), 9, 7);
      }
      Y.lamp(f.p((a + b) / 2, y0 + 2.2, 3.5), 16, 10);
      if (i % 2 === 0) Y.head(f.at(a + 0.4, yf - 0.75, zf - 0.1, up * 0.35), 0.75, 0.9);
      g.f = f;
    }
    // Front edge truss carrying the fascia.
    galv(g, ALU); truss(g, [-h, yf - 0.2, zf], [h, yf - 0.2, zf], 0.45, 0.6, { bay: 1.0 });
    const fas = o.fascia ?? brand;
    for (let i = 0; i < nb; i++) board(g, Y.img(fas), B(i) + 0.15, yf - 0.75, B(i + 1) - 0.15, yf - 0.75 + (bw - 0.3) / 4.6, zf + 0.32, 0.12);
  } else if (o.masts !== false) {
    for (let i = 0; i <= nb; i += nb > 2 ? 2 : 1) {
      const x = Math.max(-h + 1, Math.min(h - 1, B(i) + (nb > 2 ? bw / 2 : 0)));
      galv(g, ALU); truss(g, [x, lo, -D - 0.4], [x, top + 4.6, -D - 0.4], 0.4, 0.4, { bay: 0.8, faces: 2 });
      paint(g, FRAME).bx(x - 1.1, top + 4.4, -D - 0.3, x + 1.1, top + 4.5, -D - 0.15);
      for (const dx of [-0.6, 0.6]) Y.head(f.at(x + dx, top + 4.85, -D - 0.1, up * 0.3), 0.8, 1.0);
      Y.lamp(f.p(x, top + 3.5, -D / 2 + 1.5), 30, 13);
      g.f = f;
    }
  }
  if (roof === 'none') {
    // Boards along the back rail.
    const k = Math.max(1, Math.round(w / 4.4)), kw = w / k;
    for (let i = 0; i < k; i++) {
      cloth(g, Y.img(o.fascia ?? brand), -h + i * kw + 0.05, top + 0.1, -h + (i + 1) * kw - 0.05, top + 1.15, -D + 0.03, { em: 0.1, sag: 0.01 });
      if (o.masts === false && i % 2 === 0) Y.lamp(f.p(-h + (i + 1) * kw, top + 3, 2), 24, 12);
    }
  }
  if (o.stair !== false && y0 - lo > 0.8) {
    const x0 = up * h, len = (y0 - lo) * 1.35;
    g.f = f; galv(g); stair(g, x0 + up * len, lo, x0, y0, -0.75, 1.3);
  }
  g.f = I;
}

/** Elevated broadcast and viewing walkway on truss towers. */
export function walkway(Y: Yard, f: Xf, w: number, H: number, side: number, brand: string, o: { drop?: number; crew?: boolean; roof?: boolean; stair?: boolean } = {}) {
  const g = Y.g, R = Y.rng; g.f = f;
  const h = w / 2, d = 2.6, lo = -(o.drop ?? 0), up = Line.up(side), roof = o.roof !== false;
  const n = Math.max(1, Math.round(w / 9)), st = w / n;
  for (let i = 0; i <= n; i++) {
    const x = -h + 0.5 + ((w - 1) * i) / n;
    galv(g, ALU);
    for (const z of [-0.5, -d + 0.5]) truss(g, [x, lo, z], [x, roof ? H + 3.2 : z < -1 ? H + 2.6 : H, z], 0.6, 0.6, { bay: 0.9, faces: i % 2 ? 2 : 4 });
    if (roof) truss(g, [x, H + 3.2, -d + 0.2], [x, H + 3.2, 0.3], 0.4, 0.4, { bay: 0.8, faces: 2 });
    else { Y.head(f.at(x, H + 2.95, -d + 0.6, up * 0.3), 0.8, 0.9); Y.lamp(f.p(x, H + 2.5, 0.5), 16, 9); g.f = f; }
    g.bar([x, H - 2.4, -d + 0.5], [x, H - 0.9, -0.5], 0.1);
    if (!o.drop) for (const z of [-0.5, -d + 0.5]) ballast(g, x, lo, z, 1.1, 0.6, 1.0);
    if (i < n) { galv(g); rod(g, [x, lo + 0.5, -d + 0.5], [x + st * 0.95, H - 1, -d + 0.5], 0.04); rod(g, [x + st * 0.95, lo + 0.5, -d + 0.5], [x, H - 1, -d + 0.5], 0.04); }
  }
  galv(g, ALU);
  for (const z of [-0.3, -d + 0.3]) truss(g, [-h, H - 0.5, z], [h, H - 0.5, z], 0.5, 0.9, { bay: 1.2, faces: z < -1 ? 2 : 4 });
  if (roof) truss(g, [-h, H + 3.2, 0.1], [h, H + 3.2, 0.1], 0.4, 0.4, { bay: 1.0, faces: 2 });
  truss(g, [-h, roof ? H + 3.2 : H + 2.4, -d], [h, roof ? H + 3.2 : H + 2.4, -d], 0.4, 0.4, { bay: 1.2, faces: 2 });
  g.m(M.timber, 0x7d6a52).bx(-h, H - 0.06, -d, h, H, 0.1);
  galv(g); rail(g, [-h, H, 0.05], [h, H, 0.05]); rail(g, [-h, H, -d], [h, H, -d]); rail(g, [-h, H, 0], [-h, H, -d]); rail(g, [h, H, 0], [h, H, -d]);
  const nb = Math.max(1, Math.round(w / 4.4)), bw = w / nb;
  for (let i = 0; i < nb; i++) {
    const a = -h + i * bw;
    board(g, Y.img(brand), a + 0.05, H - 1.12, a + bw - 0.05, H - 0.02, 0.14, 0.12);
    if (roof) {
      g.m(M.corrugated, 0x7f868d).quad2([a, H + 3.55, 0.5], [a + bw, H + 3.55, 0.5], [a + bw, H + 3.4, -d - 0.3], [a, H + 3.4, -d - 0.3]);
      g.glow(LAMP, 5).bx(a + bw * 0.3, H + 3.3, -1.3, a + bw * 0.7, H + 3.36, -1.2);
      Y.lamp(f.p(a + bw / 2, H + 2.6, -0.6), 8, 6);
      if (i % 2 === 0) Y.head(f.at(a + bw / 2, H + 2.7, 0.2, up * 0.4), 0.7, 0.9);
    }
    if (i % 2 === 0) Y.lamp(f.p(a + bw / 2, H, 4), 20, 11);
    g.f = f;
  }
  for (let x = -h + 0.8; x < h - 0.6; x += R.r(0.7, 1.3)) {
    if (o.crew && Math.round(x - -h) % 9 === 4) {
      const cf = f.at(x, H, -0.7, up * 0.7);
      g.in(cf, () => { g.flat(0x1c1d1f).cyl(0, 0, 0, 0.08, 1.2, 6); g.flat(0x9a9da0, 0.5).bx(-0.16, 1.2, -0.4, 0.16, 1.55, 0.3); g.flat(0x202124, 0.4).bx(-0.2, 1.2, 0.3, 0.2, 1.58, 1.0); g.glow(0xff2a1a, 4).bx(-0.04, 1.58, -0.2, 0.04, 1.66, -0.12); });
      Y.crew(cf, 0, 0, -0.8); x += 1.2; continue;
    }
    Y.person(f, x, H, -R.r(0.35, 0.6), R.r(-0.3, 0.3) + up * 0.3, R.pick(POSES));
    if (R.p(0.5)) Y.person(f, x + 0.3, H, -R.r(1.2, 1.6), R.r(-0.3, 0.3) + up * 0.3, R.pick(POSES));
  }
  if (!o.drop) {
    // Bleacher steps under the walkway.
    for (let r = 0; r < (H < 3.4 ? 2 : 3); r++) {
      const y = 0.9 + r * 0.45, z = -0.1 - r * 0.8;
      g.flat(0x5a5e63, 0.6).bx(-h + 1, y - 0.45, z - 0.8, h - 1, y, z, 8, 0.7);
      for (let x = -h + 1.4; x < h - 1.2; x += R.r(0.65, 1.0)) Y.person(f, x, y, z - 0.4, R.r(-0.3, 0.3) + up * 0.3, R.pick(POSES));
    }
    g.flat(0x23272d, 0.85).panel(-h + 1, 0, h - 1, 0.5, -0.1);
    Y.lamp(f.p(0, 3, 3), 25, 14);
    // Switchback stair tower at the upstream end.
    const x = up * (h + 1.6); g.f = f; galv(g);
    if (o.stair === false) { g.f = I; return; }
    scaffold(g, x - 1.5, x + 1.5, -d, 0, 0, H, 3, 2, 0.045);
    const fl = Math.max(1, Math.round(H / 2.4));
    for (let i = 0; i < fl; i++) { const s2 = i % 2 ? 1 : -1; stair(g, x - s2 * 1.3, (H * i) / fl, x + s2 * 1.3, (H * (i + 1)) / fl, i % 2 ? -0.7 : -1.9, 1.0); }
  }
  g.f = I;
}
