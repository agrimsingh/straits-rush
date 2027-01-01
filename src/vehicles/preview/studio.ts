/**
 * Isolated vehicle studio: ?standalone=garage
 *   &racer=<id>|none &kart=<id> &stock=1 &lod=0..2 &view=<name> &scenario=<name> &t=<seconds>
 *   &light=day|night|studio &grid=<n> &lineup=racers|karts &fit=1 &show=<exhibit> &fx=<scenario>
 *   &only=<fx ids> &alpha=1 (transparent) &manual=1 &fill=0 (defaults show proxies for missing models)
 * window.garage: { setView, seek, step, stats, vehicles, orbit, render }
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Assets } from '../../world/engine/assets';
import { DefaultMaterials } from '../../core/materials';
import { createEnv } from '../../core/env';
import { QUALITY_PRESETS, type QualityTier } from '../../core/quality';
import type { GameParams } from '../../core/params';
import { BasicItemFeed } from '../core/items';
import { FxHost } from '../../render/fx/core/host';
import { KARTS, RACERS } from '../core/catalog';
import { makeEnvMap, outdoorEnvScene } from '../core/envmap';
import { clearanceHelper } from '../core/proxies';
import type { CreateVehicleOpts, Lod, VehicleEnv } from '../core/types';
import { createVehicle, kartModels, racerModels, type Vehicle } from '../core/vehicle';
import { installArt } from './art';
import type { Exhibit, ExhibitInstance } from './api';
import { ScriptedDriver, makeEvent } from './scenarios';

const exhibits = import.meta.glob<{ default: Exhibit }>(['../**/*.exhibit.ts', '../../render/fx/**/*.exhibit.ts']);

/** [azimuth deg (0 = front, 90 = driver's right), elevation deg, distance, targetY, fov] */
export const VIEWS: Record<string, [number, number, number, number, number]> = {
  front34: [35, 12, 4.6, 0.6, 32],
  rear34: [145, 16, 4.6, 0.6, 32],
  side: [90, 4, 4.8, 0.65, 32],
  front: [0, 6, 5.4, 0.65, 32],
  rear: [180, 10, 5.4, 0.65, 32],
  top: [180, 80, 6.5, 0.4, 32],
  chase: [180, 11.1, 5.08, 0.9, 55],
  portrait: [25, 6, 1.9, 0.92, 24],
  close: [-30, 8, 2.8, 0.8, 30],
};

function groundTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a5a5c'; g.fillRect(0, 0, 512, 512);
  let r = 3; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 20000; i++) { const v = 60 + rnd() * 60; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 3, 2 + rnd() * 3); }
  g.fillStyle = 'rgba(220,220,210,0.55)'; g.fillRect(0, 0, 10, 256); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, 512, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(500, 500); t.anisotropy = 8;
  return t;
}

export async function mountStudio(host: HTMLElement, params: GameParams) {
  const a = params.raw;
  const alpha = a.get('alpha') === '1';
  const light = a.get('light') ?? (alpha ? 'studio' : 'day');
  const night = light === 'night' ? 1 : 0;
  const W = innerWidth, H = innerHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  if (alpha) { renderer.setClearColor(0, 0); document.body.style.background = document.documentElement.style.background = 'transparent'; }
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, W / H, 0.05, 2000);
  if (light === 'studio') {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.7; pm.dispose();
    if (!alpha) scene.background = new THREE.Color(0x6d7075);
  } else {
    scene.environment = makeEnvMap(renderer, night);
    scene.background = new THREE.Color(night ? 0x0b101c : 0xa9c4e2);
    if (!alpha && a.get('bg') === '1') {
      const pm = new THREE.PMREMGenerator(renderer); scene.background = pm.fromScene(outdoorEnvScene(night), 0.04, 0.1, 100).texture; pm.dispose();
    }
    scene.fog = new THREE.Fog(scene.background as THREE.Color, 40, 400);
  }
  const sun = new THREE.DirectionalLight(night ? 0x8fa8ff : 0xfff1de, night ? 0.6 : light === 'studio' ? 2 : 3.2);
  const sunDir = new THREE.Vector3(0.55, 0.75, -0.45).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  if (light === 'studio' || night) { const rim = new THREE.DirectionalLight(night ? 0xffb070 : 0xdfe8ff, night ? 1.6 : 1.5); rim.position.set(-4, 3, 5); scene.add(rim); }

  const quality = QUALITY_PRESETS[(a.get('quality') as QualityTier) ?? 'high'] ?? QUALITY_PRESETS.high;
  const envState = createEnv(night ? 22 : 15.5, 'clear');
  envState.night = night; Object.assign(envState.sunDir, { x: sunDir.x, y: sunDir.y, z: sunDir.z });
  const env: VehicleEnv = { renderer, assets: new Assets(renderer), materials: new DefaultMaterials(), quality, env: envState, studio: true };

  if (a.get('art') === '1') { await installArt(renderer, env); (window as any).ready = true; return null; }

  let exhibit: Exhibit | null = null;
  const show = a.get('show');
  if (show) for (const load of Object.values(exhibits)) { const m = (await load()).default; if (m.id === show) { exhibit = m; break; } }
  if (show && !exhibit) throw new Error(`unknown exhibit ${show}`);

  const scenario = a.get('scenario') ?? a.get('fx') ?? exhibit?.scenario ?? 'idle';
  const moving = !['still', 'idle', 'countdown', 'select'].includes(scenario);
  let ground: THREE.Mesh | null = null;
  if (!alpha && a.get('ground') !== '0') {
    const mat = scenario === 'water' ? new THREE.MeshStandardMaterial({ color: 0x1d4a4c, roughness: 0.15, metalness: 0.2 })
      : moving ? new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.85 })
      : new THREE.MeshStandardMaterial({ color: light === 'studio' ? 0x55585c : 0x4a4a4c, roughness: 0.9 });
    ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), mat);
    ground.receiveShadow = true; scene.add(ground);
    if (scenario === 'rail') { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 4000), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 1, roughness: 0.3 })); rail.position.y = 0.6; scene.add(rail); }
  }

  const lod = Number(a.get('lod') ?? 0) as Lod;
  const strict = a.get('fill') !== '1';
  const pickR = (id: string) => (strict && !racerModels.has(id) ? 'proxy' : id);
  const pickK = (id: string) => (strict && !kartModels.has(id) ? 'proxy' : id);
  const racerArg = a.get('racer') ?? [...racerModels.keys()][0] ?? 'mika';
  const kartArg = a.get('kart') ?? (kartModels.has('quayside') ? 'quayside' : [...kartModels.keys()][0] ?? 'quayside');
  // Keep the requested paint when showing a proxy.
  const spec = (r: string | null, k: string, seed: number): CreateVehicleOpts => {
    const info = r ? RACERS.find((x) => x.id === r) : null;
    const kr = pickK(k), slot = KARTS.find((x) => x.id === kr)?.liverySlot ?? 'primary';
    return { racerId: r === null || r === 'none' ? null : pickR(r), kartId: kr, seed, minLod: lod, stockPaint: a.get('stock') === '1',
      livery: info && r && pickR(r) === 'proxy' && a.get('stock') !== '1' ? { [slot]: info.liveryColor } : undefined };
  };
  const lineup = a.get('lineup');
  const count = exhibit ? exhibit.vehicles ?? 0 : Number(a.get('grid') ?? 1);
  let specs: CreateVehicleOpts[] = [];
  if (lineup === 'racers') specs = RACERS.slice(0, 10).map((r, i) => spec(r.id, a.get('kart') ?? r.favoredKarts[0], i));
  else if (lineup === 'karts') specs = KARTS.map((k, i) => ({ ...spec(a.get('racer'), k.id, i), stockPaint: true }));
  else for (let i = 0; i < count; i++) specs.push(i === 0 ? spec(racerArg, kartArg, 0) : { ...spec(RACERS[i % 12].id, RACERS[i % 12].favoredKarts[0], i), minLod: Math.max(lod, i > 3 ? 1 : 0) as Lod });

  const vehicles: Vehicle[] = await Promise.all(specs.map((s) => createVehicle(env, s)));
  let fx: FxHost | null = null;
  if (a.has('fx') || exhibit?.fx) {
    const root = new THREE.Group(); scene.add(root);
    fx = new FxHost({ root, camera, renderer, env: envState, quality, density: quality.density.fx, vehicles, focus: 0, race: null, items: new BasicItemFeed(12), groundAt: () => 0 }, a.get('only')?.split(','));
  }
  const drivers = vehicles.map((v, i) => {
    scene.add(v.root);
    v.setLod(Math.max(lod, v.minLod) as Lod);
    if (lineup) v.basePos.set(((i % 5) - 2) * 2.6, 0, Math.floor(i / 5) * 4.5);
    else if (i) v.basePos.set(((i % 3) - 1) * 3.2, 0, -4 - Math.floor(i / 3) * 4.5 - 1);
    v.state.focus = i === 0;
    return new ScriptedDriver(v, scenario, (type, p, t) => fx?.emit(makeEvent(type, p, t)), Number(a.get('period') ?? 6));
  });
  if (a.get('fit') === '1' && vehicles[0]) vehicles[0].kart.object.add(clearanceHelper());

  let inst: ExhibitInstance | null = null;
  if (exhibit) { inst = await exhibit.build({ env, scene, camera, renderer, args: a, vehicles, fx }); scene.add(inst.object); }

  // Camera follows the lead vehicle at a fixed offset.
  let view = { az: 35, el: 12, dist: 5.2, fov: 32, target: new THREE.Vector3(0, 0.6, 0) };
  const follow = new THREE.Vector3(); let followH = 0;
  const followTarget = () => (vehicles[0] && moving && !lineup ? vehicles[0].basePos : follow);
  const applyView = () => {
    const az = THREE.MathUtils.degToRad(view.az) + followH, el = THREE.MathUtils.degToRad(view.el);
    const base = followTarget().clone(); base.y *= 0.7;
    const tgt = view.target.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), followH).add(base);
    camera.position.set(Math.sin(az) * Math.cos(el) * view.dist, Math.sin(el) * view.dist, -Math.cos(az) * Math.cos(el) * view.dist).add(tgt);
    camera.fov = view.fov; camera.updateProjectionMatrix(); camera.lookAt(tgt);
    if (controls) controls.target.copy(tgt);
    return tgt;
  };
  let controls: OrbitControls | null = null;
  let manualCam = false;

  const setView = (name: string | number[]) => {
    manualCam = false;
    if (typeof name === 'string' && name.includes(':')) name = name.split(':').map(Number);
    if (Array.isArray(name)) { Object.assign(view, { az: name[0], el: name[1], dist: name[2] ?? view.dist, fov: name[4] ?? view.fov }); view.target.set(name[5] ?? 0, name[3] ?? view.target.y, name[6] ?? 0); }
    else {
      const [az, el, dist, ty, fov] = VIEWS[name] ?? VIEWS.front34;
      view = { az, el, dist, fov, target: new THREE.Vector3(0, ty, 0) };
      const pr = vehicles[0]?.racer?.portrait;
      if (name === 'portrait') { view.target.set(...(pr?.target ?? [0, 0.98, 0.12])); view.dist = pr?.distance ?? dist; }
      // Same placement and pitch as the in-game chase camera.
      if (name === 'chase') { view = { az: 180, el: 4.24, dist: 10.83, fov, target: new THREE.Vector3(0, 1.1, -6) }; }
      if (lineup) { view.dist = dist * 3.6; view.target.z = 2; }
      if (inst && !vehicles.length) { const r = inst.radius ?? 1; view.dist = (dist / 5.2) * r * 4.2; view.target.copy(inst.target ?? { x: 0, y: r, z: 0 }); }
    }
    applyView();
  };

  let composer: EffectComposer | null = null;
  if ((fx || a.get('bloom') === '1') && a.get('bloom') !== '0' && !alpha) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.25, 0.35, 1.4));
    composer.addPass(new OutputPass());
  }

  let t = 0, primed = false;
  const focus = new THREE.Vector3();
  const shadowR = lineup ? 12 : count > 1 ? 14 : 3;
  Object.assign(sun.shadow.camera, { left: -shadowR, right: shadowR, top: shadowR, bottom: -shadowR, near: 1, far: 80 });
  const stepOnce = (dt: number) => {
    t += dt;
    for (const d of drivers) {
      if (scenario !== 'still' || !primed) d.step(dt, t, night);
    }
    primed = true;
    if (drivers[0] && moving && !lineup) followH += (drivers[0].heading - followH) * (1 - Math.exp(-9 * dt));
    inst?.update?.(dt, t);
    fx?.update(dt, t);
    if (!manualCam) applyView();
    fx?.lateUpdate(dt, t);
  };
  const render = () => {
    focus.copy(followTarget());
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sunDir, 40);
    if (ground && moving) ground.position.set(Math.round(focus.x / 8) * 8, 0, Math.round(focus.z / 8) * 8);
    renderer.info.autoReset = false; renderer.info.reset();
    if (composer) composer.render(1 / 60); else renderer.render(scene, camera);
  };
  const step = (dt = 1 / 60) => { stepOnce(dt); render(); };
  const seek = (to: number) => { while (t < to - 1e-6) stepOnce(Math.min(1 / 60, to - t)); render(); };
  const stats = () => {
    let tris = 0, draws = 0;
    for (const v of vehicles) v.root.traverseVisible((o: any) => {
      if (!o.isMesh) return; draws++;
      const g = o.geometry; tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.count ?? 1);
    });
    return { triangles: Math.round(tris), draws, frameCalls: renderer.info.render.calls, frameTriangles: renderer.info.render.triangles };
  };

  setView(a.get('view') ?? (moving && a.has('fx') ? 'chase' : 'front34'));
  seek(Number(a.get('t') ?? (moving ? 2 : 0.5)));

  const api = { views: Object.keys(VIEWS), setView: (v: string | number[]) => { setView(v); render(); }, seek, step, stats, render, vehicles, scene, camera, renderer, exhibit: inst, fx,
    orbit: (deg: number) => { view.az += deg; applyView(); render(); }, get time() { return t; } };
  (window as any).garage = api;
  (window as any).ready = true;
  if (a.get('manual') !== '1') {
    controls = new OrbitControls(camera, renderer.domElement);
    applyView();
    controls.addEventListener('start', () => { manualCam = true; });
    let last = performance.now();
    renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (dt > 0) step(dt); });
  }
  return api;
}
