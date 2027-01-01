// Replaces the edge hardware of chosen stretches of marina-night.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { earlyAtlas, earlyRule } from '../../../../perf/mem/dressing/atlas';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf, type Track } from '../../../../sim/track';
import { cutTriangles } from '../../cut';
import type { Trackside, TracksideCut } from '../../types';
import { Line, buildEdges } from './edges';
import { STYLES, buildLap, type LapLive } from './lap';
import type { Mesh } from './mesh';
import { VARIANTS, type Stretch } from './plan';
import { materials } from './shade';

export const ASSET = 'tracks/it-circuit-c/kit.webp';
export const ASSET2 = 'tracks/it-circuit-c/lap.webp';
export interface Live { root: THREE.Group; stats: Record<string, unknown>; u: ReturnType<typeof materials>['u']; lap?: LapLive; set(v: string | null): void; update(): void; dispose(): void }

async function pixels(path: string) {
  const buf = await assetIO.tryRead(path);
  if (!buf) return null;
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const n = bmp.width, h = bmp.height, c = new OffscreenCanvas(n, h).getContext('2d', { willReadFrequently: true })!;
  c.drawImage(bmp, 0, 0); bmp.close();
  return { n, h, d: new Uint8Array(c.getImageData(0, 0, n, h).data.buffer) };
}
async function loadAtlas(ctx?: WorldContext) {
  if (earlyRule(ctx, 'cTex', 'circuit-c-solid')) {
    const [a, b] = await Promise.all([assetIO.tryRead(ASSET), assetIO.tryRead(ASSET2)]);
    if (!a) return null;
    const early = await earlyAtlas(ctx, 'cTex', 'circuit-c-solid', { kind: 'stack', files: b ? [a, b] : [a] }, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; });
    if (early) return { t: early.tex, more: early.used > 1 };
  }
  const [a, b] = await Promise.all([pixels(ASSET), pixels(ASSET2)]);
  if (!a) return null;
  const more = b && b.n === a.n ? b : null, d = new Uint8Array(a.d.length + (more?.d.length ?? 0));
  d.set(a.d); if (more) d.set(more.d, a.d.length);
  const t = new THREE.DataArrayTexture(d, a.n, a.n, (a.h + (more?.h ?? 0)) / a.n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return { t, more: !!more };
}

interface Hit { s: number; d: number; e: number; h: number; side: number }
/** Fast lookup from world points to the edge band of a stretch. */
function locator(t: Track, L: Line) {
  const C = 8, grid = new Map<number, number>(), key = (x: number, z: number) => (Math.floor(x / C) + 2048) * 4096 + Math.floor(z / C) + 2048;
  const box = new THREE.Box3();
  for (let s = L.s0; s <= L.s1; s += 4) {
    const c = L.p(s, 0); box.expandByPoint(new THREE.Vector3(...c));
    for (let d = -L.hw(s) - 8; d <= L.hw(s) + 8; d += 4) { const p = L.p(s, d); const k = key(p[0], p[2]); if (!grid.has(k)) grid.set(k, s); }
  }
  box.expandByScalar(30);
  const loc = (x: number, y: number, z: number): Hit | null => {
    const hint = grid.get(key(x, z)); if (hint === undefined) return null;
    const l = t.locateOn(0, x, y, z, hint);
    if (l.s < L.s0 || l.s > L.s1) return null;
    return { s: l.s, d: l.offset, e: Math.abs(l.offset) - l.halfWidth, h: y - l.y, side: l.offset > 0 ? 1 : -1 };
  };
  return { box, loc };
}

export async function build(ctx: WorldContext, race: RaceSession, variant: string): Promise<Live | null> {
  const t = trackOf(race.track), ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!t || !ts?.cut) return null;
  const [atlas] = await Promise.all([loadAtlas(ctx), ts.ready]);
  if (!atlas) return null;
  const tex = atlas.t;
  const { u, solid, veil } = materials(tex);
  const root = new THREE.Group(); root.name = 'it-circuit-c'; root.userData.noReflection = true;
  race.root.add(root);
  const stats: Record<string, unknown> = {};
  const lines = new Map<string, { L: Line; box: THREE.Box3; loc: (x: number, y: number, z: number) => Hit | null }>();
  // The traced run streams in after the race starts.
  let late: (() => boolean)[] = [];
  let undo: (() => void)[] = [], parts: { o: THREE.Object3D; c: THREE.Sphere; held?: boolean }[] = [];

  const clear = () => {
    late = [];
    for (const f of undo.splice(0).reverse()) f();
    for (const p of parts) { (p.o as THREE.Mesh).geometry.dispose(); p.o.removeFromParent(); }
    parts = [];
  };

  const install = (st: Stretch) => {
    let q = lines.get(st.id);
    if (!q) { const L = new Line(t, st.s0, st.s1); lines.set(st.id, (q = { L, ...locator(t, L) })); }
    const { L, box, loc } = q;
    const B = buildEdges(t, st, L, (x, z) => ctx.world.groundHeight(x, z));
    const rides = t.data.wallRides.filter((w) => w.path === 0), rails = t.data.rails.filter((r) => r.path === 0 && r.s1 >= st.s0 && r.s0 <= st.s1);
    const open = (h: Hit) => { const s = t.sampleAt(0, h.s); return (h.side > 0 ? s.wallL : s.wallR) && !rides.some((w) => w.side === h.side && h.s > w.s0 - 7 && h.s < w.s1 + 4); };
    const onRail = (h: Hit) => h.h > -0.05 && h.h < 0.8 && rails.some((r) => h.s > r.s0 - 0.6 && h.s < r.s1 + 1 && Math.abs(h.d - r.offset) < 0.6);
    let gone = 0, tris = 0;
    const taken = (_g: THREE.BufferGeometry, g: number[]) => { gone += g.length / 3; };

    const first = parts.length;
    if (st.host === 'kit') {
      // Kit chevron boards that this layout replaces.
      const signs = (ts.edgeCover?.posts ?? []).filter((p) => p.sign).map((p) => ({ p, h: loc(p.x, p.y, p.z) })).filter((x) => x.h && B.cues.some((c) => c.side === x.h!.side && Math.abs(c.s - x.h!.s) < 16));
      const marks = (ts.footprints ?? []).filter((f) => f.kind === 'sign').filter((f) => signs.some((x) => Math.hypot(x.p.x - f.x, x.p.z - f.z) < 3));
      const atSign = (x: number, z: number) => marks.some((f) => Math.hypot(f.x - x, f.z - z) < 2.6);
      const cuts: TracksideCut[] = [
        { layers: ['solid', 'detail'], box, taken, hit: (x, y, z, v, g) => {
          const h = loc(x, y, z); if (!h) return false;
          if (onRail(h)) return true;
          if (h.e < -0.8 || h.e > 4.5 || h.h < (st.id === 'bridge' && h.e > -0.3 ? -0.25 : -0.05) || h.h > 4.4) return false;
          const pat = Math.round(g.attributes.aMat?.getZ(v) ?? 0) % 32;
          if (pat === 19 || pat === 20 || pat === 14 || pat === 9) return false;
          if (h.e > 1.0) return atSign(x, z);
          return open(h) && (h.h > 0.03 || h.e > 0.05 || st.id === 'bridge');
        } },
        { layers: ['feature'], box, taken, hit: (x, y, z) => { const h = loc(x, y, z); return !!h && onRail(h); } },
        { layers: ['fence'], box, taken, hit: (x, y, z) => { const h = loc(x, y, z); return !!h && h.e > -1 && h.e < 2.2 && h.h > -0.2 && h.h < 4.6 && open(h); } },
        { layers: ['sign'], box, taken, hit: (x, y, z, v, g) => {
          const h = loc(x, y, z); if (!h || h.e < -0.5 || h.e > 4.5 || h.h > 4.5) return false;
          const m = g.attributes.aMat, retro = m ? m.getY(v) : 0;
          if (atSign(x, z)) return true;
          if (h.e > 1.8 || !open(h)) return false;
          // Cue banners stay where this layout hangs none of its own.
          return retro < 0.5 || B.cues.some((c) => c.side === h.side && Math.abs(c.s - h.s) < 16);
        } },
      ];
      for (const c of cuts) undo.push(ts.cut!(c));
    } else late.push(() => {
      const host = race.root.getObjectByName('lookdev-trial-bold-trace-night');
      if (!host?.getObjectByName('trace-solid')) return false;
      for (const o of host?.children ?? []) {
        const m = o as THREE.Mesh;
        if (m.name !== 'trace-solid' && m.name !== 'fixtures-fence') continue;
        const S = m.geometry.attributes.dSurf;
        const r = cutTriangles(m.geometry, { layers: [], box, hit: (x, y, z, v) => {
          const h = loc(x, y, z); if (!h || h.h < -0.5 || h.h > 4.6 || h.e < -1.6 || h.e > 1.5) return false;
          const id = Math.round(S!.getX(v));
          if (id === 33 || id === 34 || id === 3 || id === 2) return false;
          // Chevron and braking boards stand across the edge.
          if (st.hostCues && (id === 20 || id === 21) && h.h > 1.0) return false;
          return h.e > -0.7 && (h.e < 0.8 || (h.h > 1.05 && h.h < 2.4 && id === 20));
        } });
        if (r) { gone += r.gone.length / 3; undo.push(r.undo); }
      }
      for (const r of rails) {
        const R = new Line(t, r.s0 - 4, r.s1 + 4), q2 = locator(t, R);
        undo.push(ts.cut!({ layers: ['solid', 'detail', 'feature'], box: q2.box, taken, hit: (x, y, z) => { const h = q2.loc(x, y, z); return !!h && onRail(h); } }));
      }
      for (const p of parts) if (p.o.name.endsWith(`-${st.id}`)) p.held = false;
      (stats[st.id] as { cut: number }).cut = gone;
      return true;
    });

    const put = (b: Mesh, mat: THREE.Material, order = 0) => {
      if (!b.n) return;
      const o = new THREE.Mesh(b.geometry(), mat); o.name = `${mat.name}-${st.id}`; o.matrixAutoUpdate = false; o.renderOrder = order; o.userData.noReflection = true;
      root.add(o); parts.push({ o, c: o.geometry.boundingSphere! }); tris += b.tris;
    };
    for (const b of B.solid) put(b, solid);
    put(B.veil, veil, 3);
    if (st.host === 'trace') for (const p of parts.slice(first)) p.held = true;
    stats[st.id] = { span: [st.s0, st.s1], tris, cut: gone };
  };

  const lap = atlas.more ? buildLap(ctx, race, t, ts, root, solid, veil) : undefined;
  if (lap) stats.lap = lap.stats;
  let held = '';
  const set = (v: string | null) => {
    const more = v && STYLES[v] ? v : null, base = more ? 'street' : v ?? '';
    lap?.set(more);
    if (base && base === held) { stats.variant = v; update(); return; }
    clear(); held = base;
    const list = VARIANTS[base];
    if (!list) return;
    const t0 = performance.now();
    for (const st of list) install(st);
    stats.ms = Math.round(performance.now() - t0); stats.variant = v;
    update();
  };
  const update = () => {
    lap?.update();
    if (late.length) late = late.filter((f) => !f());
    const c = ctx.camera.position;
    for (const p of parts) p.o.visible = !p.held && p.c.center.distanceTo(c) - p.c.radius < 320;
  };
  set(variant);
  return { root, stats, u, lap, set, update, dispose() { lap?.dispose(); clear(); root.removeFromParent(); tex.dispose(); solid.dispose(); veil.dispose(); } };
}
