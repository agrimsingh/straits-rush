import * as THREE from 'three';
import { addLights, addShelter, addWaterBody } from '../shared';
import type { LocalLightDesc } from '../shared';

export type MatFn = (id: string, fallback: { color: number; roughness?: number; metalness?: number }, tint?: number) => THREE.Material;
export type EmissiveFn = (color: number, intensity: number) => THREE.Material;

/** Bench origin: ground top at y = 4, water at y = 1 east of x = OX + 60. */
export const OX = 200;
export const OZ = -200;
export const G = 4;

export interface View { pos: [number, number, number]; target: [number, number, number]; fov?: number }
// Local offsets from (OX, 0, OZ); y is absolute.
export const VIEWS: Record<string, View> = {
  chase: { pos: [-20, G + 2.2, 40], target: [-20, G + 1.5, 0], fov: 62 },
  street: { pos: [-14, G + 1.7, -20], target: [-30, G + 6, -70], fov: 60 },
  arcade: { pos: [-33, G + 1.7, 18], target: [-33, G + 1.7, -30], fov: 65 },
  ground: { pos: [-19, G + 1.1, 14], target: [-23, G, 9], fov: 60 },
  swatches: { pos: [14, G + 5, 34], target: [14, G, 14], fov: 55 },
  bay: { pos: [56, G + 3, 0], target: [700, 60, -250], fov: 60 },
  water: { pos: [110, 3.4, 30], target: [160, 1, -60], fov: 62 },
  aerial: { pos: [420, 160, 420], target: [-250, 40, -350], fov: 55 },
  west: { pos: [300, 30, 60], target: [-600, 80, 0], fov: 60 },
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function boxUV(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    uv.setXY(k, uv.getX(k) * dims[f]![0]!, uv.getY(k) * dims[f]![1]!);
  }
  return g;
}

/** Procedural facade with a matching emissive window map for the fallback towers. */
function facadeTextures(seed: number, tint: [number, number, number]) {
  const r = rng(seed);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 512; return c; };
  const a = mk(), e = mk();
  const ca = a.getContext('2d')!, ce = e.getContext('2d')!;
  ca.fillStyle = `rgb(${tint.join(',')})`; ca.fillRect(0, 0, 512, 512);
  ce.fillStyle = '#000'; ce.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 16; y++) {
    const floorOn = r() < 0.6;
    for (let x = 0; x < 16; x++) {
      const v = 40 + r() * 30;
      ca.fillStyle = `rgb(${v},${v + 12},${v + 22})`;
      ca.fillRect(x * 32 + 3, y * 32 + 6, 26, 22);
      if (floorOn ? r() < 0.7 : r() < 0.08) {
        const warm = r();
        const k = 0.35 + r() * 0.65;
        ce.fillStyle = `rgb(${255 * k},${(215 + warm * 30) * k},${(160 + warm * 90) * k})`;
        ce.fillRect(x * 32 + 4, y * 32 + 7, 24, 20);
      }
    }
  }
  const t = (c: HTMLCanvasElement) => {
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(1 / 48, 1 / 60); tx.anisotropy = 4;
    return tx;
  };
  return { map: t(a), emissive: t(e) };
}

export interface Bench { group: THREE.Group; nightMats: { m: THREE.MeshStandardMaterial; k: number }[]; kart: THREE.Object3D; boat: THREE.Object3D }

export const SWATCHES = ['asphalt', 'asphalt-wet', 'concrete', 'granite', 'terracotta-roof', 'plaster', 'timber', 'brushed-metal', 'glass-curtain', 'grass', 'brick', 'paving'];

export function buildBench(mat: MatFn, emissive: EmissiveFn): Bench {
  const group = new THREE.Group();
  group.position.set(OX, 0, OZ);
  const r = rng(7);
  const nightMats: Bench['nightMats'] = [];
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(boxUV(w, h, d), m);
    o.position.set(x, y + h / 2, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  const asphalt = mat('asphalt', { color: 0x3a3a3c, roughness: 0.85 });
  const paving = mat('paving', { color: 0x8a847c, roughness: 0.8 });
  const granite = mat('granite', { color: 0x77767a, roughness: 0.6 });
  const concrete = mat('concrete', { color: 0x9a968e, roughness: 0.9 });
  const plaster = mat('plaster', { color: 0xd8d0c0, roughness: 0.9 });
  const roof = mat('terracotta-roof', { color: 0x9a4a30, roughness: 0.8 });
  const grass = mat('grass', { color: 0x4a6a2a, roughness: 0.95 });
  const metal = mat('painted-metal', { color: 0x3d4448, roughness: 0.45, metalness: 0.6 });
  const paint = mat('road-paint', { color: 0xcfcfc8, roughness: 0.6 });
  const deck = mat('timber-deck', { color: 0x7a5a40, roughness: 0.7 });
  const glass = mat('glass-curtain', { color: 0x3a4c5a, roughness: 0.12, metalness: 0.8 });

  // Land base
  box(granite, -470, -3, 0, 1060, G + 3 - 0.2, 2400);
  // Road along z at x=-20, width 16
  box(asphalt, -20, G - 0.2, 0, 16, 0.2, 2400);
  box(paving, -32, G - 0.2, 0, 8, 0.35, 2400);
  box(paving, -8, G - 0.2, 0, 8, 0.35, 2400);
  box(grass, 23, G - 0.2, 0, 54, 0.3, 2400);
  box(paving, 14, G, 16, 26, 0.12, 30);
  box(deck, 55, G - 0.2, 0, 10, 0.3, 2400);
  box(concrete, -518, G - 0.2, 0, 964, 0.3, 2400);

  const dashes = new THREE.InstancedMesh(boxUV(0.15, 0.01, 3), paint, 240);
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < 80; i++) for (const x of [-24, -20, -16]) dashes.setMatrixAt(n++, m4.makeTranslation(x, G + 0.005, -360 + i * 9));
  dashes.receiveShadow = true;
  group.add(dashes);

  // West side: shophouse row with a five-foot way
  const lights: LocalLightDesc[] = [];
  const W = (x: number, y: number, z: number) => ({ x: x + OX, y, z: z + OZ });
  const tones = [0xd9c7a0, 0xa9c2c4, 0xd6a98c, 0xc9cfa6];
  const facade = tones.map((c) => mat('plaster', { color: c, roughness: 0.85 }, c));
  const wood = mat('timber', { color: 0x5a3f2c, roughness: 0.7 });
  const shopGlow = emissive(0xffc890, 0.8);
  for (let i = 0; i < 24; i++) {
    const z = 60 - i * 6;
    const f = facade[i % 4]!;
    const h = 8 + (i % 3) * 1.2;
    box(f, -43, G, z, 14, 4, 6);
    box(f, -40.5, G + 4, z, 19, h - 4, 6);
    box(f, -31.3, G, z - 3, 0.5, 4, 0.5);
    const rf = box(roof, -40.5, G + h, z, 20, 0.4, 6.1);
    rf.receiveShadow = true;
    for (const dz of [-1.8, 0, 1.8]) box(wood, -30.95, G + 5, z + dz, 0.15, 2.2, 1.1);
    box(i % 2 ? shopGlow : glass, -35.95, G + 0.4, z, 0.1, 2.8, 4.2).castShadow = false;
    if (i % 2 === 0) lights.push({ position: W(-33.5, G + 3.6, z), preset: 'arcade' });
  }

  // Towers
  const towerMats = ([[150, 150, 150], [110, 125, 135], [170, 160, 145], [90, 100, 110]] as [number, number, number][]).map((t, i) => {
    const tx = facadeTextures(11 + i, t);
    const m = new THREE.MeshStandardMaterial({ map: tx.map, emissiveMap: tx.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.45, metalness: 0.2 });
    nightMats.push({ m, k: 0.7 });
    return m;
  });
  for (let i = 0; i < 90; i++) {
    const x = -75 - r() * 850, z = -1100 + r() * 1800;
    const w = 28 + r() * 30, h = 40 + r() * r() * 220;
    box(i % 5 === 0 ? glass : towerMats[i % 4]!, x, G, z, w, h, w * (0.7 + r() * 0.6));
  }
  box(glass, -60, G, -150, 30, 90, 40);
  box(glass, -130, G, 90, 20, 60, 6);
  // Far shore across the water
  box(concrete, 900, -3, -300, 500, 7, 2600);
  box(concrete, -200, -3, -1500, 2600, 7, 400);
  for (let i = 0; i < 60; i++) {
    const east = i < 30;
    const x = east ? 700 + r() * 300 : -800 + r() * 1600, z = east ? -1200 + r() * 1500 : -1350 - r() * 250;
    const w = 30 + r() * 35, h = 30 + r() * 150;
    box(towerMats[i % 4]!, x, G, z, w, h, w);
  }

  // Street lamps and trees
  const lampGlow = emissive(0xffe2c0, 5);
  for (let i = -20; i < 20; i++) for (const s of [-1, 1]) {
    const z = i * 30 + (s > 0 ? 15 : 0), x = -20 + s * 8.6;
    box(metal, x, G, z, 0.22, 9, 0.22);
    box(metal, x - s * 1.1, G + 8.9, z, 2.4, 0.12, 0.12);
    box(lampGlow, x - s * 2.2, G + 8.8, z, 0.7, 0.1, 0.3).castShadow = false;
    lights.push({ position: W(x - s * 2.2, G + 8.6, z), preset: 'street' });
  }
  const leaf = new THREE.MeshStandardMaterial({ color: 0x35502a, roughness: 0.9 });
  const bark = mat('timber', { color: 0x4a4038, roughness: 0.95 });
  const blobs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), leaf, 60 * 7);
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), c = new THREE.Color();
  n = 0;
  for (let i = 0; i < 60; i++) {
    let x = 2 + r() * 44, z = -500 + r() * 800;
    if (Math.abs(z - 16) < 30) z += 70;
    const h = 6 + r() * 4;
    box(bark, x, G, z, 0.6, h, 0.6);
    for (let k = 0; k < 7; k++) {
      p.set(x + (r() - 0.5) * 7, G + h + r() * 2.5, z + (r() - 0.5) * 7);
      s3.set(2.5 + r() * 1.5, 1.8 + r(), 2.5 + r() * 1.5);
      blobs.setMatrixAt(n, m4.compose(p, q, s3));
      blobs.setColorAt(n++, c.setHSL(0.25, 0.3, 0.7 + r() * 0.3));
    }
  }
  blobs.castShadow = blobs.receiveShadow = true;
  group.add(blobs);
  // Promenade lights
  for (let z = -600; z < 600; z += 12) {
    box(metal, 59, G, z, 0.15, 1, 0.15);
    box(lampGlow, 59, G + 1, z, 0.2, 0.15, 0.2).castShadow = false;
    if (z % 24 === 0) lights.push({ position: W(59, G + 1.4, z), preset: 'arcade', range: 8 });
  }
  // Many far lights over the city grid to exercise the light list
  for (let i = 0; i < 3000; i++) lights.push({ position: W(-70 - r() * 900, G + 8, -1100 + r() * 2200), preset: i % 4 ? 'street' : 'window' });
  addLights(lights);
  // Covered walkway along the shophouses.
  addShelter([[-36, -81], [-31, -81], [-31, 63], [-36, 63]].map(([x, z]) => [x + OX, z + OZ] as [number, number]), G + 4.2);

  // Swatches
  SWATCHES.forEach((id, i) => {
    const x = 6 + (i % 6) * 3.2, z = 12 + Math.floor(i / 6) * 6;
    const fb = { color: 0x808080, roughness: 0.6 };
    const m = mat(id, fb);
    box(m, x, G + 0.12, z + 1, 2.6, 0.1, 2.6);
    box(m, x, G + 0.2, z - 0.6, 2.2, 1.8, 0.3);
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.6, 48, 32), m);
    s.position.set(x, G + 0.82, z + 1.2); s.castShadow = s.receiveShadow = true;
    group.add(s);
  });

  // Stand-in kart
  const kart = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color: 0xb3261e, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  box(body, 0, 0.15, 0, 1.1, 0.35, 1.8, kart);
  box(body, 0, 0.5, 0.5, 1.3, 0.08, 0.4, kart).position.y = 0.85;
  box(tyre, 0, 0.45, 0.2, 0.5, 0.5, 0.4, kart);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 16), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.3 }));
  head.position.set(0, 1.15, 0.15); head.castShadow = true; kart.add(head);
  const wg = new THREE.CylinderGeometry(0.25, 0.25, 0.3, 24).rotateZ(Math.PI / 2);
  for (const [x, z] of [[-0.68, -0.6], [0.68, -0.6], [-0.7, 0.6], [0.7, 0.6]] as const) {
    const w = new THREE.Mesh(wg, tyre); w.position.set(x, 0.25, z); w.castShadow = true; kart.add(w);
  }
  kart.position.set(-20, G, 35);
  group.add(kart);

  const boat = new THREE.Group();
  box(wood, 0, -0.4, 0, 3, 1.2, 11, boat);
  box(plaster, 0, 0.8, 0.5, 2.6, 1.6, 6, boat);
  boat.position.set(125, 1, 0);
  group.add(boat);

  // Water
  const wg2 = new THREE.PlaneGeometry(4000, 6000).rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wg2, new THREE.MeshStandardMaterial({ color: 0x24332e, roughness: 0.08, metalness: 0.1 }));
  water.position.set(2050, 1, 0);
  group.add(water);
  group.updateMatrixWorld(true);
  addWaterBody({ kind: 'bay', mesh: water, level: 1 });

  return { group, nightMats, kart, boat };
}
