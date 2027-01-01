import { FIT } from '../../core/fit';
import type { Builder } from './builder';
import { Geo, box, clamp01, cyl, smooth, defineSurface, isHero, disc, exact, lathe, mix, poly, prism, type P3, type V2 } from './geo';
import { resolveRole, type MaterialRef } from './roles';

export type WheelStyleName = 'classic' | 'five' | 'twin' | 'multi' | 'mesh' | 'disc' | 'steel' | 'offroad';

export interface WheelStyle {
  style?: WheelStyleName;
  /** Tyre radius, front and rear. Keep within ~0.03 of FIT.wheelRadius. */
  radius?: number; rearRadius?: number;
  width?: number; rearWidth?: number;
  /** Rim radius as a share of tyre radius. */
  rim?: number;
  spokes?: number;
  tread?: 'tread' | 'knobby' | 'slick';
  face?: MaterialRef; lip?: MaterialRef; nut?: MaterialRef; caliper?: MaterialRef | false;
  /** Coloured band on the sidewall. */
  band?: MaterialRef;
  /** Distance from centre line to hub (x) and half wheelbase (z). */
  track?: number; rearTrack?: number; frontZ?: number; rearZ?: number;
  /** Raised chevron tread blocks on knobby tyres (LOD 0). */
  lugs?: boolean;
  /** Max road wheel steer in radians. */
  maxSteer?: number;
}

const PRESETS: Record<WheelStyleName, WheelStyle> = {
  classic: { rim: 0.68, spokes: 8, width: 0.23, rearWidth: 0.28, face: { base: 'aluminium', color: '#a9adb2' }, lip: { base: 'aluminium', color: '#a3a6aa', roughness: 0.28 }, nut: 'chrome', caliper: 'gunmetal' },
  five: { rim: 0.7, spokes: 5, width: 0.22, rearWidth: 0.26, face: 'gunmetal', lip: 'chrome', nut: 'steel', caliper: 'caliper' },
  twin: { rim: 0.72, spokes: 5, width: 0.22, rearWidth: 0.26, face: 'aluminium', lip: 'aluminium', nut: 'caliper', caliper: 'caliper' },
  multi: { rim: 0.73, spokes: 12, width: 0.22, rearWidth: 0.26, face: 'gunmetal', lip: 'gunmetal', nut: 'steel', caliper: 'caliper' },
  mesh: { rim: 0.71, spokes: 10, width: 0.2, rearWidth: 0.23, face: { base: 'aluminium', color: '#b89a62' }, lip: 'chrome', nut: 'steel', caliper: 'caliper' },
  disc: { rim: 0.7, width: 0.22, rearWidth: 0.26, tread: 'slick', face: 'carbon', lip: 'gunmetal', nut: 'trimMetal', caliper: false },
  steel: { rim: 0.6, spokes: 6, width: 0.22, rearWidth: 0.24, tread: 'knobby', face: 'secondaryWorn', lip: 'secondaryWorn', nut: 'steel', caliper: false },
  offroad: { rim: 0.56, spokes: 6, width: 0.24, rearWidth: 0.26, tread: 'knobby', face: 'gunmetal', lip: 'steel', nut: 'steel', caliper: 'gunmetal' },
};

export interface WheelDims { r: number; w: number; rim: number; c: P3 }
export function resolveWheels(o: WheelStyle | WheelStyleName = {}) {
  const s0 = typeof o === 'string' ? { style: o } : o;
  const style = s0.style ?? 'five';
  const s = { ...PRESETS[style], ...s0, style };
  const r = s.radius ?? FIT.wheelRadius, rr = s.rearRadius ?? r + 0.008, w = s.width ?? 0.2;
  const tx = s.track ?? FIT.trackWidth / 2, rtx = s.rearTrack ?? tx, fz = s.frontZ ?? -FIT.wheelbase / 2, rz = s.rearZ ?? FIT.wheelbase / 2;
  const d = (x: number, z: number, R: number, W: number): WheelDims => ({ r: R, w: W, rim: R * (s.rim ?? 0.66), c: [x, R, z] });
  return { s, dims: [d(-tx, fz, r, w), d(tx, fz, r, w), d(-rtx, rz, rr, s.rearWidth ?? w), d(rtx, rz, rr, s.rearWidth ?? w)] };
}

export const CORNERS = ['FL', 'FR', 'RL', 'RR'] as const;

/** Spin a lathe so its +Y axis points to +X. */
const X = (g: Geo) => g.rot(0, 0, -Math.PI / 2);

function spoke(a: number, r0: number, r1: number, x0: number, x1: number, w0: number, w1: number, depth: number, twist = 0, lod = 0): Geo {
  // Waisted spoke with a crowned face, flaring into hub and rim.
  const sec: V2[] = lod ? [[-1, 0], [-0.8, 1], [0.8, 1], [1, 0]] : [[-1, 0], [-0.85, 0.75], [-0.35, 1], [0.35, 1], [0.85, 0.75], [1, 0]];
  const g = new Geo(), steps = lod ? 1 : 3;
  const pt = (t: number, q: V2): P3 => {
    const r = mix(r0, r1, t), ang = a + twist * t, w = (mix(w0, w1, t) / 2) * (lod ? 1 : 1.15 - 0.4 * Math.sin(Math.PI * t)), x = mix(x0, x1, smooth(0, 1, t)) + (q[1] - 1) * depth;
    const off = q[0] * w, c = Math.cos(ang), s = Math.sin(ang);
    return [x, r * c - off * s, r * s + off * c];
  };
  for (let k = 0; k < sec.length - 1; k++) {
    const b = g.count;
    for (let i = 0; i <= steps; i++) { g.vertex(pt(i / steps, sec[k]), [1, 0, 0], i * 0.03, k * 0.01); g.vertex(pt(i / steps, sec[k + 1]), [1, 0, 0], i * 0.03, k * 0.01 + 0.01); }
    for (let i = 0; i < steps; i++) g.quad(b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1);
  }
  return g;
}

/** Build one right-hand wheel at the origin. */
function wheelParts(st: Required<Pick<WheelStyle, 'style'>> & WheelStyle, d: WheelDims, lod: number) {
  const out: { m: MaterialRef; g: Geo; hub?: boolean }[] = [];
  const spin = (m: MaterialRef, g: Geo) => out.push({ m, g });
  const fixed = (m: MaterialRef, g: Geo) => out.push({ m, g, hub: true });
  const { w: W, rim } = d, hw = W / 2, radial = 28;
  let R = d.r;
  const face = st.face ?? 'aluminium', lip = st.lip ?? face;
  const open = st.style !== 'disc' && st.style !== 'steel';
  if (lod === 2) {
    const N = 14;
    spin({ base: 'rubber', color: '#262627' }, exact(() => X(lathe([[rim * 0.98, -hw + 0.01], [R, -hw], [R, hw], [rim * 0.98, hw - 0.01]], N))));
    spin(open ? { ...resolveRole(face), pattern: 'rimfar' } : face, exact(() => X(disc(rim, N))).move(hw - 0.012, 0, 0));
    fixed('void', exact(() => X(disc(rim, N))).flip().move(-hw + 0.012, 0, 0));
    return out;
  }
  const lugs = st.lugs && lod === 0 ? 0.012 : 0, R0 = R;
  R -= lugs;
  const side = R - rim, sh = Math.min(0.03, side * 0.4);
  // One continuous carcass profile: tread over the crown, sidewalls either side.
  const xEdge = hw + 0.002, rEdge = R - sh;
  const tr = defineSurface((u, v) => {
    const a = u * Math.PI * 2, t = clamp01(v) * 2 - 1, k = Math.abs(t);
    // Flat crown rolling over a rounded shoulder in the outer part.
    const flat = hw - sh * 0.75, q = clamp01((k - 0.6) / 0.4) * Math.PI / 2;
    const x = Math.sign(t) * (k < 0.6 ? (k / 0.6) * flat : flat + (xEdge - flat) * Math.sin(q));
    const rad = R - 0.003 * Math.min(1, k / 0.6) ** 2 - (sh - 0.003) * (1 - Math.cos(q));
    return [x, rad * Math.cos(a), rad * Math.sin(a)];
  }, { wrapU: true, face: [0, 1, 0], center: [0, 0.5] });
  const tv = lod === 0 && isHero() ? [0, 0.04, 0.08, 0.13, 0.2, 0.35, 0.5, 0.65, 0.8, 0.87, 0.92, 0.96, 1] : lod === 0 ? [0, 0.07, 0.2, 0.5, 0.8, 0.93, 1] : [0, 0.15, 0.85, 1];
  spin(st.tread ?? 'tread', tr.mesh(radial, 6, { vs: tv, uv: (u, v) => [u * Math.PI * 2 * R, (v * 2 - 1) * 1.3] }));
  if (lugs) {
    // Staggered chevron blocks either side of the crown.
    const N = 18, g = new Geo(), base = 0.02;
    for (let i = 0; i < N; i++) for (const k of [-1, 1]) {
      const x0 = k * 0.012, x1 = k * (hw - 0.006), skew = 0.06, L = (R0 * 6.28) / N * 0.48, h = lugs + base;
      const blk = new Geo(), q: P3[] = [[x0, -base, 0], [x1, -base - 0.022, skew], [x1, -base - 0.022, skew + L], [x0, -base, L]];
      const top = q.map(([x, y, z], j): P3 => [x - (j === 1 || j === 2 ? k * 0.012 : 0), y + h + (j === 1 || j === 2 ? 0.008 : 0), z + (j < 2 ? 0.005 : -0.005)]);
      const face = (a: P3, b: P3, c: P3, e: P3, d: P3) => blk.merge(poly([a, b, c, e], d, (p) => [p[2] + i * 0.07, p[0] * 4]));
      face(top[0], top[1], top[2], top[3], [0, 1, 0]);
      face(q[0], q[1], top[1], top[0], [0, 0, -1]); face(q[3], q[2], top[2], top[3], [0, 0, 1]);
      face(q[1], q[2], top[2], top[1], [k, 0, 0]);
      g.merge(blk.move(0, R0 - lugs - 0.003, -L / 2).rot(((i + (k > 0 ? 0.5 : 0)) / N) * Math.PI * 2));
    }
    spin({ base: 'rubber', color: '#2c2c2d', roughness: 0.78 }, g);
  }
  // Sidewalls.
  for (const sg of [1, -1]) {
    const f = defineSurface((u, v) => {
      const a = u * Math.PI * 2, k = clamp01(v), rad = rim - 0.004 + (rEdge - rim + 0.004) * v;
      const x = mix(hw - 0.012, xEdge, k) + 0.008 * Math.sin(Math.PI * k);
      return [sg * x, rad * Math.cos(a), rad * Math.sin(a)];
    }, { wrapU: true, face: [sg, 0, 0], center: [0, 0.5] });
    spin(sg > 0 && lod < 2 ? 'sidewall' : 'rubber', f.mesh(radial, sg > 0 && lod < 2 ? 3 : 1, { uv: (u, v) => [u * Math.PI * 2 * rim * 1.2, v] }));
    if (st.band && sg > 0 && lod < 2) spin(st.band, f.mesh(radial, 1, { v: [0.14, 0.24], lift: 0.0012 }));
  }
  const xf = hw - 0.012, dish = 0.045;
  // Barrel and lip.
  // Dimmed so the lip doesn't smear into a bright ring at speed.
  spin(lip, X(lathe(([[rim - 0.012, xf - 0.03], [rim - 0.006, xf + 0.002], [rim + 0.004, xf + 0.005], [rim + 0.01, xf - 0.004]] as V2[]).reverse(), radial, { crease: 80 })).shade(0.8));
  if (open) {
    spin({ base: 'gunmetal', color: '#2c2e31', roughness: 0.5 }, X(lathe([[rim - 0.012, xf - 0.03], [rim - 0.018, -hw + 0.012]], 18)).shade((p) => 0.45 + 0.4 * Math.max(0, p[0] / hw)));
    spin('void', X(disc(rim - 0.01, 12)).flip().move(-hw + 0.03, 0, 0));
    if (lod > 0) spin('void', X(disc(rim - 0.01, 20)).move(-hw + 0.04, 0, 0));
  } else spin('void', X(disc(rim, 24)).flip().move(-hw + 0.012, 0, 0));
  const hubR = rim * 0.3, n = st.spokes ?? 5, hx = xf - dish - 0.008, ox = xf - 0.014;
  if (st.style === 'disc') {
    spin(face, X(lathe([[rim - 0.008, xf - 0.004], [rim * 0.7, xf - 0.006], [rim * 0.4, xf - 0.02], [hubR, hx - 0.01]], radial)));
  } else if (st.style === 'steel') {
    spin(face, X(lathe([[rim - 0.008, xf - 0.004], [rim * 0.82, xf - 0.03], [rim * 0.7, xf - 0.012], [rim * 0.45, xf - 0.012], [hubR, xf - 0.02]], radial)));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; spin('void', X(exact(() => disc(rim * 0.11, 8))).move(xf - 0.0105, Math.cos(a) * rim * 0.57, Math.sin(a) * rim * 0.57)); }
  } else {
    const g = new Geo();
    const r1 = rim - 0.008;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      switch (st.style) {
        case 'twin': for (const k of [-1, 1]) g.merge(spoke(a + k * 0.2, hubR, r1, hx, ox, 0.016, 0.014, 0.022, -k * 0.04, lod)); break;
        case 'five': g.merge(spoke(a, hubR, r1, hx, ox, 0.04, 0.03, 0.026, 0, lod)); break;
        case 'multi': g.merge(spoke(a, hubR, r1, hx, ox, 0.012, 0.014, 0.02, 0.12, 1)); break;
        case 'mesh': for (const k of [-1, 1]) g.merge(spoke(a, hubR, r1, hx + k * 0.004, ox, 0.013, 0.011, 0.016, k * 0.55, 1)); break;
        case 'offroad': g.merge(spoke(a, hubR, r1, hx - 0.015, ox, 0.036, 0.034, 0.03, 0, lod)); break;
        default: g.merge(spoke(a, hubR, r1, hx, ox - 0.004, 0.022, 0.028, 0.02, 0, lod));
      }
    }
    g.smoothNormals(lod ? 20 : 70);
    spin(face, g);
  }
  const cz = st.style === 'steel' ? xf - 0.018 : st.style === 'offroad' ? hx - 0.013 : hx + 0.002;
  spin(face, X(lathe([[hubR + 0.012, cz - 0.03], [hubR + 0.01, cz - 0.003], [hubR, cz + 0.002], [hubR * 0.62, cz], [hubR * 0.55, cz - 0.012]], 16)));
  spin('castMetal', X(disc(hubR * 0.6, 12)).move(cz - 0.011, 0, 0));
  if (lod === 0) {
    if (st.style === 'five' || st.style === 'multi' || st.style === 'disc' || st.style === 'classic') spin(st.nut ?? 'steel', X(prism(hubR * 0.42, 0.02, 6)).move(cz - 0.012, 0, 0));
    else for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.6; spin(st.nut ?? 'steel', X(prism(0.008, 0.01, 6)).move(cz - 0.002, Math.cos(a) * hubR * 0.7, Math.sin(a) * hubR * 0.7)); }
  }
  if (open && lod === 0) {
    const bx = Math.min(cz - 0.05, 0);
    spin('rotor', X(disc(rim * 0.8, 20, { inner: rim * 0.35 })).move(bx, 0, 0));
    spin('castMetal', X(cyl(rim * 0.38, cz - 0.03 - bx + 0.004, { radial: 12, steps: 1, open: true })).move(bx - 0.004, 0, 0));
    if (st.caliper && lod === 0) fixed(st.caliper, box(0.036, rim * 0.62, 0.05, 0.012, 1).move(bx, 0, rim * 0.7).rot(0.45));
    fixed({ ...resolveRole(face), pattern: 'blur', opacity: 0.72, roughness: 0.4 }, X(disc(rim - 0.01, 16, { rings: 2, dome: (cz - ox) * 0.9 })).move(ox + 0.003, 0, 0));
  }
  return out;
}

/** Add all four wheels on their bones. */
export function buildWheels(b: Builder, w: ReturnType<typeof resolveWheels>) {
  const cache = new Map<string, ReturnType<typeof wheelParts>>();
  w.dims.forEach((d, i) => {
    const key = `${d.r}|${d.w}`;
    let parts = cache.get(key);
    if (!parts) cache.set(key, (parts = wheelParts(w.s, d, b.lod)));
    for (const p of parts) {
      const g = d.c[0] < 0 ? p.g.mirrored() : p.g.clone();
      b.add(p.m, g.move(d.c), { bone: (p.hub ? 'hub' : 'wheel') + CORNERS[i], noAo: true, tag: 'wheels' });
    }
  });
}
