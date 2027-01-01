// White upper storey: paired pilasters, five-light bays under louvred transoms, dentil cornice, vents and sign band.
import type { Vec2 } from '../../_kit/kit';
import { Bv, Bx, F, Hz, Q, glass, mould, on, pierced, reveal, run as sweep, type G } from './geo';
import { RING, RUNS, VENT_W, Y, bayX, hash, lightsIn, openHalf, pierHalf, roomLevel, ventCount, type Run } from './layout';
import { lettering } from './letters';
import { R } from './mat';
import { bed } from './props';

const PD = 0.34;   // projection of the pilasters
const REC = -0.3;  // glass plane
const VZ = 0.12;   // vent course
const BZ = 0.34;   // sign band

const tagged = (b: G, i: number, fn: () => void) => b.shade({ phase: i + 1 }, fn);

function pier(b: G, r: Run, k: number) {
  const x = r.s0 + k * r.step, h = pierHalf(r);
  const x0 = k === 0 ? 0 : x - h, x1 = k === r.n ? r.L : x + h;
  const tall = r.kind === 'pavilion';
  const top = Y.c0;
  const d = tall ? 0.5 : PD;
  // Paired shafts with a shadow gap, on a shared plinth.
  const m = (x0 + x1) / 2;
  b.shade({ ao: 0.6 }, () => F(b, R.wall, m - 0.05, m + 0.05, Y.base, top, d - 0.1));
  Bv(b, R.pier, x0, m - 0.05, Y.base, top, -0.1, d, 0.035);
  Bv(b, R.pier, m + 0.05, x1, Y.base, top, -0.1, d, 0.035);
  Bx(b, R.trim, x0 - (k ? 0.05 : 0), x1 + (k < r.n ? 0.05 : 0), Y.base, Y.floor + 0.3, 0, d + 0.06, 't');
  // Necking and capital.
  Bx(b, R.trim, x0 - (k ? 0.06 : 0), x1 + (k < r.n ? 0.06 : 0), top - 0.24, top, 0, d + 0.07, 'b');
  sweep(b, R.trim, x0, x1, [[d - 0.04, top - 0.5], [d + 0.05, top - 0.44], [d + 0.05, top - 0.36], [d - 0.04, top - 0.33]]);
  // Uplight fitting.
  Bx(b, R.iron, m - 0.14, m + 0.14, Y.floor, Y.floor + 0.14, d + 0.2, d + 0.42, 'k');
  Hz(b, R.lamp, m - 0.12, m + 0.12, d + 0.22, d + 0.4, Y.floor + 0.14);
}

function bay(b: G, r: Run, k: number) {
  const cx = bayX(r, k), h = pierHalf(r), oh = openHalf(r) - 0.1, n = lightsIn(r);
  const x0 = r.s0 + k * r.step + h, x1 = x0 + r.step - 2 * h;
  const a = cx - oh, c = cx + oh, lvl = roomLevel(r, k), id = r.i * 20 + k;
  const pitch = (2 * oh) / n, gw = pitch * 0.7;
  const holes: [number, number][] = Array.from({ length: n }, (_, i) => { const m = a + (i + 0.5) * pitch; return [m - gw / 2, m + gw / 2]; });
  // One pane behind the whole group, so the room reads as continuous.
  b.shade({ glow: lvl, phase: Math.round(2 * oh * 10) + 256 * Math.round((Y.head - Y.sill) * 10) + 32768 * id, ao: 1 }, () => {
    b.begin(R.room);
    for (const [p, q] of holes) {
      const v = (x: number, y: number) => b.vert(x, y, REC, 0, 0, 1, x - a, y - Y.sill);
      const i0 = v(p, Y.sill), i1 = v(q, Y.sill), i2 = v(q, Y.head), i3 = v(p, Y.head);
      b.tri(i0, i1, i2); b.tri(i0, i2, i3);
    }
  });
  pierced(b, R.joinery, x0, x1, Y.base, Y.t0, -0.08, holes, Y.sill, Y.head);
  b.shade({ ao: (_x, _y, z) => (z < -0.2 ? 0.6 : 0.9) }, () => { for (const [p, q] of holes) reveal(b, R.joinery, p, q, Y.sill, Y.head, REC, -0.08); });
  for (const [p, q] of holes) {
    // Sash stiles and a threshold.
    F(b, R.joinery, p, p + 0.05, Y.sill, Y.head, REC + 0.04); F(b, R.joinery, q - 0.05, q, Y.sill, Y.head, REC + 0.04);
    F(b, R.joinery, p, q, Y.head - 0.06, Y.head, REC + 0.045);
  }
  Bx(b, R.trim, a - 0.05, c + 0.05, Y.sill - 0.1, Y.sill, -0.08, 0.04, 'tb');
  // Louvred transom.
  F(b, R.joinery, x0, a, Y.t0, Y.t1, -0.08); F(b, R.joinery, c, x1, Y.t0, Y.t1, -0.08);
  glass(b, R.transom, a, c, Y.t0, Y.t1, REC + 0.06, lvl, id);
  b.shade({ ao: 0.7 }, () => reveal(b, R.joinery, a, c, Y.t0, Y.t1, REC + 0.06, -0.08));
  for (let i = 1; i < n; i++) { const x = a + i * pitch; Bx(b, R.joinery, x - 0.04, x + 0.04, Y.t0, Y.t1, REC + 0.06, -0.14, ''); }
  // Hood over the transom and the panelled frieze.
  sweep(b, R.trim, x0, x1, [[-0.08, Y.t1], [0.1, Y.t1 + 0.03], [0.12, Y.t1 + 0.06], [0.12, Y.f0 + 0.06], [0, Y.f0 + 0.1]]);
  const fy0 = Y.f0 + 0.1, fy1 = Y.c0;
  F(b, R.wall, x0, x1, fy0, fy1, 0);
  const panels = n >= 5 ? 3 : 2, pw = (2 * oh) / panels;
  for (let i = 0; i < panels; i++) {
    const p = a + i * pw + 0.08, q = p + pw - 0.16, u = fy0 + 0.1, v = fy1 - 0.12;
    // Sunk panel: a raised surround with sloped inner edges.
    const e = 0.07, z = 0.06;
    F(b, R.trim, p, q, u, u + e, z); F(b, R.trim, p, q, v - e, v, z);
    F(b, R.trim, p, p + e, u + e, v - e, z); F(b, R.trim, q - e, q, u + e, v - e, z);
    const ring4 = (g: number, zz: number): [number, number, number][] => [[p + g, u + g, zz], [q - g, u + g, zz], [q - g, v - g, zz], [p + g, v - g, zz]];
    for (const [A, B, k] of [[ring4(-0.03, 0), ring4(0, z), 1], [ring4(e, z), ring4(e + 0.04, 0), -1]] as const) for (let j = 0; j < 4; j++) {
      const n = (j + 1) % 4, hint: [number, number, number] = [[0, -k, 1], [k, 0, 1], [0, k, 1], [-k, 0, 1]][j] as [number, number, number];
      Q(b, R.trim, [A[j], A[n], B[n], B[j]], hint);
    }
    if (i === 1 && panels === 3) Bx(b, R.trim, cx - 0.3, cx + 0.3, (u + v) / 2 - 0.06, (u + v) / 2 + 0.06, 0, 0.05, 'tb');
  }
  // Hedge planter in front.
  if (r.kind === 'bays') bed(b, a - 0.05, c + 0.05, 0.2, 0.85, Y.floor, 0.42, hash(id * 1.3) > 0.78 ? R.bloom : R.hedge, id);
}

function vents(b: G, r: Run) {
  const holes: [number, number][] = [];
  if (r.kind === 'bays' || r.kind === 'end') {
    const n = r.n * ventCount(r), p = (r.n * r.step) / n;
    for (let i = 0; i < n; i++) { const x = r.s0 + (i + 0.5) * p; holes.push([x - VENT_W / 2, x + VENT_W / 2]); }
  }
  pierced(b, R.wall, 0, r.L, Y.c1 + 0.3, Y.b0, VZ, holes, Y.v0, Y.v1);
  for (const [p, q] of holes) { F(b, R.slot, p, q, Y.v0, Y.v1, VZ - 0.06); reveal(b, R.wall, p, q, Y.v0, Y.v1, VZ - 0.06, VZ); }
}

function front(b: G, r: Run) {
  const L = r.L;
  if (r.n > 0) {
    for (let k = 0; k <= r.n; k++) pier(b, r, k);
    for (let k = 0; k < r.n; k++) bay(b, r, k);
  } else {
    F(b, R.wall, 0, L, Y.base, Y.c0, 0);
    if (r.kind === 'blank') {
      // Quiet string courses on the chamfered west front.
      for (const y of [33.3, 34.6]) sweep(b, R.trim, 0, L, [[0, y], [0.08, y + 0.04], [0.08, y + 0.16], [0, y + 0.2]]);
      Bx(b, R.trim, 0, L, Y.base, Y.floor + 1.5, 0, 0.12, 't');
    }
  }
  vents(b, r);
  if (r.kind === 'pavilion') {
    // Projecting attic block over the pavilion.
    Bx(b, R.band, -0.2, L + 0.2, Y.b0 - 0.1, Y.top + 0.5, 0, BZ + 0.45, 'tbk');
    Bx(b, R.trim, -0.3, L + 0.3, Y.top + 0.5, Y.top + 0.68, -0.1, BZ + 0.58, 'tbk');
  }
}

/** Close the corner where a projecting course meets the next run. */
function corners(b: G, r: Run) {
  if (!r.cvx1 || !r.n) return;
  const nx = RUNS[(r.i + 1) % RUNS.length];
  if (!nx.n) return;
  const d = r.kind === 'pavilion' ? 0.5 : PD, e = nx.kind === 'pavilion' ? 0.5 : PD;
  const p = r.F.at(r.L, d), q = nx.F.at(0, e);
  const m: Vec2 = [p[0] + q[0] - r.b[0], p[1] + q[1] - r.b[1]];
  tagged(b, r.i, () => {
    for (const [u, v] of [[p, m], [m, q]] as [Vec2, Vec2][]) Q(b, R.pier, [[u[0], Y.base, u[1]], [v[0], Y.base, v[1]], [v[0], Y.c0, v[1]], [u[0], Y.c0, u[1]]], [m[0] - r.b[0], 0, m[1] - r.b[1]]);
  });
}

export function facade(b: G) {
  const each = (i: number, fn: () => void) => tagged(b, i, fn);
  for (const r of RUNS) {
    on(b, r.F, () => {
      tagged(b, r.i, () => {
        if (b.near) front(b, r);
        else {
          F(b, R.far, 0, r.L, Y.base, Y.top, 0.1);
          for (let k = 0; r.n && k <= r.n; k++) {
            const x = r.s0 + k * r.step, h = pierHalf(r);
            Bx(b, R.pier, k ? x - h : 0, k < r.n ? x + h : r.L, Y.base, Y.c0, 0.1, 0.4, '');
          }
          if (r.kind === 'bays') for (let k = 0; k < r.n; k++) { const x = bayX(r, k), o = openHalf(r) - 0.1; bed(b, x - o, x + o, 0.3, 0.95, Y.floor, 0.75, hash((r.i * 20 + k) * 1.3) > 0.78 ? R.bloom : R.hedge); }
        }
      });
      if (r.sign) {
        const cap = Math.min(1.42, r.sign / 15.5);
        lettering(b, R.gold, b.near ? R.goldSide : null, r.L / 2, Y.b0 + (Y.top - Y.b0 - cap) / 2, r.sign, cap, b.near ? BZ + 0.06 : 0.3, b.near ? BZ + 0.24 : 0.45, b.near ? 20 : 10);
      }
    });
    if (b.near) corners(b, r);
  }
  if (b.near) {
    mould(b, R.trim, RING, [[-0.1, Y.c0], [0.42, Y.c0], [0.46, Y.c0 + 0.04], [0.46, Y.c0 + 0.14], [0.62, Y.c0 + 0.26], [0.66, Y.c0 + 0.3], [0.66, Y.c1 - 0.04], [0.62, Y.c1], [VZ, Y.c1 + 0.04]], each);
    mould(b, R.dentil, RING, [[VZ + 0.1, Y.c1 + 0.02], [VZ + 0.1, Y.c1 + 0.26]], each);
    mould(b, R.trim, RING, [[VZ + 0.1, Y.c1 + 0.26], [VZ + 0.16, Y.c1 + 0.3], [VZ + 0.16, Y.c1 + 0.38], [VZ, Y.c1 + 0.42]], each);
    mould(b, R.trim, RING, [[VZ, Y.b0 - 0.04], [BZ - 0.04, Y.b0 - 0.04], [BZ, Y.b0]], each);
    mould(b, R.band, RING, [[BZ, Y.b0], [BZ, Y.top - 0.14]], each);
    mould(b, R.trim, RING, [[BZ, Y.top - 0.14], [BZ + 0.08, Y.top - 0.1], [BZ + 0.08, Y.top], [-0.3, Y.top]], each);
  } else {
    mould(b, R.trim, RING, [[0.1, Y.c0], [0.66, Y.c0 + 0.15], [0.66, Y.c1], [0.1, Y.c1 + 0.05]], each);
    mould(b, R.trim, RING, [[0.1, Y.top - 0.2], [0.35, Y.top - 0.15], [0.35, Y.top], [-0.3, Y.top]], each);
  }
  mould(b, R.whiteDim, RING, [[-0.3, Y.top], [-0.3, Y.roof]]);
}
