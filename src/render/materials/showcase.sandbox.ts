import * as THREE from 'three';
import type { SandboxModule } from '../../core/world-types';
import { addLights, type LocalLightDesc } from '../lighting/shared';

const G = 4;
const BOARD = `asphalt asphalt-wet asphalt-worn road-paint concrete concrete-board concrete-floor kerb paving
paving-brick granite granite-polished granite-sett stone marble terracotta-roof brick plaster
plaster-weathered timber timber-deck brushed-metal stainless painted-metal cast-iron aluminium glass-curtain
glass-window glass-plain glass-clear roof-membrane roof-metal grass soil sand rubber
carbon paint plastic fabric foliage bark ceramic-tile terrazzo`.split(/\s+/);
/** Full-size wall and floor samples, 24 m apart along x starting at x = 60. */
const YARD = ['granite', 'stone', 'concrete-board', 'concrete', 'brick', 'plaster-weathered', 'timber', 'stainless', 'brushed-metal', 'aluminium', 'glass-curtain', 'glass-window', 'terracotta-roof', 'ceramic-tile', 'timber-deck', 'granite-sett', 'paving-brick', 'roof-metal'];

/**
 * Material test street: ?scene=materials. The road runs north along x = 0, wet asphalt north of z = -150.
 * Sample board at z = 80, close-up bays at z = 40 and large blocks at z = 300, all east of x = 50.
 * Everything goes through ctx.materials.
 */
const sandbox: SandboxModule = {
  id: 'materials', name: 'Materials', kind: 'material', radius: 60, ground: false,
  view: { pos: { x: 3, y: G + 1.8, z: 10 }, target: { x: -6, y: G + 5, z: -30 }, fov: 60 },
  build(ctx, args) {
    const g = new THREE.Group();
    g.position.y = G;
    const M = (id: string, color?: number) => ctx.materials.get(id, color === undefined ? {} : { color });
    const glow = (color: number, emissiveIntensity: number, kind = 'lamp') => ctx.materials.get('emissive', { color, emissiveIntensity, kind, mode: 'night' });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material | string, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
      const o = new THREE.Mesh(geo, typeof m === 'string' ? M(m) : m);
      o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
    };
    const box = (m: THREE.Material | string, w: number, h: number, d: number, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);
    const inst = (geo: THREE.BufferGeometry, m: THREE.Material, at: number[][]) => {
      const im = new THREE.InstancedMesh(geo, m, at.length), mx = new THREE.Matrix4();
      at.forEach((p, i) => im.setMatrixAt(i, mx.makeTranslation(p[0]!, p[1]!, p[2]!)));
      im.castShadow = im.receiveShadow = true; g.add(im);
    };
    const gable = (w: number, h: number, d: number) => {
      const a = w / 2, b = d / 2;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([-a, 0, -b, -a, 0, b, 0, h, b, -a, 0, -b, 0, h, b, 0, h, -b, a, 0, b, a, 0, -b, 0, h, -b, a, 0, b, 0, h, -b, 0, h, b], 3));
      geo.computeVertexNormals(); return geo;
    };

    box('grass', 2400, 1, 2400, 300, -1.15, -200);
    box('asphalt', 14.4, 0.5, 200, 0, -0.5, -50);
    box('asphalt-wet', 14.4, 0.5, 300, 0, -0.5, -300);
    const dash: number[][] = [];
    for (let z = 45; z > -450; z -= 9) for (const x of [-3.6, 3.6]) dash.push([x, 0.004, z]);
    inst(new THREE.BoxGeometry(0.14, 0.01, 3), M('road-paint'), dash);
    for (const x of [-0.13, 0.13]) box('road-paint', 0.12, 0.01, 500, x, 0, -200);
    for (const s of [-1, 1]) {
      box(M('road-paint', 0xc99a22), 0.12, 0.01, 500, s * 6.8, 0, -200);
      box('kerb', 0.25, 0.4, 500, s * 7.32, -0.25, -200);
      box(s < 0 ? 'paving' : 'granite', 5, 0.4, 500, s * 9.95, -0.25, -200);
    }
    const bol: number[][] = [], poles: number[][] = [], heads: number[][] = [];
    for (let z = 30; z > -120; z -= 3) bol.push([7.9, 0.6, z]);
    for (let z = 20; z > -450; z -= 30) for (const s of [-1, 1]) { poles.push([s * 7.8, 4.5, z + s * 5]); heads.push([s * 7.2, 9, z + s * 5]); }
    inst(new THREE.CylinderGeometry(0.09, 0.1, 0.95, 20), M('stainless'), bol);
    inst(new THREE.CylinderGeometry(0.08, 0.13, 9, 12), M('painted-metal', 0x5d6568), poles);
    inst(new THREE.BoxGeometry(1.4, 0.14, 0.4), glow(0xffdcb0, 5), heads);
    const lights: LocalLightDesc[] = heads.map((p) => ({ position: { x: p[0]!, y: G + 8.7, z: p[2]! }, preset: 'street' }));
    const release = addLights(lights);

    // West side, lit in the morning.
    const tones = [0xd8cba8, 0xa9c6c4, 0xdcb090, 0xd2d2c8, 0xc8cfa8, 0xc7b8c8];
    const wins: number[][] = [], frames: number[][] = [], sills: number[][] = [];
    for (let i = 0; i < 12; i++) {
      const z = 30 - i * 6, f = M(i === 5 ? 'plaster-weathered' : 'plaster', tones[i % 6]);
      box(f, 14, 9.5, 6, -21.5, 0, z);
      box(f, 2, 5.7, 6, -13.5, 3.8, z);
      box(f, 0.5, 3.8, 0.5, -12.75, 0, z + 3);
      box(f, 0.3, 0.25, 6, -12.4, 9.5, z);
      box('timber', 0.1, 2.8, 3.6, -14.46, 0.15, z);
      box('terrazzo', 2, 0.02, 6, -13.5, 0.15, z);
      add(gable(16.4, 2.4, 6.02), 'terracotta-roof', -20.5, 9.5, z);
      for (const o of [-1.7, 0, 1.7]) { wins.push([-12.44, 6.3, z + o]); frames.push([-12.47, 6.3, z + o]); sills.push([-12.4, 5.25, z + o]); }
    }
    inst(new THREE.BoxGeometry(0.08, 2.1, 1.15), M('timber', 0x5a3c2a), frames);
    inst(new THREE.BoxGeometry(0.1, 1.9, 0.95), M('glass-window'), wins);
    inst(new THREE.BoxGeometry(0.3, 0.1, 1.3), M('plaster'), sills);

    box('concrete-board', 20, 26, 30, -23, 0, -58);
    for (let f = 1; f < 7; f++) { box('concrete', 0.7, 0.35, 30, -12.7, f * 3.6, -58); box('glass-window', 0.1, 1.7, 24, -12.97, f * 3.6 + 1.1, -58); }
    box('brick', 18, 14, 20, -22, 0, -85);
    box('stone', 18.3, 1, 20.3, -22, 0, -85);
    for (let f = 0; f < 3; f++) for (let c = 0; c < 6; c++) box('glass-window', 0.1, 2, 1.3, -12.97, 2 + f * 3.8, -77.5 - c * 3);
    box('stone', 18, 18, 28, -22, 0, -112);
    for (let f = 0; f < 4; f++) for (let c = 0; c < 7; c++) box('glass-window', 0.1, 2.4, 1.8, -12.97, 1.8 + f * 4, -100.5 - c * 3.8);

    // East side granite base and towers on both sides further north.
    box('granite', 24, 12, 60, 25, 0, -20);
    box('glass-window', 0.1, 3.4, 52, 12.97, 0.6, -20);
    box('brushed-metal', 2.4, 0.25, 30, 11.8, 4.5, -20);
    box('glass-curtain', 30, 110, 36, 30, 12, -22);
    const tints = [0x5b6c75, 0x4c5a6a, 0x566a68, 0x6b6660, 0x707a80];
    let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) {
      const side = i % 2 ? 1 : -1, near = i < 20;
      const w = 24 + r() * 22, h = 50 + r() * (near ? 110 : 180);
      const x = side * (near ? 34 + r() * 10 : 80 + r() * 500), z = near ? (side > 0 ? -80 : -160) - i * 22 : -200 - r() * 900;
      box(M('glass-curtain', tints[i % 5]), w, h, w, x, 0, z).rotation.y = i % 3 === 0 ? 0.4 : 0;
    }

    // Sample board.
    BOARD.forEach((id, i) => {
      const x = 60 + (i % 11) * 2.1, y = 8 - Math.floor(i / 11) * 2.1;
      box(id, 2, 2, 0.1, x + 1, y - 1.9, 80);
      add(new THREE.SphereGeometry(0.4, 40, 28), id, x + 1.45, y - 1.15, 80.5);
    });
    for (let i = 0; i < YARD.length; i++) {
      const id = YARD[i]!, x = 60 + i * 24;
      box(id, 16, 10, 4, x + 8, 0, 38);
      box(id.startsWith('glass') ? 'granite' : id, 16, 0.1, 14, x + 8, 0, 47);
      if (id === 'terracotta-roof') add(new THREE.BoxGeometry(12, 0.2, 8), id, x + 9, 2.2, 44).rotation.x = 0.5;
      else if (!id.startsWith('glass')) { box(id, 16, 0.3, 0.6, x + 8, 4, 40.3); add(new THREE.SphereGeometry(0.6, 40, 28), id, x + 6, 0.7, 43); }
    }
    // Block-sized samples for judging repetition from about 100 m.
    const far: [string, number, number, number, number][] = [
      ['glass-curtain', 150, 80, 30, 230], ['stainless', 205, 45, 30, 240], ['stone', 100, 30, 40, 270],
      ['brick', 260, 24, 40, 275], ['concrete', 300, 40, 30, 230], ['granite', 310, 16, 36, 285],
    ];
    for (const [id, x, h, w, z] of far) box(id, w, h, 24, x, 0, z);
    box('granite', 250, 0.2, 70, 195, 0, 330);
    box('timber-deck', 50, 0.3, 40, 255, 0, 330);
    for (let i = 0; i < 4; i++) add(gable(22, 4, 40), 'terracotta-roof', 100 + i * 24, 1, 330);
    box('timber', 30, 12, 10, 195, 0, 300);

    // Mover for checking object-space props.
    const kart = new THREE.Group(); kart.position.set(3, 0, 20); kart.rotation.y = 0.3; g.add(kart);
    add(new THREE.BoxGeometry(1.3, 0.4, 2), 'paint', 0, 0.45, 0, kart);
    add(new THREE.BoxGeometry(1.4, 0.06, 0.5), 'carbon', 0, 0.9, 0.8, kart);
    add(new THREE.SphereGeometry(0.3, 24, 16), 'plastic', 0, 1, 0.1, kart);
    add(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 16).rotateZ(Math.PI / 2), 'metal', 0, 0.5, -1.1, kart);
    for (const x of [-0.8, 0.8]) for (const z of [-0.65, 0.65]) add(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 20).rotateZ(Math.PI / 2), 'rubber', x, 0.3, z, kart);
    g.updateMatrixWorld(true);
    return { object: g, dispose: release, update(f) {
      if (!args.has('drive')) return;
      kart.position.z = 20 - ((f.time * 3) % 150); kart.rotation.y = Math.sin(f.time) * 0.3;
    } };
  },
};
export default sandbox;
