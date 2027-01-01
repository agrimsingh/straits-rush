import type { Rng } from '../../../../core/rng';
import { served } from '../../../crowds/shared/served';
import type { Batch, Surf, V3 } from '../../kit/batch';
import { blob, limb, loft, P, S, slabBox, soft, stack, type Ring } from './geo';

// Small merchandise and furniture, built in the batch's current frame.

/** Near-field quality switch for the props being built. */
export const lod = { hi: true };
const seg = (hi: number, lo: number) => (lod.hi ? hi : lo);
const GOLD = S(0xc8a060, 0.28, 0, 1), IRON = S(0x2a2623, 0.4, 0, 0.6);
const cloth = (c: number) => S(c, 0.85, P.fabric), hide = (c: number) => S(c, 0.42, P.leather);

export function handbag(b: Batch, x: number, y: number, z: number, c: number, s = 1, kind = (c >> 3) % 6, c2 = c) {
  b.push(x, y, z, 0, 0, 0, s);
  b.use(hide(c));
  const n = seg(12, 8);
  let h = 0.2, d = 0.06, hw = 0.08, hh = 0.1;
  if (kind === 3) {
    // bucket bag
    b.lathe(0, 0, 0, [[0.09, 0], [0.11, 0.03], [0.1, 0.18], [0.075, 0.23], [0.09, 0.27], [0, 0.25]], n, true);
    b.use(hide(c2 === c ? 0x2a201a : c2)).lathe(0, 0.2, 0, [[0.09, 0], [0.085, 0.025]], n);
    h = 0.25; d = 0.1; hw = 0.09; hh = 0.14;
  } else if (kind === 4) {
    // clutch on a stand
    loft(b, stack([[0, 0.13, 0.025], [0.12, 0.14, 0.03], [0.14, 0.13, 0.02]]), n, 0.35, undefined, 2);
    b.use(hide(c2)).tint(c2, c2 === c ? 0.7 : 1); b.box(-0.12, 0.07, 0.028, 0.12, 0.135, 0.034, 'z');
    b.use(GOLD).box(-0.02, 0.06, 0.03, 0.02, 0.085, 0.04, 'zy');
    b.pop(); return;
  } else if (kind === 5) {
    // round vanity case
    b.push(0, 0.12, 0, 0, Math.PI / 2); b.lathe(0, -0.05, 0, [[0, 0], [0.11, 0], [0.12, 0.015], [0.12, 0.085], [0.11, 0.1], [0, 0.1]], n, true);
    b.use(GOLD).lathe(0, 0.045, 0, [[0.122, 0], [0.122, 0.01]], n); b.pop();
    h = 0.23; d = 0.05; hw = 0.06; hh = 0.07;
  } else {
    // tote, structured flap bag, soft hobo
    const [w, hh0, dd, tp] = [[0.18, 0.27, 0.07, 1.12], [0.16, 0.21, 0.06, 0.82], [0.17, 0.2, 0.07, 0.9]][kind];
    h = hh0; d = dd; hw = w * 0.5; hh = kind === 0 ? 0.15 : 0.1;
    const rows = kind === 2 ? [[0, w * 0.6, d * 0.6], [0.03, w * 0.95, d], [h * 0.5, w, d * 1.05], [h * 0.85, w * 0.95, d * 0.6], [h, w * 0.85, d * 0.3]]
      : [[0, w * 0.94, d * 0.9], [0.015, w, d], [h * 0.6, w * (0.4 + 0.6 * tp), d * 0.9], [h, w * tp, d * 0.7]];
    loft(b, stack(lod.hi ? rows : [rows[0], rows[rows.length - 1]]), n, kind === 2 ? 0.8 : 0.4, undefined, 2);
    if (kind < 2 && lod.hi) { b.use(hide(c2)).tint(c2, c2 === c ? 0.8 : 1); loft(b, stack(kind ? [[h * 0.45, w * 0.9, d * 0.95, 0, 0.012], [h + 0.004, w * tp * 1.02, d * 0.78]] : [[0, w * 0.96, d * 0.95], [0.07, w * 1.04, d * 1.04]]), 12, 0.4, undefined, kind ? 2 : 0); b.use(hide(c)); }
  }
  const m = seg(6, 3), pts: number[][] = [];
  for (let i = 0; i <= m; i++) { const t = (i / m) * Math.PI; pts.push([Math.cos(t) * hw, h - 0.01 + Math.sin(t) * hh, 0, 0.011]); }
  if (kind === 5) b.use(GOLD);
  limb(b, pts, seg(5, 3));
  if (kind !== 3 && kind !== 5) b.use(GOLD).box(-0.018, h * 0.42, d * 0.9, 0.018, h * 0.42 + 0.03, d + 0.016, 'zy');
  b.pop();
}

/** Ankle boot along +X. */
export function boot(b: Batch, x: number, y: number, z: number, c: number) {
  b.push(x, y, z);
  b.use(S(c, 0.35, P.leather));
  loft(b, stack([[0.02, 0.13, 0.04], [0.05, 0.125, 0.042], [0.09, 0.07, 0.04, -0.05], [0.2, 0.055, 0.045, -0.065], [0.24, 0.058, 0.048, -0.065]]), seg(10, 6), 1, undefined, 2);
  b.use(S(0x1a1614, 0.5)).cube(0.06, 0, 0, 0.13, 0.022, 0.07, 'y'); b.cube(-0.09, 0, 0, 0.05, 0.03, 0.06, 'y');
  b.pop();
}

/** Pump along +X. */
export function shoe(b: Batch, x: number, y: number, z: number, c: number, flat = false) {
  b.push(x, y, z);
  const up = flat ? 0.25 : 1;
  // [x, y, half width, half height]
  const sec = [[-0.125, 0.115, 0.012, 0.02], [-0.11, 0.112, 0.03, 0.026], [-0.07, 0.1, 0.032, 0.018], [-0.02, 0.062, 0.028, 0.012], [0.03, 0.022, 0.04, 0.02], [0.08, 0.018, 0.038, 0.017], [0.12, 0.014, 0.022, 0.012], [0.145, 0.012, 0.004, 0.005]];
  const use = lod.hi ? sec : sec.filter((_, i) => i % 2 === 1 || i === 0);
  b.use(S(c, 0.25));
  loft(b, use.map(([px, py, w, h]): Ring => ({ c: [px, h + (py - h) * up, 0], a: [0, 0, w], b: [0, h, 0] })), seg(8, 5), 1, undefined, 1);
  if (!flat) limb(b, [[-0.105, 0.1, 0, 0.012], [-0.108, 0.05, 0, 0.006], [-0.108, 0, 0, 0.005]], 4);
  if (lod.hi) { b.use(S(0xb08a68, 0.6)); loft(b, use.slice(1, 5).map(([px, py, w, h]): Ring => ({ c: [px, h + (py - h) * up + h * 0.75, 0], a: [0, 0, w * 0.7], b: [0, h * 0.35, 0] })), 6); }
  b.pop();
}

export function bottle(b: Batch, x: number, y: number, z: number, c: number, s = 1, n = seg(10, 6)) {
  const k = ((c >> 4) + Math.round(x * 7)) & 3;
  b.push(x, y, z, 0, 0, 0, s);
  b.use(S(c, 0.12, 0, 0, 0.1));
  if (k === 0) soft(b, 0, 0, 0, 0.08, 0.11, 0.045, 0.012, n);
  else if (k === 1) b.lathe(0, 0, 0, [[0.045, 0], [0.048, 0.05], [0.04, 0.06]], n);
  else b.lathe(0, 0, 0, [[0.032, 0], [0.038, 0.02], [0.038, 0.09], [0.014, 0.125]], n, true);
  const t = k === 0 ? 0.11 : k === 1 ? 0.06 : 0.125, r = k === 1 ? 0.043 : 0.02, ch = k === 1 ? 0.025 : 0.045;
  b.use(k === 3 ? S(0x1a1a1a, 0.3) : GOLD).lathe(0, t, 0, [[r, 0], [r, ch], [0, ch]], n);
  b.pop();
}

/** Display mannequin in clothes. */
export function mannequin(b: Batch, x: number, y: number, z: number, rot: number, top: number, low: number, dress: boolean, pose = 0, pat: number = P.fabric) {
  b.push(x, y, z, rot);
  const n = seg(18, 10), m = seg(9, 6), f = pose % 2 ? -1 : 1, style = pose % 3;
  b.use(S(0x8f8a84, 0.35, 0, 0.6)).lathe(0, 0, 0, [[0.2, 0], [0.2, 0.012], [0, 0.012]], n);
  const skin = S([0xcfc6ba, 0x8c847c, 0x3a3634][(pose >> 1) % 3], 0.4), cl = S(top, 0.85, pat), lw = cloth(low);
  const body = (rows: number[][], fold = 0) => loft(b, stack(lod.hi ? rows : rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1)), n, 1, fold ? (i, j) => 1 + fold * Math.max(0, 1 - j / 3) * Math.sin((i / n) * Math.PI * 10) : undefined);
  for (const s of [-1, 1]) {
    const fwd = s === f ? 0.09 : -0.03, lx = s * (s === f ? 0.1 : 0.075), k = dress ? 0 : 0.022;
    b.use(dress ? skin : lw);
    limb(b, [[lx, 0.07, fwd, 0.03 + k * 1.3], [lx, 0.2, fwd * 0.9, 0.034 + k], [lx * 0.98, 0.36, fwd * 0.8, 0.052 + k * 0.7], [lx * 0.95, 0.5, fwd * 0.75 + 0.01, 0.048 + k], [s * 0.09, 0.7, fwd * 0.4, 0.068 + k * 0.6], [s * 0.085, 0.93, 0, 0.085 + k * 0.3]], m, 1.05);
    b.use(S(dress ? top : 0x1e1a18, 0.3));
    loft(b, [[-0.06, 0.05, 0.02, 0.03], [-0.03, 0.05, 0.034, 0.038], [0.05, 0.04, 0.04, 0.028], [0.13, 0.03, 0.036, 0.018], [0.17, 0.025, 0.01, 0.008]].map(([pz, py, w, h]): Ring => ({ c: [lx, py, fwd + pz], a: [w, 0, 0], b: [0, h, 0] })), m, 1, undefined, 1);
  }
  const sh = 0.012 * f;
  b.use(cl);
  if (dress) body([...(style === 1 ? [[0.12, 0.27, 0.22], [0.4, 0.24, 0.19], [0.7, 0.2, 0.15]] : style === 2 ? [[0.5, 0.16, 0.12], [0.65, 0.17, 0.125], [0.8, 0.18, 0.128]] : [[0.46, 0.25, 0.2], [0.6, 0.225, 0.175], [0.78, 0.195, 0.14]]), [0.93, 0.175, 0.118, sh], [1.08, 0.125, 0.09, sh], [1.18, 0.14, 0.1, sh, 0.01], [1.27, 0.158, 0.118, sh, 0.022], [1.34, 0.155, 0.1, sh, 0.012], [1.36, 0.15, 0.09, sh, 0.01]], style === 2 ? 0 : 0.06);
  else {
    b.use(lw); body([[0.84, 0.15, 0.09], [0.9, 0.175, 0.11, sh], [1.0, 0.16, 0.105, sh], [1.06, 0.14, 0.095, sh]]);
    b.use(cl); body([[0.8, 0.205, 0.135, sh], [0.82, 0.208, 0.138, sh], [0.95, 0.19, 0.128, sh], [1.08, 0.165, 0.115, sh], [1.25, 0.18, 0.125, sh, 0.012], [1.37, 0.195, 0.108, sh], [1.42, 0.18, 0.095, sh], [1.455, 0.13, 0.08, sh], [1.5, 0.065, 0.06, sh]], 0.03);
    // shirt and lapels
    b.use(cloth(0xd8d2c6));
    const v = b.vert(sh, 1.2, 0.142, 0, 0, 1, 0, 0); b.vert(sh + 0.06, 1.47, 0.082, 0, 0.3, 1, 0.1, 0.3); b.vert(sh - 0.06, 1.47, 0.082, 0, 0.3, 1, -0.1, 0.3); b.tri(v, v + 1, v + 2);
    b.use(cl).tint(top, 0.75);
    for (const s of [-1, 1]) limb(b, [[sh + s * 0.01, 1.18, 0.135, 0.012], [sh + s * 0.06, 1.34, 0.118, 0.028], [sh + s * 0.07, 1.47, 0.07, 0.015]], 4, 0.4);
  }
  // belt
  b.use(S(dress ? low : 0x2a1e18, 0.4, P.leather)); loft(b, stack(dress ? [[1.05, 0.137, 0.1, sh], [1.1, 0.132, 0.097, sh]] : [[1.03, 0.176, 0.123, sh], [1.08, 0.171, 0.121, sh]]), n);
  if (dress) { b.use(skin); body([[1.34, 0.148, 0.09, sh, 0.01], [1.4, 0.17, 0.085, sh], [1.44, 0.15, 0.07, sh], [1.48, 0.06, 0.05, sh]]); }
  for (const s of [-1, 1]) {
    const k = dress ? 0 : 0.014, bent = s === f, ax = sh + s * (dress ? 0.165 : 0.19);
    const el = [ax + s * (bent ? 0.06 : 0.045), 1.13, bent ? -0.01 : 0.01], wr = bent ? [ax + s * 0.05, 0.92, 0.11] : [ax + s * 0.06, 0.88, 0.06];
    const mix = (t: number, r: number) => [el[0] + (wr[0] - el[0]) * t, el[1] + (wr[1] - el[1]) * t, el[2] + (wr[2] - el[2]) * t, r];
    b.use(dress ? skin : cl);
    limb(b, [[ax - s * 0.07, 1.42, 0, 0.03 + k], [ax - s * 0.02, 1.4, 0, 0.045 + k], [ax + s * 0.005, 1.36, 0, 0.045 + k], [ax + s * 0.025, 1.28, 0, 0.04 + k], [...el, 0.033 + k], mix(0.5, 0.032 + k), [...wr, 0.024 + k]], m);
    b.use(skin);
    limb(b, [mix(0.95, 0.022), mix(1.2, 0.034), mix(1.45, 0.03), mix(1.6, 0.014)], m, 0.6);
  }
  b.use(skin);
  body([[1.45, 0.052, 0.05, sh], [1.5, 0.045, 0.046, sh], [1.56, 0.042, 0.045, sh, 0.005]]);
  // head turned slightly
  b.push(sh, 1.55, 0.01, f * 0.35);
  const hd = [[0, 0.02, 0.025, 0, 0.045], [0.015, 0.042, 0.055, 0, 0.03], [0.045, 0.06, 0.078, 0, 0.018], [0.08, 0.07, 0.09, 0, 0.01], [0.115, 0.075, 0.096, 0, 0.004], [0.15, 0.075, 0.096, 0, 0], [0.185, 0.068, 0.088, 0, -0.004], [0.215, 0.05, 0.066, 0, -0.006], [0.235, 0.012, 0.015, 0, -0.006]];
  loft(b, stack(lod.hi ? hd : hd.filter((_, i) => i % 2 === 0)), n);
  if (lod.hi) {
    loft(b, stack([[0.068, 0.016, 0.012, 0, 0.092], [0.08, 0.013, 0.02, 0, 0.098], [0.12, 0.008, 0.01, 0, 0.094]]), 6);
    for (const s of [-1, 1]) blob(b, s * 0.074, 0.1, -0.005, 0.01, 0.026, 0.016, 6, 4);
    if (style === 1) { b.use(S(low, 0.8, P.fabric)); b.lathe(0, 0.17, 0, [[0.17, 0], [0.17, 0.01], [0.085, 0.02], [0.075, 0.1], [0, 0.11]], 20); }
    else if (dress && style === 2) { b.use(S(0x2e2420, 0.5)); blob(b, 0, 0.17, -0.1, 0.045, 0.045, 0.045, 10, 6); }
  }
  b.pop();
  b.pop();
}

/** One garment on a hanger, hanging from the origin in the XY plane. Kinds: shirt, coat, skirt, dress, trousers. */
export function garment(b: Batch, c: number, len: number, kind: number, ph = 0, pat: number = P.fabric) {
  b.use(S(c, 0.85, pat));
  const n = seg(16, 8), fold = (i: number, j: number) => 1 + (j < 3 ? 0.1 * Math.sin((i / n) * Math.PI * 8 + ph) * (1 - j / 3) : 0);
  const torso = [[-0.16, 0.2, 0.032], [-0.07, 0.2, 0.028], [-0.02, 0.09, 0.02], [0, 0.06, 0.012]];
  if (kind === 4) {
    loft(b, stack([[-0.3, 0.17, 0.03], [-0.06, 0.17, 0.025], [-0.05, 0.16, 0.015]]), n, 0.8);
    for (const s of [-1, 1]) limb(b, [[s * 0.085, -0.28, 0, 0.085], [s * 0.09, -len * 0.65, 0, 0.07], [s * 0.095, -len, 0, 0.065]], seg(8, 4), 0.4);
  } else {
    const rows = kind === 2 ? [[-len, 0.28, 0.04], [-len * 0.6, 0.24, 0.032], [-len * 0.25, 0.19, 0.025], [-0.06, 0.17, 0.022], [-0.05, 0.16, 0.015]]
      : kind === 3 ? [[-len, 0.3, 0.045], [-len * 0.7, 0.24, 0.036], [-len * 0.4, 0.15, 0.03], [-0.2, 0.17, 0.03], [-0.12, 0.15, 0.025], [-0.08, 0.1, 0.015]]
      : kind === 1 ? [[-len, 0.27, 0.04], [-len * 0.65, 0.24, 0.036], [-len * 0.4, 0.21, 0.034], ...torso]
      : [[-len, 0.22, 0.035], [-len * 0.65, 0.21, 0.032], [-len * 0.45, 0.2, 0.03], ...torso];
    loft(b, stack(lod.hi ? rows : rows.filter((_, i) => i !== 1 && i !== 3)), n, 0.8, fold);
    if (kind < 2) {
      const sl = kind === 1 || ph % 2 < 1 ? 0.6 : 0.3;
      for (const s of [-1, 1]) limb(b, [[s * 0.16, -0.08, 0, 0.045], [s * 0.225, -0.17, 0, 0.05], [s * 0.25, -sl, 0.004, 0.04]], seg(6, 4), 0.55);
      if (lod.hi) { b.tint(c, 0.7); loft(b, stack([[-0.04, 0.1, 0.03], [0.02, 0.07, 0.028]]), 8); if (kind === 1) b.box(-0.012, -len, 0.03, 0.012, -0.1, 0.042, 'zyY'); }
    }
  }
  b.use(S(0x8a6440, 0.5));
  if (lod.hi) limb(b, [[-0.19, -0.09, 0, 0.012], [0, 0, 0, 0.015], [0.19, -0.09, 0, 0.012]], 4);
  b.box(-0.005, -0.06, -0.005, 0.005, 0.08, 0.005, 'yY');
}
export const weave = (r: Rng) => r.pick([P.fabric, P.fabric, P.fabric, P.stripe, P.check] as number[]);

/** Rail of hanging garments along X. */
export function rail(b: Batch, r: Rng, x: number, y: number, z: number, w: number, pal: number[], legs = true) {
  b.use(S(0xa89878, 0.35, 0, 1));
  b.tube([x - w / 2, y + 1.55, z], [x + w / 2, y + 1.55, z], 0.013, 6);
  if (legs) for (const s of [-1, 1]) { b.tube([x + (s * w) / 2, y, z], [x + (s * w) / 2, y + 1.56, z], 0.013, 6); b.cube(x + (s * w) / 2, y, z, 0.04, 0.02, 0.45, 'y'); }
  let c = r.pick(pal), kind = 0, l = 0.8, pat: number = P.fabric, left = 0, i = 0;
  for (let q = 0.1; q < w - 0.08; q += r.range(0.09, 0.15) * (lod.hi ? 1 : 1.2), i++) {
    if (left-- <= 0) { c = r.pick(pal); kind = r.int(0, 4); l = [0.68, 1.05, 0.72, 1.1, 0.98][kind] * r.range(0.92, 1.08); pat = weave(r); left = r.int(0, 3); if (left === 0) q += 0.04; }
    b.push(x - w / 2 + q, y + 1.47, z, Math.PI / 2 + r.range(-0.2, 0.2));
    garment(b, c, l, kind, i, pat); b.pop();
  }
}

/** Stack of folded knitwear. */
export function folded(b: Batch, r: Rng, x: number, y: number, z: number, c: number, n = 4) {
  const pat = weave(r);
  if (!lod.hi) { b.use(S(c, 0.85, pat)).cube(x, y, z, 0.3, n * 0.05, 0.26, 'y'); return; }
  for (let i = 0; i < n; i++) { b.use(S(c, 0.85, pat)).tint(c, 0.88 + 0.12 * (i % 2)); soft(b, x + r.range(-0.01, 0.01), y + i * 0.05, z, 0.3, 0.052, 0.26, 0.022, 8); }
}

/** Curved, folded leaf. uv runs across (-1..1) and along (0..1). */
function blade(b: Batch, o: V3, d: V3, side: V3, droop: number, n: V3, rows = 3) {
  const i0 = b.count, L = Math.hypot(d[0], d[1], d[2]);
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, w = j === 0 ? 0.15 : j === rows ? 0.02 : Math.sin(Math.PI * Math.pow(t, 0.8));
    const cx = o[0] + d[0] * t, cy = o[1] + d[1] * t - droop * L * t * t, cz = o[2] + d[2] * t;
    for (const s of [-1, 0, 1]) b.vert(cx + side[0] * w * s, cy + side[1] * w * s + Math.abs(s) * w * L * 0.07, cz + side[2] * w * s, n[0] + side[0] * s * 3, n[1] + 0.2 - t * droop, n[2] + side[2] * s * 3, s, t);
  }
  for (let j = 0; j < rows; j++) for (let k = 0; k < 2; k++) { const a = i0 + j * 3 + k; b.tri(a, a + 1, a + 4); b.tri(a, a + 4, a + 3); b.tri(a, a + 4, a + 1); b.tri(a, a + 3, a + 4); }
}
/** Cheap double-sided leaf. */
function leaf(b: Batch, o: V3, d: V3, side: V3, n: V3) {
  const i = b.vert(o[0], o[1], o[2], n[0], n[1], n[2], 0, 0);
  const mx = o[0] + d[0] * 0.45, my = o[1] + d[1] * 0.45 + 0.01, mz = o[2] + d[2] * 0.45;
  b.vert(mx + side[0], my + side[1], mz + side[2], n[0], n[1], n[2], 1, 0.45);
  b.vert(o[0] + d[0], o[1] + d[1], o[2] + d[2], n[0], n[1], n[2], 0, 1);
  b.vert(mx - side[0], my - side[1], mz - side[2], n[0], n[1], n[2], -1, 0.45);
  b.tri(i, i + 1, i + 2); b.tri(i, i + 2, i + 3); b.tri(i, i + 2, i + 1); b.tri(i, i + 3, i + 2);
}
const GREENS = [0x2a421c, 0x35501f, 0x3f5a28, 0x4a642e, 0x2c4a28];
const foliage = (c: number) => S(c, 0.5, P.leaf);

/** Rounded shrub of many small leaves. */
export function shrub(b: Batch, r: Rng, x: number, y: number, z: number, s: number, n = 26, sy = 0.8) {
  const count = Math.round(n * 2.3);
  b.use(S(0x18240f, 0.9, P.grain)).ball(x, y + s * 0.4 * sy, z, s * 0.42, sy, 6);
  for (let i = 0; i < count; i++) {
    const a = r.next() * 6.283, e = r.range(-0.2, 1.5), ce = Math.cos(e);
    const nx = Math.cos(a) * ce, ny = Math.sin(e), nz = Math.sin(a) * ce, rr = s * r.range(0.6, 0.95);
    b.use(foliage(ny < 0.2 ? GREENS[0] : r.pick(GREENS)));
    const l = s * r.range(0.2, 0.3), w = l * 0.36, tw = r.range(-1, 1);
    leaf(b, [x + nx * rr * 0.75, y + s * 0.3 * sy + ny * rr * sy + s * 0.12, z + nz * rr * 0.75], [nx * l - nz * tw * l * 0.5, (ny * 0.6 - 0.15) * l, nz * l + nx * tw * l * 0.5], [-Math.sin(a) * w, tw * w, Math.cos(a) * w], [nx, ny + 0.5, nz]);
  }
}

/** Broad-leaved tropical plant. */
export function tropical(b: Batch, r: Rng, x: number, y: number, z: number, h: number, n = 11) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r.range(-0.3, 0.3), ca = Math.cos(a), sa = Math.sin(a), k = r.range(0.55, 1), out = h * (1.15 - k) * 0.5;
    const top: V3 = [x + ca * out, y + h * k * 0.55, z + sa * out];
    b.use(S(0x4a5a2a, 0.6)); limb(b, [[x + ca * 0.03, y, z + sa * 0.03, 0.014 * h], [x + ca * out * 0.4, y + h * k * 0.3, z + sa * out * 0.4, 0.011 * h], [...top, 0.008 * h]], 4);
    b.use(foliage(r.pick(GREENS)));
    const l = h * 0.5, w = l * 0.2, sp = 0.35 + (1 - k) * 1.2;
    blade(b, top, [ca * l * sp, l * 0.85, sa * l * sp], [-sa * w, 0, ca * w], 0.35 + (1 - k) * 0.6, [ca * 0.6, 0.8, sa * 0.6], seg(5, 3));
  }
}

/** Kentia-style palm. */
export function palm(b: Batch, r: Rng, x: number, y: number, z: number, h: number, n = 9) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, ca = Math.cos(a), sa = Math.sin(a), k = r.range(0.7, 1.05), reach = h * r.range(0.35, 0.55);
    const at = (t: number): V3 => [x + ca * reach * t * t, y + h * k * (t * 1.5 - t * t * 0.75), z + sa * reach * t * t];
    b.use(S(0x55602e, 0.6)); limb(b, [0, 0.25, 0.5, 0.75, 1].map((t) => [...at(t), 0.012 * h * (1 - t * 0.8)]), 3);
    const m = seg(13, 8);
    for (let j = 0; j < m; j++) for (const s of [-1, 1]) {
      const l = h * 0.2 * Math.sin(Math.PI * (0.15 + (0.8 * j) / m));
      b.use(foliage(GREENS[(i + (j >> 2)) % 5]));
      leaf(b, at(0.35 + (0.65 * j) / m), [(-sa * s * 0.8 + ca * 0.5) * l, -0.35 * l, (ca * s * 0.8 + sa * 0.5) * l], [ca * l * 0.09, 0.01, sa * l * 0.09], [ca * 0.4, 1, sa * 0.4]);
    }
  }
}

/** Small indoor tree. */
export function tree(b: Batch, r: Rng, x: number, y: number, z: number, h: number) {
  const bark = S(0x5a4a3a, 0.9, P.grain);
  b.use(bark); limb(b, [[x, y, z, 0.025 * h], [x + 0.04, y + h * 0.3, z, 0.02 * h], [x - 0.03, y + h * 0.6, z + 0.03, 0.013 * h]], 7);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, d = i ? h * 0.2 : 0, c: V3 = [x + Math.cos(a) * d, y + h * (i ? 0.62 + (i % 3) * 0.08 : 0.85), z + Math.sin(a) * d];
    b.use(bark); limb(b, [[x, y + h * 0.45, z, 0.01 * h], [...c, 0.004 * h]], 4);
    shrub(b, r, c[0], c[1] - h * 0.1, c[2], h * 0.2, 22, 0.9);
  }
}

export function pot(b: Batch, x: number, y: number, z: number, s: number, c = 0x3a3632) {
  b.use(S(c, 0.45, P.stone)).lathe(x, y, z, [[0.22 * s, 0], [0.29 * s, 0.2 * s], [0.33 * s, 0.5 * s], [0.32 * s, 0.6 * s], [0.29 * s, 0.6 * s], [0.28 * s, 0.54 * s]], seg(20, 12), true);
  b.use(S(0x2a2018, 1, P.grain)).lathe(x, y, z, [[0.285 * s, 0.55 * s], [0, 0.56 * s]], 10);
  return y + 0.55 * s;
}
export function planter(b: Batch, r: Rng, x: number, y: number, z: number, s = 1, kind = 0) {
  const t = pot(b, x, y, z, s, [0x3a3632, 0x8a8072, 0x5a5048][kind % 3]);
  if (kind === 1) palm(b, r, x, t, z, 1.5 * s);
  else if (kind === 2) tree(b, r, x, t, z, 1.7 * s);
  else tropical(b, r, x, t, z, 1.3 * s, seg(12, 8));
}

/** Dome of blooms in a vase. */
export function vase(b: Batch, x: number, y: number, z: number, s: number, c: number, flower: number, r: Rng) {
  b.use(S(c, 0.2)).lathe(x, y, z, [[0.08 * s, 0], [0.13 * s, 0.08 * s], [0.14 * s, 0.17 * s], [0.1 * s, 0.3 * s], [0.11 * s, 0.35 * s], [0, 0.32 * s]], seg(14, 8), true);
  const n = seg(22, 10), R = 0.2 * s;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, e = 0.15 + (1.3 * i) / n;
    if (i % 4 === 0) { b.use(foliage(GREENS[1])); leaf(b, [x, y + 0.34 * s, z], [Math.cos(a) * 0.3 * s, 0.06 * s, Math.sin(a) * 0.3 * s], [-Math.sin(a) * 0.06 * s, 0, Math.cos(a) * 0.06 * s], [0, 1, 0]); }
    b.use(S(flower, 0.7, P.fabric)).tint(flower, r.range(0.8, 1.05));
    blob(b, x + Math.cos(a) * Math.cos(e) * R, y + 0.36 * s + Math.sin(e) * R, z + Math.sin(a) * Math.cos(e) * R, 0.055 * s, 0.045 * s, 0.055 * s, seg(7, 5), seg(4, 3));
  }
}
export function orchid(b: Batch, x: number, y: number, z: number, s: number, c: number, r: Rng, n = 5) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r.next(), ca = Math.cos(a), sa = Math.sin(a), h = s * r.range(0.7, 1);
    const at = (t: number): V3 => [x + ca * s * 0.45 * t * t, y + h * Math.sin(t * 2.1), z + sa * s * 0.45 * t * t];
    b.use(S(0x3a4a22, 0.6)); limb(b, [0, 0.3, 0.6, 0.8, 1].map((t) => [...at(t), 0.006 * s + 0.003]), 3);
    b.use(S(c, 0.6));
    for (let j = 0; j < 7; j++) { const p = at(0.55 + j * 0.07), q = (0.045 - j * 0.003) * Math.max(0.8, s); blob(b, p[0], p[1], p[2], q, q * 0.9, q, 6, 3); }
    b.use(foliage(GREENS[1])); blade(b, [x, y, z], [ca * 0.3 * s, 0.12 * s, sa * 0.3 * s], [-sa * 0.06 * s, 0, ca * 0.06 * s], 0.5, [0, 1, 0], 2);
  }
}

export function chair(b: Batch, x: number, y: number, z: number, rot: number, c: number) {
  b.push(x, y, z, rot);
  b.use(cloth(c));
  soft(b, 0, 0.4, 0, 0.45, 0.08, 0.44, 0.03, seg(12, 8));
  // wrapped back
  loft(b, [-1.2, -0.6, 0, 0.6, 1.2].map((t): Ring => ({ c: [Math.sin(t) * 0.23, 0.68, -Math.cos(t) * 0.23 + 0.01], a: [Math.sin(t) * 0.025, 0, -Math.cos(t) * 0.025], b: [0, 0.17, -0.02] })), seg(8, 4), 0.5, undefined, 3);
  b.use(IRON);
  for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) limb(b, [[i * 0.2, 0, j * 0.2, 0.01], [i * 0.16, j < 0 ? 0.55 : 0.41, j * 0.16, 0.014]], 4);
  b.pop();
}

export function table(b: Batch, x: number, y: number, z: number, c = 0xbfb8ac) {
  b.use(S(c, 0.2, P.marble)).lathe(x, y + 0.71, z, [[0, 0], [0.35, 0], [0.37, 0.015], [0.36, 0.035], [0, 0.035]], seg(24, 12));
  b.use(IRON).lathe(x, y, z, [[0.22, 0], [0.2, 0.02], [0.03, 0.05], [0.03, 0.71]], 10);
}
/** Cups and plates for a table top. */
export function setting(b: Batch, x: number, y: number, z: number, used = true) {
  if (used && served.elsewhere) return;
  b.use(S(0xd8d4cc, 0.2));
  for (const s of [-1, 1]) {
    b.lathe(x + s * 0.18, y + 0.745, z, [[0.07, 0], [0.11, 0.012], [0, 0.006]], 10);
    b.lathe(x + s * 0.1, y + 0.745, z + s * 0.17, [[0.025, 0], [0.038, 0.07], [0, 0.06]], 8);
  }
}

export function bin(b: Batch, x: number, y: number, z: number) {
  b.use(S(0xb5b3ae, 0.4, P.metal, 1)).lathe(x, y, z, [[0.2, 0], [0.2, 0.8], [0.17, 0.88], [0.14, 0.9]], 18, true);
  b.use(S(0x151515, 0.6)).lathe(x, y, z, [[0.14, 0.9], [0, 0.86]], 14);
}

export function bench(b: Batch, x: number, y: number, z: number, len: number) {
  b.use(S(0x4a4038, 0.4, P.wood));
  slabBox(b, x, y, z, len - 0.4, 0.22, 0.4);
  b.use(S(0x6b5140, 0.55, P.leather));
  const n = Math.round(len / 0.8);
  for (let i = 0; i < n; i++) soft(b, x - len / 2 + (len / n) * (i + 0.5), y + 0.2, z, len / n - 0.01, 0.25, 0.6, 0.07, 16);
}

/** Upholstered sofa or armchair facing +Z. */
export function sofa(b: Batch, x: number, y: number, z: number, rot: number, w: number, c: number) {
  b.push(x, y, z, rot);
  b.use(IRON).cube(0, 0, 0, w - 0.1, 0.1, 0.7, 'yY');
  b.use(cloth(c));
  soft(b, 0, 0.1, 0, w, 0.22, 0.82, 0.05);
  soft(b, 0, 0.3, -0.32, w, 0.5, 0.2, 0.08);
  for (const s of [-1, 1]) soft(b, s * (w / 2 - 0.09), 0.3, 0.02, 0.18, 0.32, 0.78, 0.07);
  const n = Math.max(1, Math.round((w - 0.36) / 0.7)), cw = (w - 0.36) / n;
  for (let i = 0; i < n; i++) soft(b, -w / 2 + 0.18 + cw * (i + 0.5), 0.31, 0.08, cw, 0.14, 0.62, 0.06);
  b.pop();
}

/** Wristwatch on a cushion. */
export function watch(b: Batch, x: number, y: number, z: number, c: number) {
  b.use(cloth(0x2a2624)); blob(b, x, y + 0.05, z, 0.04, 0.05, 0.045, 8, 4);
  b.use(S(c, 0.2, 0, 1));
  b.push(x, y + 0.06, z + 0.045, 0, 1.2); b.lathe(0, 0, 0, [[0.024, 0], [0.024, 0.012], [0.02, 0.012]], 10); b.use(S(0x1c2a40, 0.15)).lathe(0, 0.011, 0, [[0.02, 0], [0, 0]], 10); b.pop();
}
/** Necklace bust. */
export function bust(b: Batch, x: number, y: number, z: number, c: number, s = 1) {
  b.push(x, y, z, 0, 0, 0, s);
  b.use(cloth(0x3a302a));
  loft(b, stack([[0, 0.06, 0.05], [0.12, 0.13, 0.07], [0.24, 0.15, 0.06], [0.3, 0.06, 0.05], [0.4, 0.05, 0.05], [0.41, 0.01, 0.01]]), seg(12, 8));
  b.use(S(c, 0.2, 0, 1, 0.15));
  limb(b, [-1, -0.6, -0.3, 0, 0.3, 0.6, 1].map((t) => [t * 0.075, 0.17 + 0.12 * t * t, 0.078 - 0.04 * t * t, 0.008]), 4);
  blob(b, 0, 0.15, 0.08, 0.015, 0.02, 0.01, 6, 3);
  b.pop();
}
export function tin(b: Batch, x: number, y: number, z: number, c: number, s = 1) {
  const n = seg(10, 6);
  b.use(S(c, 0.35, 0, 0.3)).lathe(x, y, z, [[0.075 * s, 0], [0.075 * s, 0.2 * s]], n);
  b.use(GOLD).lathe(x, y + 0.07 * s, z, [[0.077 * s, 0], [0.077 * s, 0.06 * s]], n);
  b.lathe(x, y + 0.19 * s, z, [[0.079 * s, 0], [0.079 * s, 0.035 * s], [0, 0.04 * s]], n);
}
export function giftBox(b: Batch, x: number, y: number, z: number, w: number, h: number, c: number, ribbon: Surf = GOLD) {
  b.use(S(c, 0.6, P.grain)).cube(x, y, z, w, h, w * 0.8, 'y');
  b.use(ribbon).cube(x, y, z, w * 0.12, h + 0.003, w * 0.8 + 0.004, 'y');
}
