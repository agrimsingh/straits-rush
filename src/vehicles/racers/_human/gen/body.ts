/** Suited body: torso, limbs, collar, straps. */
import * as THREE from 'three';
import type { ExtraBone } from '../../../core/rig';
import { JACKET_HEM, leather, makeJacket, makeRoll } from './gear';
import { BONE_POS, type BoneName } from '../../../core/fit';
import { CLS, Spine, V, curve, gauss, lerp, sat, sm, type Cls, type Patch, type Texel, type Weights } from './mesh';
import { fill, fbm3, hash2, line, lum, mixc, mulc, noise3, panel, sdBox, seam, setc, shade, text, type RGB } from './paint';
import type { SuitPattern } from '../spec';
import type { Resolved } from './resolve';
import { WRISTS } from '../hands';

export const TAU = Math.PI * 2;
export const bp = (n: BoneName) => V(...(WRISTS[n] ?? BONE_POS[n]));
const wrapA = (a: number) => a - TAU * Math.round(a / TAU);

/** Crease train: sharp valleys and rounded ridges. `s` along the limb in metres, `a` around. */
function creases(s: number, a: number, period: number, skew: number, seed: number) {
  // Sparse, irregular creases: a few long diagonal pulls rather than an even train.
  period *= 2.1;
  const ca = Math.cos(a), sa = Math.sin(a);
  const warp = noise3(ca * 0.8 + seed, sa * 0.8, s * 4) - 0.5;
  const ph = (s + skew * 2.2 * Math.sin(a + seed) + 0.5 * skew * Math.sin(2 * a - seed) + warp * period * 1.3) / period;
  const i = Math.floor(ph), f = ph - i;
  const dd = Math.abs(f - 0.5);
  const prof = -Math.exp(-(dd * dd) / 0.012) + 0.4 * Math.exp(-((dd - 0.2) ** 2) / 0.015);
  const mask = sm(0.35, 0.65, noise3(ca * 1.1 + i * 7.3 + seed, sa * 1.1, i * 3.1 + seed * 2));
  const env = sm(0, 0.15, f) * sm(1, 0.85, f);
  return prof * mask * env;
}

/** A short run of compression folds across coordinate `s`, centred on 0; `x` runs along the folds (0 = middle). */
function bunch(s: number, x: number, n: number, pitch: number, reach: number, seed: number) {
  let f = 0;
  for (let i = 0; i < n; i++) {
    const h1 = hash2(i + 1, Math.floor(seed * 10)), h2 = hash2(i + 31, Math.floor(seed * 10));
    const at = (i - (n - 1) / 2 + (h1 - 0.5) * 0.4) * pitch, len = reach * (0.6 + 0.5 * h2) * (1 - 0.35 * Math.abs(i / (n - 1) - 0.5) * 2);
    const xo = x + (h2 - 0.5) * reach * 0.5, q = xo / len;
    if (q > 1 || q < -1) continue;
    const d = s - at - (h1 - 0.5) * 0.5 * xo - q * q * pitch * 0.6;
    const k = (1 - q * q) * (1 - q * q * 0.5) * (0.6 + 0.5 * h1);
    f += k * (0.45 * gauss(d - pitch * 0.3, pitch * 0.26) - gauss(d + pitch * 0.05, pitch * 0.15));
  }
  return f;
}

export function flatTorso(y: number, w: Weights) {
  const a = sm(0.45, 0.56, y), b = sm(0.57, 0.7, y);
  w.add('hips', 1 - a); w.add('spine', a * (1 - b)); w.add('chest', b);
  return w;
}
export function torsoSkin(p: THREE.Vector3, w: Weights) {
  flatTorso(p.y, w);
  const ax = Math.abs(p.x), s = p.x < 0 ? 'L' : 'R';
  const cl = sm(0.05, 0.16, ax) * sm(0.64, 0.78, p.y);
  w.to('clavicle' + s, cl * 0.8);
  // Only the cap of the shoulder follows the arm; dragging the flank up stretches the armpit.
  const near = sm(0.11, 0.03, Math.hypot(ax - 0.185, p.y - 0.785, (p.z - 0.185) * 0.8));
  w.to('shoulderHelper' + s, near * 0.6 * sm(0.7, 0.76, p.y));
  const leg = sm(0.03, 0.12, ax) * sm(0.47, 0.36, p.y) * sm(0.2, 0.1, p.z);
  w.to('thigh' + s, leg * 0.5);
}

export function makeBody(R: Resolved): { patches: Patch[]; torso: Torso; occ: Occluder[]; bones: ExtraBone[] } {
  const T = new Torso(R);
  // Torso and sleeve share a normal field over the shoulder so the join doesn't show.
  const shadeJoin = (p: THREE.Vector3, n: THREE.Vector3, k: number) => {
    if (k <= 0.001) return;
    joinN.set((Math.abs(p.x) - 0.15), (p.y - 0.755) * 1.2, (p.z - 0.185) * 1.1).normalize();
    if (p.x < 0) joinN.x = -joinN.x;
    n.lerp(joinN, k).normalize();
  };
  const joinN = V(0, 0, 0);
  const straps = R.suit.harness !== 'none' ? harness(R, T) : { patches: [], shadow: () => 0 };
  const patches: Patch[] = [], occ: Occluder[] = [];
  const S = R.suit;
  const cls: Cls = S.fabric === 'leather' || S.fabric === 'perforated' ? CLS.leather : CLS.cloth;

  const finish = (t: Texel, f: number, perf = 0) => {
    const n = fbm3(t.p.x * 14, t.p.y * 14, t.p.z * 14);
    shade(t, 0.95 + 0.08 * n - 0.12 * sat(-f) + 0.03 * sat(f));
    t.rough += (n - 0.5) * 0.08;
    t.ao *= 1 - 0.36 * sat(-f * 0.9);
    t.h += f * 0.008 + (noise3(t.p.x * 20, t.p.y * 32, t.p.z * 20) - 0.5) * 0.002;
    const dn = 1 - Math.abs(2 * noise3(t.p.x * 9 + 3, t.p.y * 20 + t.p.x * 6, t.p.z * 9) - 1);
    t.h -= 0.0015 * dn * dn * dn;
    if (S.fabric === 'perforated' && perf) {
      const k = 0.011, cx = t.x / k, cy = t.y / k + (Math.floor(cx) % 2) * 0.5;
      const m = sm(0.3, 0.12, Math.hypot(cx - Math.floor(cx) - 0.5, cy - Math.floor(cy) - 0.5)) * perf;
      t.h -= m * 0.0012; shade(t, 1 - m * 0.3);
    } else if (S.fabric === 'quilted') {
      const q = Math.abs(((((t.y / 0.045) % 1) + 1) % 1) - 0.5) * 2;
      t.h += (Math.sqrt(1 - q * q) - 0.7) * 0.004; t.ao *= 1 - 0.2 * sm(0.75, 1, q);
    }
  };
  const rough = S.fabric === 'leather' || S.fabric === 'perforated' ? 0.6 : 0.93;
  const thread = S.stitch;
  const base = (t: Texel, c: RGB = S.base) => { t.r = c[0]; t.g = c[1]; t.b = c[2]; t.rough = rough; t.metal = 0; t.ao = 1; t.h = 0; };

  /** Applies the chosen pattern given local coords: lat (m from centre seam, >=0), y (m up the torso), front 0..1. */
  const pattern = (t: Texel, pat: SuitPattern, lat: number, y: number, isFront: number, sx: number) => {
    const pc = S.panel, tc = S.trim;
    switch (pat) {
      case 'verticals': {
        // Off-white flank panels rising into the chest with a slim racing stripe.
        const edge = 0.118 - 0.03 * sm(0.52, 0.78, y);
        const e2 = isFront > 0.5 ? edge - 0.012 : edge;
        const top = y - (0.815 - lat * 0.25);
        panel(t, Math.max(e2 - lat, top), y, pc, thread);
        setc(t, tc, line(lat - (e2 - 0.014), 0.007) * sm(0.0, -0.004, top), rough);
        setc(t, tc, line(lat - (e2 - 0.026), 0.0025) * sm(0, -0.004, top) * 0.8);
        break;
      }
      case 'chevron': {
        // Three nested chevrons under a dark yoke.
        const yk = (isFront > 0.5 ? 0.745 : 0.77) + lat * 0.25 - y;
        if (isFront > 0.5) for (let i = 0; i < 3; i++) {
          const c = (y - (0.665 - i * 0.05 + lat * 0.6)) * 0.86;
          panel(t, Math.max(Math.abs(c) - 0.013, lat - 0.17), lat + y, pc, null, -1, 0.0008);
          if (i === 2) setc(t, tc, line(c + 0.022, 0.005) * fill(lat - 0.17));
        } else {
          panel(t, Math.max(Math.abs((y - (0.565 + lat * 0.5)) * 0.9) - 0.012, lat - 0.17), lat + y, pc, null, -1, 0.0008);
          setc(t, tc, line((y - (0.54 + lat * 0.5)) * 0.9, 0.005) * fill(lat - 0.17));
        }
        panel(t, yk, lat, pc, thread, -1, 0.001);
        setc(t, tc, line(yk - 0.009, 0.005));
        panel(t, isFront > 0.5 ? 0.165 - 0.03 * sm(0.6, 0.45, y) - lat : 0.175 - lat, y, pc, thread);
        break;
      }
      case 'yoke': {
        const yk = 0.735 + (isFront > 0.5 ? 0.03 * gauss(lat, 0.07) : -0.02 * gauss(lat, 0.08)) - y;
        panel(t, yk, lat, pc, thread, -1, 0.0008);
        setc(t, tc, line(yk - 0.008, 0.006));
        panel(t, 0.125 - lat, y, pc, thread);
        break;
      }
      case 'sash': {
        const c = (y - 0.64) - t.p.x * 1.1;
        panel(t, Math.abs(c) * 0.75 - 0.04, sx, pc, thread);
        setc(t, tc, line(Math.abs(c) * 0.75 - 0.052, 0.008));
        break;
      }
      case 'blocks':
        panel(t, 0.625 - y + lat * 0.2, lat, pc, thread);
        setc(t, tc, line(0.64 - y + lat * 0.2, 0.01));
        panel(t, 0.13 - lat, y, pc, thread);
        break;
      case 'retro':
        for (let i = 0; i < 3; i++) setc(t, i === 1 ? tc : pc, line(lat - 0.06 - i * 0.016, 0.011));
        break;
      case 'plain':
        setc(t, tc, line(lat - 0.07, 0.004));
        panel(t, 0.14 - lat, y, pc, thread);
        break;
    }
  };

  patches.push({
    name: 'torso', nu: 44, nv: 34, wrap: true, cls, density: 1.35, size: [0.86, 0.62],
    surf: (u, v, o) => T.point(u, v, o, 1),
    skin: (_u, _v, p, w) => torsoSkin(p, w),
    normal: (_u, _v, p, n) => shadeJoin(p, n, 0.7 * sm(0.12, 0.17, Math.abs(p.x)) * sm(0.72, 0.78, p.y)),
    paint: (t) => {
      base(t);
      const th = T.theta(t.u), y = t.p.y, c = Math.cos(th);
      const isFront = c >= 0 ? 1 : 0;
      // Arc-length-like lateral coordinate from the centre line.
      const arc = Math.abs(wrapA(isFront ? th : th - Math.PI)) * 0.137;
      const sx = (isFront ? -1 : 1) * Math.sign(Math.sin(th) || 1) * arc; // viewer-right
      const fromSide = (Math.PI / 2 - Math.abs(th)) * 0.137;
      pattern(t, S.pattern, arc, y, isFront, sx);
      // Princess / structural seams.
      seam(t, arc - (0.062 + 0.03 * sm(0.45, 0.75, y)), y, mixc(thread, S.base, 0.55), 0.004, 0.6);
      // Stretch side inserts.
      if (y < 0.76) panel(t, fromSide - (0.018 + 0.02 * gauss(y - 0.66, 0.05)) + Math.max(0, y - 0.68) * 1.2, y, S.dark, null, 0.85);
      const sideRib = fromSide < 0.03 ? Math.sin(y * 700) * 0.0003 : 0; t.h += sideRib;
      // Shoulder yoke seam and armhole seam.
      seam(t, y - (0.79 - Math.max(0, arc - 0.05) * 0.3), arc, mixc(thread, S.base, 0.5), 0.004, isFront ? 0.7 : 0.8);
      if (!isFront) seam(t, y - 0.455, arc, thread);
      if (isFront) {
        // Covered zip placket and tape.
        const z = arc - 0.011;
        if (y > 0.42) {
          t.h += 0.0015 * fill(z); seam(t, z, y, thread, 0.0035, 0.9);
          const zp = fill(arc - 0.0028); setc(t, S.dark, zp, 0.5); t.h += zp * (0.0006 * Math.sin(y * 1500));
          const pull = sdBox(t.p.x, y - 0.775, 0.006, 0.013, 0.003); setc(t, S.hardware, fill(pull), 0.35, 0.8); t.h += 0.002 * fill(pull);
        }
        // Chest print and name tape.
        const diag = S.harness === 'diagonal', tx = diag ? 0.058 : -0.06, ty = diag ? 0.745 : 0.735;
        const px = 0.058, py = diag ? 0.705 : 0.735;
        const printed = !S.jacket && S.pattern !== 'chevron';
        if (R.sponsor && printed) setc(t, S.print, fill(text(R.sponsor, sx - px, y - py, Math.min(0.015, 0.085 / R.sponsor.length))));
        if (R.label && printed) {
          panel(t, sdBox(sx - tx, y - ty, 0.032, 0.011, 0.003), sx + y, S.dark, thread, 0.7, 0.001);
          setc(t, [0.82, 0.82, 0.8], fill(text(R.label, sx - tx, y - ty, Math.min(0.011, 0.048 / R.label.length))));
        }
      } else if (!S.jacket) {
        if (R.label) setc(t, S.print, fill(text(R.label, sx, y - (S.pattern === 'chevron' ? 0.722 : 0.735), Math.min(0.024, 0.13 / Math.max(3, R.label.length)))));
        setc(t, S.print, fill(text(String(R.number), sx, y - (S.pattern === 'chevron' ? 0.66 : 0.64), S.pattern === 'chevron' ? 0.058 : 0.075, 0.11)));
      }
      if (S.belt) {
        const bd = Math.abs(y - 0.535) - 0.02;
        panel(t, bd, arc, S.dark, thread, 0.85, 0.002);
        if (isFront) setc(t, S.hardware, line(sdBox(sx, y - 0.535, 0.022, 0.016, 0.004), 0.005), 0.35, 0.9);
      }
      let perf = 0;
      if (S.fabric === 'perforated') perf = fill(isFront ? sdBox(arc - 0.12, y - 0.6, 0.035, 0.05, 0.02) : sdBox(arc, y - 0.49, 0.09, 0.03, 0.02));
      finish(t, T.fold(th, y) * (S.fabric === 'perforated' ? 0.7 : 1), perf);
      // Woven cloth stays matte whatever was laid over it.
      if (cls === CLS.cloth && t.metal < 0.3) t.rough = Math.max(t.rough, 0.85);
      if (S.harness !== 'none') {
        const shd = straps.shadow(t.p);
        t.ao *= 1 - 0.55 * shd; shade(t, 1 - 0.45 * shd);
      }
      // Contact shadow under the jacket.
      if (S.jacket) t.ao *= 1 - 0.6 * sm(JACKET_HEM - 0.05, JACKET_HEM + 0.005, y);
      t.ao *= 1 - 0.25 * sm(0.36, 0.3, y);
    },
  });

  // ---------- neck and collar ----------
  const H0 = BONE_POS.head;
  const nr = 0.06 * (0.5 + R.build.neck / 2) * Math.sqrt(R.build.girth);
  const neckC = (y: number) => lerp(0.19, H0[2] + 0.005, sm(0.82, 0.92, y));
  patches.push({
    // Balaclava filling the space under the helmet.
    name: 'neck', nu: 18, nv: 7, wrap: true, cls: CLS.cloth, size: [0.36, 0.14], density: 0.6, ao: 1.25,
    surf: (u, v, o) => { const a = u * TAU, y = lerp(0.8, 0.95, v); const r = nr * (1.08 + 0.25 * sm(0.86, 0.8, y)) ; return o.set(Math.sin(-a) * r, y, neckC(y) - Math.cos(a) * r * 1.05); },
    skin: (_u, v, _p, w) => { w.add('chest', 1).to('neck', sm(0.1, 0.45, v)).to('head', sm(0.45, 0.9, v) * 0.9); },
    paint: (t) => { base(t, S.jacket ? mulc(S.base, 0.85) : mixc(mulc(S.base, 0.6), S.dark, 0.45)); t.rough = 0.95; t.h = 0.001 * Math.sin(t.u * TAU * 48) + 0.0015 * Math.sin(t.v * 30 + Math.sin(t.u * TAU * 3)); t.ao = 1 - 0.35 * sm(0.6, 1, t.v); },
  });
  const roll = S.collar === 'roll', ch = S.jacket ? 0.08 : S.collar === 'high' ? 0.1 : 0.09;
  const ccol = S.jacket ? S.base : S.collarColor;
  const collarProf = curve([[0, 0.016, -0.03], [0.2, 0.02, -0.004], [0.45, 0.018, ch * 0.5], [0.78, 0.022, ch * 0.95], [0.86, 0.016, ch], [0.92, 0.006, ch * 0.96], [1, 0.0, ch * 0.5]]);
  const tmp = new Float64Array(6);
  if (roll) patches.push(makeRoll(R, nr - 0.008));
  else patches.push({
    name: 'collar', nu: 28, nv: 10, wrap: false, cls, size: [0.46, 0.11], density: 0.9, ao: 1.15,
    surf: (u, v, o) => {
      collarProf(v, tmp);
      const a = lerp(-(Math.PI - 0.01), Math.PI - 0.01, u); // 0 = back
      const front = sm(1.5, Math.PI, Math.abs(a));
      const lift = 1 - 0.18 * front;
      const r = nr + 0.006 + tmp[0] - (S.jacket ? 0.006 : 0);
      const y = 0.815 + tmp[1] * lift + 0.006 * (1 - front);
      return o.set(Math.sin(-a) * r * 1.05, y, lerp(0.188, neckC(y), 0.6) + Math.cos(a) * r * 1.08);
    },
    skin: (_u, _v, p, w) => { w.add('chest', 1).to('neck', sm(0.83, 0.91, p.y) * 0.5); },
    paint: (t) => {
      base(t, ccol);
      seam(t, t.v < 0.8 ? (t.v - 0.7) * 0.12 : 1, t.x, thread, 0.003, 0.9);
      if (!S.jacket) setc(t, Math.abs(lum(ccol) - lum(S.base)) > 0.1 ? S.base : S.panel, line((t.v - 0.8) * 0.12, 0.005));
      if (t.v > 0.88) { setc(t, S.dark); t.ao = 0.7; }
      if (R.sponsor && !S.jacket) setc(t, lum(ccol) > 0.5 ? S.dark : [0.82, 0.82, 0.8], fill(text(R.sponsor, t.x - 0.23, (t.v - 0.45) * 0.13, 0.014)));
    },
  });

  // ---------- arms ----------
  for (const kind of ['arm', 'leg'] as const) {
    const L = new LimbShape(R, kind);
    occ.push(...L.occ);
    const sleeve = S.jacket ?? (S.sleeves === 'panel' ? S.panel : S.base);
    patches.push({
      name: kind, nu: kind === 'arm' ? 22 : 24, nv: kind === 'arm' ? 38 : 38, wrap: true, mirror: true, cls: S.jacket && kind === 'arm' ? CLS.leather : cls,
      size: [L.circ, L.len], density: kind === 'arm' ? 1.15 : 0.85,
      surf: (u, v, o) => L.point(u, v, o, 1),
      skin: (u, v, _p, w) => L.skin(v, w, L.angle(u)),
      normal: kind === 'arm' ? (u, v, p, n) => shadeJoin(p, n, 0.7 * sm(0.09, -0.01, (v - L.rootS) * L.len) * sm(-0.7, 0.2, Math.cos(L.angle(u))) * sm(0.72, 0.76, p.y)) : undefined,
      paint: (t) => {
        const a = L.angle(t.u); // 0 outer bend side, +-pi inner
        const m = L.circ / TAU, cm = a * m, am = Math.abs(cm), s = t.v * L.len, j = L.jointS * L.len, r0 = L.rootS * L.len;
        // Signed side: +1 on the outward/top face away from the body.
        const out = cm * L.outSign;
        if (kind === 'arm') {
          base(t, sleeve);
          if (S.jacket) { t.rough = 0.46; leather(t); }
          // Underarm stretch gusset.
          if (!S.jacket) panel(t, L.circ / 2 - am + 0.004 - 0.024 * sm(r0 + 0.08, r0 + 0.17, s) * sm(j + 0.06, j - 0.04, s), s, S.dark, null, 0.85);
          seam(t, L.circ / 2 - am - 0.06, s, mixc(thread, sleeve, 0.5), 0.004, 0.6);
          seam(t, s - (r0 + 0.045 + 0.012 * Math.cos(a)), cm, thread, 0.004, 0.6);
          if (S.jacket) {
            setc(t, S.base, line(s - (r0 + 0.13), 0.022)); setc(t, S.jacketTrim, line(s - (r0 + 0.152), 0.006));
            setc(t, S.jacketTrim, line(out + 0.02, 0.005) * sm(r0 + 0.16, r0 + 0.17, s));
            setc(t, S.hardware, fill(sdBox(out - 0.03, s - (L.len - 0.1), 0.002, 0.03, 0.002)), 0.3, 1);
          } else if (S.pattern === 'verticals' || S.sleeves === 'split') {
            const e = 0.03 - 0.012 * sm(r0, L.len, s);
            panel(t, Math.max(Math.abs(out - 0.03) - e, r0 + 0.07 - s + Math.abs(out - 0.03) * 0.8), s, S.sleeves === 'panel' ? S.base : S.panel, thread);
            setc(t, S.trim, line(out - 0.03 - e - 0.009, 0.005));
          } else if (S.pattern === 'chevron') {
            panel(t, s - (r0 + 0.045 + 0.012 * Math.cos(a)), cm, S.panel, thread);
            for (let i = 0; i < 3; i++) setc(t, i === 2 ? S.trim : S.panel, fill(Math.abs(s - (r0 + 0.095 + i * 0.034) + Math.abs(out - 0.03) * 0.7) - (i === 2 ? 0.004 : 0.011)));
            panel(t, Math.max(Math.abs(out - 0.025) - 0.04, j + 0.05 - s, s - (L.len - 0.06)), s, S.panel, thread);
          } else if (S.pattern === 'yoke' || S.pattern === 'blocks') {
            panel(t, s - (r0 + 0.07), cm, S.panel, thread); setc(t, S.trim, line(s - (r0 + 0.08), 0.008));
            panel(t, Math.max(Math.abs(out - 0.03) - 0.012, j - s), s, S.panel, null);
          } else if (S.pattern !== 'plain') {
            setc(t, S.panel, line(out - 0.02, 0.016)); setc(t, S.trim, line(out - 0.045, 0.008));
          } else { setc(t, S.trim, line(s - (r0 + 0.12), 0.012)); setc(t, S.panel, line(out - 0.03, 0.01)); }
          // Elbow pad.
          panel(t, Math.hypot(am * 0.9, (s - j) * 0.7) - 0.034, cm + s, mulc(sleeve, S.jacket ? 0.88 : 0.85), mixc(thread, sleeve, 0.4), -1, 0.0015);
          // Patch badge on the shoulder.
          if (!S.jacket && S.pattern !== 'chevron') {
            const bd = Math.hypot(out - 0.03, s - (r0 + 0.12)) - 0.017;
            panel(t, bd, cm + s, S.dark, thread, 0.7, 0.0012);
            setc(t, lum(S.trim) < 0.3 ? [0.8, 0.8, 0.78] : S.trim, fill(Math.abs(out - 0.03 + Math.sin((s - r0) * 160) * 0.004) - 0.004) * fill(bd + 0.007));
          }
          // Knit cuff.
          const cf = L.len - 0.035 - s;
          panel(t, cf, cm, S.jacket ? S.jacketTrim : S.dark, thread, 0.9); if (cf < 0) t.h += 0.0005 * Math.sin(cm * 1400);
        } else {
          base(t, S.base);
          seam(t, out - 0.035, s, mixc(thread, S.base, 0.4), 0.004, 0.8);
          seam(t, out + 0.17, s, thread, 0.004, 0.6);
          if (S.pattern === 'chevron') {
            for (let i = 0; i < 2; i++) panel(t, Math.abs(s - (j - 0.17 + i * 0.05) + Math.abs(out) * 0.7) - 0.014, cm, S.panel, null);
            panel(t, Math.abs(out - 0.09) - 0.02, s, S.panel, thread);
          } else if (S.pattern === 'retro') {
            for (let i = 0; i < 2; i++) setc(t, i ? S.trim : S.panel, line(out - 0.07 - i * 0.022, 0.014));
          } else {
            panel(t, Math.abs(out - 0.09) - 0.028, s, S.panel, thread);
            setc(t, S.trim, line(out - 0.052, 0.006));
          }
          if (S.knees) panel(t, Math.hypot(am * 0.85, (s - j - 0.01) * 0.62) - 0.05, cm + s, S.pattern === 'verticals' ? S.panel : S.dark, thread, 0.85, 0.003);
          panel(t, Math.max(L.circ / 2 - am - 0.05, Math.abs(s - (r0 + 0.12)) - 0.2), s, S.dark, null, 0.85);
          panel(t, L.len - 0.02 - s, cm, S.dark, thread, 0.85, 0.001);
        }
        const pf = kind === 'arm' ? fill(Math.max(Math.abs(out - 0.02) - 0.035, j + 0.07 - s, s - (L.len - 0.08))) : fill(Math.max(Math.abs(out) - 0.05, Math.abs(s - (j + 0.14)) - 0.06));
        finish(t, L.fold(a, s) * (S.jacket && kind === 'arm' ? 0.8 : 1), pf);
        if (kind === 'leg') shade(t, 1 - 0.08 * sm(L.len - 0.15, L.len, s));
      },
    });
  }

  // ---------- harness ----------
  patches.push(...straps.patches);
  let bones: ExtraBone[] = [];
  if (S.jacket) { const J = makeJacket(R, T, nr); patches.push(...J.patches); bones = J.bones; }
  return { patches, torso: T, occ, bones };
}

export interface Occluder { c: THREE.Vector3; r: THREE.Vector3; k: number }

export class Torso {
  private prof: ReturnType<typeof curve>;
  private o = new Float64Array(6);
  private B;
  private amt: number; private seed: number;
  readonly y0 = 0.302; readonly y1 = 0.875;
  constructor(R: Resolved) {
    const B = (this.B = R.build), g = B.girth, lo = 1 + B.looseness * 0.06;
    const hp = g * B.hips * lo, wa = g * B.waist * lo * (1 + B.belly * 0.12), chs = (1 + (g - 1) * 0.85) * B.chest * lo, sh = (1 + (g - 1) * 0.5) * B.shoulders;
    this.amt = 0.6 + B.looseness * 0.9; this.seed = R.seed;
    // t(y), zc, half width, front, back, squareness
    this.prof = curve([
      [0.302, 0.15, 0.0, 0.0, 0.0, 2.2],
      [0.312, 0.15, 0.09 * hp, 0.07, 0.07, 2.2],
      [0.34, 0.155, 0.15 * hp, 0.11, 0.12, 2.3],
      [0.39, 0.165, 0.168 * hp, 0.125, 0.135, 2.3],
      [0.45, 0.182, 0.156 * lerp(hp, wa, 0.3), 0.118 * g, 0.128, 2.3],
      [0.53, 0.202, 0.128 * wa, 0.098 * wa + B.belly * 0.03, 0.114 * (0.5 + g / 2), 2.4],
      [0.6, 0.206, 0.132 * lerp(wa, chs, 0.5), 0.1 * chs + B.belly * 0.015, 0.118 * (0.5 + g / 2), 2.5],
      [0.68, 0.205, 0.148 * chs, 0.112 * chs, 0.12 * (0.5 + g / 2), 2.6],
      [0.735, 0.2, 0.164 * sh, 0.108 * chs, 0.116 * (0.5 + g / 2), 2.7],
      [0.772, 0.196, 0.182 * sh, 0.1 * chs, 0.106, 2.9],
      [0.8, 0.194, 0.184 * sh, 0.088, 0.096, 3.0],
      [0.82, 0.193, 0.155 * sh, 0.078, 0.086, 2.7],
      [0.84, 0.192, 0.108, 0.07, 0.076, 2.2],
      [0.862, 0.19, 0.07, 0.062, 0.064, 2],
      [0.875, 0.19, 0.05, 0.05, 0.052, 2],
    ]);
  }
  theta(u: number) { return Math.PI - u * TAU; }
  yAt(v: number) { return lerp(this.y0, this.y1, v); }
  fold(th: number, y: number) {
    const c = Math.cos(th);
    let f = 0;
    // Belly compression above the lap.
    const bel = gauss(y - 0.49, 0.08) * sm(-0.3, 0.6, c);
    if (bel > 0.02) f += bunch(y - 0.48 - Math.abs(Math.sin(th)) * 0.025, Math.sin(th) * 0.14, 5, 0.036, 0.17, this.seed) * sm(-0.3, 0.4, c);
    const over = gauss(y - 0.585, 0.035);
    if (over > 0.03) f += creases(y + Math.abs(Math.sin(th)) * 0.02, th * 1.0, 0.03, 0.006, this.seed) * over;
    // Tension folds from the armpit across the chest and back.
    const lat = Math.abs(Math.sin(th)), side = Math.sin(th) > 0 ? 1 : 2;
    const arm = gauss(y - 0.69, 0.06) * sm(0.2, 0.8, lat);
    if (arm > 0.02) f += creases(y - lat * 0.12 + (c > 0 ? 0 : 0.3), th, 0.04, 0.004, this.seed + side * 7) * arm * 0.8;
    // Gathered slack at the lower back.
    if (c < 0) { const lb = gauss(y - 0.49, 0.07) * sm(0, 0.5, -c); if (lb > 0.02) f += bunch(y - 0.49, Math.sin(th) * 0.14, 3, 0.036, 0.15, this.seed + 3) * sm(0, 0.5, -c) * 0.8; }
    f += (noise3(Math.sin(th) * 2.5 + this.seed, y * 16, c * 2.5) - 0.5) * 0.9 * sm(0.35, 0.45, y);
    return f * this.amt;
  }
  /** Surface point at angle th (0 front, +pi/2 right) and height y. */
  at(th: number, y: number, o: THREE.Vector3, folds = 0, push = 0) {
    const k = this.prof(y, this.o), B = this.B;
    const rx = Math.max(0, k[1]), c = Math.cos(th), s = Math.sin(th);
    const depth = Math.max(0, c > 0 ? k[2] : k[3]);
    const e = 2 / k[4];
    const ex = Math.sign(s) * Math.pow(Math.abs(s), e), ez = Math.sign(c) * Math.pow(Math.abs(c), e);
    let x = ex * rx, z = -ez * depth;
    const ax = Math.abs(x), scale = sat(rx / 0.1);
    let d = push;
    if (c > 0) {
      const fm = sm(0, 0.5, c);
      d += fm * 0.016 * B.bust * gauss(ax - 0.07, 0.05) * gauss(y - 0.695, 0.048);
      d += fm * 0.009 * B.muscle * gauss(ax - 0.07, 0.06) * gauss(y - 0.715, 0.04);
      d -= fm * 0.004 * gauss(ax, 0.03) * gauss(y - 0.66, 0.1);
    } else {
      const bm = sm(0, 0.5, -c);
      d += bm * 0.008 * gauss(ax - 0.085, 0.05) * gauss(y - 0.72, 0.06);
      d -= bm * 0.007 * gauss(ax, 0.03) * sm(0.42, 0.5, y) * sm(0.82, 0.74, y);
      d += bm * 0.012 * gauss(ax - 0.08, 0.06) * gauss(y - 0.37, 0.05);
      d += bm * (0.008 + 0.006 * B.muscle) * gauss(ax - 0.07, 0.04) * gauss(y - 0.81, 0.035);
    }
    if (folds) d += this.fold(th, y) * 0.0045 * folds;
    d *= scale;
    const l = Math.hypot(x, z) || 1;
    x += (x / l) * d; z += (z / l) * d;
    return o.set(x, y, k[0] + z);
  }
  /** Nearest-ish surface point and outward normal for `p`; over the shoulders it searches from inside the chest. */
  drape(p: THREE.Vector3, o: THREE.Vector3, n: THREE.Vector3) {
    const zc = this.prof(Math.min(p.y, this.y1), this.o)[0], A = this.d0.set(0, Math.min(p.y, 0.73), zc), dir = this.d1.subVectors(p, A).normalize();
    // Walk in from outside until the probe is inside the section.
    const q = this.d2, at = (s: number) => q.copy(A).addScaledVector(dir, s);
    const inside = () => { if (q.y >= this.y1) return false; const k = this.prof(q.y, this.o); const rx = k[1], rz = q.z < k[0] ? k[2] : k[3]; return Math.pow(Math.abs(q.x) / rx, k[4]) + Math.pow(Math.abs(q.z - k[0]) / rz, k[4]) < 1; };
    let lo = 0, hi = 0.4;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; at(m); if (inside()) lo = m; else hi = m; }
    at(lo);
    const k = this.prof(q.y, this.o), yy = q.y, sx = q.x / k[1], sz = (k[0] - q.z) / (q.z < k[0] ? k[2] : k[3]);
    const th = Math.atan2(Math.sign(sx) * Math.pow(Math.abs(sx), k[4] / 2), Math.sign(sz) * Math.pow(Math.abs(sz), k[4] / 2));
    this.at(th, yy, o, 0, 0);
    const e = 0.006, y1 = Math.min(yy + e, this.y1), y0 = y1 - 2 * e;
    const tu = this.at(th + 0.05, yy, this.d1, 0, 0).sub(this.at(th - 0.05, yy, this.d2, 0, 0));
    const tv = this.at(th, y1, this.d2, 0, 0).sub(this.at(th, y0, this.d0, 0, 0));
    return n.crossVectors(tv, tu).normalize();
  }
  private d0 = V(0, 0, 0); private d1 = V(0, 0, 0); private d2 = V(0, 0, 0);
  point(u: number, v: number, o: THREE.Vector3, folds: number) { return this.at(this.theta(u), this.yAt(v), o, folds); }
  /** Find the angle where the surface reaches x on the front or back. */
  thetaForX(x: number, y: number, front: boolean) {
    const k = this.prof(y, this.o), r = Math.min(0.999, Math.abs(x) / k[1]);
    const a = Math.asin(Math.pow(r, k[4] / 2));
    return Math.sign(x) * (front ? a : Math.PI - a);
  }
}

const smoothHalf = (x: number) => sm(0, 1, x);

export class LimbShape {
  readonly sp: Spine; readonly len: number; readonly circ: number;
  readonly jointS: number; readonly rootS: number; outSign = 1;
  readonly occ: Occluder[] = [];
  private prof: ReturnType<typeof curve>;
  private o = new Float64Array(6);
  private amt: number; private seed: number; private mu: number;
  private f = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  constructor(R: Resolved, readonly kind: 'arm' | 'leg') {
    const B = R.build, g = (1 + (B.girth - 1) * 0.9) * B.limbs * (1 + B.looseness * 0.08), mu = 1 + B.muscle * 0.15;
    this.amt = 0.6 + B.looseness * 0.9; this.seed = R.seed + (kind === 'arm' ? 11 : 23);
    const arm = kind === 'arm';
    const A = bp(arm ? 'upperArmR' : 'thighR'), J = bp(arm ? 'foreArmR' : 'shinR'), E = bp(arm ? 'handR' : 'footR');
    const d1 = V(0, 0, 0).subVectors(J, A).normalize(), d2 = V(0, 0, 0).subVectors(E, J).normalize();
    // The sleeve starts behind the joint along its own axis; a round cap then covers the deltoid.
    const start = arm ? A.clone().addScaledVector(d1, -0.05) : V(0.085, 0.385, 0.26);
    const endP = E.clone().addScaledVector(d2, arm ? -0.02 : -0.1);
    this.sp = new Spine([start, A.clone(), A.clone().lerp(J, 0.5), J.clone().addScaledVector(d1, -0.05), J.clone().lerp(A.clone().lerp(E, 0.5), 0.06), J.clone().addScaledVector(d2, 0.05), J.clone().lerp(E, 0.5), endP],
      V(0, 0, 0).addVectors(d1, d2.clone().negate()).normalize().lerp(arm ? V(1, 0.3, 0) : V(0, 1, 0), arm ? 0.35 : 0.2).normalize());
    this.len = this.sp.len; this.jointS = this.sp.find(J); this.rootS = this.sp.find(A);
    this.circ = (arm ? 0.27 : 0.44) * g;
    const r = this.rootS, j = this.jointS, L = (a: number, b: number, k: number) => lerp(a, b, k);
    // s, r along outer, r sideways, offset outer, offset sideways
    this.mu = B.muscle;
    this.prof = curve(arm ? [
      [0, 0.0, 0.0, 0.004, 0],
      [L(0, r, 0.1), 0.02 * g * mu, 0.022 * g, 0.004, 0],
      [L(0, r, 0.3), 0.032 * g * mu, 0.035 * g, 0.003, 0],
      [L(0, r, 0.6), 0.041 * g * mu, 0.045 * g, 0.001, 0],
      [r, 0.049 * g * mu, 0.053 * g, -0.001, 0],
      [L(r, j, 0.22), 0.051 * g * mu, 0.052 * g, 0.001, 0],
      [L(r, j, 0.48), 0.045 * g * mu, 0.044 * g, -0.002, 0],
      [L(r, j, 0.78), 0.04 * g, 0.041 * g, -0.001, 0],
      [j, 0.04 * g, 0.042 * g, 0.003, 0],
      [L(j, 1, 0.22), 0.045 * g * mu, 0.045 * g, 0, 0],
      [L(j, 1, 0.45), 0.039 * g, 0.04 * g, 0, 0],
      [L(j, 1, 0.72), 0.03 * g, 0.032 * g, 0, 0],
      [L(j, 1, 0.9), 0.0255, 0.028, 0, 0],
      [1, 0.024, 0.0265, 0, 0],
    ] : [
      [0, 0.01, 0.01, 0, 0],
      [L(0, r, 0.4), 0.065 * g, 0.06 * g, 0, 0],
      [r, 0.086 * g, 0.084 * g * B.hips, -0.004, 0],
      [L(r, j, 0.22), 0.088 * g * mu, 0.084 * g, 0.004, 0],
      [L(r, j, 0.55), 0.076 * g * mu, 0.072 * g, 0.004, 0],
      [L(r, j, 0.82), 0.062 * g, 0.06 * g, 0.002, 0],
      [j, 0.062 * g, 0.061 * g, 0.008, 0],
      [L(j, 1, 0.14), 0.058 * g, 0.056 * g, 0.002, 0],
      [L(j, 1, 0.36), 0.065 * g * mu, 0.061 * g * mu, -0.008, 0],
      [L(j, 1, 0.65), 0.054 * g, 0.052 * g, -0.004, 0],
      [L(j, 1, 0.9), 0.047 * (0.5 + g / 2), 0.045 * (0.5 + g / 2), 0, 0],
      [1, 0.03, 0.03, 0, 0],
    ]);
    const [c, t, n, b] = this.f;
    this.sp.at(lerp(r, j, 0.5), c, t, n, b);
    this.outSign = b.x + (arm ? b.y : 0) >= 0 ? 1 : -1;
    for (let i = 1; i < 6; i++) {
      const s = lerp(r, 1, i / 6);
      this.sp.at(s, c, t, n, b); this.prof(s, this.o);
      const rad = this.o[0] * 0.95;
      this.occ.push({ c: c.clone(), r: V(rad, rad, rad), k: 0.9 });
    }
  }
  angle(u: number) { return -Math.PI + u * TAU; }
  fold(a: number, s: number) {
    const arm = this.kind === 'arm', j = this.jointS * this.len, r0 = this.rootS * this.len;
    const inner = sm(0.6, -0.7, Math.cos(a)); // 1 on the inside of the bend
    let f = 0;
    const jm = gauss(s - j, arm ? 0.09 : 0.12);
    if (jm > 0.05) {
      const x = wrapA(a - Math.PI) * (this.circ / TAU);
      f += bunch(s - j, x, 5, arm ? 0.026 : 0.034, this.circ * 0.3, this.seed) * sm(0.05, 0.3, jm);
      f += creases(s, a, arm ? 0.026 : 0.034, 0.01, this.seed) * jm * (0.35 - inner * 0.2);
    }
    const end = gauss(s - (this.len - (arm ? 0.09 : 0.06)), arm ? 0.035 : 0.06);
    if (end > 0.02) f += creases(s, a, arm ? 0.024 : 0.032, 0.012, this.seed + 5) * end * 0.9;
    const root = gauss(s - (r0 + (arm ? 0.08 : 0.1)), arm ? 0.06 : 0.09);
    if (root > 0.02) f += creases(s, a, 0.04, 0.035, this.seed + 9) * root * (arm ? 0.75 : 1.0);
    if (!arm) { const top = sm(-0.2, 0.8, Math.cos(a)); f += creases(s, a, 0.07, 0.05, this.seed + 2) * 0.45 * (0.4 + top) * sm(r0, r0 + 0.15, s); }
    f += (noise3(Math.cos(a) * 1.6 + this.seed, Math.sin(a) * 1.6, s * 18) - 0.5) * 0.8 * sm(0, r0 + 0.05, s);
    return f * this.amt * sm(this.len, this.len - 0.03, s) * sm(r0 - 0.02, r0 + 0.06, s);
  }
  point(u: number, v: number, o: THREE.Vector3, folds: number) {
    const [c, t, n, b] = this.f, a = this.angle(u), k = this.prof(v, this.o);
    this.sp.at(v, c, t, n, b);
    const r = this.rootS, j = this.jointS, ca = Math.cos(a), sa = Math.sin(a);
    let d = folds ? this.fold(a, v * this.len) * (this.kind === 'arm' ? 0.003 : 0.0045) * folds : 0;
    // Bony point on the outside of the joint.
    d += gauss(v - j, 0.04) * gauss(a, 0.7) * 0.005;
    const front = smoothHalf(-ca), rear = smoothHalf(ca);
    if (this.kind === 'arm') {
      const u1 = (v - r) / (j - r), u2 = (v - j) / (1 - j);
      d += (0.005 + 0.005 * this.mu) * gauss(u1 - 0.55, 0.2) * front;          // biceps
      d += (0.004 + 0.004 * this.mu) * gauss(u1 - 0.15, 0.22) * rear;          // deltoid
      d += 0.003 * gauss(u2 - 0.2, 0.15) * smoothHalf(sa * this.outSign);
      o.copy(c).addScaledVector(n, ca * (k[0] + d) + k[2]).addScaledVector(b, sa * (k[1] + d) + k[3]);
      // Sink the inside of the cap under the trapezius.
      const cap = sm(0.06, -0.05, (v - r) * this.len);
      if (cap > 0) { const inn = cap * sm(0.22, 0.15, o.x); o.x -= 0.035 * inn; o.y -= 0.016 * cap * sm(0.24, 0.19, o.x); }
      return o;
    }
    const u1 = (v - r) / (j - r), u2 = (v - j) / (1 - j);
    d += (0.008 + 0.008 * this.mu) * gauss(u2 - 0.33, 0.17) * front;           // calf
    d += (0.006 + 0.006 * this.mu) * gauss(u1 - 0.45, 0.25) * rear;            // quadriceps
    d += 0.007 * gauss(v - j, 0.045) * smoothHalf(Math.abs(sa));               // knee width
    d += 0.004 * gauss(u2 - 0.04, 0.06) * rear;
    return o.copy(c).addScaledVector(n, ca * (k[0] + d) + k[2]).addScaledVector(b, sa * (k[1] + d) + k[3]);
  }
  skin(v: number, w: Weights, a: number) {
    const r = this.rootS, j = this.jointS;
    const dj = (v - j) * this.len, dr = (v - r) * this.len;
    if (this.kind === 'arm') {
      // clavicle -> half-rotation helper -> upper arm
      // The underside blends over a longer stretch than the top of the deltoid.
      const under = sm(0.3, -0.8, Math.cos(a));
      const e = 0.25 + 0.75 * sm(-0.05, lerp(0.06, 0.1, under), dr), h = 1 - 2 * Math.abs(e - 0.5);
      const root = 1 - e - h * 0.42;
      w.add('chest', root * 0.3).add('clavicleR', root * 0.7).add('shoulderHelperR', h * 0.84).add('upperArmR', e - h * 0.42);
      // Weight passes through the half-rotation helpers so joints keep their volume.
      if (dj > -0.06) { const e = sm(-0.05, 0.06, dj), h = 1 - 2 * Math.abs(e - 0.5); w.clear().add('upperArmR', 1 - e - h * 0.4).add('foreArmR', e - h * 0.4).add('elbowHelperR', h * 0.8); }
      w.to('twistR', sm(0.07, this.len - j * this.len, dj));
    } else {
      w.add('hips', 1).to('thighR', sm(-0.06, 0.12, dr)).to('shinR', sm(-0.06, 0.06, dj));
    }
  }
}

function harness(R: Resolved, T: Torso): { patches: Patch[]; shadow: (p: THREE.Vector3) => number } {
  const S = R.suit, out: Patch[] = [];
  const lines: { pts: THREE.Vector3[]; hw: number }[] = [];
  /** Sample a path over the torso: list of [x, y, front]. */
  type K = [number, number, number]; // x, y, front flag
  const make = (keys: K[], width: number, lift: number) => {
    const pts = keys.map(([x, y, f]) => {
      // Keys from 3 up arc over the shoulder; drape() pulls them onto the suit.
      if (Math.abs(f) >= 3) { const ang = f === 3 ? 0 : Math.sign(f) * (Math.abs(f) - 3) * 0.42; return V(x, 0.74 + Math.cos(ang) * 0.11, 0.194 - Math.sin(ang) * 0.13); }
      if (f === 2) return T.at(Math.sign(x) * (Math.PI / 2), y, V(0, 0, 0), 0, 0);
      return T.at(T.thetaForX(x, y, f > 0), y, V(0, 0, 0), 0, 0);
    });
    const sp = new Spine(pts, V(0, 0, -1));
    const fr = [0, 1, 2, 3].map(() => V(0, 0, 0));
    const frames: { c: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3; t: THREE.Vector3 }[] = [];
    const N = 80;
    for (let i = 0; i <= N; i++) {
      sp.at(i / N, fr[0], fr[1], fr[2], fr[3]);
      const c = V(0, 0, 0), n = T.drape(fr[0], c, V(0, 0, 0));
      frames.push({ c, n, b: V(0, 0, 0), t: V(0, 0, 0) });
    }
    const blur = (key: 'c' | 'n' | 't', it: number) => {
      for (let j = 0; j < it; j++) {
        const prev = frames.map((f) => f[key].clone());
        for (let i = 1; i < N; i++) frames[i][key].copy(prev[i]).multiplyScalar(0.5).addScaledVector(prev[i - 1], 0.25).addScaledVector(prev[i + 1], 0.25);
      }
    };
    blur('c', 3); blur('n', 6);
    frames.forEach((f, i) => { f.c.addScaledVector(f.n.normalize(), lift + 0.002); f.t.subVectors(frames[Math.min(N, i + 1)].c, frames[Math.max(0, i - 1)].c).normalize(); });
    blur('t', 3);
    for (const f of frames) { const t = f.t.normalize(); f.b.crossVectors(t, f.n).normalize(); f.n.crossVectors(f.b, t).normalize(); }
    // Each edge follows the suit underneath so flat webbing never floats.
    const cols = [-0.5, 0.5].map((sgn) => frames.map((f) => {
      const q = V(0, 0, 0); T.drape(f.c.clone().addScaledVector(f.b, sgn * width), q, fr[2]);
      return q.sub(f.c).dot(f.n) + lift + 0.002;
    }).map((d) => Math.max(-0.015, Math.min(0.004, d))));
    lines.push({ pts: frames.map((f) => f.c), hw: width / 2 });
    // Raised webbing with bevelled edges; the buckle stands proud.
    const prof = [[-0.5, -0.012], [-0.52, 0.005], [-0.45, 0.01], [0.45, 0.01], [0.52, 0.005], [0.5, -0.012]];
    const buckle = (v: number) => sm(0.03, 0.022, Math.abs(v - 0.2) * sp.len) + sm(0.016, 0.009, Math.abs(v - 0.3) * sp.len);
    out.push({
      name: 'strap' + out.length, nu: 5, nv: 80, fixedU: true, vmap: (v: number) => Math.round(v * N) / N, cls: CLS.cloth, size: [width, sp.len], density: 0.5, keep: 1,
      surf: (u, v, o) => {
        const fi = Math.round(v * N), f = frames[fi], pi = Math.round(u * 5);
        const bk = buckle(v), q = prof[pi];
        return o.copy(f.c).addScaledVector(f.b, q[0] * width * (1 + 0.1 * bk)).addScaledVector(f.n, q[1] + lerp(cols[0][fi], cols[1][fi], q[0] + 0.5) + (q[1] > 0 ? 0.005 * bk : 0));
      },
      skin: (_u, _v, p, w) => torsoSkin(p, w),
      paint: (t) => {
        const c = S.harnessColor; t.r = c[0]; t.g = c[1]; t.b = c[2]; t.rough = 0.72; t.metal = 0; t.ao = t.u < 0.2 || t.u > 0.8 ? 0.55 : 1;
        if (t.ao < 1) shade(t, 0.7);
        t.h = 0.0005 * Math.sin(t.y * 900) + 0.0003 * Math.sin(t.x * 1200);
        setc(t, lum(c) > 0.5 ? mulc(c, 0.5) : mixc(c, [0.7, 0.7, 0.7], 0.5), line(Math.min(t.u - 0.4, 0.6 - t.u) * width * 4.6 - 0.004, 0.0018) * 0.8);
        // Buckle and adjuster.
        const s = t.v * sp.len;
        for (const at of [0.2, 0.3]) {
          const d = Math.abs(s - at * sp.len) - (at === 0.2 ? 0.026 : 0.012);
          if (d < 0.004) { const m = fill(d); setc(t, S.hardware, m, 0.35, 0.9); t.h += m * 0.002; shade(t, 1 - 0.6 * fill(Math.abs(s - at * sp.len) - 0.004)); }
        }
      },
    });
  };
  const over = (x0: number): K[] => { const x = Math.sign(x0) * Math.max(0.118, Math.abs(x0)); return [[x, 0.75, 1], [x, 0, 6], [x, 0, 5], [x, 0, 4], [x, 0, 3], [x, 0, -4], [x, 0, -5], [x, 0, -6], [x, 0.75, -1]]; };
  if (S.harness === 'diagonal') make([[-0.14, 0.5, 2], [-0.09, 0.55, 1], [0.0, 0.63, 1], [0.08, 0.71, 1], ...over(0.105), [0.07, 0.7, -1], [-0.02, 0.61, -1], [-0.1, 0.54, -1], [-0.14, 0.5, 2]], 0.044, 0);
  if (S.harness === 'twin') for (const k of [-1, 1]) make([[k * 0.08, 0.47, 1], [k * 0.085, 0.6, 1], ...over(k * 0.1), [k * 0.06, 0.6, -1], [k * 0.05, 0.48, -1]], 0.042, 0);
  if (S.harness === 'cross') for (const k of [-1, 1]) make([[-k * 0.12, 0.5, 1], [0, 0.62, 1], [k * 0.08, 0.7, 1], ...over(k * 0.105), [k * 0.06, 0.7, -1], [0, 0.62, -1], [-k * 0.12, 0.5, -1]], 0.04, k > 0 ? 0.007 : 0);
  const shadow = (p: THREE.Vector3) => {
    let best = 0;
    for (const l of lines) {
      let d2 = 1e9;
      for (let i = 0; i < l.pts.length; i++) {
        const q = l.pts[i], dy = p.y - q.y;
        if (dy > 0.09 || dy < -0.09) continue;
        // Light from above drops the shadow a little below the strap.
        const dx = p.x - q.x, ey = dy + 0.007, dz = p.z - q.z, e = dx * dx + ey * ey + dz * dz;
        if (e < d2) d2 = e;
      }
      const by = sm(l.hw + 0.022, l.hw - 0.004, Math.sqrt(d2));
      if (by > best) best = by;
    }
    return best;
  };
  return { patches: out, shadow };
}
