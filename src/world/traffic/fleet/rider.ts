/** Light motorcycle with rider and an optional delivery box. */
import { M, PART_FORK, add, mix, norm, scale, sub as sub3, type Mesh, type V2, type V3 } from './kit';
import type { Wheel } from './hull';
import { G, plate, revolve } from './parts';
import type { ModelDef } from './spec';

function bikeWheel(m: Mesh, w: Wheel, part: number, lod: number) {
  const c: V3 = [0, w.y, w.z], r = w.r, hw = w.w / 2, rr = r * 0.78, seg = [40, 16, 8][lod];
  const ao = () => 0.9;
  m.part = part;
  m.use(M.rubber, 0x1a1a1a);
  const prof: V2[] = lod === 0 ? [[-hw * 0.8, rr], [-hw, r - 0.035], [-hw * 0.6, r - 0.008], [0, r], [hw * 0.6, r - 0.008], [hw, r - 0.035], [hw * 0.8, rr]]
    : lod === 1 ? [[-hw * 0.9, rr], [-hw * 0.5, r], [hw * 0.5, r], [hw * 0.9, rr]] : [[-hw, rr], [0, r], [hw, rr]];
  revolve(m, c, 1, prof, seg, { uvR: r, ao });
  if (lod === 0) {
    // open cast wheel: rim hoop, five split spokes, hub and a drilled disc
    m.use(M.metal, 0x2e3034);
    for (const s of [1, -1]) revolve(m, c, s, [[hw * 0.8, rr], [hw * 0.8, rr - 0.018], [hw * 0.4, rr - 0.025]], seg, { ao });
    revolve(m, c, 1, [[-hw * 0.4, rr - 0.025], [hw * 0.4, rr - 0.025]].reverse() as V2[], seg, { ao });
    for (let i = 0; i < 5; i++) for (const o of [-0.16, 0.16]) {
      const a = (i / 5) * Math.PI * 2, P = (rad: number, da: number): V3 => [0, c[1] + Math.cos(a + da) * rad, c[2] + Math.sin(a + da) * rad];
      m.tube([P(0.04, 0), P(rr * 0.55, o * 0.5), P(rr - 0.02, o)], [[0.016, 0.012], [0.011, 0.01], [0.009, 0.009]], 5, { up: [1, 0, 0] });
    }
    m.use(M.metal, 0x9a9ca0);
    for (const s of [1, -1]) revolve(m, c, s, [[hw * 0.75, r * 0.5], [hw * 0.75, r * 0.36]], 32, { ao });
    m.use(M.metal, 0x3a3a3c);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.6; m.tube([[hw * 0.7, c[1], c[2]], [hw * 0.7, c[1] + Math.cos(a) * r * 0.38, c[2] + Math.sin(a) * r * 0.38]], 0.012, 4); }
  } else for (const s of [1, -1]) {
    m.use(M.rubber, 0x1a1a1a);
    if (lod < 2) revolve(m, c, s, [[hw * 0.9, rr], [hw * 0.3, rr - 0.005]], seg, { uvR: r, ao });
    m.use(M.rim, 5 << 16);
    revolve(m, c, s, [[hw * 0.3, rr * (lod < 2 ? 1 : 1.02)], [hw * 0.3, 0.001]], seg, { uvR: rr, ao });
  }
  if (lod < 2) { m.use(M.metal, 0x55575a); m.tube([[-hw, c[1], c[2]], [hw, c[1], c[2]]], 0.05, 10, { caps: true }); }
  m.part = 0;
}

/** Closed loft along +z through [z, y, halfWidth, halfHeight] stations. */
type St = [number, number, number, number];
function loft(m: Mesh, st: St[], seg: number) {
  if (seg > 8) {
    const n = st.length, at = (i: number) => st[Math.max(0, Math.min(n - 1, i))], out: St[] = [];
    for (let i = 0; i < n - 1; i++) {
      const [p, q, r, t] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      out.push(q, [0, 1, 2, 3].map((j) => (-p[j] + 9 * q[j] + 9 * r[j] - t[j]) / 16) as St);
    }
    st = [...out, st[n - 1]];
  }
  else if (seg < 6) st = [st[0], st[st.length >> 1], st[st.length - 1]];
  const a = st[0], b = st[st.length - 1];
  const all: St[] = [[a[0] - 0.025, a[1], 0.004, 0.004], ...st, [b[0] + 0.025, b[1], 0.004, 0.004]];
  m.tube(all.map(([z, y]): V3 => [0, y, z]), all.map(([, , w, h]): V2 => [w, h]), seg, { up: [0, 1, 0] });
}

/** Swept limb with elliptical sections [half width, half depth], rounded ends and optional cloth creasing. */
function sweep(m: Mesh, pts: V3[], rad: V2[], seg: number, lod: number, up: V3 = [1, 0, 0], fold = 0) {
  const n = pts.length, sub = lod ? 1 : 3, P: V3[] = [], R: V2[] = [];
  const at = (i: number) => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) {
    const t = k / sub, p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), e = t * t * (3 - 2 * t);
    P.push([0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t)) as V3);
    R.push([mix(rad[i][0], rad[i + 1][0], e), mix(rad[i][1], rad[i + 1][1], e)]);
  }
  P.push(pts[n - 1]); R.push(rad[n - 1]);
  const ext = (a: V3, b: V3, d: number): V3 => add(a, scale(norm(sub3(a, b)), d));
  const e = P.length - 1, r0 = R[0], r1 = R[e], d0 = Math.min(...r0), d1 = Math.min(...r1);
  P.unshift(ext(P[0], P[1], d0 * 0.8), ext(P[0], P[1], d0 * 0.5)); P.push(ext(P[e + 2], P[e + 1], d1 * 0.5), ext(P[e + 2], P[e + 1], d1 * 0.8));
  R.unshift([0.004, 0.004], [r0[0] * 0.8, r0[1] * 0.8]); R.push([r1[0] * 0.8, r1[1] * 0.8], [0.004, 0.004]);
  const from = m.count;
  m.tube(P, R, seg, { up });
  if (fold && lod === 0) for (let i = from; i < m.count; i++) {
    const v = m.uv[i * 2 + 1], u = m.uv[i * 2] * 6.283;
    const w = Math.sin(v * 34 + Math.sin(u * 2 + v * 9) * 1.5) * fold * Math.sin(v * Math.PI);
    for (let c = 0; c < 3; c++) m.pos[i * 3 + c] += m.nrm[i * 3 + c] * w;
  }
}

function build(m: Mesh, wheels: Wheel[], lod: number) {
  const seg = [16, 7, 5][lod], thin = [8, 5, 4][lod], wire = lod ? 4 : 6;
  const nu = [12, 5, 3][lod], nv = [18, 8, 5][lod];
  const fz = wheels[0].z, rz = wheels[1].z, wy = wheels[0].y;
  const bit = (c: V3, r: V3, a: number, b: number, e = 1) => { if (lod < 2) m.blob(c, r, lod ? Math.min(a, 3) : a, lod ? Math.min(b, 6) : b, e); else m.box(c[0], c[1], c[2], r[0] * 1.7, r[1] * 1.6, r[2] * 1.7, 'b'); };
  const rbox = (c: V3, s: V3, r: number) => (lod === 0 ? m.rbox(c, s, r, 2) : lod === 1 ? m.rbox(c, s, r, 1) : m.box(c[0], c[1], c[2], s[0], s[1], s[2]));
  wheels.forEach((w, i) => bikeWheel(m, w, i + 1, lod));

  // ---- steering assembly ----
  m.part = PART_FORK;
  m.both(() => {
    if (lod < 2) {
      m.use(M.metal, 0x8e9096); m.tube([[0.085, wy, fz], [0.085, 0.56, fz + 0.1]], 0.026, thin);
      if (lod === 0) { m.use(M.gloss, 0x8a1c14); m.rbox([0.05, wy + 0.06, fz + 0.12], [0.03, 0.09, 0.05], 0.01, 1); }
      m.use(M.chrome); m.tube([[0.085, 0.56, fz + 0.1], [0.085, 0.92, fz + 0.24]], 0.019, thin);
    } else { m.use(M.solid, 0x333333); m.tube([[0.08, wy, fz], [0.08, 0.9, fz + 0.23]], 0.03, 3); }
    m.use(M.solid, 0x1c1c1c);
    if (lod < 2) m.tube([[0.05, 0.96, fz + 0.25], [0.18, 1.0, fz + 0.27], [0.25, 1.0, fz + 0.3]], 0.014, wire);
    else m.tube([[0, 0.98, fz + 0.28], [0.3, 1.0, fz + 0.31]], 0.02, 3);
    if (lod < 2) m.tube([[0.24, 1.0, fz + 0.297], [0.35, 0.995, fz + 0.335]], 0.02, wire, { caps: true });
    if (lod < 2) {
      m.tube([[0.2, 1.0, fz + 0.28], [0.27, 1.14, fz + 0.25]], 0.008, 4);
      bit([0.3, 1.165, fz + 0.25], [0.062, 0.036, 0.02], 4, 6, 0.7);
      m.use(M.mirror); m.quad([0.255, 1.145, fz + 0.272], [0.345, 1.145, fz + 0.272], [0.345, 1.185, fz + 0.272], [0.255, 1.185, fz + 0.272], [0, 0, 1]);
    }
    if (lod < 2) { m.use(M.blink); bit([0.125, 0.81, fz + 0.15], [0.04, 0.018, 0.025], 3, 6); }
  });
  // front mudguard
  m.use(M.paint);
  const gk = lod ? 3 : 6;
  m.tube(Array.from({ length: gk + 1 }, (_, i): V3 => { const a = mix(-0.8, 0.8, i / gk); return [0, wy + Math.cos(a) * 0.325, fz + Math.sin(a) * 0.325]; }),
    Array.from({ length: gk + 1 }, (_, i): V2 => [0.03, 0.05 + 0.025 * Math.sin((i / gk) * Math.PI)]), thin, { up: [1, 0, 0], caps: true });
  // headstock cowl and lamp
  loft(m, [[fz + 0.1, 0.86, 0.07, 0.07], [fz + 0.16, 0.87, 0.12, 0.12], [fz + 0.26, 0.88, 0.11, 0.11], [fz + 0.3, 0.9, 0.07, 0.07]], seg);
  m.use(M.gloss, 0x101010); bit([0, 0.87, fz + 0.095], [0.1, 0.085, 0.035], 4, nv);
  if (lod < 2) {
    m.use(M.lens);
    const n = lod ? 10 : 20, z = fz + 0.058, c = m.v(0, 0.87, z - 0.012, 0, 0, -1, 0, 0);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); m.v(x * 0.085, 0.87 + y * 0.07, z + 0.004, x * 0.3, y * 0.3, -1, x, y); }
    for (let i = 0; i < n; i++) m.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
  } else { m.use(M.head); bit([0, 0.87, fz + 0.072], [0.075, 0.05, 0.02], 4, nv); }
  if (lod < 2) {
    m.use(M.visor); m.blob([0, 1.03, fz + 0.24], [0.11, 0.1, 0.015], 4, 8, 0.8, (p) => [p[0], p[1], p[2] + (p[1] - 1.03) * 0.7 + p[0] * p[0] * 2]);
  }
  m.part = 0;

  // ---- frame, tank, engine ----
  m.use(M.paint);
  loft(m, [[-0.4, 0.86, 0.08, 0.07], [-0.32, 0.88, 0.15, 0.11], [-0.2, 0.87, 0.165, 0.115], [-0.06, 0.82, 0.13, 0.09], [0.06, 0.77, 0.11, 0.07]], seg);
  // side covers and tail
  loft(m, [[0.0, 0.68, 0.12, 0.08], [0.15, 0.68, 0.16, 0.1], [0.4, 0.74, 0.16, 0.09], [0.65, 0.8, 0.13, 0.07], [0.86, 0.85, 0.07, 0.04]], seg);
  if (lod < 2) m.both(() => m.blob([0.14, 0.72, -0.27], [0.05, 0.13, 0.15], 5, 8, 0.7, (p) => [p[0], p[1], p[2] + -(p[1] - 0.72) * 0.5]));
  m.use(M.cloth, 0x18181a);
  loft(m, [[-0.02, 0.77, 0.1, 0.05], [0.12, 0.795, 0.14, 0.05], [0.35, 0.82, 0.15, 0.05], [0.5, 0.86, 0.13, 0.05], [0.75, 0.89, 0.1, 0.04]], seg);
  m.use(M.metal, 0x45474b);
  bit([0, 0.4, 0.0], [0.14, 0.14, 0.19], nu - 2, nv - 2, 0.6);
  if (lod === 0) {
    m.use(M.metal, 0x8a8c90);
    for (let i = 0; i < 6; i++) { const t = i / 6; m.tube([[0, 0.49 + t * 0.15, -0.14 - t * 0.07], [0, 0.5 + t * 0.15, -0.145 - t * 0.07]], [[0.128, 0.108]], 10, { caps: true }); }
  }
  if (lod < 2) loft(m, [[-0.3, 0.42, 0.1, 0.08], [-0.15, 0.3, 0.14, 0.07], [0.15, 0.32, 0.13, 0.07], [0.3, 0.45, 0.1, 0.08]], thin);
  m.use(M.metal, 0x808388);
  m.tube([[0, 0.45, -0.12], [0, 0.66, -0.22]], [[0.12, 0.1]], thin);
  if (lod < 2) {
    m.use(M.solid, 0x121212); m.box(0, 0.6, -0.4, 0.24, 0.22, 0.04);
    m.use(M.metal, 0x8a8c90);
    m.both(() => m.tube([[0.14, 0.4, 0.02], [0.175, 0.4, 0.02]], 0.1, 10, { caps: true }));
  }
  m.both(() => {
    m.use(M.solid, 0x1a1a1a);
    if (lod < 2) m.tube([[0.04, 0.86, -0.4], [0.12, 0.62, -0.1], [0.13, 0.4, 0.15]], 0.02, wire);
    m.use(M.metal, 0x55575a);
    m.tube([[0.1, 0.4, 0.2], [0.1, wy, rz]], [[0.04, 0.02]], 4, { up: [1, 0, 0] });
    if (lod < 2) {
      m.use(M.metal, 0x999999); m.tube([[0.12, 0.36, 0.1], [0.27, 0.36, 0.1]], 0.015, 5, { caps: true });
    }
  });
  if (lod < 2) {
    m.use(M.gloss, 0xc02020); m.tube([[0.03, 0.38, 0.32], [0.03, 0.68, 0.22]], 0.03, 6);
  }
  // exhaust on the right
  m.use(M.metal, 0xa89a88);
  if (lod < 2) m.tube([[0.05, 0.48, -0.3], [0.08, 0.24, -0.25], [0.14, 0.24, 0.15], [0.19, 0.32, 0.32]], 0.025, thin);
  m.use(M.metal, 0x8c8e92);
  m.tube([[0.19, 0.32, 0.3], [0.2, 0.36, 0.4], [0.2, 0.52, 0.85]], [[0.04, 0.05], [0.05, 0.075], [0.045, 0.065]], thin, { caps: true });
  // rear hanger
  m.use(M.solid, 0x151515);
  m.tube([[0, 0.82, 0.75], [0, 0.64, 0.93]], [[0.08, 0.015], [0.05, 0.012]], 4, { up: [0, 1, 0.7], caps: true });
  plate(m, 0, 0.6, 0.95, 1, 0.2, 0.1, 0.4, 2);
  m.use(M.tail); bit([0, 0.86, 0.885], [0.075, 0.03, 0.03], 3, 8);
  if (lod < 2) { m.use(M.solid, 0x151515); m.tube([[-0.12, 0.72, 0.86], [0.12, 0.72, 0.86]], 0.012, 4); }
  m.both(() => { m.use(M.blink); bit([0.13, 0.72, 0.862], [0.035, 0.018, 0.022], 3, 6); });

  // ---- rider ----
  const hip: V3 = [0, 0.92, 0.25], chest: V3 = [0, 1.22, 0.13];
  const tilt = (chest[2] - hip[2]) / (chest[1] - hip[1]);
  const spine = (d: number): V3 => [0, hip[1] + d, hip[2] + d * tilt + 0.035 * Math.sin(d * 6.5)];
  if (lod === 2) {
    m.use(M.cloth2);
    m.tube([spine(0), spine(0.27), spine(0.44)], [[0.155, 0.12], [0.165, 0.12], [0.18, 0.1]], seg, { up: [0, 0, -1], caps: true });
  } else {
    m.use(M.jacket);
    // torso: hips, waist, ribcage, shoulders, collar
    sweep(m, [0.0, 0.1, 0.2, 0.3, 0.38, 0.43, 0.47].map(spine), [[0.16, 0.12], [0.158, 0.118], [0.162, 0.122], [0.175, 0.128], [0.185, 0.118], [0.16, 0.1], [0.078, 0.07]], lod ? 8 : 18, lod, [0, 0, -1], 0.002);
    m.use(M.cloth, 0x1e1e20);
    m.tube([spine(0.455), spine(0.51)], [[0.078, 0.072], [0.066, 0.064]], lod ? 8 : 14, { up: [0, 0, -1] });
  }
  m.use(M.solid, 0x9c7050);
  if (lod < 2) m.tube([[0, 1.38, 0.08], [0, 1.45, 0.06]], 0.052, thin);
  // helmet
  const hc: V3 = [0, 1.475, 0.05];
  if (lod < 2) {
    const from = m.count, hr: V3 = [0.122, 0.132, 0.148];
    m.use(M.helmet, 0xc8c8c4);
    m.blob(hc, hr, lod ? 7 : 16, lod ? 12 : 26, 0.95, (p) => {
      const dy = (p[1] - hc[1]) / hr[1], dz = (p[2] - hc[2]) / hr[2], chin = Math.max(0, -dy) * Math.max(0, -dz);
      const flat = dy < -0.6 ? (dy + 0.6) * 0.05 : 0;
      return [p[0] * (1 + chin * 0.25), p[1] - chin * 0.035 - flat, p[2] - chin * 0.1];
    });
    for (let i = from; i < m.count; i++) { m.uv[i * 2] = m.nrm[i * 3]; m.uv[i * 2 + 1] = m.nrm[i * 3 + 1]; }
    if (lod === 0) {
      m.use(M.gloss, 0x1a1a1a);
      m.both(() => m.blob([0.118, 1.475, 0.04], [0.012, 0.03, 0.035], 5, 8));
      m.blob([0, 1.395, -0.118], [0.035, 0.012, 0.012], 4, 8);
      m.blob([0, 1.56, 0.17], [0.07, 0.015, 0.04], 4, 8);
    }
  } else { m.use(M.gloss, 0xd8d8d4); m.blob(hc, [0.125, 0.13, 0.15], nu, nv, 0.9); }
  m.use(lod < 2 ? M.denim : M.cloth, 0x252b38); bit([0, 0.91, 0.25], [0.165, 0.11, 0.15], nu - 2, nv - 2);
  m.both(() => {
    const leg: V3[] = [[0.08, 0.92, 0.27], [0.14, 0.89, 0.08], [0.195, 0.84, -0.12], [0.21, 0.79, -0.16], [0.215, 0.68, -0.1], [0.212, 0.56, -0.01], [0.21, 0.46, 0.06]];
    const arm: V3[] = [[0.13, 1.325, 0.135], [0.19, 1.29, 0.12], [0.235, 1.19, 0.06], [0.26, 1.11, -0.01], [0.275, 1.07, -0.13], [0.29, 1.03, -0.26]];
    if (lod === 2) {
      m.use(M.cloth, 0x252b38); m.tube([leg[0], leg[3], leg[6]], [0.09, 0.064, 0.046], seg, { caps: true });
      m.use(M.cloth2); m.tube([arm[0], arm[3], arm[5]], [0.062, 0.05, 0.042], thin, { caps: true });
      m.use(M.solid, 0x151515); bit([0.21, 0.41, 0.05], [0.05, 0.05, 0.13], 4, thin, 0.7); bit([0.3, 1.01, -0.33], [0.048, 0.045, 0.065], 4, 6);
      return;
    }
    m.use(M.denim);
    sweep(m, leg, [[0.1, 0.09], [0.092, 0.082], [0.068, 0.064], [0.064, 0.06], [0.066, 0.058], [0.054, 0.05], [0.046, 0.045]], lod ? 7 : 14, lod, [1, 0, 0], 0.0015);
    // boot
    m.use(M.solid, 0x18181a);
    sweep(m, [[0.21, 0.5, 0.05], [0.21, 0.42, 0.07], [0.212, 0.4, -0.02], [0.212, 0.395, -0.08]], [[0.05, 0.048], [0.05, 0.05], [0.036, 0.05], [0.028, 0.042]], lod ? 6 : 10, lod);
    m.use(M.jacket);
    sweep(m, arm, [[0.06, 0.058], [0.064, 0.06], [0.056, 0.052], [0.05, 0.048], [0.05, 0.046], [0.04, 0.038]], lod ? 6 : 12, lod, [1, 0, 0], 0.0015);
    // glove
    m.use(M.solid, 0x1c1c1e);
    sweep(m, [[0.29, 1.03, -0.26], [0.3, 1.02, -0.32], [0.3, 0.995, -0.37]], [[0.04, 0.04], [0.032, 0.05], [0.025, 0.045]], lod ? 6 : 10, lod);
  });

  // ---- delivery box ----
  m.group = G.extra;
  const bc: V3 = [0, 1.15, 0.74], S: V3 = [0.48, 0.44, 0.44];
  m.use(M.solid, 0x151515);
  if (lod < 2) m.box(0, 0.925, 0.68, 0.3, 0.03, 0.4);
  m.use(M.cloth3); rbox(bc, S, 0.04);
  if (lod < 2) { m.use(M.solid, 0x1b1b1b); m.box(0, bc[1] + 0.13, bc[2], S[0] + 0.006, 0.025, S[2] + 0.006, 'tb'); }
  m.use(M.cdecal);
  const e = 0.004, w = 0.19, y0 = bc[1] - 0.08, y1 = bc[1] + 0.04, zb = bc[2] + S[2] / 2 + e, xs = S[0] / 2 + e, d = 0.17;
  m.quad([-w, y0, zb], [w, y0, zb], [w, y1, zb], [-w, y1, zb], [0, 0, 1]);
  m.quad([xs, y0, bc[2] + d], [xs, y0, bc[2] - d], [xs, y1, bc[2] - d], [xs, y1, bc[2] + d], [1, 0, 0]);
  m.quad([-xs, y0, bc[2] - d], [-xs, y0, bc[2] + d], [-xs, y1, bc[2] + d], [-xs, y1, bc[2] - d], [-1, 0, 0]);
  // ---- commuter top case ----
  m.group = G.alt;
  m.use(M.gloss, 0x1c1c1e);
  bit([0, 1.04, 0.72], [0.2, 0.13, 0.22], nu - 2, nv - 2, 0.6);
  m.group = 0;
}

export function scooter(): ModelDef {
  const wheels: Wheel[] = [{ x: 0, y: 0.29, z: -0.66, r: 0.29, w: 0.085, steer: true }, { x: 0, y: 0.29, z: 0.62, r: 0.29, w: 0.105, steer: false }];
  return { id: 'scooter', L: 1.95, W: 0.72, H: 1.6, wheels, twoWheeler: true, lampY: [0.87, 0.86], lampAt: [0, 1].map((): [[number, number, number], [number, number, number]] => [[0, 0.87, wheels[0].z + 0.05], [0, 0.86, 0.9]]), build: (m, lod) => build(m, wheels, lod) };
}
