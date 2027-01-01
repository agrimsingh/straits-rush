import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { authoredMetas } from '../api';
import { validateMeta } from '../validate';
import type { KitLandmarkModule } from '../register';
import { landmarks } from '../../../../core/registry';
import { asQualityTier, budgetFor, tierLevel, pointInRing, toWorld, toWorldMeta, type Lod, type Ring } from '../meta';
import { calmFrom, landmarkUniforms, setShaderTier } from '../material';
import { realismFrom, setRealism } from '../finish';
import { applyEnv, LandmarkSystem, type LandmarkDef } from '../runtime';
import { bakeStats, setBakeHost } from '../bake/live';
import { makeSky, PRESETS, type Tod } from './env';

export interface View {
  name: string;
  refId?: string | null;
  ref?: string | null;
  camera: { position: [number, number, number]; bearingDeg: number; pitchDeg?: number; fovDeg: number; width?: number; height?: number; rollDeg?: number };
  tod?: Tod;
  /** Force a LOD; default chooses by distance. */
  lod?: Lod;
  /** Sun azimuth in compass degrees and elevation. */
  sunAz?: number; sunEl?: number;
  exposure?: number;
  wet?: number; t?: number;
  /** 'ground' (default), 'context' adds grey neighbouring buildings, 'none', 'mask' black silhouette on white. */
  mode?: 'ground' | 'context' | 'none' | 'mask' | 'debug';
}
interface Ctx { land: { f: Ring; h: Ring[] }[]; green: { f: Ring; h: Ring[] }[]; buildings: { id: string; f: Ring; y0: number; y1: number }[] }

const q = new URLSearchParams(location.search);

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 12000);
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.3, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004; sun.shadow.radius = 2;
scene.add(sun, sun.target);
const pmrem = new THREE.PMREMGenerator(renderer);

let sys: LandmarkSystem, defs: LandmarkDef[];
let sky: THREE.Mesh | null = null, skyKey = '';
const center = new THREE.Vector3(); let radius = 50, groundY = 3;
const ground = new THREE.Group(), context = new THREE.Group(), debug = new THREE.Group();
scene.add(ground, context, debug);

function shape(f: Ring, h: Ring[] = []) {
  const s = new THREE.Shape(f.map((p) => new THREE.Vector2(p[0], -p[1])));
  s.holes.push(...h.map((r) => new THREE.Path(r.map((p) => new THREE.Vector2(p[0], -p[1])))));
  return s;
}
function flat(f: Ring, h: Ring[], y: number, color: number, rough = 0.9) {
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape(f, h)).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: rough }));
  m.position.y = y; m.receiveShadow = true; return m;
}
function noiseNormal() {
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0, b = 0;
    for (const [kx, ky, w] of [[3, 5, 1], [-7, 4, 0.7], [11, -9, 0.5], [17, 13, 0.35], [-23, -5, 0.3]]) {
      const ph = ((kx * x + ky * y) / N) * Math.PI * 2; a += Math.cos(ph) * kx * w; b += Math.cos(ph) * ky * w;
    }
    d.set([128 + a * 4, 128 + b * 4, 255, 255], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(500, 500);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

function buildGround(ctx: Ctx | null) {
  const replaced = new Set(defs.flatMap((d) => d.replaces));
  if (ctx && ctx.land.length) {
    for (const l of ctx.land) {
      const g = new THREE.ExtrudeGeometry(shape(l.f, l.h), { depth: groundY + 2, bevelEnabled: false }).rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x77756f, roughness: 0.92 }));
      m.position.y = -2; m.receiveShadow = true; ground.add(m);
    }
    ctx.green.forEach((l, i) => ground.add(flat(l.f, l.h, groundY + 0.03 + (i % 5) * 0.005, 0x4d5a35)));
    const water = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1d3130, roughness: 0.08, metalness: 0.2, normalMap: noiseNormal(), normalScale: new THREE.Vector2(0.25, 0.25) }));
    water.position.y = 1; ground.add(water);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8c8c8a, roughness: 0.8 });
    for (const b of ctx.buildings) {
      if (replaced.has(b.id)) continue;
      const g = new THREE.ExtrudeGeometry(shape(b.f), { depth: Math.max(0.5, b.y1 - b.y0), bevelEnabled: false }).rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat); m.position.y = groundY + b.y0; m.castShadow = m.receiveShadow = true; m.userData.b = b; context.add(m);
    }
  } else {
    const m = new THREE.Mesh(new THREE.CircleGeometry(8000, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77756f, roughness: 0.92 }));
    m.position.y = groundY; m.receiveShadow = true; ground.add(m);
  }
}
function buildDebug() {
  const basic = (c: number, o = 0.35) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
  const solid = (f: Ring, y0: number, y1: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(f), { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2), mat); m.position.y = y0; debug.add(m);
  };
  const line = (pts: THREE.Vector3[], c: number, loop = false) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: c, depthTest: false });
    debug.add(loop ? new THREE.LineLoop(g, mat) : new THREE.Line(g, mat));
  };
  const red = basic(0xff3030), blue = basic(0x3080ff, 0.5);
  for (const d of defs) {
    const w = toWorldMeta(d);
    for (const e of w.exclusion) line(e.ring.map((p) => new THREE.Vector3(p[0], w.origin[1], p[1])), 0xffff00, true);
    for (const c of w.colliders) {
      if (c.shape === 'prism') solid(c.ring, c.y0, c.y1, red);
      else {
        const g = c.shape === 'box' ? new THREE.BoxGeometry(c.w, c.y1 - c.y0, c.d) : new THREE.CylinderGeometry(c.r, c.r, c.y1 - c.y0, 20);
        const m = new THREE.Mesh(g, red); m.position.set(c.x, (c.y0 + c.y1) / 2, c.z); if (c.shape === 'box') m.rotation.y = c.rotY ?? 0; debug.add(m);
      }
    }
    for (const s of w.surfaces) solid(s.ring, s.y - (s.thickness ?? 1), s.y + 0.05, blue);
    for (const p of w.paths) {
      const pts = p.points.map((v) => new THREE.Vector3(v[0], v[1] + 0.3, v[2]));
      const col = { drive: 0x00ff60, shortcut: 0xff00ff, interior: 0x00ffff, launch: 0xff8000, glide: 0xffffff, rail: 0xff4040, wallride: 0x8080ff, walk: 0xaaaaaa }[p.kind];
      const curve = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
      debug.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 4, Math.max(0.3, radius / 300), 6), new THREE.MeshBasicMaterial({ color: col, depthTest: false })));
    }
    for (const a of w.anchors) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.6, radius / 120), Math.max(2, radius / 40), 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffaa00, depthTest: false }));
      m.position.set(...a.pos); m.rotation.y = a.heading ?? 0; debug.add(m);
    }
  }
}

function setEnv(v: Pick<View, 'tod' | 'sunAz' | 'sunEl' | 'exposure'>) {
  const tod = v.tod ?? 'day', p = PRESETS[tod] ?? PRESETS.day;
  const az = THREE.MathUtils.degToRad(v.sunAz ?? p.sunAz), el = THREE.MathUtils.degToRad(v.sunEl ?? p.sunEl);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const key = `${tod}|${az}|${el}`;
  if (key !== skyKey) {
    skyKey = key;
    if (sky) { scene.remove(sky); sky.geometry.dispose(); }
    sky = makeSky(p, dir, false); scene.add(sky);
    const es = new THREE.Scene(); es.add(makeSky(p, dir, true));
    scene.environment?.dispose();
    scene.environment = pmrem.fromScene(es, 0.02).texture;
  }
  sun.color.setRGB(1, 1, 1);
  const mx = Math.max(...p.sun);
  sun.color.setRGB(p.sun[0] / mx, p.sun[1] / mx, p.sun[2] / mx); sun.intensity = mx;
  const R = Math.min(radius * 1.1, 600);
  sun.position.copy(center).addScaledVector(dir, R * 2); sun.target.position.copy(center);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 4 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = R / 600;
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(p.horizon[0], p.horizon[1], p.horizon[2]), 0.00012);
  renderer.toneMappingExposure = v.exposure ?? p.exposure;
  bloom.strength = p.night > 0.5 ? 0.22 : 0.08;
  bloom.threshold = p.night > 0.5 ? 1.0 : 6;
  return p;
}

function resize(w: number, h: number) {
  renderer.setSize(w, h, false); composer.setPixelRatio(1); composer.setSize(w, h);
  camera.aspect = w / h;
}
function placeCamera(c: View['camera']) {
  const w = c.width ?? 1600, h = c.height ?? 900;
  resize(w, h);
  const b = THREE.MathUtils.degToRad(c.bearingDeg), p = THREE.MathUtils.degToRad(c.pitchDeg ?? 0);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(c.fovDeg) / 2) * (h / w)));
  camera.position.set(...c.position);
  camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p))));
  if (c.rollDeg) camera.rotateZ(THREE.MathUtils.degToRad(c.rollDeg));
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

async function renderView(v: View) {
  const p = setEnv(v);
  placeCamera(v.camera);
  applyEnv({ t: v.t ?? 10, night: p.night, wet: v.wet ?? 0 });
  const lods: Record<string, Lod> = {};
  for (const i of sys.instances.values()) {
    i.forced = v.lod ?? null;
    const l = i.desired(camera.position);
    await i.ensure(l); i.show(l); lods[i.def.id] = l;
    i.tick({ t: v.t ?? 10, night: p.night, wet: v.wet ?? 0, quality: 'high' });
  }
  const mode = v.mode ?? 'ground';
  ground.visible = mode !== 'none' && mode !== 'mask';
  context.visible = mode === 'context';
  if (context.visible) for (const m of context.children) { const b = m.userData.b; m.visible = !(v.camera.position[1] < groundY + b.y1 + 2 && pointInRing(v.camera.position[0], v.camera.position[2], b.f)); }
  debug.visible = mode === 'debug';
  if (mode === 'mask') {
    const fog = scene.fog; scene.fog = null; sky!.visible = false;
    scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide });
    renderer.setClearColor(0xffffff, 1);
    renderer.render(scene, camera);
    scene.overrideMaterial = null; scene.fog = fog; sky!.visible = true;
  } else {
    // a tighter near plane only when close, to limit z-fighting
    camera.near = THREE.MathUtils.clamp((camera.position.distanceTo(center) - radius) / 20, 0.3, 5);
    camera.updateProjectionMatrix();
    composer.render();
  }
  return { url: renderer.domElement.toDataURL(mode === 'mask' ? 'image/png' : 'image/jpeg', 0.92), lods };
}

// `fromDeg` is the compass direction from the landmark to the camera.
export function orbitView(name: string, fromDeg: number, o: { dist?: number; elevDeg?: number; y?: number; fovDeg?: number; width?: number; height?: number } = {}): View {
  const fov = o.fovDeg ?? 50, w = o.width ?? 1600, h = o.height ?? 1000;
  const half = Math.min(fov, THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(fov) / 2) * h) / w))) / 2;
  const dist = o.dist ?? (radius * 1.05) / Math.sin(THREE.MathUtils.degToRad(half));
  const b = THREE.MathUtils.degToRad(fromDeg), e = THREE.MathUtils.degToRad(o.elevDeg ?? 0);
  const y = o.y ?? center.y + Math.sin(e) * dist;
  const hd = Math.sqrt(Math.max(1, dist * dist - (y - center.y) ** 2));
  const pos: [number, number, number] = [center.x + Math.sin(b) * hd, y, center.z - Math.cos(b) * hd];
  return { name, camera: { position: pos, bearingDeg: (fromDeg + 180) % 360, pitchDeg: THREE.MathUtils.radToDeg(Math.atan2(center.y - y, hd)), fovDeg: fov, width: w, height: h } };
}

async function init() {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
  const mods = (landmarks(true) as KitLandmarkModule[]).filter((m) => m.meta);
  const ids = q.get('id') ? q.get('id')!.split(',') : authoredMetas().map((m) => m.id);
  defs = await Promise.all(ids.map((id) => { const m = mods.find((x) => x.id === id); if (!m) throw new Error(`unknown landmark '${id}'; have ${mods.map((x) => x.id).join(', ')}`); return m.load(); }));
  const tier = asQualityTier(q.get('lmtier')) ?? 'medium';
  setShaderTier(tierLevel(tier));
  landmarkUniforms.uLmCalm.value.set(...calmFrom(q.get('lmcalm')));
  setRealism(realismFrom(q.get('lmreal')));
  setBakeHost({ renderer, wait: !!q.get('capture'), query: q, quality: asQualityTier(q.get('lmtier')) ?? 'high' });
  sys = new LandmarkSystem(defs, 'high', tier);
  scene.add(sys.group);
  const s = new THREE.Sphere();
  if (sys.instances.size === 1) { const i = [...sys.instances.values()][0]; s.set(i.center.clone(), i.def.bounds.radius); }
  else { const bx = new THREE.Box3(); for (const i of sys.instances.values()) bx.union(new THREE.Sphere(i.center, i.def.bounds.radius).getBoundingBox(new THREE.Box3())); if (!bx.isEmpty()) bx.getBoundingSphere(s); }
  center.copy(s.center); radius = s.radius || 50;
  groundY = defs.length ? Math.min(...defs.map((d) => d.origin[1])) : 3;
  let ctx: Ctx | null = null;
  if (q.get('ctx')) ctx = await fetch(`/__ctx?x=${center.x}&z=${center.z}&r=${radius}`).then((r) => r.json());
  buildGround(ctx); buildDebug();

  const api = {
    gpu, ids, bake: bakeStats, center: center.toArray(), radius,
    meta: defs.map(toWorldMeta),
    renderView, orbitView,
    toWorld: (id: string, p: [number, number, number]) => toWorld(sys.instances.get(id)!.def, p),
    async stats() {
      const out: Record<string, unknown> = {};
      for (const i of sys.instances.values()) {
        const problems = validateMeta(i.def), lods = [];
        for (const l of [0, 1, 2] as Lod[]) {
          await i.ensure(l);
          const st = i.levels[l]!.stats, bud = budgetFor(i.def, i.tier)[l];
          if (st.tris > bud.tris) problems.push(`LOD${l} tris ${st.tris} > ${bud.tris}`);
          if (st.drawCalls > bud.drawCalls) problems.push(`LOD${l} draw calls ${st.drawCalls} > ${bud.drawCalls}`);
          if (!st.tris) problems.push(`LOD${l} empty`);
          const box = new THREE.Box3().setFromObject(i.levels[l]!.root, false);
          lods.push({ lod: l, ...st, worldBox: [box.min.toArray().map(Math.round), box.max.toArray().map(Math.round)] });
          if (l === 0) {
            const top = box.max.y - i.def.origin[1];
            if (Math.abs(top - i.def.height) > Math.max(3, i.def.height * 0.1)) problems.push(`meta.height ${i.def.height} vs geometry top ${top.toFixed(1)}`);
          }
        }
        out[i.def.id] = { tier: i.def.tier, lods, problems };
      }
      return out;
    },
    /** Direct draw for video capture. */
    frame(v: View) {
      const p = setEnv(v);
      if (!camera.userData.init) { placeCamera(v.camera); }
      const c = v.camera, b = THREE.MathUtils.degToRad(c.bearingDeg), pt = THREE.MathUtils.degToRad(c.pitchDeg ?? 0);
      camera.position.set(...c.position);
      camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(b) * Math.cos(pt), Math.sin(pt), -Math.cos(b) * Math.cos(pt))));
      applyEnv({ t: v.t ?? 0, night: p.night, wet: v.wet ?? 0 });
      for (const i of sys.instances.values()) i.tick({ t: v.t ?? 0, night: p.night, wet: v.wet ?? 0, quality: 'high' });
      composer.render();
    },
    async prepVideo(v: View) { await renderView(v); camera.userData.init = true; },
  };
  (window as any).lm = api;
  if (!q.get('capture')) {
    const v: View = { ...orbitView('i', Number(q.get('from') ?? 220), { elevDeg: 15, width: innerWidth, height: innerHeight }), tod: (q.get('tod') as Tod) ?? 'day' };
    await renderView(v);
    const ctl = new OrbitControls(camera, renderer.domElement); ctl.target.copy(center);
    const t0 = performance.now();
    renderer.setAnimationLoop(() => { ctl.update(); sys.update(camera.position, { t: (performance.now() - t0) / 1000, night: PRESETS[v.tod!].night }); composer.render(); });
  }
  (window as any).ready = true;
}
init().catch((e) => { console.error(e); (window as any).lmError = String(e?.stack ?? e); (window as any).ready = true; });
