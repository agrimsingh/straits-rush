/** Gloved hands wrapped on the wheel rim, and race boots. Authored for the right side. */
import * as THREE from 'three';
import type { V3 } from '../../../core/fit';
import { D, AX, ELBOW, TAN, G, gp, bpR, toLocal, around, FINGERS, K0, K1, KEND, FR, KL, RIM, WL } from '../hands';
import type { ExtraBone } from '../../../core/rig';
import { bp, TAU } from './body';
import { CLS, Spine, V, curve, gauss, lerp, sat, sm, type Patch, type Texel } from './mesh';
import { fbm3, fill, line, mixc, mulc, panel, sdBox, seam, setc, shade, type RGB } from './paint';
import type { Resolved } from './resolve';

/** Point on the palm centreline, `k` 0 at the wrist and 1 at the knuckles. */
const palmAt = (k: number, r = 0, t = 0, b = 0) => V(lerp(WL.x, KL.x, k) + r, lerp(WL.y, KL.y, k) + t, lerp(WL.z, KL.z, k) + b);
const THUMB = [palmAt(0.2, -0.004, 0.012), palmAt(0.55, -0.013, 0.032, 0.002), V(0.012, 0.036, 0.03), V(-0.012, 0.046, RIM + 0.006)];
export function handBones(): { bones: ExtraBone[]; opts: Record<string, { axis: V3; angle: number }> } {
  const bones: ExtraBone[] = [], opts: Record<string, { axis: V3; angle: number }> = {};
  for (const [s, k] of [['L', -1], ['R', 1]] as const) {
    const m = (p: THREE.Vector3): V3 => [p.x * k, p.y, p.z];
    // Uncurling turns about -TAN on the right hand.
    const axis: V3 = [-TAN.x, -TAN.y * k, -TAN.z * k];
    for (const g of ['fingers', 'index']) {
      const t = g === 'index' ? 0.0275 : -0.009;
      bones.push({ name: `${g}${s}`, parent: `hand${s}`, pos: m(around(K0, FR, t)) });
      bones.push({ name: `${g}${s}1`, parent: `${g}${s}`, pos: m(around(K1, FR, t)) });
      opts[`${g}${s}`] = { axis, angle: g === 'index' ? 0.85 : 0.7 };
      opts[`${g}${s}1`] = { axis, angle: g === 'index' ? 2.0 : 1.85 };
    }
    bones.push({ name: `thumb${s}`, parent: `hand${s}`, pos: m(gp(THUMB[1].x, THUMB[1].y, THUMB[1].z)) });
    const ta = AX.clone().negate();
    opts[`thumb${s}`] = { axis: [ta.x, ta.y * k, ta.z * k], angle: 0.6 };
  }
  return { bones, opts };
}

const paintInit = (t: Texel, c: RGB, rough: number) => { t.r = c[0]; t.g = c[1]; t.b = c[2]; t.rough = rough; t.metal = 0; t.ao = 1; t.h = 0; };
function tube(pts: THREE.Vector3[], ref: THREE.Vector3) {
  return { sp: new Spine(pts, ref), c: V(0, 0, 0), t: V(0, 0, 0), n: V(0, 0, 0), b: V(0, 0, 0) };
}

export function makeHands(R: Resolved): Patch[] {
  const Gl = R.gloves, out: Patch[] = [];
  const hs = 1 + (R.build.girth - 1) * 0.4;
  const E = toLocal(ELBOW);
  const arm = E.clone().sub(WL).normalize();
  const fwd = KL.clone().sub(WL).normalize();
  const L = WL.distanceTo(KL);
  // Centreline in rim space: gauntlet -> wrist -> palm -> knuckles.
  const GL = 0.055;
  const path = [WL.clone().addScaledVector(arm, GL), WL.clone().addScaledVector(arm, GL / 2), WL.clone(),
    WL.clone().addScaledVector(fwd, L * 0.5).add(V(0.003, 0, 0.002)), KL.clone(), V(Math.cos(K0 + 18 * D) * (FR - 0.003), 0, -Math.sin(K0 + 18 * D) * (FR - 0.003))];
  const cv = new THREE.CatmullRomCurve3(path, false, 'centripetal');
  const len = cv.getLength();
  const sW = GL / len, sK = (GL + L) / len;
  const CS: THREE.Vector3[] = [], TS: THREE.Vector3[] = [], NS: THREE.Vector3[] = [], BS: THREE.Vector3[] = [];
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const t = cv.getTangentAt(i / N), n = V(0, 0, 0).crossVectors(t, V(0, 1, 0)).normalize(), b = V(0, 0, 0).crossVectors(t, n);
    CS.push(cv.getPointAt(i / N)); TS.push(t); NS.push(n); BS.push(b);
  }
  const o6 = new Float64Array(6), mid = lerp(sW, sK, 0.5);
  // v, half thickness, half width, dorsal offset
  const prof = curve([
    [0, 0.026, 0.027, 0], [0.03, 0.0295, 0.0305, 0], [sW * 0.5, 0.0265, 0.029, 0],
    [sW * 0.85, 0.0195, 0.026, 0], [sW, 0.017, 0.0255, 0],
    [lerp(sW, sK, 0.35), 0.015, 0.033, 0], [lerp(sW, sK, 0.8), 0.0122, 0.0375, 0.001],
    [sK, 0.0105, 0.037, 0.0005], [1, 0.005, 0.032, 0],
  ]);
  const lp = V(0, 0, 0), lc = V(0, 0, 0);
  const up = Math.sign(BS[N >> 1].y);
  out.push({
    name: 'palm', nu: 28, nv: 22, wrap: true, mirror: true, cls: CLS.leather, size: [0.2, len], density: 1.0,
    surf: (u, v, o) => {
      const a = -Math.PI + u * TAU, k = prof(v, o6), f = v * N, i = Math.min(N - 1, Math.floor(f));
      lc.lerpVectors(CS[i], CS[i + 1], f - i);
      const ca = Math.cos(a), sa = Math.sin(a), sq = lerp(1, 0.85, sm(sW * 0.7, mid, v));
      const side = sa * up * k[1];
      let dn = Math.sign(ca) * Math.pow(Math.abs(ca), sq) * k[0] * hs + k[2];
      // Knuckle bumps and the ball of the thumb.
      if (ca > 0) {
        const kn = gauss(v - sK + 0.03, 0.07) * sm(0, 0.5, ca);
        if (kn > 0.01) { let bump = -0.0012; for (const [ft] of FINGERS) bump += 0.0048 * gauss(side - ft, 0.0072); dn += kn * bump; }
      } else dn += ca * 0.008 * gauss(v - lerp(sW, sK, 0.35), 0.13) * gauss(side - 0.018, 0.022);
      lp.copy(lc).addScaledVector(NS[i], dn).addScaledVector(BS[i], Math.sign(sa) * Math.pow(Math.abs(sa), sq) * k[1] * hs);
      return bpR(lp.x, lp.y, lp.z, o).lerp(gp(lp.x, lp.y, lp.z), sm(sK, sW * 0.8, v));
    },
    skin: (_u, v, _p, w) => { w.add('twistR', 1).to('handR', sm(sW - 0.12, sW + 0.1, v)); },
    paint: (t) => {
      paintInit(t, Gl.base, 0.55);
      const a = -Math.PI + t.u * TAU, x = a * 0.032, y = t.v * len, aa = Math.abs(a);
      const y0 = sW * len, y1 = sK * len;
      if (aa > 1.8) setc(t, mulc(Gl.base, 0.75), 1, 0.9);
      seam(t, (aa - 1.8) * 0.032, y, Gl.trim, 0.004, 0.6);
      panel(t, sdBox(x, y - lerp(y0, y1, 0.45), 0.021, (y1 - y0) * 0.26, 0.008), x + y, Gl.panel, Gl.trim, 0.5, 0.001);
      setc(t, Gl.trim, line(y - lerp(y0, y1, 0.45) + x * 0.5, 0.005) * fill(Math.abs(x) - 0.018));
      // Knuckle armour: four raised pads.
      if (aa < 1.5 && y > y1 - 0.025) {
        const side = Math.sin(a) * 0.037;
        let kd = 1;
        for (const [ft] of FINGERS) kd = Math.min(kd, sdBox(side - ft, y - (y1 - 0.006), 0.0062, 0.0085, 0.004));
        setc(t, mulc(Gl.base, 1.7), fill(kd), 0.38, 0.2); t.h += 0.0025 * sm(0.002, -0.003, kd);
        t.ao *= 1 - 0.45 * gauss(kd - 0.002, 0.0018);
      }
      const sd = sdBox(x, y - y0 * 0.72, 0.045, 0.008, 0.004);
      panel(t, sd, x, mulc(Gl.base, 1.5), null, 0.8, 0.0015);
      setc(t, Gl.panel, fill(sdBox(x - 0.01, y - y0 * 0.72, 0.015, 0.005, 0.003)));
      setc(t, mixc(Gl.trim, Gl.base, 0.5), line(y - 0.012, 0.0025));
      t.h += (fbm3(x * 220, y * 80, 3) - 0.5) * 0.0007;
    },
  });

  let shared: Patch | undefined;
  for (const [ft0, fl, th, g0] of FINGERS) {
    const grp = Gl.twoFinger && ft0 > 0 ? 'index' : g0;
    const ft = ft0 * hs, end = K0 + (KEND - K0) * fl;
    // Three phalanges with slightly angular joints.
    const pts = [around(K0 - 30 * D, FR - 0.004, ft)];
    const joints = [K0, K1, lerp(K1, end, 0.55), end];
    pts.push(around(K0, FR + 0.002, ft));
    for (let q = 0; q < 3; q++) { pts.push(around(lerp(joints[q], joints[q + 1], 0.5), FR - 0.001, ft)); pts.push(around(joints[q + 1], FR + (q < 2 ? 0.0015 : 0), ft)); }
    const F = tube(pts, pts[2].clone().sub(bpR(0, ft, 0)));
    const s0 = F.sp.find(pts[1]), s1 = F.sp.find(pts[3]), s2 = F.sp.find(pts[5]);
    const rad = th * hs;
    const p: Patch = {
      name: 'finger', nu: 10, nv: 18, wrap: true, mirror: true, cls: CLS.leather, size: [0.06, 0.1], density: 0.9, keep: 1, shareWith: shared,
      surf: (u, v, o) => {
        const a = -Math.PI + u * TAU;
        F.sp.at(v, F.c, F.t, F.n, F.b);
        const kn = gauss(v - s0, 0.07) + gauss(v - s1, 0.05) * 1.1 + gauss(v - s2, 0.045) * 0.7, ca = Math.cos(a);
        let r = rad * lerp(1.02, 0.82, v) * (1 + 0.12 * kn);
        if (v > 0.89) r *= Math.sqrt(sat(1 - ((v - 0.89) / 0.11) ** 2));
        return o.copy(F.c).addScaledVector(F.n, ca * r * 0.95 + (ca > 0 ? ca * 0.0012 * kn : 0)).addScaledVector(F.b, Math.sin(a) * r);
      },
      skin: (_u, v, _p, w) => { w.add('handR', 1).to(`${grp}R`, sm(s0 - 0.1, s0 + 0.06, v)).to(`${grp}R1`, sm(s1 - 0.07, s1 + 0.07, v)); },
      paint: (t) => {
        paintInit(t, Gl.base, 0.6);
        const a = Math.abs(-Math.PI + t.u * TAU) * 0.01, y = t.v * 0.1;
        if (a > 0.017) setc(t, mulc(Gl.base, 0.75), 1, 0.9);
        seam(t, a - 0.017, y, null, 0.003, 0.6);
        panel(t, Math.max(a - 0.0065, Math.abs(t.v - 0.4) * 0.1 - 0.011), y, Gl.panel, null, 0.5, 0.0008);
        setc(t, Gl.trim, line((t.v - 0.7) * 0.1, 0.004) * fill(a - 0.01));
        t.h += 0.0006 * Math.sin(t.v * 110) * gauss(t.v - 0.55, 0.07);
        t.ao *= 1 - 0.45 * sm(0.01, 0.015, a) * sm(0.024, 0.018, a);
        for (const q of [0.58, 0.8]) { const gd = Math.hypot(a * 1.2, (t.v - q) * 0.1) - 0.006; setc(t, mulc(Gl.base, 1.6), fill(gd), 0.4); t.h += 0.0015 * sm(0.002, -0.003, gd); }
      },
    };
    shared ??= p;
    out.push(p);
  }

  const H = tube(THUMB.map((p) => gp(p.x, p.y, p.z)), AX.clone().addScaledVector(TAN, 0.6));
  out.push({
    name: 'thumb', nu: 10, nv: 12, wrap: true, mirror: true, cls: CLS.leather, size: [0.07, 0.08], density: 0.7, keep: 1,
    surf: (u, v, o) => {
      const a = -Math.PI + u * TAU;
      H.sp.at(v, H.c, H.t, H.n, H.b);
      let r = (lerp(0.015, 0.0098, sm(0, 0.55, v)) + 0.001 * gauss(v - 0.66, 0.08)) * hs;
      if (v > 0.85) r *= Math.sqrt(sat(1 - ((v - 0.85) / 0.15) ** 2));
      return o.copy(H.c).addScaledVector(H.n, Math.cos(a) * r * 0.9).addScaledVector(H.b, Math.sin(a) * r);
    },
    skin: (_u, v, _p, w) => { w.add('handR', 1).to('thumbR', sm(0.25, 0.5, v)); },
    paint: (t) => { paintInit(t, Gl.base, 0.6); panel(t, Math.max(Math.abs(t.u - 0.5) * 0.07 - 0.008, Math.abs(t.v - 0.6) * 0.08 - 0.014), t.y, Gl.panel, null); },
  });

  // Far LOD: one mitten.
  const mit = tube([around(K0 - 10 * D, FR, 0), around(K1, FR, 0), around(175 * D, FR, 0), around(KEND, FR, 0)], gp(1, 0, -0.5).sub(G));
  out.push({
    name: 'mitten', nu: 24, nv: 24, wrap: true, mirror: true, cls: CLS.leather, swatch: 'glove', onlyFar: true, skin: 'fingersR',
    surf: (u, v, o) => { const a = u * TAU; mit.sp.at(v, mit.c, mit.t, mit.n, mit.b); return o.copy(mit.c).addScaledVector(mit.n, Math.cos(a) * 0.011).addScaledVector(mit.b, Math.sin(a) * 0.037); },
  });
  return out;
}

// ---------- boots ----------
export function makeBoots(R: Resolved): Patch[] {
  const Bt = R.boots, g = 1 + (R.build.girth - 1) * 0.5;
  const A = bp('footR'), Kp = bp('shinR');
  const up = V(0, 0, 0).subVectors(Kp, A).normalize();
  // Foot frame: toes point forward and up onto the pedals.
  const pitch = 24 * D;
  const F = V(0.06, Math.sin(pitch), -Math.cos(pitch)).normalize(), X = V(0, 0, 0).crossVectors(F, V(0, 1, 0)).normalize(), U = V(0, 0, 0).crossVectors(X, F).normalize();
  const sole = A.clone().addScaledVector(U, -0.068);
  const L = 0.222, heel = -0.062;
  const fp = (f: number, x: number, u: number, o = V(0, 0, 0)) => o.copy(sole).addScaledVector(F, f).addScaledVector(X, x).addScaledVector(U, u);
  const o6 = new Float64Array(6);
  // v, half width, height, toe spring
  const prof = curve([[0, 0.0, 0.012, 0.012], [0.02, 0.02, 0.045, 0.006], [0.07, 0.031, 0.07, 0.001], [0.16, 0.036, 0.088, 0], [0.32, 0.037, 0.1, 0], [0.5, 0.04, 0.084, 0], [0.68, 0.046, 0.066, 0.001], [0.8, 0.045, 0.06, 0.004], [0.9, 0.039, 0.054, 0.008], [0.96, 0.028, 0.042, 0.011], [0.99, 0.014, 0.024, 0.013], [1, 0.0, 0.008, 0.014]]);
  const foot: Patch = {
    name: 'boot', nu: 20, nv: 22, vmap: (v: number) => lerp(v, 0.5 - 0.5 * Math.cos(Math.PI * v), 0.6), wrap: true, flip: true, mirror: true, cls: CLS.leather, size: [0.26, 0.24], density: 0.8,
    skin: 'footR',
    surf: (u, v, o) => {
      const a = u * TAU, k = prof(v, o6), c = Math.cos(a), s = Math.sin(a);
      const w = Math.max(0, k[0]) * g, cap = sm(0, 0.025, w), soleH = 0.014 * cap;
      const arch = 0.12 * gauss(v - 0.42, 0.1) * (c < 0 ? 1 : 0.3) * sm(0.6, 0, s);
      const x = Math.sign(c) * Math.pow(Math.abs(c), 0.85) * w * (1 - arch);
      // Flat sole with a rolled edge, domed upper.
      const y = s >= 0 ? soleH + Math.max(0, k[1]) * g * Math.pow(s, 0.85) * 0.92 : Math.max(0, soleH + 0.03 * s);
      return fp(heel + v * L, x, y + Math.max(0, k[2]), o);
    },
    paint: (t) => {
      paintInit(t, Bt.base, 0.5);
      const a = t.u * TAU, s = Math.sin(a);
      if (s < -0.05) { setc(t, Bt.sole, 1, 0.8);  return; }
      const side = Math.cos(a);
      panel(t, Math.max(Math.abs(s - 0.42 - (t.v - 0.5) * 0.8) * 0.05 - 0.01, (Math.abs(t.v - 0.5) - 0.22) * 0.2), t.y, Bt.panel, null, 0.5, 0.001);
      panel(t, 0.78 - t.v + 0.04 * s, t.x, mulc(Bt.base, 0.7), Bt.trim, 0.65, 0.001);
      panel(t, t.v - 0.2 + 0.08 * s, t.x, Bt.trim, null, 0.5, 0.0015);
      if (Math.abs(side) < 0.4 && t.v > 0.45 && t.v < 0.78) { setc(t, mulc(Bt.base, 0.6)); const l = line((((t.v * 30) % 1) - 0.5) * 0.008, 0.003); setc(t, mixc(Bt.base, Bt.trim, 0.6), l); t.h += l * 0.001; }
      shade(t, 0.92 + 0.15 * fbm3(t.x * 60, t.y * 60, 1));
    },
  };
  const base0 = fp(-0.005, 0, 0.025);
  const S = tube([base0, base0.clone().lerp(A, 0.55), A.clone().addScaledVector(up, 0.045), A.clone().addScaledVector(up, 0.15)], V(0, 1, 0).addScaledVector(up, -up.y).normalize());
  // v, depth, half width, forward offset: wide heel cup, pinched ankle, flared cuff.
  const sh = curve([[0, 0.03, 0.024, 0], [0.1, 0.048, 0.033, -0.004], [0.25, 0.05, 0.038, 0], [0.42, 0.046, 0.038, 0.002], [0.62, 0.047, 0.042, 0], [0.85, 0.052, 0.048, 0], [0.96, 0.053, 0.049, 0], [1, 0.04, 0.037, 0]]);
  const o7 = new Float64Array(6);
  const shaft: Patch = {
    name: 'shaft', nu: 20, nv: 14, wrap: true, mirror: true, cls: CLS.leather, size: [0.3, 0.22], density: 0.6,
    skin: (_u, v, _p, w) => { w.add('footR', 1).to('shinR', sm(0.4, 0.85, v)); },
    surf: (u, v, o) => {
      const a = -Math.PI + u * TAU, k = sh(v, o7), ca = Math.cos(a), sa = Math.sin(a);
      S.sp.at(v, S.c, S.t, S.n, S.b);
      // Padded ankle bone on each side and a strap ridge.
      const bone = 0.005 * gauss(v - 0.3, 0.09) * gauss(Math.abs(a) - Math.PI / 2 - 0.15, 0.6);
      const d = bone + 0.003 * gauss(v - 0.8, 0.05);
      return o.copy(S.c).addScaledVector(S.n, ca * k[0] * g + k[2]).addScaledVector(S.b, sa * (k[1] * g + d));
    },
    paint: (t) => {
      paintInit(t, Bt.base, 0.5);
      const a = -Math.PI + t.u * TAU, x = a * 0.045, aa = Math.abs(a) * 0.045;
      panel(t, Math.abs(t.v - 0.8) * 0.22 - 0.014, x, Bt.panel, null, 0.6, 0.0015);
      // Flex panel over the instep.
      const flex = sdBox(x, (t.v - 0.5) * 0.22, 0.025, 0.03, 0.01);
      setc(t, mulc(Bt.base, 0.6), fill(flex), 0.9); t.h += 0.0012 * Math.sin(t.v * 180) * fill(flex);
      panel(t, Math.hypot(aa - 0.074, (t.v - 0.32) * 0.2) - 0.016, x, mulc(Bt.base, 0.65), null, 0.45, 0.002);
    },
  };
  return [foot, shaft];
}
