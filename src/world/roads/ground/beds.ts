import { hash, lerp } from '../kit/geom';
import type { Planting } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { F_UP, face, M, mat, sty } from './surf';

/** A station of a linear bed: centre, unit normal to the left, half width, ground height. */
export interface Sec { x: number; z: number; nx: number; nz: number; hw: number; y: number; s: number }

/** Resample a polyline into sections every `step` metres. */
export function sections(path: number[], hw: number | ((s: number) => number), y: (x: number, z: number) => number, step = 2): Sec[] {
  const pts: number[] = [path[0], path[1]];
  for (let i = 2; i < path.length; i += 2) {
    const ax = path[i - 2], az = path[i - 1], bx = path[i], bz = path[i + 1], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 1; j <= k; j++) pts.push(lerp(ax, bx, j / k), lerp(az, bz, j / k));
  }
  const n = pts.length / 2, out: Sec[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = pts[b * 2] - pts[a * 2], dz = pts[b * 2 + 1] - pts[a * 2 + 1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if (i) s += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    out.push({ x: pts[i * 2], z: pts[i * 2 + 1], nx: dz, nz: -dx, hw: typeof hw === 'number' ? hw : hw(s), y: y(pts[i * 2], pts[i * 2 + 1]), s });
  }
  return out;
}

const at = (q: Sec, l: number, h: number) => [q.x + q.nx * l, q.y + h, q.z + q.nz * l];

/**
 * Sweep a cross-section along sections. `prof` gives [lateral, height] from right to left over the top.
 * Lateral values are computed per section so widths may vary.
 */
export function sweep(m: MeshBuilder, sec: Sec[], prof: (q: Sec) => number[][], id: number, tint: number | readonly number[] = 1, glow = 0, caps = true, ao = 1) {
  if (sec.length < 2) return;
  const P = sec.map(prof);
  for (let k = 0; k + 1 < P[0].length; k++) {
    const dl = P[0][k + 1][0] - P[0][k][0], dh = P[0][k + 1][1] - P[0][k][1], up = Math.abs(dh) > Math.abs(dl);
    mat(m, id + (up ? F_UP : 0), tint, up ? ao * 0.85 : ao, glow);
    for (let i = 0; i + 1 < sec.length; i++) {
      const a = sec[i], b = sec[i + 1], p0 = P[i][k], p1 = P[i][k + 1], q0 = P[i + 1][k], q1 = P[i + 1][k + 1];
      const nl = -(p1[1] - p0[1]), ny = p1[0] - p0[0];
      const v0 = up ? p0[1] : p0[0], v1 = up ? p1[1] : p1[0];
      face(m, at(a, p0[0], p0[1]), at(b, q0[0], q0[1]), at(b, q1[0], q1[1]), at(a, p1[0], p1[1]), a.nx * nl, ny, a.nz * nl, [a.s, v0, b.s, v0, b.s, v1, a.s, v1]);
    }
  }
  if (!caps) return;
  mat(m, id + F_UP, tint, ao * 0.85, glow);
  for (const [i, j] of [[0, 1], [sec.length - 1, sec.length - 2]]) {
    const q = sec[i], o = sec[j], pr = P[i], lo = Math.min(...pr.map((p) => p[1]));
    for (let k = 0; k + 1 < pr.length; k++) {
      const [l0, h0] = pr[k], [l1, h1] = pr[k + 1];
      if (Math.abs(l1 - l0) < 1e-3) continue;
      face(m, at(q, l0, lo), at(q, l1, lo), at(q, l1, h1), at(q, l0, h0), q.x - o.x, 0, q.z - o.z, [l0, lo, l1, lo, l1, h1, l0, h0]);
    }
  }
}

export type Garden = Required<Planting>;
export const garden = (): Garden => ({ lines: [], plants: [], clearances: [], lawns: [] });

/** Polyline along the sections, pulled in by `trim` at both ends. */
function row(sec: Sec[], l: (q: Sec) => number, h: number, trim = 0) {
  const s0 = sec[0].s + trim, s1 = sec[sec.length - 1].s - trim;
  const cut = (s: number) => {
    let i = 1; while (i < sec.length - 1 && sec[i].s < s) i++;
    const a = sec[i - 1], b = sec[i], t = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s || 1))), p = at(a, l(a), h), q = at(b, l(b), h);
    return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)] as [number, number, number];
  };
  const mid = sec.filter((q, i) => i % 3 === 0 && q.s > s0 + 0.5 && q.s < s1 - 0.5).map((q) => at(q, l(q), h) as [number, number, number]);
  return [cut(s0), ...mid, cut(s1)];
}

/** Clipped hedge drawn by the vegetation renderer. */
export function hedge(g: Garden, sec: Sec[], l: (q: Sec) => number, base: number, seed = 0, trim = 0) {
  g.lines.push({ species: 'hedge-low', points: row(sec, l, base, trim), opts: { seed } });
}

export interface BedOpts { kerb?: number; rim?: number; dark?: boolean; fill?: 'hedge' | 'lawn' | 'mixed'; mix?: string; lod?: number; glow?: number; led?: boolean; seed?: number }

/** Kerbed or raised bed. Its planting goes to the vegetation renderer; the front faces right of travel. */
export function bed(m: MeshBuilder | null, g: Garden, sec: Sec[], o: BedOpts = {}) {
  if (sec.length < 2) return;
  const kerb = o.kerb ?? 0.2, rim = o.rim ?? 0.18, lod = o.lod ?? 0, glow = o.glow ?? 0, seed = o.seed ?? 0;
  const stone = M.dressed + (o.dark ? sty(1) : 0), fill = o.fill ?? 'hedge';
  if (m) {
    sweep(m, sec, (q) => [[-q.hw, -0.1], [-q.hw, kerb], [q.hw, kerb], [q.hw, -0.1]], stone, 1, glow, true);
    sweep(m, sec, (q) => [[-q.hw + rim, kerb + 0.012], [q.hw - rim, kerb + 0.012]], fill === 'lawn' ? M.turf : M.foliage, 0.8, glow * 0.5, false);
  }
  if (m && o.led && !lod) for (const sd of [-1, 1]) {
    mat(m, M.led + F_UP, 1, 1, 1.6);
    for (let i = 0; i + 1 < sec.length; i++) {
      const a = sec[i], b = sec[i + 1], la = sd * (a.hw + 0.01), lb = sd * (b.hw + 0.01);
      face(m, at(a, la, kerb - 0.14), at(b, lb, kerb - 0.14), at(b, lb, kerb - 0.1), at(a, la, kerb - 0.1), a.nx * sd, 0, a.nz * sd);
    }
  }
  if (lod) return;
  const hw = sec[sec.length >> 1].hw, depth = 2 * (hw - rim), len = sec[sec.length - 1].s - sec[0].s;
  // city undergrowth would sit buried inside the kerb
  const inset = Math.min(hw, len / 3);
  g.clearances.push({ corridor: row(sec, () => 0, 0, inset).map((p) => [p[0], p[2]]), halfWidth: hw, affects: 'understory' });
  const scatter = (from: (q: Sec) => number, species: string, gap: number, h0: number) => {
    const rows = Math.max(1, Math.round((hw - rim - from(sec[sec.length >> 1])) / gap));
    for (let r = 0; r < rows; r++) {
      let i = 1, k = 0;
      for (let s = sec[0].s + 0.8 + (r % 2) * gap * 0.5; s < sec[sec.length - 1].s - 0.7; s += gap, k++) {
        while (i < sec.length - 1 && sec[i].s < s) i++;
        const q = sec[i], o = sec[i - 1], t = (s - o.s) / (q.s - o.s || 1), id = seed * 131 + r * 37 + k;
        const f = (r + 0.35 + 0.3 * hash(id, 1)) / rows, a = at(o, lerp(from(o), o.hw - rim, f), kerb), b = at(q, lerp(from(q), q.hw - rim, f), kerb);
        g.plants.push({ species, position: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], height: h0 + 0.5 * hash(id, 2) });
      }
    }
  };
  if (fill === 'lawn') {
    // one level patch per stretch of nearly constant height
    const lift = kerb + (m ? 0.012 : 0), side = (q: Sec, k: number): [number, number] => { const p = at(q, k * (q.hw - rim), 0); return [p[0], p[2]]; };
    for (let i = 0; i + 1 < sec.length;) {
      let j = i + 1;
      while (j + 1 < sec.length && Math.abs(sec[j + 1].y - sec[i].y) < 0.03) j++;
      const run = sec.slice(i, j + 1);
      g.lawns.push({ polygon: [...run.map((q) => side(q, -1)), ...run.reverse().map((q) => side(q, 1))], y: (sec[i].y + sec[j].y) / 2 + lift });
      i = j;
    }
  } else if (fill === 'hedge') {
    if (o.mix) scatter((q) => -q.hw + rim, o.mix, 1.6, 0.8);
    else hedge(g, sec, () => 0, kerb, seed, 0.3);
  } else if (fill === 'mixed') {
    if (depth < 1.5) hedge(g, sec, () => 0, kerb, seed, 0.3);
    else if (o.mix) { hedge(g, sec, (q) => -q.hw + rim + 0.4, kerb, seed, 0.3); scatter((q) => -q.hw + rim + 0.8, o.mix, 1.8, 0.9); }
    else {
      g.lines.push({ species: 'bed-layered', points: row(sec, (q) => -q.hw + rim + 0.9, kerb, 0.3), opts: { flip: true, seed } });
      if (depth > 2.8) scatter((q) => -q.hw + rim + 1.8, 'mix-shrub', 1.8, 1.1);
    }
  }
}

/** Flight of `n` steps rising to the left of the sections, from lateral offset `from`. */
export function flight(m: MeshBuilder, sec: Sec[], from: number, n: number, rise: number, tread: number, landing: number, id: number = M.dressed, glow = 0, led = false) {
  const prof: number[][] = [[from, -0.1]];
  for (let i = 0; i < n; i++) prof.push([from + i * tread, (i + 1) * rise], [from + (i + 1) * tread + (i === n - 1 ? landing : 0), (i + 1) * rise]);
  prof.push([from + n * tread + landing, -0.1]);
  sweep(m, sec, () => prof, id, 1, glow, true);
  if (led) for (let i = 0; i < n; i++) {
    mat(m, M.led + F_UP, 1, 1, 1.5);
    const l = from + i * tread - 0.012, y = (i + 1) * rise - 0.05;
    for (let k = 0; k + 1 < sec.length; k++) {
      const a = sec[k], b = sec[k + 1];
      face(m, at(a, l, y - 0.03), at(b, l, y - 0.03), at(b, l, y), at(a, l, y), -a.nx, 0, -a.nz);
    }
  }
}
