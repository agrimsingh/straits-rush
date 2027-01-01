import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootTrace } from '../../../../core/bootTrace';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { compileTrack, makeLoc, trackOf, type Track, type XZ } from '../../../../sim/track';
import { provingSpec } from '../../../../sim/track/fixtures/proving';
import supertree from '../../../../tracks/supertree-loop/track';
import { cutTriangles } from '../../cut';
import { bakeSteps as kitSteps, Geo as KitGeo } from '../garden-c/kit';
import { bake, bakeSteps, BLADE, clamp, Geo, GLOW, Rng, SIGN, ss, STRIDE, type Lamp, type V } from '../garden/geo';
import { itperfOn } from './flag';
import { locator } from './locate';
import { inTurn, PACE } from './pace';
import { finish } from './steps';

// The bakes as they were before they were split into steps.
function oldBake(g: Geo, lamps: Lamp[], floor: (x: number, y: number, z: number) => number) {
  const n = g.count, A = g.v.a;
  const pos = new Float32Array(n * 3), nrm = new Int8Array(n * 4), uv = new Float32Array(n * 2), col = new Float32Array(n * 4);
  const info = new Float32Array(n * 2), lit = new Float32Array(n * 3), dir = new Int8Array(n * 4);
  const H = (x: number) => x;
  const C = 6, cells = new Map<number, Lamp[]>();
  for (const l of lamps) for (let i = Math.floor((l.p[0] - l.r) / C); i <= Math.floor((l.p[0] + l.r) / C); i++) for (let j = Math.floor((l.p[2] - l.r) / C); j <= Math.floor((l.p[2] + l.r) / C); j++) {
    const k = i * 8192 + j; let q = cells.get(k); if (!q) cells.set(k, (q = [])); q.push(l);
  }
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, x = A[o], y = A[o + 1], z = A[o + 2], nx = A[o + 3], ny = A[o + 4], nz = A[o + 5], code = A[o + 11];
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    nrm[i * 4] = nx * 127; nrm[i * 4 + 1] = ny * 127; nrm[i * 4 + 2] = nz * 127; nrm[i * 4 + 3] = clamp(A[o + 12]) * 127;
    uv[i * 2] = A[o + 6]; uv[i * 2 + 1] = A[o + 7];
    col[i * 4] = H(A[o + 8]); col[i * 4 + 1] = H(A[o + 9]); col[i * 4 + 2] = H(A[o + 10]); col[i * 4 + 3] = H(A[o + 13]);
    info[i * 2] = code; info[i * 2 + 1] = y - floor(x, y, z);
    if (code === GLOW || code === SIGN) continue;
    const leafy = code > -0.5 || code === BLADE;
    let r = 0, gg = 0, b = 0, dx = 0, dy = 0, dz = 0, sum = 0;
    const L = cells.get(Math.floor(x / C) * 8192 + Math.floor(z / C));
    if (L) for (const l of L) {
      let vx = l.p[0] - x, vy = l.p[1] - y, vz = l.p[2] - z; const d2 = vx * vx + vy * vy + vz * vz, r2 = l.r * l.r;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) + 1e-4; vx /= d; vy /= d; vz /= d;
      let w = 1 - (d2 / r2) ** 2; w *= w;
      let e = (l.I * w) / (d2 + (l.soft ?? 0.6)) * (leafy ? l.leaf ?? 1 : l.hard ?? 1);
      if (l.dir) { const c = -(vx * l.dir[0] + vy * l.dir[1] + vz * l.dir[2]), k = l.cone ?? 0.5; e *= 0.06 + 0.94 * ss(k, k + (1 - k) * 0.6, c); }
      if (e < 1e-3) continue;
      const nd = vx * nx + vy * ny + vz * nz;
      const s = leafy ? 0.15 + 1.1 * clamp(nd * 0.75 + 0.3) : 0.08 + 0.92 * clamp(nd * 0.9 + 0.1);
      r += l.c[0] * e * s; gg += l.c[1] * e * s; b += l.c[2] * e * s;
      dx += vx * e * s; dy += vy * e * s; dz += vz * e * s; sum += e * s;
    }
    lit[i * 3] = r; lit[i * 3 + 1] = gg; lit[i * 3 + 2] = b;
    if (sum > 0) { dir[i * 4] = (dx / sum) * 127; dir[i * 4 + 1] = (dy / sum) * 127; dir[i * 4 + 2] = (dz / sum) * 127; }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  G.setAttribute('aN', new THREE.BufferAttribute(nrm, 4, true));
  G.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  G.setAttribute('aC', new THREE.BufferAttribute(col, 4));
  G.setAttribute('aI', new THREE.BufferAttribute(info, 2));
  G.setAttribute('aL', new THREE.BufferAttribute(lit, 3));
  G.setAttribute('aD', new THREE.BufferAttribute(dir, 4, true));
  G.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx), 1));
  G.computeBoundingSphere(); G.computeBoundingBox();
  return G;
}

function oldKitBake(g: KitGeo, lamps: Lamp[]): THREE.BufferGeometry {
  const n = g.n, C = 6, cells = new Map<number, Lamp[]>();
  for (const l of lamps) for (let i = Math.floor((l.p[0] - l.r) / C); i <= Math.floor((l.p[0] + l.r) / C); i++) for (let j = Math.floor((l.p[2] - l.r) / C); j <= Math.floor((l.p[2] + l.r) / C); j++) {
    const k = i * 8192 + j; let q = cells.get(k); if (!q) cells.set(k, (q = [])); q.push(l);
  }
  const nrm = new Int8Array(n * 4), col = new Float32Array(n * 4), lit = new Float32Array(n * 3), dir = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 3, x = g.P[o], y = g.P[o + 1], z = g.P[o + 2], m = g.M[i];
    const nl = Math.hypot(g.N[o], g.N[o + 1], g.N[o + 2]) || 1, nx = g.N[o] / nl, ny = g.N[o + 1] / nl, nz = g.N[o + 2] / nl;
    nrm[i * 4] = nx * 127; nrm[i * 4 + 1] = ny * 127; nrm[i * 4 + 2] = nz * 127; nrm[i * 4 + 3] = clamp(g.A[i]) * 127;
    col[i * 4] = g.C[o]; col[i * 4 + 1] = g.C[o + 1]; col[i * 4 + 2] = g.C[o + 2]; col[i * 4 + 3] = m;
    if (m === 12 || m === 13 || m === 14) continue;
    const L = cells.get(Math.floor(x / C) * 8192 + Math.floor(z / C));
    if (!L) continue;
    const lf = (m <= 10);
    let dx = 0, dy = 0, dz = 0, sum = 0;
    for (const l of L) {
      let vx = l.p[0] - x, vy = l.p[1] - y, vz = l.p[2] - z; const d2 = vx * vx + vy * vy + vz * vz, r2 = l.r * l.r;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) + 1e-4; vx /= d; vy /= d; vz /= d;
      let w = 1 - (d2 / r2) ** 2; w *= w;
      let e = ((l.I * w) / (d2 + (l.soft ?? 0.8))) * (lf ? l.leaf ?? 1 : l.hard ?? 1);
      if (l.dir) { const k = l.cone ?? 0.5; e *= 0.03 + 0.97 * ss(k, k + (1 - k) * 0.7, -(vx * l.dir[0] + vy * l.dir[1] + vz * l.dir[2])); }
      if (e < 1e-3) continue;
      const nd = vx * nx + vy * ny + vz * nz;
      e *= lf ? (0.08 + 1.15 * clamp(nd * 0.8 + 0.25)) * (0.7 + 0.6 * (((i * 2654435761) >>> 24) / 255)) : 0.05 + 0.95 * clamp(nd * 0.92 + 0.08);
      lit[o] += l.c[0] * e; lit[o + 1] += l.c[1] * e; lit[o + 2] += l.c[2] * e;
      dx += vx * e; dy += vy * e; dz += vz * e; sum += e;
    }
    if (sum > 0) { dir[i * 4] = (dx / sum) * 127; dir[i * 4 + 1] = (dy / sum) * 127; dir[i * 4 + 2] = (dz / sum) * 127; }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(g.P.slice(0, n * 3), 3));
  G.setAttribute('aN', new THREE.BufferAttribute(nrm, 4, true));
  G.setAttribute('aT', new THREE.BufferAttribute(g.T.slice(0, n * 2), 2));
  G.setAttribute('aC', new THREE.BufferAttribute(col, 4));
  G.setAttribute('aL', new THREE.BufferAttribute(lit, 3));
  G.setAttribute('aD', new THREE.BufferAttribute(dir, 4, true));
  G.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(g.I) : new Uint16Array(g.I), 1));
  G.computeBoundingSphere();
  return G;
}

function lamps(R: Rng, n: number): Lamp[] {
  return Array.from({ length: n }, (_, i) => ({
    p: [R.r(-30, 30), R.r(0, 6), R.r(-30, 30)] as V, c: [R.r(0.5, 1.3), R.r(0.5, 1.2), R.r(0.3, 1)] as V, I: R.r(1, 30), r: R.r(2, 14),
    ...(i % 3 ? {} : { dir: [0.6, 0.8, 0] as V, cone: 0.4 }), ...(i % 2 ? { soft: 1.2, leaf: 0.6 } : { hard: 0.7 }),
  }));
}
function same(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  expect(Object.keys(a.attributes)).toEqual(Object.keys(b.attributes));
  for (const k of Object.keys(b.attributes)) expect(Buffer.from(a.attributes[k].array.buffer).equals(Buffer.from(b.attributes[k].array.buffer)), k).toBe(true);
  expect(Array.from(a.index!.array)).toEqual(Array.from(b.index!.array));
}

describe('baked light', () => {
  it('matches the earlier garden bake', () => {
    const R = new Rng(5), g = new Geo(), L = lamps(R, 80);
    for (let i = 0; i < 3000; i++) { g.use(R.pick([2, BLADE, -11, GLOW, SIGN]), [R.next(), R.next(), R.next()], 0.2, R.next()); g.vert([R.r(-35, 35), R.r(0, 4), R.r(-35, 35)], [0.6, 0.8, 0], R.next(), R.next()); g.idx.push(i); }
    same(bake(g, L, () => 0.5), oldBake(g, L, () => 0.5));
    same(finish(bakeSteps(g, L, () => 0.5)), oldBake(g, L, () => 0.5));
  });
  it('matches the earlier kit bake', () => {
    const R = new Rng(9), g = new KitGeo([]), L = lamps(R, 80);
    for (let i = 0; i < 3000; i++) { g.vert([R.r(-35, 35), R.r(0, 4), R.r(-35, 35)], [R.r(-1, 1), 1, R.r(-1, 1)], R.next(), R.next(), R.pick([3, 10, 11, 12, 13, 14, 22]), [R.next(), R.next(), R.next()], R.next()); g.I.push(i); }
    same(finish(kitSteps(g, L)), oldKitBake(g, L));
  });
});

function mismatches(t: Track, n: number) {
  const R = new Rng(3), find = locator(t), a = makeLoc(), b = makeLoc();
  let bad = 0;
  for (const st of t.strips) {
    let hint = 0, x = st.x[0], z = st.z[0];
    for (let k = 0; k < n; k++) {
      if (k % 50 === 0) { const i = Math.floor(R.next() * st.n), D = [6, 30, 150][(k / 50) % 3]; x = st.x[i] + R.r(-D, D); z = st.z[i] + R.r(-D, D); }
      x += R.r(-1.5, 1.5); z += R.r(-1.5, 1.5);
      const y = st.y[0] + R.r(-4, 10);
      t.locateOn(st.index, x, y, z, hint, a); find(st.index, x, y, z, hint, b);
      if (JSON.stringify(a) !== JSON.stringify(b)) bad++;
      hint = a.s;
      if (k % 10 === 0 && JSON.stringify(t.locateOn(st.index, x, y, z)) !== JSON.stringify(find(st.index, x, y, z))) bad++;
    }
  }
  return bad;
}

describe('locator', () => {
  it('gives the answers of locateOn', () => {
    expect(mismatches(trackOf(supertree)!, 4000)).toBe(0);
    expect(mismatches(compileTrack(provingSpec), 1500)).toBe(0);
    const pts: XZ[] = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 120 : 220; return [r * Math.cos(a), r * Math.sin(a)]; });
    expect(mismatches(compileTrack({ id: 'star', name: 'star', closed: true, main: pts }), 1500)).toBe(0);
    expect(mismatches(compileTrack({ id: 'open', name: 'open', closed: false, main: pts.slice(0, 16) }), 1500)).toBe(0);
  });
});

describe('paced builds', () => {
  const race = {} as RaceSession;
  const ctxOf = (q: string, manual = false) => ({ params: { raw: new URLSearchParams(q), manual }, race, game: {}, services: { get: () => undefined } }) as unknown as WorldContext & { race: RaceSession | null };
  const was = { ...PACE };
  afterEach(async () => { await new Promise((r) => setTimeout(r, 20)); Object.assign(PACE, was); bootTrace.on = true; vi.unstubAllGlobals(); });
  const frames = () => { vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0)); PACE.playMs = -1; bootTrace.on = false; };

  it('reads its switch', () => {
    expect(itperfOn(new URLSearchParams(''))).toBe(true);
    expect(itperfOn(new URLSearchParams('it.itperf=0'))).toBe(false);
  });
  it('builds at once in captures and when switched off', async () => {
    frames();
    for (const c of [ctxOf('', true), ctxOf('it.itperf=0'), ctxOf('perf=bench')]) expect(await inTurn(c, race, 0, async (p) => p.on)).toBe(false);
    expect(await inTurn(ctxOf(''), race, 0, async (p) => p.on)).toBe(true);
  });
  it('runs straight through while loading', async () => {
    frames(); bootTrace.on = true;
    expect(await inTurn(ctxOf(''), race, 0, async (p) => p.due())).toBe(false);
  });
  it('takes turns by rank', async () => {
    frames();
    const c = ctxOf(''), seen: number[] = [];
    await Promise.all([3, 1, 2].map((k) => inTurn(c, race, k, async (p) => { seen.push(k); await p.rest(); seen.push(k); return k; })));
    expect(seen).toEqual([1, 1, 2, 2, 3, 3]);
  });
  it('cuts what cutTriangles cuts', async () => {
    frames();
    const make = () => new THREE.PlaneGeometry(100, 100, 60, 60).rotateX(-Math.PI / 2);
    const c = { layers: [], box: new THREE.Box3(new THREE.Vector3(-40, -1, -40), new THREE.Vector3(40, 1, 40)), hit: (x: number, _y: number, z: number) => (x * 7 + z) % 3 > 1 };
    const a = make(), b = make();
    const ra = cutTriangles(a, c)!, rb = (await inTurn(ctxOf(''), race, 0, async (p) => p.cut(b, c)))!;
    expect(rb.gone).toEqual(ra.gone);
    expect(Array.from(b.index!.array)).toEqual(Array.from(a.index!.array));
    ra.undo(); rb.undo();
    expect(Array.from(b.index!.array)).toEqual(Array.from(a.index!.array));
  });
  it('undoes a build whose race ended', async () => {
    frames();
    const c = ctxOf(''), g = new THREE.PlaneGeometry(100, 100, 60, 60).rotateX(-Math.PI / 2), before = Array.from(g.index!.array), undone: number[] = [];
    let n = 0;
    const got = await inTurn(c, race, 0, async (p) => {
      p.own([() => undone.push(1), () => undone.push(2)]);
      await p.cut(g, { layers: [], box: new THREE.Box3(new THREE.Vector3(-60, -1, -60), new THREE.Vector3(60, 1, 60)), hit: () => { if (++n === 300) c.race = null; return true; } });
      return 1;
    });
    expect(got).toBeNull();
    expect(undone).toEqual([2, 1]);
    expect(Array.from(g.index!.array)).toEqual(before);
  });
});
