/** ?sandbox=crowds-service — a small venue populated only through the 'crowds' service. &pass=1 adds a kart pass. */
import * as THREE from 'three';
import type { FrameInfo, SandboxModule, WorldContext } from '../../../core/world-types';
import type { CrowdSpot, CrowdsService } from '../api';
import type { CrowdHost } from './host';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

async function build(ctx: WorldContext, args: URLSearchParams) {
  const root = new THREE.Group();
  const M = (c: number, n = 'concrete') => ctx.materials.get(n, { color: c });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, parent: THREE.Object3D = root, n?: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c, n)); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  let own: CrowdHost | null = null, host = (window as any).__crowds?.host as CrowdHost | undefined;
  if (!host || !ctx.services.get('crowds')) {
    host = own = new (await import('./host')).CrowdHost(ctx, { ground: () => 0 });
    host.expose();
  }
  host.focusOverride = { x: 0, y: 0, z: 0 };
  const svc = ctx.services.get<CrowdsService>('crowds')!;

  box(44, 0.04, 30, 0, -0.03, -2, 0x8f8a82);
  const spots: CrowdSpot[] = [];
  // Tables with four eaters each.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = -17 + i * 3.4, z = -10 + j * 3.6;
    box(1.1, 0.05, 1.1, x, 0.72, z, 0x9a7b5a, root, 'wood'); box(0.15, 0.72, 0.15, x, 0, z, 0x555555);
    for (let k = 0; k < 4; k++) {
      const h = (k * Math.PI) / 2, px = x + Math.sin(h) * 0.9, pz = z + Math.cos(h) * 0.9;
      box(0.42, 0.45, 0.42, px, 0, pz, 0x6b6b70);
      spots.push({ pos: v(px, 0, pz), heading: h, pose: (i + j + k) % 4 ? 'eat' : 'sit', seatHeight: 0.45 });
    }
  }
  // Counter and queue.
  box(5, 1.05, 0.8, -13, 0, -14, 0x6f7f80);
  spots.push({ pos: v(-13, 0, -14.9), heading: Math.PI, pose: 'work', style: 'staff', pinned: true });
  for (let k = 0; k < 6; k++) spots.push({ pos: v(-13, 0, -13.1 + k * 0.9 + (k ? 0.2 : 0)), heading: 0, pose: k ? 'queue' : 'wait' });
  // Benches.
  for (let b = 0; b < 2; b++) {
    box(3, 0.45, 0.5, -6 + b * 4, 0, 2.2, 0x7a6450, root, 'wood');
    for (let k = 0; k < 4; k++) spots.push({ pos: v(-7.1 + b * 4 + k * 0.72, 0, 2.2), heading: Math.PI, pose: (['sit', 'sitphone', 'sit', 'drink'] as const)[(k + b) % 4], seatHeight: 0.45 });
  }
  // Mezzanine, stairs and escalators.
  const H = 3.6, run = 6.2, z0 = -3.8;
  box(12, 0.3, 6, 12, H - 0.3, -13, 0x8a857c); box(12, H - 0.3, 6, 12, 0, -13, 0x77736c);
  for (let k = 0; k < 20; k++) box(3, (H / 20) * (k + 1), run / 20, 8.5, 0, z0 - (k + 0.5) * (run / 20), k & 1 ? 0xa29d94 : 0x9b968d);
  const ang = Math.atan2(H, run), L = Math.hypot(H, run);
  for (const x of [12.5, 14]) {
    const e = box(1, 0.2, L, x, H / 2 - 0.2, z0 - run / 2, 0x3c3f44, root, 'metal'); e.rotation.x = ang;
    for (const s of [-0.6, 0.6]) { const r = box(0.12, 0.9, L, x + s, H / 2 - 0.3, z0 - run / 2, 0x9aa5ad, root, 'metal'); r.rotation.x = ang; }
  }
  box(1.6, 2, 1.6, 3, 0, -8, 0x6d7d6a);
  // Entrances hide where people appear and leave.
  const gate = (x: number, y: number, z: number, w: number, d: number) => box(w, 2.6, d, x, y, z, 0x5d6268);
  gate(13.25, 0, z0 + 3.2, 3.4, 2); gate(13.25, H, z0 - run - 3.2, 3.4, 2);
  gate(-21, 0, 0.2, 2, 3.4); gate(21, 0, 0.2, 2, 3.4);

  // Moving carriage.
  box(60, 0.02, 0.2, 0, 0, -21, 0x333333); box(60, 0.02, 0.2, 0, 0, -19.4, 0x333333);
  const car = new THREE.Group(); box(12, 0.5, 3.2, 0, 0, 0, 0x8c2f2f, car); box(12, 0.6, 0.1, 0, 0.5, -1.55, 0xb8bcc0, car); box(10, 0.05, 0.05, 0, 2.6, 0, 0xcccccc, car);
  box(9, 0.45, 0.45, 0, 0.5, -1.2, 0x4a6a8a, car);
  car.position.set(0, 0, -20.2); root.add(car);

  const hs = [
    svc.place({ id: 'sb:seats', owner: 'crowds', count: 44, style: 'hawker', indoor: true, spots, fixedCount: true }),
    svc.place({
      id: 'sb:levels', owner: 'crowds', count: 26, style: 'commuter', fixedCount: true, paths: [
        { points: [v(8.5, 0, z0), v(8.5, H, z0 - run)], width: 2.8, both: true, kind: 'stairs', weight: 3, recycle: false },
        { points: [v(12.5, 0, z0 + 3), v(12.5, 0, z0), v(12.5, H, z0 - run), v(12.5, H, z0 - run - 3)], kind: 'escalator', speed: 0.6, weight: 1.5 },
        { points: [v(14, H, z0 - run - 3), v(14, H, z0 - run), v(14, 0, z0), v(14, 0, z0 + 3)], kind: 'escalator', speed: 0.6, weight: 1.5 },
        { points: [v(-21, 0, 0.2), v(21, 0, 0.2)], width: 2.5, both: true, weight: 5 },
      ],
    }),
    svc.place({ id: 'sb:court', owner: 'crowds', count: 36, style: 'shopper', fixedCount: true, areas: [{ ring: rect(-3, -14, 6, -2.5), holes: [rect(1.8, -9.2, 4.2, -6.8)], y: 0, roam: 0.45 }] }),
    svc.place({ id: 'sb:upper', owner: 'crowds', count: 10, style: 'tourist', fixedCount: true, areas: [{ ring: rect(15.5, -15.5, 17.8, -10.5), y: H, roam: 0.3 }] }),
    svc.place({
      id: 'sb:car', owner: 'transit', count: 16, style: 'commuter', indoor: true, fixedCount: true, parent: car, lighting: { indoor: 0.6, skyVis: 0.4, irradiance: [1.2, 1.15, 1.05] },
      spots: Array.from({ length: 16 }, (_, k): CrowdSpot => k < 10 ? { pos: v(-4 + k * 0.9, 0.5, -1.2), heading: Math.PI, pose: k % 3 ? 'sit' : 'sitphone' } : { pos: v(-4 + (k - 10) * 1.6, 0.5, 0.4), heading: k % 2 ? 0 : Math.PI, pose: 'hold' }),
    }),
  ];
  if (args.get('pass') === '1') host.kartPass([-30, 0.2], [30, 0.2], 7, { loop: true, y: 0, delay: 1 });
  (window as any).__crowds.handles = hs;
  host.sim.update(0);
  return {
    object: root,
    update(f: FrameInfo) {
      const a = f.time * 0.25;
      car.position.x = Math.sin(a) * 12; car.rotation.y = Math.sin(a * 0.7) * 0.06;
      if (own) { own.update(f); own.draw(f.time, f.dt); }
    },
    dispose() { hs.forEach((h) => h.release()); own?.dispose(); },
  };
}

export default { id: 'crowds-service', name: 'Crowds placement service', kind: 'other', radius: 24, view: { pos: v(-1, 11, 17), target: v(0, 0, -7), fov: 58 }, build } satisfies SandboxModule;
