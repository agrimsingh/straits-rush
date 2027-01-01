/** Preview of the kit on the crowd stage, driven by the same poses as the instanced figures it replaces. */
import * as THREE from 'three';
import { assetImageUrl, fetchAssetUrl } from '../../core/assets-io';
import type { ModuleInstance, WorldContext } from '../../core/world-types';
import { decodeMesh, HELPER_PARENT, pickLod, TINT, type CharacterDef, type CharacterSet, type CharMesh, type LodName, type TintName } from '../shared/format';
import { CLIP, CLIPS, CrowdBuffer, FLAG, isLocomotion, type CrowdRenderFrame } from '../../world/crowds/shared/contract';
import { clipFor, clipRows, gaitFor, gaitRows, sampleBone } from '../../world/crowds/people/anim';
import { bakeAnim } from '../../world/crowds/people/clips';
import { hash32, makeLook, type Look } from '../../world/crowds/people/looks';
import { P } from '../../world/crowds/people/parts';
import type { PeopleRenderer } from '../../world/crowds/people/renderer';
import { NB } from '../../world/crowds/people/rig';
import { buildStage } from '../../world/crowds/people/stage';

type Cam = [number, number, number, number, number, number, number];
interface Place { who: number; x?: number; z?: number; turn?: number; clip?: string; slot?: number; u?: number; speed?: number; lod?: LodName }
interface Fig { p: Place; def: CharacterDef; look: Look; seed: number; style: number; body: number; clip: number; obj?: THREE.Group; bones?: THREE.Bone[]; seat?: THREE.Mesh; x: number; z: number; travel: number; time: number }

const TINTS = Object.keys(TINT) as (keyof typeof TINT)[];
const ROOT = '/__cursor/assets/characters/kit/';

/** Instanced counterpart for each kit character, so comparisons show like for like. */
function counterpart(d: CharacterDef, k: number) {
  const body = d.age === 'senior' ? 1 : d.age === 'child' ? 2 : 0;
  const outfit = d.outfits[0];
  const style = outfit === 'office' ? 2 : outfit === 'senior' ? 10 : outfit === 'modest' ? 1 : 0;
  const scarf = d.tags?.includes('scarf') ?? false;
  const long = d.tags?.includes('longhair') ?? false;
  let s = hash32(k * 7919 + 11);
  for (let i = 0; i < 40000; i++, s = hash32(s + 1)) {
    const l = makeLook(s, style, body);
    if (l.female !== (d.sex === 'f') || l.group !== d.group || l.outfit !== outfit || l.carry) continue;
    if (!!(l.mask & (1 << P.scarf)) !== scarf || l.mask & ((1 << P.pack) | (1 << P.tote) | (1 << P.crown) | (1 << P.glasses))) continue;
    if (long && l.hairLen < 0.6) continue;
    if (Math.abs(l.gaze) > 0.15 || Math.abs(l.scale - (l.female ? 0.95 : 1)) > 0.03) continue;
    if ((d.build ?? 0) > 0.6 && l.girth < 0.6) continue;
    if (outfit === 'office' && !l.female && l.sleeve < 0.9) continue;
    if (outfit !== 'office' && !scarf && (l.sleeve > 0.4 || (l.legs < 0.9 && !l.female))) continue;
    return { seed: s, style, body, look: l };
  }
  return { seed: s, style, body, look: makeLook(s, style, body) };
}

export async function buildPreview(ctx: WorldContext, args: URLSearchParams): Promise<ModuleInstance> {
  args.set('layout', 'poses1');
  const stage = await buildStage(ctx, args);
  const api = (window as any).__crowdPeople;
  const crowd = api.crowd as PeopleRenderer;
  const root = stage.object;
  const st = root.children[1]!;
  const before = args.get('before') === '1';
  const set: CharacterSet = await (await fetchAssetUrl(ROOT + 'set.json')).json();
  const bank = bakeAnim();
  const texLoader = new THREE.TextureLoader();
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const load = async (f: string, srgb: boolean) => {
    const t = await texLoader.loadAsync(await assetImageUrl(ROOT + f));
    t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  if (!before) await Promise.all(Object.entries(set.textures).map(async ([k, t]) => {
    const [map, normalMap, orm] = await Promise.all([load(t.albedo, true), t.normal ? load(t.normal, false) : null, t.orm ? load(t.orm, false) : null]);
    mats.set(k, new THREE.MeshStandardMaterial({
      map, normalMap, normalScale: new THREE.Vector2(1, -1), aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: orm ? 1 : 0,
      vertexColors: true, alphaTest: t.alphaTest ?? 0, side: t.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    }));
  }));
  const meshes = new Map<string, Promise<CharMesh>>();
  const mesh = (f: string) => { let m = meshes.get(f); if (!m) meshes.set(f, m = fetchAssetUrl(ROOT + f).then((r) => r.arrayBuffer()).then(decodeMesh)); return m; };
  const parts = new Map(set.parts.map((p) => [p.id, p]));
  const group = new THREE.Group(); st.add(group);
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x8a6a4c, roughness: 0.8 });

  async function figure(def: CharacterDef, lod: LodName) {
    const obj = new THREE.Group();
    const bones = Array.from({ length: NB }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; obj.add(b); return b; });
    const skel = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    for (const id of def.parts) {
      const part = parts.get(id)!, l = pickLod(part, lod)!, m = await mesh(l.mesh);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(m.normal, 4), 3, 0, true));
      g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from(m.joints, (j) => (j < NB ? j : HELPER_PARENT[j - 22] ?? 0)), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(m.weights, 4, true));
      const tint = TINTS.map((n) => {
        const a = part.tintBase?.[n as TintName], b = def.colors?.[n as TintName];
        if (!a || !b) return new THREE.Color(1, 1, 1);
        const A = new THREE.Color(a), B = new THREE.Color(b);
        return new THREE.Color(B.r / A.r, B.g / A.g, B.b / A.b);
      });
      const col = new Float32Array(m.count * 3);
      for (let i = 0; i < m.count; i++) tint[m.info[i * 4 + 1]!]!.toArray(col, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(m.index, 1));
      const sm = new THREE.SkinnedMesh(g, mats.get(l.tex)!);
      sm.bind(skel, new THREE.Matrix4()); sm.frustumCulled = false; sm.castShadow = sm.receiveShadow = true;
      obj.add(sm);
    }
    return { obj, bones };
  }

  const buf = new CrowdBuffer(256);
  let figs: Fig[] = [];
  const update = crowd.update.bind(crowd);
  const rows = new Float32Array(4), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const yaw = st.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cache = new Map<number, ReturnType<typeof counterpart>>();
  crowd.update = (_b: CrowdBuffer, f: CrowdRenderFrame) => {
    figs.forEach((F, i) => {
      const sp = F.p.speed ?? 0, h = Math.PI + (F.p.turn ?? 0);
      F.travel += sp * f.dt; F.time += f.dt;
      F.x -= Math.sin(h) * sp * f.dt; F.z -= Math.cos(h) * sp * f.dt;
      buf.x[i] = F.x * cy + F.z * sy; buf.z[i] = -F.x * sy + F.z * cy; buf.y[i] = st.position.y; buf.heading[i] = h + yaw;
      buf.travel[i] = F.travel; buf.clipTime[i] = F.time; buf.speed[i] = isLocomotion(F.clip) ? sp || 1.3 : 0;
    });
    update(buf, f);
    if (before) return;
    crowd.object.visible = false;
    figs.forEach((F, i) => {
      const tr = crowd.debug.trackOf(buf.uid[i]!) as any;
      if (tr) tr.slot = F.p.slot ?? 0;
      let dy = 0;
      if (isLocomotion(F.clip)) gaitRows(bank, gaitFor(F.clip, F.look), tr?.phase ?? 0, (tr?.L ?? 1.3) / F.look.scale, rows, 0);
      else dy = clipRows(clipFor(bank, CLIPS[F.clip]!, F.clip, F.look, 0, 0, F.p.slot ?? 0), F.time, F.look, 0.45 / F.look.scale, rows, 0);
      F.bones!.forEach((b, k) => {
        const a = sampleBone(bank, rows, k, bank.quats), t = sampleBone(bank, rows, k);
        b.matrix.compose(v.set(t[0]!, t[1]! + dy, t[2]!), q.set(a[0]!, a[1]!, a[2]!, a[3]!).normalize(), one);
        b.matrixWorldNeedsUpdate = true;
      });
      F.obj!.position.set(F.x, 0, F.z);
    });
  };

  let uid = 100;
  const show = async (list: Place[], cam: Cam) => {
    for (const F of figs) { if (F.obj) { group.remove(F.obj); F.obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); } if (F.seat) group.remove(F.seat); }
    figs = []; buf.count = 0;
    const next: Fig[] = [];
    for (const p of list) {
      const def = set.characters[p.who % set.characters.length]!;
      let c = cache.get(p.who); if (!c) cache.set(p.who, c = counterpart(def, p.who));
      const clip = (CLIP as Record<string, number>)[p.clip ?? 'stand']!;
      const info = isLocomotion(clip) ? null : clipFor(bank, CLIPS[clip]!, clip, c.look, 0, 0, p.slot ?? 0);
      let u = (p.u ?? 0.3) - ((c.look.phase * 7.13) % 1); u -= Math.floor(u);
      const F: Fig = { p, def, ...c, clip, x: p.x ?? 0, z: p.z ?? 0, travel: (p.u ?? 0.3) * 1.3, time: info ? (u * info.dur) / c.look.tempo : 0 };
      if (!before) {
        Object.assign(F, await figure(def, p.lod ?? (args.get('lod') as LodName) ?? 'hero'));
        F.obj!.rotation.y = Math.PI + (p.turn ?? 0); F.obj!.scale.setScalar(c.look.scale); group.add(F.obj!);
      }
      if (info?.seat) {
        const h = Math.PI + (p.turn ?? 0);
        F.seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.42), seatMat);
        F.seat.position.set(F.x + Math.sin(h) * 0.05, 0.225, F.z + Math.cos(h) * 0.05); F.seat.rotation.y = h;
        F.seat.castShadow = F.seat.receiveShadow = true; group.add(F.seat);
      }
      next.push(F);
    }
    figs = next;
    figs.forEach((F) => {
      const i = buf.add(uid++, F.seed);
      buf.style[i] = F.style; buf.body[i] = F.body; buf.flags[i] = FLAG.close; buf.setClip(i, F.clip, true);
    });
    crowd.debug.forceLod = 0; crowd.debug.fixedIdle = true;
    api.view(cam);
    for (const [i, F] of figs.entries()) { const tr = crowd.debug.trackOf(buf.uid[i]!) as any; if (tr) tr.slot = F.p.slot ?? 0; }
    api.view(cam);
    return figs.map((F) => F.look.scale);
  };
  (window as any).__kit = {
    set, show, view: (c: Cam) => api.view(c),
    scale: (k: number) => { let c = cache.get(k); if (!c) cache.set(k, c = counterpart(set.characters[k]!, k)); return c.look.scale; },
    step: (dt: number) => { api.advance(dt); },
  };
  if (!args.has('manual')) await show(set.characters.slice(0, 4).map((_, i) => ({ who: i, x: (i - 1.5) * 0.9, turn: 0.2 })), [0, 1.3, 5, 0, 0.9, 0, 35]);
  return stage;
}
