/**
 * Opt-in streaming stress harness: ?streamstress=1&mode=spectate&cam=0,8,0,0,8,-100
 * Runs with streamer defaults. ?streamstress=city drives over the real city instead.
 * Extra params: speed (m/s, default 40), stressLod (e.g. 420,900,2000), stressFar=1, stressAlt, stressStart=0,
 * stressRoute=curve, stressOpt=1 (crossfade and extra culling), stressShadow=<m>, stressOcc=1.
 * Exposes window.__stress.run(seconds) for scripted benchmarks.
 */
import * as THREE from 'three';
import type { GameSystem, TileInfo, WorldContext, WorldLayer } from '../../../../core/world-types';
import { FarField } from '../farfield';
import { meshesFromData } from '../../meshData';
import builder, { STRESS_GROUND } from './stress.builder';

const AREA = { minX: -4096, minZ: -4096, maxX: 4096, maxZ: 4096 };

/** Looping route along the street grid: long straights joined by quarter turns. */
function route() {
  const pts: [number, number][] = [[-1024, 1024], [-1024, -256], [-256, -256], [-256, -1024], [768, -1024], [768, 512], [0, 512], [0, 1536], [-1024, 1536], [-1024, 1024]];
  const path = new THREE.CurvePath<THREE.Vector3>();
  const V = ([x, z]: [number, number]) => new THREE.Vector3(x, 0, z);
  const r = 40, n = pts.length - 1;
  const corner = (i: number) => {
    const a = V(pts[(i + n - 1) % n]), b = V(pts[i % n]), c = V(pts[(i + 1) % n]);
    return { b, in: b.clone().lerp(a, r / a.distanceTo(b)), out: b.clone().lerp(c, r / c.distanceTo(b)) };
  };
  let prev = corner(0).out;
  for (let i = 1; i <= n; i++) { const c = corner(i); path.add(new THREE.LineCurve3(prev, c.in)); path.add(new THREE.QuadraticBezierCurve3(c.in, c.b, c.out)); prev = c.out; }
  return { path, len: path.getLength() };
}

const pct = (s: number[], p: number) => s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
function summarize(v: number[]) {
  const s = v.slice().sort((a, b) => a - b), r = (x: number) => +x.toFixed(2);
  return { frames: s.length, avg: r(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)), p50: r(pct(s, 0.5)), p95: r(pct(s, 0.95)), p99: r(pct(s, 0.99)), max: r(s[s.length - 1] ?? 0), over33: v.filter((x) => x > 33.4).length, over50: v.filter((x) => x > 50).length, over100: v.filter((x) => x > 100).length };
}

export default (): GameSystem => {
  const { path, len } = route();
  let route2 = '', s = 0, speed = 40, alt = 3.5, moving = true, rec: any = null, ctx!: WorldContext, far: FarField | null = null;
  const focus = new THREE.Vector3(), ahead = new THREE.Vector3();
  const place = (cam: THREE.Camera, d: number) => {
    if (route2) {
      const f = (t: number, o: THREE.Vector3) => route2 === 'city' ? o.set(-900 + t * 0.8, 0, 700 - t * 0.6 + 150 * Math.sin(t / 400)) : o.set(-2100 + 900 * Math.cos(t / 1100), 0, -1200 + 700 * Math.sin(t / 700));
      f(d, focus); f(d + 24, ahead);
    } else {
    const u = (((d % len) + len) % len) / len, w = ((((d + 24) % len) + len) % len) / len;
    path.getPointAt(u, focus); path.getPointAt(w, ahead); }
    focus.y = ahead.y = STRESS_GROUND + alt;
    cam.position.copy(focus); cam.lookAt(ahead.x + (ahead.x - focus.x) * 3, ahead.y + 6 - Math.max(0, alt - 10) * (route2 ? 0.4 : 0.25), ahead.z + (ahead.z - focus.z) * 3);
  };
  const countScene = () => {
    let drawables = 0, tris = 0;
    (ctx.streamer as any).root.traverse((o: any) => { if (o.isMesh) { drawables++; tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; } });
    return { drawables, tris };
  };

  return {
    id: 'stream-stress', replaces: typeof location !== 'undefined' && /streamstress=city/.test(location.search) ? [] : ['ground'], order: 85,
    enabled: (c) => ['1', 'city'].includes(c.params.raw.get('streamstress') ?? ''),
    async init(c) {
      ctx = c;
      const q = c.params.raw, num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
      speed = num('speed', 40); alt = num('stressAlt', 3.5); moving = q.get('stressStart') !== '0';
      const lods = (q.get('stressLod') ?? '420,900,2000').split(',').map(Number);
      const city = q.get('streamstress') === 'city';
      route2 = city ? 'city' : q.get('stressRoute') === 'curve' ? 'curve' : '';
      const opt = q.get('stressOpt') === '1';
      const layer: WorldLayer = {
        id: 'stress', lodDistances: lods, bounds: AREA,
        worker: { builder: 'world/engine/stream/stress/stress.builder.ts', params: () => ({ density: num('stressDensity', 1), cull: opt }) },
        stream: opt ? { keepCache: true, prewarm: true, crossfade: num('streamFade', 0.4), cull: { minPixels: 1, ...(num('stressShadow', 0) ? { shadowDistance: num('stressShadow', 0) } : {}), occlusion: q.get('stressOcc') === '1' } } : undefined,
      };
      const st: any = c.streamer;
      if (!city) await st.addLayer(layer);
      place(c.camera, 0);
      (c.game as any).camOverride = null;
      c.game.setTraversal({ id: 'stress', focus, update: (f, _i, cam) => { if (moving) s += f.dt * speed; place(cam, s); } });

      if (q.get('stressFar') === '1') {
        const F = (far = (st.farField ?? new FarField(c)) as FarField);
        c.cityRoot.add(F.root);
        const jobs: Promise<unknown>[] = [];
        for (const [tx, tz] of [[-9, -16], [-7, -16], [-5, -16], [-3, -16], [-1, -16], [1, -16], [3, -16]]) {
          const size = 256, tile: TileInfo = { id: `${tx}_${tz}`, tx, tz, size, bounds: { minX: tx * size, minZ: tz * size, maxX: tx * size + size, maxZ: tz * size + size } };
          const out = await builder.build({ tile, lod: 1, level: 1, exclusions: [], params: {}, assetBase: '' });
          const g = meshesFromData(out!.meshes.slice(0, -1), c.materials); g.position.set(tile.bounds.minX, 0, tile.bounds.minZ);
          c.cityRoot.add(g);
          jobs.push(F.attach(g, { distance: 10, resolution: 256, views: 12 }).ready);
        }
        c.track(Promise.all(jobs));
      }
      (window as any).__stress = {
        hold(d: number, y = alt, hold = true) { s = d; alt = y; moving = !hold; place(c.camera, s); return [c.camera.position.toArray(), ahead.toArray()]; },
        scene: countScene,
        run(seconds: number) {
          return new Promise((resolve) => {
            const tick = (stats: () => any) => {
              const r: any = (rec = { frame: [] as number[], cpu: [] as number[], upd: [] as number[], integ: [] as number[], series: [] as number[][], last: 0, t0: performance.now(), maxMissing: 0, maxNearMissing: 0, hitches: [] });
              r.step = (f: any) => {
                const t = performance.now();
                const raf = (c.game as any).lastNow || t;
                if (r.last) {
                  const perf = (c.game as any).perf;
                  r.frame.push(raf - r.last);
                  if (raf - r.last > 33.4) r.hitches.push([r.frame.length, +(raf - r.last).toFixed(0), +perf.updateMs.toFixed(1), +perf.renderMs.toFixed(1), c.renderer.info.programs?.length]); r.cpu.push(perf.updateMs + perf.renderMs); r.upd.push(perf.updateMs);
                  const sm = st.scheduler?.lastMs ?? 0; r.integ.push(sm);
                  if (r.frame.length % 11 === 0) {
                    const x = stats(), tiles: any[] | undefined = st.tiles?.();
                    let near = 0;
                    if (tiles) for (const k of tiles) if (k.lod < 0 && k.dist < 150) near++;
                    r.maxNearMissing = Math.max(r.maxNearMissing, near); r.maxMissing = Math.max(r.maxMissing, x.pending);
                    r.series.push([+f.time.toFixed(2), +x.memoryMB.toFixed(1), x.loaded, x.pending, perf.drawCalls, perf.triangles, +((performance as any).memory?.usedJSHeapSize / 1048576 || 0).toFixed(1)]);
                  }
                }
                r.last = raf;
                if (t - r.t0 >= seconds * 1000) {
                  rec = null; moving = false;
                  const col = (i: number) => r.series.map((x: number[]) => x[i]);
                  resolve({
                    frame: summarize(r.frame), cpu: summarize(r.cpu), update: summarize(r.upd), integrate: summarize(r.integ),
                    streamMB: { avg: summarize(col(1)).avg, max: summarize(col(1)).max }, heapMB: summarize(col(6)).max,
                    drawCalls: summarize(col(4)).avg, drawnTris: summarize(col(5)).avg, maxPending: r.maxMissing, maxNearMissing: r.maxNearMissing,
                    resident: countScene(), travelledM: Math.round(s), stats: stats(), frameTimes: r.frame.map((x: number) => +x.toFixed(1)), series: r.series, hitches: r.hitches, programs: c.renderer.info.programs?.length,
                  });
                }
              };
              moving = true;
            };
            tick(() => st.stats());
          });
        },
      };
    },
    update(f, c) { if (far && !(c.streamer as any).farField) far.update(c.camera); rec?.step(f); },
  };
};
