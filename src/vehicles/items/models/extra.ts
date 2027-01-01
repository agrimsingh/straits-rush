import * as THREE from 'three';
import { Kit, PAT, RIG, mat, v3, TAU, sstep, noise3, type LPt, type V } from '../kit';
import { STEEL } from './pickups';

export function guliTin(k: Kit) {
  // `s` on brushed steel weights the anisotropic streak.
  const R = 0.4, H = 0.25, seg = k.q(24, 12), tin = { ...STEEL, r: 0.38, s: 0.6 };
  k.use(tin);
  // Shallow, flattened rolled rims.
  k.lathe(k.hi ? [{ r: 0, y: 0 }, { r: R - 0.02, y: 0 }, { r: R + 0.003, y: 0.02 }, { r: R - 0.003, y: 0.028 }, { r: R - 0.003, y: H - 0.022 }, { r: R + 0.004, y: H - 0.014 }, { r: R + 0.004, y: H - 0.005 }, { r: R - 0.004, y: H }, { r: R - 0.012, y: H - 0.004, s: { m: tin, ao: 0.7 } }, { r: R - 0.014, y: 0.08, s: { m: tin, ao: 0.25 } }]
    : [[0, 0], [R, 0], [R, H]], seg, { crease: 55 });
  if (k.hi) {
    k.use({ ...tin, c: tin.c.clone().multiplyScalar(0.85) });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.at([Math.cos(a) * (R - 0.003), H * 0.52, Math.sin(a) * (R - 0.003)], [0, -a + Math.PI / 2, 0], [1, 0.85, 0.35], () => k.torus(0.068, 0.01, 3, 12)); }
  }
  const cols = [0x2fd6c4, 0x28b8c8, 0xe8a030, 0x3a78e0, 0x30c890];
  const spots: V[] = [[0.14, 0.2, -0.2], [-0.12, 0.22, -0.22], [0.25, 0.19, 0.03], [-0.25, 0.2, 0.0], [0.01, 0.21, 0.02]];
  const mr = 0.125;
  spots.forEach((p, i) => {
    k.use(mat(cols[i], 0.03, 0, { p: PAT.marble }));
    k.at(p, [0.8 + i, i * 2, 0.5], 1, () => k.sphere(mr, k.q(16, 8), k.q(10, 6)));
  });
  k.use(mat(0x1a1e20, 0.6)); k.lathe([[R - 0.01, 0.1], [0, 0.1]], 10);
  // Lid ajar, resting on the back rim.
  k.rig(RIG.hinge, -0.6, 0, 0, [0, H, R]).use(tin);
  k.at([0.05, H + 0.12, 0.24], [0.38, 0, 0.08], 1, () => {
    const L = R + 0.014;
    k.lathe(k.hi ? [[L, -0.06], [L + 0.004, -0.054], [L, -0.04], [L, 0.0], [L - 0.014, 0.016], [L - 0.07, 0.016], [L - 0.085, 0.026], [0.21, 0.026], [0.195, 0.036], [0.14, 0.055], [0, 0.068]]
      : [[L, -0.06], [L, 0.016], [0, 0.045]], seg, { crease: 45 });
    if (k.hi) {
      k.use(mat(0x9aa0a5, 0.3, 1, { p: PAT.brushed, s: 0.4 }));
      for (const o of [-1, 1]) k.path([[-0.15 * o, 0.05, 0.08], [-0.05, 0.068, 0.03 * o], [0.05, 0.068, -0.03 * o], [0.15 * o, 0.05, -0.08]], 0.009, 8, 3);
    }
  });
  k.unrig();
}

export function iceKacang(k: Kit) {
  const seg = k.q(28, 12);
  const glass = k.hi ? mat(0xd6e6ea, 0.05, 0, { p: PAT.bowl, s: 0.1, film: true }) : mat(0xa9bfc4, 0.12, 0.1, { p: PAT.bowl, s: 0.4 });
  const edge = { ...glass, s: 0.7 };
  k.use(glass);
  k.lathe(k.hi ? [[0.16, 0.075], [0.27, 0.11], [0.39, 0.18], [0.47, 0.27], [0.5, 0.33]]
    : [[0, 0.03], [0.16, 0.03], [0.15, 0.07], [0.4, 0.19], [0.5, 0.33]], seg, { crease: 60 });
  if (k.hi) {
    // Short clear foot, thick base and rolled lip.
    k.at([0, 0, 0], [0, 0, 0], 1, () => {
      k.use(edge);
      k.lathe([[0, 0.035], [0.18, 0.03], [0.185, 0.045], [0.15, 0.065], [0.17, 0.085]], 20, { crease: 60 });
      k.lathe([[0.49, 0.315], [0.51, 0.325], [0.505, 0.345], [0.48, 0.335], [0.45, 0.28], [0.38, 0.2]], seg, { crease: 70 });
    });
  }
  // Syrup pool and beans seen through the bowl.
  const pool = mat(0x7a4a32, 0.2, 0, { s: 0.5 });
  k.use(pool);
  k.lathe(k.hi ? [{ r: 0, y: 0.1, s: { m: pool, col: 0x5a2010 } }, { r: 0.18, y: 0.105, s: { m: pool, col: 0x6a2416 } }, { r: 0.31, y: 0.165, s: { m: pool, col: 0x8a3a26 } }, { r: 0.43, y: 0.27, s: { m: pool, col: 0xc8bcae } }, { r: 0.4, y: 0.28 }]
    : [{ r: 0.49, y: 0.33 }, { r: 0.42, y: 0.32 }], k.q(18, 8));
  if (k.hi) {
    const beans = [mat(0x6a1512, 0.3, 0, { s: 0.4 }), mat(0xe0b020, 0.3, 0, { s: 0.5 }), mat(0x2f6a2a, 0.3, 0, { s: 0.4 })];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + k.rng.next() * 0.2, u = k.rng.range(0.05, 0.9), r = 0.31 + 0.12 * u;
      k.use(beans[i % 7 === 3 ? 1 : i % 5 === 2 ? 2 : 0]);
      k.at([Math.cos(a) * r, 0.163 + 0.105 * u, Math.sin(a) * r], [k.rng.next() * 3, -a, k.rng.next() * 3], 1, () => k.sphere(0.022, 4, 3, [1.3, 1, 1]));
    }
  }
  const ice = mat(0x2f9a4a, 0.3, 0, { p: PAT.ice, s: 0.8 });
  k.use(ice);
  const dome = (s: number, t: number) => {
    const a = -s * TAU, H = 0.72;
    // Straighter flanks under a rounded crown, as shaved ice heaps up.
    const r = 0.45 * Math.pow(Math.max(0, 1 - Math.pow(t, 1.7)), 0.62) * (1 - 0.3 * t * t);
    // Hand-packed shavings: broad slumps under smaller clumps.
    const lump = (noise3(Math.cos(a) * 2.2 + 3, t * 4, Math.sin(a) * 2.2) - 0.5) * 0.1 + (k.hi ? (noise3(Math.cos(a) * 5, t * 10, Math.sin(a) * 5) - 0.5) * 0.05 : 0);
    const rr = Math.max(0, r + lump * (1 - 0.6 * t) * sstep(1, 0.9, t) * sstep(0, 0.1, t + 0.05));
    return v3(Math.cos(a) * rr + 0.015 * t, 0.26 + t * H, Math.sin(a) * rr);
  };
  k.grid(k.q(34, 12), k.q(20, 7), (s, t0) => { const t = 1 - (1 - t0) * (1 - 0.35 * t0); return ({ p: dome(s, t), u: s, v: t, surf: { m: ice, ao: 0.85 + 0.15 * sstep(0, 0.3, t) } }); }, { closed: true });
}

export const ROPE = mat(0x2c42c4, 0.75, 0, { p: PAT.rope, s: 0.15 });

/** Cylindrical boat fender along Y, about 3:1, with the rope eye at +Y. */
export function fender(k: Kit) {
  const vinyl = mat(0xd6d6d0, 0.38, 0, { p: PAT.vinyl, s: 1 }), plainV = { ...vinyl, s: 0 };
  const cap = mat(0x1e2c80, 0.35, 0, { p: PAT.vinyl });
  const R = 0.13, seg = k.q(22, 8), L = 0.24;
  k.use(vinyl);
  const ring = (r: number, y: number, s?: LPt['s']): LPt => ({ r, y, s });
  if (k.hi) {
    const half = [[0.04, 0.105], [0.075, 0.09], [0.103, 0.065], [0.121, 0.035]] as const;
    k.lathe([ring(0, -L - 0.13, cap), ring(0.032, -L - 0.13), ring(half[0][0], -L - half[0][1]), ring(half[1][0], -L - half[1][1]), ring(half[2][0], -L - half[2][1]), ring(half[2][0] + 0.001, -L - half[2][1] + 0.001, plainV), ring(half[3][0], -L - half[3][1]),
      ring(R, -L), ring(R, -L + 0.02), ring(R + 0.005, -L + 0.03), ring(R, -L + 0.04, vinyl), ring(R, L - 0.04), ring(R, L - 0.039, plainV), ring(R + 0.005, L - 0.03), ring(R, L - 0.02), ring(R, L),
      ring(half[3][0], L + half[3][1]), ring(half[2][0], L + half[2][1]), ring(half[2][0] - 0.001, L + half[2][1] + 0.001, cap), ring(half[1][0], L + half[1][1]), ring(half[0][0], L + half[0][1]), ring(0.03, L + 0.13), ring(0, L + 0.135)], seg, { crease: 75 });
    k.use(cap);
    k.at([0, L + 0.155, 0], [0, 0, 0], [1.15, 1.1, 1.5], () => k.torus(0.036, 0.014, 6, 12));
    k.at([0, -L - 0.145, 0], [0, 0, 0], [1, 1, 1.4], () => k.torus(0.026, 0.011, 4, 10));
  } else k.lathe([[0, -0.38, cap], [0.1, -0.31], [R, -L, vinyl], [R, L], [0.1, 0.31, cap], [0.03, 0.42]], seg, { crease: 80 });
}

export function towLine(k: Kit) {
  // One continuous rope: tucked tail, flat stacked coil, then a smooth lead into the fender's eye.
  const r = k.hi ? 0.019 : 0.028, cx = 0.22, cz = 0.0, CR = 0.2, turns = k.hi ? 5 : 3;
  // Fender rests on its side in front, eye pointing toward +X (screen left).
  const yaw = 0.25, at: V = [-0.02, 0.135, -0.4];
  const upD = v3(Math.cos(yaw), 0, -Math.sin(yaw)), eye = v3(...at).addScaledVector(upD, 0.4);
  const pitch = r * 1.9, H = turns * pitch;
  const endA = 0.12 * Math.PI;
  const rad = (ph: number) => CR + 0.006 * Math.sin(ph * 3.1);
  const coil = (t: number) => {
    const ph = (1 - t) * turns, a = endA + ph * TAU, q = rad(ph);
    return v3(cx + Math.cos(a) * q, r + pitch * Math.max(0, turns - 0.5 - ph), cz + Math.sin(a) * q);
  };
  const s0 = coil(0), tg0 = coil(0.01).sub(s0).normalize(), last = coil(1), tg = last.clone().sub(coil(0.99)).normalize();
  const ctrl = [s0.clone().addScaledVector(tg0, -0.06).lerp(v3(cx, s0.y + 0.04, cz), 0.25), s0.clone()];
  const M = turns * 16;
  for (let i = 1; i <= M; i++) ctrl.push(coil(i / M));
  const lead = last.clone().addScaledVector(tg.setY(0).normalize(), 0.14);
  const app = eye.clone().addScaledVector(upD, 0.2);
  const bend = lead.clone().lerp(app, 0.5).addScaledVector(upD, 0.08);
  lead.y *= 0.95; bend.y = app.y + 0.01;
  ctrl.push(lead, bend, app, eye.clone().addScaledVector(upD, 0.06), eye.clone());
  const c = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  k.use(ROPE);
  k.tube(c.getSpacedPoints(k.hi ? 108 : 44), r, k.q(6, 4), { caps: true, braid: true });
  if (k.hi) k.at([eye.x, eye.y, eye.z], [Math.PI / 2, yaw, 0], 1, () => {
    const loop = Array.from({ length: 10 }, (_, i) => v3(Math.cos((i / 10) * TAU) * 0.036, Math.sin((i / 10) * TAU) * 0.036, 0));
    k.tube(loop, r * 0.7, 5, { closed: true, braid: true });
  });
  if (k.hi) for (const o of [0, 0.17]) {
    const a = 0.85 * Math.PI + o, cc = v3(cx + Math.cos(a) * CR, r + pitch * (turns - 0.8) / 2, cz + Math.sin(a) * CR), out = v3(Math.cos(a), 0, Math.sin(a));
    const loop = Array.from({ length: 14 }, (_, i) => { const t = (i / 14) * TAU, cx2 = Math.cos(t), sy = Math.sin(t); return cc.clone().addScaledVector(out, Math.sign(cx2) * Math.sqrt(Math.abs(cx2)) * (r + 0.02)).add(v3(0, Math.sign(sy) * Math.sqrt(Math.abs(sy)) * (pitch * (turns - 0.8) / 2 + r + 0.012), 0)); });
    k.tube(loop, r * 0.7, 5, { closed: true, braid: true });
  }
  k.at(at, [0, yaw, -Math.PI / 2], 1, () => fender(k));
}

/** Rope from z=0 to z=1; stretched by the instance. */
export function rope(k: Kit) {
  k.use(ROPE).rig(RIG.rope, 0, 0, 1);
  const n = k.q(32, 8), pts = Array.from({ length: n + 1 }, (_, i) => v3(0, 0, i / n));
  k.tube(pts, k.q(0.03, 0.05), k.q(6, 4), { w: (t) => t, braid: true });
  k.unrig();
}
