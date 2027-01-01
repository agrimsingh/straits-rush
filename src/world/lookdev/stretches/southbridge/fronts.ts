import { M, S, scaleHex, type G, type Rect, type Xf } from '../../stretch/dress/geo';
import { shophouse, type Tenant } from '../../stretch/dress/shophouse';
import type { Site } from '../../stretch/dress/site';
import { facing } from './frame';
import table from './tenants.json';

/** One surveyed address on South Bridge Road, placed in the street frame. */
export interface Front extends Tenant { row: string; id: string; a0: number; a1: number; d: number; cap?: string; up?: number; dep?: number }
export const FRONTS = table as Front[];
/** Rows the track's own set pieces author once their facade pass is present. */
export const TRACK_ROWS = ['n1'];

export const hex = (c: string) => parseInt(c.slice(1), 16);
export const GF = 4.3;

export class Signs {
  constructor(readonly site: Site, readonly rects: Record<string, Rect[]>) {}
  r(k: string, i = 0): Rect { const l = this.rects[k]; return l ? l[i % l.length] : [0, 0, 1, 1]; }
  g(f: Xf): G { const g = this.site.g('signs'); g.f = f; return g; }
  /** Two-sided board standing out from the wall. */
  blade(f: Xf, x: number, y: number, z: number, w: number, h: number, r: Rect, em = 1.2) {
    const s = this.g(f);
    s.flat(0x1e1e1e).bx(x - 0.05, y - 0.03, z - 0.03, x + 0.05, y + h + 0.03, z + w + 0.03);
    s.in(f.at(x, y, z + w / 2, Math.PI / 2), () => { s.img(r, em, S.screen); s.panel(-w / 2, 0, w / 2, h, 0.055); s.back(-w / 2, 0, w / 2, h, -0.055); });
  }
  disc(f: Xf, x: number, y: number, z: number, rad: number, r: Rect, em = 1, two = true) {
    const s = this.g(f); s.img(r, em, S.screen); s.disc(x, y, z, rad, 18);
    if (two) s.disc(x, y, z - 0.06, rad, 18, -1);
  }
}

/** Frame on the front of an address; +z faces the road. */
export function frontFrame(t: Front, y: number) {
  const left = t.d < 9, back = left ? -0.7 : 0;
  return facing((t.a0 + t.a1) / 2, t.d + back, y, 0, left ? 1 : -1);
}

export function buildRow(site: Site, signs: Signs, row: Front[], y: (a: number, d: number) => number, apron: (t: Front) => number) {
  const whole = FRONTS.filter((t) => t.row === row[0]?.row);
  row.forEach((t, i) => {
    const left = t.d < 9, f = frontFrame(t, y((t.a0 + t.a1) / 2, t.d)), w = t.a1 - t.a0, hw = w / 2;
    const first = i === 0 && t === whole[0] && !['n2', 'n3', 's5'].includes(t.row), last = i === row.length - 1 && t === whole[whole.length - 1] && !['n2', 's2', 's5'].includes(t.row);
    const near = left ? -1 : 1, depth = t.dep ?? 16, FH = t.fh ?? 3.9, top = GF + (t.st - 1) * FH;
    site.at(460 + t.a0);
    const { sign, blade, round, ...plain } = t;
    const n0 = site.lamps.length;
    shophouse(site, { f, w: w + 0.02, depth, apron: apron(t), i: 200 + FRONTS.indexOf(t), t: plain, endL: left ? first : last, endR: left ? last : first, near });
    // Vary how much each shop spills, as in the night photos.
    const k = 0.55 + 0.6 * (((FRONTS.indexOf(t) * 7) % 5) / 4);
    for (let j = n0; j < site.lamps.length; j++) site.lamps[j].k *= k;

    const g = site.g('facade'); g.f = f;
    const wall = hex(t.wall), trim = hex(t.trim);
    if (t.cap) {
      const ph = t.up ? 1.5 : 1.0;
      g.m(M.plaster, t.row === 'n3' && t.st === 3 && t.win === 'arch' ? trim : wall).bx(-hw, top - 0.1, -0.3, hw, top + ph, 0.02, 8);
      g.m(M.plaster, trim).bx(-hw - 0.02, top + ph, -0.36, hw + 0.02, top + ph + 0.14, 0.1);
      if (t.row === 'n3' && t.win === 'arch') g.m(M.plaster, wall).panel(-hw + 0.4, top + 0.25, hw - 0.4, top + ph - 0.2, 0.03);
      if (t.cap === 'gable') {
        g.m(M.plaster, trim).prism([[-hw * 0.8, top + ph], [hw * 0.8, top + ph], [0, top + ph + 1.5]], -0.3, 0.05, true);
      } else if (t.cap === 'step') {
        g.m(M.plaster, wall); g.bx(-hw * 0.7, top + ph, -0.3, hw * 0.7, top + ph + 0.6, 0.02, 8); g.bx(-hw * 0.35, top + ph + 0.6, -0.3, hw * 0.35, top + ph + 1.2, 0.02, 8);
      }
    }
    // The shared kit leaves plain end walls bare.
    if (t.win === 'grid' || t.cap) for (const [on, sd] of [[left ? first : last, -1], [left ? last : first, 1]] as const) if (on) {
      g.in(f.at(sd * (hw + 0.01), 0, 0, (sd * Math.PI) / 2), () => {
        const x0 = sd > 0 ? 0 : -depth;
        if (t.cap) g.m(M.plaster, wall).bx(x0, top - 0.1, -0.3, x0 + depth, top + (t.up ? 1.5 : 1.0), 0, 8);
        if (t.win !== 'grid') return;
        for (let x = x0 + 2; x < x0 + depth - 2; x += 3.6) for (let fl = 0; fl < t.st - 1; fl++) {
          const y = GF + fl * FH + 0.9;
          g.m(S.room, 0xffd8b0, (x * 3 + fl) % 4 < 1 ? 1.2 : 0.05, 28.6).panel(x, y, x + 1.6, y + 2.0, 0.03);
          g.flat(0x2e3034).bx(x + 0.77, y, 0, x + 0.83, y + 2.0, 0.06, 32);
          g.m(M.plaster, trim).bx(x - 0.1, y - 0.12, 0, x + 1.7, y, 0.12, 32);
        }
      });
    }
    if (sign) {
      const sw = Math.min(w - 0.5, 5.2 * (sign[5] as number)), sh = Math.min(1.05, Math.max(0.6, sw / 4.5));
      const sy = t.up ? top + 0.2 + (1.2 - sh) / 2 : GF - 1.05 + (1.0 - sh) / 2, z = t.up ? 0.04 : 0;
      const s = signs.g(f), bg = hex(sign[2] as string);
      s.flat(scaleHex(bg, 0.7), 0.5).bx(-sw / 2 - 0.03, sy - 0.03, z, sw / 2 + 0.03, sy + sh + 0.03, z + 0.1, 32);
      s.img(signs.r('sign-' + t.a), t.up ? 0.5 : 0.7 + 0.6 * k, S.screen).panel(-sw / 2, sy, sw / 2, sy + sh, z + 0.105);
    }
    if (blade) {
      const bx = near * (hw - 0.15), hh = t.bh ?? 2.2, by = GF + 0.5;
      signs.g(f).flat(0x1a1a1a).bx(bx - 0.02, by + hh / 2, 0, bx + 0.02, by + hh / 2 + 0.05, 0.3);
      signs.blade(f, bx, by, 0.3, Math.min(0.9, hh / 3), hh, signs.r('blade-' + t.a), 1.3);
      site.lamp(f.p(bx, by + hh / 2, 1.5), hex(blade[1]) | 0x606060, 3, 5);
    }
    if (round) signs.disc(f.at(-near * (hw - 0.2), GF + 0.6, 0.6, Math.PI / 2), 0, 0, 0.03, 0.45, signs.r('round-' + t.a), 1.1);
  });
}

/** Gateway of Masjid Jamae: olive piers, an arched entrance and twin tiered minarets. */
export function mosque(site: Site, signs: Signs, y: number) {
  site.at(515);
  const f = facing(52.6, 17.6, y, 0, -1), g = site.g('facade'); g.f = f;
  const OL = 0x7c8450, OL2 = 0x8a9060, WH = 0xdedcd2, P = M.plaster;
  // Entrance block.
  for (const sx of [-1, 1]) {
    const x = sx * 2.75;
    g.m(P, OL).bx(x - 0.85, -0.2, -3.2, x + 0.85, 5.6, 0, 8, 0.7);
    g.m(P, WH); for (const h of [1.6, 3.0, 4.4]) g.bx(x - 0.9, h, -3.25, x + 0.9, h + 0.14, 0.06);
    // Minaret.
    let yy = 5.6, r = 0.82;
    for (let i = 0; i < 8; i++) {
      const h = 1.45 - i * 0.05;
      g.m(P, OL2).bx(x - r, yy, -1.2 - r, x + r, yy + h, -1.2 + r, 12);
      g.m(P, WH).bx(x - r - 0.06, yy + h - 0.1, -1.26 - r, x + r + 0.06, yy + h, -1.14 + r);
      g.flat(0x2a2a22, 0.8);
      for (let q = 0; q < 4; q++) g.in(f.at(x, yy, -1.2, (q * Math.PI) / 2), () => { for (const o of [-0.4, 0.4]) g.panel(o * r - 0.09, h * 0.3, o * r + 0.09, h * 0.68, r + 0.01); });
      yy += h; r -= 0.045;
    }
    g.m(P, WH).bx(x - r - 0.1, yy, -1.3 - r, x + r + 0.1, yy + 0.2, -1.1 + r);
    g.m(P, OL2).lathe(x, yy + 0.2, -1.2, [[r, 0], [r * 1.05, 0.3], [r * 0.8, 0.7], [r * 0.35, 1.05], [0.05, 1.3], [0, 1.7]], 10);
  }
  // Arch.
  const R = 1.9, spring = 2.6, n = site.hi ? 12 : 7;
  g.m(P, WH);
  for (let i = 0; i < n; i++) {
    const a = Math.PI - (i / n) * Math.PI, b = Math.PI - ((i + 1) / n) * Math.PI;
    const ax = Math.cos(a) * R, ay = spring + Math.sin(a) * 1.5, bx = Math.cos(b) * R, by = spring + Math.sin(b) * 1.5;
    g.quad([ax, ay, -0.1], [bx, by, -0.1], [bx, 5.0, -0.1], [ax, 5.0, -0.1]);
    g.quad([ax, ay, -3.2], [bx, by, -3.2], [bx, by, -0.1], [ax, ay, -0.1], 0.6, 0.8);
  }
  g.m(P, OL).bx(-3.6, 5.0, -3.2, 3.6, 5.7, 0.05);
  g.m(P, WH).bx(-3.65, 5.6, -3.25, 3.65, 5.75, 0.1);
  // Pierced parapet between the minarets.
  g.m(P, WH).bx(-2, 5.75, -1.4, 2, 6.0, -1.0);
  g.bx(-2, 7.2, -1.4, 2, 7.4, -1.0);
  g.m(S.lattice, WH).panel(-2, 6.0, 2, 7.2, -1.2);
  g.m(P, WH).ball(0, 7.6, -1.2, 0.3, 8);
  signs.g(f).img(signs.r('mosque'), 0.4).panel(-1.5, 4.4, 1.5, 4.78, -0.09);
  // Passage and prayer hall behind.
  g.m(M.tile, 0x9a968c).top(-R, -3.2, R, 0.2, 0.1);
  g.m(S.room, 0xfff0d8, 1.6, 12.7).panel(-R, 0.1, R, 4.2, -3.1);
  site.lamp(f.p(0, 3, 0.8), 0xfff0d8, 18, 9, f.z);
  // Side wall and the open forecourt toward No. 228.
  g.m(P, OL).bx(-5.6, -0.2, -0.6, -3.6, 3.4, -0.2, 8, 0.7);
  g.m(P, WH).bx(-5.6, 3.4, -0.65, -3.6, 3.55, -0.15);
  g.m(M.paving, 0x8a8680).grid(6, 8, (u, v) => [-19 + u * 22.6, 0.08, -3.2 - v * 20], 22.6, 20);
  g.top(-19, -3.2, -3.6, 0, 0.08);
  g.m(P, 0xc8c0a8).bx(-19, -0.2, -0.4, -5.6, 0.8, -0.1, 8, 0.7);
  g.m(M['steel-dark'], 0x2e3a30);
  g.bx(-19, 2.0, -0.28, -5.6, 2.06, -0.22);
  for (let x = -19; x < -5.6; x += site.hi ? 0.25 : 0.6) g.bx(x, 0.8, -0.27, x + 0.04, 2.0, -0.23, 12);
  g.m(P, 0xcfc8a8).bx(-22, -0.2, -44, 4, 4.5, -22, 8, 0.7);
  g.m(P, OL).bx(-22.1, 4.3, -44.1, 4.1, 4.7, -21.9);
  g.m(P, 0xc8c4b0).bx(-3.6, -0.2, -22, 3.6, 5.0, -3.2, 8 | 16);
}
