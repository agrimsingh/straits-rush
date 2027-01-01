/** Reusable interior fittings. Templates sit on the +X side (facing -X) around z = 0 unless noted. */
import { type MeshArrays, type Surf, type V3 } from './mesh';
import { Geo, area, lerp, norm, rrect, shade, smooth, type V2 } from './train-geo';
import { mat } from './train-shell';

/** Catmull-Rom resample of a profile. */
function spline(k: V2[], per: number): V2[] {
  const out: V2[] = [], at = (i: number) => k[Math.max(0, Math.min(k.length - 1, i))];
  for (let i = 0; i + 1 < k.length; i++) for (let j = 0; j < per; j++) {
    const t = j / per, f = (c: number) => { const a = at(i - 1)[c], b = at(i)[c], d = at(i + 1)[c], e = at(i + 2)[c]; return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * (b - d) + e - a) * t * t * t); };
    out.push([f(0), f(1)]);
  }
  out.push(k[k.length - 1]);
  return out;
}

/** Moulded seat shell with dished pan and raised side bolsters. */
export function seatTemplate(c: number, w: number, deep: boolean, light = false): MeshArrays {
  const g = new Geo();
  const f: Surf = { c, r: deep ? 0.36 : 0.4 };
  const prof = spline(deep
    ? [[1.01, 0.35], [1.0, 0.4], [1.03, 0.445], [1.12, 0.45], [1.25, 0.425], [1.34, 0.47], [1.375, 0.6], [1.4, 0.78], [1.435, 0.93]]
    : [[1.0, 0.365], [0.995, 0.405], [1.02, 0.44], [1.1, 0.45], [1.24, 0.44], [1.33, 0.455], [1.375, 0.53], [1.4, 0.7], [1.425, 0.85], [1.445, 0.91]], light ? 1 : 2);
  const cols = light ? [-1, -0.85, -0.5, 0, 0.5, 0.85, 1] : [-1, -0.9, -0.7, -0.4, 0, 0.4, 0.7, 0.9, 1], n = prof.length - 1;
  const base = g.count, dish = deep ? 0.035 : 0.016;
  const nrmAt = (i: number): V2 => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [-dy / l, dx / l]; };
  for (let i = 0; i <= n; i++) {
    const [nx, ny] = nrmAt(i), t = i / n, [x, y] = prof[i];
    const occ = 1 - 0.3 * Math.exp(-(((t - 0.58) / 0.12) ** 2)) - (i === 0 ? 0.3 : 0) - 0.12 * smooth(0.9, 1, t);
    const round = deep ? 0.07 * smooth(0.8, 1, t) + 0.03 * (1 - smooth(0, 0.15, t)) : 0;
    for (const s of cols) {
      const k = s * s, off = dish * k * smooth(0.05, 0.3, t) - (Math.abs(s) === 1 ? 0.012 : 0);
      const pinch = 1 - (round * k * k) / (w / 2) * 0.3;
      const tilt = Math.abs(s) === 1 ? s * 0.8 : (-s * 2 * dish * smooth(0.05, 0.3, t)) / (w / 2);
      const m = norm([nx, ny, tilt]);
      // edges fall into the gap between seats
      const edge = Math.abs(s) === 1 ? 0.82 : 1 - 0.06 * k * k;
      g.vert({ ...f, ao: occ * edge }, x + nx * off, y + ny * off - round * k * 0.5, (s * w) / 2 * pinch, m[0], m[1], m[2], s * w, t);
    }
  }
  const C = cols.length;
  for (let i = 1; i <= n; i++) for (let j = 1; j < C; j++) { const q = base + i * C + j; g.triF(q - C - 1, q - C, q); g.triF(q - C - 1, q, q - 1); }
  return g.build();
}

/** Strap hanger hanging from the rail at the origin; `drop` is the rail-to-grip distance. Grip lies in the YZ plane. */
export function strapTemplate(c: number, tri: boolean, drop: number, wide = false, dark = false): MeshArrays {
  const g = new Geo();
  const y = -drop, f: Surf = { c, r: 0.32 };
  // closed loop: rounded triangle (wide at the bottom) or tall trapezoid
  let loop: V2[];
  if (tri) {
    const hw = 0.064, H = 0.105;
    const corners: V2[] = [[0, 0.02], [hw + 0.02, -H], [-hw - 0.02, -H]];
    loop = [];
    for (let i = 0; i < 3; i++) {
      const A = corners[(i + 2) % 3], B = corners[i], Cc = corners[(i + 1) % 3], k = i ? 0.22 : 0.3;
      const p: V2 = [lerp(B[0], A[0], k), lerp(B[1], A[1], k)], q: V2 = [lerp(B[0], Cc[0], k), lerp(B[1], Cc[1], k)];
      for (let j = 0; j <= 2; j++) { const t = j / 2; loop.push([lerp(lerp(p[0], B[0], t), lerp(B[0], q[0], t), t), lerp(lerp(p[1], B[1], t), lerp(B[1], q[1], t), t)]); }
    }
  } else if (wide) {
    loop = rrect(-0.085, -0.09, 0.085, 0, 0.035, 2).map(([a, b]) => [a * lerp(1.05, 0.8, (b + 0.09) / 0.09), b]);
  } else {
    loop = rrect(-0.058, -0.15, 0.058, 0, 0.022, 1).map(([a, b]) => [a * lerp(1.08, 0.72, (b + 0.15) / 0.15), b]);
  }
  const cy = wide ? -0.045 : -0.075, r = wide ? 0.014 : tri ? 0.011 : 0.009;
  const base = g.count, n = loop.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = loop[i], [pa, pb] = loop[(i + n - 1) % n], [qa, qb] = loop[(i + 1) % n];
    let oz = qb - pb, oy = -(qa - pa); const l = Math.hypot(oz, oy); oz /= l; oy /= l;
    if (oz * a + oy * (b - cy) < 0) { oz = -oz; oy = -oy; }
    for (const [ox, orad] of [[0, 1], [0.9, -0.6], [-0.9, -0.6]]) {
      const m = norm([ox, oy * orad, oz * orad]);
      g.vert({ c: shade(c, orad < 0 ? 0.9 : 1), r: b < cy ? 0.28 : 0.36, ao: orad < 0 ? 0.8 : 1 }, m[0] * r, y + b + m[1] * r, a + m[2] * r, m[0], m[1], m[2], 0, 0);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const A = base + i * 3 + k, B = base + i * 3 + ((k + 1) % 3), Cc = base + ((i + 1) % n) * 3 + ((k + 1) % 3), D = base + ((i + 1) % n) * 3 + k;
    g.triF(A, B, Cc); g.triF(A, Cc, D);
  }
  const web: Surf = { c: wide ? 0x9a9ea2 : tri ? (dark ? 0x2a2b2e : 0xcfcbc0) : 0x202020, r: 0.85 };
  // flat webbing, four sides
  const wz = 0.016, wx = 0.003, top = 0.01, bot = y;
  g.box(web, -wx, bot, -wz, wx, top, wz, 'yY');
  if (tri) g.box(f, -0.008, y + 0.03, -0.019, 0.008, Math.min(0, y + 0.1), 0.019, 'Y');
  else g.cyl({ c, r: 0.4 }, 0, y - 0.01, 0, 0.018, 0.05, 5, true);
  g.tube({ c: 0x9a9ea2, r: 0.3, m: 0.9 }, [0, 0, -0.022], [0, 0, 0.022], 0.024, 5);
  return g.build();
}

/** Centre stanchion, centred exactly on the origin. */
export function centrePole(g: Geo, f: Surf, z: number, top: number, tri: boolean, lod: number) {
  if (lod) { g.cyl(f, 0, 0, z, 0.02, top, 5); return; }
  if (!tri) {
    g.cyl(f, 0, 0, z, 0.019, top, 10);
    g.tube({ c: 0xc9c6bc, r: 0.4 }, [0, 0, z], [0, 0.13, z], 0.045, 10, true, 0.024);
    g.tube({ c: 0xc9c6bc, r: 0.4 }, [0, top - 0.1, z], [0, top, z], 0.024, 10, true, 0.04);
    return;
  }
  g.cyl(f, 0, 0, z, 0.021, 0.66, 10);
  g.cyl(f, 0, 1.86, z, 0.021, top - 1.86, 10);
  g.tube(f, [0, 0, z], [0, 0.14, z], 0.045, 10, false, 0.023);
  g.tube(f, [0, top - 0.08, z], [0, top, z], 0.023, 10, false, 0.045);
  g.tube(f, [0, 0.6, z], [0, 0.74, z], 0.022, 10, true, 0.04);
  g.tube(f, [0, 1.78, z], [0, 1.92, z], 0.04, 10, true, 0.022);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const pts: V3[] = [];
    for (let j = 0; j <= 16; j++) {
      const t = j / 16, y = lerp(0.68, 1.84, t), r = 0.012 + 0.11 * Math.pow(Math.sin(Math.PI * t), 0.5) * (0.9 + 0.2 * t) ;
      pts.push([c * r, y, z + s * r]);
    }
    g.pipe(f, pts, 0.016, 7);
  }
}

/** Draught screen at a bench end, with its stanchion. Template on +X. */
export function screenTemplate(glassOut: Geo, c951: boolean, rail: Surf, railAt: [number, number], top: number): MeshArrays {
  const g = new Geo();
  if (c951) {
    const body: Surf = { c: 0xa3a5a5, r: 0.35 };
    const sh: V2[] = [[1.465, 0.3], [0.965, 0.3], [0.965, 0.52], [0.985, 0.57], [1.24, 0.78], [1.3, 0.86], [1.35, 1.0], [1.465, 1.0]];
    const inner: V2[] = sh.map(([x, y]) => [lerp(x, 1.3, 0.04), lerp(y, 0.55, 0.04)]);
    g.sweep(body, sh, [-0.015, 0.015], area(sh) > 0 ? 1 : -1, { closed: true, soft: 0.4 });
    for (const s of [-1, 1]) {
      g.band(body, sh.map(([x, y]) => [x, y, s * 0.015]), inner.map(([x, y]) => [x, y, s * 0.03]), (p) => [p[0] - 1.3, p[1] - 0.55, s * 0.5], true, false);
      g.poly(body, inner, (x, y) => [x, y, s * 0.03], [0, 0, s]);
    }
  } else {
    const arm: Surf = { c: 0xa4a8ab, r: 0.4 };
    g.solid(arm, [[1.46, 0.33], [1.03, 0.355], [1.0, 0.375], [1.0, 0.405], [1.02, 0.43], [1.12, 0.5], [1.46, 0.56]], -0.02, 0.02, { soft: 0.3 });
    const out: V2[] = [[1.46, 0.56], [1.22, 0.52], [1.2, 0.9], [1.2, 1.45], [1.44, 1.62], [1.46, 1.6]];
    glassOut.poly({ c: 0x30443f, r: 0.05, e: 0.12 * 8 }, out, (x, y) => [x, y, 0], [0, 0, 1]);
    // frosted frit bands
    for (let i = 0; i < 5; i++) {
      const y = 0.68 + i * 0.15, fr: Surf = { c: 0xaab5b6, r: 0.5 };
      for (const s of [-1, 1]) g.q(fr, [1.205, y, s * 0.003], [1.455, y - 0.04, s * 0.003], [1.455, y - 0.015, s * 0.003], [1.205, y + 0.02, s * 0.003], [0, 0, s]);
    }
  }
  return railPath(g, c951, rail, railAt, top);
}

function railPath(g: Geo, c951: boolean, rail: Surf, [rx, ry]: [number, number], top: number) {
  if (c951) {
    g.rod(rail, [[1.0, 0.56, 0], [1.04, 1.2, 0], [1.1, 1.55, 0], [rx + 0.02, ry - 0.12, 0], [rx, ry, 0]], 0.017, 0.2, 8, 4);
    g.tube({ c: 0x8e9296, r: 0.4 }, [1.0, 0.55, 0], [1.004, 0.62, 0], 0.026, 8, true, 0.02);
  } else {
    g.rod(rail, [[1.0, 0.38, 0], [0.975, 0.45, 0], [1.0, 0.72, 0], [1.14, 0.82, 0], [1.1, 1.2, 0], [0.98, 1.62, 0], [rx + 0.08, ry - 0.04, 0], [rx, ry, 0]], 0.017, 0.1, 8, 3);
    g.tube(rail, [rx, ry, 0], [rx, top, 0], 0.012, 6, true);
    g.tube({ c: 0xc9c6bc, r: 0.4 }, [rx, top - 0.07, 0], [rx, top, 0], 0.018, 8, true, 0.04);
  }
  return g.build();
}

/** Vertical grab handle standing off the wall at |x|, optionally over a recess decal. */
export function grabHandle(g: Geo, s: number, x: number, z: number, y0: number, y1: number, recess: Surf | null, rail: Surf) {
  if (recess) g.rx(recess, s * (x - 0.002), y0 - 0.04, y1 + 0.04, z - 0.035, z + 0.035, -s);
  g.rod(rail, [[s * x, y0, z], [s * (x - 0.05), y0, z], [s * (x - 0.05), y1, z], [s * x, y1, z]], 0.014, 0.04, 6, 2);
  // mounting flanges
  for (const y of [y0, y1]) g.tube({ ...rail, ao: 0.85 }, [s * x, y, z], [s * (x - 0.012), y, z], 0.026, 6, false, 0.016);
}

/** Perch seat cushion on a steel carrier. */
export function perch(g: Geo, s: number, x: number, z: number, c: number, k = 1) {
  const M = (p: V2[]): V2[] => p.map(([a, b]) => [s * a, b]);
  // carrier
  g.solid(mat.steel, M([[x, 0.7], [x - 0.13, 0.74], [x - 0.06, 1.02], [x, 1.02]]), z - 0.56 * k, z + 0.56 * k);
  const pad = M([[x - 0.12, 0.76], [x - 0.155, 0.78], [x - 0.155, 0.83], [x - 0.1, 0.99], [x - 0.075, 1.015], [x - 0.055, 1.0]]);
  for (const o of [-0.275, 0.275]) {
    g.sweep({ c: shade(c, 1.05), r: 0.3 }, pad, [z + (o - 0.265) * k, z + (o + 0.265) * k], -s, { caps: true, soft: 0.3 });
  }
}
