// Material test board. Params: view=<name>, mode=day|wet|night|wetnight, quality=, assets=0, labels=0.
// window.setView({...same fields as the roads preview..., name?, mode?}); window.bench().
import * as THREE from 'three';
import { cumulative, frames } from '../kit/geom';
import type { Quality, RoadEnv } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import { SURFACE_NAMES, type SurfaceName } from '../kit/surfaces';
import { createMaterials } from './index';

interface View { name?: string; x: number; y: number; z: number; bearing: number; pitch: number; fov: number; mode?: string; t?: number }
const q = new URLSearchParams(location.search);
const Y = 4;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 3000);
camera.rotation.order = 'YXZ';
const quality = (q.get('quality') ?? 'medium') as Quality;
const mats = createMaterials({ quality, renderer, materials: null, assets: q.get('assets') !== '0' });
await mats.ready;

function geometry(m: MeshData) {
  const g = new THREE.BufferGeometry();
  const sizes = { position: 3, normal: 3, uv: 2, color: 4, surf: 2 } as const;
  for (const k of Object.keys(sizes) as (keyof typeof sizes)[]) g.setAttribute(k, new THREE.BufferAttribute(m[k], sizes[k]));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
}
const m = new MeshBuilder(), gr = new MeshBuilder();
const slab = (b: MeshBuilder, s: SurfaceName, x0: number, z0: number, x1: number, z1: number, y = Y) => b.use(s).quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0, -z1, x1, -z1, x1, -z0, x0, -z0]);

// Street running north-south, laid out like swept road geometry.
const path = (x: number) => { const p = [x, Y, 60, x, Y, -220]; return frames(p, cumulative(p), 0, 280, 20); };
const F = path(0);
m.use('asphalt').sweep(F, [[-3.5, 0], [3.5, 0]], true);
m.use('kerb').sweep(F, [[3.5, 0], [3.5, 0.13], [3.52, 0.15], [3.68, 0.15]]);
m.use('kerbStriped').sweep(F, [[-3.68, 0.15], [-3.52, 0.15], [-3.5, 0.13], [-3.5, 0]]);
m.use('pavers').sweep(F, [[3.68, 0.15], [5.8, 0.15]]);
m.use('granite').sweep(F, [[-8, 0.15], [-4.28, 0.15]]);
m.use('graniteDark').sweep(F, [[-4.28, 0.15], [-3.68, 0.15]]);
m.use('grass').sweep(F, [[5.8, 0.15], [90, 0.15]]);
m.use('soil').sweep(F, [[-36, -0.05], [-8, -0.05]]);

for (let z = 40; z > -200; z -= 9) m.use('paint', 0xd0d0d0).quad([0, Y + 0.004, z], [0.12, Y + 0.004, z], [0.12, Y + 0.004, z - 3], [0, Y + 0.004, z - 3]);

// Retaining wall, pier and seawall sample.
let s0 = m.vertexCount;
m.use('concreteWeathered').box(-12, Y, -17, 9, 3.2, 0.5); m.groundAO(s0, Y, 1.2); s0 = m.vertexCount; m.use('concrete').box(-18.5, Y, -17, 4, 3.2, 0.5); m.groundAO(s0, Y, 1.2);
s0 = m.vertexCount; m.use('concrete').box(12, Y, -14, 1.4, 5, 2.2); m.box(12, Y + 5, -14, 9, 1.2, 16, true); m.groundAO(s0, Y, 1.5);
m.use('concrete').poly([9, -2, 17, -2, 17, 6, 9, 6], Y + 0.08);
slab(m, 'concreteSlab', -13, -4, -6, 4, Y + 0.155); slab(m, 'concreteSlab', -20, -16.8, -6, -4.3, Y + 0.155);
slab(m, 'asphaltWorn', -20, 18, -12, 26, Y + 0.155);
m.use('tactile').box(-4.6, Y + 0.16, 3, 0.6, 0.005, 1.2);
m.use('grate').box(-3.3, Y, 2, 0.36, 0.01, 0.8);
// waterline sample: drop the wall so the algae band shows
slab(m, 'granite', 30, 70, 50, 76, Y);
m.use('seawall').quad([30, 0, 76], [50, 0, 76], [50, Y, 76], [30, Y, 76], [30, 0, 50, 0, 50, 4, 30, 4]);
gr.use('grass').quad([-600, Y - 0.2, 76], [600, Y - 0.2, 76], [600, Y - 0.2, -900], [-600, Y - 0.2, -900]);
gr.use('seawall').quad([-600, 0, 76], [30, 0, 76], [30, Y - 0.2, 76], [-600, Y - 0.2, 76]); gr.quad([50, 0, 76], [600, 0, 76], [600, Y - 0.2, 76], [50, Y - 0.2, 76]);
const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c4a48, roughness: 0.2 }));
water.position.y = 1; scene.add(water);

// Swatch grid south-east of the street; ground variant on a sloped patch.
const COLS = 8, P = 2.6, GX = 60, GZ = -10;
const labels: { s: string; p: THREE.Vector3 }[] = [];
slab(m, 'asphaltFresh', GX - 4, GZ - 30, GX + 24, GZ + 8, Y - 0.05);
SURFACE_NAMES.forEach((s, i) => {
  const x = GX + (i % COLS) * P, z = GZ + Math.floor(i / COLS) * -P;
  m.use(s, s.includes('low') ? 0xffc070 : 0xffffff, 1, 3).box(x, Y - 0.05, z, 2.2, 0.12, 2.2);
  labels.push({ s, p: new THREE.Vector3(x, Y + 0.08, z + 0.75) });
});
for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
  const f = (a: number, b: number) => [100 + a * 4, Y - 0.2 + Math.abs(0.8 * Math.sin(a * 0.6) * Math.cos(b * 0.5)) * (a > 0 ? 1 : 0) + a * 0.5, -b * 4];
  gr.use('grass').quad(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1));
}

// Props using object surfaces.
const props: SurfaceName[] = ['steel', 'steelDark', 'stainless', 'paint', 'paintWorn', 'plastic', 'rubber', 'glassOpaque', 'signGreen', 'castIron'];
props.forEach((s, i) => { const k = m.vertexCount; m.use(s, s === 'plastic' ? 0xc0392b : 0xffffff).cyl(9.5 + i * 0.75, Y + 0.08, 0, 0.15, 0.15, 1.1, 20); m.groundAO(k, Y, 0.6); });
m.use('hazard').box(10, Y + 0.08, 4, 1, 0.5, 0.5);
m.use('hoarding').box(-22, Y + 0.15, -16, 0.05, 2.4, 4.8);
m.use('hedge').box(-20, Y + 0.15, 0, 1, 0.9, 5);
m.use('timber').box(10.5, Y + 0.15, -30, 0.5, 0.45, 2);
for (let z = 30; z > -150; z -= 28) {
  m.use('steel').cyl(-4, Y, z, 0.1, 0.06, 8, 10); m.tube([-4, Y + 8, z], [-1.5, Y + 8.3, z], 0.05);
  m.use('nightGlow', 0xffe2b8, 1, 6).box(-1.5, Y + 8.2, z, 0.6, 0.08, 0.25, true);
}
m.use('glow', 0xff3020, 1, 4).box(-4.1, Y + 2.6, -6, 0.05, 0.2, 0.2);

for (const [b, ch] of [[m, mats.solid], [gr, mats.variant!('solid:ground')!]] as const) {
  const mesh = new THREE.Mesh(geometry(b.build()), ch.material); mesh.castShadow = ch.castShadow ?? true; mesh.receiveShadow = true; scene.add(mesh);
}
// Instanced bollards.
const pb = new MeshBuilder(); pb.use('stainless').cyl(0, 0, 0, 0.08, 0.08, 0.9, 14); pb.use('nightGlow', 0xffd9a0, 1, 3).cyl(0, 0.75, 0, 0.083, 0.083, 0.06, 14, false);
const im = new THREE.InstancedMesh(geometry(pb.build()), mats.solid.material, 10);
for (let i = 0; i < 10; i++) { im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(4.0, Y + 0.15, 22 - i * 3)); im.setColorAt(i, new THREE.Color(i === 0 ? 0xc8a060 : 0xffffff)); }
im.castShadow = im.receiveShadow = true; scene.add(im);

// ---- lighting ----
const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
/** Procedural sky with a soft skyline; doubles as the background. */
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { k: { value: new THREE.Vector2() }, sd: { value: sunDir } },
  vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec2 k; uniform vec3 sd; varying vec3 vD;
  float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+1.), f.x), f.y); }
  float fb(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vn(p); p = p*2.03+7.; a *= .5; } return s; }
  void main(){
    vec3 d = normalize(vD); float h = max(d.y, 0.), wet = k.x, night = k.y;
    float cl = fb(d.xz / (h + .12) * 1.3);
    vec3 day = mix(vec3(.95, 1.05, 1.15), vec3(.28, .52, 1.05), pow(h, .45));
    day = mix(day, vec3(1.7), smoothstep(.5, .72, cl) * .85) + vec3(1., .8, .6) * pow(max(dot(d, sd), 0.), 12.) * .5;
    vec3 grey = vec3(.55, .59, .66) * (.55 + 1.0 * cl);
    vec3 dark = mix(vec3(.035, .033, .04), vec3(.006, .009, .018), sqrt(h));
    vec3 c = mix(mix(day, grey, wet), dark, night);
    float az = atan(d.z, d.x) * 14.;
    float id = floor(az), th = h1(vec2(id, 3.)) , top = th > .55 ? .05 + (th - .55) * .5 : 0.;
    float tree = .02 + .025 * fb(vec2(az * 2., 1.));
    vec3 amb = mix(mix(vec3(1.), vec3(.55), wet), vec3(.012), night);
    if (d.y < top && d.y > -.02) {
      c = vec3(.32, .35, .4) * (.6 + .8 * h1(vec2(id, 9.))) * amb;
      vec2 w = vec2(az * 10., d.y * 160.);
      c *= .85 + .15 * step(.4, fract(w.y));
      c += night * vec3(.45, .36, .24) * step(.72, h1(floor(w))) * step(.3, fract(w.x)) * step(.35, fract(w.y));
      c = mix(c, mix(mix(vec3(.95, 1.05, 1.15), grey, wet), dark, night), .3);
    }
    if (d.y < tree && d.y > -.02) c = vec3(.07, .1, .06) * amb * (.7 + .6 * vn(vec2(az * 9., d.y * 90.)));
    if (d.y <= -.02) c = vec3(.16, .15, .13) * amb;
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
const pm = new THREE.PMREMGenerator(renderer);
const skyScene = new THREE.Scene(); skyScene.add(new THREE.Mesh(sky.geometry, skyMat));
const skies = new Map<string, THREE.Texture>();
const sun = new THREE.DirectionalLight(0xfff0dc, 3.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 200 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const lamps = [0, 1, 2, 3].map((i) => { const l = new THREE.PointLight(i === 3 ? 0xcfe0ff : 0xffe6c8, 0, 60, 1.8); l.position.set(-1.5, Y + 7.8, 26 - i * 28 + 4); scene.add(l); return l; });

const env: RoadEnv = { time: 10, night: 0, wet: 0, quality };
let mode = '';
function setMode(md: string, v: View) {
  const night = md.includes('night'), wet = md.includes('wet'), k = night ? 'night' : wet ? 'wet' : 'day';
  skyMat.uniforms.k.value.set(k === 'wet' ? 1 : 0, night ? 1 : 0);
  let s = skies.get(k);
  if (!s) { s = pm.fromScene(skyScene, 0, 1, 3000).texture; skies.set(k, s); }
  mode = md; env.night = night ? 1 : 0; env.wet = wet ? 1 : 0;
  scene.environment = s;
  scene.environmentIntensity = night ? 1.5 : wet ? 1.5 : 1.0;
  sun.intensity = night ? 0.05 : wet ? 0.5 : 3.6;
  renderer.toneMappingExposure = night ? 2.8 : wet ? 0.95 : 0.62;
  const far = Math.abs(v.x) > 55 || (v.name !== undefined && !['street', 'kart', 'aerial'].includes(v.name) && v.z <= 62);
  lamps.forEach((l, i) => { l.intensity = night ? (v.name === 'board' ? 90 : far ? (i < 2 ? 30 : 0) : 50) : 0; v.name === 'board' ? l.position.set(v.x - 6 + (i % 2) * 12, Y + 14, v.z - 10 - (i >> 1) * 8) : far ? l.position.set(v.x + [-4, 5, 0, 0][i], Y + 6.5, v.z - [12, 2, 0, 0][i]) : v.z > 62 ? l.position.set(v.x + i * 5 - 6, Y + 6, v.z - 3) : l.position.set(-1.5, Y + 7.8, 30 - Math.round((30 - v.z) / 28) * 28 - (i - 1) * 28); });
  scene.fog = null;
}

const VIEWS: Record<string, View> = {
  street: { x: -1, y: Y + 1.6, z: 16, bearing: 352, pitch: -8, fov: 70 },
  kart: { x: -1.8, y: Y + 1.0, z: 10, bearing: 355, pitch: -6, fov: 75 },
  board: { x: GX + 9.1, y: Y + 16.5, z: GZ + 5.5, bearing: 0, pitch: -54, fov: 78 },
  slope: { x: 96, y: Y + 8, z: 8, bearing: 50, pitch: -14, fov: 70 },
  asphalt: { x: -1.2, y: Y + 1.5, z: 12, bearing: 8, pitch: -20, fov: 65 },
  pavers: { x: -4.6, y: Y + 1.6, z: 12, bearing: 5, pitch: -28, fov: 65 },
  kerb: { x: -2.5, y: Y + 1.0, z: 6, bearing: 330, pitch: -25, fov: 60 },
  granite: { x: 6.2, y: Y + 1.7, z: 8, bearing: 345, pitch: -26, fov: 65 },
  concrete: { x: -12, y: Y + 2.0, z: -9, bearing: 345, pitch: -10, fov: 80 },
  worn: { x: -15, y: Y + 2.2, z: 26, bearing: 345, pitch: -30, fov: 65 },
  grass: { x: -24, y: Y + 2.0, z: 40, bearing: 330, pitch: -20, fov: 70 },
  seawall: { x: 37, y: 3.2, z: 83, bearing: 20, pitch: -8, fov: 70 },
  props: { x: 12.8, y: Y + 2, z: 7, bearing: 0, pitch: -14, fov: 70 },
  aerial: { x: -10, y: Y + 45, z: 70, bearing: 0, pitch: -35, fov: 70 },
};
const box = document.getElementById('labels')!;
function render() { sky.position.copy(camera.position); mats.solid.update!(env); renderer.render(scene, camera); }
function setView(o: Partial<View>) {
  const v = { ...VIEWS[o.name ?? 'street'], ...o } as View;
  setMode(v.mode ?? q.get('mode') ?? 'day', v);
  if (v.t !== undefined) env.time = v.t;
  camera.position.set(v.x, v.y, v.z);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(v.fov) / 2) / camera.aspect));
  camera.rotation.set(THREE.MathUtils.degToRad(v.pitch), -THREE.MathUtils.degToRad(v.bearing), 0);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const f = camera.getWorldDirection(new THREE.Vector3()); const c = camera.position.clone().addScaledVector(f, Math.min(18, 6 + v.y - Y));
  sun.target.position.copy(c); sun.position.copy(c).addScaledVector(sunDir, 90);
  box.innerHTML = '';
  if (o.name === 'board' && q.get('labels') !== '0') for (const l of labels) {
    const p = l.p.clone().project(camera), e = document.createElement('div'); e.className = 'l'; e.textContent = l.s;
    e.style.left = `${(p.x * 0.5 + 0.5) * 100}%`; e.style.top = `${(0.5 - p.y * 0.5) * 100}%`; box.appendChild(e);
  }
  render();
  return { ...mats.stats, mode, calls: renderer.info.render.calls };
}

/** Median added frame cost (ms, 1600x900, full screen, no shadows) over a plain standard material. */
function bench(names: SurfaceName[] = ['asphalt', 'pavers', 'grass', 'concrete'], tier?: Quality, wet = 0) {
  setView({ name: 'street', mode: wet ? 'wet' : 'day' });
  const gl = renderer.getContext() as WebGL2RenderingContext, px = new Uint16Array(4), uber = mats.solid.material;
  const rt = new THREE.WebGLRenderTarget(1600, 900, { type: THREE.HalfFloatType, depthBuffer: false });
  const plain = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.8, vertexColors: true });
  // Accumulating every pass stops tile GPUs from discarding the repeated draws.
  const saved = [uber.blending, uber.blendSrc, uber.blendDst, uber.depthTest] as const;
  for (const k of [plain, uber]) { k.blending = THREE.CustomBlending; k.blendSrc = THREE.OneFactor; k.blendDst = THREE.OneFactor; k.depthTest = false; }
  const sc = new THREE.Scene(); sc.environment = scene.environment; sc.add(new THREE.DirectionalLight(0xffffff, 3));
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3000); cam.position.set(0, Y + 1.6, 300); cam.rotation.x = -0.6;
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.HALF_FLOAT, px);
  const N = 30;
  mats.solid.update!({ ...env, quality: tier ?? quality });
  renderer.setRenderTarget(rt); renderer.autoClear = false;
  const time = (mesh: THREE.Mesh, mat: THREE.Material) => {
    mesh.material = mat; renderer.clear(); renderer.render(sc, cam); sync();
    const t0 = performance.now(); for (let i = 0; i < N; i++) renderer.render(sc, cam); sync();
    return (performance.now() - t0) / N;
  };
  const med = (a: number[]) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(3);
  const out: Record<string, number> = {}, base: number[] = [];
  for (const n of names) {
    const b = new MeshBuilder(); slab(b, n, -600, -600, 600, 400);
    const mesh = new THREE.Mesh(geometry(b.build()), plain); sc.add(mesh);
    time(mesh, plain); time(mesh, uber);
    const d: number[] = [];
    for (let i = 0; i < 9; i++) { const x = time(mesh, plain), y = time(mesh, uber); d.push(y - x); base.push(x); }
    out[n] = med(d);
    sc.remove(mesh); mesh.geometry.dispose();
  }
  out.plain = med(base);
  [uber.blending, uber.blendSrc, uber.blendDst, uber.depthTest] = saved;
  renderer.autoClear = true; renderer.setRenderTarget(null); rt.dispose(); plain.dispose();
  return out;
}
setView({ name: q.get('view') ?? 'street' });
Object.assign(window, { setView, bench, views: VIEWS, board: { renderer, scene, camera, mats, env, render }, ready: true });
