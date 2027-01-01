/** Outer gear: cropped leather jacket with a loose hem, and a towel neck roll. */
import * as THREE from 'three';
import type { ExtraBone } from '../../../core/rig';
import { TAU, torsoSkin, type Torso } from './body';
import { CLS, V, gauss, lerp, sm, type Patch, type Texel, type Weights } from './mesh';
import { fbm3, fill, line, lum, mixc, mulc, noise3, panel, sdBox, seam, setc, shade, text, type RGB } from './paint';
import type { Resolved } from './resolve';

const init = (t: Texel, c: RGB, rough: number) => { t.r = c[0]; t.g = c[1]; t.b = c[2]; t.rough = rough; t.metal = 0; t.ao = 1; t.h = 0; };

/** Soft grain and gentle wear for leather. */
export function leather(t: Texel, wear = 0) {
  const n = fbm3(t.p.x * 18, t.p.y * 18, t.p.z * 18), g = noise3(t.p.x * 160, t.p.y * 160, t.p.z * 160);
  shade(t, 0.95 + 0.08 * n - 0.1 * wear);
  t.rough += (n - 0.5) * 0.14 - wear * 0.1;
  t.h += (g - 0.5) * 0.0004;
}

// Hem hinges around the waist. Angles from the front.
const HEM = [['clothHemA', 0.7], ['clothHemB', 1.75], ['clothHemC', Math.PI], ['clothHemD', -1.75], ['clothHemE', -0.7]] as const;
export const JACKET_HEM = 0.575;
const PIVOT = 0.66;
/** Half opening of the jacket front, in radians. */
const opening = (y: number) => lerp(0.012, 0.62, sm(0.665, 0.83, y));

export function makeJacket(R: Resolved, T: Torso, nr: number): { patches: Patch[]; bones: ExtraBone[] } {
  const S = R.suit, col = S.jacket!, trim = S.jacketTrim, thread = mixc(col, trim, 0.6);
  const bones: ExtraBone[] = HEM.map(([name, a]) => { const p = T.at(a, PIVOT, V(0, 0, 0)); return { name, parent: 'chest', pos: [p.x, p.y, p.z] }; });
  const top = 0.848;
  const yOf = (v: number) => (v < 0.1 ? JACKET_HEM : lerp(JACKET_HEM, top, (v - 0.1) / 0.9));
  // u runs from one front edge round the back to the other.
  const thOf = (u: number, y: number) => { const o = opening(y); let a = TAU - o - u * (TAU - 2 * o); if (a > Math.PI) a -= TAU; return a; };
  const crease = (a: number, y: number) => Math.sin(a * 7 + y * 9) * 0.5 + (noise3(Math.sin(a) * 2, y * 14, Math.cos(a) * 2) - 0.5) * 2;

  const skin = (a: number, p: THREE.Vector3, w: Weights) => {
    torsoSkin(p, w);
    const loose = sm(PIVOT + 0.01, JACKET_HEM + 0.01, p.y) * 0.9;
    if (loose <= 0) return;
    w.scale(1 - loose);
    let tot = 0; const ks = HEM.map(([, h]) => { const d = Math.atan2(Math.sin(a - h), Math.cos(a - h)); const k = Math.max(0, 1 - Math.abs(d) / 1.4); tot += k; return k; });
    HEM.forEach(([n], i) => w.add(n, (ks[i] / tot) * loose));
  };

  const patches: Patch[] = [{
    name: 'jacket', nu: 40, nv: 22, cls: CLS.leather, size: [0.85, 0.32], density: 1.35,
    surf: (u, v, o) => {
      const y = yOf(v), a = thOf(u, y);
      let d = 0.011 + 0.012 * sm(PIVOT + 0.04, JACKET_HEM, y) + 0.003 * crease(a, y) * sm(0.8, 0.65, y);
      d *= 1 - 0.6 * sm(0.8, top, y);
      const edge = Math.min(u, 1 - u) * 5.5;
      // Turned front placket.
      d += 0.004 * gauss(edge - 0.06, 0.06) * sm(0.66, 0.75, y);
      const inside = v < 0.1 ? 1 - v / 0.1 : 0;
      T.at(a, y, o, 0, inside ? lerp(d, -0.004, inside) : d);
      // Let the hem hang straight instead of following the waist in.
      if (y < 0.64) { const q = T.at(a, 0.66, V(0, 0, 0), 0, d); o.x = lerp(o.x, q.x, 0.5 * sm(0.64, JACKET_HEM, y)); o.z = lerp(o.z, q.z, 0.4 * sm(0.64, JACKET_HEM, y)); }
      return o;
    },
    skin: (u, v, p, w) => skin(thOf(u, yOf(v)), p, w),
    paint: (t) => {
      init(t, col, 0.46);
      if (t.v < 0.1) { setc(t, mulc(S.base, 0.5), 1, 0.8); t.ao = 0.6; return; }
      const y = t.p.y, a = thOf(t.u, y), front = Math.abs(a) < Math.PI / 2;
      const arc = (front ? Math.abs(a) : Math.PI - Math.abs(a)) * 0.14;
      const edge = (Math.abs(a) - opening(y)) * 0.14; // metres from the front edge
      leather(t);
      seam(t, Math.abs(Math.abs(a) - Math.PI / 2) * 0.14, y, thread);
      seam(t, arc - 0.085 - (y - 0.6) * 0.1, y, thread, 0.004, 0.7);
      // Racing stripe across chest and shoulders, yoke seam.
      if (front) {
        setc(t, S.base, line(y - 0.655 - edge * 0.15, 0.022), 0.42);
        setc(t, trim, line(y - 0.675 - edge * 0.15, 0.005), 0.42);
        // Zip chest pocket on the wearer's left, zip welt pocket lower.
        for (const [py, len] of a < 0 ? [[0.735, 0.03], [0.625, 0.028]] : [[0.625, 0.028]]) {
          const d = sdBox(edge - 0.065, y - py + (edge - 0.065) * 0.2, len, 0.0022, 0.002);
          setc(t, [0.12, 0.11, 0.1], fill(d), 0.6); t.h -= 0.0015 * sm(0.004, 0, d);
          setc(t, S.hardware, fill(sdBox(edge - 0.045, y - py + 0.008, 0.003, 0.008, 0.002)), 0.3, 1);
        }
      } else {
        panel(t, 0.785 - arc * 0.25 - y, arc, S.base, thread, 0.42, 0.0006);
        setc(t, trim, line(0.775 - arc * 0.25 - y, 0.006), 0.42);
        const sx = a > 0 ? arc : -arc;
        const ink = lum(col) > 0.5 ? mulc(S.base, 0.85) : S.print;
        if (R.label) setc(t, ink, fill(text(R.label, sx, y - 0.725, Math.min(0.022, 0.13 / Math.max(3, R.label.length)))));
        setc(t, ink, fill(text(String(R.number), sx, y - 0.66, 0.062, 0.11)));
      }
      // Contrast binding on the hem and fronts, and the zip.
      const bind = y - (JACKET_HEM + 0.018);
      panel(t, bind, arc, trim, null, 0.5, 0.001);
      setc(t, S.hardware, line(edge - 0.004, 0.004), 0.3, 1);
      t.h += 0.001 * fill(edge - 0.014); seam(t, edge - 0.014, y, thread, 0.003, 0.8);
      t.h += crease(a, y) * 0.003 * sm(0.8, 0.62, y);
      shade(t, 1 - 0.06 * sm(0.02, 0, edge));
    },
  }];

  // The front edges turn back to the suit so the leather has thickness.
  for (const side of [1, -1]) patches.push({
    name: 'jedge', nu: 1, nv: 10, cls: CLS.leather, swatch: 'jedge', keep: 1, flip: side > 0, ao: 0.8,
    surf: (u, v, o) => { const y = lerp(0.66, top, v); return T.at(side * opening(y), y, o, 0, lerp(-0.002, 0.012, u)); },
    skin: (_u, _v, p, w) => torsoSkin(p, w),
  });

  // Tall popped collar.
  patches.push({
    name: 'jcollar', nu: 40, nv: 16, noAO: true, ao: 0.95, cls: CLS.leather, size: [0.5, 0.2], density: 1,
    surf: (u, v, o) => {
      const a = lerp(-2.4, 2.4, u), fr = sm(1.2, 2.4, Math.abs(a)); // a = 0 at the back
      const outer = v <= 0.5, k = outer ? v / 0.5 : 1 - (v - 0.5) / 0.5, edgeIn = sm(0, 0.05, Math.min(u, 1 - u));
      // Stands up close round the neck and opens into two pointed tips at the front.
      const h = 0.075 + 0.01 * sm(1.9, 2.4, Math.abs(a));
      const r = nr + lerp(0.03, 0.068, k) + 0.01 * Math.sin(k * Math.PI) + 0.03 * fr * k + (outer ? 0.012 * Math.sqrt(Math.max(0, 1 - k)) * edgeIn : 0) + 0.008 * sm(0.3, 0, k);
      const y = 0.815 - 0.03 * fr * (1 - k) + h * k + 0.01 * (1 - fr);
      return o.set(Math.sin(-a) * r * 1.1, y, 0.188 + Math.cos(a) * r);
    },
    skin: (_u, _v, _p, w) => { w.add('chest', 1); },
    paint: (t) => {
      init(t, col, 0.46); leather(t);
      const k = t.v <= 0.5 ? t.v * 2 : 2 - t.v * 2;
      if (t.v > 0.5) { setc(t, mulc(S.base, 0.8), 1, 0.5); t.ao = 0.6 + 0.4 * k; }
      setc(t, trim, fill((0.86 - k) * 0.1), 0.45);
      seam(t, (k - 0.78) * 0.1, t.x, thread, 0.003, 0.7);
      if (t.v <= 0.5) setc(t, S.base, line((k - 0.58) * 0.1, 0.012), 0.45);
    },
  });
  return { patches, bones };
}

/** Thick terry-cloth roll tucked under the helmet. */
export function makeRoll(R: Resolved, nr: number): Patch {
  const S = R.suit, col = S.collarColor;
  return {
    name: 'roll', nu: 36, nv: 14, wrap: true, cls: [0, 0.6, 0.6, 0], size: [0.7, 0.22], density: 0.9,
    surf: (u, v, o) => {
      const a = u * TAU, b = -1.9 + v * 4.6; // cross-section from underneath, round the outside, over the top
      const c = Math.cos(a); // 1 at the front
      const fr = sm(0.0, 1, c);
      const R0 = nr + 0.045 + 0.008 * (1 - Math.abs(c)), tube = lerp(0.04, 0.034, fr) * (1 + 0.05 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11 + 1));
      const cy = 0.838 - 0.018 * c;
      const lump = 0.0035 * Math.sin(a * 9 + b * 2.5);
      const r = R0 + Math.cos(b) * (tube + lump) * 1.05, y = cy + Math.sin(b) * (tube + lump) * 1.05;
      return o.set(Math.sin(-a) * r * 1.1, y, 0.185 - Math.cos(a) * r * 1.08);
    },
    skin: (_u, _v, p, w) => { w.add('chest', 1).to('neck', sm(0.85, 0.92, p.y) * 0.3); },
    paint: (t) => {
      init(t, col, 0.95);
      const loop = noise3(t.x * 260, t.y * 260, 4), big = fbm3(t.x * 25, t.y * 25, 8);
      const tw = Math.sin(t.x * 86 + t.y * 60);
      t.h = loop * 0.0022 + tw * 0.003;
      shade(t, 0.86 + 0.2 * loop + 0.1 * (big - 0.5));
      t.ao = 0.8 + 0.2 * gauss(t.v - 0.45, 0.5) * (0.6 + 0.4 * sm(-1, 0, tw));
      const fx = Math.min(t.u, 1 - t.u, Math.abs(t.u - 0.5)) * 0.7;
      setc(t, S.base, fill(Math.abs(fx - 0.06) - 0.016), 0.95);
      setc(t, S.trim, line(fx - 0.088, 0.007));
    },
  };
}
