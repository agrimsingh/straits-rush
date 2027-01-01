/** Procedurally baked detail atlas (one array texture). Runs in a worker. */
export const TILE = 256;
export const FACES = 8;
/** Layer of the first cloth tile: torso, arm, leg, skirt. Then the hair tile. */
export const CLOTH0 = FACES * 2, HAIR_L = FACES * 2 + 4, LAYERS = FACES * 2 + 5;
/** Front projection window of a face tile in bind metres. */
export const FACE_W = 0.14, FACE_Y = 1.478, FACE_H = 0.17;
export const EYE_X = 0.031, EYE_Y = 1.588, MOUTH_Y = 1.523;

const TAU = Math.PI * 2;
const cl = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sm = (a: number, b: number, x: number) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const G = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
const E = (x: number, y: number, rx: number, ry: number) => Math.exp(-((x / rx) ** 2 + (y / ry) ** 2));
const band = (d: number, w: number, s = 0.0006) => 1 - sm(w - s, w + s, Math.abs(d));

function h2(x: number, y: number, s: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vn(x: number, y: number, s: number, per = 4096) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = ((i % per) + per) % per, b = (a + 1) % per;
  const p = h2(a, j, s), q = h2(b, j, s), r = h2(a, j + 1, s), t = h2(b, j + 1, s);
  return p + (q - p) * u + (r - p) * v + (p - q - r + t) * u * v;
}
const byte = (f: number) => (f <= 0 ? 0 : f >= 1 ? 255 : (f * 255 + 0.5) | 0);

interface FaceVar { open: number; tilt: number; crease: number; brow: number; arch: number; browY: number; lip: number; lipW: number; red: number; age: number; beard: number; stache: number; nose: number; mole: number }
const F = (o: Partial<FaceVar>): FaceVar => ({ open: 1, tilt: 0.001, crease: 0.6, brow: 0.8, arch: 0.004, browY: 0, lip: 1, lipW: 0.023, red: 0.5, age: 0.1, beard: 0, stache: 0, nose: 1, mole: 0, ...o });
/** 0-2 women, 3-5 men, 6 senior woman, 7 senior man. */
const VARS: FaceVar[] = [
  F({ open: 1.05, tilt: 0.0016, crease: 0.35, brow: 0.5, arch: 0.004, lip: 1.05, lipW: 0.022, red: 1, nose: 0.9 }),
  F({ open: 1.15, tilt: 0.0008, crease: 1, brow: 0.72, arch: 0.005, browY: 0.001, lip: 1.2, lipW: 0.023, red: 0.8, age: 0.2, nose: 1.05, mole: 1 }),
  F({ open: 1.0, tilt: 0.0012, crease: 0.7, brow: 0.6, arch: 0.003, browY: -0.001, lip: 0.9, lipW: 0.024, red: 0.6, age: 0.5, nose: 1 }),
  F({ open: 0.92, tilt: 0.001, crease: 0.3, brow: 1.05, arch: 0.002, browY: -0.002, lip: 0.95, lipW: 0.025, red: 0.2, nose: 1.1 }),
  F({ open: 1.05, tilt: 0.0004, crease: 0.9, brow: 1.2, arch: 0.0025, browY: -0.001, lip: 1.1, lipW: 0.026, red: 0.15, age: 0.3, beard: 0.45, stache: 0.4, nose: 1.15 }),
  F({ open: 0.95, tilt: 0.0, crease: 0.6, brow: 1.0, arch: 0.003, browY: -0.002, lip: 0.85, lipW: 0.025, red: 0.1, age: 0.55, beard: 0.15, stache: 0.85, nose: 1.05 }),
  F({ open: 0.78, tilt: -0.0008, crease: 0.5, brow: 0.42, arch: 0.0035, browY: -0.002, lip: 0.65, lipW: 0.023, red: 0.45, age: 1, nose: 1.1, mole: 2 }),
  F({ open: 0.75, tilt: -0.0012, crease: 0.5, brow: 0.95, arch: 0.002, browY: -0.003, lip: 0.6, lipW: 0.026, red: 0.05, age: 1, beard: 0.25, nose: 1.2 }),
];

function normals(hgt: Float32Array, k: number, wrap: boolean, put: (i: number, nx: number, ny: number) => void) {
  const N = TILE;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const l = wrap ? (i + N - 1) % N : Math.max(0, i - 1), r = wrap ? (i + 1) % N : Math.min(N - 1, i + 1);
    const d = Math.max(0, j - 1), u = Math.min(N - 1, j + 1);
    const o = j * N + i;
    const dx = (hgt[j * N + r]! - hgt[j * N + l]!) * k, dy = (hgt[u * N + i]! - hgt[d * N + i]!) * k;
    put(o, -dx / Math.sqrt(1 + dx * dx + dy * dy), -dy / Math.sqrt(1 + dx * dx + dy * dy));
  }
}

/**
 * Face layers. Colour: r luminance x2, g red tint, b hair pigment, a saturation loss.
 * Relief: rg normal, b occlusion, a gloss.
 */
function face(out: Uint8Array, v: number) {
  const V = VARS[v]!, N = TILE, A = out.subarray(v * 2 * N * N * 4), Bq = out.subarray((v * 2 + 1) * N * N * 4);
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N - 0.5) * FACE_W, y = FACE_Y + ((j + 0.5) / N) * FACE_H, ax = Math.abs(x);
    const nz = vn(x * 90 + 50, y * 90, v) - 0.5, grain = h2(i, j, v + 40) - 0.5;
    const blot = vn(x * 160 + 20, y * 160, v + 60) - 0.5;
    let lum = 0.97 + nz * 0.13 + blot * 0.06 + grain * 0.045, red = 0, pig = 0, des = 0, ao = 1, gloss = 0.3;
    let h = grain * 0.00003;

    // complexion
    red += Math.max(0, blot) * 0.35 * sm(0.068, 0.05, ax) + (0.4 + 0.4 * V.red) * E(ax - 0.04, y - 1.56, 0.018, 0.015) + 0.45 * E(x, y - 1.553, 0.013, 0.011) + 0.15 * E(x, y - 1.492, 0.02, 0.012);
    gloss += 0.35 * E(x, y - 1.57, 0.008, 0.02) + 0.25 * E(ax - 0.02, y - 1.63, 0.02, 0.012) + 0.15 * E(ax - 0.042, y - 1.568, 0.012, 0.008);
    lum -= 0.12 * sm(0.045, 0.07, ax) * sm(1.6, 1.53, y);
    ao -= 0.15 * E(ax - 0.016, y - 1.572, 0.007, 0.016);
    ao -= 0.16 * E(ax - EYE_X + 0.006, y - EYE_Y - 0.002, 0.022, 0.013);
    red += 0.1 * E(ax - EYE_X, y - EYE_Y + 0.008, 0.016, 0.006);

    const ex = ax - EYE_X, ey = y - EYE_Y;
    if (Math.abs(ex) < 0.03 && Math.abs(ey) < 0.035) {
      // almond opening
      const W = 0.0155, u = ex / W;
      const line = ey - V.tilt * u;
      const sh = Math.max(0, 1 - u * u);
      const up = 0.0068 * V.open * Math.pow(sh, 0.75) * (1 - 0.15 * u), lo = -0.0048 * (0.6 + 0.4 * V.open) * Math.pow(sh, 0.8) * (1 + 0.2 * u);
      const inside = Math.abs(u) < 1 ? sm(-0.0004, 0.0004, Math.min(up - line, line - lo)) : 0;
      const lidMask = Math.abs(u) < 1.15 ? Math.pow(Math.max(0, 1 - (u / 1.15) ** 2), 0.6) : 0;
      h += 0.0012 * E(ex, ey, 0.014, 0.008);
      const crease = up + (0.0022 + 0.0025 * V.crease) * sh + 0.0008;
      if (Math.abs(u) < 1) {
        h -= 0.0006 * band(line - crease, 0.0005, 0.0008) * V.crease;
        ao -= 0.25 * V.crease * band(line - crease, 0.0007, 0.0012);
        lum -= 0.12 * band(line - crease, 0.0008, 0.001);
      }
      lum -= 0.18 * E(ex, ey - 0.004, 0.019, 0.009);
      // under-eye
      ao -= (0.06 + 0.18 * V.age) * band(ey + 0.0095 - 0.003 * u * u, 0.0008, 0.0015) * lidMask;
      h -= 0.0005 * V.age * band(ey + 0.0095 - 0.003 * u * u, 0.001, 0.0015) * lidMask;
      if (inside > 0) {
        const ir = Math.hypot(ex + 0.0003, ey - 0.0008) / 0.0066;
        const shade = 0.65 + 0.35 * sm(0, 0.003, up - line);
        let el = 1.35 * shade * (1 - 0.35 * u * u), er = 0.1 + 0.5 * sm(-0.6, -1, u), ed = 0.75;
        if (ir < 1.1) {
          const m = sm(1.08, 0.92, ir);
          const iv = ir < 0.42 ? 0.03 : 0.08 + 0.08 * (1 - sm(0.5, 1, ir)) + grain * 0.04;
          el += (iv * shade - el) * m; ed -= 0.55 * m;
        }
        if (Math.hypot(x - Math.sign(x) * EYE_X + 0.0018, ey - 0.0022) < 0.0011) { el = 2; ed = 1; }
        lum += (el - lum) * inside; red += (er - red) * inside; des = ed * inside;
        gloss += (1 - gloss) * inside; h -= 0.0008 * inside;
      }
      const lash = Math.abs(u) < 1.08 ? band(line - up - 0.0004, 0.0017 + 0.0006 * V.red) : 0;
      lum = lum + (0.08 - lum) * lash * 0.95; des = Math.max(des, lash * 0.5); red *= 1 - lash;
      lum -= 0.35 * (Math.abs(u) < 1 ? band(line - lo + 0.0004, 0.0005) : 0);
      // brow
      const bu = (ax - 0.013) / 0.039;
      if (bu > -0.1 && bu < 1.1) {
        const t = cl(bu);
        const by = EYE_Y + 0.0155 + V.browY + V.arch * Math.sin(Math.min(1, t * 0.75) * Math.PI) - 0.003 * t * t;
        const th = (0.0028 + 0.0028 * V.brow) * (1 - 0.65 * t * t) * (0.8 + 0.2 * sm(0, 0.15, t));
        const strand = vn(ax * 900, (y - by) * 300 - t * 8, v + 7);
        const m = (1 - sm(th * 0.65, th * 1.15, Math.abs(y - by))) * sm(-0.06, 0.12, bu) * sm(1.05, 0.85, bu);
        pig = Math.max(pig, cl(m * (1.0 + 0.2 * strand) * (0.95 + 0.2 * Math.min(1, V.brow))));
        h += 0.0004 * m;
      }
      // crow's feet
      if (u > 1 && V.age > 0.3) for (let k = -1; k <= 1; k++) { const c = band(ey - k * 0.004 - (ex - W) * k * 0.4, 0.0003, 0.0005) * sm(0.026, 0.017, ex); h -= 0.0004 * c * V.age; ao -= 0.2 * c * V.age; }
    }
    // forehead lines
    if (V.age > 0.4 && y > 1.62) for (let k = 0; k < 3; k++) {
      const c = band(y - (1.627 + k * 0.0075) - 0.0015 * Math.sin(x * 90 + k), 0.0003, 0.0006) * sm(0.04, 0.015, ax) * sm(0.4, 1, V.age);
      h -= 0.0005 * c; ao -= 0.22 * c;
    }
    // nose
    const nw = 0.016 * V.nose;
    if (ax < 0.03 && y > 1.535 && y < 1.58) {
      const nos = E(ax - 0.0078 * V.nose, y - 1.5465, 0.0042, 0.0024);
      lum -= 0.65 * nos; h -= 0.0015 * nos; ao -= 0.5 * nos;
      const al = Math.hypot((ax - nw * 0.55) / (nw * 0.5), (y - 1.552) / 0.0075);
      const rim = band(al - 1, 0.06, 0.12) * sm(nw * 0.5, nw * 0.8, ax);
      h -= 0.0007 * rim; ao -= 0.35 * rim; lum -= 0.1 * rim;
      ao -= 0.3 * E(x, y - 1.5435, nw * 0.9, 0.004); lum -= 0.12 * E(x, y - 1.5435, nw * 0.9, 0.004);
      h -= 0.0003 * G(x, 0, 0.003) * G(y, 1.537, 0.005);
    }
    // nasolabial fold
    if (y > 1.515 && y < 1.562) {
      const t = cl((1.556 - y) / 0.04), fx = nw * 1.25 + 0.014 * Math.sqrt(t) + 0.002;
      const c = G(ax, fx, 0.0013) * Math.sin(t * Math.PI) * (0.2 + 0.8 * V.age);
      h -= 0.0011 * c; ao -= 0.35 * c; h += 0.0006 * G(ax, fx + 0.005, 0.004) * Math.sin(t * Math.PI) * V.age;
    }
    // mouth
    const mu = x / V.lipW, my = y - MOUTH_Y - 0.0012 * mu * mu;
    if (Math.abs(mu) < 1.3 && Math.abs(my) < 0.02) {
      const s = Math.max(0, 1 - mu * mu);
      const top = (0.0046 * Math.pow(s, 0.7) * (1 + 0.25 * G(Math.abs(mu), 0.25, 0.15) - 0.2 * G(mu, 0, 0.1))) * V.lip, bot = -0.0062 * Math.pow(s, 0.8) * V.lip;
      const m = Math.abs(mu) < 1 ? sm(-0.0006, 0.0006, Math.min(top - my, my - bot)) : 0;
      h += 0.0016 * m * (0.5 + 0.5 * s) - 0.0012 * G(my, 0, 0.001) * s;
      lum *= 1 - (0.22 + 0.16 * V.red) * m; red += (0.6 + 1.1 * V.red) * m; gloss += 0.3 * m * V.red;
      const sl = Math.abs(mu) < 1.05 ? band(my, 0.0009 + 0.0005 * s) : 0;
      lum -= lum * 0.7 * sl; ao -= 0.5 * sl + 0.2 * E(ax - V.lipW, y - MOUTH_Y, 0.003, 0.003);
      ao -= 0.18 * E(x, y - MOUTH_Y + 0.013, 0.014, 0.004);
    }
    // facial hair
    if (V.beard > 0 || V.stache > 0) {
      const sp = 0.5 + 0.5 * vn(x * 1600 + 300, y * 1200, 9) + grain * 0.5;
      const clear = 1 - sm(1.35, 1.0, Math.hypot(x / V.lipW, (y - MOUTH_Y + 0.001) / 0.0075));
      const st = sm(V.lipW + 0.004, V.lipW - 0.004, ax) * sm(1.528 - 0.004 * sm(0.01, 0.028, ax), 1.531 - 0.004 * sm(0.01, 0.028, ax), y) * sm(1.542, 1.537, y);
      const bd = sm(1.545 + 0.04 * sm(0.04, 0.065, ax), 1.525 + 0.03 * sm(0.04, 0.065, ax), y) * clear;
      pig = Math.max(pig, cl(V.stache * st * sp), cl(V.beard * bd * sp));
      h += 0.0003 * (V.stache * st) * sp;
    }
    if (V.mole === 1) lum -= 0.5 * E(x - 0.044, y - 1.552, 0.0015, 0.0015);
    if (V.mole === 2) lum -= 0.1 * cl(vn(x * 400 + 99, y * 400, 3) * 4 - 2.6);

    // fade the tile border to neutral
    const e = sm(0, 0.06, Math.min((i + 0.5) / N, 1 - (i + 0.5) / N)) * sm(FACE_Y + FACE_H, FACE_Y + FACE_H - 0.008, y);
    const o = j * N + i;
    H[o] = h * e;
    A[o * 4] = byte((1 + (lum - 1) * e) * 0.5); A[o * 4 + 1] = byte((red * e) / 2); A[o * 4 + 2] = byte(pig * e); A[o * 4 + 3] = byte(des * e);
    Bq[o * 4 + 2] = byte(1 - (1 - cl(ao)) * e); Bq[o * 4 + 3] = byte(0.3 + (gloss - 0.3) * e);
  }
  normals(H, 0.5 / (FACE_W / N), false, (o, nx, ny) => { Bq[o * 4] = byte(0.5 + nx * 0.5); Bq[o * 4 + 1] = byte(0.5 + ny * 0.5); });
}

/** One tapered crease, period around u. */
const crease = (u: number, v: number, u0: number, v0: number, len: number, slope: number, w: number, bend = 0) => {
  let du = u - u0; du -= Math.round(du);
  const t = du / len; if (t < -1 || t > 1) return 0;
  const d = (v - v0 - slope * du - bend * t * t) / w;
  return (1 - t * t) * (Math.exp(-d * d * 0.5) - 0.45 * Math.exp(-((d - 1.8) ** 2) * 0.4));
};

/** Cloth layers: rg normal, b cavity, a seam/stitch mask. u = 0.5 is the front; v runs along the part. */
function cloth(out: Uint8Array, k: number) {
  const N = TILE, O = out.subarray((CLOTH0 + k) * N * N * 4), H = new Float32Array(N * N), S = new Float32Array(N * N);
  let seed = 11 + k * 97; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cr: number[][] = [];
  const addc = (n: number, u0: number, us: number, v0: number, v1: number, len: number, slope: number, w: number, a: number) => {
    for (let q = 0; q < n; q++) cr.push([u0 + (r() - 0.5) * us, v0 + ((q + r()) / n) * (v1 - v0), len * (0.6 + 0.8 * r()), (r() - 0.5) * 2 * slope, w * (1.0 + 0.9 * r()), (r() - 0.5) * 0.05, a * (0.6 + 0.9 * r())]);
  };
  if (k === 0) { // v = (y - 0.8) / 0.7
    addc(4, 0.5, 0.4, 0.14, 0.4, 0.1, 0.5, 0.016, 0.7); addc(3, 0, 0.4, 0.16, 0.4, 0.1, 0.4, 0.016, 0.6);
    for (const s of [-1, 1]) for (let q = 0; q < 2; q++) cr.push([0.5 + s * (0.17 - q * 0.02 - r() * 0.03), 0.68 - q * 0.1 + r() * 0.04, 0.07 + r() * 0.04, s * (0.8 + r()), 0.02, 0.02, 0.5 + r() * 0.4]);
  } else if (k === 1) { // v = along arm
    addc(8, 0.5, 0.7, 0.46, 0.63, 0.25, 0.25, 0.009, 1.1); addc(5, 0.5, 1, 0.12, 0.35, 0.2, 0.3, 0.012, 0.8);
    addc(7, 0.5, 1, 0.8, 0.97, 0.3, 0.12, 0.008, 1); addc(3, 0.2, 0.6, 0.65, 0.8, 0.2, 0.4, 0.012, 0.6);
  } else if (k === 2) { // v = along leg
    addc(6, 0.05, 0.4, 0.47, 0.58, 0.2, 0.1, 0.007, 1.1); addc(4, 0.5, 0.5, 0.42, 0.62, 0.2, 0.12, 0.012, 0.7);
    addc(8, 0.5, 1, 0.86, 1.0, 0.3, 0.12, 0.008, 1.1); addc(4, 0.3, 0.8, 0.65, 0.85, 0.2, 0.4, 0.012, 0.6);
    for (let q = 0; q < 4; q++) cr.push([0.4 - q * 0.01 + (r() - 0.5) * 0.05, 0.16 + q * 0.04, 0.14, 0.35, 0.011, 0.01, 0.7]);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    let h = 0, s = 0;
    const wv = v + 0.012 * (vn(u * 8, v * 8, k, 8) - 0.5);
    for (const c of cr) if (Math.abs(wv - c[1]!) < 0.25) h += c[6]! * crease(u, wv, c[0]!, c[1]!, c[2]!, c[3]!, c[4]!, c[5]!);
    const weave = (h2(i, j, 5) - 0.5) * 0.06 + 0.2 * (vn(u * 8, v * 6, k + 20, 8) - 0.5);
    if (k === 0) {
      h += 0.5 * (vn(u * 10, v * 2, 3, 10) - 0.5) * 2.0 * sm(0.5, 0.1, v);
      s = Math.max(G(u, 0.25, 0.004), G(u, 0.75, 0.004)) * sm(0.75, 0.7, v);
    } else if (k === 1) s = G(u, 0.25, 0.008) * 0.5;
    else if (k === 2) { s = G(u, 0.75, 0.007) + G(u, 0.25, 0.007) * 0.6; h += 0.5 * G(u, 0.5, 0.012) * sm(0.15, 0.3, v); s = Math.max(s, G(v, 0.12 + (0.75 - u) * 0.8, 0.004) * sm(0.58, 0.62, u) * sm(0.76, 0.74, u)); }
    else {
      const w = vn(u * 6, v * 2, 8, 6);
      h = (Math.sin(u * TAU * 11 + w * 7) + 0.4 * Math.sin(u * TAU * 19 + w * 4 + v * 2)) * sm(0.0, 0.6, v) * 0.6;
      s = G(u, 0.25, 0.003) + G(v, 0.96, 0.003) + G(v, 0.05, 0.004);
    }
    h -= s * 0.5;
    H[j * N + i] = h + weave; S[j * N + i] = s;
  }
  normals(H, k === 3 ? 2 : 1.0, true, (o, nx, ny) => { O[o * 4] = byte(0.5 + nx * 0.5); O[o * 4 + 1] = byte(0.5 + ny * 0.5); O[o * 4 + 2] = byte(0.5 + H[o]! * 0.16); O[o * 4 + 3] = byte(S[o]!); });
}

/** Hair: strands along v. r broad clump, g fine strand, b soft slope, a per-strand random. Tileable in u. */
function hair(out: Uint8Array) {
  const N = TILE, O = out.subarray(HAIR_L * N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    const w = u + 0.03 * (vn(u * 6, v * 2.5, 1, 6) - 0.5) + 0.012 * (vn(u * 16, v * 5, 11, 16) - 0.5);
    const clump = 0.6 * vn(w * 12, v * 1.5, 2, 12) + 0.4 * vn(w * 28, v * 2.5, 3, 28);
    const st = 0.5 * vn(w * 128, v * 4, 4, 128) + 0.3 * vn(w * 64, v * 6, 6, 64) + 0.2 * vn(w * 96, v * 2, 8, 96);
    const slope = vn((w + 0.004) * 40, v * 2, 9, 40) - vn((w - 0.004) * 40, v * 2, 9, 40);
    const o = (j * N + i) * 4;
    O[o] = byte(cl((clump - 0.5) * 1.8 + 0.5)); O[o + 1] = byte(cl((st - 0.5) * 2.2 + 0.5)); O[o + 2] = byte(0.5 + slope * 1.5); O[o + 3] = byte(cl((vn(w * 48, 0.5, 5, 48) - 0.5) * 2 + 0.5));
  }
}

export function bakeAtlas(): Uint8Array {
  const out = new Uint8Array(TILE * TILE * 4 * LAYERS);
  for (let v = 0; v < FACES; v++) face(out, v);
  for (let k = 0; k < 4; k++) cloth(out, k);
  hair(out);
  return out;
}
