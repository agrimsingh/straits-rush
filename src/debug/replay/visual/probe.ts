import * as THREE from 'three';
import { landmarks } from '../../../core/registry';
import { distV } from '../../../core/math';
import type { WorldContext } from '../../../core/world-types';
import { landmarkView } from '../../../world/engine/landmarks';
import type { App } from '../../../app/app';
import { pathOf } from './classify';
import { camInfo, GBufferRenderer, type Frame } from './gbuffer';
import { comparePop, type PopBlob } from './pop';
import { CLS_FRONT, ZF_COPLANAR, ZF_FLICKER, type PopHit, type Pose, type ProbePresets, type SampleOpts, type SampleResult, type VProbeApi } from './types';

/** Minimum relative depth tolerance for "coplanar"; grows with depth-buffer error further out. */
const ZF_BIAS = 3e-5;
const ZF_ROUNDS = 4;

async function pack(a: ArrayBufferView): Promise<string> {
  const stream = new Blob([a as any]).stream().pipeThrough(new CompressionStream('deflate'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

type Sig = Map<number, string>;

function signature(scene: THREE.Object3D): Sig {
  const out: Sig = new Map();
  scene.traverseVisible((obj: any) => {
    if (!obj.isMesh || !obj.geometry) return;
    const e = obj.matrixWorld.elements, g = obj.geometry;
    const q = (v: number) => Math.round(v * 50);
    let k = `${g.id}:${g.drawRange.count}:${g.index?.version ?? 0}:${obj.layers.mask}:${q(e[12])},${q(e[13])},${q(e[14])},${q(e[0])},${q(e[2])}`;
    if (obj.isInstancedMesh) k += `:${obj.count}:${obj.instanceMatrix.version}`;
    out.set(obj.id, k);
  });
  return out;
}

export function install(ctx: WorldContext) {
  const app = ctx.game as unknown as App;
  const game = () => (window as any).__game;
  const gb = new GBufferRenderer(ctx.renderer, ctx.scene);
  const cam = ctx.camera;
  let pinned = false;

  // In a race the engine centres streaming on the kart; move it to the probe camera.
  app.systems.unshift({ id: 'vprobe-focus', update(f) { if (pinned && ctx.race && app.camOverride) f.focus.copy(cam.position); } });

  const pipe = () => (ctx.services as any).get('render')?.pipeline;
  const resetHistory = () => { try { pipe()?.post?.resetHistory?.(); } catch { /* optional */ } };
  const fov0 = () => ctx.params.fov ?? 60;
  const norm = (p: Pose): Pose => ({ pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, target: { x: p.target.x, y: p.target.y, z: p.target.z }, fov: p.fov ?? fov0() });

  const pin = (p: Pose) => {
    pinned = true;
    app.camOverride = norm(p);
    cam.position.set(p.pos.x, p.pos.y, p.pos.z); cam.up.set(0, 1, 0); cam.lookAt(p.target.x, p.target.y, p.target.z);
    cam.fov = p.fov ?? fov0(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  };
  const pending = () => (ctx.streamer.stats().pending ?? 0) + (ctx.assets.pending ?? 0) + ((app as any).tracked?.size ?? 0);

  /** Run one update of every system without drawing. */
  const tickQuiet = () => app['stepFrame'](0, false, false);
  const settleQuiet = async (ms = 15000) => {
    tickQuiet();
    for (let i = 0; i < 6; i++) {
      const tracked: Set<Promise<unknown>> = (app as any).tracked ?? new Set();
      const busy = tracked.size > 0 || ctx.streamer.stats().pending > 0 || ctx.assets.pending > 0;
      await Promise.allSettled([...tracked]);
      if (!ctx.sandbox && ctx.inCity) await Promise.all([app.landmarks.settle(cam.position), app.streamer.settle(ms)]);
      await Promise.allSettled([...tracked]);
      tickQuiet();
      if (!busy && !tracked.size) break;
    }
    ctx.scene.updateMatrixWorld();
  };

  const size = (w = 480) => { w = Math.max(64, Math.round(w)); return [w, Math.max(36, Math.round(w / cam.aspect))] as const; };
  const current = (): Pose => {
    const c = (app as any).controls?.target as THREE.Vector3 | undefined;
    if (app.camOverride) return norm({ ...app.camOverride, fov: cam.fov });
    const d = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(20).add(cam.position);
    return norm({ pos: cam.position, target: c ?? d, fov: cam.fov });
  };

  /** Points on the drivable surface ahead that ought to have visible geometry. */
  function trackAt(withRoad: boolean) {
    const t = ctx.race?.track;
    if (!t || t.def.layout === 'open') return undefined;
    try {
      const r = t.project(cam.position), road: (number | null)[] = [], cols = 9;
      const solid = (q: ReturnType<typeof t.sampleAt>) => !q.traversal || q.traversal === 'road' || q.traversal === 'water';
      if (withRoad && Math.abs(r.lateral) < r.halfWidth + 20) {
        let calm = -1e9;
        for (let i = -20; i <= 60; i++) {
          const s = r.s + i * 2;
          if (!t.loop && (s < 0 || s > t.length)) continue;
          const q = t.sampleAt(s);
          if (!solid(q) || t.glideZoneAt?.(q.center, q)) calm = i * 2 + 30;
          if (i < 2) continue;
          for (let c = 0; c < cols; c++) {
            const lat = ((c / (cols - 1)) * 2 - 1) * 0.8 * q.halfWidth, p = t.pointAt(q.s, lat);
            const hit = i * 2 > calm ? t.groundAt({ x: p.x, y: p.y + 1, z: p.z }, 1.5, q) : null;
            if (hit && hit.offroad < 0.5 && Math.abs(hit.y - p.y) < 3 && !hit.launch) road.push(p.x, hit.y, p.z); else road.push(null, null, null);
          }
        }
      }
      return { s: r.s, y: r.center.y, traversal: r.traversal, road, cols };
    } catch { return undefined; }
  }

  function zfight(base: Frame) {
    const { width: w, height: h } = base.cam, n = w * h;
    const mask = new Uint8Array(n), other = new Uint16Array(n);
    const mark = (a: Frame, b: Frame, bit: number) => {
      for (let i = 0; i < n; i++) {
        const x = a.ids[i], y = b.ids[i];
        if (x === y || x >>> 24 !== CLS_FRONT || y >>> 24 !== CLS_FRONT) continue;
        mask[i] |= bit;
        other[i] = ((x & 0xffff) === (base.ids[i] & 0xffff) ? y : x) & 0xffff;
      }
    };
    const plain = base;
    for (let r = 0; r < ZF_ROUNDS; r++) {
      const a = gb.draw(cam, w, h, { bias: ZF_BIAS, seed: r * 7.77 }), b = gb.draw(cam, w, h, { bias: ZF_BIAS, seed: r * 7.77, invert: true });
      mark(a, b, ZF_COPLANAR);
    }
    // Natural instability: nudge only the near plane.
    for (const k of [1.013, 0.987]) mark(plain, gb.draw(cam, w, h, { nearScale: k }), ZF_FLICKER);
    return { mask, other };
  }

  const camAt = (p: Pose) => {
    const c = cam.clone();
    c.position.set(p.pos.x, p.pos.y, p.pos.z); c.up.set(0, 1, 0); c.lookAt(p.target.x, p.target.y, p.target.z);
    c.fov = p.fov ?? fov0(); c.layers.mask = cam.layers.mask; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    return c;
  };

  /** Beauty frame of the current scene state from an arbitrary pose, without updating systems. */
  const shoot = (p: Pose) => {
    pin(p); resetHistory();
    const pl = ctx.services.get('pipeline')!;
    for (let i = 0; i < 3; i++) pl.render(0, ctx.views, app.frame.time);
    const src = ctx.renderer.domElement, c = document.createElement('canvas');
    c.width = innerWidth; c.height = innerHeight;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(src, 0, 0, c.width, c.height);
    return { c, x };
  };

  const api: VProbeApi = {
    version: 1,
    info() {
      const t = ctx.race?.track;
      return {
        pose: current(), track: t?.def.id ?? null, loop: !!t?.loop, inCity: ctx.inCity, sandbox: ctx.sandbox,
        landmarks: landmarks(false).map((l) => ({ id: l.id, views: (Object.keys(l.views ?? {}).length ? Object.keys(l.views!) : ['main']).map((name) => ({ name, pose: norm(landmarkView(l, name)) })) })),
        presets: ctx.services.get<ProbePresets>('vprobeViews') ?? null,
      };
    },
    async resolve({ cam: c, view }) {
      if (view) { if (!app.setView(view)) throw new Error(`unknown view '${view}'`); return current(); }
      await game().setCamera(c, false);
      if (!app.camOverride) throw new Error(`invalid camera ${JSON.stringify(c)}`);
      return current();
    },
    async place(p, o = {}) {
      pin(p);
      if (o.advance) app.advance(o.advance);
      await settleQuiet(o.timeoutMs);
      await app.settle(o.timeoutMs ?? 20000);
      await settleQuiet(o.timeoutMs);
      resetHistory();
      app.renderNow(Math.max(1, o.frames ?? 4));
      return { pending: pending(), time: app.frame.time };
    },
    async sample(o: SampleOpts = {}): Promise<SampleResult> {
      const t0 = performance.now();
      gb.reset();
      const [w, h] = size(o.width);
      ctx.scene.updateMatrixWorld();
      const base = gb.draw(cam, w, h, { backs: o.holes !== false });
      const seen = new Set(gb.drawn());
      const z = o.zfight === false ? undefined : zfight(base);
      if (z) for (const id of z.other) if (id) seen.add(id);
      const tr = trackAt(o.holes !== false);
      let groundY = tr ? tr.y : cam.position.y - 10;
      if (ctx.inCity) { try { groundY = Math.min(tr?.y ?? Infinity, ctx.world.groundHeight(cam.position.x, cam.position.z)); } catch { /* keep */ } }
      if (!Number.isFinite(groundY)) groundY = 1;
      if (ctx.sandbox) groundY = app.frame.focus.y;
      const presets = ctx.services.get<ProbePresets>('vprobeViews');
      return {
        gbuf: { cam: base.cam, ids: await pack(base.ids), depth: await pack(base.depth) },
        zfight: z && { mask: await pack(z.mask), other: await pack(z.other) },
        surfaces: gb.describe(seen),
        groundY, groundRange: ctx.inCity ? Math.min(400, ctx.quality.streamRadius * 0.6) : 150,
        expectGround: presets?.ground ?? (ctx.inCity && ctx.surfaceVisible !== false),
        inCity: ctx.inCity, night: ctx.env.night ?? 0,
        track: tr && { s: tr.s, traversal: tr.traversal, road: tr.road, cols: tr.cols },
        stats: { meshes: seen.size, ms: Math.round(performance.now() - t0) },
        pending: pending(),
      };
    },
    async sweep(poses, o = {}) {
      const [w, h] = size(o.width ?? 256);
      const hits: PopHit[] = [], min = o.minChanged ?? 0.002, maxShots = o.shots ?? 0;
      if (poses.length < 2) return hits;
      gb.reset();
      const lods = () => {
        const m = new Map<string, number>();
        try {
          const per = ctx.services.get<any>('landmarks')?.stats?.().per ?? {};
          for (const k in per) m.set(k, per[k].lod);
          ctx.scene.traverse((obj: any) => { if (obj.isLOD) m.set(pathOf(obj), obj.getCurrentLevel()); });
        } catch { /* optional */ }
        return m;
      };
      const go = async (i: number) => { pin(poses[i]); await settleQuiet(); };
      const describe = (i: number, b: PopBlob, events: string[]): PopHit => {
        const objects = gb.describe(b.ids).map((s) => s.name);
        return { index: i, pose: norm(poses[i - 1]), after: norm(poses[i]), rect: b.rect, width: w, height: h, changed: b.changed,
          position: { x: b.position[0], y: b.position[1], z: b.position[2] }, distance: b.distance, kind: b.kind, objects, events };
      };

      await go(0);
      let sig = signature(ctx.scene), lod = lods();
      for (let i = 1; i < poses.length; i++) {
        // Only needed if the next step changes something, but cannot be recovered afterwards.
        const prev = camAt(poses[i - 1]), before = gb.draw(prev, w, h);
        await go(i);
        const sig2 = signature(ctx.scene);
        let dirty = sig2.size !== sig.size;
        if (!dirty) for (const [id, v] of sig2) if (sig.get(id) !== v) { dirty = true; break; }
        sig = sig2;
        if (!dirty) continue;
        if (gb.surfaces.length > 60000) { gb.reset(); lod = lods(); continue; }
        const found = comparePop(before, gb.draw(prev, w, h), camInfo(camAt(poses[i]), w, h), min);
        const lod2 = lods(), events = [...lod2].filter(([k, v]) => lod.has(k) && lod.get(k) !== v).map(([k, v]) => `LOD ${k} ${lod.get(k)}->${v}`);
        lod = lod2;
        for (const b of found) {
          const hit = describe(i, b, events);
          const same = hits.find((x) => i - x.index <= 3 && (x.objects[0] === hit.objects[0] || distV(x.position, hit.position) < Math.max(8, b.distance * 0.15)));
          if (same && same.changed >= hit.changed) continue;
          if (same) hits.splice(hits.indexOf(same), 1);
          hits.push(hit);
        }
      }
      hits.sort((p, q) => q.changed - p.changed);
      if (!maxShots) return hits;

      // Replay the strongest hits to photograph both states and confirm that the rendered image changes.
      const kept: PopHit[] = [];
      for (const hit of hits.slice(0, maxShots)) {
        const i = hit.index, len = distV(poses[i - 1].pos, poses[i].pos) || 4;
        // Back off far enough to undo streaming hysteresis, then approach again.
        await go(Math.max(0, i - Math.min(60, Math.ceil(80 / len))));
        for (let k = Math.max(0, i - 4); k < i - 1; k++) await go(k);
        await go(i - 1);
        const prev = camAt(poses[i - 1]), g0 = gb.draw(prev, w, h), s0 = shoot(poses[i - 1]);
        await go(i);
        const again = comparePop(g0, gb.draw(prev, w, h), camInfo(camAt(poses[i]), w, h), min)[0];
        if (!again) continue;
        const s1 = shoot(poses[i - 1]);
        const sx = s0.c.width / w, sy = s0.c.height / h, [rx, ry, rw, rh] = again.rect.map((v, k) => Math.max(0, Math.round(v * (k % 2 ? sy : sx))));
        const p0 = s0.x.getImageData(rx, ry, Math.max(1, rw), Math.max(1, rh)).data, p1 = s1.x.getImageData(rx, ry, Math.max(1, rw), Math.max(1, rh)).data;
        let vis = 0;
        for (let k = 0; k < p0.length; k += 4) if (Math.max(Math.abs(p0[k] - p1[k]), Math.abs(p0[k + 1] - p1[k + 1]), Math.abs(p0[k + 2] - p1[k + 2])) > 14) vis++;
        const visible = vis / (p0.length / 4);
        if (visible < 0.04) continue;
        kept.push({ ...describe(i, again, hit.events), shots: { before: s0.c.toDataURL('image/png'), after: s1.c.toDataURL('image/png'), visible } });
      }
      return kept;
    },
  };
  (window as any).__vprobe = api;
  ctx.services.provide('vprobe', api);
}
