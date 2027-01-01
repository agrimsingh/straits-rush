import { served } from '../../../crowds/shared/served';
import { M, S, Xf, lerp, mixHex, scaleHex, type G, type V } from './geo';
import type { Site } from './site';

export const GOODS = [0xa8322a, 0xd09a2a, 0x2f5f8a, 0x3f7a4a, 0xd8d0c0, 0x7a3a6a, 0xc8642a, 0x2a2a2e, 0x4a8a8a, 0xc87a8a];
const WOOD = 0x6a4428, DARKWOOD = 0x3e2618, IRON = 0x23262a, STEEL = 0xb8bcc0;

export function lantern(g: G, x: number, y: number, z: number, r: number, hex = 0xd8280e, kind = 0, em = 2.2, tassel = true) {
  const n = r > 0.4 ? 16 : 10;
  const sq = kind === 1 ? 1.25 : kind === 2 ? 0.62 : 0.8;
  const prof: [number, number][] = [];
  const K = g.q < 0.7 ? 4 : 7;
  for (let i = 0; i <= K; i++) {
    const t = i / K, a = (t - 0.5) * 2.5;
    const rr = kind === 1 ? r * (0.72 + 0.1 * Math.sin(t * Math.PI)) : r * Math.cos(a);
    prof.push([rr, Math.sin(a) * r * sq * 1.05]);
  }
  g.m(S.lantern, hex, em, kind === 1 || r > 0.45 ? 1 : 0).lathe(x, y, z, prof, n, { unit: true });
  const top = prof[K][1], cr = prof[K][0] * 1.05;
  g.m(M.bronze, 0xc89a40, 0.5);
  if (g.q > 0.7 || r > 0.4) {
    g.lathe(x, y, z, [[cr, top - 0.02], [cr, top + r * 0.1], [0, top + r * 0.12]], 8);
    g.lathe(x, y, z, [[0, -top - r * 0.1], [cr, -top - r * 0.1], [cr, -top + 0.02]], 8);
  }
  if (tassel) {
    g.m(S.cloth, kind === 2 ? 0xc8200e : mixHex(hex, 0xe0a020, 0.5), 0.35);
    g.lathe(x, y - top - r * 0.1, z, [[r * 0.16, -r * 0.95], [r * 0.07, -r * 0.3], [r * 0.12, -r * 0.22], [0.01, 0]], 5);
  }
}

export function bulb(g: G, p: V, hex = 0xffc070, em = 7, r = 0.045) {
  g.m(S.bulb, hex, em);
  const f = g.f; g.f = new Xf();
  const a: V = [p[0] + r, p[1], p[2]], b: V = [p[0], p[1], p[2] + r], c: V = [p[0] - r, p[1], p[2]], d: V = [p[0], p[1], p[2] - r], t: V = [p[0], p[1] + r, p[2]], u: V = [p[0], p[1] - r * 1.4, p[2]];
  for (const [i, j] of [[a, d], [d, c], [c, b], [b, a]]) { g.triW(i, j, t); g.triW(j, i, u); }
  g.f = f;
}

export function cable(g: G, a: V, b: V, sag: number, n = 8, r = 0.012): (t: number) => V {
  const at = (t: number): V => { const p = lerp(a, b, t); p[1] -= sag * 4 * t * (1 - t); return p; };
  g.flat(0x151515, 0.6).tubeW(Array.from({ length: n + 1 }, (_, i) => at(i / n)), r, 3);
  return at;
}

export function stool(g: G, x: number, z: number, hex = 0xb02a20) {
  g.gloss(hex).lathe(x, 0, z, [[0.19, 0], [0.15, 0.4], [0.16, 0.44], [0, 0.45]], 8, { ao: (t) => 0.6 + 0.4 * t });
}
export function chair(g: G, x: number, z: number, yaw: number, hex = 0x5a3a22, metal = false) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    if (metal) g.metal(hex, 0.4); else g.m(M.timber, hex);
    g.box(0, 0.42, 0, 0.42, 0.04, 0.42, 0);
    for (const sx of [-0.18, 0.18]) { g.rod([sx, 0, 0.18], [sx, 0.42, 0.18], 0.016, 4); g.rod([sx, 0, -0.2], [sx, 0.88, -0.22], 0.016, 4); }
    g.bx(-0.19, 0.66, -0.235, 0.19, 0.86, -0.205);
  });
}
export function table(site: Site, g: G, x: number, z: number, round = true, set = true, later?: (() => void)[]) {
  if (round) {
    g.m(M.marble, 0xd8d2c4).lathe(x, 0.72, z, [[0, 0], [0.42, 0], [0.42, 0.04], [0, 0.04]], 14);
    g.m(M['steel-dark'], 0x2a2a2a).lathe(x, 0, z, [[0.25, 0], [0.05, 0.08], [0.04, 0.72]], 8);
  } else {
    g.m(M.timber, 0x8a5a34).box(x, 0.72, z, 0.8, 0.04, 0.8, 0);
    g.m(M['steel-dark'], IRON); for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) g.box(x + a, 0, z + b, 0.04, 0.72, 0.04);
  }
  const c = g.f.p(x, 0.76, z), laid = set && served.table(c[0], c[1], c[2], 0.42);
  if (set && site.hi) {
    const dishes = [0, 1, 2].map((i) => {
      const a = i * 2.1 + site.rng.r(0, 1);
      return [x + Math.cos(a) * 0.22, z + Math.sin(a) * 0.22, i < 2 ? site.rng.pick([0xb8742a, 0x8a3a1a, 0xd8b060, 0x5a7a2a]) : 0] as const;
    });
    const lay = () => {
      for (const [px, pz, food] of dishes) {
        if (food) { g.gloss(0xe8e4dc).lathe(px, 0.76, pz, [[0.06, 0], [0.12, 0.03]], 8); g.flat(food).cyl(px, 0.775, pz, 0.07, 0.03, 6); }
        else g.gloss(0xe0e0d8).cyl(px, 0.76, pz, 0.04, 0.09, 6);
      }
      g.gloss(0xc02a20).cyl(x, 0.76, z, 0.03, 0.16, 6);
    };
    if (!laid) lay(); else later?.push(lay);
  }
}
/** Table with seats; some seats get diners. */
export function dining(site: Site, g: G, x: number, z: number, o: { inside?: boolean; stools?: boolean; fill?: number; chair?: number } = {}) {
  const r = site.rng;
  const later: (() => void)[] = []; let used = false;
  table(site, g, x, z, o.stools ?? true, true, later);
  const n = o.stools ? 3 : 2, a0 = r.r(0, 3);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + r.r(-0.25, 0.25), rad = r.r(0.62, 0.78), sx = x + Math.sin(a) * rad, sz = z + Math.cos(a) * rad, yaw = a + Math.PI + r.r(-0.35, 0.35);
    if (o.stools) stool(g, sx, sz, o.chair ?? 0xb02a20); else chair(g, sx, sz, yaw, o.chair ?? 0x3a3a3c, o.chair !== undefined);
    if (r.p(o.fill ?? 0.55)) { used = true; site.person(g.f, sx, sz, yaw + r.r(-0.5, 0.5), r.pick(['eat', 'drink', 'sitphone', 'sit', 'eat']), { seat: 0.45, inside: o.inside, style: r.pick(['tourist', 'hawker', 'seniors', 'tourist']) }); }
  }
  // Tables nobody sits at keep their own setting.
  if (!used) for (const lay of later) lay();
  if (!o.inside) site.blob(g.f, x, z, 1.2, 1.2, 0.35);
}

export function plant(site: Site, g: G, x: number, z: number, s = 1, kind = -1) {
  const r = site.rng; if (kind < 0) kind = r.i(3);
  const pot = r.pick([0x9a5a3a, 0x2a4a7a, 0x3a3a3a, 0xc8c0b0, 0x4a6a5a]);
  g.gloss(pot).lathe(x, 0, z, [[0.16 * s, 0], [0.24 * s, 0.3 * s], [0.25 * s, 0.45 * s], [0.22 * s, 0.45 * s], [0.22 * s, 0.4 * s]], 10, { ao: (t) => 0.6 + t * 0.4 });
  g.m(M.soil, 0x3a2a1a).cyl(x, 0.38 * s, z, 0.22 * s, 0.03, 8);
  foliage(site, g, x, 0.4 * s, z, 0.9 * s, kind);
}
/** Leafy shrub: individual folded leaves on a few stems, over a small core of cards. */
export function foliage(site: Site, g: G, x: number, y: number, z: number, s: number, kind = 0) {
  const r = site.rng, tall = kind === 1 ? 1.25 : 0.85, cy = y + s * 0.5 * tall;
  g.img(site.img('leaf', kind === 2 ? 2 : 0), 0, S.leaf, 0xb8c8a8);
  const w = s * 0.36;
  for (let i = 0; i < 2; i++) g.in(g.f.at(x, cy - w, z, i * 1.57 + 0.3), () => g.quad2([-w, 0, 0], [w, 0, 0], [w, w * 2, 0], [-w, w * 2, 0]));
  const n = site.hi ? Math.round(26 * Math.min(1.3, s + 0.3)) : 8;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r.r(0, 0.5), t = (i + 0.5) / n, el = -0.3 + t * 1.7;
    const dx = Math.cos(a) * Math.cos(el), dy = Math.sin(el), dz = Math.sin(a) * Math.cos(el);
    const R0 = s * r.r(0.18, 0.3), L = s * r.r(0.2, 0.3), W = L * 0.42;
    const b: V = [x + dx * R0, cy + dy * R0 * tall * 1.2, z + dz * R0];
    const tip: V = [b[0] + dx * L, b[1] + dy * L - L * 0.35, b[2] + dz * L];
    const m = lerp(b, tip, 0.5), px = -Math.sin(a) * W, pz = Math.cos(a) * W;
    const l: V = [m[0] + px, m[1] - W * 0.3, m[2] + pz], q: V = [m[0] - px, m[1] - W * 0.3, m[2] - pz];
    g.m(S.cloth, mixHex(0x2c4a1c, 0x5a7a2c, r.next() * 0.7 + t * 0.3));
    g.tri(b, l, tip); g.tri(b, tip, q); g.tri(b, tip, l); g.tri(b, q, tip);
  }
}

export function carton(site: Site, g: G, x: number, y: number, z: number, s = 1) {
  g.in(g.f.at(x, y, z, site.rng.r(-0.4, 0.4)), () => g.img(site.img('cardboard', 0)).box(0, 0, 0, 0.5 * s, 0.38 * s, 0.4 * s));
}
export function bin(g: G, x: number, z: number, hex = 0x2a5a3a) {
  g.flat(hex, 0.5).cbox(x, 0.05, z, 0.55, 0.9, 0.6, 0.04, 0.6);
  g.flat(scaleHex(hex, 0.8), 0.5).box(x, 0.95, z, 0.6, 0.06, 0.68, 0);
  g.m(S.rubber, 0x151515); for (const s of [-0.25, 0.25]) g.in(g.f.roll(x + s, 0.1, z - 0.25, Math.PI / 2), () => g.cyl(0, -0.03, 0, 0.1, 0.06, 8));
}
export function aframe(site: Site, g: G, x: number, z: number, yaw = 0, i = 3) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    for (const s of [0, Math.PI]) g.in(g.f.at(0, 0, 0, s).tilt(0, 0, 0.22, -0.2), () => {
      g.m(M.timber, WOOD).bx(-0.32, 0, -0.03, 0.32, 1.0, 0);
      g.img(site.img('menu', i), i < 3 ? 0.5 : 0.15).panel(-0.28, 0.14, 0.28, 0.96, 0.005);
    });
  });
  site.blob(g.f, x, z, 0.6, 0.5, 0.35);
}

/** Rack of hanging clothes along local x. */
export function rack(site: Site, g: G, x: number, z: number, w = 1.4, yaw = 0) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.metal(STEEL, 0.3);
    for (const s of [-w / 2, w / 2]) { g.rod([s, 0, 0], [s, 1.6, 0], 0.015, 4); g.rod([s, 0.03, -0.25], [s, 0.03, 0.25], 0.015, 4); }
    g.rod([-w / 2, 1.6, 0], [w / 2, 1.6, 0], 0.015, 4);
    const n = Math.floor(w / (site.hi ? 0.11 : 0.25)); let k = site.rng.i(8);
    for (let i = 0; i < n; i++) {
      if (i % 4 === 0) k = site.rng.i(8);
      const px = -w / 2 + 0.08 + (i / n) * (w - 0.1), L = 0.65 + ((k * 7) % 4) * 0.15;
      g.in(g.f.at(px, 1.55, 0, Math.PI / 2 + site.rng.r(-0.5, 0.5)), () => g.img(site.img('garment', k)).quad2([-0.22, -L, 0], [0.22, -L, 0], [0.24, 0, 0], [-0.24, 0, 0]));
    }
  });
}
/** Spinner of postcards and trinkets. */
export function spinner(site: Site, g: G, x: number, z: number) {
  g.metal(0xdddddd).rod([x, 0, z], [x, 1.8, z], 0.02, 4); g.cyl(x, 0, z, 0.2, 0.03, 8);
  for (let i = 0; i < 4; i++) g.in(g.f.at(x, 0, z, i * Math.PI / 2 + 0.4), () => {
    g.img(site.img('goods', 3)).panel(-0.2, 0.5, 0.2, 1.7, 0.2);
  });
}

/** Shelving against a wall, facing +z, width w. */
export function shelf(site: Site, g: G, x: number, z: number, w: number, h = 2.1, kind = -1, yaw = 0) {
  const r = site.rng; if (kind < 0) kind = r.i(8);
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.m(M.timber, DARKWOOD).bx(-w / 2, 0, -0.02, w / 2, h, 0.02, 32 | 8);
    for (const s of [-w / 2, w / 2]) g.bx(s - 0.03, 0, 0, s + 0.03, h, 0.4, 32);
    const rows = Math.floor(h / 0.42);
    for (let i = 0; i < rows; i++) {
      const y = 0.1 + i * 0.42;
      g.m(M.timber, WOOD).bx(-w / 2, y, 0, w / 2, y + 0.03, 0.38, 32);
      if (site.hi && g.q > 0.7 && kind !== 6) {
        let px = -w / 2 + 0.06;
        while (px < w / 2 - 0.15) {
          const c = r.pick(GOODS), iw = r.r(0.08, 0.18), ih = r.r(0.16, 0.32), n = 2 + r.i(4), round = r.p(0.3);
          for (let j = 0; j < n && px + iw < w / 2 - 0.04; j++, px += iw + 0.01) {
            if (round) g.gloss(c).cyl(px + iw / 2, y + 0.03, 0.25, iw / 2, ih, 6);
            else { g.flat(c, 0.5).bx(px, y + 0.03, 0.12, px + iw, y + 0.03 + ih, 0.32, 8 | 32, 0.7); g.flat(0xe8e0d0, 0.5).panel(px + iw * 0.2, y + 0.1, px + iw * 0.8, y + 0.1 + ih * 0.3, 0.322); }
          }
          px += 0.03;
        }
      } else for (let px = -w / 2 + 0.03; px < w / 2 - 0.1; px += 1.3) g.img(site.img('goods', kind + i)).panel(px, y + 0.03, Math.min(px + 1.3, w / 2 - 0.03), y + 0.36, 0.28);
    }
  });
}

/** Stepped display table heaped with goods. */
export function display(site: Site, g: G, x: number, z: number, w = 1.6, kind = -1) {
  const r = site.rng; if (kind < 0) kind = r.i(4);
  g.m(S.cloth, r.pick([0x8a1c18, 0x1f3a6a, 0x2a2a2a, 0x6a4a2a])).box(x, 0, z, w, 0.75, 0.7, 8, 0.6);
  g.m(M.timber, WOOD).box(x, 0.75, z - 0.18, w - 0.1, 0.25, 0.3);
  const step = site.hi ? 0.16 : 0.35;
  for (let row = 0; row < 2; row++) for (let px = x - w / 2 + 0.12; px < x + w / 2 - 0.08; px += step) {
    const y = 0.75 + row * 0.25, pz = z + 0.18 - row * 0.36;
    if (kind === 0) { g.gloss(r.pick([0xd8a020, 0xc83a1a, 0x6a9a2a, 0xe07a1a, 0x7a1a3a])).ball(px, y + 0.07, pz + r.r(-0.05, 0.05), 0.075, 6); if (site.hi) g.ball(px + 0.05, y + 0.16, pz - 0.04, 0.07, 6); }
    else if (kind === 1) { const c = r.pick(GOODS); for (let i = 0; i < 3; i++) g.m(S.cloth, scaleHex(c, 0.85 + i * 0.1)).box(px, y + i * 0.06, pz, 0.15, 0.055, 0.26); }
    else if (kind === 2) g.gloss(r.pick([0xe8e8e0, 0x2a4a8a, 0x8aa898, 0xa82a20])).lathe(px, y, pz, [[0.04, 0], [0.07, 0.1], [0.04, 0.2], [0.05, 0.24]], 7);
    else g.flat(r.pick([0xb3202a, 0xd8a020, 0xe8d8b0]), 0.4).box(px, y, pz, 0.14, r.r(0.12, 0.3), 0.2);
  }
}

export function parasol(g: G, x: number, z: number, hex: number, r = 1.3, h = 2.5) {
  g.m(M.timber, WOOD).rod([x, 0, z], [x, h, z], 0.025, 5);
  g.m(S.cloth, hex).lathe(x, h - 0.45, z, [[r, 0], [r * 0.5, 0.28], [0, 0.5]], 8, { flat: true });
  g.lathe(x, h - 0.45, z, [[0, 0.49], [r * 0.5, 0.27], [r, -0.01]], 8, { flat: true });
  g.lathe(x, h - 0.6, z, [[r, 0], [r, 0.15]], 8, { flat: true });
}

/** Retractable canvas awning projecting `d` from the wall at height y. */
export function awning(site: Site, g: G, x0: number, x1: number, y: number, z: number, d: number, hex: number, striped: boolean) {
  const drop = d * 0.38, w = x1 - x0;
  g.m(striped ? S.stripe : S.cloth, hex, 0.06);
  const nu = site.hi ? Math.max(2, Math.round(w / 0.8)) : 1;
  g.grid(nu, 2, (u, v) => [x0 + u * w, y - drop * (1 - v) - Math.sin(v * Math.PI) * 0.05 - Math.sin(u * Math.PI * nu) ** 2 * 0.02, z + d * (1 - v)], w, d, true);
  g.quad2([x0, y - drop - 0.25, z + d], [x1, y - drop - 0.25, z + d], [x1, y - drop, z + d], [x0, y - drop, z + d]);
  g.metal(0x8a8a88, 0.5);
  g.rod([x0, y - drop, z + d], [x1, y - drop, z + d], 0.02, 4);
  for (const px of [x0 + 0.1, x1 - 0.1]) g.rod([px, y - drop - 0.5, z], [px, y - drop, z + d], 0.015, 4);
  g.box((x0 + x1) / 2, y - 0.05, z + 0.06, w, 0.12, 0.12, 32);
}

export function pendant(g: G, x: number, y: number, z: number, top: number, hex = 0xffc888) {
  g.flat(0x111111).rod([x, y + 0.15, z], [x, top, z], 0.008, 3);
  g.metal(0x2a3a30, 0.4).lathe(x, y, z, [[0.2, 0], [0.12, 0.12], [0.03, 0.18]], 10);
  g.glow(hex, 6).lathe(x, y, z, [[0, 0.02], [0.18, 0.01]], 10);
}

export function bollard(g: G, x: number, z: number) {
  g.gloss(0xd8a818).cyl(x, 0, z, 0.11, 0.9, 10);
  g.gloss(0x1a1a1a).cyl(x, 0.35, z, 0.113, 0.2, 10, 0.113, false);
  g.cyl(x, 0.9, z, 0.11, 0.03, 10, 0.08);
}

export function scooter(site: Site, g: G, x: number, z: number, yaw: number) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    const c = site.rng.pick([0xb02a20, 0xe0e0e0, 0x2a2a2a, 0x3a6a9a]);
    for (const s of [-0.6, 0.6]) g.in(g.f.tilt(s, 0.25, 0, Math.PI / 2), () => g.m(S.rubber, 0x151515).lathe(0, -0.06, 0, [[0.1, 0], [0.25, 0.02], [0.25, 0.1], [0.1, 0.12], [0, 0.12]], 12));
    g.gloss(c).cbox(-0.35, 0.35, 0, 0.8, 0.38, 0.36, 0.1); g.box(0.15, 0.28, 0, 0.6, 0.1, 0.34, 0);
    g.bar([0.45, 0.35, 0], [0.55, 1.0, 0], 0.36, 0.14);
    g.flat(0x1a1a1a, 0.6).cbox(-0.35, 0.73, 0, 0.7, 0.1, 0.3, 0.04);
    g.metal(0x444444).rod([0.55, 1.05, -0.35], [0.55, 1.05, 0.35], 0.02, 4);
    g.flat(site.rng.pick([0x1a9a4a, 0xd02a6a, 0xe87a1a]), 0.5).cbox(-0.75, 0.85, 0, 0.45, 0.42, 0.45, 0.04);
  });
  site.blob(g.f, x, z, 1.4, 0.8, 0.4);
}

/** Roll-up banner on a weighted foot. */
export function banner(site: Site, g: G, x: number, z: number, yaw: number, i: number) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.metal(0x9a9a9a).box(0, 0, 0, 0.9, 0.08, 0.25);
    g.flat(0x8a8a8a).bx(-0.42, 0.08, -0.01, 0.42, 1.85, 0, 16);
    g.img(site.img('hoard', i), 0.25).panel(-0.42, 0.1, 0.42, 1.85, 0.005);
  });
}

/** Timber host stand with a sloped menu. */
export function lectern(site: Site, g: G, x: number, z: number, yaw: number, i: number) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.m(M.timber, 0x9a6430).box(0, 0, 0, 0.4, 1.05, 0.3, 8, 0.7);
    g.in(g.f.tilt(0, 1.1, 0, -1.1), () => { g.m(M.timber, 0x7a4a24).bx(-0.3, -0.22, -0.04, 0.3, 0.22, 0); g.img(site.img('menu', i), 0.3).panel(-0.26, -0.19, 0.26, 0.19, 0.005); });
  });
}

/** Bronze lamp column with a black lantern, as on Smith and Sago Streets. */
export function streetLamp(site: Site, g: G, h = 4.6, twin = false) {
  g.metal(0x7a6448, 0.5).cyl(0, 0, 0, 0.07, h, 8, 0.055);
  for (const sd of twin ? [-1, 1] : [1]) {
    const z = sd * 0.45;
    g.m(M['steel-dark'], 0x1a1a1a).rod([0, h - 0.1, 0], [0, h - 0.1, z], 0.02, 4);
    g.lathe(0, h - 0.35, z, [[0.2, 0], [0.03, 0.2]], 6, { flat: true });
    g.glow(0xffd8a8, 7).lathe(0, h - 0.75, z, [[0.09, 0], [0.17, 0.4]], 6, { flat: true });
  }
  site.lamp(g.f.p(0, h - 0.8, 0.5), 0xffdcb8, 16, 11);
}

/** Galvanised road light with a white LED head reaching over the carriageway. */
export function roadLight(site: Site, g: G, h = 9) {
  g.metal(0x9a9ea2, 0.5).cyl(0, -0.2, 0, 0.11, h + 0.2, 8, 0.07);
  g.tube([[0, h - 0.3, 0], [0, h + 0.1, 0.5], [0, h + 0.2, 2.0]], 0.05, 5);
  g.flat(0x8a8e92).box(0, h + 0.12, 2.3, 0.3, 0.1, 0.8, 0);
  g.glow(0xfff8f0, 20).bx(-0.18, h - 0.02, 1.9, 0.18, h + 0.12, 2.7, 4);
  site.lamp(g.f.p(0, h - 4, 4.5), 0xfff4e8, 55, 16);
}

export function steelBollard(g: G, x: number, z: number) { g.metal(0x8a8c8e, 0.4).cyl(x, 0, z, 0.06, 0.85, 8); }

/** Souvenir kiosk under a grey sheet roof, the kind lining Sago and Trengganu Streets. */
export function kiosk(site: Site, g: G, idx: number) {
  const r = site.rng, W = 1.3, D = 0.8, H = 2.3;
  g.metal(0x8a8c8e, 0.5);
  for (const sx of [-W, W]) for (const sz of [-D, D]) g.rod([sx, 0, sz], [sx, H + (sz < 0 ? 0.3 : 0), sz], 0.025, 5);
  g.m(M.corrugated, 0x8a8e90).quad2([-W - 0.1, H, D + 0.3], [W + 0.1, H, D + 0.3], [W + 0.1, H + 0.35, -D - 0.1], [-W - 0.1, H + 0.35, -D - 0.1]);
  g.m(S.cloth, 0xd8d6d0).quad2([-W, H - 0.22, D + 0.3], [W, H - 0.22, D + 0.3], [W, H, D + 0.3], [-W, H, D + 0.3]);
  g.flat(0x9a9c9c, 0.7).bx(-W, 0, -D - 0.04, W, H + 0.3, -D, 8);
  g.img(site.img('cards', 0), 0.15).panel(-W + 0.1, 0.9, -0.1, 2.2, -D + 0.01);
  if (idx % 2) rack(site, g, 0.65, -0.4, 1.1); else g.img(site.img('cards', 0), 0.15).panel(0.1, 0.9, W - 0.1, 2.2, -D + 0.01);
  display(site, g, 0, 0.45, 2.3, idx % 2 ? 1 : 3);
  g.in(g.f.at(-W - 0.02, 0, 0.1, -Math.PI / 2), () => g.img(site.img('cards', 0), 0.15).quad2([-0.5, 0.7, 0], [0.5, 0.7, 0], [0.5, 2.0, 0], [-0.5, 2.0, 0]));
  g.glow(0xfff0e0, 6).bx(-0.6, H - 0.02, 0.2, 0.6, H + 0.02, 0.28, 4);
  site.lamp(g.f.p(0, 2.1, 0.9), 0xfff0e0, 7, 7);
  site.blob(g.f, 0, 0, 2.6, 1.6, 0.4);
  if (r.p(0.8)) site.person(g.f, r.r(-0.8, 0.8), D + 0.7, Math.PI + r.r(-0.4, 0.4), 'browse');
}

/** Parked saloon, nose toward +z. */
export function car(site: Site, g: G, hex: number, tall = false) {
  const k = tall ? 1.15 : 1, W = 0.9;
  // Stations along the body: z, half width, sill, belt, roof, roof half width.
  const st: [number, number, number, number, number, number][] = [
    [-2.2, 0.72, 0.35, 0.85, 0.9, 0.6], [-2.0, 0.88, 0.25, 0.95, 1.0, 0.72], [-1.5, W, 0.22, 0.98, tall ? 1.4 : 1.05, 0.7],
    [-0.8, W, 0.22, 0.98, 1.42, 0.64], [0.3, W, 0.22, 0.96, 1.42, 0.64], [1.0, W, 0.22, 0.92, 0.97, 0.74],
    [1.9, 0.86, 0.24, 0.8, 0.85, 0.7], [2.2, 0.7, 0.3, 0.62, 0.66, 0.58],
  ];
  const ring = (i: number): V[] => { const [z, w, a, b, c, rw] = st[i]; return [[w, a, z], [w, b * (0.5 + k / 2), z], [rw, c * k, z], [-rw, c * k, z], [-w, b * (0.5 + k / 2), z], [-w, a, z]]; };
  for (let i = 0; i < st.length - 1; i++) {
    const A = ring(i), B = ring(i + 1);
    for (let j = 0; j < 5; j++) {
      const cabin = (i >= 2 && i <= 4) && j >= 1 && j <= 3;
      const glass = cabin && !(j === 2 && i === 3);
      if (glass) g.m(S.flat, 0x14181c, 0, 0.08); else g.m(S.flat, hex, 0, 0.3);
      g.quad(B[j], A[j], A[j + 1], B[j + 1], j === 0 || j === 4 ? 0.8 : 1);
    }
  }
  g.m(S.flat, hex, 0, 0.3);
  const F = ring(st.length - 1), Bk = ring(0);
  g.quad(F[5], F[0], F[1], F[4]); g.quad(F[4], F[1], F[2], F[3]); g.quad(Bk[0], Bk[5], Bk[4], Bk[1]); g.quad(Bk[1], Bk[4], Bk[3], Bk[2]);
  g.flat(0x1a1a1a).panel(-0.4, 0.36, 0.4, 0.5, 2.21);
  g.flat(0xe8e8e8).back(-0.25, 0.55, 0.25, 0.67, -2.21);
  for (const sx of [-0.55, 0.55]) { g.flat(0x8a1010, 0.3).back(sx - 0.15, 0.7, sx + 0.15, 0.82, -2.21); g.flat(0xc8ccd0, 0.2).panel(sx - 0.14, 0.52, sx + 0.14, 0.6, 2.21); }
  for (const z of [-1.35, 1.35]) for (const sx of [-1, 1]) g.in(g.f.roll(sx * 0.8, 0.33, z, -sx * Math.PI / 2), () => { g.m(S.rubber, 0x151515).cyl(0, -0.1, 0, 0.33, 0.22, 12); g.metal(0x9a9a9a).cyl(0, 0.12, 0, 0.2, 0.01, 8); });
  site.blob(g.f, 0, 0, 1.9, 4.4, 0.6);
}
