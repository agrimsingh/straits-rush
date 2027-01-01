/** Renders the kart cut-outs that sit on the clean course plates. Loaded through the Vite dev server. */
import * as THREE from 'three';
import { Assets } from '../../../world/engine/assets';
import { DefaultMaterials } from '../../../core/materials';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import { ContactShadows } from '../../../vehicles/core/contactShadow';
import { makeEnvMap } from '../../../vehicles/core/envmap';
import { FIT } from '../../../vehicles/core/fit';
import type { VehicleEnv } from '../../../vehicles/core/types';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { ROAD, ROAD_SUN } from './roadShots';
import { dropFx, findSkis, spray, wake } from './spray';

export type Light = 'day' | 'night' | 'water';
export const CROP = [880, 420, 740, 500];

const W = 1920, H = 1080, rad = THREE.MathUtils.degToRad;
const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
R.setPixelRatio(1); R.setSize(W, H, false);
R.toneMapping = THREE.ACESFilmicToneMapping;
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;

const f = new THREE.Vector3(0, 0, -1), L = new THREE.Vector3(-1, 0, 0), a = rad(ROAD.ang);
const out = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(L, Math.sin(a)), view = out.clone().negate(), right = new THREE.Vector3(-view.z, 0, view.x);
const cam = new THREE.PerspectiveCamera(ROAD.fov, W / H, 0.1, 100);
cam.position.copy(out).multiplyScalar(ROAD.dist).setY(ROAD.h);
cam.lookAt(right.clone().multiplyScalar(-ROAD.shift * Math.tan(rad(ROAD.fov / 2)) * ROAD.dist * (W / H)).setY(ROAD.aim));
cam.updateMatrixWorld();

const at = (x: number, y: number, z: number) => right.clone().multiplyScalar(x).addScaledVector(view, z).setY(y);

/** A painted decal lying on the ground, `size` metres square, kart forward at the top. */
function decal(size: number, paint: (g: CanvasRenderingContext2D, m: (x: number) => number) => void) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!; g.translate(N / 2, N / 2);
  paint(g, (x) => (x / size) * N);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = 2;
  return mesh;
}
const firm = () => decal(3.4, (g, m) => {
  g.filter = `blur(${m(0.07)}px)`; g.fillStyle = 'rgba(0,0,0,.85)';
  g.beginPath(); g.roundRect(m(-0.5), m(-0.85), m(1.0), m(1.7), m(0.2)); g.fill();
  g.filter = `blur(${m(0.03)}px)`; g.fillStyle = '#000';
  for (const x of [-1, 1]) for (const z of [-1, 1]) { g.beginPath(); g.ellipse(m((x * FIT.trackWidth) / 2), m((z * FIT.wheelbase) / 2), m(0.17), m(0.26), 0, 0, 7); g.fill(); }
});
/** Tight occlusion under the chassis and at each tyre, laid over the cast shadow. */
const touch = (wheels: readonly (readonly number[])[]) => decal(3.4, (g, m) => {
  g.filter = `blur(${m(0.12)}px)`; g.fillStyle = 'rgba(0,0,0,.55)';
  g.beginPath(); g.roundRect(m(-0.42), m(-0.75), m(0.84), m(1.5), m(0.2)); g.fill();
  g.filter = `blur(${m(0.035)}px)`; g.fillStyle = 'rgba(0,0,0,.95)';
  for (const [x, , z] of wheels) { g.beginPath(); g.ellipse(m(x), m(z), m(0.14), m(0.2), 0, 0, 7); g.fill(); }
});
/** Flattens the kart onto the ground along the sunlight. */
const flat = new THREE.MeshBasicMaterial({ color: 0x0a0e18, side: THREE.DoubleSide, toneMapped: false });
function rig(light: Light) {
  const night = light === 'night', s = new THREE.Scene(), ground = new THREE.Group(), holder = new THREE.Group();
  s.environment = makeEnvMap(R, night ? 1 : 0); s.environmentIntensity = night ? 2.0 : 0.9;
  const env: VehicleEnv = { renderer: R, assets: new Assets(R), materials: new DefaultMaterials(), quality: QUALITY_PRESETS.high, env: createEnv(night ? 21 : ROAD_SUN[light].time, 'clear'), studio: true };
  (env.env as any).night = night ? 1 : 0;
  let shear: THREE.Matrix4 | null = null;
  if (night) {
    const key = new THREE.DirectionalLight(0xffd2a0, 1.8); key.position.copy(at(3, 5, -2));
    const rim = new THREE.DirectionalLight(0x9fb8ff, 2.6); rim.position.copy(at(-3, 3, 4));
    const blob = new ContactShadows(1); blob.mesh.visible = true; blob.set(0, new THREE.Matrix4(), 0, true); blob.flush(); ground.add(blob.mesh, firm());
    s.add(key, rim, new THREE.HemisphereLight(0x8090c0, 0x302820, 1.0));
  } else {
    const L = ROAD_SUN[light], d = at(...L.sun).normalize();
    Object.assign(env.env.sunDir, { x: d.x, y: d.y, z: d.z });
    const key = new THREE.DirectionalLight(L.color, 3.4); key.position.copy(d).multiplyScalar(8);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 2, far: 14 }); key.shadow.camera.updateProjectionMatrix();
    // A little bounce from the camera side keeps the driver readable.
    const bounce = new THREE.DirectionalLight(0xe8f0ff, 0.6); bounce.position.copy(at(-L.sun[0] * 3, 2, -4));
    s.add(key, key.target, bounce, new THREE.HemisphereLight(0xcfe0ff, light === 'water' ? 0x56656a : 0x77736c, 0.9));
    if (light === 'day') {
      shear = new THREE.Matrix4().set(1, -d.x / d.y, 0, 0, 0, 0, 0, 0, 0, -d.z / d.y, 1, 0, 0, 0, 0, 1);
    }
  }
  s.add(ground, holder);
  return { s, ground, holder, env, shear };
}
const rigs = { day: rig('day'), night: rig('night'), water: rig('water') };
const LEAN = 0.12;
const groundY = (new THREE.Vector3(0, 0, 0).project(cam).y * -0.5 + 0.5) * H;

export async function shoot(r: string, k: string, light: Light, w = 560, q = 0.72) {
  const { s, ground, holder, env, shear } = rigs[light], wet = light === 'water';
  const v = await createVehicle(env, { racerId: r, kartId: k, hero: true } as any);
  v.setLod(0);
  const d = ROAD.drift;
  Object.assign(v.drive.input, { mode: wet ? 'water' : 'ground', night: light === 'night' ? 1 : 0, speed: 24, throttle: 1, steer: d * 0.6, drifting: true, driftDir: d, driftLevel: 2, slip: d * 0.4, yawRate: d * 1.2 });
  v.baseQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rad(ROAD.slip));
  for (let i = 0; i < 45; i++) v.step(1 / 30);
  ground.quaternion.copy(v.baseQuat);
  let pad: THREE.Mesh | null = null;
  if (shear) { pad = touch(v.anchors.wheels); ground.add(pad); ground.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), new THREE.Euler().setFromQuaternion(v.root.quaternion, 'YXZ').y); }
  let fx: THREE.Group | null = null;
  if (wet) {
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), new THREE.Euler().setFromQuaternion(v.root.quaternion, 'YXZ').y);
    const inv = new THREE.Matrix4().makeRotationFromQuaternion(yaw).invert();
    const { skis, low } = findSkis(v.root, v.racer?.object, inv, v.anchors.wheels);
    v.basePos.y = -low - 0.03; v.step(0, false);
    fx = new THREE.Group(); fx.quaternion.copy(yaw);
    fx.add(wake(skis, LEAN), spray(skis, LEAN, cam.position.clone().applyMatrix4(inv)));
    s.add(fx);
  }
  holder.add(v.root);
  R.toneMappingExposure = light === 'night' ? 1.2 : 1.05;
  R.setClearColor(0, 0);
  const [cx, cy, cw, ch] = CROP, k1 = w / cw;
  const layer = () => { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(ch * k1); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; return [c, g] as const; };
  const grab = (g: CanvasRenderingContext2D) => { R.render(s, cam); g.drawImage(R.domElement, cx, cy, cw, ch, 0, 0, g.canvas.width, g.canvas.height); };
  const [c, g] = layer();
  if (shear) {
    const [m, mg] = layer(), hidden: THREE.Object3D[] = [];
    v.root.traverseVisible((o: any) => { if (o.isMesh && !o.castShadow) hidden.push(o); });
    hidden.forEach((o) => (o.visible = false));
    ground.visible = false; s.overrideMaterial = flat;
    holder.matrixAutoUpdate = false; holder.matrix.copy(shear); holder.matrixWorldNeedsUpdate = true;
    grab(mg);
    holder.matrix.identity(); holder.matrixAutoUpdate = true; s.overrideMaterial = null; ground.visible = true;
    hidden.forEach((o) => (o.visible = true));
    g.globalAlpha = 0.64; g.filter = `blur(${2 * k1}px)`; g.drawImage(m, 0, 0); g.globalAlpha = 1; g.filter = 'none';
  } else {
    const [m, mg] = layer();
    ground.visible = false; if (fx) fx.visible = false; holder.scale.y = -1; grab(mg); holder.scale.y = 1; ground.visible = true; if (fx) fx.visible = true;
    const y0 = (groundY - cy) * k1, fade = mg.createLinearGradient(0, y0 - 30 * k1, 0, y0 + (wet ? 150 : 140) * k1);
    fade.addColorStop(0, '#000'); fade.addColorStop(1, 'transparent');
    mg.globalCompositeOperation = 'destination-in'; mg.fillStyle = fade; mg.fillRect(0, 0, m.width, m.height);
    g.globalAlpha = wet ? 0.38 : 0.42; g.filter = `blur(${wet ? 2 : 3}px)`; g.drawImage(m, 0, 0); g.globalAlpha = 1; g.filter = 'none';
  }
  grab(g);
  if (wet) {
    // Soften the wake toward the crop edges.
    g.globalCompositeOperation = 'destination-in';
    for (const [x, y] of [[c.width, 0], [0, c.height]]) {
      const e = g.createLinearGradient(0, 0, x, y);
      e.addColorStop(0, 'transparent'); e.addColorStop(0.12, '#000'); e.addColorStop(0.88, '#000'); e.addColorStop(1, 'transparent');
      g.fillStyle = e; g.fillRect(0, 0, c.width, c.height);
    }
  }
  if (fx) dropFx(fx);
  if (pad) dropFx(pad);
  if (R.getContext().isContextLost()) throw new Error('WebGL context lost');
  v.root.removeFromParent(); v.dispose();
  return c.toDataURL('image/webp', q);
}
