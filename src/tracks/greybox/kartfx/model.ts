import * as THREE from 'three';
import { Kit, RIG, carbon, fabric, gloss, glow, loft, metal, paint, rubber, type Surf, type V3 } from './shared';

/** primary, secondary, accent, suit */
export const LIVERIES: readonly [number, number, number, number][] = [
  [0x0f8c8a, 0xe8dcc4, 0xf06a4f, 0x5e4331],
  [0x2f5bd0, 0xeadfc0, 0xf2c14e, 0x1c1d20],
  [0x1e9e5a, 0xe6e4dc, 0x2a2f33, 0x3a3f44],
  [0xc2307e, 0xefe3cc, 0xd9a93a, 0x3a3f44],
  [0x7a4fc4, 0xc9c3b0, 0xe8a33a, 0x8a8c78],
  [0xe0662a, 0x1f4a3a, 0xc8282e, 0xc98a2e],
  [0xd9a21b, 0x33363b, 0xf2efe6, 0x3a3f44],
  [0x4aa8de, 0x6b4a32, 0xc9a24a, 0x8c6e4e],
  [0xc4303a, 0x22304a, 0xd8c9a0, 0x5d6140],
  [0xa6cf3a, 0xdaddd8, 0x2b2f35, 0x59606a],
  [0xe9e6df, 0x20262b, 0x20262b, 0x3a3f44],
  [0x20262b, 0xe9e6df, 0xe9e6df, 0x59606a],
];

export const PIVOTS: { chassis: V3; hips: V3; neck: V3; yoke: V3 } = {
  chassis: [0, 0.3, 0],
  hips: [0, 0.46, 0.2],
  neck: [0, 0.98, 0.16],
  yoke: [0, 0.76, -0.2],
};
export const YOKE_TILT = 0.42; // radians the wheel face leans back from vertical

const sides = [-1, 1] as const;

function wheel(r: number, w: number, rim: Surf): THREE.BufferGeometry {
  const k = new Kit();
  const hw = w / 2;
  const rr = r * 0.64;
  const prof: [number, number][] = [
    [rr * 0.98, -hw + 0.01], [r * 0.8, -hw], [r * 0.93, -hw + 0.008], [r * 0.99, -hw + 0.03],
    [r, -hw * 0.4], [r, hw * 0.4],
    [r * 0.99, hw - 0.03], [r * 0.93, hw - 0.008], [r * 0.8, hw], [rr * 0.98, hw - 0.01],
  ];
  const lathe = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 22);
  k.add(lathe, rubber(), [0, 0, 0], [0, 0, -Math.PI / 2]);
  k.rod(carbon(0x18191b), [-hw + 0.04, 0, 0], [hw - 0.04, 0, 0], rr, rr, 18);
  for (const s of sides) {
    k.add(new THREE.TorusGeometry(rr, 0.014, 4, 20), metal(0xc8ccd2, 0.22), [s * (hw - 0.014), 0, 0], [0, Math.PI / 2, 0]);
    // Sidewall band.
    k.add(new THREE.TorusGeometry(r * 0.81, 0.006, 3, 20), fabric(0x8a8d92), [s * (hw - 0.004), 0, 0], [0, Math.PI / 2, 0]);
    k.rod(metal(0x66696e, 0.4), [s * (hw - 0.045), 0, 0], [s * (hw - 0.035), 0, 0], rr * 0.82, rr * 0.82, 12);
    k.rod(metal(), [s * (hw - 0.04), 0, 0], [s * (hw - 0.008), 0, 0], rr * 0.28, rr * 0.18, 10);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.rod(i === 0 ? metal(0xe8e8e8) : rim, [s * (hw - 0.022), Math.cos(a) * rr * 0.2, Math.sin(a) * rr * 0.2],
        [s * (hw - 0.026), Math.cos(a + 0.25) * rr, Math.sin(a + 0.25) * rr], 0.02, 0.014, 4);
    }
    // Tread scuffs make rotation readable from behind.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.box(rubber(0x2c2d30), [s * hw * 0.55, Math.cos(a) * r * 0.996, Math.sin(a) * r * 0.996], [hw * 0.45, 0.003, 0.035], [a, s * 0.4, 0]);
    }
  }
  return k.build();
}

function chassis(v: number): THREE.BufferGeometry {
  const [A, B, C, D] = LIVERIES[v];
  const P = paint(A), S = paint(B), X = paint(C), suit = fabric(D);
  const k = new Kit();
  const { frontWheel: F, rearWheel: R, exhaust: E } = RIG;
  const style = v % 3;

  // Floor pan and splitter.
  k.add(loft([[-1.0, 0, 0.12, 0.3, 0.02], [-0.85, 0, 0.12, 0.5, 0.025], [-0.4, 0, 0.12, 0.44, 0.03], [-0.2, 0, 0.12, 0.66, 0.03], [0.3, 0, 0.12, 0.66, 0.03], [0.45, 0, 0.13, 0.42, 0.03], [0.95, 0, 0.2, 0.4, 0.03]], 6, 12, 2), carbon());

  // Nose and tub.
  k.add(loft([[-0.99, 0, 0.22, 0.1, 0.05], [-0.9, 0, 0.25, 0.22, 0.09], [-0.65, 0, 0.32, 0.26, 0.13], [-0.38, 0, 0.42, 0.3, 0.19], [-0.2, 0, 0.4, 0.36, 0.19], [0.2, 0, 0.31, 0.38, 0.14], [0.6, 0, 0.33, 0.36, 0.15], [0.9, 0, 0.34, 0.26, 0.1]]), P);
  // Cockpit opening.
  k.add(loft([[-0.16, 0, 0.55, 0.18, 0.04], [0.0, 0, 0.47, 0.29, 0.04], [0.35, 0, 0.45, 0.28, 0.04]], 3), fabric(0x17181a));
  // Nose stripes and cowl.
  for (const s of sides) k.add(loft([[-0.93, s * 0.05, 0.325, 0.015, 0.012], [-0.65, s * 0.07, 0.443, 0.035, 0.014], [-0.38, s * 0.09, 0.6, 0.045, 0.014], [-0.22, s * 0.1, 0.59, 0.04, 0.012]], 2.5, 8), S);
  k.add(loft([[-0.48, 0, 0.55, 0.2, 0.02], [-0.36, 0, 0.63, 0.24, 0.07], [-0.27, 0, 0.64, 0.2, 0.04]], 2.4), gloss(0x141a20));

  // Front wing.
  k.add(loft([[-0.97, 0, 0.17, 0.36, 0.02], [-0.9, 0, 0.18, 0.6, 0.035], [-0.82, 0, 0.2, 0.62, 0.025]], 4, 12), P);
  k.add(loft([[-0.86, 0, 0.18, 0.6, 0.02], [-0.83, 0, 0.26, 0.56, 0.015]], 4, 10, 1), X);

  for (const s of sides) {
    // Headlamps.
    k.rod(carbon(), [s * 0.12, 0.24, -0.84], [s * 0.34, 0.25, -0.84], 0.04);
    k.add(loft([[-0.9, s * 0.33, 0.25, 0.06, 0.06], [-0.84, s * 0.33, 0.25, 0.07, 0.07], [-0.74, s * 0.3, 0.25, 0.02, 0.02]], 2.2, 12, 2), P);
    k.ball(glow(0xfff1d6, 1.6), [s * 0.33, 0.25, -0.905], [0.046, 0.046, 0.02]);
    // Side pods.
    const px = s * 0.52;
    k.add(loft([[-0.4, px, 0.3, 0.13, 0.09], [-0.28, s * 0.54, 0.31, 0.17, 0.14], [0.05, s * 0.53, 0.3, 0.17, 0.14], [0.32, s * 0.46, 0.27, 0.1, 0.1], [0.42, s * 0.4, 0.25, 0.05, 0.06]], 3.2), P);
    k.add(loft([[-0.415, px, 0.3, 0.1, 0.065], [-0.38, px, 0.3, 0.1, 0.065]], 3, 12, 1), rubber(0x0c0c0d));
    k.add(loft([[-0.34, s * 0.66, 0.27, 0.03, 0.03], [-0.15, s * 0.685, 0.28, 0.035, 0.045], [0.12, s * 0.67, 0.28, 0.035, 0.04], [0.32, s * 0.54, 0.26, 0.03, 0.02]], 3, 8), S);
    k.add(loft([[-0.3, s * 0.54, 0.44, 0.05, 0.015], [0.0, s * 0.53, 0.44, 0.07, 0.015], [0.25, s * 0.48, 0.385, 0.03, 0.012]], 3, 8), X);
    for (let i = 0; i < 3; i++) k.box(carbon(0x121314), [s * 0.705, 0.34, -0.12 + i * 0.09], [0.012, 0.06, 0.05], [0.5, 0, 0]);
    // Lift points.
    for (const z of [-RIG.lift.z + 0.3, RIG.lift.z - 0.3]) k.add(new THREE.TorusGeometry(0.035, 0.012, 6, 12), metal(0xd0a040), [s * 0.4, z < 0 ? 0.47 : 0.47, z], [-Math.PI / 2, 0, 0]);
    // Suspension arms.
    k.rod(metal(0x55585e), [s * 0.2, 0.2, F.z - 0.1], [s * 0.56, F.y, F.z], 0.018);
    k.rod(metal(0x55585e), [s * 0.25, 0.24, F.z + 0.14], [s * 0.56, F.y + 0.03, F.z], 0.018);
    k.rod(metal(0x8a8e94), [s * 0.3, R.y, R.z], [s * 0.5, R.y, R.z], 0.03);
    // Exhaust.
    k.rod(metal(0x9a8f86, 0.3), [s * 0.14, 0.42, 0.6], [s * E.x, E.y, E.z], 0.045, 0.06, 14);
    k.rod(rubber(0x050505), [s * E.x, E.y, E.z - 0.01], [s * E.x, E.y, E.z + 0.004], 0.046, 0.046, 12);
    k.add(new THREE.TorusGeometry(0.056, 0.01, 6, 16), metal(0x7c86b0, 0.25), [s * E.x, E.y, E.z]);
    // Legs.
    k.rod(suit, [s * 0.11, 0.5, 0.18], [s * 0.15, 0.58, -0.06], 0.085, 0.07);
    k.ball(suit, [s * 0.15, 0.58, -0.06], 0.07, undefined, 10);
    k.rod(suit, [s * 0.15, 0.58, -0.06], [s * 0.13, 0.5, -0.24], 0.068, 0.055);
    // Diffuser fins.
    for (let i = 0; i < 2; i++) k.box(carbon(0x15161a), [s * (0.12 + i * 0.16), 0.15, 0.86], [0.015, 0.1, 0.22], [-0.25, 0, 0]);
  }

  // Rear.
  k.add(loft([[0.36, 0, 0.46, 0.3, 0.12], [0.55, 0, 0.5, 0.3, 0.13], [0.8, 0, 0.44, 0.24, 0.08]], 3), carbon(0x2e3136));
  for (let i = 0; i < 4; i++) k.box(metal(0x8d9298), [0, 0.62 - i * 0.022, 0.6 + i * 0.05], [0.26, 0.02, 0.025], [0.4, 0, 0]);
  k.add(loft([[0.84, 0, 0.3, 0.42, 0.06], [0.96, 0, 0.3, 0.44, 0.065], [0.985, 0, 0.3, 0.4, 0.05]], 4, 12, 2), P);
  k.box(carbon(0x111214), [0, 0.32, 0.982], [0.74, 0.05, 0.02]);
  k.box(glow(0xff2a1e, 2.2), [0, 0.32, 0.988], [0.7, 0.026, 0.02]);

  // Seat back and roll hoop.
  k.add(loft([[0.36, 0, 0.7, 0.24, 0.3], [0.43, 0, 0.7, 0.25, 0.32], [0.48, 0, 0.66, 0.2, 0.26]], 3.5, 14, 2), carbon(0x202226));
  k.add(new THREE.TorusGeometry(0.27, 0.028, 8, 20, Math.PI), metal(), [0, 0.82, 0.5]);
  for (const s of sides) k.rod(metal(), [s * 0.27, 0.82, 0.5], [s * 0.27, 0.5, 0.5], 0.028);
  k.add(loft([[0.44, 0, 1.08, 0.08, 0.07], [0.56, 0, 1.04, 0.1, 0.09], [0.85, 0, 0.62, 0.04, 0.03]], 2.4, 12), P);
  k.add(new THREE.CircleGeometry(0.055, 12), rubber(0x080808), [0, 1.08, 0.438], [0, Math.PI, 0]);

  // Rear aero varies per livery.
  if (style === 0) {
    k.add(loft([[0.74, 0, 0.8, 0.66, 0.02], [0.86, 0, 0.81, 0.68, 0.035], [0.98, 0, 0.86, 0.66, 0.018]], 3.5, 12), S);
    k.add(loft([[0.9, 0, 0.84, 0.64, 0.012], [0.98, 0, 0.875, 0.64, 0.018]], 3, 8, 1), X);
    for (const s of sides) {
      k.add(loft([[0.7, s * 0.68, 0.78, 0.015, 0.06], [0.85, s * 0.68, 0.8, 0.018, 0.13], [1.0, s * 0.68, 0.82, 0.015, 0.13]], 3, 8, 2), P);
      k.rod(carbon(), [s * 0.28, 0.5, 0.66], [s * 0.3, 0.8, 0.84], 0.025, 0.02);
    }
  } else if (style === 1) {
    for (const s of sides) {
      k.add(loft([[0.45, s * 0.36, 0.45, 0.03, 0.03], [0.7, s * 0.4, 0.66, 0.035, 0.16], [0.98, s * 0.46, 0.78, 0.025, 0.14]], 3, 10), P);
      k.add(loft([[0.6, s * 0.39, 0.72, 0.04, 0.02], [0.8, s * 0.43, 0.85, 0.036, 0.025], [0.99, s * 0.46, 0.9, 0.03, 0.025]], 3, 8), X);
      k.rod(metal(), [s * 0.42, 0.4, 0.92], [s * 0.44, 0.7, 0.94], 0.02);
    }
    k.add(loft([[0.82, 0, 0.7, 0.42, 0.015], [0.95, 0, 0.73, 0.45, 0.02]], 3, 8, 1), S);
  } else {
    for (const s of sides) k.rod(metal(0x9da2a8), [s * 0.3, 0.45, 0.75], [s * 0.32, 0.68, 0.86], 0.025);
    k.add(loft([[0.72, 0, 0.68, 0.6, 0.02], [0.86, 0, 0.7, 0.64, 0.04], [0.99, 0, 0.78, 0.6, 0.02]], 4, 12), X);
    for (const s of sides) k.add(loft([[0.42, s * 0.61, 0.45, 0.09, 0.015], [0.52, s * 0.61, 0.51, 0.11, 0.025], [0.62, s * 0.61, 0.53, 0.11, 0.025], [0.72, s * 0.61, 0.51, 0.11, 0.025], [0.82, s * 0.61, 0.45, 0.09, 0.015]], 3, 10), P);
  }

  // Steering column.
  k.rod(metal(0x70747a), [0, 0.55, -0.42], PIVOTS.yoke, 0.025);
  return k.build(PIVOTS.chassis);
}

function torso(v: number): THREE.BufferGeometry {
  const [A, B, C, D] = LIVERIES[v];
  const suit = fabric(D), panel = fabric(A);
  const k = new Kit();
  k.ball(suit, [0, 0.5, 0.2], [0.2, 0.12, 0.15]);
  k.ball(suit, [0, 0.72, 0.21], [0.21, 0.26, 0.14], [-0.12, 0, 0], 14);
  k.ball(panel, [0, 0.82, 0.2], [0.235, 0.12, 0.15], [-0.12, 0, 0], 14);
  // Harness.
  for (const s of sides) {
    k.box(fabric(C), [s * 0.08, 0.7, 0.075], [0.045, 0.24, 0.03], [0.0, 0, s * -0.1]);
    k.ball(panel, [s * 0.22, 0.85, 0.19], 0.085, undefined, 12);
    k.ball(carbon(A), [s * 0.25, 0.88, 0.19], [0.07, 0.06, 0.09], undefined, 10);
    // Upper arm.
    k.rod(suit, [s * 0.23, 0.85, 0.18], [s * 0.25, 0.7, 0.04], 0.065, 0.055);
    k.ball(suit, [s * 0.25, 0.7, 0.04], 0.056, undefined, 10);
  }
  k.rod(carbon(0x1d1f22), [0, 0.92, 0.18], [0, 1.02, 0.16], 0.08, 0.07, 12);
  k.add(new THREE.TorusGeometry(0.1, 0.035, 8, 16), carbon(0x2a2c30), [0, 0.94, 0.18], [Math.PI / 2, 0, 0]);
  return k.build(PIVOTS.hips);
}

function head(v: number): THREE.BufferGeometry {
  const [A, B, C] = LIVERIES[v];
  const main = gloss(v % 2 ? B : A === 0x20262b ? B : 0xece8df);
  const trim = gloss(A);
  const k = new Kit();
  k.ball(main, [0, 1.18, 0.15], [0.2, 0.215, 0.23], undefined, 24);
  // Crown band.
  k.add(new THREE.SphereGeometry(1, 10, 12, -0.16 + Math.PI / 2, 0.32, 0, Math.PI * 0.62), trim, [0, 1.18, 0.15], [0, 0, 0], [0.206, 0.22, 0.236]);
  k.add(new THREE.SphereGeometry(1, 10, 12, Math.PI * 1.5 - 0.22, 0.44, 0, Math.PI * 0.4), trim, [0, 1.18, 0.15], [0, 0, 0], [0.206, 0.22, 0.236]);
  // Side flashes and rear spoiler.
  for (const s of sides) k.ball(trim, [s * 0.11, 1.14, 0.24], [0.09, 0.06, 0.13], [0.35, s * 0.6, 0], 12);
  k.add(loft([[0.26, 0, 1.32, 0.1, 0.02], [0.36, 0, 1.3, 0.12, 0.025], [0.4, 0, 1.31, 0.1, 0.01]], 3, 10, 2), gloss(C));
  // Visor: sphere phi 1.5pi faces -Z.
  k.add(new THREE.SphereGeometry(1, 16, 6, Math.PI * 1.5 - 1.2, 2.4, Math.PI * 0.4, Math.PI * 0.2), { color: 0x6a5030, rough: 0.1, metal: 0.9, coat: 1 }, [0, 1.18, 0.15], [0, 0, 0], [0.212, 0.226, 0.246]);
  k.ball(main, [0, 1.06, 0.04], [0.14, 0.07, 0.12], undefined, 14);
  k.box(gloss(C), [0, 1.06, -0.077], [0.1, 0.03, 0.02]);
  for (const s of sides) k.rod(carbon(), [s * 0.19, 1.17, 0.12], [s * 0.212, 1.17, 0.12], 0.03, 0.025);
  return k.build(PIVOTS.neck);
}

/** Steering wheel with gloved hands and forearms, in the wheel plane (XY), +Z toward the driver. */
function yoke(v: number): THREE.BufferGeometry {
  const [A, , C, D] = LIVERIES[v];
  const k = new Kit();
  k.add(new THREE.TorusGeometry(0.15, 0.024, 8, 24), rubber(0x222326));
  k.rod(metal(), [0, 0, -0.03], [0, 0, 0.02], 0.05, 0.05);
  k.box(gloss(C), [0, 0.15, 0], [0.04, 0.05, 0.052]);
  for (const s of sides) {
    k.rod(carbon(), [0, 0, 0], [s * 0.15, 0.02, 0], 0.02);
    k.ball(fabric(A), [s * 0.155, 0.03, 0.01], [0.05, 0.065, 0.06], undefined, 12);
    // Tilt is applied by the parent; undo it so forearms run back to the elbows.
    k.rod(fabric(D), [s * 0.17, 0.02, 0.04], [s * 0.25, -0.15, 0.2], 0.045, 0.055);
  }
  return k.build();
}

export interface KartModel {
  chassis: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  yoke: THREE.BufferGeometry;
}

export function variantIndex(v: number): number {
  const n = LIVERIES.length;
  return ((Math.floor(v) % n) + n) % n;
}

export function buildKartModel(v: number): KartModel {
  return { chassis: chassis(v), torso: torso(v), head: head(v), yoke: yoke(v) };
}

export function buildWheels() {
  const rim = metal(0x8c7a52, 0.3);
  const { frontWheel: F, rearWheel: R } = RIG;
  return { front: wheel(F.r, F.w, rim), rear: wheel(R.r, R.w, rim) };
}

/** Skip, the recovery carrier: a stout orange flying tug with four ducted rotors. Modelled around its own centre. */
export function buildCarrier() {
  const orange = paint(0xf26b1d), dark = carbon(0x1e1f21), cream = gloss(0xefe6d2);
  const k = new Kit();
  k.add(loft([[-0.55, 0, 0.02, 0.06, 0.06], [-0.4, 0, 0, 0.24, 0.17], [0, 0, -0.02, 0.32, 0.22], [0.4, 0, 0, 0.28, 0.18], [0.5, 0, 0.02, 0.2, 0.12]], 2.8), orange);
  k.add(loft([[-0.56, 0, 0.03, 0.07, 0.04], [-0.4, 0, 0.02, 0.26, 0.05], [0, 0, 0.0, 0.34, 0.05], [0.42, 0, 0.02, 0.3, 0.05], [0.53, 0, 0.04, 0.21, 0.04]], 2.8), rubber());
  k.add(loft([[-0.22, 0, 0.22, 0.12, 0.08], [-0.1, 0, 0.26, 0.18, 0.13], [0.2, 0, 0.26, 0.18, 0.13], [0.28, 0, 0.22, 0.14, 0.09]], 4), cream);
  k.add(loft([[-0.235, 0, 0.29, 0.1, 0.04], [-0.1, 0, 0.3, 0.19, 0.05], [0.15, 0, 0.3, 0.19, 0.05]], 4, 12), { color: 0x1b3040, rough: 0.1, metal: 0.8, coat: 1 });
  k.rod(dark, [0, 0.3, 0.32], [0, 0.55, 0.34], 0.08, 0.065);
  k.rod(glow(0xffc040, 1.5), [0, 0.46, 0.335], [0, 0.5, 0.338], 0.074, 0.072);
  k.ball(glow(0xffd060, 2.5), [0, 0.43, 0.02], 0.05);
  k.rod(dark, [0, -0.18, 0], [0, -0.3, 0], 0.12, 0.08);
  k.box(glow(0x30e0c0, 2), [0, 0.1, 0.51], [0.22, 0.04, 0.03]);
  for (const s of sides) {
    k.ball(glow(0xfff2c8, 2), [s * 0.13, 0.1, -0.46], [0.05, 0.05, 0.04]);
    for (const f of sides) {
      const [x, , z] = [s * ROTOR.x, 0, f * ROTOR.z];
      k.rod(dark, [s * 0.2, 0, f * 0.2], [x, 0, z], 0.04);
      k.add(new THREE.TorusGeometry(0.26, 0.045, 8, 24), dark, [x, 0, z], [Math.PI / 2, 0, 0], [1, 1, 1.5]);
      k.rod(dark, [x, -0.06, z], [x, 0.05, z], 0.05);
    }
  }
  const body = k.build();

  const r = new Kit();
  for (const s of sides) for (const f of sides) {
    for (let i = 0; i < 3; i++) r.box(dark, [s * ROTOR.x, 0.02, f * ROTOR.z], [0.44, 0.01, 0.06], [0, (i * Math.PI) / 3 + s * f, 0]);
  }
  const rotors = r.build();

  // Spreader frame in kart space; cables run from the frame corners down to the kart.
  const f = new Kit();
  const H = FRAME_Y;
  const L = RIG.lift;
  for (const s of sides) {
    f.rod(metal(0x4a4d52), [s * L.x, H, -L.z], [s * L.x, H, L.z], 0.03);
    f.rod(metal(0x4a4d52), [-L.x, H, s * L.z], [L.x, H, s * L.z], 0.03);
    for (const q of sides) {
      f.rod(rubber(0x2a2a2a), [0, H + 0.45, 0], [s * L.x, H, q * L.z], 0.014, 0.014, 5);
      f.rod(rubber(0x2a2a2a), [s * L.x, H, q * L.z], [s * 0.4, L.y, q * 0.36], 0.014, 0.014, 5);
      f.ball(metal(), [s * L.x, H, q * L.z], 0.05, undefined, 8);
      f.ball(dark, [s * 0.4, L.y + 0.03, q * 0.31], 0.045, undefined, 8);
    }
  }
  return { body, rotors, frame: f.build() };
}

/** Wing root, on the spine pod behind the driver. */
export const GLIDER_AT: V3 = [0, 1.0, 0.55];

/**
 * Swept crescent sail. It rides low and aft with a slim root, so from the chase camera it
 * stays below and beside the view of the landing zone. Coordinates are relative to GLIDER_AT.
 */
export function buildGlider() {
  const root: V3 = [0, 0.12, 0.15];
  // u: 0 root .. 1 tip. lead edge bows forward, then sweeps back to a point.
  const edge = (s: number, u: number, c: number): V3 => {
    const x = 2.1 * u;
    const lead = -0.3 * Math.sin(u * Math.PI) + 1.2 * u * u;
    const chord = (0.42 + 0.5 * Math.sin(u * Math.PI * 0.9)) * Math.pow(1 - u, 0.55) + 0.02;
    const y = -0.1 * Math.sin(u * Math.PI * 0.8) + 0.1 * u * u + 0.05 * Math.sin(c * Math.PI);
    return [s * x, root[1] + y, root[2] + lead + chord * c];
  };
  const k = new Kit();
  const spar = carbon(0x23272c);
  k.rod(spar, [0, 0, 0], root, 0.035, 0.025);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const N = 14, M = 4;
  const inner = new THREE.Color(0xf4ecd8), outer = new THREE.Color(0x1fb8c8), tmp = new THREE.Color();
  for (const s of sides) {
    const o = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      if (i) k.rod(spar, edge(s, (i - 1) / N, 0), edge(s, u, 0), 0.03 - 0.018 * u, 0.03 - 0.02 * u, 5);
      for (let j = 0; j <= M; j++) {
        const c = j / M;
        pos.push(...edge(s, u, c));
        tmp.copy(inner).lerp(outer, Math.min(1, u * 1.3 + c * 0.3));
        // Solid enough at the edges to read as a wing, clearer in the middle.
        const alpha = 0.32 + 0.4 * Math.abs(c * 2 - 1) ** 2 + 0.12 * u;
        col.push(tmp.r, tmp.g, tmp.b, alpha);
        if (i && j) {
          const q = o + i * (M + 1) + j;
          idx.push(q - M - 2, q - M - 1, q, q - M - 2, q, q - 1);
        }
      }
    }
  }
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sail.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  sail.setIndex(idx);
  sail.computeVertexNormals();
  return { frame: k.build(), sail };
}

export const ROTOR = { x: 0.6, z: 0.48 };
export const FRAME_Y = 1.7;
