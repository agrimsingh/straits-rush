import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../../core/rng';
import type { CameraPose, FrameInfo, SandboxModule, WorldContext } from '../../../core/world-types';
import { CLASSES } from '../sim/classes';
import { qualityScale, type LifeFrame, type VehicleView } from '../sim/shared';
import { LIVERIES } from './livery';
import { addLights, type LocalLightDesc } from '../../../render/lighting/shared';
import { Fleet } from './renderer';
import { DEFAULT_DESTS } from './text';

const LANE = 3.4;
const cls = (id: string) => Math.max(0, CLASSES.findIndex((c) => c.id === id));
const mk = (o: Partial<VehicleView>): VehicleView => ({ id: 0, cls: 0, seed: 1, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, dive: 0, speed: 0, odometer: 0, steer: 0, brake: 0, indicator: 0, fade: 1, ...o });

/** Lane centre. Keep left: northbound (-z) traffic uses negative x. */
const laneX = (dir: number, lane: number) => dir * (0.4 + LANE * (lane + 0.5));

interface Scripted { v: VehicleView; kind: 'flow' | 'turn' | 'stop'; s0: number; speed: number; dir: number; lane: number; period: number; off: number }

class Path {
  pts: { x: number; z: number; s: number }[] = [];
  len = 0;
  add(x: number, z: number) {
    const p = this.pts[this.pts.length - 1];
    if (p) this.len += Math.hypot(x - p.x, z - p.z);
    this.pts.push({ x, z, s: this.len });
  }
  at(s: number, o: { x: number; z: number }) {
    s = Math.max(0, Math.min(this.len - 1e-3, s));
    let lo = 0, hi = this.pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.pts[m].s <= s) lo = m; else hi = m; }
    const a = this.pts[lo], b = this.pts[hi], t = (s - a.s) / (b.s - a.s || 1);
    o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t;
    return o;
  }
}

const JUNCTION = -60, BUSY = 440;

function turnPath() {
  // northbound kerb lane, left turn into the side street heading west
  const p = new Path(), x = laneX(-1, 2), zc = JUNCTION + 12, zEnd = JUNCTION + 3;
  for (let z = zc + 184; z > zc; z -= 2) p.add(x, z);
  const rx = 9;
  for (let i = 0; i <= 30; i++) { const a = (i / 30) * Math.PI / 2; p.add(x - rx + rx * Math.cos(a), zc - (zc - zEnd) * Math.sin(a)); }
  for (let d = 2; d < 140; d += 4) p.add(x - rx - d, zEnd);
  return p;
}

/** Piecewise speed profile -> distance. */
function profile(segs: [number, number, number][]) {
  const step = 0.05, T = segs.reduce((a, s) => a + s[0], 0), n = Math.ceil(T / step);
  const S = new Float32Array(n + 1), V = new Float32Array(n + 1), A = new Float32Array(n + 1);
  let s = 0, i = 0;
  for (const [d, a, b] of segs) {
    const k = Math.round(d / step);
    for (let j = 0; j < k && i < n; j++, i++) { const v = a + ((b - a) * j) / k; S[i] = s; V[i] = v; A[i] = (b - a) / d; s += v * step; }
  }
  for (; i <= n; i++) { S[i] = s; V[i] = V[i - 1]; }
  return { T, at: (t: number) => { const f = Math.max(0, Math.min(n - 0.001, t / step)), i = f | 0, u = f - i; return [S[i] + (S[i + 1] - S[i]) * u, V[i], A[i]]; } };
}

function pickClass(r: Rng) {
  const tot = CLASSES.reduce((s, c) => s + c.share, 0);
  let u = r.next() * tot;
  for (let i = 0; i < CLASSES.length; i++) { u -= CLASSES[i].share; if (u < 0 && CLASSES[i].share > 0) return i; }
  return 0;
}

function buildSet(ctx: WorldContext, G0: number) {
  const g = new THREE.Group();
  const lights: LocalLightDesc[] = [];
  const parts = new Map<string, THREE.BufferGeometry[]>();
  const box = (mat: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const b = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed(); b.translate(x, G0 + y, z);
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat)!.push(b);
  };
  const plane = (mat: string, x: number, z: number, sx: number, sz: number, y = 0) => {
    const b = new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2); b.translate(x, G0 + y, z);
    if (!parts.has(mat)) parts.set(mat, []);
    const n = b.toNonIndexed(); parts.get(mat)!.push(n);
  };
  const half = 0.4 + LANE * 3 + 0.3;
  plane('asphalt', 0, -100, half * 2, 900);
  plane('asphalt', -half - 70, JUNCTION, 140, 12);
  plane('asphalt', -half - 3, JUNCTION + 9, 6, 6);
  plane('asphalt', 70, 20, 110, 180); // lineup apron
  plane('asphalt', 200, -150, 30, 700); // busy road
  plane('grass', 0, -100, 3000, 3000, -0.03);
  // kerbs and pavement
  const walk = (x: number, z0: number, z1: number, side: number) => {
    box('concrete', x + side * 2, 0.08, (z0 + z1) / 2, 4, 0.16, z1 - z0);
    for (let z = z0; z < z1 - 1; z += 1) box((z | 0) % 2 ? 'kerbB' : 'kerbW', x + side * 0.1, 0.085, z + 0.5, 0.21, 0.17, 1);
  };
  const kerb = (x: number, z0: number, z1: number, side: number) => {
    const a = Math.max(z0, -160), b = Math.min(z1, 100);
    if (z0 < a) box('concrete', x + side * 2, 0.08, (z0 + a) / 2, 4, 0.16, a - z0);
    if (z1 > b) box('concrete', x + side * 2, 0.08, (b + z1) / 2, 4, 0.16, z1 - b);
    walk(x, a, b, side);
  };
  kerb(-half, -550, JUNCTION - 6, -1); kerb(-half, JUNCTION + 12, 350, -1); kerb(half, -550, 350, 1);
  for (let z = -540; z < 340; z += 12) {
    for (const d of [-1, 1]) for (const l of [0, 1]) plane('marking', d * (0.4 + LANE * (l + 1)), z, 0.12, 4, 0.012);
  }
  plane('marking', -0.12, -100, 0.12, 900, 0.012); plane('marking', 0.12, -100, 0.12, 900, 0.012);
  plane('yellow', -half + 0.3, 151, 0.12, 398, 0.012); plane('yellow', half - 0.3, -100, 0.12, 900, 0.012);
    for (const d of [-1, 0, 1]) for (let z = -490; z < 200; z += 12) plane('marking', 200 + d * 7, z, 0.12, 4, 0.012);
  for (let d = -3; d <= 3; d += 2) for (let z = -490; z < 200; z += 12) plane('marking', 200 + d * 3.5, z, 0.12, 4, 0.012);

  // street backdrop
  const r = new Rng(7);
  for (const side of [-1, 1]) for (let z = -400; z < 200;) {
    const len = r.range(25, 60), h = r.range(14, 70), zc = z + len / 2;
    z += len + r.range(6, 20);
    if (side < 0 && Math.abs(zc - JUNCTION) < len / 2 + 14) continue;
    if (side > 0 && Math.abs(zc) < len / 2 + 65) continue;
    const x = side * (half + 14 + 10 + r.range(0, 8));
    box(r.chance(0.5) ? 'glass' : 'concrete', x, h / 2, zc, 20, h, len);
  }
  for (let x = 20; x < 110; x += 30) box('concrete', x, 12, -75, 24, 24, 16);
  for (const z of [-30, -60, 60]) for (const s of [-1, 1]) box('concrete', -2 + 200 + s * 40, 25, z * 4 - 100, 20, 50, 80);
  const trees: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) for (let z = -300; z < 160; z += 16) {
    if (side < 0 && Math.abs(z - JUNCTION - 3) < 14) continue;
    if (side > 0 && z < 120 && z > -80) continue;
    const x = side * (half + 6);
    box('bark', x, 2, z, 0.4, 4, 0.4);
    trees.push(new THREE.IcosahedronGeometry(4, 1).scale(1.3, 0.6, 1.3).translate(x, G0 + 6, z));
  }
  const pole = (x: number, z: number, dir: number) => {
    box('pole', x, 4.5, z, 0.2, 9, 0.2);
    box('pole', x + dir * 1.1, 8.95, z, 2.4, 0.12, 0.12);
    box('glow', x + dir * 2.2, 8.85, z, 0.7, 0.1, 0.3);
    lights.push({ position: { x: x + dir * 2.2, y: G0 + 8.6, z }, preset: 'street' });
  };
  for (let z = -360; z < 300; z += 32) {
    if (Math.abs(z + 5 - JUNCTION) > 13) pole(-half - 0.8, z + 8, 1);
    pole(half + 0.8, z - 8, -1);
    pole(184.5, z - 100, 1); pole(215.5, z - 100, -1);
  }
  for (let x = 30; x < 120; x += 22) for (const z of [-24, 14, 46]) lights.push({ position: { x, y: G0 + 9, z }, preset: 'street' });
  const glow = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffe8d2, emissiveIntensity: 0 });
  const mats: Record<string, () => THREE.Material> = {
    asphalt: () => ctx.materials.get('asphalt', { color: 0x4a4a4b, roughness: 0.88 }),
    grass: () => ctx.materials.get('grass', { color: 0x4e5a32 }),
    concrete: () => ctx.materials.get('concrete', { color: 0x9c998f }),
    glass: () => ctx.materials.get('glass', {}),
    kerbB: () => ctx.materials.get('concrete', { color: 0x2a2a2a }),
    kerbW: () => ctx.materials.get('concrete', { color: 0xc8c8c4 }),
    marking: () => ctx.materials.get('marking', { color: 0xd8d8d0 }),
    yellow: () => ctx.materials.get('marking', { color: 0xd9a514 }),
    pole: () => ctx.materials.get('metal', { color: 0x8a8d90 }),
    glow: () => glow,
    bark: () => ctx.materials.get('wood', { color: 0x5a4a3a }),
  };
  for (const [k, list] of parts) {
    const m = new THREE.Mesh(mergeGeometries(list), mats[k]());
    m.receiveShadow = true; m.castShadow = k === 'glass' || k === 'bark';
    g.add(m);
  }
  g.add(new THREE.Mesh(mergeGeometries(trees), ctx.materials.get('grass', { color: 0x3c5226 })));
  return { g, lights, glow };
}

const pose = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 55): CameraPose => ({ pos: { x, y, z }, target: { x: tx, y: ty, z: tz }, fov });

const sandbox: SandboxModule = {
  id: 'traffic-fleet', name: 'Traffic fleet', kind: 'vehicle', radius: 40, ground: false,
  async build(ctx, args) {
    const G0 = ctx.world.groundHeight(0, 0);
    const root = new THREE.Group();
    const set = buildSet(ctx, G0);
    root.add(set.g);
    const releaseLights = addLights(set.lights);
    // The build-time warm-up draw needs the group inside the scene.
    ctx.scene.add(root);
    const fleet = new Fleet(ctx, root);
    await fleet.build();
    root.removeFromParent();
    fleet.setDestinations(DEFAULT_DESTS);
    if (args.has('flod')) fleet.forceLod = Number(args.get('flod'));

    const up = (p: CameraPose): CameraPose => ({ pos: { ...p.pos, y: p.pos.y + G0 }, target: { ...p.target, y: p.target.y + G0 }, fov: p.fov });
    const r = new Rng(42);
    let id = 1;
    const withRoute = (v: VehicleView) => { if (CLASSES[v.cls].kind === 'bus') Object.assign(v, DEFAULT_DESTS[(v.seed >>> 0) % DEFAULT_DESTS.length]); return v; };

    // ---- scripted street ----
    const street: Scripted[] = [];
    const turn = turnPath();
    const add = (c: number | string, o: Partial<Scripted> & { kind: Scripted['kind'] }, v: Partial<VehicleView> = {}) => {
      const view = withRoute(mk({ id: id++, cls: typeof c === 'string' ? cls(c) : c, seed: r.u32(), y: G0, ...v }));
      street.push({ v: view, s0: 0, speed: 10, dir: -1, lane: 0, period: 40, off: 0, ...o });
    };
    const sheets: (string | number)[][] = [
      ['sedan', 'taxi', 'suv', 'mpv', 'police', 'sedan', 'rider', 'suv', 'taxi', 'van'],
      ['bus-dd', 'suv', 'rider', 'sedan', 'ambulance', 'taxi', 'bus-sd', 'sedan', 'mpv', 'ebike'],
    ];
    for (const dir of [-1, 1]) for (const lane of [0, 1]) {
      const list = sheets[(lane + (dir > 0 ? 1 : 0)) % 2];
      list.forEach((c, i) => add(dir > 0 && i % 3 === 1 ? pickClass(r) : c, { kind: 'flow', dir, lane, s0: i * 30 + lane * 13 + r.range(0, 6), speed: lane ? 9 : 12 }));
    }
    const tp = profile([[11, 13, 13], [4, 13, 5], [3.5, 5, 5], [4, 5, 11], [14, 11, 11]]);
    ['taxi', 'suv', 'sedan', 'rider', 'mpv', 'van', 'sedan', 'taxi', 'suv'].forEach((c, i) => add(c, { kind: 'turn', period: tp.T, off: (i / 9) * tp.T }));
    const sp = profile([[12, 10, 10], [5, 10, 0], [6, 0, 0], [7, 0, 11], [16, 11, 11]]);
    ['bus-dd', 'taxi', 'bus-sd', 'sedan'].forEach((c, i) => add(c, { kind: 'stop', dir: 1, lane: 2, period: sp.T, off: (i / 4) * sp.T }));

    // ---- lineup ----
    const lineup: VehicleView[] = [];
    const spots: Record<string, VehicleView> = {};
    const findSeed = (c: number, want: (a: ReturnType<Fleet['appearance']>) => boolean) => {
      for (let s = 1; s < 5000; s++) { const seed = Math.imul(s, 2654435761) >>> 0; if (want(fleet.appearance(c, seed))) return seed; }
      return 1;
    };
    const order = ['sedan', 'taxi', 'suv', 'mpv', 'police', 'van', 'rider', 'ebike', 'ambulance', 'bus-sd', 'bus-dd'];
    let lx = 22;
    const park = (name: string, cid: string, seed: number, row = 0) => {
      const c = cls(cid), C = CLASSES[c];
      lx += C.width / 2;
      const v = withRoute(mk({ id: id++, cls: c, seed, x: lx, y: G0, z: row ? 30 : C.length > 8 ? -12 : -10, heading: 0.35 }));
      lx += C.width / 2 + (C.length > 8 ? 5 : row ? 2 : 1.6);
      lineup.push(v); spots[name] = v;
      return v;
    };
    const nice: Record<string, string> = { sedan: 'silver', suv: 'pearl white', mpv: 'blue', taxi: 'comfortdelgro blue', van: 'van white', rider: 'grab', ambulance: 'scdf blue', ebike: 'ebike panda' };
    const shown: Record<string, string> = { sedan: 'sedan', taxi: 'liftback', suv: 'crossover', mpv: 'mpv' };
    for (const cid of order) {
      const c = cls(cid);
      const seed = findSeed(c, (a) => (!nice[cid] || LIVERIES[a.livery].name === nice[cid]) && (!shown[cid] || fleet.models[a.model].def.id === shown[cid]) && !(a.bits & 140));


      const v = park(cid, cid, seed);
      if (CLASSES[c].kind === 'bus') Object.assign(v, DEFAULT_DESTS[1]);
    }
    lx = 22;
    const extra: [string, string, string][] = [
      ['sedan-b', 'sedan', 'gunmetal'], ['sedan-c', 'sedan', 'pearl white'], ['suv-b', 'suv', 'black'], ['suv-c', 'suv', 'light grey'], ['mpv-b', 'mpv', 'red'],
      ['taxi-yellow', 'taxi', 'comfortdelgro yellow'], ['taxi-green', 'taxi', 'grabcab green'], ['taxi-red', 'taxi', 'transcab red'],
      ['taxi-silver', 'taxi', 'strides premier silver'], ['taxi-copper', 'taxi', 'prime copper'], ['rider-b', 'rider', 'panda'], ['ambulance-b', 'ambulance', 'scdf checker'],
    ];
    extra.forEach(([n, cid, col], i) => {
      const c = cls(cid);
      const want = cid === 'sedan' ? (i === 0 ? 'liftback' : 'sedan') : shown[cid] ?? '';
      park(n, cid, findSeed(c, (a) => LIVERIES[a.livery].name === col && (!want || fleet.models[a.model].def.id === want) && !(a.bits & 132)), 1);
    });
    // every body and lamp set side by side
    lx = 24;
    const mixRow: [string, string, string, string, number][] = [
      ['mix-sedan', 'sedan', 'sedan', 'silver', 0], ['mix-exec', 'sedan', 'exec', 'dark blue', 0], ['mix-hatch', 'sedan', 'hatch', 'red', 0],
      ['mix-hatch-b', 'suv', 'hatch', 'white two-tone', 128], ['mix-liftback', 'sedan', 'liftback', 'pearl white', 128], ['mix-crossover', 'suv', 'crossover', 'gunmetal', 0],
      ['mix-crossover-b', 'suv', 'crossover', 'teal', 128], ['mix-suvbox', 'suv', 'suvbox', 'black', 0], ['mix-mpv', 'mpv', 'mpv', 'champagne', 0], ['mix-mpv-b', 'mpv', 'mpv', 'blue', 128],
      ['lorry', 'van', 'lorry', 'lorry white blue', 0], ['lorry-box', 'van', 'lorry', 'lorry blue', 1],
    ];
    for (const [n, cid, model, col, alt] of mixRow) {
      const v = park(n, cid, findSeed(cls(cid), (a) => LIVERIES[a.livery].name === col && fleet.models[a.model].def.id === model && (model === 'lorry' ? ((a.bits >> 10) & 1) === alt : (a.bits & 128) === alt) && !(a.bits & 8)), 1);
      v.z = 62; lx -= 0.4;
    }

    // ---- busy ----
    const busy: { v: VehicleView; s: number; speed: number; dir: number }[] = [];
    const br = new Rng(5);
    for (let lane = 0; lane < 8; lane++) {
      const dir = lane < 4 ? -1 : 1, speed = 6 + (lane % 4) * 1.5;
      let s = br.range(0, 8);
      const n = lane < 6 ? 19 : 18;
      const gapAvg = BUSY / n;
      for (let i = 0; i < n; i++) {
        const c = i % 9 === 4 && lane % 4 === 0 ? cls(i % 2 ? 'bus-sd' : 'bus-dd') : pickClass(br);
        busy.push({ v: withRoute(mk({ id: id++, cls: c, seed: br.u32(), x: 200 + (lane - 3.5) * 3.5, y: G0, heading: dir < 0 ? 0 : Math.PI, speed })), s, speed, dir });
        s += gapAvg * br.range(0.8, 1.2);
      }
    }
    const tmp = { x: 0, z: 0 }, tmp2 = { x: 0, z: 0 }, tmp3 = { x: 0, z: 0 };
    const views: VehicleView[] = [], custom = mk({});
    let override: Partial<VehicleView> | null = null;
    let mode = 'street', t = Number(args.get('t') ?? 0), solo: string | null = null;
    const smoothstep = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

    const animate = (sc: Scripted) => {
      const v = sc.v;
      v.brake = 0; v.indicator = 0; v.steer = 0; v.roll = 0; v.dive = 0; v.doors = 0;
      if (sc.kind === 'flow') {
        const L = 300;
        // stop-go wave, integrated in closed form
        const w = (Math.PI * 2) / 20, amp = 0.75;
        const ph = w * t - w + sc.lane * 1.3 + 1.2;
        const d = sc.speed * (t + (amp / w) * Math.cos(ph));
        v.speed = sc.speed * (1 - amp * Math.sin(ph));
        const acc = -sc.speed * amp * w * Math.cos(ph);
        const s = (((sc.s0 + d) % L) + L) % L;
        v.z = sc.dir < 0 ? 120 - s : -180 - s + L;
        v.x = laneX(sc.dir, sc.lane); v.heading = sc.dir < 0 ? 0 : Math.PI;
        v.odometer = 100 + d; v.brake = acc < -1 ? 1 : 0; v.dive = Math.max(-0.02, Math.min(0.025, -acc * 0.007));
        v.fade = smoothstep(0, 15, s) * smoothstep(L, L - 15, s);
      } else if (sc.kind === 'turn') {
        const tt = (t + sc.off) % sc.period;
        const [s, sp_, a] = tp.at(tt);
        const wb = CLASSES[v.cls].wheelbase;
        const P0 = turn.at(s + wb / 2, tmp), fx = P0.x, fz = P0.z;
        const P1 = turn.at(s - wb / 2, tmp2);
        v.heading = Math.atan2(-(fx - P1.x), -(fz - P1.z));
        v.x = (fx + P1.x) / 2; v.z = (fz + P1.z) / 2;
        const P2 = turn.at(s + wb / 2 + 2, tmp3);
        let dh = Math.atan2(-(P2.x - fx), -(P2.z - fz)) - v.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        v.steer = Math.max(-0.6, Math.min(0.6, dh * 1.6));
        v.speed = sp_; v.odometer = s; v.brake = a < -0.5 ? 1 : 0; v.dive = -a * 0.008;
        v.roll = (CLASSES[v.cls].kind === 'rider' ? -0.5 : 0.06) * v.steer;
        v.indicator = tt > 11 && tt < 18.5 ? 1 : 0;
        v.fade = smoothstep(0, 1, tt) * smoothstep(sc.period, sc.period - 1.5, tt);
      } else {
        const tt = (t + sc.off) % sc.period;
        const [s, sp_, a] = sp.at(tt);
        v.x = laneX(1, 2); v.z = -165 + s; v.heading = Math.PI;
        v.speed = sp_; v.odometer = s; v.brake = a < -0.5 || sp_ === 0 ? 1 : 0; v.dive = -a * 0.006;
        v.doors = smoothstep(17.3, 18.3, tt) * smoothstep(22.8, 21.8, tt);
        v.indicator = tt > 21.5 && tt < 26 ? -1 : tt > 14 && tt < 17.5 ? 1 : 0;
        v.fade = smoothstep(0, 1, tt) * smoothstep(sc.period, sc.period - 1.5, tt);
      }
    };

    const populate = () => {
      views.length = 0;
      if (mode === 'street') for (const s of street) { animate(s); views.push(s.v); }
      else if (mode === 'lineup') {
        const one = solo ? spots[solo] : null;
        if (one && override) views.push(Object.assign(custom, { doors: 0, route: undefined }, one, override));
        else for (const v of lineup) if (!one || one === v) views.push(v);
      }
      else { for (const b of busy) {
        const s = (b.s + b.speed * t) % BUSY, v = b.v;
        v.z = b.dir < 0 ? 150 - s : 150 - BUSY + s;
        v.brake = (v.id * 7 + Math.floor(t / 5)) % 5 === 0 ? 1 : 0;
        v.fade = smoothstep(0, 12, s) * smoothstep(BUSY, BUSY - 12, s); v.odometer = b.speed * t;
        views.push(v); }
      }
    };

    const cams: Record<string, { mode: string; p: CameraPose; solo?: string }> = {
      kart: { mode: 'street', p: pose(-5.4, 2, 20, -4.5, 1.2, -30, 60) },
      oncoming: { mode: 'street', p: pose(-0.3, 3, 10, 4, 1, -20, 55) },
      turn: { mode: 'street', p: pose(-13, 2, JUNCTION - 4, -11.5, 0.5, JUNCTION + 8, 60) },
      stop: { mode: 'street', p: pose(13, 2.2, -8, 8.8, 1.6, -22, 60) },
      elevated: { mode: 'street', p: pose(-9, 14, 30, 0, 0, -15, 55) },
      far: { mode: 'street', p: pose(2, 22, 130, 0, 0, -20, 40) },
      lineup: { mode: 'lineup', p: pose(spots.police.x, 3.6, -31, spots.police.x, 1.2, -10, 58) },
      taxis: { mode: 'lineup', p: pose(spots['taxi-red'].x - 1, 2.2, 19, spots['taxi-red'].x - 1, 0.6, 30, 58) },
      chase: { mode: 'street', p: pose(laneX(-1, 1), 2, 40, laneX(-1, 1), 1, 0, 60) },
      mix: { mode: 'lineup', p: pose(spots['mix-crossover'].x - 2, 3.2, 47, spots['mix-crossover'].x - 2, 0.6, 62, 70) },
      'mix-rear': { mode: 'lineup', p: pose(spots['mix-crossover'].x - 2, 3.2, 77, spots['mix-crossover'].x - 2, 0.6, 62, 70) },
      skyline: { mode: 'busy', p: pose(204, 40, 400, 200, 0, -50, 30) },
      busy: { mode: 'busy', p: pose(198, 3, -110, 200, 1, -190, 60) },
    };
    for (const [name, v] of Object.entries(spots)) {
      const C = CLASSES[v.cls], d = Math.max(4.2, C.length * 1.25 + C.height * 0.6);
      const at = (ang: number, h: number, k = 1) => {
        // ang 0 = in front of the vehicle, positive toward its left
        const a = v.heading + ang;
        return pose(v.x - Math.sin(a) * d * k, h, v.z - Math.cos(a) * d * k, v.x, C.height * 0.45, v.z, 40);
      };
      const h = Math.min(2.2, 0.7 + C.height * 0.6);
      cams[name] = { mode: 'lineup', solo: name, p: at(0.65, h) };
      cams[name + '-front'] = { mode: 'lineup', solo: name, p: at(-0.65, h) };
      cams[name + '-rear'] = { mode: 'lineup', solo: name, p: at(Math.PI - 0.65, h + 0.1) };
      cams[name + '-side'] = { mode: 'lineup', solo: name, p: at(Math.PI / 2, h, 1.1) };
    }

    const life: LifeFrame = { time: t, clock: 0, night: 0, scale: 1, racing: false, focus: { x: 0, y: G0, z: 0 }, player: null };
    let chasing = false;
    const chasePose = pose(0, 0, 0, 0, 0, 0, 60);
    const select = (name: string) => {
      const c = cams[name] ?? cams.kart;
      chasing = name === 'chase';
      mode = c.mode; solo = c.solo ?? null;
      return up(c.p);
    };
    const first = select(args.get('bview') ?? 'kart');
    let active = true;
    const game = () => (window as any).__game;
    if (!ctx.params.cam) { ctx.camera.position.set(first.pos.x, first.pos.y, first.pos.z); ctx.camera.lookAt(first.target.x, first.target.y, first.target.z); ctx.camera.fov = first.fov!; ctx.camera.updateProjectionMatrix(); }

    const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
    const api = {
      views: Object.keys(cams), fleet, spots, vehicleViews: views,
      /** Overrides fields of the solo vehicle, e.g. { brake: 1, indicator: 2 }. */
      set(o: Partial<VehicleView> | null) { override = o; game().render(2); },
      async view(name: string) {
        const p = select(name);
        ctx.services.get<any>('render')?.pipeline?.post?.resetHistory?.();
        await game().setCamera(p, false);
        game().render(ctx.services.get<any>('render')?.pipeline?.post ? 20 : 2);
        return fleet.stats();
      },
      seek(s: number) { t = s; game().render(1); },
      setActive(on: boolean) { active = on; },
      measure(frames = 60) {
        const g = game(), gl = ctx.renderer.getContext(), px = new Uint8Array(4);
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        active = true; g.render(5); sync();
        const st = fleet.stats();
        const t0 = performance.now();
        for (let i = 0; i < 400; i++) fleet.draw(views, views.length, g.app.frame, life);
        const cpu = (performance.now() - t0) / 400;
        const A: number[] = [], B: number[] = [];
        for (let rep = 0; rep < 7; rep++) for (const on of [false, true]) {
          active = on; g.render(3); sync();
          const s = performance.now(); g.render(frames); sync();
          (on ? B : A).push((performance.now() - s) / frames);
        }
        active = true; g.render(1);
        return { ...st, listed: views.length, cpuMs: +cpu.toFixed(4), frameWith: +median(B).toFixed(3), frameWithout: +median(A).toFixed(3), addedMs: +(median(B) - median(A)).toFixed(3) };
      },
    };
    (window as any).__traffic = api;
    let placed = false;
    return {
      object: root,
      update(f: FrameInfo) {
        if (!placed) { placed = true; if (!ctx.params.cam) queueMicrotask(() => game()?.setCamera(first, false)); }
        t += f.dt;
        life.time = t; life.night = ctx.env.night; life.clock = ctx.env.timeOfDay * 3600 + t; set.glow.emissiveIntensity = ctx.env.night * 3; life.scale = qualityScale(ctx.quality.level);
        populate();
        if (chasing) {
          // follow the second vehicle in the left-middle lane at kart height
          const v = street[11].v, cam = ctx.camera, pin: CameraPose | null = game()?.app?.camOverride ?? null;
          const c = chasePose;
          c.pos.x = v.x + 0.3; c.pos.y = G0 + 2; c.pos.z = v.z + 7.5;
          c.target.x = v.x + 0.3; c.target.y = G0 + 1.1; c.target.z = v.z - 10;
          if (pin) { Object.assign(pin.pos, c.pos); Object.assign(pin.target, c.target); }
          cam.position.set(c.pos.x, c.pos.y, c.pos.z); cam.lookAt(c.target.x, c.target.y, c.target.z);
        }
        fleet.draw(views, active ? views.length : 0, f, life);
      },
      dispose() { releaseLights(); fleet.dispose(); },
    };
  },
};
export default sandbox;
