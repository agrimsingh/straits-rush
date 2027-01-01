/** Public buses: a three-axle double-decker and a low-floor single-decker. */
import type { View } from './atlas';
import { busMirror, cluster, endStrip, hatchPanel, marker, moulding, rearFittings, sideLouvres, sticker, tailStack, type Cluster } from './busparts';
import { lamp } from './cars';
import { Hull, type Wheel } from './hull';
import { M, Mesh, type V2, type V3 } from './kit';
import { addArchLips, addUnder, addWells, addWheel, mudflap, onFront, onLeft, onRear, patch, plate } from './parts';
import type { ModelDef, Rect } from './spec';

function axles(L: number, at: number[], track: number, r = 0.5): Wheel[] {
  return at.flatMap((s, i) => [1, -1].map((k) => ({ x: k * track, y: r, z: s - L / 2, r, w: i ? 0.36 : 0.3, steer: i === 0 })));
}

/** Glazed band from s0 to s1 with mullions. */
function band(v: View, pts: V2[], pitch: number, x0: number, x1: number, y0: number, y1: number, r = 0.15) {
  v.on('dark').poly(pts, r, 0.06);
  v.on('glass').poly(pts, r, -0.03);
  for (let s = x0; s < x1; s += pitch) v.on('glass', 'sub').rect(s - 0.04, y0 - 0.5, s + 0.04, y1 + 0.5);
}
function door(v: View, [a, b, c, d]: Rect) {
  v.on('dark').rect(a - 0.04, b, c + 0.04, d + 0.04, 0.08);
  v.on('glass', 'sub').rect(a - 0.1, b, c + 0.1, d + 0.1);
  const m = (a + c) / 2;
  v.on('glass').rect(a + 0.07, b + 0.22, m - 0.05, d - 0.08, 0.07).rect(m + 0.05, b + 0.22, c - 0.07, d - 0.08, 0.07);
}

function sign(m: Mesh, proj: ReturnType<typeof onFront>, u0: number, v0: number, w: number, hgt: number, mode: number, lod: number) {
  const from = m.count;
  m.use(M.sign);
  const nu = [12, 8, 4][lod], du = w / nu, dv = hgt / 2;
  // sit each vertex proud of the hull around it, so coarser shells never cover the text
  const proud: typeof proj = (u, v) => {
    const q = proj(u, v);
    if (!q) return q;
    const ax = Math.abs(q.n[0]) > Math.abs(q.n[2]) ? 0 : 2, sg = Math.sign(q.n[ax]);
    let best = q.p[ax] * sg;
    for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, 0, 1]) {
      const r = proj(u + a * du, v + b * dv * 0.5);
      if (r) best = Math.max(best, r.p[ax] * sg);
    }
    const p: V3 = [q.p[0], q.p[1], q.p[2]]; p[ax] = best * sg;
    return { p, n: q.n };
  };
  patch(m, proud, u0 - w / 2, v0 - hgt / 2, u0 + w / 2, v0 + hgt / 2, [0.025, 0.05, 0.09][lod], nu, 2);
  for (let i = from; i < m.count; i++) m.uv[i * 2] += mode * 2;
}

function common(m: Mesh, h: Hull, lod: number, pf: number, pr: number, arm: number) {
  m.both(() => h.emit(m, lod));
  addWells(m, h, lod);
  if (lod < 2) addUnder(m, h);
  h.o.wheels.forEach((w, i) => addWheel(m, w, i + 1, lod, 0.58, 4, h.o.W / 2 + 0.02 - Math.abs(w.x) - w.w / 2));
  plate(m, 0, pf, h.frontZ(0, pf) - 0.02, -1, 0.58, 0.135, 0, lod);
  plate(m, 0, pr, h.rearZ(0, pr) + 0.02, 1, 0.58, 0.135, 0, lod);
  const hw = h.o.W / 2;
  busMirror(m, h, arm, 0.22, lod);
  const left = new Mesh();
  busMirror(left, h, arm, 0.36, lod);
  const from = m.count;
  left.mirror(0, 0);
  const half = left.count / 2;
  m.pos.push(...left.pos.slice(half * 3)); m.nrm.push(...left.nrm.slice(half * 3)); m.uv.push(...left.uv.slice(half * 2));
  m.col.push(...left.col.slice(half * 4)); m.meta.push(...left.meta.slice(half * 4));
  for (const i of left.idx.slice(left.idx.length / 2)) m.idx.push(i - half + from);
  if (lod === 0) {
    addArchLips(m, h, 0.07, 0.025, M.solid, 0x1a1a1a, 14);
    m.both(() => mudflap(m, h.axles[h.axles.length - 1], 0.42, 0.16));
  }
  if (lod < 2) m.both(() => { for (const s of [3.6, 10.2]) { m.use(M.blink); m.box(hw, 0.6, h.z(s), 0.02, 0.06, 0.14, 'l'); } });
  if (lod < 2) {
    const y = 1.08;
    m.use(M.solid, 0x101010);
    for (const x of [-0.7, 0.1]) m.tube([0, 1, 2].map((i): V3 => { const xx = x + i * 0.33, yy = y + i * 0.07; return [xx, yy, h.frontZ(xx, yy) - 0.012]; }), 0.014, 4);
  }
}

/** Painted stand-in for the cluster, seen on the distant level. */
function clusterMark(F: View, c: Cluster) {
  const k = (x: number) => (x > 0.85 ? 0.85 + (x - 0.85) * 1.5 : x), xm = k((c.x0 + c.x1) / 2);
  lamp(F, [[k(c.x0), c.lo[0]], [xm, c.lo[1]], [k(c.x1), c.lo[2]], [k(c.x1), c.hi[2]], [xm, c.hi[1]], [k(c.x0), c.hi[0]]],
    [[[k(c.x0) + 0.06, c.hi[0] - 0.05], [k(c.x1) - 0.06, c.hi[2] - 0.05]]], undefined, { r: 0.03, gw: 0.04 });
}
const SILVER = 0xb8bcc0;
/** Narrow painted stand-in for the tail lamps on the distant level. */
const tailMark = (R: View, u: number, y: number) => lamp(R, [[u - 0.06, y - 0.05], [u + 0.06, y - 0.05], [u + 0.06, y + 0.5], [u - 0.06, y + 0.5]], [[[u, y + 0.1], [u, y + 0.35]]], undefined, { r: 0.03, gw: 0.05 });
function tail(m: Mesh, h: Hull, y: number, top: number, lod: number) {
  if (lod === 2) return;
  m.both(() => { tailStack(m, h, 1.04, y, lod); marker(m, h, 1.1, top, 1, lod); });
}

const shell = { tuck: 0.03, waist: 0.25, shoulder: 0.06, crown: 0.08, footR: 0.04, flare: 0, archGap: 0.07, rakeFix: 1, endSegs: 12 };

export function doubleDecker(): ModelDef {
  const L = 12, W = 2.55, H = 4.3, wheels = axles(L, [2.75, 8.5, 9.95], 1.07);
  const h = new Hull({
    ...shell, L, W, H, wheels,
    deck: [[-1, 4.05], [0.2, 4.12], [0.6, 4.27], [1.5, 4.3], [11, 4.3], [12, 4.22], [13, 4.1]],
    floor: [[-1, 0.3], [0.5, 0.3], [10.5, 0.32], [12, 0.42]],
    nose: [[0.2, 0.06], [0.6, 0], [1.1, 0.02], [2.6, 0.14], [3.0, 0.12], [3.9, 0.28], [4.3, 0.55]],
    tail: [[0.3, 0.04], [0.6, 0], [4, 0.05], [4.3, 0.15]],
    noseR: [0.38, 0.5], tailR: [0.25, 0.28], noseBow: 0.14, tailBow: 0.04,
    edge: 0.2, noseEdge: 0.22, tailEdge: 0.15, rows: 5, upRows: 16, pivotH: 0.32, longK: 0.3, density: 0.95,
  });
  const doors: Rect[] = [[0.72, 0.36, 1.98, 2.5], [6.0, 0.38, 7.3, 2.25]];
  const head: Cluster = { x0: 0.56, x1: 1.2, lo: [0.55, 0.62, 0.82], hi: [0.7, 0.88, 0.98] };
  return {
    id: 'busdd', L, W, H, wheels, hull: h, ppm: 30, asym: true, wrapR: 0.45, band: [0.28, 4.3], topRange: [99, 99.1], topCut: 2,
    cabin: { kind: 1, halfW: 1.18, dash: h.z(0.15), seat: h.z(1.25), rear: 0, end: h.z(11.7), belt: 1.2, roof: 4.05, extra: 0.78, deck2: 2.38, floor: 0.45 },
    panels: [3.5, 5.9, 7.4, 0.3], screenW: 1.1, screens: [[0.05, 1.05, 0.15, 2.4], [11.95, 3.02, 11.95, 3.88]],
    grille: [-0.1, 0.58, 0.45, 0.7], grilleStyle: 1, vent: [-0.1, 0.75, 0.8, 1.5], matte: 0.45, pivot: 0.7, doorways: doors, lampY: [0.75, 1.0],
    lettering: [[2, 6.6, 2.67, 2.3, 0.5, 3], [3, 0, 0.79, 0.62, 0.135, 3], [4, 4.6, 0.95, 1.3, 0.28, 4], [5, 4.0, 1.05, 1.3, 0.28, 4]],
    paint({ side: S, left: Lf, front: F, rear: R, both }) {
      both((v) => {
        band(v, [[0.75, 3.12], [11.7, 3.12], [11.72, 3.95], [0.95, 3.95]], 1.5, 2.2, 11, 3, 4, 0.2);
        for (const s of [3.5, 5.9, 7.4, 10.7]) if (v === S || (s !== 5.9 && s !== 7.4)) v.on('seam').line([[s, 0.3], [s, 1.3]], 0.02);
        v.on('seam').ring(10.8, 0.5, 11.7, 1.2, 0.05, 0.02);
        v.on('dark').rect(-3, 0, 15, 0.4);
      });
      // offside: driver's window flows into the saloon glazing
      // offside: driver's window, the solid stair panel, then the saloon glazing
      band(S, [[0.7, 1.2], [2.0, 1.3], [2.0, 2.25], [0.62, 2.25]], 1.5, 9, 0, 1.3, 2.3, 0.1);
      band(S, [[4.3, 1.4], [11.55, 1.42], [11.6, 2.22], [4.3, 2.22]], 1.5, 5.7, 11, 1.3, 2.3, 0.12);
      S.on('seam').line([[2.3, 1.3], [4.1, 2.3]], 0.02).line([[3.5, 1.3], [4.25, 1.3]], 0.02);
      band(Lf, [[1.9, 1.4], [11.55, 1.45], [11.6, 2.24], [1.9, 2.24]], 1.5, 3.4, 11, 1.3, 2.3);
      for (const d of doors) door(Lf, d);
      // offside radiator grille
      S.on('dark').rect(10.88, 0.6, 11.62, 1.12, 0.03);
      // front: one black mask holding both screens
      F.on('dark').poly([[-1, 0.92], [1.2, 1.02], [1.32, 1.3], [1.3, 3.75], [1.1, 4.02], [-1, 4.05]], 0.25);
      F.on('glass').poly([[-1, 1.02], [1.12, 1.12], [1.22, 1.35], [1.22, 2.4], [-1, 2.4]], 0.15);
      F.on('glass').poly([[-1, 2.98], [1.2, 2.98], [1.2, 3.72], [1.02, 3.94], [-1, 3.96]], 0.25);
      F.on('glass', 'sub').rect(-1, 2.95, 1.3, 3.02).line([[1.1, 1.0], [1.08, 2.5]], 0.05);
      clusterMark(F, head);
      F.on('dark').rect(-0.2, 0.62, 0.4, 0.68, 0.02);
      F.on('paintB').poly([[-0.6, 0.93], [1.0, 1.02], [1.25, 1.08], [-0.6, 0.88]]);
      F.on('dark').rect(-1, 0, 1.6, 0.36);
      // rear
      R.on('dark').rect(-1, 2.95, 1.08, 3.95, 0.18); R.on('glass').rect(-1, 3.02, 1.0, 3.88, 0.14);
      R.on('dark').rect(-1, 0.78, 0.78, 1.48, 0.08);
      R.on('seam').ring(-1, 0.62, 0.9, 2.1, 0.1).ring(0.45, 0.56, 0.65, 0.7, 0.02);
      R.on('dark').rect(0.4, 2.42, 1.05, 2.8, 0.03);
      tailMark(R, 1.06, 0.85);
      R.on('dark').rect(-1, 0, 1.6, 0.52);
    },
    build(m, lod) {
      common(m, h, lod, 0.47, 0.66, 2.3);
      sign(m, onFront(h), 0, 2.7, 2.04, 0.38, 0, lod);
      sign(m, onLeft(h), h.z(3.0), 2.06, 1.6, 0.28, 0, lod);
      sign(m, onRear(h), 0.72, 2.61, 0.55, 0.3, 1, lod);
      tail(m, h, 0.85, 2.86, lod);
      if (lod < 2) { rearFittings(m, h, 3.93, 2.9, 1.62, 0.5, lod); sticker(m, h, -0.62, 1.75, 0.2, 0.2, 0, lod); sticker(m, h, -0.3, 1.75, 0.3, 0.18, 1, lod); }
      m.both(() => {
        cluster(m, h, head, lod);
        if (lod < 2) {
          m.use(M.metal, SILVER); endStrip(m, h, -1, [[0, 0.91], [0.6, 0.96], [1.0, 1.04], [1.2, 1.1]], 0.06, 0.02, lod);
          m.use(M.solid, 0x1a1a1a); endStrip(m, h, -1, [[0, 0.36], [1.0, 0.37], [1.22, 0.4]], 0.08, 0.03, lod);
          endStrip(m, h, 1, [[0, 0.5], [1.2, 0.5]], 0.12, 0.03, lod);
        }
      });
      if (lod < 2) {
        m.use(M.metal, SILVER);
        moulding(m, h, 1, 0.7, 11.7, 3.03, 0.05, 0.018, lod); moulding(m, h, -1, 0.7, 11.7, 3.03, 0.05, 0.018, lod);
        moulding(m, h, 1, 2.1, 11.7, 1.31, 0.05, 0.018, lod);
        moulding(m, h, -1, 2.1, 5.92, 1.31, 0.05, 0.018, lod); moulding(m, h, -1, 7.38, 11.7, 1.31, 0.05, 0.018, lod);
        m.use(M.solid, 0x1c1c1c);
        moulding(m, h, 1, 3.4, 7.85, 0.38, 0.08, 0.02, lod); moulding(m, h, -1, 3.4, 5.92, 0.38, 0.08, 0.02, lod);
      }
      if (lod === 0) {
        sideLouvres(m, h, 1, 10.9, 11.6, 0.62, 1.1, 5);
        hatchPanel(m, h, 1, 7.0, 0.85, 0.7, 0.45); hatchPanel(m, h, -1, 5.4, 0.95, 0.5, 0.4);
      }
    },
  };
}

export function singleDecker(): ModelDef {
  const L = 12, W = 2.5, H = 3.2, B = 3.05, wheels = axles(L, [2.7, 8.6], 1.06);
  const h = new Hull({
    ...shell, L, W, H, wheels,
    deck: [[-1, 2.9], [0.2, 2.95], [0.7, B], [11.3, B], [12, 2.98], [13, 2.9]],
    floor: [[-1, 0.3], [0.5, 0.3], [10.5, 0.32], [12, 0.4]],
    nose: [[0.2, 0.06], [0.6, 0], [1.0, 0.02], [2.5, 0.2], [3.1, 0.42]],
    tail: [[0.3, 0.04], [0.6, 0], [2.8, 0.1], [3.1, 0.25]],
    noseR: [0.4, 0.5], tailR: [0.28, 0.3], noseBow: 0.14, tailBow: 0.05,
    edge: 0.18, noseEdge: 0.2, tailEdge: 0.15, rows: 5, upRows: 12, pivotH: 0.4, longK: 0.3,
  });
  const doors: Rect[] = [[0.72, 0.36, 2.0, 2.66], [5.5, 0.36, 6.85, 2.66]];
  const head: Cluster = { x0: 0.6, x1: 1.18, lo: [0.6, 0.62, 0.7], hi: [0.8, 0.88, 0.92] };
  return {
    id: 'bussd', L, W, H, wheels, hull: h, ppm: 30, asym: true, wrapR: 0.45, band: [0.28, B], topRange: [99, 99.1], topCut: 2,
    cabin: { kind: 1, halfW: 1.16, dash: h.z(0.15), seat: h.z(1.2), rear: 0, end: h.z(11.5), belt: 1.3, roof: 2.75, extra: 0.8, floor: 0.45 },
    panels: [3.5, 5.5, 7.6, 0.3], screenW: 1.1, screens: [[0.05, 1.08, 0.2, 2.36], [11.95, 2.02, 11.92, 2.48]],
    grille: [-0.1, 0.3, 0.6, 0.4], grilleStyle: 1, vent: [-0.1, 0.75, 0.8, 1.4], matte: 0.45, pivot: 0.6, doorways: doors, lampY: [0.75, 1.0],
    lettering: [[4, 6.0, 1.02, 1.9, 0.41, 3], [5, 4.35, 1.12, 1.5, 0.33, 3], [3, 0, 0.8, 0.62, 0.135, 3], [4, 10.5, 1.12, 1.2, 0.26, 4]],
    paint({ side: S, left: Lf, front: F, rear: R, both }) {
      both((v) => {
        v.on('dark').rect(-3, 0, 15, 0.39);
        v.on('seam').ring(9.4, 0.5, 11.6, 0.95, 0.05, 0.02).line([[3.5, 0.35], [3.5, 1.35]], 0.02).line([[7.6, 0.35], [7.6, 1.35]], 0.02);
      });
      // glazing dips toward the driver
      band(S, [[0.6, 1.1], [2.1, 1.12], [2.5, 1.4], [11.6, 1.48], [11.68, 2.72], [0.8, 2.74]], 1.48, 2.2, 11, 1.0, 2.8);
      band(Lf, [[1.9, 1.3], [3.0, 1.38], [11.6, 1.48], [11.68, 2.72], [1.9, 2.74]], 1.48, 3.6, 11, 1.0, 2.8);
      for (const d of doors) door(Lf, d);
      Lf.on('dark').rect(9.9, 0.6, 11.4, 1.25, 0.03);
      F.on('dark').poly([[-1, 0.95], [1.25, 1.02], [1.36, 1.3], [1.3, 2.9], [-1, 2.95]], 0.18);
      F.on('glass').poly([[-1, 1.05], [1.15, 1.12], [1.24, 1.35], [1.22, 2.36], [-1, 2.36]], 0.12);
      F.on('glass', 'sub').line([[1.05, 1.0], [0.98, 2.5]], 0.05);
      clusterMark(F, head);
      F.on('paintB').poly([[-0.6, 0.95], [1.0, 1.0], [1.3, 1.1], [-0.6, 0.9]]);
      F.on('dark').rect(-0.2, 0.3, 0.58, 0.39, 0.02);
      R.on('dark').poly([[-1, 1.95], [0.85, 1.95], [1.05, 2.2], [1.05, 2.78], [-1, 2.78]], 0.15);
      R.on('glass').poly([[-1, 2.02], [0.8, 2.02], [0.98, 2.22], [0.98, 2.48], [-1, 2.48]], 0.1);
      R.on('dark').rect(-1, 0.78, 0.78, 1.38, 0.08);
      R.on('seam').ring(-1, 0.62, 0.9, 1.85, 0.1);
      tailMark(R, 1.06, 0.85);
      R.on('dark').rect(-1, 0, 1.6, 0.5);
    },
    build(m, lod) {
      common(m, h, lod, 0.47, 0.66, 2.35);
      // air-conditioning pod
      m.use(M.paint);
      if (lod < 2) m.rbox([0, B + 0.03, 0.6], [1.9, 0.24, 3.4], 0.08, 1, (p) => [p[0], p[1], p[2] * (p[1] > B + 0.05 && p[2] < 0 ? 0.75 : 1)]);
      else m.box(0, B + 0.03, 0.6, 1.9, 0.24, 3.4, 'b');
      if (lod === 0) { m.use(M.dark); for (const x of [-0.45, 0.45]) m.box(x, B + 0.152, 1.4, 0.5, 0.004, 0.5, 'b'); }
      sign(m, onFront(h), 0, 2.6, 2.0, 0.37, 0, lod);
      sign(m, onLeft(h), h.z(3.0), 2.5, 1.7, 0.3, 0, lod);
      sign(m, onRear(h), 0, 2.63, 0.5, 0.27, 1, lod);
      tail(m, h, 0.85, 2.6, lod);
      if (lod < 2) { rearFittings(m, h, 2.84, 1.97, 1.5, 0.48, lod); sticker(m, h, -0.66, 1.6, 0.2, 0.2, 0, lod); sticker(m, h, -0.36, 1.6, 0.3, 0.18, 1, lod); }
      m.both(() => {
        cluster(m, h, head, lod);
        if (lod < 2) {
          m.use(M.metal, SILVER); endStrip(m, h, -1, [[0, 0.93], [0.7, 0.96], [1.05, 1.01], [1.2, 1.08]], 0.06, 0.02, lod);
          m.use(M.paint); endStrip(m, h, -1, [[0, 0.6], [0.5, 0.6]], 0.07, 0.02, lod);
          m.use(M.solid, 0x1a1a1a); endStrip(m, h, 1, [[0, 0.48], [1.18, 0.48]], 0.12, 0.03, lod);
        }
      });
      if (lod < 2) {
        m.use(M.solid, 0x1c1c1c);
        moulding(m, h, 1, 2.5, 11.6, 1.36, 0.05, 0.02, lod);
        moulding(m, h, -1, 2.1, 5.42, 1.36, 0.05, 0.02, lod); moulding(m, h, -1, 6.93, 11.6, 1.36, 0.05, 0.02, lod);
        moulding(m, h, 1, 3.35, 7.95, 0.38, 0.08, 0.02, lod); moulding(m, h, -1, 3.35, 5.42, 0.38, 0.08, 0.02, lod);
      }
      if (lod === 0) {
        sideLouvres(m, h, -1, 9.95, 11.35, 0.63, 1.22, 6);
        hatchPanel(m, h, 1, 4.2, 0.8, 0.6, 0.4); hatchPanel(m, h, -1, 7.5, 1.0, 0.5, 0.36);
      }
    },
  };
}
