import { forwardOf, headingOf, leftOf, type Pose, type SurfaceKind, type Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';

/** Synthetic layout that exercises every feature. Used by the visual tests. */
export function fixtureLayout(): GreyboxLayout {
  const N = 720;
  const P = (t: number): Vec3 => {
    const a = t * Math.PI * 2;
    const k = 1 + 0.28 * Math.sin(3 * a + 0.5) + 0.08 * Math.sin(7 * a);
    return { x: 200 + Math.cos(a) * 420 * k, y: 30 + 8 * Math.sin(2 * a), z: -100 - Math.sin(a) * 300 * k };
  };
  const pts = Array.from({ length: N }, (_, i) => P(i / N));
  let s = 0;
  const samples: RoadSample[] = pts.map((p, i) => {
    const n = pts[(i + 1) % N], o = pts[(i + N - 1) % N];
    const d = { x: n.x - o.x, y: n.y - o.y, z: n.z - o.z };
    const l = Math.hypot(d.x, d.y, d.z);
    const t = i / N;
    const h = headingOf(d.x, d.z);
    const lf = leftOf(h);
    const bank = t > 0.55 && t < 0.65 ? 0.25 * Math.sin(((t - 0.55) / 0.1) * Math.PI) : 0;
    const left = { x: lf.x * Math.cos(bank), y: Math.sin(bank), z: lf.z * Math.cos(bank) };
    const tan = { x: d.x / l, y: d.y / l, z: d.z / l };
    const normal = { x: left.y * tan.z - left.z * tan.y, y: left.z * tan.x - left.x * tan.z, z: left.x * tan.y - left.y * tan.x };
    const sh: SurfaceKind = (['grass', 'dirt', 'sand'] as const)[Math.floor(t * 9) % 3];
    const out: RoadSample = {
      s, pos: p, tangent: tan, left, normal, halfWidth: 10,
      surface: t > 0.75 && t < 0.79 ? 'dirt' : 'road',
      shoulderL: t > 0.36 && t < 0.46 ? 0 : 6, shoulderR: t > 0.36 && t < 0.46 ? 0 : 6,
      shoulderSurface: sh,
      wallL: !(t > 0.15 && t < 0.46), wallR: !(t > 0.3 && t < 0.5),
      solid: !(t > 0.4 && t < 0.408),
    };
    s += Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z);
    return out;
  });
  const hd = (q: RoadSample) => headingOf(q.tangent.x, q.tangent.z);
  const pose = (q: RoadSample, off: number): Pose => ({ x: q.pos.x + q.left.x * off, y: q.pos.y + q.left.y * off, z: q.pos.z + q.left.z * off, heading: hd(q) });
  const r = samples[284], pd = samples[60], g = samples[40];
  const side: RoadSample[] = [];
  let ss = 0;
  for (let i = 0; i <= 60; i++) {
    const q = samples[450 + i];
    const off = 45 * Math.sin((i / 60) * Math.PI);
    const pos = { x: q.pos.x + q.left.x * off, y: q.pos.y, z: q.pos.z + q.left.z * off };
    if (i) ss += Math.hypot(pos.x - side[i - 1].pos.x, pos.z - side[i - 1].pos.z);
    side.push({ ...q, s: ss, pos, halfWidth: 5, surface: 'dirt', shoulderL: 0, shoulderR: 0, wallL: i > 15 && i < 45, wallR: false, solid: true });
  }
  for (let i = 0; i <= 60; i++) {
    const prev = side[Math.max(0, i - 1)].pos, nx = side[Math.min(60, i + 1)].pos;
    const l = Math.hypot(nx.x - prev.x, nx.z - prev.z);
    side[i].tangent = { x: (nx.x - prev.x) / l, y: 0, z: (nx.z - prev.z) / l };
    side[i].left = leftOf(headingOf(nx.x - prev.x, nx.z - prev.z));
  }
  const w0 = samples[150];
  const f = forwardOf(hd(w0));
  return {
    id: 'greybox', name: 'Proving Ground',
    ribbons: [{ id: 'main', closed: true, length: s, samples }, { id: 'cut', closed: false, length: ss, samples: side }],
    ramps: [{ id: 'r', ...r.pos, heading: hd(r), width: 12, length: 10, height: 2, launch: 0 }],
    pads: [{ id: 'p', kind: 'boostPad', ...pd.pos, heading: hd(pd), width: 5, length: 8 }, { id: 'g', kind: 'glidePad', ...g.pos, heading: hd(g), width: 5, length: 8 }],
    rails: [{ id: 0, closed: false, points: samples.slice(90, 110).map((q) => { const p = pose(q, 12); return { x: p.x, y: p.y + 0.8, z: p.z }; }) }],
    walls: [{ id: 'w', points: [0, 20].map((k) => ({ x: w0.pos.x + f.x * k, y: w0.pos.y, z: w0.pos.z + f.z * k })), height: 1, rideable: false },
      { id: 'w2', points: samples.slice(400, 430).map((q) => pose(q, 15)), height: 5, rideable: true }],
    water: [{ id: 'pool', y: 10, outline: [[150, -150], [260, -150], [260, -50], [150, -50]] }],
    coins: [], features: [],
    spawns: Array.from({ length: 12 }, (_, i) => pose(samples[N - 2 - Math.floor(i / 2) * 2 - (i % 2)], i % 2 ? -4 : 4)),
    bounds: { minX: -350, minZ: -500, maxX: 750, maxZ: 300 },
    baseY: 0,
  };
}
