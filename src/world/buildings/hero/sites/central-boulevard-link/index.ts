// Glazed link bridge over Central Boulevard, from the Central Boulevard towers to the One Raffles Quay annexe.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame, HeroMesh, HeroSurface } from '../../api';
import type { HeroFinish } from '../../reflections';
import { r2, tileTint } from '../../finishmats';
import { FIT } from './fit';

// Plan in the frame of the towers landmark: x along the boulevard, z across it.
const C = Math.cos(-0.5719), SN = Math.sin(-0.5719);
const W = (x: number, z: number): Vec2 => [-161.87 + C * x + SN * z, 354.46 - SN * x + C * z];

const X0 = -21.2, DEPTH = FIT.width, Z0 = -23.2, Z1 = -82.2;
/** Heights above ground: soffit, deck, glass head, ceiling, roof. */
const SOF = FIT.clear, DECK = SOF + FIT.deck, HEAD = DECK + FIT.glassH, CEIL = HEAD + FIT.gap, ROOF = CEIL + FIT.roof, EAVE = FIT.eave;
/** Height of the pale lip over the sloped fascia. */
const LIP = 0.24;
const PIERS = [-33.5, -60.5];

/** s runs from the towers toward the annexe; d points out on the side traffic arrives from. */
const F: HeroFrame = frameOn(W(X0, Z0), W(X0, Z1));
const B: HeroFrame = frameOn(W(X0 - DEPTH, Z1), W(X0 - DEPTH, Z0));
const LEN = F.len;
const along = (z: number) => Z0 - z;

const FINISH: HeroFinish = {
  preset: 'kept',
  probes: [],
  clear: FIT.clearK,
  clearShade: FIT.shade,
  weather: 0.6,
  combine: true,
  lod1: false,
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Square tube between two points. */
function tube(m: HeroMesh, a: Vec3, b: Vec3, w: number) {
  const t = unit(sub(b, a)), u = unit(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(t, u), h = w / 2;
  const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const P = (p: Vec3, i: number): Vec3 => [0, 1, 2].map((j) => p[j] + (u[j] * c[i][0] + v[j] * c[i][1]) * h) as Vec3;
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(P(a, i), P(a, j), P(b, j), P(b, i)); }
}

const coat = (tint: Hex, rough = 0.5, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'aluminium', tint, rough, metal: 0, detail: 0.35, wear: 0.15, ...o });

function build(m: HeroMesh, lod: 0 | 1 | 2, g: number) {
  const near = lod === 0, r = new Rng(4300);
  const y0 = g + SOF, y1 = g + DECK, y2 = g + HEAD, y3 = g + CEIL, y4 = g + ROOF, yc = y1 - LIP, C = FIT.slope;
  const lift = FIT.bounce;
  const satin = (tile: string, c: Hex, k = 1): HeroSurface => near
    ? { mat: 'aluminium', tint: tileTint(c, 0.29), sculpt: tile, metal: FIT.metal, bounce: lift * k, age: 0.25, wear: 0.05 }
    : coat(c, 0.45, { bounce: lift * k });
  const fascia = coat(FIT.lip, 0.4, { metal: 0.1, bounce: 0.5, weather: 0.3, joints: [1.5, 0, 0.012, 0.35] });
  const steel = coat(FIT.steel, 0.45, { metal: 0.2, bounce: 0.3 });
  const steelIn = coat(FIT.steel, 0.5, { metal: 0.1, bounce: 0.5 });
  const bright: HeroSurface = { mat: 'steel-brushed', tint: '#c8ccce', rough: 0.3, bounce: 0.4 };
  const white: HeroSurface = { mat: 'paint', tint: FIT.pier, rough: 0.55, detail: 0.4, wear: 0.2, age: 0.4, weather: 0.6, bounce: 0.35 };
  const ceil: HeroSurface = near
    ? { mat: 'aluminium', tint: tileTint(FIT.ceiling, 0.4), sculpt: 'ceiling', glow: 1.2, glowColor: '#ffe6c4', bounce: 0.3, wear: 0.05 }
    : coat(FIT.ceiling, 0.5, { bounce: 0.3, glow: 0.25, glowColor: '#ffe6c4' });
  const floor: HeroSurface = near ? { mat: 'granite', tint: tileTint('#8c8a86', 0.4), sculpt: 'floor', bounce: 0.3, age: 0.4 } : { mat: 'granite', tint: '#8c8a86' };
  /** Panes differ in haze, so some bays mirror the sky while others show the street behind. */
  const panes: HeroSurface[] = [-1, -0.4, 0.3, 1].map((k) => ({ mat: 'glass-clear', tint: FIT.glass, transmit: FIT.transmit, frost: r2(Math.max(0.05, Math.min(0.49, FIT.frost + k * FIT.vary))) }));

  /** Horizontal sheet in the bridge's own axes, so the cassettes run square to it. */
  const sheet = (s0: number, s1: number, d0: number, d1: number, y: number, down: boolean) => {
    const P = (s: number, d: number) => at(F, s, y, d), uv = (s: number, d: number): Vec2 => [s, -d];
    if (down) m.raw([P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1)], Array(4).fill([0, -1, 0]), [uv(s0, d0), uv(s1, d0), uv(s1, d1), uv(s0, d1)], [0, 1, 2, 0, 2, 3]);
    else m.raw([P(s0, d1), P(s1, d1), P(s1, d0), P(s0, d0)], Array(4).fill([0, 1, 0]), [uv(s0, d1), uv(s1, d1), uv(s1, d0), uv(s0, d0)], [0, 1, 2, 0, 2, 3]);
  };
  /** Strip along the span from (d0, h0) to (d1, h1) of frame f, showing rows v0..v1 of its tile. */
  const strip = (f: HeroFrame, d0: number, h0: number, d1: number, h1: number, v0 = 0, v1 = 1) => {
    const l = Math.hypot(d1 - d0, h1 - h0), o = (h1 - h0) / l, n: Vec3 = [f.n[0] * o, (d0 - d1) / l, f.n[1] * o];
    m.raw([at(f, 0, h0, d0), at(f, LEN, h0, d0), at(f, LEN, h1, d1), at(f, 0, h1, d1)], [n, n, n, n], [[0, v0], [LEN, v0], [LEN, v1], [0, v1]], [0, 1, 2, 0, 2, 3]);
  };

  // deck: a thin pale lip over a sloped fascia and the panelled soffit
  m.use(satin('soffit', FIT.soffit)); strip(F, -DEPTH + C, y0, -C, y0);
  m.use(satin('fascia', FIT.fascia));
  for (const f of [F, B]) strip(f, -C, y0, 0.12, yc);
  m.use(fascia); m.box(F, 0, yc, -DEPTH - 0.12, LEN, y1, 0.12, 3 | 16);
  if (lod < 2) { m.use(floor); sheet(0, LEN, -DEPTH, 0, y1 + 0.01, false); }

  // roof with a deep eave, chamfered underneath
  const ch = 0.25, ym = y3 + FIT.roof * 0.35;
  m.use(ceil); sheet(0, LEN, -DEPTH - EAVE + ch, EAVE - ch, y3, true);
  m.use(satin('eave', FIT.eavec, 0.8));
  for (const f of [F, B]) { strip(f, EAVE - ch, y3, EAVE, ym, 0, 0.35); strip(f, EAVE, ym, EAVE, y4, 0.35, 1); }
  m.use({ mat: 'roof', tint: '#7e8082', wear: 0.4 }); sheet(0, LEN, -DEPTH - EAVE, EAVE, y4, false);

  // round piers under broad, shallow cross heads
  const mid = -DEPTH / 2;
  for (const z of PIERS) {
    const s = along(z), p = at(F, s, 0, mid), hy = y0 - 0.6, hw = DEPTH / 2 - C + 0.2, R = 0.7;
    m.use(white); m.cyl(p[0], p[2], R, g - 0.5, hy + 0.1, near ? 24 : lod === 1 ? 10 : 6, R, false);
    if (near) {
      m.use({ mat: 'granite', tint: '#6e6e6c', wear: 0.4, age: 0.6 }); m.cyl(p[0], p[2], R + 0.04, g - 0.5, g + 0.45, 24);
      m.use(white);
      const prof: Vec2[] = [[mid - hw, y0 - 0.22], [mid - 1.1, hy], [mid + 1.1, hy], [mid + hw, y0 - 0.22]];
      const a = s - 0.8, b = s + 0.8;
      for (let i = 0; i < 3; i++) {
        const [d0, h0] = prof[i], [d1, h1] = prof[i + 1];
        m.quad(at(F, a, h0, d0), at(F, b, h0, d0), at(F, b, h1, d1), at(F, a, h1, d1));
      }
      m.box(F, a, y0 - 0.22, mid - hw, b, y0 + 0.15, mid + hw, 3);
      const cap = (q: number): Vec3[] => [...prof.map(([d, h]) => at(F, q, h, d)), at(F, q, y0 + 0.15, mid + hw), at(F, q, y0 + 0.15, mid - hw)];
      m.poly(cap(a)); m.poly(cap(b).reverse());
      // bearing gap where the head meets the soffit
      m.use(coat('#3a3c3e', 0.6)); m.box(F, a - 0.06, y0 - 0.08, mid - hw + 0.4, b + 0.06, y0, mid + hw - 0.4, 12);
    } else m.box(F, s - 0.8, hy, mid - hw, s + 0.8, y0 + 0.15, mid + hw, 47);
  }

  // landings: clad collars where the deck meets each building
  const collar = coat('#a4a8aa', 0.5, { joints: [1.5, 1.2, 0.015, 0.4], bounce: 0.2 });
  m.use(collar);
  for (const [a, b] of [[0, 1.2], [LEN - 1.5, LEN]]) m.box(F, a, y1, -DEPTH - 0.1, b, y3, 0.1, 15);

  const s0 = 1.2, s1 = LEN - 1.5, nb = Math.round((s1 - s0) / FIT.bay), bw = (s1 - s0) / nb;

  if (lod === 2) {
    for (const f of [F, B]) m.pane(f, 0, y1, LEN, y3, -0.1, { room: 'lobby', tint: '#6f8f8c', lit: 0.5, kelvin: 3500, reflect: 0.4, cell: [FIT.bay, 4], litShare: 1, bars: [3, 1], frame: [0, 0.1], frameColor: '#5c6166' });
    return;
  }

  const centre = along((PIERS[0] + PIERS[1]) / 2), rails = [y1 + 0.65, y2 - 0.4];
  for (const f of [F, B]) {
    const a0f = f === F ? s0 : LEN - s1, a1f = f === F ? s1 : LEN - s0;
    if (near) {
      // haze drifts along the span and jumps a little from pane to pane
      const gw = bw / 3;
      for (let i = 0; i < nb * 3; i++) {
        const t = 1.5 + 1.3 * Math.sin(i * 0.42 + (f === F ? 0 : 2)) + r.range(-0.8, 0.8);
        m.use(panes[Math.max(0, Math.min(3, Math.round(t)))]);
        m.rect(f, a0f + i * gw, y1 + 0.1, a0f + (i + 1) * gw, y2, -0.05);
      }
    } else { m.use({ mat: 'glass-clear', tint: '#6f9a96', frost: 0.35 }); m.rect(f, a0f, y1 + 0.1, a1f, y2, -0.05); }
    // kerb and head channel
    m.use(fascia); m.box(f, a0f, y1, -0.2, a1f, y1 + 0.1, -0.0, near ? 19 : 1);
    m.use(steel); m.box(f, a0f, y2 - 0.03, -0.12, a1f, y2 + 0.04, -0.02, near ? 51 : 1);
    for (let i = 0; i <= nb; i++) {
      const s = a0f + i * bw;
      m.use(steelIn); m.box(f, s - 0.12, y1, -0.6, s + 0.12, y3, -0.34, near ? 15 : 3);
      // slender ties fall toward mid-span on the near truss
      if (i < nb && f === F) {
        const up = s + bw / 2 > centre;
        tube(m, at(f, s + 0.15, up ? y1 + 0.15 : y3 - 0.3, -0.46), at(f, s + bw - 0.15, up ? y3 - 0.3 : y1 + 0.15, -0.46), near ? 0.06 : 0.1);
      }
      if (!near || i === nb) continue;
      // seams and spider fittings
      const pw = bw / 3;
      for (let j = 0; j < 3; j++) {
        const q = s + j * pw;
        if (j) { m.use({ mat: 'paint', tint: '#3e4c4c', detail: 0, rough: 0.5 }); m.rect(f, q - 0.012, y1 + 0.1, q + 0.012, y2, -0.04); }
        m.use(bright);
        for (const h of rails) {
          m.box(f, q - 0.16, h - 0.025, -0.04, q + 0.16, h + 0.025, -0.01, 17);
          for (const o of [-0.14, 0.14]) m.box(f, q + o - 0.04, h - 0.04, -0.04, q + o + 0.04, h + 0.04, 0, 1);
        }
      }
    }
    // rails carrying the fittings
    m.use(bright);
    for (const h of rails) m.box(f, a0f, h - 0.03, -0.22, a1f, h + 0.03, -0.16, near ? 51 : 1);
    // longitudinal girder under the roof
    m.use(steelIn); m.box(f, a0f, y3 - 0.3, -0.6, a1f, y3, -0.34, near ? 35 : 33);
  }
  // cross beams under the roof
  m.use(steelIn);
  for (let i = 0; i <= nb; i++) { const s = s0 + i * bw; m.box(F, s - 0.08, y3 - 0.22, -DEPTH + 0.6, s + 0.08, y3, -0.6, 44); }

  if (!near) return;
  // the height limit sign hangs under the lip, laid on the sloped fascia
  const c = along(-47), run = (C + 0.12) / (yc - y0), ha = yc - 0.06, hb = y0 + 0.02, da = 0.12 - 0.06 * run + 0.04, db = da - (ha - hb) * run, hw = 0.32;
  m.use({ mat: 'paint', sculpt: 'sign', wear: 0.05, bounce: 0.5 });
  for (const [f, q] of [[F, c], [B, LEN - c]] as [HeroFrame, number][]) m.quad(at(f, q - hw, hb, db), at(f, q + hw, hb, db), at(f, q + hw, ha, da), at(f, q - hw, ha, da));
  for (let s = 4; s < LEN - 2; s += 7) m.light({ pos: at(F, s, y3 - 0.8, mid), color: '#ffe6c4', intensity: 0.5 + r.next() * 0.1, range: 9, spill: false });
}

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [W(x0, z0), W(x1, z0), W(x1, z1), W(x0, z1)];

export const SITE: HeroBuilding[] = [defineHero({
  id: 'central-boulevard-link',
  replaces: ['w1075230984'],
  sculpt: FIT.atlas,
  finish: FINISH,
  shadowInset: 0.2,
  collision: (b) => {
    const g = b[0]?.groundY ?? 4, x = X0 - DEPTH / 2;
    return [{ ring: rect(X0 - DEPTH, Z1, X0, Z0), y0: g + SOF, y1: g + ROOF }, ...PIERS.map((z) => ({ ring: rect(x - 0.6, z - 0.6, x + 0.6, z + 0.6), y0: g - 1, y1: g + SOF }))];
  },
  build({ m, lod, b }) { build(m, lod, b[0]?.groundY ?? 4); },
})];
