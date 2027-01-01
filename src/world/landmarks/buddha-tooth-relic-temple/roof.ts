// Swept Tang roofs.
import { ringCCW, type Surface, type Vec2 } from '../_kit/kit';
import type { G, P } from './g';
import { M, TILE } from './mats';

/** Outline of the union of axis-aligned rectangles [x0, x1, z0, z1]; must form one piece without holes. */
export function union(rs: readonly (readonly [number, number, number, number])[]): Vec2[] {
  const uniq = (v: number[]) => [...new Set(v.map((q) => Math.round(q * 1000) / 1000))].sort((a, b) => a - b);
  const X = uniq(rs.flatMap((r) => [r[0], r[1]])), Z = uniq(rs.flatMap((r) => [r[2], r[3]]));
  const on = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= X.length - 1 || j >= Z.length - 1) return false;
    const x = (X[i] + X[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2;
    return rs.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
  };
  const next = new Map<string, [number, number]>();
  let start: [number, number] = [0, 0];
  const add = (a: number, b: number, c: number, d: number) => { next.set(`${a},${b}`, [c, d]); start = [a, b]; };
  for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
    if (!on(i, j)) continue;
    if (!on(i, j + 1)) add(i, j + 1, i + 1, j + 1);
    if (!on(i + 1, j)) add(i + 1, j + 1, i + 1, j);
    if (!on(i, j - 1)) add(i + 1, j, i, j);
    if (!on(i - 1, j)) add(i, j, i, j + 1);
  }
  const pts: [number, number][] = [];
  let p = start;
  do { pts.push(p); p = next.get(`${p[0]},${p[1]}`)!; } while (p[0] !== start[0] || p[1] !== start[1]);
  const n = pts.length;
  return pts.filter((q, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; return (q[0] - a[0]) * (b[1] - q[1]) !== (q[1] - a[1]) * (b[0] - q[0]); })
    .map(([i, j]) => [X[i], Z[j]] as Vec2);
}

/** Mitred offset of a CCW rectilinear ring (positive outward). */
export function inset(r: readonly Vec2[], d: number): [number, number][] {
  const n = r.length;
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n];
    const l0 = Math.hypot(p[0] - a[0], p[1] - a[1]), l1 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    return [p[0] + (-(p[1] - a[1]) / l0 - (b[1] - p[1]) / l1) * d, p[1] + ((p[0] - a[0]) / l0 + (b[0] - p[0]) / l1) * d];
  });
}

export interface Edge { a: Vec2; b: Vec2; len: number; c0: number; c1: number; i: number }
/** Edges of a ring; c0/c1 are +1 for convex, -1 for concave, 0 for open ends. */
export function edges(ring: readonly Vec2[]): Edge[] {
  const r = ringCCW(ring), n = r.length;
  const turn = (i: number) => {
    const a = r[(i + n - 1) % n], p = r[i], b = r[(i + 1) % n];
    const cr = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
    return Math.abs(cr) < 1e-6 ? 0 : cr < 0 ? 1 : -1;
  };
  return r.map((a, i) => {
    const b = r[(i + 1) % n];
    return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]), c0: turn(i), c1: turn((i + 1) % n), i };
  });
}

export interface Slope {
  run: number; rise: number;
  /** concave sweep 0..1 */
  curve?: number;
  /** corner lift in metres and its reach along the eave */
  lift?: number; reach?: number;
  /** soffit depth from the lip; 0 for none */
  soffit?: number;
  thick?: number;
  light?: number;
  lip?: boolean;
  segs?: number;
  /** model individual tile ends and rafter tails (roofs seen from close by) */
  fine?: boolean;
}

/** Height of the swept profile at fraction t (0 lip → 1 top). */
const prof = (t: number, k: number) => (1 - k) * t + k * t * t;

function lipLift(o: Slope, x: number, len: number, c0: number, c1: number) {
  const L = o.lift ?? 0.45;
  if (!L) return 0;
  const R = Math.min(o.reach ?? 4.5, c0 > 0 && c1 > 0 ? len / 2 : len);
  let f = 0;
  if (c0 > 0) f = Math.max(f, 1 - x / R);
  if (c1 > 0) f = Math.max(f, 1 - (len - x) / R);
  return L * f * f;
}

/**
 * One roof face in the current frame: lip from x=0 to len at z=0, y=0, rising inward (-z).
 * e0/e1: mitre at each end (+1 hip, -1 valley, 0 straight).
 */
export function face(g: G, len: number, e0: number, e1: number, o: Slope, l0 = e0, l1 = e1) {
  const k = o.curve ?? 0.6, run = o.run, rise = o.rise;
  const nv = o.segs ?? [5, 2, 1][g.lod];
  const R = Math.min(o.reach ?? 4.5, l0 > 0 && l1 > 0 ? len / 2 : len);
  const xs: number[] = [0];
  if (g.lod < 2 && (o.lift ?? 0.45) > 0) {
    const st = g.lod === 0 ? [0.2, 0.45, 0.72, 1] : [0.4, 1];
    if (l0 > 0) for (const f of st) xs.push(f * R);
    if (l1 > 0) for (const f of [...st].reverse()) xs.push(len - f * R);
  }
  xs.push(len);
  const X = xs.filter((x, i) => i === 0 || i === xs.length - 1 ? true : x > xs[i - 1] + 0.05 && x < len - 0.05);
  const N = X.length;
  const uo = -len / 2 + TILE / 2;
  const th = o.thick ?? 0.42;
  const slopeLen = Math.hypot(run, rise);
  const pt = (i: number, t: number): [number, number, number] => {
    const d = t * run, a = e0 * d, b = len - e1 * d;
    const x = a + ((b - a) * X[i]) / len;
    // fade lift with depth so hips stay straight-ish; both faces agree along the mitre
    const fade = Math.max(0, 1 - t * 1.25);
    return [x, rise * prof(t, k) + lipLift(o, X[i], len, l0, l1) * fade * fade, -d];
  };
  const li0 = g.li, ao0 = g.ao, light = o.light ?? 1;
  // tiles
  g.use(M.tile);
  let prev: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const t = j / nv, cur: number[] = [];
    const sl = (rise * ((1 - k) + 2 * k * t)) / run, nl = Math.hypot(1, sl);
    for (let i = 0; i < N; i++) {
      const p = pt(i, t);
      g.li = (0.12 * (1 - t) ** 3 + 0.01) * light; g.ao = j === nv ? 0.85 : 1;
      cur.push(g.v(p[0], p[1], p[2], 0, 1 / nl, sl / nl, p[0] + uo, t * slopeLen));
      if (j && i) g.q(prev[i - 1], prev[i], cur[i], cur[i - 1]);
    }
    prev = cur;
  }
  // modelled barrel rolls on the nearest roofs
  if (o.fine && len > 3 && run > 1.2) g.more('ultra', (d) => {
    d.ao = 1; d.li = 0.03 * light;
    for (let u = Math.ceil((uo + 0.3) / TILE - 0.5) + 0.5; u * TILE - uo < len - 0.3; u++) {
      const x = u * TILE - uo;
      let i = 0; while (i < N - 2 && X[i + 1] < x) i++;
      const at = (t: number) => {
        const dd = t * run, a = e0 * dd, b = len - e1 * dd;
        if (x < a + 0.25 || x > b - 0.25) return null;
        const fade = Math.max(0, 1 - t * 1.25);
        return rise * prof(t, k) + lipLift(o, x, len, l0, l1) * fade * fade;
      };
      const T = Math.min(1, 1.6 / run);
      for (let j = 0; j < 2; j++) {
        const t0 = (T * j) / 2, t1 = (T * (j + 1)) / 2, y0 = at(t0), y1 = at(t1);
        if (y0 === null || y1 === null) break;
        const z0 = -t0 * run, z1 = -t1 * run, w = 0.07;
        d.quad(M.ridge, [x - w, y0 - 0.02, z0], [x, y0 + 0.07, z0], [x, y1 + 0.07, z1], [x - w, y1 - 0.02, z1]);
        d.quad(M.ridge, [x, y0 + 0.07, z0], [x + w, y0 - 0.02, z0], [x + w, y1 - 0.02, z1], [x, y1 + 0.07, z1]);
      }
    }
  });
  const lip = X.map((_, i) => pt(i, 0));
  const strip = (s: Surface, y0: number, y1: number, dz: number, v0: number, v1: number) => {
    g.use(s);
    let a = -1, b = -1;
    for (let i = 0; i < N; i++) {
      const [x, y] = lip[i];
      const xx = i === 0 ? x - e0 * dz : i === N - 1 ? x + e1 * dz : x;
      const A = g.v(xx, y + y0, dz, 0, 0, 1, xx + uo, v0), B = g.v(xx, y + y1, dz, 0, 0, 1, xx + uo, v1);
      if (i) g.q(a, A, B, b);
      a = A; b = B;
    }
  };
  if (o.lip !== false) {
    g.ao = 0.9;
    if (g.lod === 2) { g.li = 0.5 * light; strip(M.ends, -th, 0.08, 0, 0, 1); }
    else {
      const fine = o.fine && g.lod === 0 && len > 1.5 && (o.soffit ?? run * 0.6) > 0.8;
      g.li = 0.45 * light; strip(fine ? M.lipBack : M.ends, -0.14, 0.12, 0.04, 0, fine ? 0.26 : 1);
      g.li = 0.8 * light; strip(fine ? M.tipBack : M.tips, -th, -0.14, fine ? -0.5 : -0.1, 0, fine ? 0.28 : 1);
      const tails = (g: G, disc: boolean) => {
        let i = 0;
        for (let u = Math.ceil((uo + 0.3) / TILE - 0.5) + 0.5; u * TILE - uo < len - 0.3; u++) {
          const x = u * TILE - uo;
          while (i < N - 2 && X[i + 1] < x) i++;
          const y = lip[i][1] + ((lip[i + 1][1] - lip[i][1]) * (x - X[i])) / (X[i + 1] - X[i]);
          g.ao = 0.9;
          if (disc) {
            g.li = 0.25 * light; g.use(M.tileEnd);
            const cy = y + 0.003, c0 = g.v(x, cy, 0.08, 0, 0, 1, 0, 0);
            let p0 = -1;
            for (let s = 0; s <= 8; s++) {
              const a = (s / 8) * Math.PI * 2, sx = Math.cos(a), sy = Math.sin(a);
              const v = g.v(x + sx * 0.075, cy + sy * 0.075, 0.05, sx * 0.5, sy * 0.5, 0.85, sx * 0.1, sy * 0.1);
              if (s) g.tri(c0, p0, v);
              p0 = v;
            }
          }
          // rafter tail with a small painted centre
          const zf = disc ? -0.1 : 0.0, yb = disc ? y - th : y - th - 0.06;
          g.li = 0.6 * light;
          g.box(M.rafter, x - 0.06, x + 0.06, yb, yb + 0.13, -0.9, zf, 'kt');
          g.front(M.rafterTip, x - 0.035, x + 0.035, yb + 0.03, yb + 0.1, zf + 0.005);
        }
      };
      if (fine) tails(g, true);
      else if (len > 3 && (o.soffit ?? run * 0.6) > 1.5) g.more('high', (d) => tails(d, false));
    }
  }
  const so = len < 1.5 ? 0 : o.soffit ?? run * 0.6;
  if (so > 0) {
    g.use(M.soffit);
    const t1 = Math.min(1, so / run), ts = g.lod === 0 ? [0, t1 * 0.45, t1] : [0, t1];
    prev = [];
    for (let j = 0; j < ts.length; j++) {
      const cur: number[] = [], f = ts[j] / t1;
      for (let i = 0; i < N; i++) {
        const p = pt(i, ts[j]);
        g.li = (0.15 + 0.7 * f) * light; g.ao = 0.75 - 0.2 * f;
        cur.push(g.v(p[0], p[1] - th, p[2] - (j ? 0 : o.fine && g.lod === 0 && so > 0.8 && o.lip !== false ? 0.5 : 0.1), 0, -1, 0.2, p[0] + uo, ts[j] * run));
        if (j && i) g.q(prev[i], prev[i - 1], cur[i - 1], cur[i]);
      }
      prev = cur;
    }
  }
  // hip ridge along the right end
  if (e1 > 0 && g.lod < 2) {
    g.li = 0.04 * light; g.ao = 1;
    const path: P[] = [];
    const m = g.lod === 0 ? 5 : 2;
    for (let j = 0; j <= m; j++) { const p = pt(N - 1, j / m); path.push([p[0], p[1] - 0.08, p[2]]); }
    g.beam(M.ridge, path, 0.32, 0.34);
    if (g.lod === 0) {
      g.beam(M.ridge, path.map((p) => [p[0], p[1] + 0.34, p[2]] as P), 0.2, 0.1);
      // ridge beast at the corner, facing outward
      const p = pt(N - 1, Math.min(0.3, 0.45 / run));
      g.at(p[0], p[1] + 0.2, p[2], Math.PI / 4, () => beast(g, 0.8));
      if (o.lip !== false && (o.lift ?? 0.45) > 0.3) bell(g, lip[N - 1][0] - 0.35, lip[N - 1][1] - th, -0.35);
    }
  }
  g.li = li0; g.ao = ao0;
}

/** Small seated ridge ornament facing +z. */
function beast(g: G, k: number) {
  g.cyl(M.ridge, 0, 0, 0, 0.18 * k, 0.2 * k, 6, 0.17 * k);
  g.blob(M.ridge, 0, 0.36 * k, 0, 0.15 * k, 0.26 * k, 0.2 * k, 6, 4);
  g.blob(M.ridge, 0, 0.62 * k, 0.1 * k, 0.12 * k, 0.12 * k, 0.15 * k, 6, 3);
  g.front(M.gold, -0.06 * k, 0.06 * k, 0.3 * k, 0.42 * k, 0.21 * k);
}

function bell(g: G, x: number, y: number, z: number) {
  g.ao = 0.8; g.li = 0.3;
  g.cbox(M.bronze, x, 0.04, y - 0.4, y, z - 0.02, z + 0.02, 'bt');
  g.cyl(M.bronze, x, z, y - 0.65, y - 0.4, 0.13, 5, 0.06);
}

/** lightAt multiplies `light` on one edge. */
export interface Skirt extends Slope { over: number; skip?: (e: Edge) => boolean; capTop?: Surface; rim?: boolean; lightAt?: (e: Edge) => number }
const edgeSlope = (o: Skirt, e: Edge): Slope => ({ soffit: o.over + 0.05, ...o, light: (o.light ?? 1) * (o.lightAt?.(e) ?? 1) });

/** Skirt roof around a wall ring. Returns the top ring. */
export function skirt(g: G, wall: readonly Vec2[], y: number, o: Skirt): Vec2[] {
  const outer = inset(ringCCW(wall), o.over);
  const ao = g.ao, li = g.li;
  for (const e of edges(outer)) {
    if (o.skip?.(e)) continue;
    g.along(e.a, e.b, y, (len) => {
      face(g, len, e.c0, e.c1, edgeSlope(o, e));
      if (o.rim !== false && g.lod < 2) {
        // pale coping where the slope meets the wall above
        g.li = 0.03 * (o.light ?? 1);
        const a = e.c0 * o.run, b = len - e.c1 * o.run;
        if (b > a + 0.1) g.box(M.ridgeLight, a, b, o.rise - 0.1, o.rise + 0.16, -o.run - 0.15, -o.run + 0.12, 'blr');
      }
    });
  }
  g.ao = ao; g.li = li;
  const top = inset(outer, -o.run);
  if (o.capTop) cap(g, o.capTop, top, y + o.rise - 0.02);
  return top;
}
export function cap(g: G, s: Surface, r: readonly Vec2[], y: number, down = false) {
  g.ao = 0.9; g.li = Math.min(g.li, 0.1);
  g.kit((b) => b.cap(s, r, y, down));
}

/** Hipped or pyramidal roof over an eave rectangle of half sizes hx, hz. */
export function hip(g: G, cx: number, cz: number, y: number, hx: number, hz: number, o: Omit<Slope, 'run'> & { run?: number; ridge?: boolean }) {
  const run = o.run ?? Math.min(hx, hz) - 0.02;
  const r: Vec2[] = [[cx - hx, cz + hz], [cx + hx, cz + hz], [cx + hx, cz - hz], [cx - hx, cz - hz]];
  for (const e of edges(r)) g.along(e.a, e.b, y, (len) => face(g, len, 1, 1, { soffit: run, ...o, run }));
  const lx = hx - run, lz = hz - run;
  if (o.ridge !== false && Math.max(lx, lz) > 0.3 && Math.min(lx, lz) < 0.2) {
    g.ao = 1; g.li = 0.04;
    if (g.lod < 2) g.box(M.ridge, cx - lx - 0.2, cx + lx + 0.2, y + o.rise - 0.15, y + o.rise + 0.45, cz - lz - 0.2, cz + lz + 0.2, 'b');
  } else if (lx > 0.2 && lz > 0.2) g.flat(M.deck, cx - lx, cx + lx, cz - lz, cz + lz, y + o.rise);
}

/**
 * Hip-and-gable (xieshan) roof with its main ridge along local x.
 * hx, hz: half sizes at the eave.
 */
export function xieshan(g: G, cx: number, cz: number, y: number, hx: number, hz: number, o: Omit<Slope, 'run'> & { chiwen?: number; gable?: Surface; split?: number }) {
  const sp = o.split ?? 0.42, r1 = hz * sp;
  const k = o.curve ?? 0.6;
  const h1 = o.rise * prof(sp, k), h2 = o.rise - h1;
  const r: Vec2[] = [[-hx, hz], [hx, hz], [hx, -hz], [-hx, -hz]];
  g.push(cx, y, cz);
  for (const e of edges(r)) g.along(e.a, e.b, 0, (len) => face(g, len, 1, 1, { ...o, run: r1, rise: h1, curve: 0.25, segs: [3, 1, 1][g.lod], soffit: o.soffit ?? r1 }));
  const ux = hx - r1, uz = hz - r1, gh = ux - 0.25;
  const up: Slope = { run: uz, rise: h2, curve: 0.5, lift: 0, soffit: 0, lip: false, light: o.light, segs: [4, 2, 1][g.lod] };
  g.at(-gh - 0.35, h1, uz, 0, () => face(g, 2 * gh + 0.7, 0, 0, up));
  g.at(gh + 0.35, h1, -uz, Math.PI, () => face(g, 2 * gh + 0.7, 0, 0, up));
  const sag = (t: number) => h1 + h2 * prof(t, 0.5);
  for (const sx of [-1, 1]) g.at(sx * gh, 0, 0, (sx * Math.PI) / 2, () => {
    g.ao = 0.8; g.li = 0.5 * (o.light ?? 1);
    const n = g.lod === 0 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, w0 = uz * (1 - t0), w1 = uz * (1 - t1);
      g.quad(o.gable ?? M.redDark, [-w0, sag(t0) - 0.05, 0], [w0, sag(t0) - 0.05, 0], [w1 + 0.01, sag(t1), 0], [-w1 - 0.01, sag(t1), 0]);
      if (g.lod < 2) {
        g.ao = 1; g.li = 0.05;
        for (const s of [-1, 1]) {
          const A: P = [s * w0, sag(t0) - 0.12, 0.35], B: P = [s * w1, sag(t1) - 0.12, 0.35];
          g.beam(M.ridge, [A, B], 0.3, 0.4, true, true);
        }
        g.ao = 0.8; g.li = 0.5 * (o.light ?? 1);
      }
    }
    g.li = 0.05; g.ao = 1;
    if (g.lod < 2) g.box(M.ridge, -uz, uz, h1 - 0.1, h1 + 0.22, -0.1, 0.25, 'bk');
    if (g.lod === 0) {
      g.li = 0.4;
      for (const s of [-1, 1]) g.at(s * (uz - 0.2), h1 + 0.1, 0.35, 0, () => beast(g, 1.1));
      // hanging gable ornament
      g.plate(M.gold, [[0, h1 + h2 * 0.35], [0.28, h1 + h2 * 0.62], [0, h1 + h2 * 0.9], [-0.28, h1 + h2 * 0.62]], 0, 0.06);
    }
  });
  g.ao = 1; g.li = 0.04;
  g.box(M.ridge, -gh - 0.4, gh + 0.4, o.rise - 0.15, o.rise + 0.4, -0.2, 0.2, 'b');
  if (g.lod === 0) g.box(M.ridge, -gh - 0.3, gh + 0.3, o.rise + 0.4, o.rise + 0.52, -0.12, 0.12, 'b');
  if (o.chiwen) for (const s of [-1, 1]) chiwen(g, s * (gh + 0.1), o.rise + 0.1, s, o.chiwen);
  g.pop();
}

/** Owl-tail ridge ornament: a broad upright fin whose tip hooks back over the ridge. */
function chiwen(g: G, x: number, y: number, s: number, h: number) {
  g.li = 0.8; g.ao = 1;
  if (g.lod === 2) { g.box(M.gold, x - h * 0.25, x + h * 0.25, y, y + h, -0.15, 0.15, 'b'); return; }
  // [height, outer edge, inner edge] in units of h, measured inward from the ridge end
  const rows: [number, number, number][] = [[-0.15, -0.3, 0.3], [0.2, -0.31, 0.28], [0.42, -0.31, 0.14], [0.58, -0.3, 0.16], [0.72, -0.27, 0.36], [0.84, -0.2, 0.5], [0.93, -0.08, 0.52], [1.0, 0.08, 0.3]];
  const R = g.lod === 0 ? rows : [rows[0], rows[2], rows[4], rows[6], rows[7]];
  const th = 0.13 * h;
  g.at(x, y, 0, s > 0 ? Math.PI : 0, () => {
    for (let i = 0; i < R.length - 1; i++) {
      const [ya, a0, a1] = R[i].map((v) => v * h), [yb, b0, b1] = R[i + 1].map((v) => v * h);
      g.quad(M.gold, [a0, ya, th], [a1, ya, th], [b1, yb, th], [b0, yb, th]);
      g.quad(M.gold, [a1, ya, -th], [a0, ya, -th], [b0, yb, -th], [b1, yb, -th]);
      g.quad(M.gold, [a1, ya, th], [a1, ya, -th], [b1, yb, -th], [b1, yb, th]);
      g.quad(M.gold, [a0, ya, -th], [a0, ya, th], [b0, yb, th], [b0, yb, -th]);
      if (g.lod === 0) for (const k of [-1, 1]) {
        // raised rib following the outer edge
        const r0 = a0 + 0.12 * h, r1 = b0 + 0.12 * h, z = k * (th + 0.03), w = 0.035 * h;
        if (k > 0) g.quad(M.frame, [r0 - w, ya, z], [r0 + w, ya, z], [r1 + w, yb, z], [r1 - w, yb, z]);
        else g.quad(M.frame, [r0 + w, ya, z], [r0 - w, ya, z], [r1 - w, yb, z], [r1 + w, yb, z]);
      }
    }
    const [yt, c0, c1] = R[R.length - 1].map((v) => v * h);
    g.flat(M.gold, c0, c1, -th, th, yt);
    if (g.lod === 0) {
      // scales along the back
      for (let i = 0; i < 7; i++) {
        const yy = (0.05 + i * 0.11) * h, xx = (-0.3 + Math.max(0, i - 4) * 0.04) * h;
        g.plate(M.frame, [[xx + 0.02, yy], [xx + 0.02, yy + 0.09 * h], [xx - 0.06 * h, yy + 0.07 * h]], -th * 0.6, th * 0.6);
      }
    }
  });
}

/** Gilt finial on a roof apex. */
export function finial(g: G, x: number, y: number, z: number, h: number, spire = false) {
  g.ao = 1; g.li = 1.1;
  g.box(M.ridge, x - 0.4, x + 0.4, y - 0.4, y + 0.15, z - 0.4, z + 0.4, 'b');
  const u = h;
  if (g.lod === 2) { g.cyl(M.gold, x, z, y, y + h, spire ? 0.3 : 0.4, 4, 0.05); return; }
  const seg = g.lod === 0 ? 10 : 6;
  if (spire) {
    g.lathe(M.gold, x, y, z, [[0.4, 0], [0.45, 0.3], [0.2, 0.6], [0.24, 0.75], [0.13, 0.9], [0.04, u], [0, u]], seg);
    if (g.lod === 0) for (let i = 0; i < 9; i++) {
      const yy = y + 1.0 + (i * (u - 1.9)) / 9, r = 0.2 - i * 0.013;
      g.lathe(M.gold, x, yy, z, [[r * 0.6, 0], [r, 0.06], [r * 0.6, 0.14]], 8);
    }
  } else {
    g.lathe(M.gold, x, y, z, [[0.3, 0], [0.42, u * 0.15], [0.25, u * 0.3], [0.32, u * 0.45], [0.14, u * 0.6], [0.22, u * 0.72], [0.06, u * 0.9], [0, u]].map(([r, yy]) => [r * u * 0.62, yy] as [number, number]), seg);
    if (g.lod === 0) g.lathe(M.gold, x, y + u * 0.6, z, [[0.1, 0], [0.45 * u * 0.6, 0.06], [0.1, 0.12]], 10);
  }
}

/** Skirt along an open polyline (outward on the +z side of travel); ends are square. */
export function skirtPath(g: G, wall: readonly Vec2[], y: number, o: Skirt) {
  const off = offsetPath(wall, o.over);
  for (const e of pathEdges(off)) g.along(e.a, e.b, y, (len) => {
    face(g, len, e.c0, e.c1, edgeSlope(o, e));
    if (o.rim !== false && g.lod < 2) {
      g.li = 0.03 * (o.light ?? 1);
      g.box(M.ridgeLight, e.c0 * o.run, len - e.c1 * o.run, o.rise - 0.1, o.rise + 0.16, -o.run - 0.15, -o.run + 0.12, 'blr');
    }
  });
}
export function offsetPath(p: readonly Vec2[], d: number): [number, number][] {
  const nrm = (i: number) => { const a = p[i], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  return p.map((q, i) => {
    const A = nrm(Math.max(0, i - 1)), B = i === p.length - 1 || i === 0 ? [0, 0] : nrm(i);
    return [q[0] + (A[0] + B[0]) * d, q[1] + (A[1] + B[1]) * d];
  });
}
export function pathEdges(p: readonly Vec2[]): Edge[] {
  const turn = (i: number) => {
    if (i <= 0 || i >= p.length - 1) return 0;
    const a = p[i - 1], q = p[i], b = p[i + 1];
    return (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) < 0 ? 1 : -1;
  };
  return p.slice(0, -1).map((a, i) => ({ a, b: p[i + 1], len: Math.hypot(p[i + 1][0] - a[0], p[i + 1][1] - a[1]), c0: turn(i), c1: turn(i + 1), i }));
}
