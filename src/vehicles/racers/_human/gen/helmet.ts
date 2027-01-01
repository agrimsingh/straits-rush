/** Full-face motorsport helmet: shell, visor, hardware, vents and spoiler. */
import * as THREE from 'three';
import { TAU } from './body';
import { CLS, V, curve, gauss, lerp, sm, type Cls, type Patch, type Texel } from './mesh';
import { fbm3, fill, hash2, line, lum, mixc, mulc, sdBox, setc, text, type RGB } from './paint';
import type { Resolved } from './resolve';

const BLACK: RGB = [0.07, 0.075, 0.08];
const lin = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** Radius of a softly bevelled polygon at angle `a`, inscribed so flats touch 1. */
function chamfer(a: number) {
  let m = 0;
  for (let i = 0; i < 8; i++) {
    const c = Math.cos(a - (i * TAU) / 8);
    if (c > 0.3) m += Math.pow(c, 14);
  }
  return 1 / (Math.pow(m, 1 / 14) * 1.07);
}
/** Cos-like falloff with a defined shoulder. */
const shoulder = (h: number, knee: number) => { const q = lin(0, 1, h); const round = Math.sqrt(Math.max(0, 1 - q ** 2.4)); const cut = q < knee ? 1 - 0.18 * q : (1 - 0.18 * knee) * Math.pow(Math.max(0, 1 - (q - knee) / (1 - knee)), 0.8); return lerp(round, cut, 0.75); };

class Shell {
  readonly C = V(0, 0.972, 0.16);
  readonly W: number; readonly top: number; readonly bot: number; readonly F: number; readonly Bk: number;
  readonly ang: number; readonly chin: number; readonly sq: number; readonly s: number;
  private shape: string;
  private kf: ReturnType<typeof curve>; private kw: ReturnType<typeof curve>; private kb: ReturnType<typeof curve>;
  private o6 = new Float64Array(2);
  constructor(R: Resolved) {
    const H = R.helmet, s = (this.s = H.scale);
    this.shape = H.shape;
    const k = { angular: [0.98, 1.0, 1.02, 1, 1], classic: [1, 1, 1, 0.85, 0.4], low: [1.16, 0.84, 1.04, 0.9, 0.6], retro: [1.12, 1.06, 0.94, 0.3, 0.0] }[H.shape];
    this.W = 0.123 * s * k[0] * H.width; this.top = 0.138 * s * k[1] * H.height; this.bot = 0.13 * s * k[1] * H.height;
    const L = s * k[2] * H.length;
    this.F = 0.16 * L; this.Bk = 0.148 * L;
    this.chin = k[3] * H.chin; this.ang = H.angularity ?? k[4]; this.sq = lerp(2.05, 2.6, this.ang);
    const c = this.chin, low = H.shape === 'low', retro = H.shape === 'retro';
    if (low) this.C.y -= 0.008;
    if (retro) this.C.y += 0.012;
    // Side-profile scales below the equator, h = depth / bot.
    this.kf = curve([[0, 1], [0.3, 1 + 0.01 * c], [0.5, 1 + 0.08 * c], [0.68, 1 + 0.15 * c], [0.84, 1 + (low ? 0.13 : 0.12) * c - 0.02], [1.1, 1 + (low ? 0.06 : -0.02) * c - 0.06]]);
    this.kw = curve(retro ? [[0, 1], [0.4, 0.96], [0.75, 0.86], [1.05, 0.74]] : low ? [[0, 1], [0.45, 1.02], [0.8, 1.0], [1.05, 0.93]] : [[0, 1], [0.3, 0.985], [0.7, 0.93], [1.05, 0.85]]);
    this.kb = curve(retro ? [[0, 1], [0.35, 0.96], [0.65, 0.86], [1, 0.72]] : [[0, 1], [0.35, 0.95], [0.6, 0.9 + 0.04 * this.ang], [0.9, 0.9 + 0.06 * this.ang]]);
    if (retro) this.kf = curve([[0, 1], [0.35, 1.0 + 0.05 * c], [0.65, 1.0 + 0.12 * c - 0.03], [1.05, 0.9 + 0.1 * c]]);
    if (low) this.kf = curve([[0, 1], [0.35, 1.02], [0.5, 1 + 0.13 * c], [0.8, 1 + 0.15 * c], [1.1, 1 + 0.06 * c]]);
    if (H.shape === 'angular') {
      this.kf = curve([[0, 1], [0.3, 1 + 0.01 * c], [0.45, 1 + 0.08 * c], [0.62, 1 + 0.14 * c], [0.8, 1 + 0.13 * c], [1.15, 1 + 0.04 * c]]);
      this.kw = curve([[0, 1], [0.35, 1.0], [0.6, 0.99], [0.8, 0.91], [1.1, 0.8]]);
      this.kb = curve([[0, 1], [0.4, 0.98], [0.6, 0.97], [0.9, 0.9]]);
    }
  }
  /** Height of the lower rim. */
  rimY(th: number) {
    const c = Math.cos(th);
    if (this.shape === 'retro') return (-0.122 + 0.012 * sm(0.5, -0.8, c)) * this.s;
    if (this.shape === 'low') return (-0.108 + 0.018 * sm(0.3, -0.8, c)) * this.s;
    return (-0.122 + 0.03 * sm(0.3, -0.8, c) - 0.012 * sm(0.5, 1, c) * this.chin) * this.s;
  }
  yAt(th: number, v: number) {
    if (v < 0.4) return lerp(this.rimY(th), 0, v / 0.4);
    return Math.sin(((v - 0.4) / 0.6) * 0.5 * Math.PI) * this.top;
  }
  portTop(th: number) {
    const a = Math.abs(th);
    if (this.shape === 'retro') return (0.05 - 0.012 * a * a) * this.s;
    if (this.shape === 'low') return (0.036 - 0.004 * a) * this.s;
    if (this.shape === 'angular') return (0.04 + 0.008 * lin(0, 0.7, a) - 0.036 * lin(0.8, 1.2, a)) * this.s;
    return (0.042 - 0.01 * sm(0.1, 1.1, a) - 0.025 * sm(0.8, 1.2, a) * this.ang) * this.s; }
  portBot(th: number) {
    const a = Math.abs(th), nose = 0.011;
    if (this.shape === 'retro') return (-0.058 + 0.02 * sm(0.5, 1.25, a) * a) * this.s;
    if (this.shape === 'low') return (-0.03 + 0.006 * gauss(a, 0.3) + 0.03 * sm(0.85, 1.22, a)) * this.s;
    if (this.shape === 'angular') return (-0.05 + 0.016 * (1 - lin(0, 0.22, a)) + 0.02 * lin(0.3, 0.75, a) + 0.035 * lin(0.8, 1.2, a)) * this.s;
    return (-0.046 + nose * gauss(a, 0.2) + 0.012 * sm(0.3, 0.8, a) + 0.04 * sm(0.75, 1.2, a) * (0.6 + 0.5 * this.ang)) * this.s;
  }

  private base(th: number, y: number, o: THREE.Vector3) {
    const c = Math.cos(th), sn = Math.sin(th);
    let kw: number, kf: number, kb: number, lean = 0;
    if (y >= 0) {
      const h = Math.min(1, y / this.top), e = lerp(2.2, 2.7, this.ang);
      kw = Math.pow(Math.max(0, 1 - Math.pow(h, e)), 1 / e);
      kf = Math.pow(Math.max(0, 1 - Math.pow(h, lerp(2.2, 1.9, this.ang))), 1 / 2.3);
      kb = Math.pow(Math.max(0, 1 - Math.pow(h, lerp(2.3, 2.8, this.ang))), 1 / lerp(2.2, 2.5, this.ang));
      lean = 0.012 * this.s * h;
      if (this.shape === 'retro') { kw = kf = kb = Math.sqrt(Math.max(0, 1 - h * h)); lean = 0; }
      if (this.shape === 'low') {
        // Flat crown over sloping shoulders.
        kw = Math.pow(Math.max(0, 1 - Math.pow(h, 3.2)), 1 / 2.2);
        kb = Math.pow(Math.max(0, 1 - Math.pow(h, 3.4)), 1 / 3);
      }
      if (this.shape === 'angular') {
        kw = lerp(kw, shoulder(h, 0.5), this.ang * 0.8);
        kf = lerp(kf, shoulder(h, 0.4), this.ang * 0.7);
        kb = lerp(kb, shoulder(h, 0.55), this.ang * 0.6);
      }
    } else {
      const h = -y / this.bot;
      kw = this.kw(h, this.o6)[0]; kf = this.kf(h, this.o6)[0]; kb = this.kb(h, this.o6)[0];
    }
    // Jaw narrows toward a chiselled chin.
    const jaw = sm(0.0, -0.07 * this.s, y);
    let e = this.sq;
    e = lerp(e, this.shape === 'low' ? 3.1 : lerp(this.sq, 1.75, 0.85), jaw * sm(0, 0.5, c) * Math.min(1, 0.4 + this.ang));
    if (this.shape === 'retro') e = 2;
    const q = 2 / e;
    let ex = Math.sign(sn) * Math.pow(Math.abs(sn), q), ez = Math.sign(c) * Math.pow(Math.abs(c), q);
    if (this.shape === 'angular') {
      const ch = chamfer(th), m2 = 0.85 * this.ang * (0.55 + 0.45 * sm(this.top, this.top * 0.4, y));
      ex = lerp(ex, sn * ch, m2); ez = lerp(ez, c * ch, m2);
      // Pinch the chin bar between two flat cheek planes.
      const pinch = jaw * sm(0.1, 0.8, c) * this.ang;
      ex *= 1 - 0.16 * pinch * sm(0.15, 1, c);
    }
    let x = ex * this.W * kw; const z = -ez * lerp(this.Bk * kb, this.F * kf, sm(-0.3, 0.3, c)) + lean;
    // Broad jaw flares on the low shell.
    if (this.shape === 'low') x += Math.sign(x) * 0.012 * this.s * gauss(y / this.s + 0.065, 0.03) * sm(0.05, 0.1, Math.abs(x) / this.s) * sm(0.12, 0.02, z / this.s);
    return o.set(x, y, z);
  }

  private n0 = V(0, 0, 0); private n1 = V(0, 0, 0); private n2 = V(0, 0, 0); private nn = V(0, 0, 0);
  normal(th: number, y: number, o: THREE.Vector3) {
    const yy = Math.min(y, this.top * 0.995), dy = 0.004;
    this.base(th + 0.03, yy, this.n0); this.base(th, yy + dy, this.n1); this.base(th, yy, this.n2);
    o.crossVectors(this.n1.sub(this.n2), this.n0.sub(this.n2)).normalize();
    if (y > this.top * 0.97) o.lerp(V(0, 1, 0), sm(this.top * 0.97, this.top, y)).normalize();
    return o;
  }

  /** Point in local helmet space, pushed out by `off`. */
  local(th: number, y: number, o: THREE.Vector3, off = 0, raw = false) {
    this.base(th, y, o);
    let d = off;
    if (!raw) {
      const s = this.s, ang = this.ang, a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th))), Y = y / s, X = Math.abs(o.x) / s;
      // Brow lip over the visor.
      if (this.shape !== 'angular') d += (0.0015 + ang * 0.003) * s * gauss(Y - this.portTop(a) / s - 0.026, 0.01) * sm(1.5, 0.9, a);
      // Cheek swage sweeping up toward the back.
      const sy = -0.085 + 0.06 * sm(0.2, 2.4, a);
      d += ang * 0.006 * s * sm(0.03, 0, Math.abs(Y - sy)) * sm(0.15, 0.6, a);
      // Raised crown channel.
      d += ang * (this.shape === 'angular' ? 0.006 : 0.004) * s * sm(0.055, 0.042, X) * sm(0.085, 0.11, Y);
      // Chin keel.
      d += ang * 0.005 * s * gauss(a, 0.25) * gauss(Y + 0.095, 0.03);
      if (this.shape === 'angular') {
        // Crisp brow shelf over the visor.
        const above = Y - (this.portTop(Math.min(a, 1.1)) / s + 0.02);
        d += ang * 0.008 * s * lin(0.0, 0.008, above) * lin(0.045, 0.01, above) * sm(1.6, 1.0, a);
        // Temple facet sweeping back from the visor pivot.
        const ty = -0.03 + 0.05 * lin(1.2, 2.8, a);
        d += ang * 0.006 * s * lin(0.0, 0.008, Y - ty) * lin(0.05, 0.015, Y - ty) * sm(1.4, 1.8, a) * sm(2.7, 2.2, a);
        // Stepped chin shelf and a squared jaw corner.
        d += ang * 0.005 * s * lin(0.0, 0.008, -Y - 0.062) * lin(-0.12, -0.075, Y) * sm(1.3, 0.7, a);
        d += ang * 0.005 * s * gauss(a - 1.5, 0.35) * gauss(Y + 0.075, 0.02);
      }
      const pd = Math.max(y - this.portTop(a), this.portBot(a) - y, (a - 1.2) * 0.13);
      d -= 0.012 * s * sm(0.004, -0.008, pd);
      d *= sm(this.top, this.top * 0.95, y);
    }
    if (d !== 0) o.addScaledVector(this.normal(th, y, this.nn), d);
    return o;
  }
  at(th: number, y: number, o: THREE.Vector3, off = 0) { return this.local(th, y, o, off).add(this.C); }
}

function init(t: Texel, c: RGB, r: number, m = 0) { t.r = c[0]; t.g = c[1]; t.b = c[2]; t.rough = r; t.metal = m; t.ao = 1; t.h = 0; }

function carbon(t: Texel, x: number, y: number) {
  const k = 0.008, i = Math.floor(x / k), j = Math.floor(y / k), on = (((i + j) % 4) + 4) % 4 < 2;
  const f = on ? x / k - i : y / k - j;
  const v = 0.09 + 0.06 * Math.sin(f * Math.PI) + (on ? 0.03 : 0);
  t.r = v; t.g = v; t.b = v * 1.06; t.rough = on ? 0.3 : 0.42; t.metal = 0.3; t.h += 0.00015 * Math.sin(f * Math.PI);
}

export function makeHelmet(R: Resolved): { patches: Patch[]; C: THREE.Vector3 } {
  const H = R.helmet, S = new Shell(R), s = S.s, out: Patch[] = [];
  const gloss = H.matte ? 0.55 : 0.28;
  const shellCls: Cls = H.matte ? [0, 0, 0, 0] : CLS.hard;
  const th = (u: number) => Math.PI - u * TAU;
  const retro = H.shape === 'retro', low = H.shape === 'low';
  // Graphics are laid out for the nominal height and stretched to fit the others.
  const ky = retro || low ? S.top / s / 0.138 : 1;

  out.push({
    name: 'helmet', nu: 64, nv: 36, wrap: true, cls: shellCls, skin: 'head', size: [0.95, 0.36], density: 2.0, noAO: true,
    surf: (u, v, o) => { const a = th(u); return S.at(a, S.yAt(a, v), o); },
    paint: (t) => {
      init(t, H.base, gloss, H.matte ? 0 : H.metallic);
      const a = th(t.u), aa = Math.abs(a), x = t.p.x, y = (t.p.y - S.C.y) / s / ky, z = (t.p.z - S.C.z) / s, lx = Math.abs(x) / s;
      const arc = aa * 0.15;

      switch (H.pattern) {
        case 'waterline': {
          const wy = -0.106 + 0.045 * lin(0.3, 1.9, aa);
          setc(t, H.panel, fill(Math.abs(y - wy) - 0.0055));
          setc(t, H.trim, fill(y - (wy - 0.012)));
          // Dark chin keel.
          if (aa < 0.4) setc(t, H.trim, fill(Math.max(arc - (0.007 + Math.max(0, -0.062 - y) * 0.3), y + 0.062)));
          setc(t, H.panel, line(y - (wy + 0.012), 0.0022));
          // Swept crown flashes.
          const sweep = lx - (0.035 + (z + 0.1) * 0.22);
          const m = fill(Math.max(Math.abs(sweep) - 0.012 * sm(-0.13, 0.05, z) * sm(0.17, 0.0, z), 0.05 - y));
          setc(t, H.panel, m);
          setc(t, H.trim, line(sweep - 0.022, 0.004) * sm(0.06, 0.07, y) * sm(-0.1, -0.08, z));
          break;
        }
        case 'centreStripe': setc(t, H.panel, fill(lx - 0.025)); setc(t, H.trim, line(lx - 0.033, 0.005)); break;
        case 'pinstripes':
          setc(t, H.panel, fill(lx - 0.017));
          setc(t, H.panel, line(lx - 0.027, 0.005)); setc(t, H.trim, line(lx - 0.038, 0.0045));
          setc(t, H.panel, fill(Math.abs(y + 0.098) - 0.006)); setc(t, H.trim, line(y + 0.086, 0.004));
          setc(t, H.panel, fill(Math.abs(y) - 0.006 * sm(1.6, 2.1, aa)) * sm(1.6, 1.75, aa));
          break;
        case 'swoosh': {
          const c = -0.1 + (z + 0.16) * 0.55, w = 0.012 + 0.03 * sm(-0.05, 0.15, z);
          setc(t, H.panel, fill(Math.abs(y - c) - w), -1); setc(t, H.trim, line(y - c - w - 0.01, 0.006));
          setc(t, H.panel, fill(lx - 0.012) * sm(0.05, 0.06, y));
          break;
        }
        case 'chevron':
          for (let i = 0; i < 3; i++) { const c = z + 0.05 - i * 0.05 - Math.abs(y - 0.03) * 0.9; setc(t, i === 1 ? H.trim : H.panel, fill(Math.max(Math.abs(c) - 0.013, -0.075 - y, 0.035 - lx))); }
          if (z > 0.06) setc(t, H.panel, fill(Math.max(Math.abs(y + 0.07 - lx * 0.35) * 0.94 - 0.01, lx - 0.11)));
          break;
        case 'twoTone': { const c = y + 0.03 - z * 0.5; setc(t, H.panel, fill(c)); setc(t, H.trim, line(c - 0.008, 0.007)); break; }
        case 'plain': break;
      }
      // Number on the lower rear and flanks.
      const ink = lum(H.base) > 0.55 ? BLACK : [0.84, 0.84, 0.82] as RGB;
      const rearX = 1.4 * (Math.PI - aa) * 0.15 * (a > 0 ? 1 : -1);
      if (aa > 2.2) {
        const bd = sdBox(rearX, y + 0.01, 0.04, 0.026, 0.008);
        setc(t, H.panel, fill(bd)); setc(t, lum(H.panel) > 0.5 ? BLACK : [0.84, 0.84, 0.82], fill(text(String(R.number), rearX, y + 0.01, 0.032, 0.12)));
        if (H.spoiler !== 'wing') setc(t, ink, fill(text(R.label, rearX, y - 0.04, 0.014)));
      }
      // Recessed intakes.
      const vent = (d: number, rib: number) => {
        if (d > 0.01) return;
        t.h -= 0.004 * sm(0.006, -0.001, d);
        const m = fill(d);
        const slat = sm(0.25, 0.45, Math.abs((rib % 1 + 1) % 1 - 0.5));
        setc(t, mixc(BLACK, [0.2, 0.2, 0.21], slat * 0.6), m, 0.6, 0);
        t.ao *= 1 - 0.5 * m; t.h += slat * m * 0.0015;
        t.ao *= 1 - 0.2 * sm(0.008, 0, d) * (1 - m);
      };
      if (retro) {
        if (H.vents > 0 && aa < 0.6) for (const o of [-0.024, 0, 0.024]) vent(Math.hypot(a * 0.15 - o, y + 0.084) - 0.007, 0.2);
      } else if (H.vents > 0) {
        if (aa < 0.8) vent(sdBox(arc - 0.03, y + 0.08 - (arc - 0.03) * 0.3, 0.016, 0.007, 0.004), arc / 0.007);
        if (aa < 1) vent(sdBox(lx - 0.04, (y - 0.078) - (lx - 0.04) * 0.25, 0.018, 0.006, 0.005), lx / 0.006);
      }
      if (!retro && H.vents > 1 && aa < 1) { vent(sdBox(arc - 0.085, y + 0.07 - (arc - 0.085) * 0.35, 0.014, 0.004, 0.003), arc / 0.007); }
      if (!retro && H.vents > 2 && aa < 1.6) vent(sdBox(lx - 0.085, z + 0.02, 0.006, 0.03, 0.005), z / 0.008);
      if (!retro && H.vents > 0 && aa > 2.2 && y < 0.06) vent(sdBox((Math.PI - aa) * 0.21 - 0.07, y - 0.0, 0.014, 0.02, 0.006), y / 0.007);
      // Gasket around the port.
      const yr = y * ky * s, pd = Math.max(yr - S.portTop(aa), S.portBot(aa) - yr, (aa - 1.2) * 0.13) / s;
      setc(t, BLACK, fill(pd - 0.007), 0.55, 0); t.h += 0.002 * sm(0.009, 0.004, pd) - 0.004 * sm(0, -0.006, pd);
      // Lower trim line and scuffs.
      const rim = (yr - S.rimY(a)) / s;
      setc(t, BLACK, fill(rim - 0.012), 0.6, 0);
      const n = fbm3(x * 30, y * 30, z * 30);
      t.rough += (n - 0.5) * (H.matte ? 0.03 : 0.08);
      if (H.scuffs > 0 && rim < 0.07) {
        // A few short rubber marks low on the shell.
        for (let i = 0; i < 12; i++) {
          const cx = (hash2(i, 3) - 0.5) * 0.9, cy = 0.02 + hash2(i, 5) * 0.03, ln = 0.006 + hash2(i, 7) * 0.014, dx = a * 0.15 - cx;
          if (Math.abs(dx) > ln + 0.005) continue;
          const dy = rim - cy - dx * (hash2(i, 9) - 0.5) * 0.6;
          setc(t, [0.16, 0.16, 0.17], fill(sdBox(dx, dy, ln, 0.0016, 0.0012)) * H.scuffs * 0.75, 0.7, 0);
        }
      }
    },
  });

  // Rubber edge trim and inner liner.
  out.push({
    name: 'rim', nu: 48, nv: 6, wrap: true, cls: CLS.rubber, skin: 'head', swatch: 'rubber', noAO: true,
    surf: (u, v, o) => {
      const a = th(u), y = S.rimY(a);
      const k = v * Math.PI * 1.35, r = 0.011 * s;
      S.at(a, y + 0.012 * s, o, -0.004 * s);
      const ox = Math.sin(a), oz = -Math.cos(a);
      const out_ = Math.cos(k) * r * 0.7, dy = -Math.sin(k) * r * 1.1;
      return o.set(o.x + ox * out_, o.y + dy, o.z + oz * out_);
    }, flip: true,
  });
  out.push({
    name: 'liner', nu: 24, nv: 4, wrap: true, cls: CLS.cloth, skin: 'head', swatch: 'liner', flip: true, noAO: true, ao: 0.8,
    surf: (u, v, o) => {
      const a = th(u), y = S.rimY(a);
      S.at(a, y + 0.015 * s, o, -0.012 * s);
      const k = sm(0, 1, v);
      return o.set(lerp(o.x, Math.sin(a) * 0.05, k), lerp(o.y, S.C.y - 0.1 * s, v) - 0.012 * Math.sin(v * Math.PI), lerp(o.z, 0.175 - Math.cos(a) * 0.055, k));
    },
  });

  // Padded neck curtain hanging inside the rim.
  out.push({
    name: 'curtain', flip: true, nu: 28, nv: 5, wrap: true, cls: CLS.cloth, skin: 'head', swatch: 'liner', noAO: true, ao: 0.9, keep: 1,
    surf: (u, v, o) => {
      const a = th(u), y = S.rimY(a);
      S.at(a, y + 0.02 * s, o, -0.02 * s);
      const ix = Math.sin(a) * 0.074, iz = 0.18 - Math.cos(a) * 0.078;
      const k = 0.2 + 0.5 * v + 0.1 * Math.sin(v * Math.PI);
      return o.set(lerp(o.x, ix, k), o.y - 0.05 * v * s * (0.6 + 0.4 * sm(1, 0, Math.cos(a))), lerp(o.z, iz, k));
    },
  });

  // ---------- visor ----------
  const vEnd = 1.62;
  const pivotY = -0.004 * s;
  const vSpan = (a: number): [number, number] => {
    const aa = Math.abs(a);
    let top = S.portTop(Math.min(aa, 1.1)) + 0.016 * s, bot = S.portBot(Math.min(aa, 1.1)) - 0.008 * s;
    const k = sm(0.85, 1.45, aa);
    top = lerp(top, pivotY + 0.018 * s, k); bot = lerp(bot, pivotY - 0.018 * s, k);
    const cap = sm(vEnd - 0.14, vEnd, aa);
    const mid = (top + bot) / 2, half = (top - bot) / 2 * Math.sqrt(Math.max(0.02, 1 - cap * cap));
    return [mid - half, mid + half];
  };
  const visorTheta = (u: number) => lerp(vEnd, -vEnd, u);
  const visorCol = H.visor;
  out.push({
    name: 'visor', nu: 48, nv: 10, cls: [H.iridescence, 0, 0, 1], skin: 'head', size: [0.5, 0.13], density: 1.2, noAO: true,
    surf: (u, v, o) => {
      const a = visorTheta(u), [b, tp] = vSpan(a), y = lerp(b, tp, v);
      const bulge = (retro ? 0.01 : 0.004) * s * Math.sin(v * Math.PI) * sm(1.4, 0.6, Math.abs(a));
      const r = 0.0065 * s + bulge;
      return S.local(a, y, o, r, true).add(S.C);
    },
    paint: (t) => {
      // Gradient: deeper at the top, lighter at the lower edge like real iridium.
      const g = sm(0.0, 1.0, t.v), edge = sm(0.9, 1.6, Math.abs(visorTheta(t.u)));
      const c = mixc(mulc(visorCol, lerp(1.1, 0.62, g)), [0.08, 0.09, 0.1], edge * 0.8);
      init(t, c, 0.07 + 0.03 * fbm3(t.x * 40, t.y * 40, 2), lerp(0.4, 1, H.mirror) * (1 - edge * 0.5));
      const rim = sm(0.06, 0.02, Math.min(t.v, 1 - t.v));
      setc(t, BLACK, rim * 0.7, 0.2, 0.3);
      if (H.brow) {
        const x = (t.u - 0.5) * 0.5 * s;
        const a = Math.abs(visorTheta(t.u));
        if (a < 0.95) {
          const bd = (0.8 - t.v) * 0.12 + sm(0.75, 0.95, a) * 0.03;
          setc(t, H.panel, fill(bd), 0.3, 0.1);
          if (R.sponsor) setc(t, lum(H.panel) > 0.5 ? BLACK : [0.85, 0.85, 0.85], fill(text(R.sponsor, x, (t.v - 0.885) * 0.12 * s, 0.013 * s, 0.11, 1.3)));
        }
      }
      // Side shield cover over the mechanism.
      const a = Math.abs(visorTheta(t.u));
      setc(t, [0.1, 0.1, 0.11], fill((1.36 - a) * 0.14 - (t.v - 0.5) * 0.01), 0.35, 0.2);
    },
  });

  // Thin rim under the visor edges so it has thickness.
  for (const e of [0, 1]) out.push({
    name: 'visoredge', nu: 48, nv: 1, cls: CLS.rubber, skin: 'head', swatch: 'rubber', noAO: true, keep: 0, flip: e === 1,
    surf: (u, v, o) => { const a = visorTheta(u), sp = vSpan(a); return S.local(a, sp[e], o, lerp(-0.004, 0.0065, v) * s, true).add(S.C); },
  });

  /** Disc-like fitting lying on the shell (right side, mirrored). */
  const fitting = (name: string, a: number, y: number, rx: number, ry: number, h: number, sw: string | ((t: Texel) => void), base = 0, cls: Cls = CLS.rubber, n = 14, keep = 1) => {
    const c = S.local(a, y, V(0, 0, 0), base, true).add(S.C);
    const e1 = S.local(a + 0.05, y, V(0, 0, 0), base, true).add(S.C).sub(c).normalize();
    const e2 = S.local(a, y + 0.01, V(0, 0, 0), base, true).add(S.C).sub(c).normalize();
    const nrm = V(0, 0, 0).crossVectors(e1, e2).normalize(); // e1 backward (+z at side), e2 up => +x
    e2.crossVectors(nrm, e1);
    out.push({
      name, nu: n, nv: 4, wrap: true, mirror: a !== 0, cls, skin: 'head', keep, noAO: true,
      ...(typeof sw === 'string' ? { swatch: sw } : { paint: sw, size: [0.2, 0.05] as [number, number], density: 0.8 }),
      surf: (u, v, o) => {
        const an = u * TAU, prof = v < 0.5 ? [1, lerp(-0.6, 0.6, v * 2)] : v < 0.75 ? [lerp(1, 0.85, (v - 0.5) * 4), lerp(0.6, 1, (v - 0.5) * 4)] : [lerp(0.85, 0, (v - 0.75) * 4), 1 + (v - 0.75) * 0.6];
        return o.copy(c).addScaledVector(e1, Math.cos(an) * rx * s * prof[0]).addScaledVector(e2, Math.sin(an) * ry * s * prof[0]).addScaledVector(nrm, h * s * prof[1]);
      },
    });
  };
  if (H.pods) {
    // Oversized round pivot housings.
    fitting('pod', 1.56, pivotY - 0.012 * s, 0.046, 0.046, 0.02, (t) => {
      init(t, H.base, gloss, H.metallic);
      setc(t, H.trim, fill(Math.abs(t.v - 0.62) * 0.05 - 0.006), 0.35, 0.5);
      setc(t, H.panel, fill((0.8 - t.v) * 0.05), 0.35, 0.1);
    }, -0.004 * s, shellCls, 24, 2);
    fitting('podcap', 1.56, pivotY - 0.012 * s, 0.024, 0.024, 0.01, 'trim', 0.016 * s, CLS.metal, 18);
    fitting('podknob', 1.56, pivotY - 0.012 * s, 0.01, 0.01, 0.004, 'rubber', 0.027 * s, CLS.rubber, 10);
  } else fitting('pivot', 1.5, pivotY, 0.024, 0.021, 0.005, 'plastic', 0, CLS.rubber, 16);
  if (!H.pods) fitting('pivotcap', 1.5, pivotY, 0.01, 0.01, 0.004, 'metal', 0.006 * s, CLS.metal);
  if (!H.pods) fitting('pivotslot', 1.5, pivotY, 0.0045, 0.0045, 0.0015, 'rubber', 0.0105 * s, CLS.rubber, 6);
  if (!H.pods && !retro) fitting('latch', 1.3, -0.012 * s, 0.011, 0.005, 0.005, H.trimAccent, 0.006 * s, CLS.hard, 10);
  // Tear-off post.
  if (!retro) fitting('post', 0.85, -0.015 * s, 0.004, 0.004, 0.005, 'metal', 0.009 * s, CLS.metal, 8);

  // Lock tab at the bottom centre.
  if (!retro) fitting('tab', 0, S.portBot(0) - 0.008 * s, 0.012, 0.006, 0.008, 'plastic', 0.004 * s, CLS.rubber, 8);

  // Raised chin intake bezel and crown scoops.
  if (H.vents > 0 && H.shape !== 'retro') {
    const scoop = (a: number, y0: number, y1: number, wa: number, hgt: number) => out.push({
      name: 'scoop', nu: 8, nv: 6, mirror: true, cls: shellCls, skin: 'head', size: [0.03, 0.05], density: 1, keep: 0, noAO: true,
      surf: (u, v, o) => {
        const aa = a + (0.5 - u) * wa, yy = lerp(y0, y1, v);
        const prof = Math.sin(Math.PI * u) ** 0.6;
        const hh = v < 0.12 ? v / 0.12 : Math.pow(1 - (v - 0.12) / 0.88, 1.2);
        return S.at(aa, yy, o, (hh * prof * hgt - 0.001) * s);
      },
      paint: (t) => { init(t, H.base, gloss, H.matte ? 0 : H.metallic); if (t.v < 0.13) setc(t, BLACK, 1, 0.7, 0); },
    });
    scoop(0.62, 0.088 * s * ky, 0.125 * s * ky, 0.26, 0.006);
  }

  if (H.ridge) {
    // Raised centre intake running over the crown.
    const N = 24, spine: THREE.Vector3[] = [], nrm: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const f = i / N, e = lerp(0.52, Math.PI - 0.55, f), a = e < Math.PI / 2 ? 0 : Math.PI;
      const y = S.top * Math.sin(Math.min(e, Math.PI - e));
      spine.push(S.local(a, Math.min(y, S.top * 0.999), V(0, 0, 0), 0, true));
    }
    spine.forEach((_, i) => { const d = spine[Math.min(N, i + 1)].clone().sub(spine[Math.max(0, i - 1)]).normalize(); nrm.push(V(0, d.z, -d.y)); });
    const P = [[-1, -0.25], [-0.95, 0.55], [-0.7, 1], [0.7, 1], [0.95, 0.55], [1, -0.25]];
    const c = V(0, 0, 0), n = V(0, 0, 0);
    out.push({
      name: 'ridge', nu: 5, nv: 20, fixedU: true, flip: true, cls: shellCls, skin: 'head', size: [0.08, 0.3], density: 1, noAO: true,
      surf: (u, v, o) => {
        const f = v * N, i = Math.min(N - 1, Math.floor(f)), k = f - i, q = P[Math.round(u * 5)];
        c.lerpVectors(spine[i], spine[i + 1], k); n.lerpVectors(nrm[i], nrm[i + 1], k);
        const hgt = (v < 0.06 ? v / 0.06 : 1 - sm(0.7, 1, v)) * 0.026 * s, hw = lerp(0.024, 0.03, Math.sin(v * Math.PI)) * s;
        return o.copy(c).addScaledVector(n, q[1] * hgt - (hgt < 0.002 ? 0.004 : 0)).setX(q[0] * hw).add(S.C);
      },
      paint: (t) => {
        init(t, H.panel, gloss, H.metallic);
        setc(t, H.trim, line(Math.abs(t.u - 0.5) - 0.24, 0.08));
        if (t.v < 0.07 && Math.abs(t.u - 0.5) < 0.42) setc(t, BLACK, 1, 0.7, 0);
        if (t.v > 0.78 && t.v < 0.9 && Math.abs(t.u - 0.5) < 0.12) setc(t, BLACK, 1, 0.7, 0);
      },
    });
  }

  // ---------- spoiler ----------
  if (H.spoiler !== 'none') {
    const col = H.spoilerColor;
    const paint: (t: Texel) => void = (t) => {
      init(t, col, 0.3, 0.1);
      if (H.carbonSpoiler) carbon(t, t.x, t.y);
      setc(t, H.carbonSpoiler ? H.panel : H.trim, fill(Math.abs(t.v - 0.5) * 0.1 - 0.016) );
    };
    if (H.spoiler === 'lip' || H.spoiler === 'split') {
      const split = H.spoiler === 'split';
      out.push({
        name: 'spoiler', nu: 28, nv: 8, cls: shellCls, skin: 'head', size: [0.3, 0.08], density: 1.2, noAO: true, mirror: split,
        surf: (u, v, o) => {
          const a = split ? lerp(1.6, 2.9, u) : lerp(1.75, TAU - 1.75, u);
          const taper = Math.pow(Math.sin(Math.PI * u), 0.7);
          const ext = 0.035 * s * taper * (split ? sm(1.6, 2.8, a) * 1.3 : 1);
          const yA = 0.105 * s * ky, yT = 0.07 * s * ky, yB = 0.0 * s;
          // Upper surface out to the trailing edge, then underside back to the shell.
          const up = S.local(a, yA, V(0, 0, 0), -0.002), tip = S.local(a, yT, V(0, 0, 0), 0.0, true), dn = S.local(a, yB + 0.01, V(0, 0, 0), -0.004);
          const radial = V(tip.x, 0, tip.z).normalize();
          tip.addScaledVector(radial, ext); tip.y += ext * 0.45;
          if (v < 0.5) o.lerpVectors(up, tip, v * 2); else { o.lerpVectors(tip, dn, (v - 0.5) * 2); o.addScaledVector(radial, -0.006 * s * Math.sin((v - 0.5) * TAU)); }
          return o.add(S.C);
        }, paint,
      });
    } else {
      // Wide horizontal blade on two swept end plates.
      const back = S.local(Math.PI, 0.085 * s, V(0, 0, 0), 0, true).z;
      const half = 0.15 * s, chord = 0.07 * s, y0 = S.C.y + 0.1 * s, z0 = S.C.z + back + 0.018 * s;
      const edge: RGB = lum(H.carbonSpoiler ? [0.1, 0.1, 0.1] : col) > 0.55 ? (lum(H.trim) < 0.4 ? H.trim : BLACK) : (lum(H.panel) > 0.55 ? H.panel : lum(H.trim) > 0.55 ? H.trim : [0.84, 0.84, 0.82]);
      out.push({
        name: 'spoiler', nu: 20, nv: 14, cls: shellCls, skin: 'head', size: [0.32, 0.14], density: 1.0, keep: 1, noAO: true,
        surf: (u, v, o) => {
          const x = (u * 2 - 1), ax = Math.abs(x), an = v * TAU;
          // Aerofoil loop: v 0..0.5 over the top front->back, 0.5..1 back underneath.
          const f = 0.5 - 0.5 * Math.cos(an), th2 = Math.sin(an) * 0.008 * s * (1.2 - f * 0.4);
          const zz = (f - 0.5) * chord * (1 - 0.15 * ax);
          return o.set(x * half, y0 + th2 + zz * 0.42, z0 + zz - 0.028 * s * ax * ax);
        },
        paint: (t) => {
          init(t, col, 0.3, 0.1);
          if (H.carbonSpoiler) carbon(t, t.x, t.y);
          const f = 0.5 - 0.5 * Math.cos(t.v * TAU), ax = Math.abs(t.u * 2 - 1);
          setc(t, edge, fill(((t.v < 0.5 ? 0.55 : 0.3) - f) * 0.07), 0.3, 0.05);
          setc(t, edge, fill((0.74 - ax) * 0.15), 0.3, 0.05);
          setc(t, H.base, line((0.7 - ax) * 0.15, 0.007), 0.3, 0.1);
        },
      });
      // End plates anchor the blade into the shell.
      out.push({
        name: 'plate', nu: 16, nv: 4, flip: true, mirror: true, cls: shellCls, skin: 'head', size: [0.1, 0.06], density: 0.8, keep: 1, noAO: true,
        surf: (u, v, o) => {
          const an = u * TAU, cz = z0 - 0.055 * s, cy = y0 - 0.028 * s, ca = Math.cos(an), sa = Math.sin(an);
          const py = cy + Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * 0.036 * s;
          const up = (py - cy) / (0.036 * s); // -1 bottom .. 1 top
          const pz = cz + Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * lerp(0.04, 0.03, (up + 1) / 2) * s + up * 0.03 * s;
          const k = v < 0.25 || v > 0.75 ? 0 : 1, off = (v < 0.5 ? -0.005 : 0.005) * s;
          const fy = lerp(cy, py, k);
          // Plates rake inward to meet the shell.
          return o.set(half + off - Math.max(0, y0 - 0.005 * s - fy) * 0.95, fy, lerp(cz, pz, k));
        }, paint: (t) => init(t, edge, 0.3, 0.05),
      });
      out.push({
        name: 'spoilerfar', nu: 16, nv: 16, cls: shellCls, skin: 'head', swatch: 'accent', onlyFar: true, noAO: true,
        surf: (u, v, o) => { const an = v * TAU; return o.set((u * 2 - 1) * half, y0 + Math.sin(an) * 0.012, z0 - 0.01 - Math.cos(an) * chord * 0.6); },
      });
    }
  }
  return { patches: out, C: S.C };
}
