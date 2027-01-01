// Standalone preview used by tools/shoot.mjs. Not part of the game build.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createBuildingIndex, CITY_ASSET } from '../api';
import type { BuildingIndex } from '../api';
import { buildErrors, buildTile } from '../core/build';
import { buildHorizon } from '../core/farfield';
import { buildingLod } from '../core/lod';
import type { CityFile } from '../core/data';
import type { Building, Lod, Override } from '../core/types';
import { getBuildingMaterials } from '../render/material';
import type { TileMesh } from '../render/material';
import { assetIO } from '../../../core/assets-io';
import { REGISTRY } from '../registry';
import { showcase } from './showcase';

export interface View {
  name: string;
  /** Isolate these buildings; with `context` also their neighbours within that radius. Omit for full city around the camera. */
  ids?: string[]; context?: number;
  overrides?: Record<string, Override>;
  /** Preset framing: front | oblique | street | close | aerial | back | top | left | right. */
  preset?: string;
  /** Explicit camera. fovDeg is HORIZONTAL, as in the reference library. */
  camera?: { position: [number, number, number]; bearingDeg: number; pitchDeg?: number; /** positive = camera rolled clockwise */ rollDeg?: number; fovDeg?: number; target?: [number, number, number] };
  tod?: 'day' | 'morning' | 'golden' | 'dusk' | 'night' | 'overcast';
  /** choose LOD per tile as the game does at medium */
  gameLod?: boolean;
  lod?: Lod; width?: number; height?: number;
  open?: 'door' | 'full';
  dist?: number; // multiplier on preset distance
  radius?: number;
  /** Overlay building ids (nearest `labels` visible) for identification. */
  labels?: number;
  /** show the kit-core sample front (around x 6000, z 6000); 'flat' builds it without the close tier */
  showcase?: boolean | 'flat';
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1.7, 0.3, 9000);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.25, 0.5, 1.2);
composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(new OutputPass());

const sun = new THREE.DirectionalLight(0xffffff, 3.5); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.15;
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a5854, roughness: 0.9 }));
ground.position.y = 4; ground.receiveShadow = true; scene.add(ground);
const SU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: SU,
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 top, hor, low, sunD, sunC;
  void main(){ vec3 n = normalize(d); vec3 c = n.y > 0. ? mix(hor, top, pow(n.y, .55)) : mix(hor*.6, low, clamp(-n.y*6.,0.,1.));
  float k = max(dot(n, sunD), 0.); c += sunC * (pow(k, 8.) * .25 + pow(k, 200.) * .6);
  float cl = sin(n.x/(n.y+.15)*3.+sin(n.z*5.))*sin(n.z/(n.y+.15)*4.)*.5+.5; c = mix(c, hor*1.15, smoothstep(.6,1.,cl)*smoothstep(.02,.3,n.y)*.5);
  gl_FragColor = vec4(c, 1.); }` }));
scene.add(sky);
const pm = new THREE.PMREMGenerator(renderer);
type TOD = { el: number; az: number; col: number; I: number; night: number; exp: number; top: number[]; hor: number[]; low: number[] };
const bg: Record<string, TOD> = {
  day: { el: 50, az: 120, col: 0xfff1dc, I: 3.6, night: 0, exp: 0.85, top: [0.24, 0.4, 0.72], hor: [0.7, 0.77, 0.85], low: [0.24, 0.22, 0.19] },
  morning: { el: 28, az: 95, col: 0xffe2c0, I: 3.4, night: 0, exp: 0.95, top: [0.18, 0.32, 0.68], hor: [0.7, 0.74, 0.8], low: [0.14, 0.13, 0.11] },
  golden: { el: 12, az: 255, col: 0xffb070, I: 3.2, night: 0.2, exp: 1.1, top: [0.14, 0.22, 0.42], hor: [0.75, 0.55, 0.4], low: [0.1, 0.08, 0.07] },
  overcast: { el: 50, az: 120, col: 0xffffff, I: 0.7, night: 0.05, exp: 1.0, top: [0.6, 0.64, 0.7], hor: [0.75, 0.77, 0.8], low: [0.15, 0.15, 0.15] },
  dusk: { el: 4, az: 260, col: 0xff9050, I: 0.5, night: 0.7, exp: 2.2, top: [0.03, 0.05, 0.12], hor: [0.2, 0.14, 0.13], low: [0.02, 0.02, 0.02] },
  night: { el: 50, az: 200, col: 0x90a8d8, I: 0.06, night: 1, exp: 2.4, top: [0.008, 0.011, 0.02], hor: [0.03, 0.028, 0.03], low: [0.02, 0.016, 0.012] },
};
const envs = new Map<string, THREE.Texture>();
function setTod(t: string) {
  const c = bg[t] ?? bg.day, dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - c.el), THREE.MathUtils.degToRad(180 - c.az));
  SU.top.value.setRGB(c.top[0], c.top[1], c.top[2]); SU.hor.value.setRGB(c.hor[0], c.hor[1], c.hor[2]); SU.low.value.setRGB(c.low[0], c.low[1], c.low[2]);
  SU.sunD.value.copy(dir); SU.sunC.value.set(c.col).multiplyScalar(c.I * 0.4);
  if (!envs.has(t)) { const sc = new THREE.Scene(); sky.position.set(0, 0, 0); sc.add(sky); envs.set(t, pm.fromScene(sc, 0.02, 1, 9000).texture); scene.add(sky); }
  scene.environment = envs.get(t)!; scene.environmentIntensity = 1;
  scene.fog = new THREE.FogExp2(SU.hor.value.clone(), 0.0003);
  sun.color.set(c.col); sun.intensity = c.I; renderer.toneMappingExposure = c.exp;
  bloom.strength = c.night > 0.5 ? 0.35 : 0.1; bloom.threshold = c.night > 0.5 ? 0.8 : 3;
  mats.setEnv(c.night, 0, dir.x, dir.y, dir.z);
  return dir;
}

const file = await assetIO.json<CityFile>(CITY_ASSET);
const index: BuildingIndex = createBuildingIndex(file, null);
const mats = getBuildingMaterials({ level: 2, read: (p) => assetIO.read(p) });
await mats.ready;
let tiles: TileMesh[] = [], touched: [string, Override | null][] = [];

function autoCam(b: Building, v: View): NonNullable<View['camera']> {
  const p = b.parts[b.main], e = p.edges.find((q) => q.front) ?? p.edges[0];
  const tall = b.parts.reduce((a, c) => (c.top > a.top ? c : a));
  const size = Math.max(b.h, Math.min(e.len, 160), 12), k = v.dist ?? 1;
  const preset = v.preset ?? 'oblique';
  const rot = { front: 0, oblique: 35, left: -90, right: 90, back: 180, street: 12, close: 30, aerial: 40, top: 0 }[preset] ?? 35;
  const a = (rot * Math.PI) / 180, n = [e.n[0] * Math.cos(a) - e.n[1] * Math.sin(a), e.n[0] * Math.sin(a) + e.n[1] * Math.cos(a)];
  const fx = (e.a[0] + e.b[0]) / 2, fz = (e.a[1] + e.b[1]) / 2, g = b.groundY;
  const tgt = new THREE.Vector3(tall.obb.c[0], g + b.h * 0.45, tall.obb.c[1]), pos = new THREE.Vector3();
  let fov = 50;
  if (preset === 'street' || preset === 'close') {
    const d = (preset === 'close' ? 9 : 22) * k;
    pos.set(fx + n[0] * d, g + 2.2, fz + n[1] * d); tgt.set(fx, g + (preset === 'close' ? 3 : Math.min(b.h * 0.4, 12)), fz); fov = 75;
  } else if (preset === 'top') {
    const d = Math.max(p.obb.hu * 3, 30) * k; pos.set(tgt.x + 0.1, g + b.h + d, tgt.z); fov = 50;
  } else {
    const d = (size * 1.7 + p.obb.hv) * k;
    pos.set(tgt.x + n[0] * d, preset === 'aerial' ? g + b.h + size * 0.9 : g + Math.max(2.5, b.h * 0.25), tgt.z + n[1] * d);
    if (b.h > 80 && preset !== 'aerial') pos.set(tgt.x + n[0] * d * 1.2, g + b.h * 0.3, tgt.z + n[1] * d * 1.2);
  }
  return { position: [pos.x, pos.y, pos.z], bearingDeg: 0, fovDeg: fov, target: [tgt.x, tgt.y, tgt.z] };
}

async function shoot(v: View) {
  for (const t of tiles) t.dispose(); tiles = [];
  for (const [id, o] of touched) index.setOverride(id, o); touched = [];
  index.clearOpenFrontages();
  for (const [id, o] of Object.entries(v.overrides ?? {})) { touched.push([id, index.overrides.get(id) ?? null]); index.setOverride(id, { ...index.overrides.get(id), ...o }); }
  const W = v.width ?? 1600, H = v.height ?? 900;
  renderer.setSize(W, H); composer.setSize(W, H);
  const subj = v.ids?.map((id) => { const b = index.resolved(id); if (!b) throw new Error('unknown building ' + id); return b; }) ?? [];
  const c = { ...(subj[0] ? autoCam(subj[0], v) : { position: [300, 60, -300], bearingDeg: 240, fovDeg: 60 } as NonNullable<View['camera']>), ...v.camera } as NonNullable<View['camera']>;
  if (v.camera && !v.camera.target) delete c.target;
  cam.aspect = W / H; cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(c.fovDeg ?? 60) / 2) / cam.aspect)); cam.updateProjectionMatrix();
  cam.position.set(...c.position); cam.up.set(0, 1, 0);
  if (c.target) cam.lookAt(...c.target);
  else { const b = THREE.MathUtils.degToRad(c.bearingDeg), p = THREE.MathUtils.degToRad(c.pitchDeg ?? 0); cam.lookAt(cam.position.x + Math.sin(b) * Math.cos(p), cam.position.y + Math.sin(p), cam.position.z - Math.cos(b) * Math.cos(p)); if (c.rollDeg) cam.rotateZ(-THREE.MathUtils.degToRad(c.rollDeg)); }

  const groups = new Map<string, { lod: Lod; ids: string[] }>();
  const push = (id: string, lod: Lod) => { const k = `${index.entries.get(id)!.src.tile}:${lod}`; let g = groups.get(k); if (!g) groups.set(k, (g = { lod, ids: [] })); g.ids.push(id); };
  const seen = new Set<string>();
  for (const b of subj) { seen.add(b.id); push(b.id, v.lod ?? 0); }
  const rad = subj.length ? v.context ?? 0 : v.radius ?? 2500;
  const cx = subj.length ? subj[0].src.c[0] : cam.position.x, cz = subj.length ? subj[0].src.c[1] : cam.position.z;
  if (rad > 0) for (const [id, e] of index.entries) {
    if (seen.has(id)) continue;
    const [x, z] = e.src.c; if (Math.hypot(x - cx, z - cz) > rad) continue;
    const d = Math.hypot(x - cam.position.x, z - cam.position.z, cam.position.y * 0.7);
    if (v.gameLod) { push(id, buildingLod(index, id, cam.position.x, cam.position.y, cam.position.z)); continue; }
    push(id, v.lod ?? (d < 200 ? 0 : d < 600 ? 1 : 2));
  }
  if (v.open) for (const b of subj) for (const f of index.frontages(b.id)) index.setFrontageOpen(f.id, v.open);
  let tris = 0, ms = 0;
  if (v.showcase) { const d = showcase(v.showcase !== 'flat'), t = mats.createTile(d, true); tiles.push(t); scene.add(t.group); tris += d.tris; }
  for (const g of groups.values()) {
    const items = g.ids.map((id) => ({ b: index.resolved(id)!, layout: index.layout(id)! }));
    const [ox, oz] = items[0].b.src.c.map(Math.round);
    const t0 = performance.now(); const d = buildTile(items, g.lod, ox, oz, REGISTRY, 1, new URLSearchParams(location.search).get('bclose') !== '0'); ms += performance.now() - t0;
    if (!d.idx.length) continue;
    const t = mats.createTile(d, g.lod < 2, (id) => index.getOpenMode(id)); tiles.push(t); scene.add(t.group); tris += d.tris;
  }
  if (v.gameLod && !subj.length && index.file.far?.length) {
    const d = buildHorizon(index.file.far, 0, 0), t = mats.createTile(d, false); tiles.push(t); scene.add(t.group); tris += d.tris;
  }
  mats.close.reach = subj.length ? 1e6 : 120; mats.close.update(cam.position.x, cam.position.y, cam.position.z); tris += mats.close.tris;
  const dir = setTod(v.tod ?? 'day');
  const fwd = cam.getWorldDirection(new THREE.Vector3());
  const ext = subj.length && !v.context ? Math.max(40, subj[0].h * 1.1 + subj[0].parts[subj[0].main].obb.hu * 1.5) : 260;
  const ctr = subj.length ? new THREE.Vector3(subj[0].src.c[0], 4, subj[0].src.c[1]) : cam.position.clone().addScaledVector(fwd, 180).setY(4);
  sun.target.position.copy(ctr); sun.position.copy(ctr).addScaledVector(dir, 1200);
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 10, far: 2600 }); sun.shadow.camera.updateProjectionMatrix();
  sky.position.copy(cam.position);
  composer.render(0);
  document.getElementById('lab')?.remove();
  if (v.labels) {
    const root = document.body.appendChild(document.createElement('div')); root.id = 'lab'; root.style.cssText = 'position:fixed;inset:0;font:bold 12px monospace';
    cam.updateMatrixWorld();
    const placed: number[][] = [];
    const cands = [...groups.values()].flatMap((g) => g.ids).map((id) => index.resolved(id)!).filter((b) => !b.hidden && b.src.area > 60).sort((a, b) => score(a) - score(b));
    function score(b: Building) { return Math.hypot(b.src.c[0] - cam.position.x, b.src.c[1] - cam.position.z) / (b.h + 20); }
    for (const b of cands) {
      if (placed.length >= v.labels) break;
      const p = b.parts.reduce((a, c) => (c.top * Math.sqrt(c.area) > a.top * Math.sqrt(a.area) ? c : a));
      const w = new THREE.Vector3(p.obb.c[0], p.y0 + (p.y1 - p.y0) * 0.6, p.obb.c[1]), dv = w.clone().sub(cam.position), L = dv.length();
      const s = w.clone().project(cam); if (s.z > 1 || Math.abs(s.x) > 0.97 || Math.abs(s.y) > 0.95) continue;
      const hit = index.raycast([cam.position.x, cam.position.y, cam.position.z], [dv.x, dv.y, dv.z], L);
      if (hit && hit.buildingId !== b.id) continue;
      const X = (s.x * 0.5 + 0.5) * W, Y = (0.5 - s.y * 0.5) * H;
      if (placed.some((q) => Math.abs(q[0] - X) < 90 && Math.abs(q[1] - Y) < 16)) continue;
      placed.push([X, Y]);
      const e = root.appendChild(document.createElement('div')); e.textContent = b.id; e.style.cssText = `position:absolute;left:${X}px;top:${Y}px;transform:translate(-50%,-50%);background:#000a;color:#ff0`;
    }
  }
  const dirb = (THREE.MathUtils.radToDeg(Math.atan2(fwd.x, -fwd.z)) + 360) % 360;
  return { tris, ms: Math.round(ms), errors: buildErrors.splice(0), calls: renderer.info.render.calls, camera: { position: c.position, bearingDeg: dirb, pitchDeg: THREE.MathUtils.radToDeg(Math.asin(fwd.y)), fovDeg: c.fovDeg ?? 60, width: W, height: H } };
}

/** Pick sample buildings of a kit. */
function list(kit?: string, n = 20, box?: number[]) {
  const out = [];
  for (const [id, e] of index.entries) {
    const [x, z] = e.src.c; if (box && (x < box[0] || z < box[1] || x > box[2] || z > box[3])) continue;
    const b = index.resolved(id)!; if (kit && b.p.kit !== kit) continue;
    out.push({ id, name: e.src.name, kit: b.p.kit, style: b.p.style, h: b.h, x, z, district: e.src.district }); if (out.length >= n) break;
  }
  return out;
}
Object.assign(window, { bp: { shoot, list, index }, ready: true });
const q = new URLSearchParams(location.search);
if (q.get('ids') || q.get('kit') || q.has('go')) { const ids = q.get('ids')?.split(',') ?? (q.get('kit') ? list(q.get('kit')!, 1).map((b) => b.id) : undefined); await shoot({ name: 'v', ids, preset: q.get('preset') ?? undefined, tod: (q.get('tod') as any) ?? 'day', width: innerWidth, height: innerHeight }); }
