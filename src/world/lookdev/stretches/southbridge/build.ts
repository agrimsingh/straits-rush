import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import { clearanceMask, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import { analyse } from '../../../buildings/kits/shophouse/layout';
import type { CrowdsService } from '../../../crowds/api';
import { landmarkIndex } from '../../../landmarks/_kit/api';
import { FLAG as EDGES, openOf } from '../../../trackside/it/southbridge-edges/flag';
import { southbridgeEdges } from '../../../trackside/it/southbridge-edges/open';
import type { Trackside } from '../../../trackside/types';
import { plant } from '../../../vegetation/core/api';
import { G, S, STRIDE, Xf, mergeBufs, type Rect } from '../../stretch/dress/geo';
import { dressMaterial, loadKit, shadeMaterial } from '../../stretch/dress/material';
import { Cutter } from '../../stretch/dress/road';
import { LightField, Route, Site, type Layer } from '../../stretch/dress/site';
import { dressSouthbridge, prepare } from '../../../roads/iterate/southbridge-bake/build';
import { buildEvent } from './event';
import { ASSETS, FX, FZ, RANGE, SYSTEM, across, along, at, facing, kerbL, kerbR, xz } from './frame';
import { FRONTS, Signs, TRACK_ROWS, buildRow, frontFrame, mosque, type Front } from './fronts';
import { onPatch, roadGeometry, streetMaterial } from './road';
import { buildStreet } from './street';
import { AUTHORED, GABLE, GABLE_NEXT, buildCorners, letteringAtlas, type Shell } from './walls';

export interface Live { stats: Record<string, unknown>; update(): void; dispose(): void }

const MOSQUE = 'w508994096';
/** No. 265, whose authored front reaches the pavement under the bus shelter. */
const BUS_STOP_BEHIND = 'w172769063', EIGHTEEN_CROSS = 'w47300929';

async function loadSigns(level: number) {
  const size = level >= 2 ? 2048 : 1024;
  const [rects, b] = await Promise.all([assetIO.json<Record<string, Rect[]>>(ASSETS + 'signs.json'), assetIO.read(ASSETS + 'signs.webp')]);
  const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { imageOrientation: 'flipY', resizeWidth: size, resizeHeight: size, resizeQuality: 'high', premultiplyAlpha: 'none' });
  const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return { t, rects, bytes: size * size * 5.33 };
}

export async function build(ctx: WorldContext, race: RaceSession, track: Track): Promise<Live | null> {
  const t0 = performance.now();
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!ts?.cut) return null;
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic';
  const [kit, sg, heroes] = await Promise.all([loadKit(ctx.renderer, ctx.quality.level), loadSigns(ctx.quality.level), loadCatalogue()]);
  kit.tune.value.set(1.35, 1.5, 1.0, 1);
  const R = new Route(track, RANGE.s0, RANGE.s1), site = new Site(R, kit.rects, hi), signs = new Signs(site, sg.rects);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const undo: (() => void)[] = [() => kit.dispose(), () => sg.t.dispose()];
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const mask = clearanceMask(track);

  // Carriageway height: the track's own profile, carried across the street.
  const prof = new Float32Array(340);
  for (let i = 0; i < prof.length; i++) { const p = at(i - 70, 9), l = R.loc(p[0], p[2]); prof[i] = l.y; }
  const height = (x: number, z: number) => prof[Math.max(0, Math.min(prof.length - 1, Math.round(along(x, z)) + 70))];
  const clear = (x: number, z: number) => mask.distance(x, z, 20);

  // The track's second visual pass authors Tin Sing and the Nanyang corner itself.
  const pieces = race.root.getObjectByName('chinatown-set-pieces');
  const trackOwns = !!pieces && (pieces.userData.plants !== undefined || !!pieces.getObjectByName('arcade'));

  const taken = new Set([...heroes.flatMap((h) => h.replaces ?? []), ...landmarkIndex.replaced()]);
  const gone = new Set(track.data.clearance?.overrides?.flatMap((o) => (o.action === 'suppress' ? o.ids ?? [] : [])) ?? []);
  const hidden = new Set<string>(), kept: string[] = [];
  const rows = new Map<string, Front[]>();
  for (const f of FRONTS) rows.set(f.row, [...(rows.get(f.row) ?? []), f]);
  const mine: [number, number, number, number][] = [];
  const yAt = (a: number, d: number) => { const p = at(a, d); return height(p[0], p[2]) + 0.05; };
  let house: Xf | null = null;
  for (const [id, all] of rows) {
    // Each address yields on its own, so a hero covering part of a row leaves the rest dressed.
    const yields = (f: Front) => !blds || (trackOwns && TRACK_ROWS.includes(id)) || taken.has(f.id) || gone.has(f.id) || !blds.getBuilding(f.id);
    for (const f of all.filter(yields)) { kept.push(f.a); const fr = frontFrame(f, yAt(f.a0, f.d)); site.lamp(fr.p(0, 2.4, 1.2), 0xffdcb8, 30, 9, fr.z); }
    const row = all.filter((f) => !yields(f));
    if (!row.length) continue;
    for (const f of row) {
      hidden.add(f.id); const dep = f.dep ?? 16;
      mine.push(f.d < 9 ? [f.a0, f.a1, f.d - dep, f.d - 0.7] : [f.a0, f.a1, f.d, f.d + dep]);
    }
    // Shop furniture stays inside the five-foot way here.
    if (AUTHORED.every((a) => row.some((f) => f.a === a))) house = facing(43.9, 17.45, yAt(43.9, 17.45), 0, -1);
    else buildRow(site, signs, row, yAt, () => 1.2);
  }
  // The tracks pass leaves the side of No. 199 to this stretch.
  let shell: Shell | null = null;
  const b199 = trackOwns && !taken.has(GABLE) && !gone.has(GABLE) ? blds?.resolved(GABLE) : undefined, p199 = b199?.parts[0];
  const e199 = p199?.edges.find((e) => e.len > 15 && e.n[0] * FX + e.n[1] * FZ < -0.8);
  if (b199 && p199 && e199 && !b199.hidden) {
    const lot = analyse(p199, b199.src, b199.override), o = 0.35;
    const f = Xf.facing([e199.a[0] + e199.n[0] * o, b199.groundY, e199.a[1] + e199.n[1] * o], e199.n[0], e199.n[1]);
    const room = (x: number) => { const p = f.p(x, 0, 0); return clear(p[0], p[2]); };
    shell = { f, len: e199.len, eave: lot.eave, gf: lot.gf, recess: lot.recess, width: lot.W, room, next: !taken.has(GABLE_NEXT) && !gone.has(GABLE_NEXT) && blds?.getBuilding(GABLE_NEXT) ? 4.6 : 0 };
  }
  const letters = buildCorners(site, house, shell);
  if (blds?.getBuilding(MOSQUE) && !taken.has(MOSQUE)) { hidden.add(MOSQUE); mine.push([49, 72, 17.6, 60]); mosque(site, signs, yAt(52, 17.6)); }
  for (const id of hidden) blds!.setBuildingOverride(id, { hideVisual: true });
  undo.push(() => { for (const id of hidden) blds!.setBuildingOverride(id, null); });

  // Spill from the hero rows and the temple gate.
  for (let a = 35; a < 127; a += 5.2) { if (a > 72 && a < 80) continue; const f = facing(a, 1, 4, 0, 1); site.lamp(f.p(0, 2.4, 0.8), (a * 10) % 3 < 1.5 ? 0xffe4c8 : 0xffd0a0, 22 + ((a * 7) % 25), 9, f.z); }
  { const f = facing(121, 18, 4, 0, -1); site.lamp(f.p(0, 4, 1.5), 0xffe0b0, 60, 14, f.z); }

  const solid = (x: number, z: number) => {
    const a = along(x, z), d = across(x, z);
    if (mine.some((m) => a > m[0] && a < m[1] && d > m[2] && d < m[3])) return true;
    const b = blds?.buildingAt(x, z); return !!b && !hidden.has(b.id) && !gone.has(b.id);
  };
  const bake = taken.has(BUS_STOP_BEHIND) ? await prepare(ctx) : null;
  const st = buildStreet(site, signs, { y: height, clear, solid, poleOnly: taken.has(BUS_STOP_BEHIND), crossHero: taken.has(EIGHTEEN_CROSS), baked: !!bake });

  const mode = openOf(ctx.params.raw.get(EDGES)), edges = mode ? southbridgeEdges(site, mode) : null;
  const fans = buildEvent(site, { y: height, clear, solid }, st.casters, bake?.edge, edges ?? undefined);
  const baked = bake && dressSouthbridge(bake, ctx, site, root, { y: height, clear, solid }, fans, st.casters);
  if (baked) undo.push(baked.dispose);
  edges?.merge();

  // People on the pavements.
  site.seed(77);
  for (let i = 0; i < 12; i++) {
    const a = site.rng.r(0, 200), left = site.rng.p(0.4), d = left ? kerbL(a) - 1.0 : kerbR(a) + site.rng.r(0.9, 1.6), p = at(a, d);
    if (solid(p[0], p[2]) || clear(p[0], p[2]) < 0.5 || (!left && ((a > 28 && a < 40) || (a > 93 && a < 104) || (a > 155 && a < 166)))) continue;
    const f = facing(a, d, height(p[0], p[2]) + 0.15, 0, left ? 1 : -1);
    site.person(f, 0, 0, site.rng.r(-1.6, 1.6), site.rng.pick(['look', 'photo', 'talk', 'wait', 'phone', 'watch']));
  }

  // Planting along Cross Street.
  for (let d = -50; d < -14; d += 2.2) { const p = at(-5.5, d, 4.15); site.plants.push({ species: 'ixora', position: p, height: 0.9, crown: 1.6 }); }

  // Clear the kit and city layers this replaces.
  const box = new THREE.Box3();
  for (const [a, d] of [[-70, -60], [-70, 45], [255, -60], [255, 45]]) box.expandByPoint(new THREE.Vector3(...at(a, d)));
  box.min.y = -5; box.max.y = 60;
  const inRun = (x: number, z: number, reach: number, pad: number) => { const l = R.loc(x, z); return l.s > RANGE.s0 + pad && l.s < RANGE.s1 - pad && l.outside < reach; };
  undo.push(ts.cut({ layers: ['solid', 'detail', 'sign', 'fence', 'shade'], box, hit: (x, _y, z) => inRun(x, z, 14, 1) }));
  undo.push(ts.cut({ layers: ['road', 'overlay', 'decal'], box, hit: (x, _y, z) => inRun(x, z, 6, 0.5) && onPatch(along(x, z), across(x, z), 0.5) }));
  ts.dropSpectators?.((s) => s.s0 > RANGE.s0 - 10 && s.s1 < RANGE.s1 + 10);
  const ring = (a0: number, a1: number, d0: number, d1: number) => [xz(a0, d0), xz(a1, d0), xz(a1, d1), xz(a0, d1)];
  ctx.exclusions.addMask(SYSTEM, { ring: ring(-12, 235, -1, 21), appliesTo: ['props', 'vegetation', 'medians', 'paint'], flags: ['flatten'], minY: 1, maxY: 30 });
  ctx.exclusions.addMask(SYSTEM, { ring: ring(-33, -6, -54, -1), appliesTo: ['props', 'medians', 'paint'], flags: ['flatten'], minY: 1, maxY: 30 });
  ctx.exclusions.addMask(SYSTEM, { ring: ring(93.5, 103, 19, 50), appliesTo: ['props', 'vegetation'], minY: 1, maxY: 30 });
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));

  const cutter = new Cutter(); undo.push(() => cutter.restore());

  // Assemble.
  // Calm the flat interiors the shared kit uses on the cheaper tier.
  if (!hi) for (const c of site.chunks.values()) {
    const b = c.g.b.a;
    for (let i = 0; i < c.g.b.n * STRIDE; i += STRIDE) if (b[i + 12] === S.room && b[i + 13] > 2) {
      const v = (b[i + 14] * 37.7) % 1, k = v < 0.15 ? 0.06 : 0.18 + 0.3 * v;
      b[i + 13] *= k; b[i + 10] *= 0.8 + 0.2 * v;
    }
  }
  const field = new LightField(site.lamps, [0.09, 0.09, 0.1]);
  const mat = dressMaterial(kit, !hi, false), smat = dressMaterial({ ...kit, atlas: sg.t }, !hi, false);
  undo.push(() => { mat.dispose(); smat.dispose(); });
  const parts: { m: THREE.Mesh; far: number }[] = [];
  let tris = 0, extraTex = 0;
  const all = [...site.chunks.values()].filter((c) => c.g.b.tris);
  const signBufs = all.filter((c) => c.layer === 'signs').map((c) => c.g.b);
  let chunks = all.filter((c) => c.layer !== 'signs');
  if (!hi) {
    const merge = (layer: Layer, pick: (l: Layer) => boolean) => { const g = new G(); g.b = mergeBufs(chunks.filter((c) => pick(c.layer)).map((c) => c.g.b)); return { layer, g }; };
    chunks = [merge('facade', (l) => l === 'facade'), merge('ground', (l) => l !== 'facade')];
  }
  for (const { layer, g } of chunks) {
    field.bake(g.b); tris += g.b.tris;
    const m = new THREE.Mesh(g.b.geometry(), mat); m.name = `southbridge-${layer}`; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = !!ctx.quality.shadows && (layer === 'facade' || (hi && layer !== 'ground' && layer !== 'detail'));
    if (layer === 'facade' && hi) m.userData.shadowAlways = true; else m.userData.shadowCascades = 2;
    root.add(m); parts.push({ m, far: layer === 'detail' ? 110 : layer === 'props' ? 220 : 420 });
  }
  if (edges) undo.push(edges.bind(root, mat, field));
  if (signBufs.length) {
    const b = mergeBufs(signBufs); field.bake(b); tris += b.tris;
    const m = new THREE.Mesh(b.geometry(), smat); m.name = 'southbridge-signs'; m.matrixAutoUpdate = false; m.receiveShadow = true;
    root.add(m); parts.push({ m, far: 300 });
  }
  if (letters.b.tris) {
    const la = letteringAtlas(hi), lm = dressMaterial({ ...kit, atlas: la.t }, !hi, false);
    undo.push(() => { la.t.dispose(); lm.dispose(); });
    field.bake(letters.b); tris += letters.b.tris; extraTex = la.bytes;
    const m = new THREE.Mesh(letters.b.geometry(), lm); m.name = 'southbridge-lettering'; m.matrixAutoUpdate = false; m.receiveShadow = true;
    root.add(m); parts.push({ m, far: 300 });
  }
  const road = streetMaterial(kit, field, st.heads, st.casters, height, !hi); undo.push(() => road.dispose());
  const rm = new THREE.Mesh(roadGeometry(height), road.material); rm.name = 'southbridge-road'; rm.receiveShadow = true; rm.matrixAutoUpdate = false;
  root.add(rm); parts.push({ m: rm, far: 420 }); tris += rm.geometry.index!.count / 3;
  if (site.shade.b.tris) { const sm = shadeMaterial(), m = new THREE.Mesh(site.shade.b.geometry(), sm); m.name = 'southbridge-shade'; m.renderOrder = 2; root.add(m); parts.push({ m, far: 150 }); undo.push(() => sm.dispose()); }

  // Real lights so karts, people and the hero rows share the lamp pools.
  const lights: LocalLightDesc[] = st.heads.filter((_, i) => hi || i % 2 === 0).map(([a, d, h]) => { const p = at(a, d + (d < 9 ? 1.5 : -1.5), 4 + h - 1); return { position: { x: p[0], y: p[1], z: p[2] }, color: 0xfff0e0, preset: 'street', intensity: 60, range: 20, ownerBaked: true }; });
  if (lights.length) undo.push(addLights(lights));

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    undo.push(crowds.suppress(SYSTEM, { ring: ring(-35, 225, -55, 30) }));
    const fh = crowds.place({ id: SYSTEM + ':fans', owner: 'lookdev', count: fans.length, style: 'spectator', inRaces: true, radius: 180, spots: fans }); if (fh) undo.push(() => fh.release());
    const n = Math.round(site.people.length * (top ? 0.8 : hi ? 0.6 : 0.4));
    if (n) { const h = crowds.place({ id: SYSTEM + ':street', owner: 'lookdev', count: n, style: 'tourist', inRaces: true, radius: 160, spots: site.people }); if (h) undo.push(() => h.release()); }
  }
  if (site.plants.length) { const h = plant(site.plants); undo.push(() => h.remove()); }
  race.root.add(root);

  // City paint streams in with its tiles.
  const seen = new WeakSet<THREE.BufferGeometry>(); let tick = 0;
  const clearPaint = () => {
    ctx.cityRoot.getObjectByName('roads')?.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return;
      seen.add(m.geometry);
      cutter.cut(m, box, (x, y, z) => y < 7 && onPatch(along(x, z), across(x, z), -0.5), true);
    });
  };
  clearPaint();
  const update = () => {
    if (tick++ % 30 === 0) clearPaint();
    baked?.update();
    kit.env.value.set(THREE.MathUtils.smoothstep(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.05);
    const c = ctx.camera.position;
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(c) - b.radius < p.far; }
  };
  update();
  root.userData.tune = { kit: kit.tune.value, road: road.gain.value, env: kit.env.value };
  return {
    stats: { tris, meshes: root.children.length, hidden: hidden.size, kept, trackOwns, shell: shell && [shell.len, shell.eave, shell.recess], lamps: site.lamps.length, lights: lights.length, people: site.people.length, fans: fans.length, texMB: Math.round((kit.bytes + sg.bytes + extraTex) / 1e6), buildMs: Math.round(performance.now() - t0) },
    update,
    dispose() { root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); for (const u of undo.splice(0).reverse()) u(); },
  };
}
