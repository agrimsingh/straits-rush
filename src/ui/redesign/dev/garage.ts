/** Pit garage set used to capture the driver and kart plates. Loaded through the Vite dev server. */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { Assets } from '../../../world/engine/assets';
import { DefaultMaterials } from '../../../core/materials';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import { ContactShadows } from '../../../vehicles/core/contactShadow';
import type { VehicleEnv } from '../../../vehicles/core/types';
import { createVehicle, type Vehicle } from '../../../vehicles/core/vehicle';

const W = 1920, H = 1080;
export const CROP = [680, 140, 1200, 760];
const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
R.setPixelRatio(1); R.setSize(W, H, false);
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15;
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const tex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
};
const glow = (r: number, g: number, b: number, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r * k, g * k, b * k), fog: false });
const mat = (color: number, roughness = 0.6, metalness = 0.1, map?: THREE.Texture) => new THREE.MeshStandardMaterial({ color, roughness, metalness, map: map ?? null });
function add(p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; }
const box = (p: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => add(p, new THREE.BoxGeometry(w, h, d), m, x, y, z);

// Camera and framing: the kart sits right of centre.
const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
cam.position.set(-0.8, 0.85, 5.4); cam.lookAt(-0.8, 0.5, 0);
const YAW = -0.62;

// Reflections for the paint: long soft strips.
const es = new THREE.Scene(); es.background = new THREE.Color(0x15171c);
box(es, glow(1, 0.95, 0.9, 7), 1.2, 0.1, 8, -2.2, 4, 0); box(es, glow(1, 0.95, 0.9, 7), 1.2, 0.1, 8, 2.2, 4, 0);
box(es, glow(1, 0.55, 0.25, 5), 0.1, 1.5, 6, 6, 1.5, -1); box(es, glow(0.4, 0.65, 1, 3.5), 0.1, 1.5, 6, -6, 1.5, 0);
box(es, glow(0.9, 0.9, 1, 1.6), 8, 1.2, 0.1, 0, 1.5, 7); box(es, glow(1, 0.6, 0.4, 2), 10, 3, 0.1, 0, 1.5, -8);
const pm = new THREE.PMREMGenerator(R); const envMap = pm.fromScene(es, 0.02).texture;

function lights(s: THREE.Scene, k = 1) {
  s.environment = envMap; s.environmentIntensity = 0.75 * k;
  const key = new THREE.SpotLight(0xfff0dc, 60 * k, 14, 0.62, 0.7, 1.6); key.position.set(1.4, 4.6, 2.6); key.target.position.set(0, 0.4, 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.015; key.shadow.radius = 6;
  const warm = new THREE.DirectionalLight(0xff9a50, 3.2 * k); warm.position.set(4, 1.8, -4);
  const cool = new THREE.DirectionalLight(0x6fa8ff, 2.4 * k); cool.position.set(-4, 2.2, -3);
  const fill = new THREE.DirectionalLight(0xffffff, 0.7 * k); fill.position.set(2, 1.5, 5);
  s.add(key, key.target, warm, cool, fill);
}

const set = new THREE.Scene(); set.background = new THREE.Color(0x0c0d10); set.fog = new THREE.Fog(0x121318, 9, 30);
lights(set);
const room = new THREE.Group(); room.rotation.y = -0.28; room.position.set(-2.6, 0, 0); set.add(room);

const grime = tex(1024, 1024, (g) => {
  g.fillStyle = '#4a4a4c'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) { const x = rnd() * 1024, y = rnd() * 1024, r = 30 + rnd() * 160, q = g.createRadialGradient(x, y, 0, x, y, r); const v = rnd() > 0.5 ? 0 : 160; q.addColorStop(0, `rgba(${v},${v},${v},.12)`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 30000; i++) { const v = rnd() * 140; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(rnd() * 1024, rnd() * 1024, 2, 2); }
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, 1024, 3); g.fillRect(0, 0, 3, 1024);
});
grime.repeat.set(10, 10);
const mirror = new Reflector(new THREE.PlaneGeometry(60, 60), { textureWidth: 960, textureHeight: 540, color: 0x404040 });
mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.004; set.add(mirror);
const floor = add(set, new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grime, color: 0x555555, roughness: 0.6, metalness: 0.1, transparent: true, opacity: 0.78 }), 0, 0, 0);
floor.receiveShadow = true;
// Turntable.
const disc = tex(1024, 1024, (g) => {
  g.translate(512, 512); g.fillStyle = '#1a1b1e'; g.beginPath(); g.arc(0, 0, 512, 0, 7); g.fill();
  for (let r = 60; r < 500; r += 14) { g.strokeStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  for (let i = 0; i < 48; i++) { g.rotate(Math.PI / 24); g.fillStyle = i % 2 ? '#d9a400' : '#151515'; g.fillRect(462, -32, 36, 64); }
});
const table = add(set, new THREE.CircleGeometry(1.8, 96).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: disc, roughness: 0.55, metalness: 0.3, transparent: true, opacity: 0.92 }), 0, 0.002, 0);
table.receiveShadow = true; table.renderOrder = 1;
add(set, new THREE.RingGeometry(1.82, 1.86, 128).rotateX(-Math.PI / 2), glow(1, 0.6, 0.15, 2.2), 0, 0.006, 0);

// Back wall with an open roller door.
const corr = tex(256, 256, (g) => { for (let x = 0; x < 256; x += 32) { const q = g.createLinearGradient(x, 0, x + 32, 0); q.addColorStop(0, '#555'); q.addColorStop(0.5, '#bbb'); q.addColorStop(1, '#555'); g.fillStyle = q; g.fillRect(x, 0, 32, 256); } for (let i = 0; i < 400; i++) { g.fillStyle = 'rgba(30,20,10,.12)'; g.fillRect(rnd() * 256, rnd() * 256, 2, 20 + rnd() * 60); } });
const wall = (w: number, h: number, x: number, y: number, z: number) => { const t = corr.clone(); t.repeat.set(w / 1.2, h / 2); t.needsUpdate = true; return box(room, mat(0x5d6268, 0.55, 0.5, t), w, h, 0.2, x, y, z); };
const Z = -7, D0 = -1.2, D1 = 5.2, DH = 3.3;
wall(16, 6, D0 - 8, 3, Z); wall(10, 6, D1 + 5, 3, Z); wall(D1 - D0, 2.7, (D0 + D1) / 2, DH + 1.35, Z);
const slat = tex(64, 128, (g) => { for (let y = 0; y < 128; y += 16) { g.fillStyle = '#777'; g.fillRect(0, y, 64, 13); g.fillStyle = '#222'; g.fillRect(0, y + 13, 64, 3); } });
box(room, mat(0x888888, 0.5, 0.6, slat), D1 - D0, 0.6, 0.1, (D0 + D1) / 2, DH - 0.3, Z);
const haz = tex(256, 64, (g) => { g.fillStyle = '#d9a000'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#111'; for (let x = -64; x < 300; x += 64) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 64); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0); g.fill(); } });
haz.repeat.set(1, 1); haz.rotation = Math.PI / 2; haz.repeat.set(3, 1);
for (const x of [D0 - 0.15, D1 + 0.15]) { box(room, mat(0x222428, 0.5, 0.6), 0.3, 6, 0.4, x, 3, Z + 0.1); box(room, mat(0xffffff, 0.6, 0, haz), 0.32, 1.4, 0.42, x, 0.7, Z + 0.1); }
box(room, mat(0x1b1c1f, 0.8), 60, 0.2, 30, 0, 5.2, 0);
// Ceiling light rows.
for (let i = -3; i <= 3; i++) for (const z of [-4.5, -1.5]) {
  const g = new THREE.Group(); g.position.set(i * 3.2, 3.9, z); room.add(g);
  box(g, mat(0x111111), 0.5, 0.08, 2.4, 0, 0.05, 0); box(g, glow(1, 0.95, 0.88, 5), 0.16, 0.05, 2.3, 0, 0, 0);
}
// Work light over the bench and a neon strip.
box(room, glow(1, 0.25, 0.12, 4), 9, 0.06, 0.05, -6.5, 2.7, Z + 0.15);
box(room, glow(0.3, 0.7, 1, 3), 6, 0.06, 0.05, 8.6, 2.7, Z + 0.15);
// Tool chests.
const red = mat(0xa8231a, 0.35, 0.4), steel = mat(0xbbbbbb, 0.3, 0.9), dark = mat(0x1e2024, 0.5, 0.5);
for (let i = 0; i < 4; i++) {
  const x = -2.6 - i * 1.5; box(room, i % 2 ? dark : red, 1.3, 1.1, 0.6, x, 0.6, Z + 0.5); box(room, steel, 1.34, 0.05, 0.64, x, 1.17, Z + 0.5);
  for (let j = 0; j < 5; j++) box(room, steel, 1.1, 0.025, 0.03, x, 0.25 + j * 0.19, Z + 0.81);
  const peg = tex(256, 128, (g) => { g.fillStyle = '#3a3c40'; g.fillRect(0, 0, 256, 128); for (let k = 0; k < 18; k++) { g.fillStyle = ['#c33', '#bbb', '#e90', '#999'][k % 4]; g.fillRect(10 + k * 13, 20 + rnd() * 20, 6, 30 + rnd() * 50); } });
  box(room, mat(0xffffff, 0.7, 0.2, peg), 1.3, 0.8, 0.04, x, 1.8, Z + 0.14);
  box(room, glow(1, 0.9, 0.75, 3), 1.2, 0.04, 0.1, x, 2.25, Z + 0.3);
  const pl = new THREE.PointLight(0xffd9a8, 3, 4, 1.5); pl.position.set(x, 2.1, Z + 0.8); room.add(pl);
}
// Tyre stacks and a rack.
const rubber = mat(0x161616, 0.75, 0), tyreG = new THREE.TorusGeometry(0.26, 0.13, 12, 32).rotateX(Math.PI / 2);
for (const [x, z, n] of [[5.9, -5.6, 5], [6.7, -5.9, 4], [6.2, -4.7, 3], [-1.9, -5.4, 3], [-9, -5.5, 5]]) for (let i = 0; i < n; i++) { add(room, tyreG, rubber, x + (rnd() - 0.5) * 0.04, 0.13 + i * 0.26, z); add(room, new THREE.CylinderGeometry(0.392, 0.392, 0.03, 32, 1, true), mat(i % 2 ? 0xdddddd : 0xd9a000), x, 0.13 + i * 0.26, z); }
const upG = new THREE.TorusGeometry(0.26, 0.13, 12, 32).rotateY(Math.PI / 2);
for (const y of [0.5, 1.5]) { box(room, dark, 3, 0.06, 0.6, 9, y - 0.4, Z + 0.5); for (let i = 0; i < 9; i++) add(room, upG, rubber, 7.8 + i * 0.3, y, Z + 0.5); }
// Outside light spilling in.
const spill = new THREE.PointLight(0xff8a50, 12, 14, 1.4); spill.position.set(2, 2.5, Z - 1); room.add(spill);
const back = new THREE.PointLight(0x7090ff, 6, 14, 1.4); back.position.set(-6, 3.5, -2); room.add(back);
// Haze shaft.
const shaft = tex(128, 256, (g) => { const q = g.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, 'rgba(255,255,255,.5)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 256); g.globalCompositeOperation = 'destination-in'; const m = g.createLinearGradient(0, 0, 128, 0); m.addColorStop(0, 'transparent'); m.addColorStop(0.5, '#000'); m.addColorStop(1, 'transparent'); g.fillStyle = m; g.fillRect(0, 0, 128, 256); });
for (const [x, z, c] of [[0, -1, 0xffe6c8], [-5, -4, 0x8fb0ff], [3, -5, 0xffb080]] as const) add(set, new THREE.PlaneGeometry(4, 4.5), new THREE.MeshBasicMaterial({ map: shaft, color: c, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), x, 2.1, z);

const outside = add(room, new THREE.PlaneGeometry(16, 9), new THREE.MeshBasicMaterial({ fog: false }), 3, 2.6, -12);

const comp = new EffectComposer(R, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
comp.addPass(new RenderPass(set, cam)); comp.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.3, 0.45, 1.1)); comp.addPass(new OutputPass());

const cv = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let plate = cv();
export async function shootSet(view: string) {
  const t = await new THREE.TextureLoader().loadAsync(view); t.colorSpace = THREE.SRGBColorSpace;
  (outside.material as THREE.MeshBasicMaterial).map = t; (outside.material as THREE.MeshBasicMaterial).color.setRGB(0.75, 0.62, 0.62); (outside.material as THREE.Material).needsUpdate = true;
  comp.render();
  plate = cv(); const g = plate.getContext('2d')!;
  g.filter = 'blur(4px)'; g.drawImage(R.domElement, -8, -5, W + 16, H + 10); g.filter = 'none';
  const v = g.createRadialGradient(W * 0.68, H * 0.5, H * 0.3, W * 0.68, H * 0.5, W * 0.8); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  return plate.toDataURL('image/webp', 0.86);
}

const solo = new THREE.Scene(); lights(solo);
const catcher = add(solo, new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.45 }), 0, 0, 0); catcher.receiveShadow = true;
const blob = new ContactShadows(1); solo.add(blob.mesh);
const envState = createEnv(21, 'clear'); envState.night = 0.6;
const env: VehicleEnv = { renderer: R, assets: new Assets(R), materials: new DefaultMaterials(), quality: QUALITY_PRESETS.high, env: envState, studio: true };
const [cx, cy, cw, ch] = CROP;
function cut(v: Vehicle, w: number) {
  blob.set(0, new THREE.Matrix4().compose(new THREE.Vector3(0, 0.004, 0), v.baseQuat, new THREE.Vector3(1, 1, 1)), 0, true); blob.flush();
  R.setRenderTarget(null); R.setClearColor(0, 0); R.clear(); R.render(solo, cam);
  const c = cv(w, Math.round((w * ch) / cw)), g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
  g.drawImage(R.domElement, cx, cy, cw, ch, 0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[c.width, 0], [0, c.height]]) { const m = g.createLinearGradient(0, 0, x, y); m.addColorStop(0, 'transparent'); m.addColorStop(0.06, '#000'); m.addColorStop(0.94, '#000'); m.addColorStop(1, 'transparent'); g.fillStyle = m; g.fillRect(0, 0, c.width, c.height); }
  return c;
}
export async function shootCombo(r: string, k: string, preview = false) {
  const v = await createVehicle(env, { racerId: r, kartId: k, hero: true } as any);
  v.setLod(0); v.state.focus = true;
  Object.assign(v.drive.input, { speed: 0, steer: 0.5, night: 0.6 });
  v.baseQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI + YAW);
  v.state.time = 0.7;
  for (let i = 0; i < 60; i++) v.step(1 / 60);
  solo.add(v.root);
  const a = cut(v, 1000);
  v.trigger('cheer' as any); for (let i = 0; i < 30; i++) v.step(1 / 60);
  const b = cut(v, 800);
  v.root.removeFromParent(); v.dispose();
  if (preview) { const o = cv(), g = o.getContext('2d')!; g.drawImage(plate, 0, 0); g.drawImage(a, cx, cy, cw, ch); g.strokeStyle = 'red'; g.strokeRect(cx, cy, cw, ch); return [o.toDataURL('image/jpeg', 0.85), b.toDataURL('image/webp', 0.8)]; }
  return [a.toDataURL('image/webp', 0.82), b.toDataURL('image/webp', 0.72)];
}
