// Standalone preview. Params: x,z,y (world) or agl (above ground), bearing, pitch, fov (horizontal deg),
// mode=day|night|wet, layers=a,b, r0,r1,r2 (LOD radii), t (clock), hud, ctx=0 (hide context buildings).
// API: window.setView({x,y?,agl?,z,bearing,pitch,fov,mode?,t?}), window.stats(), window.preview.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Clearance, type ClearanceSpec } from '../kit/clearance';
import { frames } from '../kit/geom';
import type { LayerDef, RoadEnv } from '../kit/layer';
import { LAYERS } from '../runtime/layers';
import { RoadWorld } from '../runtime/world';
import { loadCity } from '../sim/data';
import { triangulate } from '../kit/mesh';

interface View { x: number; z: number; y?: number; agl?: number; bearing: number; pitch: number; fov: number; mode?: string; t?: number }
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.7;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.4, 8000);
camera.rotation.order = 'YXZ';

const city = await loadCity();
const pick = q.get('layers')?.split(',');
const layers: LayerDef[] = Object.values(LAYERS).filter((l: LayerDef) => !pick || pick.includes(l.id));
const world = new RoadWorld(city, new Clearance(), layers, { renderer, radius: [num('r0', 300), num('r1', 900), num('r2', 2000)] });
await world.ready;
scene.add(world.group);

// context: grey massing and flat water
const water = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c4a50, roughness: 0.15 }));
water.position.y = city.data.waterY; scene.add(water);
if (q.get('ctx') !== '0') {
  const pos: number[] = [];
  for (const b of city.data.buildings) {
    if (b.type === 'roof') continue;
    const y0 = city.ground(b.ring[0], b.ring[1]) + b.minHeight, y1 = y0 - b.minHeight + b.height, r = b.ring;
    for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; pos.push(r[i], y0, r[i + 1], r[j], y0, r[j + 1], r[j], y1, r[j + 1], r[i], y0, r[i + 1], r[j], y1, r[j + 1], r[i], y1, r[i + 1]); }
    const { pts, tris } = triangulate({ ring: r, holes: [] });
    for (const t of tris) pos.push(pts[t * 2], y1, pts[t * 2 + 1]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x6a6d70, roughness: 0.9, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true; scene.add(m);
}

const sky = new Sky(); sky.scale.setScalar(10000);
const sun = new THREE.DirectionalLight(0xfff1e0, 3);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera; sc.left = sc.bottom = -120; sc.right = sc.top = 120; sc.near = 200; sc.far = 1000; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.3;
scene.add(sun, sun.target);
const pm = new THREE.PMREMGenerator(renderer);
const env: RoadEnv = { time: num('t', 10), night: 0, wet: 0, quality: 'high' };
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(48), THREE.MathUtils.degToRad(130));
sky.material.uniforms.sunPosition.value.copy(sunDir);
sky.material.uniforms.turbidity.value = 6; sky.material.uniforms.rayleigh.value = 1.6; sky.material.uniforms.mieCoefficient.value = 0.006;
const skyScene = new THREE.Scene(); skyScene.add(sky);
const envTex = pm.fromScene(skyScene as unknown as THREE.Scene).texture;
const hemi = new THREE.HemisphereLight(0x8fa0c0, 0x302820, 0);
scene.add(sky, hemi);
let mode = '';
function setMode(m: string) {
  if (m === mode) return; mode = m;
  const night = m === 'night';
  env.night = night ? 1 : 0; env.wet = m === 'wet' ? 1 : 0;
  sky.visible = !night;
  scene.background = night ? new THREE.Color(0x0b1220) : null;
  scene.environment = envTex; scene.environmentIntensity = night ? 0.08 : 0.12;
  sun.intensity = night ? 0.15 : m === 'wet' ? 1 : 2.6; hemi.intensity = night ? 0.8 : 0;
  scene.fog = new THREE.FogExp2(night ? 0x0b1220 : 0xb9c3cc, 0.0003);
}

const hud = document.getElementById('hud')!;
hud.hidden = !q.has('hud');
let buildMs = 0;
function render() {
  const f = new THREE.Vector3(); camera.getWorldDirection(f);
  const ahead = camera.position.clone().addScaledVector(f, 60);
  sun.target.position.copy(ahead); sun.position.copy(ahead).addScaledVector(sunDir, 600);
  world.update(env); renderer.render(scene, camera);
  if (!hud.hidden) hud.textContent = JSON.stringify(stats());
}
function stats() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, totalCalls: world.drawCalls(), buildMs: Math.round(buildMs) }; }
function setView(v: View) {
  setMode(v.mode ?? q.get('mode') ?? 'day');
  if (v.t !== undefined) env.time = v.t;
  const g = city.roadAt(v.x, v.z)?.y ?? city.ground(v.x, v.z);
  camera.position.set(v.x, v.y ?? g + (v.agl ?? 2.5), v.z);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(v.fov) / 2) / camera.aspect));
  camera.rotation.set(THREE.MathUtils.degToRad(v.pitch), -THREE.MathUtils.degToRad(v.bearing), 0);
  camera.updateProjectionMatrix();
  const t0 = performance.now(); world.stream(v.x, v.z, Infinity); buildMs = performance.now() - t0;
  render();
  return stats();
}

// `road=Name` picks a default view along the longest straight-ish edge with that name
let view: View = { x: num('x', 1000), z: num('z', -900), y: q.has('y') ? num('y', 0) : undefined, agl: num('agl', 2.5), bearing: num('bearing', 250), pitch: num('pitch', -4), fov: num('fov', 70) };
if (q.has('road')) {
  const e = city.data.edges.filter((e) => e.name === q.get('road') && e.grade === 'ground').sort((a, b) => b.length - a.length)[num('n', 0)];
  if (e) { const f = city.at(e.id, num('s', e.trimA + 5)); view = { ...view, x: f.x, z: f.z, y: f.y + num('agl', 2.5), bearing: (Math.atan2(f.dx, -f.dz) * 180) / Math.PI }; }
}
setView(view);
let walk: ReturnType<typeof frames> = [];
let fly = 2;
Object.assign(window, {
  setView, stats, preview: { world, city, camera, scene, renderer, env, render, setClearance: (s: Partial<ClearanceSpec>) => world.setClearance(new Clearance(s)) },
  /** drive along an edge for video: returns nothing, call flyTo(edgeId) then flyAt(t) */
  flyTo: (id: number, agl = 2) => { const e = city.edge(id); walk = frames(e.pts, e.cum, 0, e.length, 1); fly = agl; },
  flyAt: (t: number, speed = 25) => {
    const i = Math.min(walk.length - 1, Math.floor(t * speed)), a = walk[i], b = walk[Math.min(walk.length - 1, i + 25)];
    camera.position.set(a.x, a.y + fly, a.z); camera.lookAt(b.x + (b === a ? a.dx : 0), b.y + fly, b.z + (b === a ? a.dz : 0));
    world.stream(a.x, a.z, Infinity); render();
  },
  ready: true,
});
if (q.has('orbit')) {
  const c = new OrbitControls(camera, renderer.domElement);
  c.target.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 50);
  renderer.setAnimationLoop(() => { c.update(); render(); });
}
