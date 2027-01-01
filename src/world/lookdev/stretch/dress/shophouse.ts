import { M, S, Xf, rgb, scaleHex, type G, type V } from './geo';
import { flank, type FlankStyle } from './flank';
import { aframe, awning, banner, carton, dining, display, lantern, lectern, pendant, plant, rack, shelf, spinner } from './props';
import type { Site } from './site';
import table from './tenants.json';

/** One surveyed address. The same table paints the signage atlas. */
export interface Tenant {
  a: string; k: string; wall: string; trim: string; shut: string; st: number; win: string; front: string;
  sign?: (string | number)[]; blade?: string[]; round?: string[];
  bays?: number; fh?: number; ground?: string; lant?: string; wash?: number; plainEnd?: number; closed?: number; bal?: number;
  flip?: number; hoard?: number; bh?: number; archDoor?: number; light?: string; awn?: string; chair?: string;
}
export const TENANTS = table as Tenant[];
export const tenant = (a: string) => TENANTS.findIndex((t) => t.a === a);
const hex = (c: string) => parseInt(c.slice(1), 16);

export interface Unit { f: Xf; w: number; depth: number; apron: number; i: number; endL?: boolean; endR?: boolean; /** Side of the frontage facing approaching drivers. */ near?: number; /** Tenant from another stretch's table. */ t?: Tenant; /** Finished side elevation for an exposed end. */ flank?: FlankStyle }

const CORNICE: [number, number][] = [[0, 0], [0.06, 0], [0.06, 0.08], [0.14, 0.14], [0.2, 0.16], [0.2, 0.26], [0, 0.3]];
const BAND: [number, number][] = [[0, 0], [0.05, 0.02], [0.08, 0.08], [0.08, 0.14], [0, 0.16]];

/** Wall with rectangular holes, built from strips so baked light has vertices to sit on. */
function wall(g: G, x0: number, x1: number, y0: number, y1: number, z: number, holes: [number, number, number, number][]) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
    const hs = holes.filter((h) => h[0] < m && h[1] > m).sort((p, q) => p[2] - q[2]);
    let y = y0;
    for (const h of [...hs, [0, 0, y1, y1]]) {
      if (h[2] > y + 1e-3) {
        const n = Math.ceil((h[2] - y) / 1.5);
        for (let k = 0; k < n; k++) { const ya = y + ((h[2] - y) * k) / n, yb = y + ((h[2] - y) * (k + 1)) / n; g.quadW(g.f.p(a, ya, z), g.f.p(b, ya, z), g.f.p(b, yb, z), g.f.p(a, yb, z), 1, 1, [a, ya, b, ya, b, yb, a, yb]); }
      }
      y = Math.max(y, h[3]);
    }
  }
}

function arch(g: G, cx: number, y: number, r: number, rise: number, top: number, z: number, depth: number) {
  // Spandrel filling the corners above a segmental arch, plus its soffit.
  const n = g.q < 0.7 ? 5 : 10;
  const P = (i: number): [number, number] => { const a = Math.PI - (i / n) * Math.PI; return [cx + Math.cos(a) * r, y + Math.sin(a) * rise]; };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = P(i), [bx, by] = P(i + 1);
    g.quad([ax, ay, z], [bx, by, z], [bx, top, z], [ax, top, z]);
    g.quad([ax, ay, z - depth], [bx, by, z - depth], [bx, by, z], [ax, ay, z], 0.6, 0.8);
  }
}
function archTrim(g: G, cx: number, y: number, r: number, rise: number, z: number, t = 0.12) {
  const n = g.q < 0.7 ? 5 : 10;
  const P = (i: number, k: number, zz: number): V => { const a = Math.PI - (i / n) * Math.PI; return [cx + Math.cos(a) * (r + k), y + Math.sin(a) * (rise + k), zz]; };
  for (let i = 0; i < n; i++) { g.quad(P(i, 0, z + 0.06), P(i + 1, 0, z + 0.06), P(i + 1, t, z + 0.06), P(i, t, z + 0.06)); g.quad(P(i, t, z + 0.06), P(i + 1, t, z + 0.06), P(i + 1, t, z), P(i, t, z)); }
}

function shutterLeaf(g: G, w: number, h: number, hex: number) {
  g.m(S.shutter, hex).bx(0, 0, -0.02, w, h, 0.02);
  if (g.q > 0.7) { g.m(M['timber-painted'], hex); g.bx(0, 0, -0.03, 0.06, h, 0.03); g.bx(w - 0.06, 0, -0.03, w, h, 0.03); g.bx(0, h * 0.48, -0.03, w, h * 0.54, 0.03); g.bx(0, h - 0.07, -0.03, w, h, 0.03); g.bx(0, 0, -0.03, w, 0.08, 0.03); }
}

/** Spill from a shopfront that an authored building draws. */
export function spill(site: Site, f: Xf, i: number) {
  const T = TENANTS[i];
  site.lamp(f.p(0, 2.8, 0.6), T.light ? hex(T.light) : 0xffdcb8, 26, 10, f.z);
}

export function shophouse(site: Site, u: Unit) {
  const T = u.t ?? TENANTS[u.i], { f, w } = u, hw = w / 2;
  site.seed(100 + u.i); const r = site.rng;
  const wallC = hex(T.wall), trim = hex(T.trim), shut = hex(T.shut), groundC = T.ground ? hex(T.ground) : wallC;
  const GF = 4.3, FH = T.fh ?? 3.9, top = GF + (T.st - 1) * FH, REC = 2.3, FL = 0.12;
  const plain = T.win === 'grid';

  const g = site.g('facade'); g.f = f;
  const plaster = M.plaster;

  // ---- shell
  g.m(plaster, scaleHex(wallC, 0.9));
  g.bx(-hw, 0, -u.depth, hw, top, -REC - 0.01, 16 | 8 | 4, 0.7);
  g.bx(-hw, GF - 0.4, -REC, hw, top, -0.25, 16 | 32 | 8 | 4);
  // ---- five-foot way
  g.m(M['terracotta-floor'], 0x8a5a48).top(-hw, -REC, hw, 0.25, FL);
  g.m(M.granite, 0x8a8680).bx(-hw, -0.3, 0.2, hw, FL, 0.3, 8 | 32);
  g.enc = 0.45;
  g.m(S.planks, 0x7a6450).under(-hw, -REC, hw, -0.3, GF - 0.45);
  if (site.hi) { g.m(M.timber, 0x4a3424); for (let x = -hw + 0.5; x < hw; x += 0.9) g.bx(x - 0.06, GF - 0.62, -REC, x + 0.06, GF - 0.45, -0.3, 4); }
  g.enc = 0;
  for (const sx of u.endR ? [-hw, hw] : [-hw]) {
    g.m(M.granite, 0x7a766e).cbox(sx, 0, -0.2, 0.56, 0.5, 0.56, 0.03, 0.6);
    g.m(plaster, groundC).cbox(sx, 0.5, -0.2, 0.46, GF - 0.9, 0.46, 0.03);
    g.m(M.plaster, plain ? groundC : trim).cbox(sx, GF - 1.25, -0.2, 0.56, 0.14, 0.56, 0.03);
  }
  g.m(plaster, plain ? wallC : groundC === wallC ? wallC : trim).bx(-hw, GF - 1.1, -0.4, hw, GF, 0, 0, 0.8);
  g.m(M.plaster, trim).mould(-hw, hw, GF - 0.1, 0, CORNICE);

  // ---- upper floors
  const nb = T.bays ?? 3, bay = (w - 0.7) / nb, ow = nb === 2 ? Math.min(1.6, bay - 0.6) : Math.min(1.05, bay - 0.42);
  const rise = T.win === 'arch' ? ow / 2 : T.win === 'seg' ? 0.25 : 0;
  for (let fl = 0; fl < T.st - 1; fl++) {
    const y0 = GF + fl * FH, bal = !!T.bal && fl === T.st - 2, sill = y0 + (bal ? 0.3 : 0.8), head = y0 + FH - 0.7;
    const holes: [number, number, number, number][] = [];
    for (let b = 0; b < nb; b++) { const cx = -hw + 0.35 + bay * (b + 0.5); holes.push([cx - ow / 2, cx + ow / 2, sill, head]); }
    g.m(plaster, wallC);
    wall(g, -hw, hw, y0, y0 + FH, 0, holes);
    const litFloor = r.p(0.3), lc = r.pick([0xffc890, 0xffd8b0, 0xffe8d0]);
    for (const [a, b, s0, s1] of holes) {
      const cx = (a + b) / 2, D = 0.22, lh = s1 - s0 - rise;
      g.m(plaster, scaleHex(wallC, 0.9));
      g.quad([a, s0, 0], [a, s0, -D], [a, s1, -D], [a, s1, 0], 0.9, 0.9); g.quad([b, s0, -D], [b, s0, 0], [b, s1, 0], [b, s1, -D]);
      g.under(a, -D, b, 0, s1, 0.6); g.top(a, -D, b, 0, s0);
      if (T.closed) { g.in(f.at(a, s0, -0.12), () => shutterLeaf(g, ow / 2, lh, shut)); g.in(f.at(cx, s0, -0.12), () => shutterLeaf(g, ow / 2, lh, shut)); if (rise) g.m(M['timber-painted'], shut).panel(a, s0 + lh, b, s1, -0.12); }
      else {
        g.m(S.room, lc, litFloor ? r.r(1.2, 2.4) : 0.04, (r.p(0.7) ? 40 : 28) + r.i(4) + r.r(0.01, 0.98)).panel(a, s0, b, s1, -D);
        g.m(M['timber-painted'], plain ? shut : 0x2e2a28);
        g.bx(cx - 0.03, s0, -D, cx + 0.03, s1, -D + 0.05, 32); g.bx(a, s0 + lh - 0.06 - (rise ? 0 : 0.5), -D, b, s0 + lh - (rise ? 0 : 0.5), -D + 0.05, 32);
        if (plain) {
          for (const q of [0.25, 0.75]) g.bx(a + ow * q - 0.02, s0, -D, a + ow * q + 0.02, s1, -D + 0.04, 32);
          for (let y = s0 + 0.45; y < s1; y += 0.45) g.bx(a, y, -D, b, y + 0.04, -D + 0.04, 32);
        } else {
          const ang = r.r(2.2, 3.0);
          g.in(f.at(a, s0, 0.02, -ang), () => shutterLeaf(g, ow / 2, lh, shut));
          g.in(f.at(b, s0, 0.02, Math.PI + ang), () => shutterLeaf(g, ow / 2, lh, shut));
        }
      }
      if (rise) { g.m(plaster, wallC); arch(g, cx, s1 - rise, ow / 2, rise, s1, 0, D); g.m(M.plaster, trim); archTrim(g, cx, s1 - rise, ow / 2, rise, 0); g.box(cx, s1 - 0.08, 0.06, 0.16, 0.28, 0.12, 32); }
      else if (!plain) g.m(M.plaster, trim).mould(a - 0.15, b + 0.15, s1 + 0.05, 0, BAND);
      if (!plain) { g.m(M.plaster, trim); g.bx(a - 0.1, s0, 0, a, s1 - rise + 0.02, 0.04, 32); g.bx(b, s0, 0, b + 0.1, s1 - rise + 0.02, 0.04, 32); }
      if (!bal) {
        g.m(M.plaster, trim).bx(a - 0.12, s0 - 0.1, -0.05, b + 0.12, s0, 0.12, 32);
        if (!plain) g.m(M.plaster, scaleHex(wallC, 0.85)).panel(a + 0.05, y0 + 0.3, b - 0.05, s0 - 0.2, 0.01);
      }
    }
    if (!plain) {
      g.m(M.plaster, trim);
      g.bx(-hw - 0.2, y0, 0, -hw + 0.2, y0 + FH, 0.1, 32 | 8 | 4);
      if (u.endR) g.bx(hw - 0.2, y0, 0, hw + 0.2, y0 + FH, 0.1, 32 | 8 | 4);
      g.bx(-hw - 0.26, y0 + FH - 0.5, 0, -hw + 0.26, y0 + FH - 0.3, 0.16, 32);
    }
    g.m(M.plaster, trim).mould(-hw, hw, y0 + FH - 0.25, 0, fl === T.st - 2 ? CORNICE : BAND);
    if (bal) {
      g.m(M.concrete, 0xe0dcd4).bx(-hw + 0.3, y0 + 0.1, 0, hw - 0.3, y0 + 0.28, 0.7, 32);
      g.bx(-hw + 0.3, y0 + 1.1, 0.6, hw - 0.3, y0 + 1.2, 0.72);
      for (let x = -hw + 0.4; x <= hw - 0.35; x += site.hi ? 0.22 : 0.5) g.bx(x - 0.04, y0 + 0.28, 0.62, x + 0.04, y0 + 1.1, 0.7, 12);
    }
  }
  // ---- pitched clay roof with raised party walls
  const ridge = top + 2.4, mid = -Math.min(u.depth, 12) / 2;
  g.m(M['clay-roof'], u.i % 2 ? 0x8e5a46 : 0x7e5040);
  g.quad([-hw, top - 0.05, 0.6], [hw, top - 0.05, 0.6], [hw, ridge, mid], [-hw, ridge, mid]);
  g.quad([hw, top, mid * 2], [-hw, top, mid * 2], [-hw, ridge, mid], [hw, ridge, mid]);
  g.m(M.timber, 0x3a2a20).under(-hw, 0, hw, 0.6, top - 0.06);
  g.m(plaster, scaleHex(wallC, 0.9)); g.tri([hw, top, 0], [hw, top, mid * 2], [hw, ridge, mid]); g.tri([-hw, top, mid * 2], [-hw, top, 0], [-hw, ridge, mid]);
  g.m(M.roof, 0x6a6660).top(-hw, -u.depth, hw, mid * 2, top);
  if (site.hi) {
    g.flat(0xd0ccc4, 0.6).rod([-hw + 0.3, GF + 0.2, 0.16], [-hw + 0.3, top, 0.16], 0.05, 6);
    if (r.p(0.5)) g.flat(0x1a1a1a).tubeW([f.p(-hw, GF + 0.3, 0.05), f.p(0, GF + 0.24, 0.06), f.p(hw, GF + 0.3, 0.05)], 0.015, 3);
  }
  if (T.wash) { site.lamp(f.p(0, GF + 0.6, 1.6), 0xffc890, 10, 9); for (const sx of [-hw + 0.6, 0, hw - 0.6]) g.glow(0xffd0a0, 4).box(sx, GF + 0.25, 0.2, 0.12, 0.1, 0.1, 0); }

  for (const [on, sd] of [[u.endL, -1], [u.endR, 1]] as const) if (on) {
    const ef = f.at(sd * hw, 0, -u.depth / 2 - REC / 2, (sd * Math.PI) / 2), L = (u.depth - REC) / 2;
    if (u.flank) { const R = site.route; flank(site, ef, L, GF, FH, T.st - 1, u.i, (x) => { const q = ef.p(x, 0, 0); return R.loc(q[0], q[2]).outside; }, u.flank, -sd); continue; }
    g.in(ef, () => {
      g.m(M.plaster, plain ? 0xc8b088 : trim).mould(-L, L, GF - 0.1, 0, BAND);
      if (T.plainEnd) { if (!plain) for (const x of [-L * 0.5, L * 0.4]) g.m(S.shutter, 0x5e6264).panel(x - 0.5, 0.4, x + 0.5, 2.4, 0.02); return; }
      g.m(M.plaster, groundC).panel(-L, 0, L, GF - 0.1, 0.01);
      g.m(M['timber-painted'], 0x3a2a22); for (const x of [-L * 0.5, L * 0.5]) g.bx(x - 0.6, 0.1, 0, x + 0.6, 2.6, 0.04, 32);
      for (let x = -L + 1.5; x < L - 1; x += 3) for (let fl = 0; fl < T.st - 1; fl++) {
        const y = GF + fl * FH + 0.9;
        g.m(M.plaster, trim).bx(x - 0.62, y - 0.1, 0, x + 0.62, y + 2.2, 0.05, 32);
        g.in(g.f.at(x - 0.52, y, 0.08), () => shutterLeaf(g, 1.04, 2.1, shut));
      }
    });
  }

  interior(site, u, T, REC, FL, GF - 0.6);

  // ---- signage
  site.seed(300 + u.i);
  const near = u.near ?? -1;
  {
    const s = site.g('signs'); s.f = f;
    if (T.sign) {
      const k = T.sign[5] as number, sw = Math.min(w - 0.4, 5.0 * k), sh = Math.min(1.15, Math.max(0.55, sw / 4.4)), y = GF - 1.05 + (1.0 - sh) / 2;
      const bg = hex(T.sign[2] as string);
      s.flat(scaleHex(bg, 0.7), 0.5).bx(-sw / 2 - 0.03, y - 0.03, 0, sw / 2 + 0.03, y + sh + 0.03, 0.12, 32);
      s.img(site.img('sign', u.i), T.k === 'hall' ? 0.7 : 1.3, S.screen).panel(-sw / 2, y, sw / 2, y + sh, 0.125);
    }
    if (T.blade) {
      const bx = (T.flip ? -near : near) * (hw - 0.1), hh = T.bh ?? 2.1, len = Math.min(0.95, hh / 3), by = GF + 0.7;
      s.m(M['steel-dark'], 0x1a1a1a);
      for (const y of [by + 0.2, by + hh - 0.2]) s.rod([bx, y, 0], [bx, y, 0.35], 0.025, 4);
      s.bx(bx - 0.06, by - 0.03, 0.27, bx + 0.06, by + hh + 0.03, 0.33 + len);
      s.in(f.at(bx, by, 0.3 + len / 2, Math.PI / 2), () => { s.img(site.img('blade-' + T.a, 0), 1.4, S.screen); s.panel(-len / 2, 0, len / 2, hh, 0.065); s.back(-len / 2, 0, len / 2, hh, -0.065); });
      site.lamp(f.p(bx, by + hh / 2, 1.4), 0xffe8d0, 2.5, 5);
    }
    if (T.round) {
      const bx = (T.flip ? near : -near) * (hw - 0.15), by = T.a === '39' ? GF + 0.2 : T.a === '37' ? GF - 0.6 : GF - 0.2;
      s.flat(0x222222).rod([bx, by, 0], [bx, by, 0.3], 0.03, 4);
      s.in(f.at(bx, by, 0.65, Math.PI / 2), () => { s.img(site.img('round-' + T.a, 0), 1.3, S.screen); const rr = T.a === '39' ? 0.6 : T.a === '37' ? 0.5 : 0.4; s.disc(0, 0, 0.06, rr, 20); s.disc(0, 0, -0.06, rr, 20, -1); });
    }
  }
  site.seed(500 + u.i);
  frontage(site, u, T, REC, FL);
}

function interior(site: Site, u: Unit, T: Tenant, REC: number, FL: number, CE: number) {
  const r = site.rng, hw = u.w / 2, t = T.k, o = hw - (t === 'hall' ? 1.1 : 0.55), z0 = -REC, D = Math.min(8, u.depth - REC - 0.3), z1 = z0 - D, H = CE - 0.3;
  const g = site.g('facade'); g.f = u.f;
  g.m(M.plaster, T.ground ? hex(T.ground) : scaleHex(hex(T.wall), 0.9));
  g.enc = 0.4;
  wall(g, -hw, hw, FL, CE + 0.2, z0, [[-o, o, FL, H]]);
  if (T.archDoor) { arch(g, 0, H - 0.7, o, 0.7, H, z0, 0.2); }
  g.enc = 0;
  const frameC = T.ground ? scaleHex(hex(T.ground), 0.6) : 0x2e2a28;
  const lc = T.light ? hex(T.light) : t === 'goods' ? 0xfff0e0 : t === 'cafe' ? 0xffd0a0 : t === 'hall' ? 0xffe4c8 : r.pick([0xffdcb8, 0xffe8d0, 0xffd0a0]);
  const gain = t === 'hall' ? 1.1 : t === 'cafe' ? 2.8 : 3.4;
  const c = rgb(lc), fill = (k: number): V => [c[0] * gain * k, c[1] * gain * k, c[2] * gain * k];
  const eat = t === 'food' || t === 'cafe', room = t === 'food' ? 44 : t === 'cafe' ? 20 : t === 'hall' ? 12 : 16;
  if (T.hoard !== undefined) {
    // Large printed menu hoardings either side of the door.
    const s = site.g('signs'); s.f = u.f;
    for (const sd of [-1, 1]) { const x = sd * (o - 0.6); s.flat(0x333333).bx(x - 0.6, FL + 0.3, z0 - 0.1, x + 0.6, H - 0.45, z0 + 0.04, 32); s.img(site.img('hoard', T.hoard), 0.8).panel(x - 0.58, FL + 0.32, x + 0.58, H - 0.47, z0 + 0.045); }
  }
  g.m(M['timber-painted'], frameC);
  if (!T.archDoor) {
    g.bx(-o, H - 0.45, z0 - 0.1, o, H - 0.35, z0 + 0.02);
    g.m(S.room, lc, gain * 0.7, room + r.i(4) + 0.7).panel(-o, H - 0.35, o, H, z0 - 0.06);
    g.m(M['timber-painted'], frameC);
    for (let x = -o; x <= o + 0.01; x += (2 * o) / 4) g.bx(x - 0.04, H - 0.4, z0 - 0.1, x + 0.04, H, z0);
  }
  const glazed = t === 'cafe' || t === 'hall' || t === 'silk';
  for (const sd of [-1, 1]) {
    g.bx(sd * o - 0.05, FL, z0 - 0.1, sd * o + 0.05, H - 0.4, z0 + 0.02, 8);
    if (glazed) { g.bx(sd * 0.8 - 0.04, FL, z0 - 0.1, sd * 0.8 + 0.04, H - 0.4, z0, 8); const [a, b] = sd < 0 ? [-o, -0.8] : [0.8, o]; g.bx(a, FL, z0 - 0.1, b, FL + 0.35, z0, 8); }
  }

  if (!site.hi) {
    g.m(S.room, lc, gain * 1.3, room + r.i(4) + r.r(0.5, 0.98)).panel(-o, FL, o, H - 0.45, z0 - 0.5);
  } else {
    const d = site.g('detail'); d.f = u.f.at(0, FL, z0); d.enc = 1; d.recv = 0; d.fill = fill(1);
    const iw = o + 0.3, ch = H - FL;
    const wc = t === 'cafe' ? 0xd8d0c4 : t === 'hall' ? 0xc8c0b4 : r.pick([0xd8ccb4, 0xc8c0a8, 0xd0b090]);
    d.m(t === 'cafe' ? S.planks : M.tile, t === 'cafe' ? 0x8a6444 : 0xa89c8c);
    d.grid(2, 4, (a, b) => [-iw + 2 * iw * a, 0.005, -D * b], iw * 2, D);
    d.fill = fill(0.8); d.m(M.plaster, 0xcfc8b8).under(-iw, -D, iw, 0, ch);
    d.m(M.timber, 0x4a3424); for (let z = -1; z > -D; z -= 1.6) d.bx(-iw, ch - 0.2, z - 0.08, iw, ch, z + 0.08, 4);
    d.fill = fill(0.9);
    d.m(M.plaster, wc);
    d.quad([-iw, 0, 0], [-iw, 0, -D], [-iw, ch, -D], [-iw, ch, 0], 0.7, 1); d.quad([iw, 0, -D], [iw, 0, 0], [iw, ch, 0], [iw, ch, -D], 0.7, 1);
    // A cross beam partway in gives the room a second plane.
    d.m(M.plaster, scaleHex(wc, 0.8)).bx(-iw, ch - 0.7, -D * 0.55, iw, ch, -D * 0.55 + 0.3, 4);
    for (const sd of [-1, 1]) d.box(sd * (iw - 0.25), 0, -D * 0.55 + 0.15, 0.5, ch - 0.7, 0.3, 12);
    if (eat) {
      d.fill = fill(0.75); d.m(M.plaster, scaleHex(wc, 0.9)).panel(-iw, 0, iw, ch, -D);
      d.m(M.tile, 0x8a9a90).quad([-iw + 0.01, 0, 0], [-iw + 0.01, 0, -D], [-iw + 0.01, 1.1, -D], [-iw + 0.01, 1.1, 0]);
      d.quad([iw - 0.01, 0, -D], [iw - 0.01, 0, 0], [iw - 0.01, 1.1, 0], [iw - 0.01, 1.1, -D]);
      d.fill = fill(1.1);
      for (let k = 0; k < 3; k++) { const sd = k % 2 ? 1 : -1, z = -1.4 - k * 1.5; if (z < -D + 2.4) break; dining(site, d, sd * (iw - 1.0), z, { inside: true, fill: 0.6 }); pendant(d, sd * (iw - 1.0), 2.2, z, ch); }
      for (let k = 0; k < 2; k++) d.in(d.f.at(iw - 0.02, 1.5, -2 - k * 1.2, -Math.PI / 2), () => d.img(site.img(t === 'food' ? 'menu' : 'art', u.i + k), 0.3).panel(-0.35, 0, 0.35, t === 'food' ? 1.0 : 0.5, 0));
      // Serving counter across the back with a lit menu strip.
      d.m(M.timber, 0x5a3a24).box(0, 0, -D + 1.3, iw * 1.5, 1.0, 0.6); d.m(M.marble, 0xd8d0c0).box(0, 1.0, -D + 1.3, iw * 1.55, 0.05, 0.7, 0);
      for (let k = -1; k <= 1; k++) d.img(site.img('dish', u.i + k + 1), 1.0, S.screen).panel(k * 1.0 - 0.45, 1.9, k * 1.0 + 0.45, 2.55, -D + 0.03);
      d.img(site.img('fridge', 0), 0.8, S.screen).panel(iw - 1.0, 0, iw - 0.2, 1.8, -D + 0.05);
      site.person(d.f, -0.4, -D + 0.7, 0, 'work', { inside: true });
    } else {
      d.fill = fill(0.8); d.m(M.plaster, wc).panel(-iw, 0, iw, ch, z1 - z0, 0.7, 1);
      d.fill = fill(1.1);
      if (t === 'silk') { rack(site, d, -iw + 0.4, -2.2, 3, Math.PI / 2); rack(site, d, iw - 0.4, -2.2, 3, Math.PI / 2); for (let k = 0; k < 8; k++) d.img(site.img('garment', k)).panel(-iw + k * (iw / 4), 0.3, -iw + (k + 1) * (iw / 4) - 0.03, 2.4, -D + 0.05); display(site, d, 0, -3.2, 1.3, 1); }
      else if (t === 'hall') { d.m(M.timber, 0x4a3424).box(0.4, 0, -D + 1.5, 1.6, 1.05, 0.6); d.img(site.img('art', u.i), 0.2).panel(-1, 1.3, 1, 2.6, -D + 0.03); d.m(M.concrete, 0x8a8680); for (let k = 0; k < 8; k++) d.bx(-iw, 0, -1.5 - k * 0.3 - 0.3, -iw + 1.0, 0.18 * (k + 1), -1.5 - k * 0.3, 8); }
      else { shelf(site, d, -iw, -2.2, 3.4, 2.2, -1, Math.PI / 2); shelf(site, d, iw, -2.2, 3.4, 2.2, -1, -Math.PI / 2); d.q = 0.6; shelf(site, d, 0, -D, iw * 2 - 0.6, 2.4, -1); d.q = 1; display(site, d, 0, -2.8, 1.3); site.person(d.f, -0.9, -1.6, -Math.PI / 2, 'browse', { inside: true }); }
      for (let z = -1.2; z > -D; z -= 2) d.glow(lc, 5).bx(-0.6, ch - 0.26, z - 0.08, 0.6, ch - 0.22, z + 0.08, 4);
    }
  }
  // Spill into the five-foot way and onto the street.
  site.lamp(u.f.p(0, 2.6, z0 + 0.9), lc, 8 * gain, 8);
  site.lamp(u.f.p(0, 2.4, 0.6), lc, 20 * gain, 10, u.f.z);
  g.glow(lc, 6).bx(-0.3, CE + 0.08, -1.3, 0.3, CE + 0.13, -1.1, 4);
}

function frontage(site: Site, u: Unit, T: Tenant, REC: number, FL: number) {
  const r = site.rng, hw = u.w / 2, ap = u.apron, near = u.near ?? -1;
  const g = site.g('props'); g.f = u.f.at(0, FL, 0);
  const out = site.g('detail'); out.f = u.f;
  const zIn = -REC + 0.8, zo = Math.max(0.8, Math.min(1.2, ap * 0.5)), room = ap > 1.5;
  // Boards turn toward drivers coming down the street.
  const face = near * 1.0;
  if (T.awn) awning(site, g, -hw + 0.2, hw - 0.2, 3.05, 0.02, Math.max(0.6, Math.min(1.6, ap - 0.2)), hex(T.awn), false);
  if (T.lant) for (const sx of [-hw * 0.5, 0, hw * 0.5]) { g.flat(0x111111).rod([sx, 3.0, -0.6], [sx, 3.7, -0.6], 0.01, 3); lantern(g, sx, 2.85, -0.6, 0.22, hex(T.lant), 1, 2.2); }
  const seat = { chair: T.chair ? hex(T.chair) : 0x4a4038, fill: 0.55 };
  const m = u.i % 3;
  switch (T.front) {
    case 'menu':
      lectern(site, g, -near * 0.9, -0.8, face * 0.6, m);
      if (room) { banner(site, out, near * (hw - 0.7), zo, face, T.hoard ?? 6 + (u.i % 2)); aframe(site, out, -near * (hw - 0.9), zo, face, m); }
      else aframe(site, g, near * (hw - 0.9), -0.8, face, m);
      site.person(g.f, near * 0.4, -1.2, face * 0.5, r.pick(['wait', 'look', 'phone']), { style: 'staff' });
      break;
    case 'tables':
      dining(site, g, -hw + 1.3, zIn, seat);
      if (room) { dining(site, out, -near * (hw - 1.4), zo, seat); aframe(site, out, near * (hw - 0.8), zo, face, T.k === 'cafe' ? 3 + m : m); }
      else dining(site, g, hw - 1.3, zIn, seat);
      break;
    case 'goods':
      display(site, g, -hw + 1.3, zIn, 1.5, 3);
      shelf(site, g, hw - 1.1, -REC + 0.05, 1.2, 1.8);
      if (room) { spinner(site, out, near * (hw - 0.8), zo); display(site, out, -near * (hw - 1.4), zo, 1.5, 2); site.person(out.f, 0, zo, -near * 1.5, 'browse'); }
      break;
    case 'silk':
      rack(site, g, -hw + 1.3, zIn, 1.4);
      plant(site, g, hw - 0.7, -0.7, 1.2, 0);
      site.person(g.f, 0.3, -1.0, 0.6, 'selfie');
      break;
    default:
      if (T.k !== 'hall') plant(site, g, -near * (hw - 0.7), -0.7, 1.2, 1);
      if (r.p(0.6)) site.person(g.f, r.r(-1, 1), -1.1, r.r(-1.5, 1.5), r.pick(['phone', 'look', 'lean', 'wait']));
  }
  if (site.hi && room && T.front === 'goods' && r.p(0.5)) carton(site, out, hw - 0.4, 0, 0.6);
}
