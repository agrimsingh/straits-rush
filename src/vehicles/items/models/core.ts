import * as THREE from 'three';
import { Kit, PAT, RIG, mat, v3, TAU, sstep, noise3, type V, type Mat } from '../kit';

const RED = mat(0xe0202a, 0.5, 0, { p: PAT.cloth, e: 0.25 });

export function kopi(k: Kit, neckOut?: THREE.Vector3, string = true) {
  // Teardrop: a heavy rounded base that narrows through tension folds into a tied neck.
  const liquid = 0.37, neck = 0.6, top = 0.68;
  const coffee = mat(0x9a643a, 0.12, 0, { p: PAT.kopi, s: 0.35 });
  const film = k.hi ? mat(0xeef1f2, 0.1, 0, { p: PAT.film, s: 0.35, film: true }) : mat(0xcfc6ba, 0.15, 0, { p: PAT.film, s: 0.8 });
  const radius = (y: number) => {
    if (y < 0.15) { const u = (0.15 - y) / 0.15; return 0.235 * Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.3))); }
    if (y < neck) { const u = (y - 0.15) / (neck - 0.15); return 0.036 + 0.199 * (0.5 + 0.5 * Math.cos(Math.pow(u, 1.25) * Math.PI)); }
    const u = (y - neck) / (top - neck); return 0.036 + 0.05 * Math.sin(u * 2.0);
  };
  const folds = k.density < 1 ? 6 : 8;
  const shape = (y: number, a: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    const g = sstep(0.16, neck, y);
    const ph = a * folds + 0.5 * Math.sin(a * 3 + 1) + (y - 0.3) * 1.5;
    const fold = (0.5 + 0.5 * Math.cos(ph));
    const amp = (k.hi ? 1 : 0.4) * (y > neck ? 0.3 : 0.015 + 0.2 * g * g);
    const r = radius(y) * (1 + amp * (fold - 0.6) * 1.6) + (y > neck ? 0.004 : 0);
    const yy = y > neck ? y + 0.015 * Math.sin(a * 3 + 1) * ((y - neck) / (top - neck)) : y;
    return v3(c * r * 1.04, yy, s * r * 0.92);
  };
  const nu = k.hi ? (k.density < 1 ? 24 : 40) : 8;
  k.use(coffee);
  k.grid(nu, k.q(12, 6), (s, t) => {
    const y = 0.004 + (liquid - 0.004) * (t < 0.4 ? (t / 0.4) * 0.3 : 0.3 + ((t - 0.4) / 0.6) * 0.7);
    return { p: shape(y, -s * TAU), u: s, v: y / liquid };
  }, { closed: true });
  k.use(film);
  const up = (t: number) => (t < 0.75 ? liquid + (neck - liquid) * (t / 0.75) : neck + (top - neck) * ((t - 0.75) / 0.25));
  k.grid(nu, k.q(10, 3), (s, t) => { const y = up(t); return { p: shape(y, -s * TAU), u: s * 1.2, v: y }; }, { closed: true });
  if (k.hi) {
    // Liquid surface and floating cubes.
    k.use(mat(0xb08a64, 0.12, 0, { s: 0.4 }));
    const lr = radius(liquid) * 0.97;
    k.lathe([[lr, liquid], [0, liquid - 0.004]], 14, { warp: (p) => { p.z *= 0.9; } });
    k.use(mat(0xc9b49c, 0.08, 0, { p: PAT.cube, s: 0.4 }));
    const cubes: V[] = [[0.065, 0.012, -0.05], [-0.065, 0.01, -0.045], [0.0, 0.025, 0.02], [0.0, 0.0, -0.09], [0.07, 0.0, 0.05]];
    cubes.slice(0, k.density < 1 ? 2 : 5).forEach((p, i) => k.at([p[0], liquid + p[1], p[2]], [0.5 + i * 0.7, i * 1.1, 0.35 + i * 0.4], 1, () => k.box(0.062, 0.056, 0.06, k.density < 1 ? 0 : 0.014)));
  }
  // Two tight wraps of red string.
  k.use(RED);
  for (const w of k.hi && k.density >= 1 ? [0, 1] : [0]) k.at([0, neck + (w - 0.5) * 0.02, 0], [Math.PI / 2 + (w ? 0.06 : -0.05), 0, 0], 1, () => k.torus(0.042, k.hi ? 0.0105 : 0.016, k.q(5, 3), k.q(14, 6)));
  if (k.hi && k.density >= 1) k.at([0.0, neck, -0.05], [0, 0, 0], 1, () => k.sphere(0.017, 8, 6, [1.2, 1, 0.9]));
  if (string) {
    const sr = k.hi ? 0.0105 : 0.016;
    // Long carrying loop.
    k.path([[0, neck, -0.05], [0.05, neck + 0.1, -0.04], [0.12, neck + 0.24, -0.01], [0.12, neck + 0.3, 0.01], [0.08, neck + 0.325, 0.02], [0.03, neck + 0.29, 0.03], [0.0, neck + 0.14, 0.03], [-0.005, neck, -0.04]], sr, k.q(32, 10), k.q(5, 3));
    if (k.hi) {
      k.path([[0, neck, -0.055], [0.04, neck - 0.05, -0.08], [0.06, neck - 0.11, -0.11]], 0.007, 5, 4);
      k.path([[0, neck, -0.055], [-0.03, neck - 0.04, -0.08], [-0.035, neck - 0.08, -0.1]], 0.007, 4, 4);
    }
  }
  // Striped straw.
  const white = mat(0xe6e2da, 0.3), blue = mat(0x1d7fb0, 0.3), A = v3(0.01, liquid - 0.02, 0.02), B = v3(-0.12, neck + 0.24, 0.0);
  const n = k.q(12, 5);
  for (let i = 0; i < n; i++) {
    k.use(i % 2 ? blue : white);
    const p0 = A.clone().lerp(B, i / n), p1 = A.clone().lerp(B, (i + 1) / n);
    k.rod(p0.toArray() as V, p1.toArray() as V, 0.015, k.q(8, 4));
  }
  if (k.hi && k.density >= 1) { k.use(mat(0x222222, 0.8)); k.rod(B.toArray() as V, B.clone().lerp(A, -0.003).toArray() as V, 0.011, 8, true); }
  neckOut?.set(0, neck, -0.04).applyMatrix4(k.xf);
}

export function kopiCarrier(k: Kit, n: number) {
  const necks: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : i / (n - 1) - 0.5, o = new THREE.Vector3();
    k.at([f * (n === 2 ? 0.56 : 0.86), Math.abs(f) * 0.2 - (i % 2) * 0.04, n === 3 && i === 1 ? -0.26 : 0], [0, f * -0.5, f * 0.5], 0.9, () => kopi(k, o, false));
    necks.push(o);
  }
  k.use(RED);
  const knot = v3(0, 0.88, -0.05);
  for (const o of necks) k.tube([o, knot], 0.014, 4);
  k.path([[0, 0.88, -0.05], [0.07, 1.05, -0.05], [0, 1.25, -0.05], [-0.07, 1.05, -0.05], [0, 0.89, -0.05]], 0.016, k.q(16, 8), 4);
  k.at([0, 0.88, -0.05], [0, 0, 0], 1, () => k.sphere(0.025, 6, 4));
}

/** Upright diamond kite in XY; its printed face looks toward -Z. */
export function kite(k: Kit, tails = 1) {
  const pink = mat(0xd8408a, 0.6, 0, { p: PAT.cloth, s: 0.5 });
  const sail = mat(0xd8408a, 0.55, 0, { p: PAT.sail, s: 0.5 });
  const carbon = mat(0x1c1d20, 0.4, 0.2);
  const topY = 0.5, botY = -0.5, midY = 0.14, hw = 0.42;
  const half = (y: number) => hw * (y > midY ? (topY - y) / (topY - midY) : (y - botY) / (midY - botY));
  // Bowed cross spar: wingtips sweep back (+Z).
  const depth = (x: number, y: number) => {
    const w = Math.max(0.001, half(y)), e = Math.min(1, Math.abs(x) / w);
    const bow = 0.13 * (x / hw) ** 2;
    return bow + 0.075 * Math.sin(e * Math.PI) * Math.min(1, Math.abs(y - midY) / 0.25);
  };
  const weight = (x: number, y: number) => {
    const w = Math.max(0.001, half(y)), e = Math.min(1, Math.abs(x) / w);
    return 0.025 * Math.sin(Math.min(1, e * 0.9) * Math.PI) * sstep(0.02, 0.25, Math.abs(y - midY));
  };
  const spine = v3(0, 0, 0).applyMatrix4(k.xf).toArray() as V, solo = !k.xf.elements.some((e, i) => Math.abs(e - (i % 5 ? 0 : 1)) > 1e-6);
  const foldC = solo ? 1 : 0;
  k.use(sail).rig(RIG.flutter, 0, 0.5, foldC, spine);
  const nu = k.q(12, 4);
  for (const [y0, y1, nv] of [[botY, midY, k.q(10, 5)], [midY, topY, k.q(6, 3)]] as const) {
    k.grid(nu, nv, (s, t) => {
      const y = y0 + (y1 - y0) * t, x = (s * 2 - 1) * half(y) * -1;
      // Scalloped trailing edges.
      const sc = y < midY ? 1 - 0.07 * Math.sin(t * Math.PI) : 1;
      return { p: v3(x * sc, y, depth(x, y)), u: -x, v: y, w: weight(x, y) };
    });
  }
  const edge: V[] = [[0, botY, 0], [hw, midY, 0], [0, topY, 0], [-hw, midY, 0]].map(([x, y]) => [x, y, depth(x, y)] as V);
  // Leading-edge sleeves and hem.
  const hem = mat(0x2c2c32, 0.7, 0, { p: PAT.cloth });
  k.rig(RIG.flutter, 0, 0.5, foldC, spine);
  for (let e = 0; e < 4; e++) {
    k.use(e === 1 || e === 2 ? hem : pink);
    const A = v3(...edge[e]), B = v3(...edge[(e + 1) % 4]), pts: THREE.Vector3[] = [], n = k.q(8, 3);
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = A.clone().lerp(B, t);
      if (p.y < midY) p.x *= 1 - 0.07 * Math.sin(((p.y - botY) / (midY - botY)) * Math.PI);
      p.z = depth(p.x, p.y); pts.push(p);
    }
    k.tube(pts, (e === 1 || e === 2) ? 0.013 : 0.007, k.q(5, 3));
  }
  k.use(carbon);
  k.rod([0, botY - 0.02, 0.012], [0, topY + 0.02, 0.012], 0.011, k.q(6, 3));
  const spar: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) { const x = (i / 8 * 2 - 1) * (hw + 0.02); spar.push(v3(x, midY, 0.012 + 0.13 * (x / hw) ** 2)); }
  k.tube(k.hi ? spar : [spar[0], spar[4], spar[8]], 0.01, k.q(6, 3));
  if (k.hi) {
    // Moulded cross connector, end caps on the spars and a short bridle.
    k.use(mat(0x3a3b40, 0.6));
    k.rod([0, midY - 0.035, 0.012], [0, midY + 0.035, 0.012], 0.017, 6, true);
    k.rod([-0.035, midY, 0.013], [0.035, midY, 0.013], 0.016, 6, true);
    for (const s of [-1, 1]) k.rod([s * (hw - 0.01), midY, 0.012 + 0.124], [s * (hw + 0.025), midY, 0.012 + 0.146], 0.015, 6, true);
    k.rod([0, topY, 0.012], [0, topY + 0.025, 0.012], 0.015, 6, true);
    k.use(mat(0x6a3050, 0.8));
    k.rod([0, midY + 0.12, -0.012], [0, 0.02, -0.035], 0.003, 3); k.rod([0, -0.16, -0.012], [0, 0.02, -0.035], 0.003, 3);
  }
  k.unrig().use(pink);
  for (const side of [-1, 1]) {
    const L = 1.1 * tails, root = v3(side * hw * 0.97, midY - 0.02, depth(hw, midY));
    k.rig(RIG.tail, 0, solo ? 10 + side * 1.3 : side * 1.3, 0.09, [root.x, root.y, root.z]);
    k.grid(k.q(2, 1), k.q(20, 8), (s, t) => {
      const c = v3(root.x + side * (0.04 * t + 0.05 * Math.sin(t * 3.2)), root.y - L * t, root.z + 0.25 * t * t * tails);
      const tw = (t * 2.2 + 0.4 * Math.sin(t * 7 + side)) * side, w = 0.07 * (1 - 0.2 * t) + 0.008;
      const off = v3(Math.cos(tw), 0, Math.sin(tw)).multiplyScalar((s - 0.5) * w);
      // A swallowtail cut and a slight cup across the ribbon.
      if (t > 0.99) off.y += 0.05 * (1 - Math.abs(s * 2 - 1));
      off.z += 0.006 * Math.sin(s * Math.PI);
      return { p: c.add(off), u: t * L, v: s * w, w: t };
    });
  }
  k.unrig();
}

/** Flat triangular flag hanging from the origin. */
function pennant(k: Kit, len: number, w: number, m: Mat) {
  k.use(m).rig(RIG.flutter, 0, 2);
  k.grid(k.q(3, 1), k.q(6, 2), (s, t) => {
    const x = (s - 0.5) * w * (1 - t * 0.97);
    return { p: v3(x, -t * len, 0.015 * Math.sin(t * 3) * t + x * 0.15), u: s * w, v: t * len, w: t * 0.012 };
  }, { normal: (s, t) => v3(0.1, 0.15 - t * 0.2, 1) });
  k.unrig();
}

function bulb(k: Kit, r: number, seq: number, sock: Mat, ws: number, hs: number, glow = 5) {
  k.use(sock);
  k.rod([0, 0.0, 0], [0, -r * 0.9, 0], r * 0.42, k.q(8, 4));
  k.use(mat(0xfff0d8, 0.1, 0, { p: PAT.bulb, e: glow, seq }));
  k.at([0, -r * 1.75, 0], [0, 0, 0], 1, () => k.sphere(r, ws, hs, [1, 1.1, 1]));
}

export function showtime(k: Kit) {
  // A level swag of light cable over a low coil.
  const cable = mat(0xa8a49c, 0.5, 0.1), sock = mat(0x6e6a64, 0.45, 0.3), pts: THREE.Vector3[] = [];
  const N = k.q(60, 24), turns = k.q(2, 1.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = t * turns * TAU + 0.4, r = 0.17 + 0.05 * Math.sin(t * Math.PI);
    pts.push(v3(Math.cos(a) * r, 0.02 + 0.07 * t, Math.sin(a) * r + 0.12));
  }
  const swag = (t: number) => v3((t - 0.5) * 1.0, 0.5 - 0.1 * Math.sin(t * Math.PI), -0.05);
  k.use(cable); k.tube(pts, 0.014, k.q(5, 4), { caps: true });
  const line = Array.from({ length: k.q(20, 8) + 1 }, (_, i) => swag(i / k.q(20, 8)));
  k.tube(line, k.q(0.012, 0.018), k.q(5, 4), { caps: true });
  const e0 = pts[pts.length - 1], e1 = swag(0.12);
  k.path([e0.toArray() as V, [-0.3, 0.15, 0.15], [-0.46, 0.38, 0.02], e1.toArray() as V], 0.012, k.q(14, 5), k.q(4, 3));
  [0.25, 0.5, 0.75].forEach((t, i) => {
    const p = swag(t);
    k.at([p.x, p.y, p.z], [0, 0, (t - 0.5) * 0.4], 1, () => bulb(k, 0.082, i / 3, sock, k.q(18, 8), k.q(12, 6), 3.2));
  });
  const cols = [mat(0xd0d0d0, 0.85, 0, { p: PAT.cloth, s: 0.4, tint: 1 }), mat(0xd0d0d0, 0.85, 0, { p: PAT.cloth, s: 0.4, tint: 2 })];
  [0.08, 0.92].forEach((t, i) => { const p = swag(t); k.at([p.x, p.y, p.z - 0.01], [0, 0, (t - 0.5) * 0.5], 1, () => pennant(k, 0.2, 0.14, cols[i])); });
}

/** Festoon strings around a kart, authored in kart space: two smooth helices beside the body streaming aft. */
export function festoons(k: Kit) {
  const cable = mat(0x3a3028, 0.6), sock = mat(0x1e1c1a, 0.5);
  const a: Mat = mat(0xc8c8c8, 0.85, 0, { p: PAT.cloth, s: 0.4, tint: 1 }), b: Mat = mat(0xc8c8c8, 0.85, 0, { p: PAT.cloth, s: 0.4, tint: 2 });
  for (const side of [-1, 1]) {
    const ph = side * 1.4;
    const at = (t: number) => {
      // Axis runs from beside the nose along each flank and out behind; the helix stays clear of the cockpit.
      const ang = t * TAU * 1.6 + (side < 0 ? 1.2 : 0), rad = 0.1 + 0.2 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85);
      const ax = 0.45 + 0.72 * sstep(-0.05, 0.3, t) + 0.25 * sstep(0.55, 1, t);
      const ay = 0.55 + 0.45 * sstep(0, 0.5, t) - 0.15 * sstep(0.7, 1, t);
      return v3(side * (ax + Math.cos(ang) * rad * 0.8), ay + Math.sin(ang) * rad, -1.25 + t * 3.5);
    };
    const N = k.q(40, 16), pts = Array.from({ length: N + 1 }, (_, i) => at(i / N));
    k.use(cable).rig(RIG.unwind, 0, ph, 0.02);
    k.tube(pts, k.q(0.009, 0.016), k.q(4, 3), { w: (t) => t });
    const n = k.q(12, 7);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.6) / n, p = at(t);
      k.rig(RIG.unwind, t, ph, 0.02);
      const r = k.q(0.078, 0.11);
      // Rubber socket, then the globe hanging below it.
      if (k.hi) { k.use(sock); k.rod([p.x, p.y, p.z], [p.x, p.y - r * 0.7, p.z], r * 0.38, 5); }
      k.use(mat(0xfff0d8, 0.1, 0, { p: PAT.bulb, e: 13, seq: ((i / n) + (side < 0 ? 0.5 : 0)) % 1 }));
      k.at([p.x, p.y - r * (k.hi ? 1.5 : 0.6), p.z], [0, 0, 0], 1, () => k.sphere(r, k.q(7, 5), k.q(5, 3), [1, 1.08, 1]));
    }
    for (let i = 0; i < 4; i++) {
      const t = 0.62 + i * 0.1, p = at(t);
      k.at([p.x, p.y - 0.02, p.z], [-1.15, side * 0.6, side * 1.3], 1, () => {
        k.use(i % 2 ? b : a).rig(RIG.unwind, t, ph, 0.02);
        k.grid(k.q(2, 1), k.q(5, 2), (s, u) => ({ p: v3((s - 0.5) * 0.28 * (1 - u * 0.97), -u * 0.42, Math.sin(u * 5 + i) * 0.035 * u + (s - 0.5) * 0.04 * u), u: s * 0.2, v: u * 0.36, w: t + u * 0.03 }));
      });
    }
    k.unrig();
  }
}

export function chope(k: Kit) {
  // Soft-edged block lying flat, crimped at both ends; the tissue rises from the top.
  const W = 0.36, D = 0.22, T = 0.12;
  const filmM = mat(0x4fa8dc, 0.28, 0, { p: PAT.chope });
  const plain = mat(0x4fa8dc, 0.28, 0, { p: PAT.film });
  const nu = k.q(26, 8), nv = k.q(18, 6);
  const sp = (x: number, e: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x)), e)), 1 / e);
  const pillow = (s: number, t: number, side: number) => {
    // Denser samples on the shoulders.
    const sh = (v: number) => { const q = v * 2 - 1; return Math.sign(q) * (1 - (1 - Math.abs(q)) ** 1.5); };
    const x = sh(s), z = sh(t);
    // A stack of folded tissues: flat on top, squarer at the sides, pinched into the end seals.
    const th = T * Math.pow(sp(x, 9), 0.7) * (0.55 + 0.45 * Math.pow(sp(z, 7), 0.7)) * (Math.abs(x) > 0.999 ? 0 : 1);
    const wr = k.hi ? (noise3(x * 6, z * 6, side * 3) - 0.5) * 0.012 * sstep(0.4, 0.9, Math.max(Math.abs(x), Math.abs(z))) : 0;
    const zz = z * D * (0.97 + 0.03 * Math.abs(x) ** 4);
    return v3(x * W, side * (th + wr) * (side < 0 ? 0.6 : 1), zz + (Math.abs(z) > 0.999 ? Math.sign(z) * 0.004 : 0));
  };
  const skin = (ns: number, nt: number, side: number, uv: (p: THREE.Vector3) => [number, number]) => {
    // Close the long sides with an extra row down to the midline.
    k.grid(ns, nt + 2, (s, _t, _i, j) => {
      const t = Math.min(1, Math.max(0, (j - 1) / nt)), p = pillow(s, t, side);
      if (j === 0 || j === nt + 2) { p.y = 0; p.z -= Math.sign(p.z) * 0.012; }
      const [u, v] = uv(p);
      return { p, u, v };
    }, { flip: side > 0 });
  };
  k.use(filmM); skin(nu, nv, 1, (p) => [-p.x, -p.z + 0.1]);
  k.use(plain); skin(nu >> 1, nv >> 1, -1, (p) => [p.x, p.z]);
  k.use(mat(0x4fa8dc, 0.35, 0, { p: PAT.crimp }));
  const teeth = k.q(16, 1);
  for (const s of [-1, 1]) {
    // Crimped fin with a serrated cut.
    for (const up of [1, -1]) k.grid(1, teeth * (k.hi ? 2 : 1), (a, t, _i, j) => {
      const z = (t * 2 - 1) * D, len = k.hi ? 0.055 + (j % 2) * 0.012 : 0.06;
      return { p: v3(s * (W - 0.005 + a * (len + 0.005)), up * (0.006 - a * 0.003), z), u: a * len, v: z };
    }, { flip: s * up < 0 });
  }
  // A tissue corner pulled from the slit, gathered at the root and flopping over.
  const tissue = mat(0xe8e8e4, 1, 0, { p: PAT.paper, s: 0.6 });
  k.use(tissue).rig(RIG.flutter, 0, 1);
  const fold = (s: number, t: number) => {
    const width = 0.14 * (0.75 + 0.4 * sstep(0, 0.35, t)) * (1 - 0.95 * Math.max(0, (t - 0.4) / 0.6));
    const e = s * 2 - 1;
    const pleat = Math.sin(s * Math.PI * 4 + t * 1.5) * 0.026 + (noise3(s * 5, t * 5, 1) - 0.5) * 0.025;
    const rise = 0.25 * Math.sin(t * 1.7), lean = 0.12 * t * t;
    return v3(e * width - 0.06 * t, T * 0.92 + rise - 0.03 * e * e * t, pleat * (1 - 0.5 * t) + lean);
  };
  k.grid(k.q(16, 4), k.q(10, 3), (s, t) => ({ p: fold(s, t), u: s * 0.3, v: t * 0.3, w: t * t * 0.008, surf: { m: tissue, ao: 0.65 + 0.35 * Math.min(1, t * 2.5) } }));
  k.unrig();
}

export function skyToll(k: Kit) {
  // Folded width ~2.5; two nested sliding truss stages carry wings out to 6 m.
  const graph = mat(0x55595f, 0.5, 0.6, { p: PAT.steel });
  const worn = { ...graph, p: PAT.wear };
  const pin = mat(0x8c9096, 0.32, 1, { p: PAT.steel });
  const dark = mat(0x121315, 0.55, 0.4);
  const led = mat(0xff2020, 0.3, 0, { p: PAT.led, e: 3.2 });
  k.edge = worn;
  const lamp = mat(0xff0510, 0.3, 0, { e: 1.8 });
  const HC = 1.2, HH = 0.28, HD = 0.24;
  const truss = (x0: number, x1: number, hh: number, hd: number, bays: number, th: number) => {
    k.use(graph);
    for (const y of [-hh, hh]) for (const z of [-hd, hd]) k.beam([x0, y, z], [x1, y, z], th, th, th > 0.06 ? 0.012 : 0);
    if (!k.hi) { k.use(mat(0x2a2c30, 0.6, 0.3)); k.at([(x0 + x1) / 2, 0, 0], [0, 0, 0], 1, () => k.box(Math.abs(x1 - x0), hh * 1.6, hd * 1.4)); return; }
    for (let i = 0; i < bays; i++) {
      const a = x0 + ((x1 - x0) * i) / bays, b = x0 + ((x1 - x0) * (i + 1)) / bays, s = i % 2 ? 1 : -1;
      for (const z of [-hd, hd]) k.beam([a, -hh * s, z], [b, hh * s, z], th * 0.55);
      if (th > 0.06) k.beam([a, -hh, -hd * s], [b, -hh, hd * s], th * 0.5);
      for (const z of [-hd, hd]) if (i && th > 0.045) k.beam([a, -hh, z], [a, hh, z], th * 0.6);
    }
  };
  // Core.
  truss(-HC, HC, HH, HD, 8, 0.07);
  // LED panels on both faces.
  const PW = 1.26, PH = 0.42;
  k.use(graph); k.box(PW + 0.12, PH + 0.12, HD * 2 + 0.14, 0.025);
  k.use(graph); k.at([0, PH / 2 + 0.06, -HD - 0.1], [0.2, 0, 0], 1, () => k.box(PW + 0.16, 0.035, 0.14, 0.01));
  k.use(led);
  for (const s of [-1, 1]) k.grid(1, 1, (u, v) => ({ p: v3((u - 0.5) * PW * s, (v - 0.5) * PH, (HD + 0.075) * s), u: s > 0 ? 1 - u : u, v }));
  // Sensor pods under the core.
  for (const x of [-0.2, 0.2]) {
    k.use(graph); k.at([x, -HH - 0.08, 0], [0, 0, 0], 1, () => k.box(0.24, 0.14, 0.26, 0.025));
    k.use(lamp); k.at([x, -HH - 0.155, 0], [0, 0, 0], 1, () => k.box(0.14, 0.02, 0.16));
  }
  // Ducted fan carried on a swept pylon.
  const fanY = HH + 0.5;
  k.use(graph);
  k.at([0, HH - 0.01, 0.02], [0, 0, 0], 1, () => k.box(0.36, 0.09, HD * 2 + 0.08, 0.015));
  k.at([0, HH, 0.04], [0, -Math.PI / 2, 0], 1, () => k.extrude([[-0.24, 0], [0.22, 0], [0.2, 0.28], [-0.08, 0.28]], 0.16, 0.015));
  if (k.hi) for (const x of [-1, 1]) k.rod([x * 0.42, HH + 0.02, 0.04], [x * 0.2, fanY - 0.17, 0.06], 0.025, 5);
  k.at([0, fanY, 0.05], [Math.PI / 2, 0, 0], 1, () => {
    k.use(graph);
    k.lathe(k.hi ? [[0.25, -0.2, pin], [0.275, -0.19], [0.29, -0.14, graph], [0.3, 0.1], [0.27, 0.22], [0.25, -0.2]] : [[0.25, -0.2], [0.3, -0.1], [0.28, 0.22]], k.q(20, 8), { crease: 60 });
    k.use(dark); k.lathe([[0.25, 0.2], [0.24, -0.2]], k.q(20, 8));
  });
  k.use(mat(0x200505, 0.5, 0, { e: 0.2 })); k.rod([0, fanY, 0.2], [0, fanY, 0.22], 0.24, k.q(14, 8), true);
  k.use(dark); k.rod([0, fanY, -0.12], [0, fanY, 0.3], 0.07, k.q(8, 4), true, 0.02);
  if (k.hi) for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.beam([0, fanY, 0.12], [Math.cos(a) * 0.25, fanY + Math.sin(a) * 0.25, 0.12], 0.03); }
  k.use(mat(0xff1020, 0.4, 0, { e: 1.5 })); k.at([0, fanY, 0.26], [0, 0, 0], 1, () => k.torus(0.2, 0.025, 3, k.q(16, 6)));
  k.use(mat(0x8a8e94, 0.35, 1)).rig(RIG.spin, 23, 0, 0, [0, fanY, 0]);
  for (let i = 0; i < k.q(7, 4); i++) k.at([0, fanY, -0.04], [0, 0, (i / k.q(7, 4)) * TAU], 1, () => k.at([0, 0.14, 0], [0, 0.6, 0], 1, () => k.box(0.07, 0.19, 0.01)));
  k.unrig().use(graph);
  // Fixed end frames of the core.
  if (k.hi) for (const s of [-1, 1]) for (const y of [-1, 1]) k.beam([s * HC, y * HH, -HD], [s * HC, y * HH, HD], 0.07);

  for (const s of [-1, 1]) {
    // Stage 1 slides 0.9, stage 2 slides 1.75.
    k.rig(RIG.hinge2, s * 0.9, 0, 0.0);
    truss(s * 0.2, s * (HC - 0.02), HH - 0.07, HD - 0.07, 4, 0.05);
    k.rig(RIG.hinge2, s * 1.72, 0, 0.25);
    truss(s * 0.3, s * (HC - 0.04), HH - 0.13, HD - 0.13, 4, 0.04);
    // End frame with inset plate, ribs and marker lamps.
    const ex = s * (HC - 0.02);
    k.use(graph); k.at([ex, 0, 0], [0, 0, 0], 1, () => k.box(0.09, HH * 2 + 0.08, HD * 2 + 0.08, 0.02));
    if (k.hi) {
      k.use(dark); k.at([ex + s * 0.045, 0.02, 0], [0, 0, 0], 1, () => k.box(0.012, 0.4, 0.36));
      k.use(graph);
      for (let i = -1; i <= 1; i++) k.at([ex + s * 0.055, 0.06 + i * 0.1, 0], [0, 0, 0.5 * s], 1, () => k.box(0.02, 0.06, 0.32));
      k.use(lamp); k.at([ex + s * 0.055, -0.12, 0], [0, 0, 0], 1, () => k.box(0.012, 0.05, 0.3));
    }
    // Hinge: two clevis lugs and a through pin.
    const lx = s * (HC - 0.05), ly = -HH - 0.1;
    k.use(graph);
    for (const z of k.hi ? [-0.2, 0.2] : [0]) k.at([lx, ly + 0.03, z], [0, 0, 0], 1, () => k.box(0.16, 0.22, k.hi ? 0.05 : 0.42, 0.015));
    if (k.hi) { k.use(pin); k.rod([lx, ly, -0.27], [lx, ly, 0.27], 0.045, 8, true); }
    // Fold-down legs, carried by the slide.
    k.rig(RIG.carry, s * 1.5, s * 1.72, 0.25, [lx, ly, 0]);
    k.use(graph);
    k.rod([lx, ly, -0.17], [lx, ly, 0.17], 0.08, k.q(10, 5));
    k.beam([lx, ly, -0.12], [lx - s * 0.75, ly, -0.15], 0.06); k.beam([lx, ly, 0.12], [lx - s * 0.75, ly, 0.15], 0.06);
    k.beam([lx, ly - 0.04, 0], [lx - s * 0.75, ly - 0.02, 0], 0.05);
    if (k.hi) k.beam([lx - s * 0.1, ly, -0.12], [lx - s * 0.65, ly, 0.14], 0.03);
    k.at([lx - s * 0.78, ly, 0], [0, 0, 0], 1, () => k.box(0.06, 0.16, 0.44, 0.015));
    k.use(lamp); for (const z of [-1, 1]) k.grid(1, 1, (u, v) => ({ p: v3(lx - s * 0.4 + (u - 0.5) * 0.25, ly + (v - 0.5) * 0.035, z * 0.175), u, v }), { flip: z < 0 });
    // Light strips along the slides.
    k.rig(RIG.hinge2, s * 0.9, 0, 0.0);
    for (const z of [-1, 1]) k.grid(1, 1, (u, v) => ({ p: v3(s * 0.6 + (u - 0.5) * 0.5, (v - 0.5) * 0.05, z * (HD - 0.06)), u, v }), { flip: z < 0 });
  }
  k.unrig();
}
