import { fetchAssetUrl } from '../../../../core/assets-io';
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { headingFrom, clamp, type Vec3 } from '../../../../core/math';
import { addLights, addShelter } from '../../../../render/lighting/shared';
import { addIndoorFixtures, addIndoorSpace } from '../../../../render/lighting/indoor';
import { CJK, fitText, SANS, yieldFrame, type Rect } from '../../kit/atlas';
import { Batch, PAT, type Surf } from '../../kit/batch';
import { Grid, localSpace } from '../../kit/collide';


import type { CrowdSpot, VenueInstance } from '../../types';
import { AISLES, columns, EAVE, frameZ, hash, PORCH, RIDGE, Rng, SHRINE, SITE, stalls, tables, TOILET, Z0, Z1, type Stall } from './layout';
import { place, siteFrame } from './def';
import { bin, bowl, crate, panel, pl, stall, stallProxy, steel, table, useDecals } from './fittings';
import { bays, buildShell, C, gablePosts, PORCH_COLS, WALLS } from './shell';
import { bakeLight } from './lightmap';
import { LAMP_ROWS, LAMP_Y, lamps as downlights, RACKS, seating, tieY } from './plan';
import { ground as dress, overhead, TROLLEYS } from './services';
import { makeShading, MP, ZONE } from './shade';
import { feet, recordFeet, resetFeet, SoftBatch, split } from './soft';
import { APRON, outline, outside, SLABS } from './site';
import { makeSigns, type Decals, type Food } from './signs';
import { menuOf, opensAt, priceOf, shiftOf, trading } from './menus';
import { usePhotos, type Photos } from './photo';
import { shrine } from './shrine';
import { shutter } from './shutters';
import { trusses } from './truss';

const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);

function lightAt(p: THREE.Vector3, n: THREE.Vector3, o: number[]) {
  const { x, y, z } = p;
  const inside = x > -21.5 && x < 21.2 && z > Z0 - 1 && z < Z1 + 1;
  // Above the roof line everything is outdoor.
  const bi = clamp(Math.floor((x + 20.6) / 13.75), 0, 2), bay = bays[bi];
  const roof = EAVE + (RIDGE - EAVE) * (1 - Math.abs(x - bay.m) / bay.h);
  const under = inside && (y < roof - 0.03 || (Math.abs(x - bay.m) < 1.6 && n.y < 0.5 && y < RIDGE + 0.73)) && !(Math.abs(x) > 20.3 && n.y > 0.3 && y > 3.1) && !(x > 20.3 && n.x > 0.5);
  if (!under) {
    const porch = x > -3.8 && x < 1.8 && z < Z0 && z > PORCH.z0 && y < 3.2;
    if (porch) { o[0] = 0.6; o[2] = 0.5; return; }
    o[0] = 1; o[1] = 0.7 + 0.3 * ramp(y, -0.3, 0.4); return;
  }
  // Lighting comes from the baked map in the shader; vertices only carry contact darkening.
  o[0] = 0.3;
  o[1] = n.y > 0.7 && y < 0.1 ? 1 : 0.7 + 0.3 * ramp(y, 0, 0.5);
  o[2] = 0; o[3] = ZONE.hall;
}

function floors(b: Batch) {
  b.use(C.granite);
  const [P, Q] = SLABS;
  for (const [x0, z0, x1, z1] of [[P.x0, P.z0, P.x1, Z0 - 0.2], [Q.x0, Q.z0, Q.x1, Q.z1], [P.x0, Z1 + 0.2, P.x1, P.z1], [P.x0, Z0 - 0.2, -20.3, Z1 + 0.2], [20.3, Z0 - 0.2, P.x1, Z1 + 0.2]]) b.floor(x0, z0, x1, z1, 0, 3);
}

/** Small amenity block and the wayside shrine at the far end. */
function fittings(b: Batch, g: Batch, R: Record<string, Rect>, dec: Decals) {
  // Large pictorial banners between the open-side columns.
  for (let i = 2; i < frameZ.length - 2; i += 4) {
    const z = frameZ[i + 1], ad = dec.adverts[(i >> 2) % 3];
    b.use(pl(0x8a8a84)).cube(-19.78, 2.2, z, 0.02, 1.2, 2.4);
    g.light = [0.3, 1, 0, ZONE.hall];
    g.at(-19.76, 2.2, z, Math.PI / 2, () => panel(g, -1.2, 0, 1.2, 1.2, 0, ad, 0.25));
    g.at(-19.8, 2.2, z, -Math.PI / 2, () => panel(g, -1.2, 0, 1.2, 1.2, 0, ad, 0.25));
    g.light = null;
  }
  // Overhead ducts and fans above the stall islands.
  for (const s of stalls) {
    if (!s.open || s.row === 0 || hash(s.n * 1.7) < 0.45) continue;
    const x = s.x - s.face * 2.0;
    b.use({ c: 0x9a9c9c, r: 0.4, m: 0.8, p: PAT.brushed }).cube(x, 3.12, s.z, 0.7, 0.45, 0.6, 'y').tube([x, 3.12, s.z + 0.8], [x, 3.8, s.z + 0.8], 0.2, 8);
  }
  const t = TOILET, tz = (t.z0 + t.z1) / 2, tile: Surf = { c: 0xdcdad2, r: 0.3, p: PAT.walltile };
  b.use(C.cream).box(t.x0, 0, t.z0, t.x1, 3.3, t.z1, 'y', 1.5);
  b.use(tile).box(t.x0 - 0.02, 0, t.z0 - 0.02, t.x1 + 0.02, 1.5, t.z1 + 0.02, 'yY');
  b.use(C.timber).cube(t.x1 - 0.05, 0, t.z1 - 0.05, 0.3, 3.6, 0.3, 'y');
  b.use({ c: 0x4a4c4c, r: 0.6 });
  for (const dx of [1.2, 4.8]) b.box(t.x0 + dx - 0.5, 0, t.z1, t.x0 + dx + 0.5, 2.1, t.z1 + 0.04);
  // Projecting toilet sign, readable from both directions.
  b.use(pl(0x1a2238, 0.5)).cube(t.x1 + 0.5, 2.45, t.z1 - 0.05, 0.8, 0.36, 0.06).cube(t.x1 + 0.1, 2.6, t.z1 - 0.05, 0.1, 0.05, 0.04);
  g.at(t.x1 + 0.5, 2.45, t.z1 - 0.01, 0, () => panel(g, -0.4, 0, 0.4, 0.36, 0, R.toilet, 0.4));
  g.at(t.x1 + 0.5, 2.45, t.z1 - 0.09, Math.PI, () => panel(g, -0.4, 0, 0.4, 0.36, 0, R.toilet, 0.4));
  // Wall-hung white basins with dispensers and exposed waste pipe.
  const china = pl(0xe4e4de, 0.3, MP.gloss), pipe = pl(0xc8c0a8, 0.5);
  for (const o of [-0.5, 0.5]) {
    const z = tz + o;
    // Hollow basin with a rim.
    b.push(t.x1 + 0.26, 0.72, z, 0, 0, 0, [1, 1, 1.2]).use(china).lathe(0, 0, 0, [[0, 0], [0.12, 0], [0.2, 0.06], [0.23, 0.14], [0.2, 0.14], [0.17, 0.07], [0.1, 0.03], [0, 0.03]], 20, true).pop();
    b.use(china).cube(t.x1 + 0.07, 0.76, z, 0.14, 0.1, 0.4);
    b.use(steel).cyl(t.x1 + 0.26, 0.75, z, 0.02, 0.005, 8);
    b.use(steel).tube([t.x1 + 0.07, 0.86, z], [t.x1 + 0.07, 0.96, z], 0.018).tube([t.x1 + 0.07, 0.95, z], [t.x1 + 0.17, 0.93, z], 0.012);
    b.use(china).cube(t.x1 + 0.07, 1.2, z, 0.1, 0.24, 0.13);
    b.use(pipe).tube([t.x1 + 0.25, 0.72, z], [t.x1 + 0.25, 0.55, z], 0.02).tube([t.x1 + 0.25, 0.55, z], [t.x1 + 0.06, 0.55, z], 0.02);
  }
  b.use(pipe).tube([t.x1 + 0.06, 0.55, tz + 0.5], [t.x1 + 0.06, 0.55, tz - 0.5], 0.022).tube([t.x1 + 0.06, 0.55, tz - 0.5], [t.x1 + 0.06, 0, tz - 0.5], 0.022);
  // Exposed end walls of stall islands.
  for (const s of stalls) for (const e of [-1, 1]) {
    const z = s.z + (e * s.w) / 2;
    if (stalls.some((o) => o.row === s.row && Math.abs(o.z - (s.z + e * s.w)) < 0.1)) continue;
    b.use(C.tileW).box(Math.min(s.x, s.x - s.face * s.d), 0, z - 0.06, Math.max(s.x, s.x - s.face * s.d), 3.35, z + 0.06, 'y', 1.5);
  }
  // Tray return racks.
  for (const [x, z, r] of RACKS) b.at(x, 0, z, r, () => {
    b.use({ c: 0xb0b4b8, r: 0.35, m: 0.9 });
    for (let i = 0; i < 6; i++) b.cube(0, 0.15 + i * 0.26, 0, 1.1, 0.02, 0.6);
    for (const [a, c] of [[-0.54, -0.29], [0.54, -0.29], [-0.54, 0.29], [0.54, 0.29]]) b.cube(a, 0, c, 0.03, 1.6, 0.03);
    for (let i = 0; i < 6; i++) for (const o of [-0.26, 0.26]) {
      if (hash(i * 3 + o + x) < 0.35) continue;
      const yy = 0.17 + i * 0.26;
      b.use(pl(x < 0 ? 0x2f7a4a : 0xa82a22, 0.4, MP.gloss)).cube(o, yy, 0.02, 0.42, i === 0 ? 0.15 : 0.02, 0.32, 'y');
      if (i > 0) { bowl(b, o - 0.07, yy + 0.02, 0.02, 0.08, [0xdcdcd2, 0x7ab098, 0xd8805a][i % 3]); b.use(pl(0xc8b8a0)).cyl(o + 0.12, yy + 0.02, 0, 0.03, 0.11, 6, 0.04); }
    }
    b.use({ c: 0x2c7a48, r: 0.5 }).cube(0, 1.6, 0, 1.1, 0.26, 0.04);
    bin(b, 0.85, 0, 0x55585a, 0.22, 0.75); crate(b, -0.85, 0, 0, 0x2c5aa8); crate(b, -0.85, 0.28, 0, 0x2c5aa8);
  });
  for (const [x, z, r] of RACKS) g.at(x, 1.6, z, r, () => panel(g, -0.55, 0, 0.55, 0.26, 0.03, x < 0 ? R.halal : R.tray, 0.4));
  shrine(b, g, dec);
  // Fascia sign on the porch.
  b.use({ c: 0x4c9a2a, r: 0.5 }).box(PORCH.x0 + 1.5, 4.6, PORCH.z0 + 0.4, PORCH.x1 - 1.5, 6.0, PORCH.z0 + 0.7);
  g.at((PORCH.x0 + PORCH.x1) / 2, 4.6, PORCH.z0 + 0.38, Math.PI, () => g.use({ c: 0xffffff, e: 0.5, r: 0.4, p: 0 }).quad([-4, 0, 0], [4, 0, 0], [4, 1.4, 0], [-4, 1.4, 0], R.main));
}

function fans(mat: THREE.Material, count: number) {
  const b = new Batch();
  b.use({ c: 0xd6d4cc, r: 0.5 });
  b.cyl(0, -0.05, 0, 0.13, 0.12, 10, 0.1);
  for (let i = 0; i < 3; i++) b.push(0, 0, 0, (i * Math.PI * 2) / 3, 0.15).box(0.1, -0.008, -0.06, 0.7, 0.008, 0.06).pop();
  return new THREE.InstancedMesh(b.build((_p, _n, o) => { o[0] = 0.3; o[2] = 0; o[3] = ZONE.fan; }), mat, count);
}

async function loadFood(ctx: WorldContext): Promise<Food | null> {
  try {
    const r = await fetchAssetUrl(ctx.assets.url('interiors/maxwell/dishes.webp'));
    if (!r.ok || !(r.headers.get('content-type') ?? 'image').includes('image')) return null;
    return await createImageBitmap(await r.blob());
  } catch { return null; }
}

/** Baked photographs (bake/bake.py). Without them, or with `mwphoto=0`, the procedural fittings are built. */
async function loadPhotos(ctx: WorldContext): Promise<{ meta: Photos; tex: THREE.Texture } | null> {
  if (new URLSearchParams(location.search).get('mwphoto') === '0') return null;
  try {
    const get = async (n: string) => { const r = await fetchAssetUrl(ctx.assets.url(`interiors/maxwell/${n}`)); if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) throw new Error(n); return r; };
    const meta = (await (await get('photo.json')).json()) as Photos;
    const bmp = await createImageBitmap(await (await get('photo.webp')).blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    const tex = new THREE.Texture(bmp);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, ctx.quality.anisotropy); tex.needsUpdate = true;
    return { meta, tex };
  } catch { return null; }
}

export async function build(ctx: WorldContext, y: number, signal: AbortSignal): Promise<VenueInstance> {
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z), frame = siteFrame(ground), drop = (x: number, z: number) => frame.below(ground, x, z);
  const W = (x: number, yy: number, z: number) => frame.toWorld({ x, y: yy, z }, { x: 0, y: 0, z: 0 });
  const R: Record<string, Rect> = {};
  const [food, photos] = await Promise.all([loadFood(ctx), loadPhotos(ctx)]);
  usePhotos(photos?.meta ?? null);
  const { signs, decals, texture } = await makeSigns(food, Math.min(8, ctx.quality.anisotropy), signal, (a) => {
    R.main = a.draw(1024, 180, (g, w, h) => {
      g.fillStyle = '#5fae34'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c4262a'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.font = `italic 800 110px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.strokeText('Maxwell', w * 0.42, 72); g.fillText('Maxwell', w * 0.42, 72);
      g.fillStyle = '#fff'; fitText(g, 'FOOD CENTRE', w * 0.68, 145, 400, 44, SANS);
    });
    R.toilet = a.draw(200, 90, (g, w, h) => {
      g.fillStyle = '#1a2238'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const x = 36 + i * 64; g.strokeRect(x - 28, 8, 56, 74); g.beginPath(); g.arc(x, 24, 7, 0, 7); g.fill();
        if (i === 0) { g.fillRect(x - 9, 34, 18, 22); g.fillRect(x - 7, 56, 5, 18); g.fillRect(x + 2, 56, 5, 18); }
        else if (i === 1) { g.beginPath(); g.moveTo(x - 6, 34); g.lineTo(x + 6, 34); g.lineTo(x + 14, 60); g.lineTo(x - 14, 60); g.fill(); g.fillRect(x - 6, 60, 4, 14); g.fillRect(x + 2, 60, 4, 14); }
        else { g.lineWidth = 5; g.beginPath(); g.arc(x - 2, 60, 12, 0, 7); g.stroke(); g.fillRect(x - 6, 34, 6, 22); g.fillRect(x - 6, 50, 20, 6); g.lineWidth = 2; }
      }
    });
    R.tray = a.draw(256, 60, (g, w, h) => { g.fillStyle = '#1f7a44'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; fitText(g, 'TRAY RETURN · NON-HALAL', w / 2, h / 2, 240, 26, SANS); });
    R.halal = a.draw(256, 60, (g, w, h) => { g.fillStyle = '#1f7a44'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; fitText(g, 'TRAY RETURN · HALAL', w / 2, h / 2, 240, 26, SANS); });
    R.fire = a.draw(96, 128, (g, w, h) => { g.fillStyle = '#b3201a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(36, 20, 24, 60); g.fillRect(42, 10, 12, 10); fitText(g, 'FIRE', w / 2, 104, 80, 22); });
    R.exit = a.draw(192, 96, (g, w, h) => { g.fillStyle = '#1f8a44'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; fitText(g, 'EXIT 出口', w / 2, h / 2, 170, 40, CJK); });
  });
  useDecals(decals); resetFeet();
  const rich = ctx.quality.level >= 2;
  // Materials arrive once the light map is baked from every footprint.
  type Kind = 'mat' | 'floor' | 'far' | 'outer' | 'sign' | 'photo';
  const pending: [THREE.Mesh, Kind][] = [];
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8899aa, roughness: 0.18, metalness: 0.4, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  const root = new THREE.Group();
  root.name = 'interior:maxwell';
  place(root, frame);
  const geos: THREE.BufferGeometry[] = [];
  const mesh = (g: THREE.BufferGeometry, m: Kind | 'glass', cast = false) => {
    geos.push(g);
    const o = new THREE.Mesh(g, glassMat); o.castShadow = cast; o.receiveShadow = m !== 'glass' && m !== 'far' && m !== 'photo'; o.matrixAutoUpdate = false;
    if (m !== 'glass') pending.push([o, m]);
    root.add(o);
    return o;
  };
  const add = (b: Batch, m: Kind | 'glass') => (b.count ? mesh(b.build(lightAt), m) : null);
  /** Photographed surfaces in a batch take their own material. */
  const photoed = (g: THREE.BufferGeometry): [THREE.BufferGeometry | null, THREE.Mesh | null] => {
    if (!photos) return [g, null];
    const S = g.attributes.aSurf.array, [p, rest] = split(g, (i) => S[i * 4 + 3] === MP.photo * 8);
    if (p && rest) geos.push(g);
    return [rest, p && mesh(p, 'photo')];
  };
  /** Surfaces under the roof and outside it take different materials. */
  const addSplit = (b: Batch, cast: boolean) => {
    const [g] = photoed(b.build(lightAt));
    if (!g) return;
    const L = g.attributes.aLight.array;
    const [out, inn] = split(g, (i) => L[i * 4] > 250);
    if (out) mesh(out, 'outer', cast);
    if (inn) mesh(inn, 'mat', cast);
  };
  const tick = async () => { await yieldFrame(); signal.throwIfAborted(); };

  const shell = new Batch(), sg = new Batch(), fl = new Batch();
  buildShell(shell, drop, false); addSplit(shell, true); await tick();
  fl.use({ c: 0xffffff, r: 0.3, p: MP.floor } as Surf).floor(-20.3, Z0 - 0.2, 20.3, Z1 + 0.2, 0, 6); add(fl, 'floor');
  const inner = new Batch();
  floors(inner); fittings(inner, sg, R, decals); await tick(); dress(inner, sg, decals, R); addSplit(inner, false); add(sg, 'sign'); await tick();

  const fix = new Batch(), fixFar = new Batch();
  trusses(fix);
  const fanList: [number, number, number][] = [];
  // Fans hang from the trusses between those carrying downlights.
  fix.use({ c: 0xd0cec6, r: 0.5 });
  for (const row of LAMP_ROWS) for (let i = 1; i < frameZ.length - 1; i += 2) for (const x of row) {
    const z = frameZ[i], t = tieY(x);
    fanList.push([x, t - 0.6, z]); fix.tube([x, t - 0.55, z], [x, t, z], 0.02, 5).cyl(x, t - 0.2, z, 0.03, 0.12, 8, 0.08);
  }
  await tick(); overhead(fix);
  const roof = add(fix, 'mat')!; await tick();
  trusses(fixFar, true); overhead(fixFar, true);
  const roofFar = add(fixFar, 'far')!; roofFar.visible = false; await tick();

  // Chunks per aisle and slice: full detail nearby, a thinned copy beyond, stand-ins far off.
  interface Chunk { x: number; z: number; tiers: THREE.Object3D[][] }
  const chunks: Chunk[] = [], N = 6, LEN = (Z1 - Z0) / N;
  const scale = clamp(ctx.quality.distanceScale / 0.85, 0.75, 1.5);
  const lod = { near: 9 * scale, mid: 26 * scale };
  for (const [ai, a] of AISLES.entries()) {
    const signsB = new Batch();
    for (let c = 0; c < N; c++) {
      const z0 = Z0 + c * LEN, z1 = z0 + LEN;
      const b = new SoftBatch(), m = new SoftBatch(0.16), g = new Batch(), gl = new Batch(), lo = new Batch(), sink = new Batch();
      const mine = (x: number, z: number) => (c === 0 || z >= z0) && (c === N - 1 || z < z1) && x > a.x0 - 1 && x < a.x1 + 1;
      for (const s of stalls) if (mine(s.x, s.z)) {
        const S = signs.get(s.n)!;
        stall(b, signsB, gl, s, S, g); await tick();
        recordFeet(false); stall(m, sink, sink, s, S); recordFeet(true);
        if (s.open) { shutter(b, s, 0); shutter(m, s, 1); }
        stallProxy(lo, s); await tick();
      }
      const r0 = new Rng(99 + c + ai * 7), r1 = new Rng(99 + c + ai * 7);
      for (const t of tables) if (mine(t.x, t.z)) {
        table(b, g, t, r0);
        recordFeet(false); table(m, sink, t, r1); recordFeet(true);
        lo.use(pl(t.color, 0.5)).lathe(t.x, 0.7, t.z, [[t.r, 0], [t.r, 0.06], [0, 0.06]], 8);
        lo.use(pl(0x26272a)).lathe(t.x, 0, t.z, [[0.07, 0], [0.07, 0.7]], 4);
        lo.use(pl(a.stool, 0.5)); for (const [x, z] of t.seats) lo.lathe(x, 0.42, z, [[0.17, 0], [0.17, 0.04], [0, 0.04]], 5);
        await tick();
      }
      const keep = (...l: (THREE.Mesh | null)[]) => l.filter((o): o is THREE.Mesh => !!o);
      const both = (q: Batch, k: Kind) => { if (!q.count) return []; const [rest, p] = photoed(q.build(lightAt)); return [rest && mesh(rest, k), p]; };
      const tiers = [keep(...both(b, 'mat'), add(g, 'sign'), add(gl, 'glass'))]; await tick();
      tiers.push(keep(...both(m, 'mat'))); await tick();
      tiers.push(keep(...both(lo, 'far')));
      chunks.push({ x: (a.x0 + a.x1) / 2, z: (z0 + z1) / 2, tiers });
    }
    add(signsB, 'sign'); await tick();
  }
  const light = await bakeLight(feet, rich ? 16 : 12, signal); resetFeet();
  usePhotos(null);
  const shade = makeShading(texture, light, rich, photos?.tex ?? null);
  root.userData.shading = shade.k; root.userData.grade = shade.g; root.userData.gain = shade.e; root.userData.lod = lod;
  root.userData.stats = () => {
    let tris = 0, draws = 0, total = 0;
    for (const o of root.children as THREE.Mesh[]) { const n = o.geometry.index!.count / 3; total += n; if (o.visible) { tris += n; draws++; } }
    return { tris, draws, total };
  };
  for (const [m, k] of pending) m.material = shade[k];
  const fm = fans(shade.mat, fanList.length); geos.push(fm.geometry); fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.frustumCulled = false; root.add(fm);

  // Collision.
  const grid = new Grid();
  for (const s of stalls) grid.box(s.x + s.face * (s.open ? 0.4 : 0.1), s.z - s.w / 2, s.x - s.face * s.d, s.z + s.w / 2);
  for (const [z0, z1] of WALLS) grid.box(20.1, z0, 20.35, z1);
  for (const [x, z] of [...columns, ...gablePosts()]) grid.post(x, z, 0.25);
  for (const [x, z] of PORCH_COLS) grid.post(x, z, 0.5);
  grid.box(PORCH.x0, PORCH.z0 + 1.6, -3.8, PORCH.z1); grid.box(1.8, PORCH.z0 + 1.6, PORCH.x1, PORCH.z1);
  grid.box(TOILET.x0, TOILET.z0, TOILET.x1, TOILET.z1); grid.box(TOILET.x1, -31.35, TOILET.x1 + 0.5, -29.75);
  grid.box(SHRINE.x0, SHRINE.z0, SHRINE.x1, SHRINE.z1);
  for (const [x, z] of RACKS) grid.box(x - 1.05, z - 0.3, x + 1.05, z + 0.3);
  for (const [x, z] of TROLLEYS) grid.post(x, z, 0.35);
  for (const t of tables) { grid.post(t.x, t.z, t.r * 0.9); for (const [x, z] of t.seats) grid.post(x, z, 0.13); }
  const height = (x: number, z: number) => {
    const o = outside(x, z);
    return o === 0 ? 0 : Math.min(0, drop(x, z)) * Math.min(1, o / APRON);
  };
  const ring = outline(APRON + 0.3);
  const L = { x: 0, y: 0, z: 0 };
  const inside = (p: Vec3) => { frame.toLocal(p, L); return Math.abs(L.x) < 20.5 && L.z > Z0 - 0.5 && L.z < Z1 + 0.5 && L.y > -2 && L.y < 6; };
  const space = localSpace(frame, ring, grid, height, { minY: y - 3, maxY: y + 7, exclusive: true, noKart: true, maxSpeed: 3.6, maxDrop: 0.4, indoor: (p) => (inside(p) ? 0.6 : 0), exitAt: (p) => {
      const l = frame.toLocal(p, { x: 0, y: 0, z: 0 });
      const [x, z] = l.z < -22 ? [-1, -50] : l.z > 30 ? [-1, 50] : [-27, clamp(l.z, -30, 38)];
      return { pos: W(x, drop(x, z), z), heading: SITE.heading };
    } });

  const sheds = addShelter(([[-21, Z0], [21, Z0], [21, Z1], [-21, Z1]] as const).map(([x, z]) => { const w = W(x, 0, z); return [w.x, w.z] as [number, number]; }), y + 6);
  const lamps: Parameters<typeof addLights>[0] = [];
  for (const a of AISLES) for (let z = -28; z < 40; z += 12) lamps.push({ position: W((a.x0 + a.x1) / 2, 3, z), preset: 'interior', mode: 'always', intensity: 6, range: 10, ownerBaked: true });
  const offLamps = addLights(lamps);
  const offFix = addIndoorFixtures([
    ...downlights.map((l) => ({ position: W(l.x, LAMP_Y, l.z), color: 0xfff0dc, strength: 0.8 * l.k, range: 6, focus: 0.7 })),
    ...stalls.filter((s) => s.open).map((s) => ({ position: W(s.x + s.face * 0.3, 2.2, s.z - 1), to: W(s.x + s.face * 0.3, 2.2, s.z + 1), color: 0xf0f4ff, strength: 0.7, range: 5, focus: 0.3 })),
  ]);
  const look = addIndoorSpace({ kind: 'hawker', contains: (p) => inside(p), priority: 1, look: { saturation: 1.08, tame: 0.2, glow: 0.9, lift: 0.5, sky: 0.8, range: [-1.5, 2.4] } });
  root.userData.look = look.look;

  // People.
  const rng = new Rng(2024), diners: CrowdSpot[] = [];
  for (const t of tables) for (const k of seating.get(t)!) {
    const [x, z] = t.seats[k];
    diners.push({ pos: W(x, 0, z), heading: SITE.heading + headingFrom(t.x - x, t.z - z) + rng.range(-0.15, 0.15), pose: rng.next() < 0.85 ? 'eat' : 'sitphone', seatHeight: 0.46 });
  }
  // Staff and queues arrive and leave with the stalls that share their hours.
  const crews = new Map<string, { from: number; to: number; spots: CrowdSpot[] }>();
  for (const s of stalls) {
    if (!s.open) continue;
    const from = Math.max(7, opensAt(s)), to = shiftOf(s), id = `${to}-${from}`, crew = crews.get(id)?.spots ?? []; crews.set(id, { from, to, spots: crew });
    const out = SITE.heading + headingFrom(s.face, 0);
    crew.push({ pos: W(s.x - s.face * 1.5, 0, s.z + rng.range(-0.4, 0.4)), heading: out, pose: 'work', pinned: true });
    const q = [10, 11, 5, 7, 77].includes(s.n) ? 6 : s.n === 54 ? 3 : hash(s.n + 0.5) < 0.35 ? 1 + Math.floor(hash(s.n + 2.5) * 2) : 0;
    const dir = s.n !== 54 && stalls.some((o) => o.row === s.row && o.open && Math.abs(o.z - (s.z - s.w)) < 0.1) ? -1 : 1;
    for (let i = 0; i < q; i++) {
      const z = s.z + dir * i * 0.75;
      if (!stalls.some((o) => o.row === s.row && o.open && Math.abs(o.z - z) < o.w / 2)) break;
      crew.push({ pos: W(s.x + s.face * (0.95 + (i ? rng.range(0, 0.15) : 0)), 0, z), heading: (i === 0 ? out + Math.PI : SITE.heading + (dir > 0 ? 0 : Math.PI)) + rng.range(-0.25, 0.25), pose: 'queue', style: 'mixed' });
    }
  }
  const cl = { indoor: 0.2, skyVis: 0.35, irradiance: [0.8, 0.72, 0.62] as [number, number, number] };
  const occ = (h: number) => (h < 6.5 || h > 22.5 ? 0.08 : h > 11.5 && h < 14 ? 1 : h > 18 && h < 20.5 ? 0.75 : 0.6);
  const mtx = new THREE.Matrix4();
  let hour = -1;
  const now = () => ctx.env.timeOfDay;
  const sync = () => {
    const h = Math.floor(now() * 4) / 4;
    if (h === hour) return;
    hour = h;
    shade.setOpen((s: Stall) => trading(s, h), stalls);
    const night = clamp((h - 18.5) / 1.5, 0, 1) || (h < 7 ? 1 : 0);
    shade.e.x = dayGain + (nightGain - dayGain) * night;
    look.look.bias = -0.35 * night;
    look.look.sky = 0.8 * (1 - night);
  };
  const dayGain = shade.e.x, nightGain = 1.0;
  sync();

  return {
    object: root, spaces: [space], contains: inside,
    crowds: [
      { group: { id: 'interiors:maxwell-diners', owner: 'interiors', count: diners.length, style: 'hawker', indoor: true, spots: diners, seed: 3, radius: 90, lighting: cl }, occupancy: occ },
      ...[...crews].map(([id, { from, to, spots }]) => {
        const staff = spots.filter((p) => p.pinned).length;
        return { group: { id: `interiors:maxwell-crew-${id}`, owner: 'interiors', count: spots.length, style: 'hawker', indoor: true, spots, seed: 5 + to + from, radius: 80, lighting: { indoor: 0.4, skyVis: 0.3, irradiance: [1.1, 1.08, 1.05] as [number, number, number] } },
          occupancy: (h: number) => (h >= to || h < from ? 0 : Math.max(staff / spots.length, occ(h))) };
      }),
      { group: { id: 'interiors:maxwell-walk', owner: 'interiors', count: 50, style: 'mixed', indoor: true, spots: [], seed: 7, radius: 90, lighting: cl,
        paths: AISLES.flatMap((a) => a.walk.map((x) => ({ points: [W(x, 0, -32), W(x, 0, 39.5)], width: 0.9, both: true, speed: 1.0 }))) }, occupancy: occ },
    ],
    interactions: (ex) => stalls.filter((s) => s.open).map((s) => {
      let served = 0;
      return {
        id: `maxwell:${s.n}`, pos: W(s.x + s.face * 0.5, 0, s.z), radius: 1.3, label: `Order at ${s.en || s.zh}`, priority: -0.5,
        enabled: () => trading(s, now()),
        activate: () => { const list = menuOf(s), i = served++ % list.length, m = list[i]; ex.notify(`${m[1]} (${m[0]}) · $${priceOf(s, i).toFixed(2)} · ${s.en || s.zh}`); },
      };
    }),
    update(f) {
      sync();
      frame.toLocal(ctx.camera.position, L);
      const out = outside(L.x, L.z);
      // From the street only the nearest stretch keeps any detail.
      const near = out > 1.5 ? 0 : lod.near, mid = out > 1.5 ? Math.max(0, 10 - out) : lod.mid;
      for (const c of chunks) {
        const d = Math.hypot(Math.max(0, Math.abs(c.x - L.x) - 4.5), Math.max(0, Math.abs(c.z - L.z) - LEN / 2));
        const tier = d < near ? 0 : d < mid ? 1 : 2;
        for (let i = 0; i < 3; i++) for (const m of c.tiers[i]) m.visible = i === tier;
      }
      const away = out > 6;
      roof.visible = fm.visible = !away; roofFar.visible = away;
      if (away) return;
      fanList.forEach(([x, fy, z], i) => fm.setMatrixAt(i, mtx.makeRotationY(f.time * 11 + i * 1.7).setPosition(x, fy, z)));
      fm.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      sheds(); offLamps(); offFix(); look.release(); fm.dispose();
      geos.forEach((g) => g.dispose());
      for (const m of [shade.mat, shade.floor, shade.far, shade.outer, shade.sign, shade.photo, glassMat]) m.dispose();
      photos?.tex.dispose();
      texture.dispose(); light.dispose();
    },
  };
}
