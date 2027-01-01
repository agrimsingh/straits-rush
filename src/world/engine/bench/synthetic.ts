// Heavy synthetic load over the full expanded extent. npm run headless -- src/world/engine/bench/synthetic.ts [out.json]
import * as THREE from 'three';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { EventBus } from '../../../core/events';
import { MAX_AREA } from '../../../core/geo';
import { Exclusions, isExcluded } from '../../../core/masks';
import { DefaultMaterials } from '../../../core/materials';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { FrameInfo, LandmarkModule, TileBuildInput, WorldContext, WorldLayer } from '../../../core/world-types';
import { WorldShared } from '../../../sim/world';
import { createAssetIO } from '../../../core/assets-io';
import { Assets } from '../assets';
import { LandmarkManager } from '../landmarks';
import { TileStreamer } from '../streamer';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rx = () => -6000 + rnd() * 12000, rz = () => -4000 + rnd() * 9000;
const ms = (f: () => void) => { const t = performance.now(); f(); return +(performance.now() - t).toFixed(2); };
const tick = () => new Promise((r) => setImmediate(r));
const MB = 1048576;
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(3); };

function masks(n: number) {
  seed = 7;
  const ex = new Exclusions();
  const addMs = ms(() => {
    for (let i = 0; i < n; i++) {
      const x = rx(), z = rz(), r = 5 + rnd() * 40;
      if (i % 10 === 0) ex.addMask('o' + (i % 50), { corridor: { path: Array.from({ length: 20 }, (_, k) => [x + k * 15, z + Math.sin(k) * 10] as [number, number]), halfWidth: 8 }, appliesTo: ['props'] });
      else ex.addMask('o' + (i % 50), { ring: [[x, z], [x + r, z], [x + r, z + r], [x, z + r]], appliesTo: [i % 2 ? 'props' : 'buildings'], replaces: ['w' + i] });
    }
    ex.addMask('track', { corridor: { path: Array.from({ length: 2000 }, (_, k) => [-3000 + k * 3, Math.sin(k / 80) * 1500] as [number, number]), halfWidth: 15 }, appliesTo: ['props'] });
  });
  const pts = Array.from({ length: 20000 }, () => [rx(), rz()]);
  let hits = 0, found = 0;
  const hasMs = ms(() => { for (const [x, z] of pts) if (ex.has(x, z, 'props')) hits++; });
  const queryMs = ms(() => { for (let i = 0; i < 400; i++) { const [x, z] = pts[i]; found += ex.query({ minX: x, minZ: z, maxX: x + 256, maxZ: z + 256 }, 'buildings').length; } });
  const track = ex.all().slice(-1);
  let th = 0;
  const corridorMs = ms(() => { for (let i = 0; i < 5000; i++) if (isExcluded(track, -3000 + (i * 7) % 6000, ((i * 131) % 3000) - 1500)) th++; });
  const list = ex.all().slice(0, 2000);
  let lh = 0;
  const listMs = ms(() => { for (let i = 0; i < 5000; i++) if (isExcluded(list, pts[i][0], pts[i][1])) lh++; });
  const removeMs = ms(() => ex.removeOwner('o3'));
  return { n, addMs, hasMs, queryMs, corridorMs, listMs, removeMs, checksum: [hits, found, th, lh] };
}

function context() {
  const svc = new Map<string, any>(), world = new WorldShared();
  world.extendBounds(MAX_AREA);
  const ctx = { camera: new THREE.PerspectiveCamera(), quality: structuredClone(QUALITY_PRESETS.medium), materials: new DefaultMaterials(), events: new EventBus(), cityRoot: new THREE.Group(), world, exclusions: world.masks, services: { provide: (k: string, v: any) => svc.set(k, v), get: (k: string) => svc.get(k) } } as unknown as WorldContext;
  return ctx;
}
const frame = () => ({ dt: 1 / 60, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3() } as FrameInfo);

/** Many small chunks across the expanded city, driven corner to corner. */
async function stream(textured: boolean) {
  const ctx = context(), f = frame();
  const geo = new THREE.BoxGeometry(10, 10, 10); geo.userData.shared = true;
  const mat = new THREE.MeshBasicMaterial(); mat.userData.shared = true;
  const builders = { '/src/s.builder.ts': async () => ({ default: { build: (i: TileBuildInput) => ({ meshes: [{ material: 'concrete', positions: new Float32Array([0, 0, 0, 0, 0, 10, 10, 0, 0]), indices: new Uint16Array([0, 1, 2]) }], data: i.exclusions.length }) } }) };
  const s = new TileStreamer({ builders }).attach(ctx);
  s.setActive(true);
  seed = 3;
  for (let i = 0; i < 5000; i++) { const x = rx(), z = rz(); ctx.exclusions.add('b', [[x, z], [x + 20, z], [x + 20, z + 20]], ['buildings']); }
  let realBytes = 0;
  if (textured) {
    // Authored chunks: each owns a 2048px texture (21 MB with mips) that is never filled here.
    const px = new Uint8Array(2048 * 2048 * 4);
    const L: WorldLayer = { id: 'authored', tileSize: 128, lodDistances: [300, 700, 1400], bounds: MAX_AREA, build: (_c, _t, lod) => {
      const n = lod === 0 ? 2048 : lod === 1 ? 1024 : 512, t = new THREE.DataTexture(px.subarray(0, n * n * 4), n, n);
      t.generateMipmaps = true;
      const m = new THREE.MeshStandardMaterial({ map: t }), o = new THREE.Mesh(geo, m), b = n * n * 4 * 4 / 3;
      realBytes += b;
      return { object: o, dispose: () => { realBytes -= b; t.dispose(); m.dispose(); } };
    } };
    await s.addLayer(L);
  } else {
    for (let i = 0; i < 3; i++) await s.addLayer({ id: 'c' + i, tileSize: 64, lodDistances: [150, 400, 1200], bounds: MAX_AREA, build: () => { const o = new THREE.Mesh(geo, mat); return i === 0 ? { object: o, memoryBytes: 200000, update() {}, dispose() {} } : { object: o, memoryBytes: 200000, dispose() {} }; } });
    await s.addLayer({ id: 'w', tileSize: 256, lodDistances: [300, 900, 3000], bounds: MAX_AREA, excludedBy: 'buildings', worker: { builder: 's.builder.ts' } });
  }
  f.focus.set(-5000, 0, -3500);
  s.update(f); await s.settle(20000);
  const times: number[] = [];
  let near = 0, miss = 0, peak = 0, sum = 0, samples = 0;
  const N = textured ? 900 : 1800;
  for (let i = 0; i < N; i++) {
    const t = i / N;
    f.focus.set(-5000 + 10000 * t, 0, -3500 + 8000 * t); f.frame++; f.time += 0.1; f.dt = 0.1;
    const a = performance.now(); s.update(f); times.push(performance.now() - a);
    await tick(); await tick();
    peak = Math.max(peak, realBytes); sum += realBytes; samples++;
    if (i % 20 === 0) for (const c of s.tiles()) if (c.dist < 150) { near++; if (c.lod < 0) miss++; }
  }
  const st = s.stats(), end = realBytes;
  s.dispose();
  return { tiles: st.loaded, avgMs: +(times.reduce((a, b) => a + b, 0) / N).toFixed(3), p99Ms: pct(times, 0.99), maxMs: pct(times, 1), nearMissingPct: +((100 * miss) / near).toFixed(2), loads: st.loads, detailScale: +st.detailScale.toFixed(2), ...(textured ? { peakTextureMB: Math.round(peak / MB), avgTextureMB: Math.round(sum / samples / MB), endTextureMB: Math.round(end / MB), countedMB: st.memoryMB } : {}) };
}

async function landmarks() {
  seed = 11;
  let live = 0, peak = 0, builds = 0;
  const mods: LandmarkModule[] = Array.from({ length: 3000 }, (_, i) => ({ id: 'l' + i, name: '', origin: { x: rx(), y: 0, z: rz() }, radius: 20, height: 40, footprint: [], loadDistance: 500, lodDistances: [150, 300], build: async () => { builds++; peak = Math.max(peak, ++live); await tick(); live--; return { object: new THREE.Group(), setLod() {}, update() {} }; } }));
  const ctx = context(), m = new LandmarkManager(mods), f = frame();
  m.ctx = ctx; m.root.visible = true;
  ctx.camera.position.set(0, 0, 0);
  m.update(f); await tick(); await tick();
  const burst = peak;
  let t = 0;
  for (let i = 0; i < 600; i++) { ctx.camera.position.set(-5000 + i * 16, 0, -3000 + i * 12); const a = performance.now(); m.update(f); t += performance.now() - a; await tick(); }
  return { burst, avgMs: +(t / 600).toFixed(3), builds };
}

async function assets() {
  const buf = new ArrayBuffer(256 * 1024);
  const a = new Assets(undefined, { io: createAssetIO(async () => buf), memoryBudgetMB: 64 });
  const t = performance.now();
  for (let i = 0; i < 4000; i += 50) {
    const refs = await Promise.all(Array.from({ length: 50 }, (_, k) => a.acquire(`a/${i + k}.bin`)));
    for (const r of refs) r.release();
  }
  return { ms: Math.round(performance.now() - t), evicted: a.stats().evicted, mb: a.stats().memoryMB };
}

/** Three self-managed systems, each assuming the whole budget unless a shared one exists. */
async function shared() {
  const ctx = context(), s = new TileStreamer({ builders: {} }).attach(ctx), f = frame();
  s.setActive(true); s.update(f);
  const svc: any = ctx.services.get('streamBudget');
  const want = { buildings: 700, vegetation: 500, landmarks: 700 } as Record<string, number>;
  const held: Record<string, number> = {};
  const leases: any[] = Object.keys(want).map((id, k) => svc?.join(id, { reclaim: (b: number) => { held[id] = Math.max(0, held[id] - b / MB); leases[k].report(held[id] * MB); } }));
  for (const id in want) held[id] = 0;
  let peak = 0, worstFrame = 0;
  for (let i = 0; i < 300; i++) {
    let spent = 0;
    Object.keys(want).forEach((id, k) => {
      const l = leases[k];
      for (let j = 0; j < 12 && held[id] < want[id]; j++) {
        if (l) { if (!l.canLoad(8 * MB) || !l.take(0.25, 8 * MB)) break; } else if (held[id] + 8 > 768) break;
        held[id] += 8; spent += 0.25;
      }
      l?.report(held[id] * MB);
    });
    f.frame++; s.update(f);
    worstFrame = Math.max(worstFrame, spent);
    peak = Math.max(peak, Object.values(held).reduce((a, b) => a + b, 0));
  }
  return { shared: !!svc, peakMB: Math.round(peak), heldMB: Object.fromEntries(Object.entries(held).map(([k, v]) => [k, Math.round(v)])), worstFrameMs: worstFrame };
}

export default async function (args: string[]) {
  const r = { masks5k: masks(5000), masks20k: masks(20000), stream: await stream(false), textured: await stream(true), landmarks: await landmarks(), assets: await assets(), shared: await shared() };
  console.log(JSON.stringify(r));
  if (args[0]) { mkdirSync(dirname(args[0]), { recursive: true }); writeFileSync(args[0], JSON.stringify(r, null, 1)); }
}
