// Bespoke set pieces for Bumboat Bend: raised race bridges over the river, slipways,
// pontoon and wake jumps, the shortcut decks and moored bumboats.
import * as THREE from 'three';
import type { ModuleInstance, RaceSession, WorldContext } from '../../core/world-types';
import { addLights, addShelter, addWaterBody, type LocalLightDesc, type Release } from '../../render/lighting/shared';
import { rampHeight, rampSide, type Ramp, type Track, type TrackSample, type Vec3 } from '../../sim/track';
import { deckReader } from '../../sim/track/decks';
import { MERCHANT, dressesMerchant } from '../../world/lookdev/stretches/merchant/plan';
import { stock as stuntStock, stuntsDev, stuntsOwn } from '../../world/trackside/it/stunts/flag';
import { citySite, type SiteInfo } from '../../world/trackside';
import { drawAtlas } from './atlas';
import { buildBoats, type Mooring } from './boats';
import { coleman } from './coleman';
import { buildDecks } from './decks';
import { buildEdges, type Occupied } from './edges';
import { elgin, type ElginIn, type ElginLook } from './elgin';
import { markerPile, pennant } from './markers';
import { add, at, cross, frame, mix, norm, Soup, sub, UP, type Frame, type V } from './meshkit';
import shoreline from './shoreline.json';
import { decalMaterial, M, surfaceMaterial } from './surface';
import { detailFor } from './tier';

interface BridgeMeta { id: string; kind: 'concrete' | 'truss'; anchor: string; c: [number, number]; d: [number, number]; half: number; width: number; skew?: number }
interface RiverMeta { bridges: BridgeMeta[]; boats: [number, number, number][] }

const v = (p: Vec3): V => [p.x, p.y, p.z];
const STONE = 0xa9a398, PALE = 0xbdb7ab, WHITE = 0xcfcfc8, IRON = 0x2c3236;
const WARM = 0xffc890, BLUE = 0x6f8fd0, CAUTION = 0xc99a3c;

interface Kit { stone: Soup; metal: Soup; own: Soup; cards: Soup; glow: Soup; blue: Soup; lights: LocalLightDesc[]; hi: boolean }
const lightAt = (k: Kit, p: V, color: number, preset: LocalLightDesc['preset'] = 'street', range = 18) => k.lights.push({ position: { x: p[0], y: p[1], z: p[2] }, color, preset, range });

export async function buildSetPieces(track: Track, _race: RaceSession, ctx: WorldContext): Promise<ModuleInstance> {
  const detail = detailFor(ctx.quality);
  const d = track.data, meta = d.meta.river as RiverMeta;
  const water = d.water[0]?.y ?? 1;
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  // The stub layer is replaced once real ground is drawn; the roads service alone draws nothing.
  const stubGround = !!ctx.streamer.stats().layers?.includes('ground');
  const deck = stubGround ? null : deckReader(ctx.world.services.get('roads'));
  const lit = (c: number, g: number) => new Soup().surf(M.plain, 0.4, 0, g).paint(c);
  const k: Kit = {
    stone: new Soup().surf(M.concrete, 0.85), metal: new Soup().surf(M.metal, 0.5, 0.3), own: new Soup().surf(M.plain), cards: new Soup().surf(M.card),
    glow: lit(0xffc48a, 1.3), blue: lit(BLUE, 1.4), lights: [], hi: detail.heavy,
  };
  if (k.hi) for (const g of [k.stone, k.metal]) g.bevel = 0.06;
  const release: Release[] = [];
  const root = new THREE.Group();
  root.name = 'river-run-setpieces';

  if (stubGround) release.push(standIn(root, ctx, water));

  const atlas = drawAtlas(), surf = surfaceMaterial(ctx, water, k.hi, atlas);
  const site = ctx.inCity ? await citySite(ctx, track) : undefined;
  for (const b of meta.bridges) {
    const s = d.paths[0].anchors[b.anchor];
    const city = deck?.(b.c[0], b.c[1], water + 6, b.d[0], b.d[1]);
    // `?it.elgin=0` restores the earlier truss.
    const mode = b.kind === 'truss' ? ctx.params?.raw?.get('it.elgin') ?? '1' : null;
    if (b.kind === 'concrete' || (mode !== null && mode !== '0')) {
      const [dx, dz] = b.d, skew = b.skew ?? 0, f: Frame = { o: [b.c[0], water, b.c[1]], x: [-dz + dx * skew, 0, dx + dz * skew], z: [dx, 0, dz] };
      const W = b.width / 2, top = city != null && city > water + 3 ? Math.max(7, city - water + 0.15) : 7;
      let lo = Infinity, hi = -Infinity;
      for (let q = s - 70; q <= s + 70; q += 2) {
        const m = track.sampleAt(0, q);
        for (const o of [-m.halfWidth - 1.2, m.halfWidth + 1.2]) {
          const p = track.pointAt(0, q, o), rx = p.x - b.c[0], rz = p.z - b.c[1], across = rz * dx - rx * dz, along = rx * dx + rz * dz - skew * across;
          if (Math.abs(across) < W + 3) { lo = Math.min(lo, along); hi = Math.max(hi, along); }
        }
      }
      const shore = (sg: number) => {
        if (!site?.waterAt) return sg * (b.half - 6);
        let far = 0;
        for (const x of [-W * 0.8, 0, W * 0.8]) { let z = 0; while (z < b.half + 10) { const p = at(f, x, 0, sg * z); if (site.waterAt(p[0], p[2]) === null) break; z += 0.5; } far = Math.max(far, z); }
        return sg * far;
      };
      if (mode !== null) {
        const spec: ElginIn = { f, W, H: b.half, lo, hi, bank: [shore(-1), shore(1)], ground, fine: k.hi, g: k.own, cards: k.cards, lights: k.lights };
        if (mode === 'dev') { release.push(elginSwitch(root, k, spec, surf.material, ctx.quality.shadows, (old) => bridge(old, b, water, ground(b.c[0] - dx * (b.half + 12), b.c[1] - dz * (b.half + 12)), city ?? null, ground))); continue; }
        const e = elgin(spec);
        release.push(addShelter(e.poly, e.top));
        continue;
      }
      const c = coleman({ f, c: b.c, d: b.d, skew, W, top, lo, hi, bank: [shore(-1), shore(1)], ground, fine: k.hi, g: k.own, cards: k.cards, lights: k.lights });
      surf.uniforms.uB0.value.set(...c.b0); surf.uniforms.uB1.value.set(...c.b1); surf.uniforms.uB2.value.set(...c.b2);
      release.push(addShelter(c.poly, water + top));
      continue;
    }
    const bank = ground(b.c[0] - b.d[0] * (b.half + 12), b.c[1] - b.d[1] * (b.half + 12));
    const ring = bridge(k, b, water, bank, city ?? null, ground);
    release.push(addShelter(ring.poly, ring.top));
  }
  buildDecks(k.own, track, water, k.hi);

  // Slipways
  const S = d.paths[0].samples;
  let run: TrackSample[] = [];
  for (const m of S) {
    if (m.style === 'slipway') run.push(m);
    else if (run.length) { slipway(k, track, run, water); run = []; }
  }
  const apart: Kit | null = stuntsDev(d.id) ? { ...k, stone: new Soup().surf(M.concrete, 0.85), metal: new Soup().surf(M.metal, 0.5, 0.3), own: new Soup().surf(M.plain) } : null;
  if (!stuntsOwn(d.id)) for (const r of d.ramps) if (r.id.startsWith('wake')) wake(apart ?? k, track, r, water); else if (r.id.startsWith('pontoon')) pontoon(apart ?? k, track, r, water);
  const boats: Frame[] = [], moorings: Mooring[] = [];
  meta.boats.forEach(([x, z, h], i) => {
    // Leave out any boat that would sit on a bank or in the corridor.
    const f = frame([x, water, z], h);
    const free = [-7, 0, 7].every((q) => { const p = at(f, 0, 0, q); return (!site?.waterAt || site.waterAt(p[0], p[2]) !== null) && track.locate(p[0], water, p[2]).outside > 1.5; });
    if (free) { boats.push(f); moorings.push({ x, z, heading: i % 2 ? h + Math.PI : h }); }
  });
  const fleet = buildBoats(ctx, moorings, water, detail);

  const decal = k.hi ? decalMaterial(ctx, surf.uniforms.uTime) : null;
  const all = new Soup();
  for (const g of [k.stone, k.metal, k.own, k.glow, k.blue]) for (const key of ['pos', 'nor', 'col', 'uv', 'mat'] as const) for (const x of g[key]) all[key].push(x);
  const mesh = new THREE.Mesh(all.geometry(), surf.material);
  mesh.castShadow = ctx.quality.shadows; mesh.receiveShadow = true;
  root.add(mesh);
  if (apart) for (const g of [apart.stone, apart.metal, apart.own]) { const m = new THREE.Mesh(g.geometry(), surf.material); m.castShadow = mesh.castShadow; m.receiveShadow = true; root.add(m); stuntStock.push(m); }
  // Same program as the solid surfaces; kept apart so the cut-outs cast no solid shadows.
  const cards = new THREE.Mesh(k.cards.geometry(), surf.material);
  cards.receiveShadow = true;
  root.add(cards, fleet.group);
  const roads = ctx.world.services.get('roads') as { isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean; surfaceKind?(x: number, z: number, y?: number): string | null } | undefined;
  const veg = (ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation')) as { coverAt?(x: number, z: number): string } | undefined;
  // Props belong on hard paving: off carriageways and out of planted beds.
  const onRoad = (x: number, y: number, z: number, r: number) => {
    if (roads?.isOnRoad?.(x, z, y, r)) return true;
    const kind = roads?.surfaceKind?.(x, z, y), cover = veg?.coverAt?.(x, z) ?? 'none';
    return kind === 'road' || kind === 'junction' || kind === 'grass' || cover === 'soil' || cover === 'mulch';
  };
  const edges = decal ? buildEdges(track, site, occupancy(ctx, site), onRoad, detail, water, ground, boats, surf.material, decal, ctx.quality.shadows, (await dressesMerchant(ctx)) ? [MERCHANT.s0, MERCHANT.s1] : undefined) : null;
  if (edges) { root.add(edges.group); edges.update(ctx.camera.position); k.lights.push(...edges.lights); }
  const triangles = all.tris + k.cards.tris + fleet.triangles + (edges?.triangles ?? 0);
  root.userData.stats = { triangles, lights: k.lights.length, tier: detail.tier, boats: moorings.length };
  if (k.lights.length) release.push(addLights(k.lights));

  return {
    object: root, triangles,
    update(f, c) { surf.uniforms.uTime.value = f.time; fleet.update(f.time, c.camera.position); edges?.update(c.camera.position); },
    dispose() { release.forEach((r) => r()); fleet.dispose(); atlas.dispose(); surf.material.dispose(); decal?.dispose(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); },
  };
}

/** `?it.elgin=dev` keeps the earlier truss and the modelled bridge apart so captures and cost checks can switch live. */
function elginSwitch(root: THREE.Group, k: Kit, spec: ElginIn, mat: THREE.Material, shadows: boolean, earlier: (k: Kit) => { poly: [number, number][]; top: number }): Release {
  const lit = (c: number, g: number) => new Soup().surf(M.plain, 0.4, 0, g).paint(c);
  const old: Kit = { ...k, stone: new Soup().surf(M.concrete, 0.85), metal: new Soup().surf(M.metal, 0.5, 0.3), glow: lit(0xffc48a, 1.3), blue: lit(BLUE, 1.4), lights: [] };
  for (const g of [old.stone, old.metal]) g.bevel = k.stone.bevel;
  const make = (g: Soup, cast: boolean) => { const m = new THREE.Mesh(g.geometry(), mat); m.castShadow = cast; m.receiveShadow = true; return m; };
  const was = earlier(old), before = new THREE.Group(), after = new THREE.Group();
  before.name = 'elgin-before'; after.name = 'elgin-after';
  for (const g of [old.stone, old.metal, old.glow, old.blue]) before.add(make(g, shadows));
  root.add(before, after);
  let now = { poly: was.poly, top: was.top }, lights: LocalLightDesc[] = [], live: Release[] = [];
  const set = (on: boolean) => {
    live.forEach((r) => r());
    before.visible = !on; after.visible = on;
    const s = on ? now : was;
    live = [addShelter(s.poly, s.top), addLights(on ? lights : old.lights)];
  };
  const build = (look?: Partial<ElginLook>, make2 = elgin) => {
    for (const m of after.children as THREE.Mesh[]) m.geometry.dispose();
    after.clear();
    const g = new Soup().surf(M.plain), cards = new Soup().surf(M.card);
    lights = [];
    now = make2({ ...spec, g, cards, lights, look });
    after.add(make(g, shadows), make(cards, false));
    set(true);
    return g.tris;
  };
  build();
  (globalThis as { __elgin?: unknown }).__elgin = { set, build, spec: { lo: spec.lo, hi: spec.hi, bank: spec.bank } };
  return () => live.forEach((r) => r());
}

/** Solid city geometry at street height, so barriers still run beneath five-foot ways and overhangs. */
function occupancy(ctx: WorldContext, site: SiteInfo | undefined): Occupied {
  const blds = ctx.world.services.get('buildings') as { buildingAt?(x: number, z: number, y?: number): { excluded?: boolean } | undefined } | undefined;
  const veg = (ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation')) as { trunksNear?(x: number, z: number, r: number): unknown[] } | undefined;
  const all = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt);
  const cols = all.filter((c) => c.id.startsWith('landmark:')), trunks = all.find((c) => c.id === 'vegetation-trunks');
  const solid = (x: number, y: number, z: number) => {
    if (!blds?.buildingAt) return !!site?.inBuilding?.(x, z, 0);
    const b = blds.buildingAt(x, z, y);
    return !!b && !b.excluded;
  };
  return (x, y, z, r, trees) => solid(x, y, z) || solid(x + r, y, z) || solid(x - r, y, z) || solid(x, y, z + r) || solid(x, y, z - r)
    || cols.some((c) => !!c.wallAt!({ x, y, z }, r)) || (trees && (!!veg?.trunksNear?.(x, z, r).length || !!trunks?.wallAt!({ x, y, z }, r)));
}

/** While the city has only flat placeholder ground, open the river so the course is visible. */
function standIn(root: THREE.Group, ctx: WorldContext, water: number): Release {
  ctx.streamer.setLayerEnabled('ground', false);
  const hole: THREE.Vector2[] = [];
  for (let i = 0; i < shoreline.length; i += 2) hole.push(new THREE.Vector2(shoreline[i], -shoreline[i + 1]));
  const R = 4000, land = new THREE.Shape([new THREE.Vector2(-R, -R), new THREE.Vector2(R, -R), new THREE.Vector2(R, R), new THREE.Vector2(-R, R)]);
  land.holes.push(new THREE.Path(hole));
  const top = ctx.world.groundHeight(-480, -325) - 0.02;
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(land, { depth: top, bevelEnabled: false }).rotateX(-Math.PI / 2), ctx.materials.get('concrete', { color: 0x8f8b83 }));
  mesh.receiveShadow = true;
  let rel: Release = () => {};
  if (!ctx.cityRoot.getObjectByName('water')) {
    const river = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(hole)).rotateX(-Math.PI / 2).translate(0, water, 0), ctx.materials.get('water', { color: 0x3b4a40, roughness: 0.12 }));
    river.receiveShadow = true;
    root.add(river);
    rel = addWaterBody({ kind: 'river', mesh: river, level: water, flow: [0.9, 0.4] });
  }
  return () => { rel(); ctx.streamer.setLayerEnabled('ground', true); };
}

function bridge(k: Kit, b: BridgeMeta, water: number, bank: number, city: number | null, ground: (x: number, z: number) => number) {
  // A skewed deck keeps its ends and piers parallel to the banks.
  const [dx, dz] = b.d, skew = b.skew ?? 0, f: Frame = { o: [b.c[0], water, b.c[1]], x: [-dz + dx * skew, 0, dx + dz * skew], z: [dx, 0, dz] };
  const W = b.width / 2, H = b.half, P = (x: number, y: number, z: number) => at(f, x, y, z);
  // Wrap any city road deck left inside; otherwise keep 5.5 m clear.
  const top = city !== null && city > water + 3 ? Math.max(7, city - water + 0.15) : 7;
  const soffit = top - 1.5;
  const rise = Math.max(1.6, top - (bank - water) + 0.1), app = 12;
  const { stone: st, metal: mt, glow, blue } = k;
  const body = WHITE;

  // Deck slab and road
  st.paint(body, 0.85).box(f, 0, (top + soffit) / 2 + 0.1, 0, b.width, top - soffit - 0.2, H * 2 + 6, 0.75, 1);
  st.paint(0x4a4a4a).box(f, 0, top + 0.02, 0, b.width - 5, 0.08, H * 2 + 6);
  for (const sg of [-1, 1]) {
    st.paint(PALE).box(f, sg * (W - 1.3), top + 0.1, 0, 2.6, 0.2, H * 2 + 6);
    // Approach ramps down to the bank.
    const z0 = sg * (H + 3), z1 = sg * (H + 3 + app), end = P(0, 0, z1), yb = Math.min(top - rise, ground(end[0], end[2]) - water - 0.1);
    st.paint(STONE, 0.9).solid([P(-W, yb - 1, z0), P(W, yb - 1, z0), P(W, yb - 1, z1), P(-W, yb - 1, z1)], [P(-W, top, z0), P(W, top, z0), P(W, yb, z1), P(-W, yb, z1)], 0.7, 1);
    st.paint(0x4a4a4a).quad(P(-W + 2.5, top + 0.06, z0), P(W - 2.5, top + 0.06, z0), P(W - 2.5, yb + 0.06, z1), P(-W + 2.5, yb + 0.06, z1), P(0, -50, (z0 + z1) / 2));
    // Abutments
    st.surf(M.ashlar, 0.8).paint(0x8f8778).box(f, 0, (soffit - 1.5) / 2, sg * (H + 2), (b.width + 0.4), soffit + 1.5, 3, 0.6, 0.95); st.surf(M.concrete, 0.85);
  }
  // Soffit girders and guide lights under the deck
  for (let x = -W + 0.5; x <= W - 0.4; x += (b.width - 1) / 5) st.paint(body, 0.7).box(f, x, soffit + 0.1, 0, 0.7, 0.5, H * 2);
  for (let z = -H + 4; z <= H - 3; z += 6) st.paint(body, 0.65).box(f, 0, soffit + 0.12, z, b.width - 1, 0.4, 0.5);
  for (const sg of [-1, 1]) for (let x = -W + 1.5; x < W - 1; x += 4) blue.box(f, x, soffit - 0.18, sg * 9.5, 2.2, 0.1, 0.3);
  lightAt(k, P(-W * 0.5, soffit - 0.5, 0), BLUE, 'flood', 22);
  lightAt(k, P(W * 0.5, soffit - 0.5, 0), BLUE, 'flood', 22);

  // Bowstring truss arches on both faces.
  const A = H - 1, rise2 = 10, N = 14;
  const chordY = (u: number) => top + 0.8 + rise2 * 4 * u * (1 - u);
  for (const e of [-1, 1]) {
    const x = e * (W - 0.3);
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N, za = -A + 2 * A * u0, zb = -A + 2 * A * u1;
      mt.paint(WHITE).beam(P(x, chordY(u0), za), P(x, chordY(u1), zb), 1.1, 1.4, true);
      mt.paint(0xb8bcc0).beam(P(x, chordY(u0) - 0.75, za), P(x, chordY(u1) - 0.75, zb), 1.4, 0.12);
      blue.beam(P(x + e * 0.6, chordY(u0) + 0.55, za), P(x + e * 0.6, chordY(u1) + 0.55, zb), 0.12, 0.18);
      if (i > 0) { mt.paint(WHITE).tube(P(x, top, za), P(x, chordY(u0), za), 0.2, 0.2, 8); if (k.hi) mt.paint(0xa8adb2).box(f, x, top + 1.4, za, 1.2, 0.8, 1.4); }
      if (i > 0 && i < N - 1) mt.paint(0xc4c4be).beam(u0 < 0.5 ? P(x, top + 0.5, za) : P(x, chordY(u0) - 0.4, za), u0 < 0.5 ? P(x, chordY(u1) - 0.4, zb) : P(x, top + 0.5, zb), 0.3, 0.35);
    }
    mt.paint(WHITE).box(f, x, top + 0.5, 0, 1.0, 1.4, 2 * A);
    for (const sg of [-1, 1]) {
      st.paint(PALE).box(f, e * (W - 0.2), top + 1.5, sg * (A + 2.5), 2, 6, 2, 0.8, 1);
      mt.paint(IRON).lathe(P(e * (W - 0.2), top + 4.5, sg * (A + 2.5)), [[0.18, 0], [0.1, 1.4]]);
      glow.round(P(e * (W - 0.2), top + 5.8, sg * (A + 2.5)), [[0.05, 0], [0.3, 0.1], [0.42, 0.4], [0.3, 0.7], [0.05, 0.8]], 10);
      lightAt(k, P(e * (W + 2), top + 2, sg * A * 0.5), BLUE, 'neon', 24);
    }
  }
  for (let i = 4; i <= N - 4; i += 2) { const u = i / N; mt.paint(WHITE).beam(P(-W + 0.3, chordY(u), -A + 2 * A * u), P(W - 0.3, chordY(u), -A + 2 * A * u), 0.4, 0.6); }
  // Parapets and lit fascia
  for (const e of [-1, 1]) {
    mt.paint(0x5b6670);
    const xr = e * (W + 0.8);
    for (const y of [0.45, 1.25]) mt.box(f, xr, top + y, 0, 0.12, 0.1, H * 2);
    const step = k.hi ? 0.6 : 1.5;
    for (let z = -H; z <= H; z += step) mt.box(f, xr, top + 0.85, z, 0.05, 0.8, 0.05);
    for (let z = -H; z <= H; z += 6) mt.box(f, xr, top + 0.75, z, 0.18, 1.3, 0.18);
    st.paint(0x8a8f94).box(f, e * (W + 0.5), top - 0.1, 0, 1.2, 0.3, H * 2);
    blue.box(f, e * (W + 1.12), top - 0.3, 0, 0.1, 0.16, H * 2);
  }
  const poly = [P(-W, 0, -H), P(W, 0, -H), P(W, 0, H), P(-W, 0, H)].map((p) => [p[0], p[2]] as [number, number]);
  return { poly, top: water + top };
}

/** Quay-style slipway: granite flanks, grip treads, bollards and beacon gates. */
function slipway(k: Kit, track: Track, run: TrackSample[], water: number) {
  const { stone: st, metal: mt, glow } = k;
  const p = (m: TrackSample, o: number, up = 0) => v(track.pointAt(0, m.s, o, up));
  const inside: V = [0, water, 0];
  for (let i = 0; i < run.length - 1; i++) {
    const a = run[i], b = run[i + 1];
    const depth = Math.min(a.pos.y, b.pos.y) - water;
    const below = (q: V): V => [q[0], water - 1, q[2]];
    for (const sg of [-1, 1]) {
      const ea = sg * a.halfWidth, eb = sg * b.halfWidth;
      const a0 = p(a, ea + sg * 1.1, 0.05), b0 = p(b, eb + sg * 1.1, 0.05);
      inside[0] = a.pos.x; inside[1] = water; inside[2] = a.pos.z;
      st.surf(M.ashlar, 0.8).paint(0x8d867a).quad(below(a0), below(b0), b0, a0, inside, 0.4, 0.95); st.surf(M.concrete, 0.85);
      st.paint(PALE).quad(p(a, ea - sg * 0.1, 0.05), p(b, eb - sg * 0.1, 0.05), b0, a0, [a0[0], -100, a0[2]]);
      if (i % 3 === 0 && depth > 0.4) {
        const c = p(a, ea + sg * 0.8, 0.05);
        mt.paint(IRON).lathe(c, [[0.22, 0], [0.16, 0.4], [0.26, 0.5], [0, 0.6]], 6);
      }
    }
    if (depth < 2.9) {
      // Transverse grip cleats
      const s = a.s, A1 = (ss: number, o: number) => v(track.pointAt(0, ss, o, 0.075));
      const o = a.halfWidth - 1.2;
      st.paint(0x55534f).quad(A1(s, o), A1(s, -o), A1(s + 0.5, -o), A1(s + 0.5, o), [a.pos.x, -100, a.pos.z]);
    }
    if (depth < 1.2) {
      // Algae band where the ramp meets the tide
      for (const sg of [-1, 1]) {
        const A1 = (ss: number, o: number) => v(track.pointAt(0, ss, o, 0.08));
        st.paint(0x4b5236).quad(A1(a.s, sg * a.halfWidth), A1(b.s, sg * b.halfWidth), A1(b.s, sg * (b.halfWidth - 1)), A1(a.s, sg * (a.halfWidth - 1)), [a.pos.x, -100, a.pos.z]);
      }
    }
  }
  // Submerged toe so the ramp reads as running on under the water.
  const first = run[0], last = run[run.length - 1], down = first.pos.y > last.pos.y, toe = down ? last : first, dir = down ? 1 : -1;
  const T = (u: number, o: number) => v(track.pointAt(0, toe.s + dir * u, o, -Math.max(u, 0) * 0.12 - 0.01));
  st.paint(0x6f6a5c).quad(T(-3, toe.halfWidth), T(-3, -toe.halfWidth), T(10, -toe.halfWidth), T(10, toe.halfWidth), [toe.pos.x, -100, toe.pos.z]);
  // Beacon piles at both ends
  const head = down ? first : last;
  for (const [m, col] of [[head, 0x3c8f5a], [toe, 0xb8432f]] as const) for (const sg of [-1, 1]) {
    if (down && m === head) continue;
    const base = p(m, sg * (m.halfWidth + 1.8));
    const o: V = [base[0], water - 1, base[2]], h = base[1] - water + 1;
    st.paint(0x8d867a).lathe(o, [[1.0, 0], [0.9, h + 0.3], [0, h + 0.3]], 8, 0.45);
    mt.paint(sg > 0 ? col : 0xd8d4c8).lathe(add(o, [0, 1, 0], h + 0.3), [[0.3, 0], [0.22, 4.2], [0.45, 4.3]]);
    glow.lathe(add(o, [0, 1, 0], h + 4.6), [[0.38, 0], [0.38, 0.6], [0.1, 0.9]]);
    lightAt(k, add(o, [0, 1, 0], h + 5), WARM, 'street', 16);
  }
}

function rampPts(track: Track, r: Ramp) {
  return (u: number, x: number, up = 0) => v(track.pointAt(r.path, r.s - r.length * (1 - u), r.offset + x, rampHeight(r, u, x) + up));
}

/** Wake roller that follows the drivable surface, eased skirts included, with broken white water over its face, sides and crest. */
function wake(k: Kit, track: Track, r: Ramp, water: number) {
  const { stone: st } = k, P = rampPts(track, r), hw = r.width / 2;
  const rows = k.hi ? 16 : 12, xs: number[] = [];
  const skirt = (sg: number, b: number) => (b > 0 ? [1, 2, 3, 4, 5].map((i) => sg * (hw + (b * i) / 5)) : []);
  xs.push(...skirt(-1, r.bevelR).reverse());
  const across = k.hi ? 16 : 12;
  for (let c = 0; c <= across; c++) xs.push(-hw + (r.width * c) / across);
  xs.push(...skirt(1, r.bevelL));
  const cols = xs.length - 1;
  const Q = (u: number, c: number, grow = 0): V => {
    const x = xs[c], f = rampSide(r, x);
    const q = v(track.pointAt(r.path, r.s - r.length * (1 - u) + grow * f, r.offset + x));
    // Low lumps of broken water ride on the surface.
    const lump = grow ? 0 : 0.07 * u * f * (Math.sin(x * 2.1 + u * 9) + Math.sin(x * 3.7 - u * 13 + 1));
    return [q[0], water - 0.15 + (grow ? 0 : rampHeight(r, u, x)) + 0.2 * Math.min(1, f * 1.6) * Math.min(1, u * 4) + lump, q[2]];
  };
  // Vertex red carries how much foam the shader lays down.
  st.surf(M.water, 0.2).paint(0xffffff);
  const N = (u: number, c: number): V => {
    const a = sub(Q(Math.min(1, u + 0.05), c), Q(Math.max(0, u - 0.05), c)), b = sub(Q(u, Math.min(cols, c + 1)), Q(u, Math.max(0, c - 1)));
    const n = norm(cross(a, b));
    // Lean toward level so the body mirrors the same surroundings as the river.
    return norm(mix(n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, UP, 0.3));
  };
  const face = (q: V[], n: V[], f: number[], uv: [number, number][]) => {
    if (cross(sub(q[1], q[0]), sub(q[2], q[0]))[1] < 0) { q.reverse(); n.reverse(); f.reverse(); uv.reverse(); }
    st.smooth(q, n, f, uv);
  };
  const foam = (u: number, c: number) => {
    const x = xs[c], f = rampSide(r, x), edge = Math.max(0, 1 - Math.abs(Math.abs(x) - hw) / 1.6);
    // Two arms of white water converge toward the lip, between foaming sides.
    const arm = Math.max(0, 1 - Math.abs(Math.abs(x) - hw * (1 - u) * 0.9) / 1.1);
    const body = 0.55 * Math.min(1, u * 2.5) + 0.55 * Math.pow(u, 2.0);
    return Math.min(1.2, body + 0.4 * Math.max(edge, arm * 0.7) * Math.min(1, u * 4)) * Math.min(1, f * 1.5);
  };
  for (let i = 0; i < rows; i++) for (let c = 0; c < cols; c++) {
    const K = [[i / rows, c], [i / rows, c + 1], [(i + 1) / rows, c + 1], [(i + 1) / rows, c]];
    face(K.map(([u, j]) => Q(u, j)), K.map(([u, j]) => N(u, j)), K.map(([u, j]) => foam(u, j)), K.map(([u, j]) => [xs[j], u * r.length]));
  }
  for (let c = 0; c < cols; c++) {
    const q = [Q(1, c), Q(1, c + 1), Q(1, c + 1, 4), Q(1, c, 4)], n = norm(cross(sub(q[1], q[0]), sub(q[2], q[0])));
    const m: V = n[1] < 0 ? [-n[0], -n[1], -n[2]] : n;
    face(q, [m, m, m, m], [foam(1, c) * 1.2, foam(1, c + 1) * 1.2, 0, 0], [[xs[c], r.length], [xs[c + 1], r.length], [xs[c + 1], r.length + 4], [xs[c], r.length + 4]]);
  }
  for (const sg of [-1, 1]) {
    const b = sg > 0 ? r.bevelL : r.bevelR;
    if (!(b > 0)) for (let i = 0; i < rows; i++) {
      const c = sg > 0 ? cols : 0, p0 = Q(i / rows, c), p1 = Q((i + 1) / rows, c);
      st.paint(0x000000).quad([p0[0], water - 0.1, p0[2]], [p1[0], water - 0.1, p1[2]], p1, p0, P(0.5, 0, 0), 0.6, 1);
    }
    const m = v(track.pointAt(r.path, r.s - 1, r.offset + sg * (hw + b + 0.6)));
    const o: V = [m[0], water - 0.3, m[2]];
    // Yellow special-mark buoy with a cross topmark.
    const g = k.own, n = k.hi ? 12 : 8;
    g.surf(M.vivid, 0.45).paint(0xf0b400).round(o, [[0.55, 0], [0.62, 0.55], [0.55, 0.8], [0.25, 1.0], [0.14, 1.9]], n, 0.6);
    g.surf(M.plain, 0.5).paint(0x1e1e1e).tube(add(o, UP, 1.2), add(o, UP, 1.4), 0.235, 0.21, n);
    g.surf(M.vivid, 0.45).paint(0xf0b400);
    const c = add(o, UP, 2.2), l = track.sampleAt(r.path, r.s).left, L: V = [l.x * 0.3, 0, l.z * 0.3];
    g.beam(add(add(c, L), UP, -0.3), add(add(c, L, -1), UP, 0.3), 0.08, 0.14, true);
    g.beam(add(add(c, L, -1), UP, -0.3), add(add(c, L), UP, 0.3), 0.08, 0.14, true);
  }
  st.surf(M.concrete, 0.85);
}

/** Floating launch pontoon on drum floats, with hazard edging and stacked take-off chevrons. */
function pontoon(k: Kit, track: Track, r: Ramp, water: number) {
  const { stone: deck, metal, own } = k, P = rampPts(track, r), under = P(0.5, 0, -50);
  const hw = Math.min(r.width / 2, track.sampleAt(r.path, r.s).halfWidth, track.sampleAt(r.path, r.s - r.length).halfWidth) - 0.1;
  const tile = (u0: number, u1: number, x0: number, x1: number, up = 0.08) => deck.quad(P(u0, x0, up), P(u0, x1, up), P(u1, x1, up), P(u1, x0, up), under);
  const mark = (c: number, glow: number, q: [number, number][], up = 0.11) => own.surf(M.mark, 0.65, 0, glow).paint(c).face(q.map(([u, x]) => P(u, x, up)), UP, 1, q.map(([u, x]) => [x, u * r.length] as [number, number]));
  const N = 10;
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N;
    deck.surf(M.plank, 0.7).paint(0x8a6a4c); tile(u0, u1, -hw, hw); deck.surf(M.concrete, 0.7);
    // Hazard chequer down both margins
    for (const sg of [-1, 1]) for (let c = 0; c < 2; c++) {
      if ((i + c) & 1) mark(0x24262a, 0, [[u0, sg * (hw - c)], [u0, sg * (hw - c - 1)], [u1, sg * (hw - c - 1)], [u1, sg * (hw - c)]]);
      else mark(CAUTION, 0.15, [[u0, sg * (hw - c)], [u0, sg * (hw - c - 1)], [u1, sg * (hw - c - 1)], [u1, sg * (hw - c)]]);
    }
    // Dark anti-slip lanes carry the markings.
    mark(0x4a4c4e, 0, [[u0, -hw + 2], [u0, hw - 2], [u1, -hw + 2], [u1, hw - 2]]);
    for (const x of [-0.315, 0.315]) { const o = x * (hw - 2); mark(0xd8d6cc, 0.1, [[u0, o - 0.1], [u0, o + 0.1], [u1, o + 0.1], [u1, o - 0.1]], 0.13); }
  }
  // Bold stacked chevrons in each lane, in white road paint with a little retroreflective lift.
  for (const x of [-0.63 * (hw - 2), 0, 0.63 * (hw - 2)]) for (const u of [0.08, 0.5]) for (const sg of [-1, 1]) {
    mark(0xe6e4dc, 0.25, [[u + 0.22, x], [u + 0.4, x], [u + 0.18, x + sg * 2.2], [u, x + sg * 2.2]], 0.14);
  }
  deck.surf(M.concrete, 0.85);
  mark(0xe0aa20, 0.3, [[0.95, -hw], [0.95, hw], [1, hw], [1, -hw]], 0.14);
  // Float drums
  const drums = 9, dw = (2 * hw) / drums;
  for (let i = 0; i < drums; i++) {
    const x0 = -hw + i * dw;
    for (let j = 0; j < 3; j++) {
      const u0 = 0.1 + j * 0.3, u1 = u0 + 0.27, a = P(u1, x0 + 0.1, 0.02), c = P(u1, x0 + dw - 0.1, 0.02), lo = (p: V): V => [p[0], water - 0.3, p[2]];
      metal.paint((i + j) & 1 ? 0x4a5d6c : 0x5a6c7a).quad(lo(a), lo(c), c, a, P(u0, x0 + dw / 2, -0.4), 0.5, 1);
      if (i === 0 || i === drums - 1) { const x = i ? hw : -hw, p0 = P(u0, x), p1 = P(u1, x); metal.quad(lo(p0), lo(p1), p1, p0, P(u0, 0, -0.4), 0.5, 1); }
    }
  }
  const a = P(0.97, -hw), c = P(0.97, hw);
  metal.paint(IRON).quad([a[0], water - 0.3, a[2]], [c[0], water - 0.3, c[2]], c, a, P(0.5, 0, -0.4));
  for (const sg of [-1, 1]) {
    // Marker pile beside each end of the lip, flying a pennant.
    const m = P(1, sg * (hw + 1.0)), o: V = [m[0], water, m[2]];
    markerPile(own, o, 4.6, 0xd9a514, 'cross', k.hi);
    pennant(own, [m[0], water + 4.2, m[2]], 3.4, 1.5, 0xc8502c, k.hi);
    lightAt(k, [m[0], water + 6.2, m[2]], WARM, 'street', 14);
  }
}
