import type { Field } from './field';
import { doorAt, doorO, doorT, F0 } from './frame';
import type { Geo } from './geo';
import { BLOOMS, bloomAt, isHallWall, isLedge, leafyBed, SOFT, wallBed, type Edge } from './ground';
import { beforeHall, CENTRE, CENTRE_R, GRATES, hallH, hallTop, isArrival, isCafe, PATHS, POND, Zone, ZONE_NAMES } from './layout';
import type { Sign, World } from './scene';
import { M } from './shaders';
import { lerp3, lin, noise2, Rand, TAU, type V3 } from './util';

function sign(W: World, g: Geo, s: Omit<Sign, 'quads'>, x: number, y: number, z: number, w: number, h: number) {
  const q = W.signs.find((o) => o.text === s.text) ?? (W.signs.push({ ...s, quads: [] }), W.signs[W.signs.length - 1]);
  g.set([1, 1, 1], M.Sign, 40, 6);
  const a = g.v(x - w / 2, y, z, 0, 0, 1, 0, 0), b = g.v(x + w / 2, y, z, 0, 0, 1, 1, 0), c = g.v(x + w / 2, y + h, z, 0, 0, 1, 1, 1), d = g.v(x - w / 2, y + h, z, 0, 0, 1, 0, 1);
  g.quad(a, b, c, d); q.quads.push([g, a]);
}

const put = (W: World, sp: string, x: number, y: number, z: number, s: number, tint: V3, rot = x * 3.1 + z) => W.inst.push({ sp, x, y, z, s, rot, w: 1, tint });
const SKIN = lin(0xd8784a);

/** Curling tentacle wrapped in a garland of begonias. */
function tentacle(W: World, x: number, y: number, z: number, az: number, H: number, R: number, r: Rand) {
  const g = W.hard, pts: V3[] = [], n = 28, c = Math.cos(az), s = Math.sin(az);
  let u = 0, v = 0, a = 1.75;
  for (let i = 0; i <= n; i++) {
    const t = i / n; pts.push([x + c * u, y + v, z + s * u]);
    const st = (H / n) * 1.5 * (1 - t * 0.55); u += Math.cos(a) * st; v += Math.sin(a) * st;
    a -= t < 0.3 ? 0.03 : 0.12 + t * 0.42;
  }
  const rad = (t: number) => R * (1 - t * 0.88);
  g.set(SKIN, M.Fabric, 70, 0); g.tube(pts, rad, R > 0.4 ? 14 : 9, { cap: true, ao: (t) => 0.7 + 0.3 * t });
  for (let i = 2; i < n - 6; i++) {
    const t = i / n, q = rad(t), w = t * 16, p = pts[i];
    for (let k = 0; k < (R > 0.4 ? 2 : 1); k++) put(W, 'topiary', p[0] + Math.cos(w + k) * q - s * 0.0, p[1] + Math.sin(w + k) * q * 0.6 - 0.3, p[2] + Math.sin(w + k * 1.3) * q, (0.35 + q * 0.9) * r.r(0.9, 1.15), BLOOMS[r.pick([0, 3, 4, 3])]);
  }
}

function centrepiece(f: Field, W: World) {
  const g = W.hard, [cx, cz] = CENTRE, y = f.bed(cx, cz) - 0.3, r = new Rand(4);
  // Mounds of massed begonias.
  for (const [ox, oz, R, H, n, pal] of [[0, 0, 2.6, 2.2, 130, [0, 1, 2]], [2.3, 1.2, 1.9, 1.5, 70, [3, 4, 8]], [-1.6, 2.2, 1.8, 1.3, 60, [1, 2, 0]], [-2.2, -1.4, 1.9, 1.7, 70, [4, 3, 7]], [1.3, -2.4, 1.8, 1.4, 60, [2, 7, 1]]] as [number, number, number, number, number, number[]][]) {
    const prof = (t: number): [number, number] => [R * Math.pow(Math.cos(t * 1.5), 0.8) + 0.2, H * Math.sin(t * 1.5)];
    g.set(lin(0x34482a), M.Plain, 10);
    g.lathe(cx + ox, y, cz + oz, [[R + 0.2, -0.5], ...Array.from({ length: 7 }, (_, i) => prof(i / 6))], 16);
    for (let i = 0; i < n; i++) {
      const t = Math.pow(i / n, 1.25), a = i * 2.4 + ox, [q, h] = prof(t), x = cx + ox + Math.cos(a) * q, z = cz + oz + Math.sin(a) * q;
      put(W, 'topiary', x, y + h - 0.5, z, 1.2 * r.r(0.85, 1.1), BLOOMS[pal[Math.floor(noise2(x * 0.6 + h, z * 0.6) * 8) % 3]], a);
    }
  }
  // Giant octopus rising out of the flowers.
  g.set(SKIN, M.Fabric, 70, 0);
  g.tube(Array.from({ length: 13 }, (_, i): V3 => { const t = i / 12; return [cx - t * 1.1, y + 1.2 + t * 4.6, cz - t * 0.5]; }), (t) => 0.5 + 1.05 * Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.86)) ** 0.7 + 0.5 * (1 - t) ** 3, 20, { cap: true });
  for (const o of [-0.55, 0.55]) {
    g.set(lin(0xf0e8d8), M.Plain, 120); g.lathe(cx + 0.75 + o * 0.4, y + 3.3, cz + 0.35 + o, [[0.01, -0.25], [0.25, 0], [0.01, 0.25]], 10);
    g.set(lin(0x1a1410), M.Plain, 150); g.lathe(cx + 0.95 + o * 0.4, y + 3.3, cz + 0.45 + o, [[0.01, -0.12], [0.12, 0], [0.01, 0.12]], 8);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.4;
    tentacle(W, cx + Math.cos(a) * 1.2, y + 0.8, cz + Math.sin(a) * 1.2, a, i % 2 ? 3.4 : 4.6, 0.55, r);
  }
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU, d = 4.4 + (i % 2) * 0.25, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; put(W, i % 5 ? 'bedA' : 'orchid', x, f.bed(x, z), z, 1.2, BLOOMS[[7, 0, 3, 1][(i >> 3) % 4]]); }
  W.lamps.push({ x: cx, y: 0, z: cz, r: 10, c: [0.8, 0.7, 0.8], i: 0.9, up: 0.5 });
  for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU + r.g() * 0.2, d = CENTRE_R + r.r(0.8, 2.0); W.spots.push({ x: cx + Math.cos(a) * d, y: F0, z: cz + Math.sin(a) * d, dx: -Math.cos(a), dz: -Math.sin(a), pose: r.pick(['photo', 'photo', 'look', 'selfie']) }); }
}

/** Flower arches over the field paths. */
function* arches(f: Field, W: World) {
  const g = W.hard, r = new Rand(8);
  for (const [id, t] of [['field-mid', 0.5], ['field-mid2', 0.35], ['field-west', 0.75]] as [string, number][]) {
    const p = PATHS.find((q) => q.id === id)!, i = Math.floor(t * (p.pts.length - 2)), A = p.pts[i], B = p.pts[i + 1];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), tx = (B[0] - A[0]) / L, tz = (B[1] - A[1]) / L, hw = p.w / 2 + 0.35, H = 3.2 + hw * 0.5;
    const col = BLOOMS[r.pick([0, 3, 4])];
    for (const o of [-0.6, 0, 0.6]) {
      const pts: V3[] = [];
      for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI, s = Math.cos(a) * hw, h = k === 0 || k === 16 ? -0.2 : 1.6 + Math.sin(a) * (H - 1.6); pts.push([A[0] - tz * s + tx * o, A[2] + h, A[1] + tx * s + tz * o]); }
      g.set(lin(0x3a4a30), M.Metal, 80); g.tube(pts, () => 0.05, 5);
      for (let k = 0; k < 16; k++) for (let m = 0, n = k === 0 || k === 15 ? 5 : 2; m < n; m++) {
        const q = lerp3(pts[k], pts[k + 1], (m + r.f()) / n), big = n === 2 && r.f() < 0.7;
        W.inst.push({ sp: big ? 'bougain' : 'topiary', x: q[0] + tx * r.g() * 0.3, y: q[1] - 0.35, z: q[2] + tz * r.g() * 0.3, s: big ? 0.45 : n > 2 ? 0.8 : 0.6, rot: r.r(0, 6), w: 1, tint: r.f() < 0.2 ? BLOOMS[7] : col });
      }
    }
    W.lamps.push({ x: A[0], y: A[2], z: A[1], r: 7, c: r.pick<V3>([[1, 0.5, 0.6], [0.7, 0.5, 1], [1, 0.75, 0.45]]), i: 1.8, up: 0.6 });
    yield;
  }
  // Smaller tentacles and raised timber planters in the beds.
  let n = 0;
  const planter = (x: number, z: number, R: number, H: number) => {
    const y = f.bed(x, z) - 0.2;
    g.set(lin(0x2a2018), M.Plain, 0); g.lathe(x, y, z, [[R - 0.03, 0], [R - 0.03, H]], 16);
    for (let i = 0, k = Math.round(R * 45); i < k; i++) g.at(x, y, z, (i / k) * TAU, () => { g.set(lin(0x8a6444, 0.8 + ((i * 7) % 5) * 0.08), M.Wood, 25, 0, 1); g.box(R - 0.02, 0, 0, 0.04, H, 0.115); });
    g.set(lin(0x6a4a34), M.Wood, 30); g.lathe(x, y, z, [[R - 0.02, H - 0.06], [R + 0.05, H - 0.06], [R + 0.05, H + 0.02], [R - 0.08, H + 0.02], [R - 0.08, H - 0.04], [0.01, H - 0.04]], 20);
    for (let i = 0; i < 7; i++) {
      const a = i * 1.05, d = i ? R * 0.55 : 0;
      if (leafyBed(x, z)) W.inst.push({ sp: i % 3 ? 'cover' : 'geranium', x: x + Math.cos(a) * d, y: y + H - 0.05, z: z + Math.sin(a) * d, s: 0.85, rot: a, w: 1, tint: SOFT[0], tone: 0.55 });
      else put(W, i ? 'bedB' : 'begonia', x + Math.cos(a) * d, y + H - 0.05, z + Math.sin(a) * d, 1.05, BLOOMS[bloomAt(x, z)]);
    }
  };
  planter(-59.4, -48.4, 0.7, 0.85);
  for (let i = 0; i < 600 && n < 10; i++) {
    const x = r.r(-84, -50), z = r.r(-78, -34);
    if (f.zoneAt(x, z) !== Zone.Field || f.d(x, z) < 1.6 || Math.hypot(x - CENTRE[0], z - CENTRE[1]) < 10.5 || beforeHall(x, z) || isArrival(x, z) || leafyBed(x, z) || wallBed(x, z)) continue;
    if (n++ % 2) planter(x, z, 0.8, 0.8); else tentacle(W, x, f.bed(x, z), z, r.r(0, 6), r.r(2, 2.8), 0.32, r);
  }
}

function pond(W: World) {
  const g = W.hard, { x, z, rx, rz, a } = POND, c = Math.cos(a), s = Math.sin(a), y = F0 + 0.45;
  const P = (t: number, k: number, h: number): V3 => { const u = Math.cos(t) * (rx + k), v = Math.sin(t) * (rz + k); return [x + u * c - v * s, h, z + u * s + v * c]; };
  const n = 40;
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * TAU, t1 = ((i + 1) / n) * TAU;
    g.set(lin(0x8a8884), M.Plain, 30);
    g.face(P(t1, 0.3, F0 - 0.1), P(t0, 0.3, F0 - 0.1), P(t0, 0.3, y), P(t1, 0.3, y), 0.6, 1);
    g.face(P(t1, 0.3, y), P(t0, 0.3, y), P(t0, 0, y), P(t1, 0, y));
    g.face(P(t0, 0, F0), P(t1, 0, F0), P(t1, 0, y), P(t0, 0, y));
    g.set(lin(0x0c1416), M.Water, 255);
    const m = g.v(x, y - 0.08, z, 0, 1, 0, x, z), p0 = P(t0, 0, y - 0.08), p1 = P(t1, 0, y - 0.08);
    g.tri(m, g.V(p1, [0, 1, 0], p1[0], p1[2]), g.V(p0, [0, 1, 0], p0[0], p0[2]));
  }
  // Floating planters.
  for (const [t, k] of [[0.3, -2], [2.6, -1.8], [4.2, -2.2]]) {
    const p = P(t, k, y - 0.1);
    g.set(lin(0x2e3032), M.Plain, 30); g.lathe(p[0], p[1], p[2], [[1.0, 0], [1.1, 0.2], [0.01, 0.18]], 14);
    for (let i = 0; i < 6; i++) put(W, i % 3 ? 'bedB' : 'orchid', p[0] + Math.cos(i * 1.05) * 0.5, p[1] + 0.15, p[2] + Math.sin(i * 1.05) * 0.5, 0.9, BLOOMS[i % 3 ? 0 : 7]);
  }
}

function bench(g: Geo) {
  g.set(lin(0x8a5a36), M.Wood, 50, 0, 1);
  for (let i = 0; i < 4; i++) g.box(0, 0.42, -0.2 + i * 0.12, 1.8, 0.04, 0.1, true);
  for (let i = 0; i < 3; i++) g.box(0, 0.58 + i * 0.13, -0.27 - i * 0.03, 1.8, 0.1, 0.035, true);
  g.set(lin(0x2a2a2a), M.Metal, 100);
  for (const s of [-0.75, 0.75]) { g.box(s, 0, 0, 0.05, 0.42, 0.45); g.box(s, 0.4, -0.3, 0.05, 0.5, 0.05); }
}

/** Fixtures on the hall front and planters hung on tall walls. */
function dressWalls(f: Field, W: World, edges: Edge[]) {
  const g = W.hard, d = W.detail, r = new Rand(5); let dia = false;
  for (const e of edges) {
    let acc = 0, n = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i], q = e.pts[i - 1], rise = p.hi - p.lo; acc += Math.hypot(p.x - q.x, p.z - q.z);
      if (rise < 1.8 || f.inside(p.x, p.z) > -2 || (doorO(p.x, p.z) > -10 && Math.abs(doorT(p.x, p.z)) < 8)) continue;
      const rot = Math.atan2(-p.nx, -p.nz);
      if (isHallWall(p.x, p.z, rise)) {
        const cafe = isCafe(p.x, p.z);
        if (acc < (cafe ? 2.6 : 4)) continue; acc = 0; n++;
        const top = hallTop(p.x), HALL_H = hallH(p.x);
        if (cafe) {
          if (!isCafe(p.x - 1.2, p.z) || !isCafe(p.x + 1.2, p.z)) continue;
          g.at(p.x, 0.3, p.z, rot, () => {
            g.set(lin(0x2a2624), M.Metal, 80); g.lathe(0, 0, -1.5, [[0.25, 0], [0.04, 0.05], [0.04, 0.72]], 8);
            g.set(lin(0x7a5436), M.Wood, 60, 0, 1); g.lathe(0, 0.72, -1.5, [[0.45, 0], [0.45, 0.04], [0.01, 0.04]], 14);
            for (const o of [-0.7, 0.7]) {
              g.set(lin(0x2a2624), M.Metal, 80); g.box(o, 0, -1.5, 0.3, 0.44, 0.04); g.box(o, 0, -1.5, 0.04, 0.44, 0.3);
              g.set(lin(0x5a4030), M.Wood, 40, 0, 1); g.box(o, 0.44, -1.5, 0.42, 0.04, 0.42, true); g.box(o * 1.28, 0.48, -1.5, 0.04, 0.4, 0.42, true);
            }
            g.set(lin(0x2a2624), M.Metal, 60); g.box(0, 2.3, -1.5, 0.02, HALL_H - 2.6, 0.02);
            g.set(lin(0xffc080), M.Emit, 0, 120); g.lathe(0, 2.15, -1.5, [[0.01, 0], [0.14, 0.08], [0.05, 0.2]], 8);
          });
          W.lamps.push({ x: p.x, y: F0, z: p.z, r: 5, c: [1, 0.7, 0.4], i: 2, up: 0.3 });
          continue;
        }
        g.at(p.x, 0, p.z, rot, () => {
          if (n % 4 === 1) { g.set(lin(0xa8bcc0), M.Plain, 30); g.lathe(0, 0, -0.75, [[0.9, 0], [0.9, HALL_H]], 16); }
          if (n % 2) { d.at(p.x, 0, p.z, rot, () => { d.set(lin(0x2a2a2a), M.Metal, 60); d.box(0, top - 0.45, 0.25, 0.9, 0.06, 0.3, true); for (const x of [-0.3, 0, 0.3]) d.box(x, top - 0.65, 0.35, 0.16, 0.2, 0.18, true); }); }
          if (!dia && p.z < -48 && p.x < -45) { dia = true; g.set(lin(0xd88a60), M.Plain, 30); const c = (HALL_H + top) / 2; for (const o of [-1.8, -0.6, 0.6, 1.8]) { const q: V3[] = [[o, c - 0.6, 0.28], [o + 0.4, c, 0.28], [o, c + 0.6, 0.28], [o - 0.4, c, 0.28]]; g.face(q[0], q[1], q[2], q[3]); for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; g.face([a[0], a[1], 0.1], [b[0], b[1], 0.1], b, a, 0.5, 0.9); } } }
          g.set(lin(0xfff0dc), M.Emit, 0, 60); g.box(1, HALL_H - 0.02, -0.5, 0.2, 0.02, 0.2, true);
        });
        if (n % 2) W.lamps.push({ x: p.x - p.nx, y: F0, z: p.z - p.nz, r: 4, c: [1, 0.75, 0.5], i: 1.2, up: 0.2 });
      } else if (acc > 6 && !e.path) {
        acc = r.r(-3, 0);
        const y = p.lo + rise * 0.55;
        g.at(p.x, y, p.z, rot, () => { g.set(lin(0x3a3430), M.Metal, 40); g.box(0, 0, 0.2, 1.6, 0.3, 0.4, true); });
        for (const o of [-0.5, 0, 0.5]) {
          const x = p.x - p.nx * 0.25 - p.nz * o, z = p.z - p.nz * 0.25 + p.nx * o;
          W.inst.push({ sp: o ? 'cover' : 'geranium', x, y: y + 0.25, z, s: 0.6, rot: r.r(0, 6), w: 1, tint: BLOOMS[r.pick([0, 3, 7, 8])] });
        }
        W.inst.push({ sp: 'vine', x: p.x - p.nx * 0.42, y: y + 0.3, z: p.z - p.nz * 0.42, s: Math.min(0.6, rise * 0.2), rot, w: 1.2, tint: [1, 1, 1] });
      }
    }
  }
}

const LABELS = ['', 'African baobab', 'Golden barrel cactus', 'Grass tree', 'Chilean wine palm', 'King protea', 'Italian cypress', 'Olive tree', 'California sage'];
/** Angled interpretation board on a planter wall. */
function board(W: World, g: Geo, top: number, zone: number) {
  const k = zone % 3;
  g.set(lin(0x2a2a2a), M.Metal, 50); g.box(0, top - 0.4, 0.06, 0.46, 0.5, 0.04, true);
  sign(W, g, { text: LABELS[zone], sub: 'Look, but please do not touch', bg: ['#7a2a24', '#2c3a30', '#6a3a2a'][k], fg: '#f0e6d0' }, 0, top - 0.22, 0.085, 0.42, 0.13);
  g.set(lin([0x6a8a50, 0xc08040, 0x8aa0b0][k]), M.Plain, 20); g.box(0, top - 0.37, 0.08, 0.36, 0.13, 0.01);
}

/** Grates, stair nosings and simple carved wooden horses. */
function fixtures(f: Field, W: World) {
  const g = W.detail, r = new Rand(12);
  for (const [x, z] of GRATES) {
    const y = f.y(x, z);
    g.set(lin(0x3a3632), M.Metal, 60); g.lathe(x, y, z, [[1.3, 0.015], [1.2, 0.03], [0.01, 0.03]], 24);
    g.set(lin(0x4a3628), M.Soil); g.lathe(x, y, z, [[1.1, 0.035], [0.01, 0.04]], 20);
    g.set(lin(0x2e2c2a), M.Metal, 60); for (let i = 0; i < 16; i++) g.at(x, y, z, (i / 16) * TAU, () => g.box(0.8, 0.03, 0, 0.7, 0.02, 0.05));
  }
  // Shallow stone treads laid over the slope up to the Californian Garden.
  const cal = PATHS.find((p) => p.id === 'california')!.pts;
  for (let i = 0; i < cal.length - 1; i++) {
    const A = cal[i], B = cal[i + 1], rise = Math.abs(B[2] - A[2]);
    if (rise < 0.08) continue;
    const n = Math.ceil(rise / 0.15), L = Math.hypot(B[0] - A[0], B[1] - A[1]), rot = Math.atan2(B[0] - A[0], B[1] - A[1]);
    for (let k = 0; k < n; k++) {
      const p = lerp3(A, B, (k + 0.5) / n), top = Math.max(lerp3(A, B, k / n)[2], lerp3(A, B, (k + 1) / n)[2]);
      g.at(p[0], top - 0.2, p[1], rot, () => { g.set(lin(k % 2 ? 0x8c867c : 0x847e74), M.Stone, 20); g.box(0, 0, 0, 2.9, 0.2, L / n + 0.02); });
    }
  }
  // Carved horses in the Succulent Garden.
  let n = 0;
  for (let i = 0; i < 300 && n < 4; i++) {
    const x = r.r(-6, 14), z = r.r(-44, -24), d = f.d(x, z);
    if (f.zoneAt(x, z) !== Zone.Succulent || d < 1.5 || d > 4 || f.inside(x, z) > -3) continue;
    n++;
    g.at(x, f.bed(x, z) - 0.2, z, r.r(0, 6), () => {
      g.set(lin(0x6e5a48), M.Wood, 20, 0, 1);
      g.tube([[-0.8, 0.9, 0], [0, 1.0, 0], [0.6, 1.05, 0], [0.85, 1.5, 0], [1.15, 1.45, 0]], (t) => 0.26 - t * 0.14, 8, { cap: true });
      for (const [a, b] of [[-0.6, -0.14], [-0.6, 0.14], [0.45, -0.14], [0.45, 0.14]]) g.beam([a, 0, b], [a, 0.9, b], 0.08, 6);
      g.lathe(-0.1, 1.1, 0, [[0.2, 0], [0.16, 0.45], [0.08, 0.5], [0.14, 0.62], [0.01, 0.78]], 8);
    });
  }
}

export function* furnish(f: Field, W: World, edges: Edge[]) {
  const [lx, lz] = doorAt(-9); W.lamps.push({ x: lx, y: 0, z: lz, r: 7, c: [1, 0.9, 0.78], i: 1.4, up: 0.3 });
  centrepiece(f, W); yield; yield* arches(f, W); pond(W); dressWalls(f, W, edges); fixtures(f, W); yield;
  const g = W.detail, r = new Rand(21);
  const signed = new Set<number>();
  let nb = 0;
  for (const e of edges) {
    if (!e.path) continue;
    let acc = r.r(5, 20), sacc = 0, cacc = r.r(0, 8);
    for (let i = 2; i < e.pts.length - 2; i++) {
      const p = e.pts[i], q = e.pts[i - 1], L = Math.hypot(p.x - q.x, p.z - q.z); acc += L; sacc += L; cacc += L;
      if ((doorO(p.x, p.z) > -12 && Math.abs(doorT(p.x, p.z)) < 8) || Math.hypot(p.x - CENTRE[0], p.z - CENTRE[1]) < 11) continue;
      const rot = Math.atan2(-p.nx, -p.nz), at = (o: number): [number, number] => [p.x - p.nx * o, p.z - p.nz * o];
      const wide = f.d(...at(3.6)) < -0.2 && p.lo > 1, level = Math.abs(e.pts[i + 2].lo - e.pts[i - 2].lo) < 0.05;
      if (!signed.has(p.zone) && p.zone !== Zone.Pond && sacc > 6) {
        signed.add(p.zone);
        const [x, z] = at(-0.5), y = Math.max(p.hi, p.lo);
        g.at(x, y, z, rot, () => {
          g.set(lin(0x2a2a2a), M.Metal, 80); g.box(0, -0.3, 0, 0.08, 1.5, 0.08); g.box(0, 1.0, 0, 1.5, 0.5, 0.06, true);
          for (const y of [0.99, 1.47]) g.box(0, y, 0.04, 1.54, 0.04, 0.04, true);
          for (const x of [-0.75, 0.75]) g.box(x, 0.99, 0.04, 0.04, 0.52, 0.04, true);
          sign(W, g, { text: ZONE_NAMES[p.zone], sub: p.zone === Zone.Field ? 'Begonia Brilliance' : 'Flower Dome', bg: '#2b2420', fg: '#f0e6d0' }, 0, 1.03, 0.035, 1.44, 0.44);
        });
      }
      const rise = p.hi - p.lo;
      if (cacc > 9 && rise > 0.45 && rise < 1.5) {
        cacc = r.r(-6, 0);
        const k = r.i(6);
        if (k < 3 && p.zone !== Zone.Field) g.at(p.x, p.lo, p.z, rot, () => board(W, g, rise + 0.05, p.zone));
        else if (k < 5) { // plant label
          const [x, z] = at(-0.5);
          g.at(x, p.hi, z, rot + r.g() * 0.3, () => { g.set(lin(0x222222), M.Metal, 40); g.box(0, 0, 0, 0.02, 0.6, 0.02); g.box(0, 0.55, 0.01, 0.16, 0.1, 0.01, true); });
        } else { // uplight fixture
          const [x, z] = at(-0.45); g.set(lin(0x222222), M.Metal, 50); g.lathe(x, p.hi, z, [[0.03, 0], [0.03, 0.2], [0.07, 0.22], [0.08, 0.36], [0.01, 0.36]], 6);
        }
      }
      if (isLedge(p)) {
        if (acc > 1.3) {
          acc = 0; const [x, z] = at(0.3);
          f.obstacles.push({ x, z, r: 0.45 });
          if (r.f() < 0.6) W.spots.push({ x, y: p.lo, z, dx: -p.nx, dz: -p.nz, pose: r.pick(['sit', 'sit', 'sitphone']) });
          if (i % 6 === 0) W.lamps.push({ x, y: p.lo, z, r: 3, c: [1, 0.65, 0.3], i: 1.5, up: 0 });
        }
        continue;
      }
      if (acc > 38 && wide && Math.hypot(p.x + 58, p.z + 7) > 8 && level && nb < 26) {
        acc = 0; nb++;
        const [x, z] = at(0.55);
        g.at(x, p.lo, z, rot, () => bench(g));
        f.obstacles.push({ x: x - p.nz * 0.5, z: z + p.nx * 0.5, r: 0.4 }, { x: x + p.nz * 0.5, z: z - p.nx * 0.5, r: 0.4 });
        if (nb % 3 === 0) { const bx = x - p.nz * 1.5, bz = z + p.nx * 1.5; g.set(lin(0x4a4c4a), M.Metal, 60); g.lathe(bx, p.lo, bz, [[0.22, 0], [0.24, 0.8], [0.2, 0.9], [0.08, 0.9], [0.08, 0.8]], 10); f.obstacles.push({ x: bx, z: bz, r: 0.28 }); }
        for (const o of [-0.45, 0.45]) if (r.f() < 0.6) W.spots.push({ x: x - p.nz * o, y: p.lo, z: z + p.nx * o, dx: -p.nx, dz: -p.nz, pose: r.pick(['sit', 'sit', 'sitphone']) });
      } else if (sacc > (p.lo < 0.5 ? 4.5 : 6) && f.d(...at(1.9)) < -0.2 && Math.hypot(p.x + 75, p.z + 45) > 5 && Math.hypot(p.x + 57, p.z + 34.5) > 4 && Math.hypot(p.x + 57, p.z + 50) > 4) {
        sacc = r.r(-3, 1);
        const [x, z] = at(0.7);
        if (r.f() < 0.25) { const [a, b] = at(1.1); W.spots.push({ x: a - p.nz * 0.5, y: p.lo, z: b + p.nx * 0.5, dx: p.nz, dz: -p.nx, pose: 'talk' }, { x: a + p.nz * 0.5, y: p.lo, z: b - p.nx * 0.5, dx: -p.nz, dz: p.nx, pose: 'talk' }); }
        else W.spots.push({ x, y: p.lo, z, dx: p.nx, dz: p.nz, pose: r.pick(['photo', 'look', 'look', 'photo', 'phone', 'stand']) });
      }
    }
  }
}
