import * as THREE from 'three';
import { publishBenches } from '../../../../characters/it/racenight/benches';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import { FLAG as BAY_FLAG, CUES_FLAG, cuesOf, modeOf as bayModeOf } from '../../../lookdev/mm/bay-wall/flag';
import { glassOf, mount } from '../../../lookdev/mm/bay-wall/live';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, grainTexture, shadeMaterial, type Kit } from '../../../lookdev/stretch/dress/material';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import { enabled as floodlit, isNight } from '../../../lookdev/trials/fixtures/gate';
import type { TrafficService } from '../../../traffic/api';
import { addClearance, type Clearance } from '../../../vegetation/core/api';
import { crowdHandover } from '../../host';
import type { SpectatorArea, Trackside } from '../../types';
import { inKitWall, ledgeWall } from '../causewayfix/edges';
import { fixOf } from '../causewayfix/plan';
import { WALL, modeOf } from '../fullerton-wall/flag';
import { paneMesh, switcher } from '../fullerton-wall/live';
import { treatmentOf } from '../marinaopen/plan';
import { RECTS, WEAR, drawAtlas } from './atlas';
import { corridors, type Surround } from './corridor';
import { VARIANTS, layout, openWall, type Ground, type Group, type Variant } from './layout';
import { seat } from './seats';
import { surround } from './surround';
import { weeder } from './weed';

export const ID = 'tracks-it-causeway-c';
const DEFAULT: Variant = 'gallery';
/** Stretches whose host holds exposure 0.9 stops down, and the lift given to structures there. */
const GAIN = 1.4;
const DIMMED: [number, number][] = [[782, 1293], [2693, 3182]];
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string; grade?: string } | null }
export interface Live { stats: Record<string, unknown>; set(v: string | null): Record<string, unknown>; update(): void; dispose(): void }

function ground(ctx: WorldContext, t: Track, ts: Trackside | undefined): Ground {
  const site = ts?.site, roads = ctx.world.services.get('roads') as Roads | undefined;
  // Spectators and placed props, as discs.
  const busy: [number, number, number][] = [];
  for (const f of ts?.footprints ?? []) if (f.r >= 1.5 && !f.kind) busy.push([f.x, f.z, f.r]);
  for (const a of ts?.spectators ?? []) {
    const pts: [number, number][] = [...a.footprint];
    for (const r of a.rows) for (let i = 0; i < r.points.length; i++) {
      const p = r.points[i]!, q = r.points[i + 1] ?? p, n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 3));
      for (let j = 0; j < n; j++) pts.push([p.x + ((q.x - p.x) * j) / n, p.z + ((q.z - p.z) * j) / n]);
    }
    for (const [x, z] of pts) busy.push([x, z, 1.5]);
  }
  const below = (x: number, z: number) => site?.waterAt?.(x, z) ?? ctx.world.groundHeight(x, z);
  return {
    open(x, y, z, r) {
      for (const b of busy) if (Math.abs(b[0] - x) < b[2] + r && Math.hypot(b[0] - x, b[1] - z) < b[2] + r) return false;
      const h = roads?.surfaceAt?.(x, z, y);
      // A carriageway well below a raised deck is no obstacle.
      return !(h && (h.kind === 'road' || h.kind === 'junction') && y - h.y < 4);
    },
    level(x, z, y) { const h = roads?.surfaceAt?.(x, z, y); return h && h.kind !== 'water' ? h.y : below(x, z); },
    free: (x, z) => !site?.inBuilding?.(x, z, 1.5),
    below: (x, z) => site?.waterAt?.(x, z) ?? ctx.world.groundHeight(x, z),
    taken(s0, s1, side, near) {
      let e = 0;
      for (const a of ts?.spectators ?? []) {
        if (a.side !== side || a.s1 < s0 || a.s0 > s1 || (a.path !== 'main' && a.path !== '0')) continue;
        const pts: [number, number][] = [...a.footprint, ...a.rows.flatMap((r) => r.points.map((p): [number, number] => [p.x, p.z]))];
        for (const [x, z] of pts) { const l = t.locateOn(0, x, 5, z, (s0 + s1) / 2); if (l.s > s0 && l.s < s1 && (a.s1 > a.s0 || !near)) e = Math.max(e, Math.abs(l.offset) - l.halfWidth + 0.5); }
      }
      return e;
    },
  };
}

export async function build(ctx: WorldContext, race: RaceSession, t: Track, q: string | null): Promise<Live> {
  const hi = budgetTier(ctx.quality) !== 'medium';
  const [tex, wear] = await Promise.all([loadHeroTextures(ctx.renderer, ctx.quality.level), assetIO.tryRead(WEAR).then((b) => (b ? createImageBitmap(new Blob([b], { type: 'image/webp' })) : null)).catch(() => null)]);
  const atlas = drawAtlas(wear), noise = noiseTexture(), grain = grainTexture();
  wear?.close();
  const kit: Kit = { tex, atlas, rects: RECTS, noise, grain, env: { value: new THREE.Vector4(1, 0.3, 0, 0.1) }, tune: { value: new THREE.Vector4(1, 1.2, 1, 0.3) }, bytes: 0, dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); } };
  const mat = dressMaterial(kit, !hi, false), shade = shadeMaterial();
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const G = ground(ctx, t, ts);
  const lit = floodlit(ctx) && isNight(ctx.env.timeOfDay);
  let around: Surround | null = null;
  const dim = (x: number, y: number, z: number, hint: number) => {
    if (!lit) return 0;
    const s = t.locateOn(0, x, y, z, hint).s;
    let w = 0; for (const [a, b] of DIMMED) w = Math.max(w, 1 - THREE.MathUtils.smoothstep(Math.max(a - s, s - b), 0, 50));
    return w;
  };
  let dropped = false;
  /** Take a kit stand and its crowd away. */
  const replace = (at: number) => {
    const a = ts?.spectators.find((q) => q.kind === 'stand' && q.s0 < at && q.s1 > at && q.footprint.length === 4);
    if (!a || !ts?.cut) return;
    const [p0, p1, , p3] = a.footprint as [[number, number], [number, number], [number, number], [number, number]];
    const ux = p1[0] - p0[0], uz = p1[1] - p0[1], vx = p3[0] - p0[0], vz = p3[1] - p0[1], U = Math.hypot(ux, uz), W = Math.hypot(vx, vz);
    const box = new THREE.Box3(); for (const [x, z] of a.footprint) { box.expandByPoint(new THREE.Vector3(x, -10, z)); box.expandByPoint(new THREE.Vector3(x, 40, z)); }
    box.expandByScalar(4);
    undo.push(ts.cut({ layers: ['solid', 'detail', 'fence', 'sign', 'fx'], box, hit: (x, _y, z) => {
      const dx = x - p0[0], dz = z - p0[1], u = (dx * ux + dz * uz) / U, w = (dx * vx + dz * vz) / W;
      return u > -1 && u < U + 1 && w > -1 && w < W + 1.5;
    } }));
    const mine = (q: SpectatorArea) => q.id === a.id;
    if (!dropped) { ts.dropSpectators?.(mine); dropped = true; }
    // The kit cannot take its spectators back, so they return through a handover of their own.
    undo.push(() => { back?.release(); back = crowdHandover(ctx, [a]); });
    back?.release(); back = null;
  };
  let back: ReturnType<typeof crowdHandover> = null;
  let undo: (() => void)[] = [], parts: { o: THREE.Object3D; c: THREE.Vector3; r: number; glow?: THREE.Object3D; near?: THREE.Object3D; off?: boolean }[] = [];
  const live: Live = { stats: {}, set, update, dispose() { clear(); back?.release(); mat.dispose(); shade.dispose(); kit.dispose(); } };
  let seated: { update(): void }[] = [];
  function clear() { for (const f of undo.splice(0).reverse()) f(); undo = []; parts = []; seated = []; }
  function update() {
    const cam = ctx.camera.position, on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5);
    kit.env.value.set(on, 1 / Math.max(0.2, env.baseExposure), env.time, 0.1);
    for (const q of seated) q.update();
    for (const p of parts) { const d = p.c.distanceTo(cam) - p.r; p.o.visible = d < 500 && !p.off; if (p.glow) p.glow.visible = on > 0.01; if (p.near) p.near.visible = d < 150; }
  }
  function set(v: string | null) {
    clear();
    if (v === '0') return (live.stats = { variant: 'off' });
    // `gallery+open` names a variant and a treatment of the sightlines together.
    const [name, how] = (v ?? '').split('+');
    const pick = VARIANTS.find((x) => x === name) ?? DEFAULT, t0 = performance.now();
    const fix = fixOf(how ?? (ctx.params.raw.get('it.causewayfix') || treatmentOf(ctx.params.raw.get('it.marinaopen'))));
    const root = new THREE.Group(); root.name = ID; root.userData.perfLayer = 'tracks';
    undo.push(() => { root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); });
    for (const w of t.data.wallRides) {
      if (w.path !== 0 || !ts?.cut || w.points.length < 2) continue;
      const box = new THREE.Box3();
      for (const p of w.points) box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
      box.expandByScalar(10);
      const mid = (w.s0 + w.s1) / 2;
      undo.push(ts.cut({ layers: ['feature'], box, hit: (x, y, z) => {
        const l = t.locateOn(0, x, y, z, mid), o = l.offset * w.side - l.halfWidth, h = y - l.y;
        return l.s > w.s0 - 0.6 && l.s < w.s1 + 0.6 && o > -0.3 && o < 3.6 && h > -1.6 && h < w.height + 1;
      } }));
    }
    const ledge = fix ? ledgeWall(t) : undefined, kitWall = ledge && inKitWall(t);
    if (ledge && kitWall && ts?.cut) {
      const box = new THREE.Box3();
      for (const p of ledge.points) box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
      box.expandByScalar(6);
      undo.push(ts.cut({ layers: ['solid', 'detail', 'fence', 'feature', 'fx'], box, hit: kitWall }));
    }
    let tris = 0, people = 0; const placed: Record<string, number> = {};
    const mode = modeOf(ctx.params.raw.get('it.fullerton-wall'));
    const kitGlass = glassOf(ts), glazing = kitGlass ? bayModeOf(ctx.params.raw.get(BAY_FLAG)) : null;
    const place = ({ id, Y, s0, s1, clear: ground, replaces, exact, panes, bodies }: Group) => {
      if (replaces !== undefined) replace(replaces);
      if (ground) placed[id] = ground.length;
      for (const c of ground ?? []) { const h = addClearance({ polygon: c.ring, yMin: c.y - 10, yMax: c.y + 14, affects: 'all', clearGrass: false, margin: c.tight ? 0.3 : 1.5 }); undo.push(() => h.remove()); }
      Y.bake();
      const o = new THREE.Group(), m = new THREE.Mesh(Y.g.b.geometry(), mat);
      m.name = `${ID}-${id}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = hi && !!ctx.quality.shadows; m.userData.shadowCascades = 2;
      const glow = glowMesh(Y.glows, kit.env); glow.userData.noReflection = true;
      undo.push(() => (glow.material as THREE.Material).dispose());
      const near = new THREE.Mesh(Y.shade.b.geometry(), shade); near.matrixAutoUpdate = false; near.userData.noReflection = true; near.renderOrder = 1;
      o.add(m, glow, near); root.add(o);
      const glass = panes && paneMesh(ts, panes, `${ID}-${id}-glass`);
      if (glass) o.add(glass);
      if (bodies && glazing && kitGlass) { undo.push(mount(o, bodies, glazing, mat, kitGlass, m.name, m.castShadow)); tris += bodies.open.Y.g.b.tris; }
      const b = m.geometry.boundingSphere!, held: (typeof parts)[number] = { o, c: b.center, r: b.radius, glow, near }; parts.push(held);
      tris += Y.g.b.tris;
      const crowd: CrowdHandle[] = [];
      if (crowds && (exact || Y.seating.length)) { const q = seat(crowds, `${ID}-${id}`, Y.seating, exact ? Y.fans : []); seated.push(q); undo.push(q.release); people += q.count; }
      if (crowds) Y.keepOut.forEach((z, i) => undo.push(crowds.suppress(`${ID}:${id}:${i}`, z)));
      if (crowds) for (const [name, spots, style] of [['crew', Y.crew, 'staff'], ['fans', Y.fans, 'spectator']] as const) {
        if (!spots.length || (exact && name === 'fans')) continue;
        const h = crowds.place({ id: `${ID}:${id}:${name}`, owner: 'tracks', count: spots.length, style, fixedCount: true, spots, inRaces: true, radius: replaces !== undefined ? 260 : ground ? 160 : 200, lighting: { indoor: 0, skyVis: 1, irradiance: pick === 'garage' ? [0.9, 0.9, 0.88] : [0.95, 0.82, 0.68] } });
        if (h) { undo.push(() => h.release()); people += spots.length; crowd.push(h); }
        if (h && name === 'fans' && Y.tiers.length) undo.push(publishBenches({ set: `${ID}:${id}:fans`, s0, s1, tiers: Y.tiers }));
      }
      return { show(on: boolean) {
        held.off = !on; o.visible = on;
        for (const h of crowd) h.setVisible?.(on);
      } };
    };
    for (const grp of layout(t, pick, hi, G, fix, mode === 'dev' ? null : mode, glazing ? cuesOf(ctx.params.raw.get(CUES_FLAG)) : null)) {
      if (mode === 'dev' && grp.id === WALL) undo.push(switcher((how) => place(how ? { ...openWall(t, pick, hi, G, fix, how)!, id: `${WALL}-${how}` } : grp)));
      else place(grp);
    }
    const fitted: string[] = [];
    if (pick === 'gallery' || pick === 'lounge') {
      around ??= surround(t, ts, ctx.world.services.get('roads') as Roads | undefined, (x, z) => ctx.world.groundHeight(x, z), lit && ctx.params.raw.get('roadsit.bayfront-photo') !== '0', ctx.params.raw.get('roadsit.bayfront-bake') !== '0');
      const cleared: Clearance[] = [];
      const traffic = ctx.services.get('traffic') as TrafficService | undefined;
      for (const c of corridors(t, pick, hi, around, fix)) {
        const { Y } = c, a = Y.g.b.a, mid = (c.s0 + c.s1) / 2;
        Y.bake();
        // Make up for the lower exposure the floodlit hosts hold.
        const memo = new Map<number, number>();
        for (let i = 0; i < Y.g.b.n * STRIDE; i += STRIDE) {
          const key = Math.floor(a[i]! / 8) * 4096 + Math.floor(a[i + 2]! / 8);
          let k = memo.get(key);
          if (k === undefined) memo.set(key, (k = 1 + (GAIN - 1) * dim(a[i]!, a[i + 1]!, a[i + 2]!, mid)));
          a[i + 13]! *= k; a[i + 16]! *= k; a[i + 17]! *= k; a[i + 18]! *= k;
        }
        c.zones.forEach((z, i) => {
          const id = `${ID}:${c.id}:${i}`, vol = { ring: z.ring, minY: z.minY, maxY: z.maxY };
          if (crowds) undo.push(crowds.suppress(id, vol));
          if (traffic?.suppress) undo.push(traffic.suppress(id, vol));
          const area: Clearance = { polygon: z.ring, yMin: z.minY - 4, yMax: z.maxY + 4, affects: 'all', clearGrass: false, margin: z.tight ? 0.3 : 3 }; cleared.push(area);
          const h = addClearance(area); undo.push(() => h.remove());
        });
        const m = new THREE.Mesh(Y.g.b.geometry(), mat);
        m.name = `${ID}-${c.id}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = hi && !!ctx.quality.shadows; m.userData.shadowCascades = 2;
        root.add(m);
        const b = m.geometry.boundingSphere!; parts.push({ o: m, c: b.center, r: b.radius });
        tris += Y.g.b.tris; placed[c.id] = c.placed.length; fitted.push(...c.placed);
        if (!crowds) continue;
        const q = seat(crowds, `${ID}-${c.id}`, Y.seating, Y.fans); seated.push(q); undo.push(q.release); people += q.count;
        const h = Y.crew.length ? crowds.place({ id: `${ID}:${c.id}:crew`, owner: 'tracks', count: Y.crew.length, style: 'staff', fixedCount: true, spots: Y.crew, inRaces: true, radius: 200, lighting: { indoor: 0, skyVis: 1, irradiance: [0.95, 0.85, 0.72] } }) : null;
        if (h) { undo.push(() => h.release()); people += Y.crew.length; }
      }
      const w = weeder(cleared); seated.push(w); undo.push(w.release);
    }
    race.root.add(root); update();
    return (live.stats = { variant: pick, fix, tris, people, groups: parts.length, placed, fitted, wear: !!wear, buildMs: Math.round(performance.now() - t0) });
  }
  try { set(q); } catch (e) { live.dispose(); throw e; }
  return live;
}
