import { Rng, add, anyPerp, clamp01, cross, madd, mix, mul, norm, rotate, sub, type V3 } from '../../../core/build';
import { BANDS, FROND, reach, type FrondCell, type Slot } from '../cells';
import { Target, fbm, noise, resolve, type Frag, type Img, type Shader } from './raster';

const sm = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const put = (o: Frag, c: V3, k = 1) => { o.r = c[0] * k; o.g = c[1] * k; o.b = c[2] * k; };
const vary = (r: Rng, c: V3, v = 0.14, hue = 0.1): V3 => { const k = 1 + r.gauss() * v, h = r.gauss() * hue; return [c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h * 0.6)]; };

const BROWN: V3 = [0.16, 0.1, 0.05], STRAW: V3 = [0.26, 0.2, 0.1], YELLOW: V3 = [0.24, 0.19, 0.03];

interface FrondStyle {
  pitch: number; width: number; col: V3; under?: V3; rachis?: V3 | null;
  jitter: number; curve: number; cluster: number; skip: number; roll: number; underP?: number;
  trun?: number; fork?: number; dry: number; dryP: number; lenVar: number; deep: number; shape: 'lance' | 'linear'; old?: boolean;
}
const STYLES: Record<string, FrondStyle> = {
  royal0: { pitch: 0.056, width: 0.046, col: [0.052, 0.094, 0.03], under: [0.07, 0.105, 0.045], jitter: 0.2, curve: 0.06, cluster: 0.45, skip: 0.06, roll: 0.6, underP: 0.2, dry: 0.08, dryP: 0.2, lenVar: 0.13, deep: 0.2, shape: 'linear' },
  royal1: { pitch: 0.055, width: 0.045, col: [0.056, 0.096, 0.03], under: [0.074, 0.107, 0.045], jitter: 0.22, curve: -0.05, cluster: 0.5, skip: 0.08, roll: 0.7, underP: 0.3, dry: 0.12, dryP: 0.3, lenVar: 0.16, deep: 0.2, shape: 'linear' },
  fox0: { pitch: 0.05, width: 0.05, col: [0.04, 0.08, 0.03], under: [0.058, 0.095, 0.048], jitter: 0.25, curve: 0.06, cluster: 0.7, skip: 0.05, roll: 0.8, underP: 0.35, fork: 0.5, dry: 0.08, dryP: 0.25, lenVar: 0.2, deep: 0.25, shape: 'lance', trun: 0.4 },
  coco0: { pitch: 0.06, width: 0.05, col: [0.08, 0.115, 0.026], rachis: [0.2, 0.18, 0.04], under: [0.1, 0.125, 0.04], jitter: 0.15, curve: 0.05, cluster: 0.15, skip: 0.04, roll: 0.4, underP: 0.12, dry: 0.1, dryP: 0.35, lenVar: 0.08, deep: 0.1, shape: 'linear' },
  coco1: { pitch: 0.062, width: 0.05, col: [0.1, 0.118, 0.026], rachis: [0.2, 0.17, 0.04], under: [0.12, 0.13, 0.04], jitter: 0.25, curve: 0.08, cluster: 0.55, skip: 0.09, roll: 0.6, underP: 0.2, dry: 0.2, dryP: 0.6, lenVar: 0.2, deep: 0.12, shape: 'linear' },
  alex: { pitch: 0.074, width: 0.074, col: [0.045, 0.09, 0.03], rachis: [0.12, 0.15, 0.05], under: [0.13, 0.15, 0.12], jitter: 0.12, curve: 0.05, cluster: 0.1, skip: 0.03, roll: 0.4, underP: 0.1, dry: 0.06, dryP: 0.2, lenVar: 0.07, deep: 0.08, shape: 'lance' },
  silver: { pitch: 0.074, width: 0.072, col: [0.095, 0.122, 0.09], rachis: [0.13, 0.15, 0.07], under: [0.06, 0.1, 0.04], jitter: 0.2, curve: 0.06, cluster: 0.3, skip: 0.05, roll: 0.5, underP: 0.25, dry: 0.06, dryP: 0.25, lenVar: 0.1, deep: 0.08, shape: 'lance' },
  cane: { pitch: 0.058, width: 0.055, col: [0.04, 0.082, 0.03], rachis: [0.11, 0.15, 0.04], under: [0.06, 0.098, 0.048], jitter: 0.12, curve: 0.05, cluster: 0.1, skip: 0.03, roll: 0.35, underP: 0.12, dry: 0.08, dryP: 0.25, lenVar: 0.08, deep: 0.06, shape: 'lance' },
  mac: { pitch: 0.12, width: 0.085, col: [0.05, 0.095, 0.03], rachis: [0.1, 0.14, 0.04], under: [0.07, 0.11, 0.05], jitter: 0.15, curve: 0.03, cluster: 0.2, skip: 0.04, roll: 0.35, underP: 0.15, trun: 1, dry: 0.05, dryP: 0.2, lenVar: 0.08, deep: 0.06, shape: 'linear' },
  old: { pitch: 0.068, width: 0.05, col: [0.15, 0.13, 0.032], rachis: [0.22, 0.16, 0.05], under: [0.13, 0.1, 0.045], jitter: 0.25, curve: 0.08, cluster: 0.5, skip: 0.08, roll: 0.7, underP: 0.3, dry: 0.3, dryP: 0.7, lenVar: 0.18, deep: 0.12, shape: 'linear', old: true },
};
STYLES.fox1 = { ...STYLES.fox0, col: [0.038, 0.078, 0.031], curve: -0.06, pitch: 0.05 };

function frond(t: Target, c: FrondCell) {
  const st = STYLES[c.name], r = new Rng('f' + c.name);
  const W = c.spanM, L = c.lenM, bh = L / BANDS;
  t.bleedLeft = true;
  for (let b = 0; b < BANDS; b++) {
    const y0 = b * bh, y1 = y0 + bh;
    const n = Math.round(bh / st.pitch), pitch = bh / n;
    const drift = r.range(-1, 1);
    let clumpY = 0, clumpA = 0, clumpK = 0;
    for (let i = 0; i < n; i++) {
      if (clumpK <= 0) { clumpK = 2 + r.int(4); clumpA = (i + (clumpK - 1) / 2 + 0.5) * pitch; clumpY = r.range(-1, 1); }
      clumpK--;
      if (i > 0 && i < n - 1 && r.chance(st.skip)) continue;
      const base = y0 + (i + 0.5) * pitch + r.gauss() * pitch * 0.15 * (1 + st.jitter);
      const parts = st.fork && r.chance(st.fork) ? 2 : 1;
      for (let q = 0; q < parts; q++) {
        const maxL = W * reach(c, base / L);
        let len = maxL * (1 - Math.abs(r.gauss()) * st.lenVar * 0.8);
        if (r.chance(0.07)) len *= r.range(0.55, 0.8);
        const hw = (st.width / 2) * r.range(0.85, 1.15) * (parts > 1 ? 0.75 : 1);
        const slope = r.gauss() * st.jitter * pitch * 3 + clumpY * st.cluster * pitch + (parts > 1 ? (q ? 1 : -1) * pitch * 0.8 : 0);
        const curve = (st.curve + r.gauss() * 0.03 + drift * 0.01) * len * 0.6;
        const target = y0 + clumpA - (y0 + (i + 0.5) * pitch);
        const under = r.chance(st.underP ?? 0);
        let col = vary(r, under && st.under ? st.under : st.col, 0.13, 0.1);
        if (st.old) col = mix(col, r.chance(0.5) ? [0.1, 0.12, 0.03] : [0.2, 0.13, 0.04], r.range(0, 0.7));
        const dry = r.chance(st.dryP) ? st.dry * r.range(0.4, 1.8) : 0;
        const seed = r.range(0, 100), z0 = r.range(-1, 1) * st.deep, roll = r.gauss() * st.roll, twist = r.gauss() * st.roll * 0.6;
        const pad = hw * 0.55;
        const cy = (u: number) => {
          let y = base + target * st.cluster * u * u + slope * u * u + curve * (u * u - 0.35 * u) + Math.sin(u * 5 + seed) * pitch * 0.12 * u;
          const lo = y0 + pad, hi = y1 - pad; if (y < lo) y = lo; if (y > hi) y = hi;
          return y;
        };
        const prof = (u: number) => {
          let p: number;
          if (st.shape === 'lance') p = 0.45 + 0.55 * Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5);
          else p = 0.6 + 0.4 * Math.min(1, u * 4);
          const tr = st.trun ?? 0;
          const tip = Math.pow(Math.max(0, 1 - u), st.shape === 'lance' ? 0.7 : 0.55) * (st.shape === 'lance' ? 1.35 : 1.5);
          return Math.min(p, tip + (1 - Math.min(1, tip)) * tr * 0.85);
        };
        const sh: Shader = (u, v, _b, o) => {
          if (st.trun) { const cut = 1 - st.trun! * (0.03 + 0.06 * noise(v * 5 + seed, seed) + 0.05 * (v * 0.5 + 0.5)); if (u > cut) { o.keep = false; return; } }
          const av = Math.abs(v);
          let k = 0.86 + 0.28 * noise(u * 6 + seed, v * 1.5 + seed);
          k *= 0.93 + 0.07 * Math.sin(v * 18 + seed);
          let cc = mix(col, [col[0] * 1.25, col[1] * 1.05, col[2]], u * 0.7);
          if (dry > 0) { const d = sm(1 - dry - 0.12, 1 - dry * 0.5, u + 0.04 * noise(v * 3, seed)); cc = mix(mix(cc, YELLOW, d * 0.7), BROWN, sm(1 - dry * 0.7, 1 - dry * 0.3, u)); }
          const rib = 1 - sm(0.04, 0.2, av);
          cc = mix(cc, st.rachis ?? [col[0] * 1.7, col[1] * 1.4, col[2] * 1.3], rib * 0.45);
          if (av > 0.82) k *= 0.85;
          put(o, cc, k);
          o.tr = (st.old ? 0.45 : c.name === 'silver' ? 0.5 : 0.8) * (1 - rib * 0.6);
          o.ao = 0.75 + 0.25 * sm(0, 0.25, u);
        };
        t.patch(10, 2, (u, v) => {
          const a = roll + twist * u, w = prof(u) * hw * v, keel = -Math.abs(v) * hw * 0.5;
          return [u * len, cy(u) + w * Math.cos(a) * 0.8 + w * 0.2, z0 * (0.3 + u) + w * Math.sin(a) + keel * 0.6];
        }, sh);
      }
    }
  }
  if (st.rachis) {
    const rc = st.rachis;
    t.patch(20, 2, (u, v) => [(v * 0.5 + 0.35) * W * 0.03, u * L, 0.5], (u, v, _b, o) => { put(o, rc, 0.85 + 0.3 * noise(u * 30, v)); o.tr = 0.25; o.dnB = v * 0.5; });
  }
}

// ---------- generic 3D leaf ----------
interface LeafO {
  L: number; W: number; col: V3; under?: V3; rib?: V3; curl?: number; cup?: number; shape?: number; veins?: number;
  round?: boolean; tr?: number; droop?: number; wave?: number; twist?: number; res?: number; dry?: number; seed: number; petiole?: number;
}
function leaf(t: Target, at: V3, dir: V3, nrm: V3, o: LeafO) {
  const d = norm(dir), s = norm(cross(d, nrm)), n = cross(s, d);
  const curl = o.curl ?? -0.12, cup = o.cup ?? 0.18, shp = o.shape ?? 0.65, nv = o.veins ?? 0, sd = o.seed;
  const under = o.under ?? [o.col[0] * 1.4, o.col[1] * 1.25, o.col[2] * 1.6], rib = o.rib ?? [o.col[0] * 2.4, o.col[1] * 1.9, o.col[2] * 2];
  const pet = o.petiole ?? 0.08, res = o.res ?? 8;
  const prof = (u: number) => {
    if (u < pet) return 0.07;
    const x = (u - pet) / (1 - pet), xm = x < shp ? (x / shp) * 0.5 : 0.5 + ((x - shp) / (1 - shp)) * 0.5;
    const p = Math.sin(Math.PI * Math.min(0.999, xm));
    if (o.round && x > shp) { const q = (x - shp) / (1 - shp); return Math.max(0.05, Math.sqrt(Math.max(0, 1 - q * q)) ); }
    return Math.max(0.04, Math.pow(p, 0.8));
  };
  t.patch(res, res > 5 ? 4 : 2, (u, v) => {
    const w = (o.W / 2) * prof(u);
    let p = madd(at, d, u * o.L);
    p = madd(p, s, v * w);
    const wv = (o.wave ?? 0.02) * Math.sin(u * 14 + sd + v) * Math.abs(v);
    p = madd(p, n, curl * o.L * u * u + Math.abs(v) * w * cup + (wv + (o.twist ?? 0) * v * u) * o.L);
    p[1] -= (o.droop ?? 0) * o.L * u * u;
    return p;
  }, (u, v, back, f) => {
    const av = Math.abs(v);
    const c = back ? under : o.col;
    const k = 0.88 + 0.24 * noise(u * 5 + sd, v * 2 + sd * 1.3);
    let vein = 0;
    if (nv) {
      const q = u * nv - av * 1.4 - av * av * 0.8, fr = q - Math.floor(q);
      vein = (1 - sm(0.02, 0.12, Math.min(fr, 1 - fr))) * (1 - av * 0.6);
      f.dnA = Math.sin(fr * Math.PI * 2) * 0.18;
    }
    const rb = 1 - sm(0.015, 0.07, av);
    let cc = mix(c, rib, Math.max(rb * 0.8, vein * 0.4) + (av > 0.93 ? 0.12 : 0));
    if (o.dry) cc = mix(cc, BROWN, sm(1 - o.dry, 1, u + av * 0.05));
    put(f, cc, k);
    f.tr = (o.tr ?? 0.7) * (1 - rb * 0.7);
    f.dnB += Math.sign(v) * rb * 0.3;
  }, true);
}

function stem(t: Target, pts: V3[], r0: number, r1: number, col: V3, tr = 0.1) {
  const n = pts.length - 1;
  t.patch(n, 2, (u, v) => {
    const i = Math.round(u * n), d = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    const s = norm(cross(d, [0, 0, 1])), rr = r0 + (r1 - r0) * u;
    return madd(madd(pts[i], s, v * rr), [0, 0, 1], (1 - Math.abs(v)) * rr);
  }, (u, v, _b, o) => { put(o, col, 0.8 + 0.3 * noise(u * 20, v * 2)); o.tr = tr; });
}

function ball(t: Target, c: V3, r: V3, col: V3, sd: number, egg = false) {
  const sh: Shader = (u, v, _b, o) => { put(o, col, 0.85 + 0.3 * noise(u * 6 + sd, v * 6 + sd)); o.tr = 0.08; o.ao = 0.7 + 0.3 * sm(-1, 0.5, v); };
  const N = 6;
  // hemisphere cap as a grid over the disc
  t.patch(N, N, (u, v) => {
    const a = u * 2 - 1, b = v, q = Math.max(Math.abs(a), Math.abs(b));
    const l = Math.hypot(a, b) || 1, x = (a / l) * q, y = (b / l) * q;
    const e = egg ? 1 - 0.25 * -y : 1;
    return [c[0] + x * r[0] * e, c[1] + y * r[1], c[2] + Math.sqrt(Math.max(0, 1 - q * q)) * r[2]];
  }, sh);
}

// ---------- Ravenala paddle ----------
function paddle(t: Target, k: number, W: number, L: number) {
  const r = new Rng('paddle' + k);
  const bases: V3[] = [[0.048, 0.088, 0.042], [0.052, 0.09, 0.042], [0.064, 0.092, 0.04]], base = bases[k];
  const hwAt = (y: number) => {
    const u = y / L;
    const a = Math.sqrt(clamp01(u / 0.07)) * 0.93 + 0.07;
    const b = u > 0.9 ? Math.sqrt(Math.max(0, 1 - ((u - 0.9) / 0.1) ** 2)) * 0.9 + 0.1 * (1 - u) * 10 : 1;
    return W * 0.49 * a * b * (1 - 0.06 * Math.pow(Math.max(0, u - 0.6) / 0.4, 2));
  };
  const slant = 0.12;
  for (const side of [-1, 1]) {
    // Tears at these heights; an untorn stretch shares one shade so the blade stays seamless.
    const tears: number[] = [];
    const nt = [0, 3, 7][k] + (k ? r.int(2) - 1 : 0);
    for (let i = 0; i < nt; i++) tears.push(r.range(0.25, L * 0.9));
    tears.sort((p, q) => p - q);
    const cuts = [0, ...tears.filter((y, i) => i === 0 || y - tears[i - 1] > 0.12), L + 0.2];
    const col0 = vary(r, base, 0.04, 0.03);
    for (let ci = 0; ci < cuts.length - 1; ci++) {
      const ya = cuts[ci], h = cuts[ci + 1] - ya;
      const gap = k === 2 ? r.range(0.015, 0.05) : r.range(0.008, 0.03), open = k ? r.range(0.3, 1.2) : 0;
      const split = ci === 0 ? 1.2 : r.range(0.25, 0.75);
      let end = 1;
      if (k === 2 && r.chance(0.2)) end = r.range(0.88, 0.96);
      const col = k ? vary(r, col0, 0.03, 0.02) : col0, sd = k ? r.range(0, 50) : side * 10 + 20, tilt = r.gauss() * 0.4 * open, zz = k ? r.range(-0.01, 0.01) : 0;
      const dry = [0.012, 0.025, 0.06][k] * r.range(0.6, 1.4);
      const bend = r.gauss() * 0.012 * open;
      const rows = Math.max(2, Math.ceil(h / 0.06));
      t.patch(14, rows, (u, v) => {
        const f = v * 0.5 + 0.5;
        let yy = ya + f * h;
        const s = sm(split, 1, u);
        yy += (1 - f) * gap * (0.3 + s) * s - f * gap * 0.5 * s;
        yy += bend * u * u + slant * u;
        const hw = Math.max(0.004, hwAt(yy));
        const x = side * u * (end - (end < 0.95 ? 0.04 * Math.abs(v) : 0)) * hw;
        return [x, Math.min(L, yy), zz + tilt * (f - 0.5) * h * 0.5 * u + Math.sin(u * 6 + sd) * 0.01];
      }, (u, v, _b, o) => {
        const yy = ya + (v * 0.5 + 0.5) * h;
        const vein = 0.5 + 0.5 * Math.sin(yy * 420);
        const major = Math.pow(0.5 + 0.5 * Math.sin(yy * 90 + 1), 8);
        let kk = (0.85 + 0.3 * fbm(yy * 3 + sd, u * 2, 0, 0, 3)) * (0.95 + 0.1 * vein) * (1 - major * 0.12);
        let c = mix(col, [col[0] * 1.15, col[1] * 1.05, col[2]], u);
        const edge = Math.max(sm(1 - dry, 1, u + 0.03 * noise(yy * 40, sd)), 0);
        const scorch = k === 2 ? sm(0.58, 0.75, fbm(yy * 2.5 + side * 3, u * 2)) * sm(0.3, 1, u) * 0.7 : 0;
        c = mix(c, [0.17, 0.15, 0.04], Math.min(1, sm(1 - dry * 3, 1, u) * 0.5 + scorch * 0.5));
        c = mix(c, mix(BROWN, STRAW, noise(yy * 20, u * 8) * 0.6), Math.max(edge, scorch * 0.6));
        if (Math.abs(v) > 0.97 && split < 1) kk *= 0.9;
        put(o, c, kk);
        o.tr = 0.75 * (1 - edge);
        o.dnB = (vein - 0.5) * 0.12 + major * 0.25;
        o.ao = 0.8 + 0.2 * sm(0, 0.3, u);
      });
    }
  }
  t.patch(24, 2, (u, v) => [v * 0.016 * (1 - u * 0.8), u * L * 0.95, 0.2], (u, v, _b, o) => {
    put(o, mix([0.12, 0.15, 0.06], [0.1, 0.13, 0.05], u), 0.85 + 0.2 * noise(u * 40, v)); o.tr = 0.2; o.dnB = v * 0.6;
  });
}

// ---------- fan ----------
function fan(t: Target, S: number, cx: number, cy: number) {
  const r = new Rng('fan');
  const n = 56, R = S * 0.445;
  const span = 2.75;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, a = -span + 2 * span * f + r.gauss() * 0.006;
    const len = R * (1 - 0.3 * Math.abs(a / span) ** 2) * r.range(0.93, 1.03);
    const half = span / n;
    const col = vary(r, [0.058, 0.102, 0.032], 0.08, 0.06), sd = r.range(0, 40), split = r.range(0.6, 0.72), dry = r.chance(0.4) ? r.range(0.02, 0.07) : 0.01;
    const curl = r.gauss() * 0.03;
    // gaps between groups of segments
    const grp = Math.floor(i / 7), gshift = (((i % 7) - 3) / 3) * -0.012 * (1 + (grp % 2));
    t.patch(12, 2, (u, v) => {
      const w = (u < split ? 1.12 : 1.12 - Math.pow((u - split) / (1 - split), 1.2) * 0.95) * half * (u > 0.5 ? 1 : 1.2);
      const ang = a + v * w + (curl + gshift * 2) * sm(0.45, 1, u);
      const rr = 0.01 + u * len;
      return [cx + Math.sin(ang) * rr, cy + Math.cos(ang) * rr, -Math.abs(v) * rr * half * 0.7 + (i % 2) * 0.003];
    }, (u, v, _b, o) => {
      const av = Math.abs(v);
      const k = 0.85 + 0.25 * noise(u * 5 + sd, v * 2);
      let c = mix(col, [0.1, 0.14, 0.04], Math.max(0, 1 - u * 5) * 0.7 + (1 - sm(0.05, 0.25, av)) * 0.35);
      if (av > 0.75 && u < split) c = mul(c, 0.8);
      c = mix(c, BROWN, sm(1 - dry, 1 - dry * 0.3, u));
      put(o, c, k); o.tr = 0.65; o.ao = 0.7 + 0.3 * sm(0, 0.4, u);
    });
  }
  stem(t, [[cx, cy - 0.14, 0.1], [cx, cy + 0.03, 0.1]], 0.02, 0.018, [0.16, 0.15, 0.05]);
}

// ---------- frangipani ----------
const FG: V3 = [0.032, 0.07, 0.03];
const fLeaf = (r: Rng, over: Partial<LeafO> = {}): LeafO => {
  const L = r.range(0.27, 0.36);
  let col = vary(r, FG, 0.14, 0.08);
  if (r.chance(0.012)) col = [0.17, 0.15, 0.03];
  return { L, W: L * 0.3, col, under: [0.05, 0.088, 0.045], rib: [0.085, 0.115, 0.06], round: true, shape: 0.62, veins: 16, cup: 0.12, curl: -0.1, tr: 0.55, seed: r.range(0, 90), res: 8, ...over };
};
function flower(t: Target, c: V3, nrm: V3, R: number, r: Rng) {
  const n = norm(nrm), a0 = anyPerp(n), ph = r.range(0, 6);
  for (let i = 0; i < 5; i++) {
    const d = rotate(a0, n, ph + (i / 5) * Math.PI * 2), s = cross(n, d);
    const tint = vary(r, [0.7, 0.68, 0.6], 0.05, 0.02);
    t.patch(6, 3, (u, v) => {
      const w = R * 0.36 * Math.pow(Math.sin(Math.PI * Math.min(0.995, 0.08 + u * 0.915)), 0.45) * Math.min(1, (1 - u) * 7 + 0.2);
      let p = madd(madd(c, d, u * R), s, v * w + u * u * R * 0.2);
      return madd(p, n, u * R * 0.3 + v * R * 0.12 + (i / 5) * 0.002);
    }, (u, v, _b, o) => {
      put(o, mix([0.7, 0.45, 0.04], tint, sm(0.12, 0.5, u + 0.1 * v)), 0.92 + 0.08 * u); o.tr = 0.8; o.ao = 0.7 + 0.3 * sm(0, 0.5, u);
    });
  }
}
let cheapLeaf = false;
function rosette(t: Target, c: V3, ax: V3, r: Rng, n: number, sc = 1, spread = 1) {
  const a0 = anyPerp(ax);
  for (let i = 0; i < n; i++) {
    const f = i / n; // 0 old .. 1 young
    const rad = rotate(a0, ax, i * 2.4 + r.gauss() * 0.15);
    const el = (0.55 - f * 0.9) * -1 + (1 - f) * -0.25 + r.gauss() * 0.15;
    const d = norm(madd(mul(rad, spread), ax, el));
    const o = fLeaf(r, {});
    o.L *= sc * (f > 0.85 ? 0.7 : 1); o.W = o.L * 0.29; if (cheapLeaf) { o.veins = 0; o.rib = mix(o.rib!, o.col, 0.8); o.under = mix(o.under!, o.col, 0.7); }
    if (f > 0.75) o.col = mix(o.col, [0.06, 0.105, 0.035], 0.6);
    const nn = norm(madd(madd(ax, rad, 0.5), r.dir(), 0.3));
    leaf(t, madd(c, ax, (f - 0.6) * 0.12 * sc), d, nn, o);
  }
}
function bloomBunch(t: Target, c: V3, ax: V3, r: Rng, n: number, R: number) {
  const a0 = anyPerp(ax);
  for (let i = 0; i < n; i++) {
    const rad = rotate(a0, ax, i * 2.4), k = Math.sqrt((i + 0.5) / n);
    const nn = norm(madd(ax, rad, k * 1.1));
    const p = madd(madd(c, rad, k * R * 1.9), ax, -k * k * R * 0.9);
    flower(t, p, norm(madd(nn, r.dir(), 0.3)), R * r.range(0.9, 1.1), r);
  }
}
// ---------- bucida ----------
function bucSpray(t: Target, c: V3, d: V3, up: V3, len: number, r: Rng, depth = 0, col: V3 = [0.06, 0.1, 0.03]) {
  const bend = r.dir(), pts: V3[] = [];
  for (let i = 0; i <= 4; i++) pts.push(madd(madd(c, d, (len * i) / 4), bend, (i / 4) ** 2 * len * 0.2));
  stem(t, pts, 0.006 * (2 - depth), 0.003, [0.09, 0.07, 0.05]);
  const s = norm(cross(d, up));
  const nn = depth ? 4 : 8;
  for (let i = 1; i <= nn; i++) {
    const u = i / nn, p = madd(madd(c, d, len * u), bend, u * u * len * 0.2);
    if (!depth && i < nn) for (const sg of [-1, 1]) if (r.chance(0.6)) bucSpray(t, p, norm(madd(madd(d, s, sg * r.range(0.8, 1.6)), r.dir(), 0.3)), up, len * r.range(0.3, 0.5) * (1.2 - u * 0.5), r, 1, col);
    const m = 6 + r.int(5);
    const tc = vary(r, u > 0.8 ? mix(col, [0.1, 0.14, 0.04], 0.5) : col, 0.1, 0.06);
    for (let j = 0; j < m; j++) {
      if (depth && i < 2 && j > 2) break;
      const ld = norm(madd(madd(rotate(d, up, (j / m) * 6.28), up, 0.3), r.dir(), 0.3));
      const L = r.range(0.032, 0.052);
      leaf(t, p, ld, norm(madd(up, r.dir(), 0.4)), { L, W: L * 0.5, col: vary(r, tc, 0.15, 0.1), shape: 0.7, seed: r.range(0, 50), res: 3, petiole: 0.05 });
    }
  }
}

function fillClump(t: Target, s: Slot, r: Rng, kind: 'f' | 'b') {
  const [W, H] = s.sizeM, cy = H * 0.5;
  if (kind === 'f') {
    cheapLeaf = true;
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, q = Math.sqrt((i + 0.3) / 11);
      const c: V3 = [Math.cos(a) * q * (W / 2 - 0.3), cy + Math.sin(a) * q * (H / 2 - 0.3), (1 - q) * 0.4];
      rosette(t, c, norm([c[0] * 0.6, c[1] - cy + 0.3, 1]), r, 13);
      if (i % 3 === 1) bloomBunch(t, add(c, [0, 0.05, 0.25]), [0, 0, 1], r, 8, 0.055);
    }
    cheapLeaf = false;
  } else {
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4;
      const d: V3 = norm([Math.cos(a), Math.sin(a) * 0.8, r.range(-0.2, 0.4)]);
      bucSpray(t, [d[0] * 0.08, cy + r.range(-0.2, 0.2), r.range(-0.3, 0.3)], d, norm([0, 0.6, 1]), r.range(0.35, 0.7) * (Math.abs(d[1]) > 0.6 ? 0.8 : 1.05), r);
    }
  }
}

export function bakeLeafCell(s: Slot): Img {
  const [, , w, h] = s.px, [W, H] = s.sizeM, r = new Rng(s.name);
  if (FROND[s.name]) {
    const t = new Target(w, h, 0, 0, W, H, 2);
    frond(t, FROND[s.name]);
    return resolve(t, 5, 0.05, 0.45, 0.9);
  }
  const t = new Target(w, h, -W / 2, 0, W / 2, H, 2), cy = H * s.pivot[1];
  let ao: [number, number, number] = [6, 0.05, 0.6];
  switch (s.name) {
    case 'paddle0': case 'paddle1': case 'paddle2': paddle(t, +s.name[6], W, H); ao = [4, 0.02, 0.4]; break;
    case 'fan0': fan(t, W, 0, cy); ao = [4, 0.02, 0.4]; break;
    case 'leaf0': case 'leaf1': leaf(t, [0, 0, 0], [0, 1, 0], [0, 0, 1], fLeaf(r, { L: H * 0.98, W: W * 0.94, res: 40, curl: -0.03, veins: 18, col: s.name === 'leaf0' ? [0.032, 0.07, 0.03] : [0.038, 0.076, 0.031], petiole: 0.06 })); break;
    case 'ros0': case 'ros1': rosette(t, [0, cy, 0], [0, 0, 1], r, s.name === 'ros0' ? 24 : 21, 1.15, 1); break;
    case 'side0': {
      stem(t, [[0, 0, 0], [0, 0.16, 0]], 0.028, 0.024, [0.14, 0.13, 0.11]);
      const a0: V3 = [1, 0, 0];
      for (let i = 0; i < 22; i++) {
        const f = i / 22, rad = rotate(a0, [0, 1, 0], i * 2.4);
        const d = norm([rad[0], 0.15 + f * 1.2 + r.gauss() * 0.2, rad[2] * 0.7]);
        const o = fLeaf(r, { droop: 0.12, curl: -0.12 }); o.L *= 1.35; o.W *= 1.35;
        leaf(t, [0, 0.1 + f * 0.1, 0], d, norm([rad[0] * 0.4 + r.gauss() * 0.3, 0.8, rad[2] * 0.6 + 0.4]), o);
      }
      break;
    }
    case 'bloom0': bloomBunch(t, [0, cy, 0], [0, 0, 1], r, 8, 0.047); ao = [6, 0.03, 0.5]; break;
    case 'bloom1': {
      stem(t, [[0, 0, -0.05], [0.005, 0.08, -0.05], [0, 0.15, -0.05]], 0.008, 0.006, [0.09, 0.12, 0.04]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.6, p: V3 = [Math.sin(a) * 0.085, 0.14 + Math.cos(a) * 0.085 + r.range(-0.02, 0.02), (i % 3) * 0.04 - 0.04];
        stem(t, [[0, 0.12, -0.05], p], 0.003, 0.003, [0.09, 0.12, 0.04]);
        flower(t, p, [Math.sin(a), Math.cos(a) * 0.8, r.range(0.5, 1.2)], 0.045, r);
      }
      ao = [6, 0.03, 0.5]; break;
    }
    case 'bract': {
      const x0 = -W / 2, pts: V3[] = [0, 1, 2, 3, 4, 5, 6].map((i) => [x0 + (i / 6) * W * 0.92, 0.08 + Math.sin((i / 6) * 2.2) * 0.06, 0]);
      stem(t, pts, 0.018, 0.008, [0.13, 0.13, 0.05]);
      for (let i = 0; i < 9; i++) {
        const u = 0.2 + i * 0.09, x = x0 + u * W * 0.92, y = 0.08 + Math.sin(u * 2.2) * 0.06;
        leaf(t, [x, y, (i % 2) * 0.02], [1, 0.9 + r.gauss() * 0.15, 0], [0, -0.5, 1], { L: 0.2 * (1.1 - u * 0.5), W: 0.05, col: vary(r, [0.13, 0.16, 0.05]), under: [0.13, 0.16, 0.05], shape: 0.35, curl: 0.15, cup: 0.8, petiole: 0.01, seed: i, tr: 0.3 });
        for (let j = 0; j < 2; j++) leaf(t, [x + 0.06, y + 0.05, 0.05], [0.6 + j * 0.5, 1, 0], [0, 0, 1], { L: 0.1, W: 0.018, col: [0.42, 0.42, 0.32], petiole: 0.01, seed: j, res: 4, shape: 0.4 });
      }
      break;
    }
    case 'nuts': {
      for (let i = 0; i < 9; i++) {
        const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = row === 0 ? i - 1.5 : row === 1 ? i - 5 : i - 7.6;
        const c: V3 = [k * 0.19 + r.range(-0.02, 0.02), 0.42 - row * 0.14, r.range(0, 0.15) - row * 0.05];
        ball(t, c, [0.11, 0.125, 0.11], vary(r, [0.17, 0.17, 0.04], 0.15, 0.15), i * 7, true);
      }
      ao = [10, 0.08, 0.7]; break;
    }
    case 'spike': {
      const top: V3 = [0, H, 0];
      stem(t, [top, [0, H - 0.25, 0]], 0.03, 0.02, [0.2, 0.2, 0.08]);
      for (let i = 0; i < 46; i++) {
        const a = r.range(-1, 1), L = r.range(0.5, 0.8), z = r.range(-0.2, 0.2);
        const y0 = H - r.range(0.05, 0.25), pts: V3[] = [];
        for (let j = 0; j <= 5; j++) { const u = j / 5; pts.push([a * 0.33 * Math.sin(u * 1.4) * (L / 0.8), Math.max(0.01, y0 - u * L + 0.08 * Math.sin(u * 3)), z * u]); }
        stem(t, pts, 0.009, 0.007, vary(r, [0.2, 0.18, 0.1], 0.15, 0.08), 0.3);
      }
      ao = [8, 0.08, 0.7]; break;
    }
    case 'buc0': for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28 + r.gauss() * 0.25; bucSpray(t, [r.range(-0.04, 0.04), cy, r.range(-0.1, 0.1)], norm([Math.cos(a), Math.sin(a) + 0.1, 0]), [0, 0, 1], r.range(0.24, 0.4), r); } ao = [5, 0.06, 0.6]; break;
    case 'buc1': for (let i = 0; i < 14; i++) { const a = (i / 13 - 0.5) * 3.0; bucSpray(t, [0, cy + 0.25, r.range(-0.2, 0.2)], norm([Math.sin(a), Math.cos(a) * 0.8 + 0.1, r.range(-0.4, 0.4)]), norm([0, 1, 0.6]), r.range(0.36, 0.46), r); } stem(t, [[0, 0, 0], [0.02, cy + 0.27, 0]], 0.012, 0.008, [0.09, 0.07, 0.05]); break;
    case 'lod-cluster0': fillClump(t, s, r, 'f'); ao = [8, 0.15, 0.6]; break;
    case 'lod-cluster1': fillClump(t, s, r, 'b'); fillClump(t, s, r, 'b'); ao = [8, 0.15, 0.6]; break;
    case 'dead': {
      ao = [4, 0.05, 0.6];
      for (let i = 0; i < 26; i++) {
        const y = cy + r.gauss() * 0.07, L = W * r.range(0.5, 0.92), dy = r.gauss() * 0.07;
        leaf(t, [-W / 2 - 0.05, cy + (y - cy) * 0.5, r.range(-0.1, 0.1)], [1, dy * 0.6, 0], [0, r.range(-1, 1), 1], { L, W: 0.035, col: vary(r, mix(BROWN, STRAW, r.range(0, 0.6)), 0.15, 0.05), under: [0.15, 0.1, 0.06], rib: [0.18, 0.13, 0.08], shape: 0.3, curl: r.gauss() * 0.05, droop: r.range(-0.05, 0.05), tr: 0.2, seed: i, res: 6 });
      }
      break;
    }
  }
  return resolve(t, ao[0], ao[1], ao[2], 0.85);
}
