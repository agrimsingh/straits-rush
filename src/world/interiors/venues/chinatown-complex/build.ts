import { fetchAssetUrl } from '../../../../core/assets-io';
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { addLights, addShelter, env } from '../../../../render/lighting/shared';
import type { BuildingIndex } from '../../../buildings/api';
import { yieldFrame } from '../../kit/atlas';
import { Batch, PAT } from '../../kit/batch';
import type { VenueInstance } from '../../types';
import { Colliders, inside, makeSpace, shellColliders } from './collide';
import { crowds, partTime, serving, shift, trading } from './crowd';
import { dress, market, stall, stallProxy, table } from './dress';
import { fallbackFront, fitFront, type Front } from './front';
import { bake, C, S, sized, type Ctx } from './geo';
import * as L from './layout';
import { CP } from './patterns';
import { usePhotos, type Photos } from './photo';
import { makeShading, planMap, type Blob } from './shade';
import { lid, lower, shell } from './shell';
import { makeSigns, type Food, type Own, type Signs } from './signs';
import { vistaMesh, type Opening } from './vista';
import { BUILDING, lx, lz, SITE, VENUE_ID, world, wx, wz } from './site';

interface Chunk { x: number; z: number; c: Ctx; low: Batch }

export function* generate(sg: Signs, detail: number, drop: number, F: Front = fallbackFront(), photos: Photos | null = null) {
  usePhotos(photos);
  const col = new Colliders(), blobs: Blob[] = [], fans: Ctx['fans'] = [];
  shellColliders(col, F);
  const mk = (n: number): Ctx => ({ b: sized(n), g: new Batch(), gl: new Batch(), d: new Batch(), m: new Batch(), col, blobs, sg, detail, fans });
  const main = mk(60000), low = mk(30000), cap = new Batch(), views: Opening[] = []; main.views = views; yield;
  yield* lower(low, drop, F); yield;
  lid(cap);
  yield* market(low, F); yield;
  yield* shell(main); yield;
  yield* dress(main); yield;
  // One chunk per run of stalls and the seating in front of it.
  const zones: [number, number, (x: number, z: number) => boolean][] = [
    [14, 7, (x, z) => x > 6 && z < 13.4], [14, 19.6, (x, z) => x > 6 && z >= 13.4 && z < 25.8], [14, 31, (x, z) => x > 6 && z >= 25.8],
    [-5, 10, (x, z) => x <= 6 && z < 19], [-4, 27, (x, z) => x <= 6 && z >= 19],
  ];
  const chunks: Chunk[] = [], r = new L.Rng(12), night = new Batch(), shifts = new Map<string, { s: L.Stall; b: Batch }>();
  for (const [x, z, has] of zones) {
    const c = mk(40000), low = new Batch(); yield;
    for (const s of L.stalls) if (has(s.x, s.z)) {
      yield* stall(c, s); stallProxy(low, s);
      if (partTime(s) && !shifts.has(shift(s))) shifts.set(shift(s), { s, b: new Batch() });
      const sh = shifts.get(shift(s))?.b ?? night;
      if (s.open) sh.at(s.x, L.L2, s.z, s.rot, () => sh.use(S(0x9c9a94, 0.5, PAT.shutter, 0.3)).box(-s.w / 2 + 0.1, 0, 0.3, s.w / 2 - 0.1, 2.4, 0.34, 'yY'));
      yield;
    }
    for (const t of L.tables) if (has(t.x, t.z)) {
      table(c, t, r);
      low.use(S(t.color, 0.5)).box(t.x - t.hw, L.L2 + 0.7, t.z - t.hd, t.x + t.hw, L.L2 + 0.76, t.z + t.hd);
      low.use(C.iron).cube(t.x, L.L2, t.z, 0.1, 0.7, 0.1, 'yY');
      yield;
    }
    chunks.push({ x, z, c, low });
  }
  usePhotos(null);
  return { views, col, blobs, fans, main, low, cap, chunks, night, shifts: [...shifts.values()] };
}

async function loadFood(ctx: WorldContext): Promise<Food | null> {
  try {
    const r = await fetchAssetUrl(ctx.assets.url('interiors/maxwell/dishes.webp'));
    if (!r.ok || !(r.headers.get('content-type') ?? 'image').includes('image')) return null;
    const im = await createImageBitmap(await r.blob());
    // Keep the sheet in CPU memory so drawing from it never touches the GPU.
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    c.getContext('2d', { willReadFrequently: true })!.drawImage(im, 0, 0); im.close();
    return c;
  } catch { return null; }
}

/** Baked photographs (bake/bake.py). Without them, or with `ccphoto=0`, the procedural fittings are built. */
async function loadPhotos(aniso: number): Promise<{ meta: Photos; tex: THREE.Texture } | null> {
  if (new URLSearchParams(location.search).get('ccphoto') === '0') return null;
  try {
    const dir = `interiors/${VENUE_ID}/`, meta = (await assetIO.tryJson(dir + 'photo.json')) as Photos | null;
    // Sheets baked before the split props lack pieces this build needs.
    if (!meta?.chang0) return null;
    const bmp = await createImageBitmap(new Blob([await assetIO.read(dir + 'photo.webp')], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    const tex = new THREE.Texture(bmp);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; tex.needsUpdate = true;
    return { meta, tex };
  } catch (e) { console.warn(`[${VENUE_ID}] photographs unavailable`, e); return null; }
}

/** Copies the dish pictures off the sheet for the menu boards. */
function* boardDishes(meta: Photos, tex: THREE.Texture): Generator<void, Own> {
  const im = tex.image as ImageBitmap, out: Own = new Map(), n = 96;
  for (const k in meta) {
    if (!k.startsWith('dish')) continue;
    const r = meta[k].r, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    // The sheet is stored upside down.
    g.translate(0, n); g.scale(1, -1);
    g.drawImage(im, r[0] * im.width, r[1] * im.height, (r[2] - r[0]) * im.width, (r[3] - r[1]) * im.height, 0, 0, n, n);
    out.set(+k.slice(4), c); yield;
  }
  return out;
}

const STEP = 0.4, NSTEPS = Math.floor(L.ELEN / STEP);
function steps(mat: THREE.Material) {
  const b = new Batch(), w = L.ESC.lane / 2 - 0.01;
  b.use(S(0x3a3c3e, 0.5, CP.grate, 0.5)).box(-w, -0.26, -STEP / 2, w, 0, STEP / 2, 'xXy');
  b.use(S(0x8a7a40, 0.6)).box(-w, -0.01, -STEP / 2 - 0.003, w, 0.003, -STEP / 2 + 0.02, 'y').box(-w, -0.01, STEP / 2 - 0.02, w, 0.003, STEP / 2 + 0.003, 'y');
  const m = new THREE.InstancedMesh(b.build((_p, _n, o) => { o[0] = 0; }), mat, NSTEPS * L.LANES.length);
  m.frustumCulled = false;
  return m;
}
function moveSteps(m: THREE.InstancedMesh, t: number) {
  const a = m.instanceMatrix.array as Float32Array, ph = (t * L.ESC.speed) % STEP;
  let i = 0;
  for (const l of L.LANES) for (let j = 0; j < NSTEPS; j++, i++) {
    const z = L.ESC.z0 + (L.ELEN - NSTEPS * STEP) / 2 + STEP / 2 + j * STEP + (l.up ? ph : STEP - ph) - STEP / 2;
    a[i * 16 + 12] = l.x; a[i * 16 + 13] = L.escY(z) + 0.01; a[i * 16 + 14] = z;
  }
}

function fanBlades(mat: THREE.Material, n: number) {
  const b = new Batch();
  // Narrow grey blades read as a blur while the fan turns.
  b.use(S(0x6a6e74, 0.6));
  for (let i = 0; i < 3; i++) b.push(0, 0.01, 0, (i * Math.PI * 2) / 3, 0.3).box(0.06, -0.004, -0.045, 0.34, 0.004, 0.045).pop();
  const m = new THREE.InstancedMesh(b.build((_p, _n, o) => { o[0] = 0; }), mat, n);
  m.frustumCulled = false;
  return m;
}

export async function build(ctx: WorldContext, floor: number, signal: AbortSignal): Promise<VenueInstance> {
  const t0 = performance.now(), q = ctx.quality;
  const index = (ctx.services.get<BuildingIndex>('buildings') ?? ctx.world.services?.get('buildings')) as BuildingIndex | undefined;
  const fitted = index ? fitFront(index.frontages(BUILDING)) : null, F = fitted ?? fallbackFront(), base = fitted ? F.bay.floorY : floor;
  if (index && !fitted) console.warn(`[${VENUE_ID}] no frontage of ${BUILDING} fits the entrance`);
  let slice = t0, worst = 0;
  const pause = async () => { await yieldFrame(); signal.throwIfAborted(); slice = performance.now(); };
  async function drive<T>(g: Generator<void, T>): Promise<T> {
    for (;;) {
      const t = performance.now(), r = g.next(), now = performance.now();
      worst = Math.max(worst, now - t);
      if (r.done) return r.value;
      if (now - slice > 4) await pause();
    }
  }
  const [food, photos] = await Promise.all([loadFood(ctx), loadPhotos(Math.min(8, q.anisotropy))]);
  await pause();
  const sg = await drive(makeSigns(food, q.level ? 1 : 0.5, photos ? await drive(boardDishes(photos.meta, photos.tex)) : null));
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const G = await drive(generate(sg, q.level, Math.min(0, ground(wx(F.cx, F.z - 1.4), wz(F.cx, F.z - 1.4)) - base), F, photos?.meta ?? null));
  const plan = await drive(planMap(G.blobs));
  await pause();
  const atlas = sg.atlas?.texture(Math.min(8, q.anisotropy)) ?? null;
  const { mat, sign, k, day } = makeShading(atlas, plan, q.level > 1, F, photos?.tex ?? null);
  const glass = new THREE.MeshStandardMaterial({ color: 0x8899aa, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });

  const root = new THREE.Group();
  root.name = 'interior:' + VENUE_ID;
  root.position.set(SITE.x, base, SITE.z); root.rotation.y = SITE.heading;
  root.userData.perfLayer = 'interiors'; root.userData.reflection = false; root.userData.shading = k;
  const geos: THREE.BufferGeometry[] = [];
  const add = async (b: Batch, m: THREE.Material, name: string) => {
    if (!b.count) return null;
    const g = await drive(bake(b)); geos.push(g);
    const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.matrixAutoUpdate = false; mesh.userData.noReflection = true;
    root.add(mesh);
    return mesh;
  };
  const some = (l: (THREE.Mesh | null)[]) => l.filter((m): m is THREE.Mesh => !!m);
  await add(G.low.b, mat, 'ground'); await add(G.low.g, sign, 'ground-signs');
  const cap = await add(G.cap, mat, 'lid'), goods = await add(G.low.d, mat, 'market');
  const inner = some([await add(G.main.b, mat, 'shell'), await add(G.main.g, sign, 'signs'), await add(G.main.d, mat, 'detail')]);
  const vistas = photos && G.views.length ? vistaMesh(G.views, photos.tex, photos.meta.rowRed.r, photos.meta.rowGreen.r, k) : null;
  if (vistas) { root.add(vistas); inner.push(vistas); }
  const chunks: { x: number; z: number; full: THREE.Mesh[]; meals: THREE.Mesh[]; near: THREE.Mesh[]; low: THREE.Mesh | null }[] = [];
  for (const ch of G.chunks) chunks.push({ x: ch.x, z: ch.z, full: some([await add(ch.c.b, mat, 'stalls'), await add(ch.c.g, sign, 'stall-signs')]), meals: some([await add(ch.c.d, mat, 'meals'), await add(ch.c.m, sign, 'meal-food')]), near: some([await add(ch.c.gl, glass, 'glass')]), low: await add(ch.low, mat, 'stalls-far') });
  const shutters = await add(G.night, mat, 'shutters');
  const shifts: [L.Stall, THREE.Mesh | null][] = [];
  for (const { s, b } of G.shifts) shifts.push([s, await add(b, mat, 'shift-shutters')]);
  const st = steps(mat), fm = fanBlades(mat, G.fans.length);
  root.add(st, fm);
  const mounts = G.fans.map((f) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.85, f.ry, 0, 'YXZ')).setPosition(f.x, f.y, f.z));
  const spin = new THREE.Matrix4(), tmp = new THREE.Matrix4();

  const reach = q.level > 1 ? 40 : q.level ? 30 : 18;
  const update = () => {
    const p = ctx.camera.position, x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
    const within = inside(x, y, z, F.z), dist = Math.hypot(x - F.cx, Math.min(0, z - F.z));
    root.visible = within || dist < 70;
    if (!root.visible) return;
    const open = trading(ctx.env.timeOfDay);
    const e = Math.max(1, env.baseExposure);
    const sky = env.skyColor, lum = Math.max(1e-3, sky.r * 0.3 + sky.g * 0.5 + sky.b * 0.2);
    const tint = (v: number) => 1 + (THREE.MathUtils.clamp(v / lum, 0.6, 1.5) - 1) * 0.5;
    day.set(tint(sky.r), tint(sky.g), tint(sky.b));
    // Seen from the street the eye is adapted to daylight or night; hold the interior near its indoor look.
    k.set(open ? 1 : 0.6, (1 - env.night) * THREE.MathUtils.clamp(0.6 + lum, 0.6, 1), THREE.MathUtils.lerp(Math.min(1.3, 1.5 / e) * (1 + 0.6 * env.night), 1, THREE.MathUtils.clamp(env.indoor, 0, 1)), open ? 1 : 0.12);
    // From the street only the ground floor and a blank lid over the well are drawn.
    for (const c of chunks) {
      const d = Math.hypot(Math.max(0, Math.abs(c.x - x) - 7), Math.max(0, Math.abs(c.z - z) - 4));
      const full = within && d < reach;
      for (const m of c.full) m.visible = full;
      for (const m of c.meals) m.visible = full && open;
      for (const m of c.near) m.visible = full && d < reach * 0.5;
      if (c.low) c.low.visible = within && !full;
    }
    for (const m of inner) m.visible = within;
    if (cap) cap.visible = !within;
    if (goods) goods.visible = within || dist < 5;
    if (shutters) shutters.visible = within && !open;
    for (const [s, m] of shifts) if (m) m.visible = within && !serving(s, ctx.env.timeOfDay);
    st.visible = within || dist < 12; fm.visible = within;
    if (st.visible) { moveSteps(st, env.time); st.instanceMatrix.needsUpdate = true; }
    if (within) { spin.makeRotationY(env.time * 14); mounts.forEach((m, i) => fm.setMatrixAt(i, tmp.multiplyMatrices(m, spin))); fm.instanceMatrix.needsUpdate = true; }
  };
  update();
  root.updateMatrixWorld(true);

  // Open the doorway in the podium only while the interior stands behind it.
  const opened = fitted && index!.setFrontageOpen(F.bay.id!, 'full') ? F.bay.id : null;
  // City rooms that would stand in the market give way to shallow eateries of our own.
  const cleared = opened ? F.clear.filter((id) => index!.setFrontageOpen(id, 'door', { hideCollider: 'opening' })) : [];
  const H = L.HALL;
  const offShelter = addShelter(([[H.x0, Math.min(0, F.z)], [H.x1, Math.min(0, F.z)], [H.x1, H.z1], [H.x0, H.z1]] as const).map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]), base + L.ROOF + 0.5);
  const offLamps = addLights([{ position: world(F.cx, 2.6, F.z + 1.5, base), preset: 'interior', mode: 'always', intensity: 5, range: 6 }]);

  let tris = 0; for (const g of geos) tris += g.index!.count / 3;
  const buildMs = performance.now() - t0;
  root.userData.stats = () => ({ tris, meshes: root.children.length, buildMs, worstSlice: worst, opened, cleared, door: F.cx, photos: !!photos });

  return {
    object: root,
    spaces: [makeSpace(G.col, base, ground, F)],
    crowds: crowds(base, F),
    contains: (p) => inside(lx(p.x, p.z), p.y - base, lz(p.x, p.z), F.z),
    interactions: (ex) => L.stalls.filter((s) => s.open).map((s) => {
      let n = 0;
      return {
        id: `${VENUE_ID}:${s.unit}`, pos: world(s.x + s.fx * 0.6, L.L2, s.z + s.fz * 0.6, base), radius: 1.4, heightTolerance: 1.5, priority: -0.5,
        label: `Order at ${s.en}`, enabled: () => serving(s, ctx.env.timeOfDay),
        activate: () => { const [zh, en, price] = s.menu[n++ % s.menu.length]; ex.notify(`${en} (${zh}) · $${price.toFixed(2)} · ${s.en}`); },
      };
    }),
    update,
    dispose() {
      if (opened) index!.setFrontageOpen(opened, 'closed');
      for (const id of cleared) index!.setFrontageOpen(id, 'closed');
      offShelter(); offLamps();
      for (const m of [st, fm]) { m.geometry.dispose(); m.dispose(); }
      for (const g of geos) g.dispose();
      if (vistas) { vistas.geometry.dispose(); (vistas.material as THREE.Material).dispose(); }
      photos?.tex.dispose();
      mat.dispose(); sign.dispose(); glass.dispose(); plan.dispose(); atlas?.dispose();
      root.clear();
    },
  };
}
