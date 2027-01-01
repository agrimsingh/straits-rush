// Individual treatment of the named bridges on the river and the bay.
import { clamp, hash, lerp, smooth } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import type { SurfaceName } from '../kit/surfaces';
import { along as axisT, phase, ribSpan, sAt, type Axis } from './axis';
import { along, cutAt, girder, noEdge, noPara, open, outer, parapet, profile, runs, SG, thin, drawSupport, type Build, type Custom } from './decks';
import { bayfrontEdge, esplanadeEdge, esplanadeMasts, newEdges, upper } from './edges';
import { P, PA, staOf, type Deck, type Sta, type Support } from './model';
import { ball, beam, block, column, litQuad, mound, pipe, plinth, quad, ribbon, strip, strut, tri, type V3 } from './shape';
import { seenBelow, viaductBody, viaductParapet, viaductPier } from './sheares';
import { AMBER, BARRIER, BLOOM, BLUE, CAST, COOL, GREEN, LAMP, LED, lit, PLAIN, SCALLOP, TIDE, WARM, WASH_CHANNEL } from './wash';

type Pt3 = [number, number, number];
type Prof = [number, number, number][];
/** Station with its position in the shared span layout. */
interface Sec extends Sta { t: number; span: number; /** 1 at piers, 0 at midspan */ h: number }

const wash = (b: Build) => b.ctx.mesh(WASH_CHANNEL);
const cast = (m: MeshBuilder, light: number, finish = CAST, strength = 0, gain = 1.25, tint = 0xffffff) => lit(m, 'concrete', light, finish, tint, strength, gain);
const lamp = (m: MeshBuilder, light: number, strength: number) => lit(m, 'paint', light, LAMP, 0xffffff, strength);

/** Dense sections along the edge, cut exactly at piers. */
function sections(b: Build, d: Deck, ax: Axis, per: number, marks: number[] = [0.05, 0.95], approach = 12): Sec[] {
  const e = d.e, city = b.ctx.city, ts: number[] = [];
  const ta = axisT(ax, e.pts[0], e.pts[2]), tb = axisT(ax, e.pts[e.pts.length - 3], e.pts[e.pts.length - 1]);
  const lo = Math.min(ta, tb), hi = Math.max(ta, tb), n = ax.piers.length - 1;
  for (let i = 0; i < n; i++) {
    const L = ax.piers[i + 1] - ax.piers[i];
    const ph = [0, ...marks];
    // denser near the piers where the arch steepens
    for (let k = 1; k < per; k++) {
      const p = 0.5 - 0.5 * Math.cos((Math.PI * k) / per);
      if (marks.every((q) => Math.abs(q - p) > 0.012)) ph.push(p);
    }
    for (const p of ph) ts.push(ax.piers[i] + p * L);
  }
  ts.push(ax.piers[n]);
  for (const [a, c] of [[lo, ax.piers[0]], [ax.piers[n], hi]]) { const k = Math.max(1, Math.ceil((c - a) / approach)); for (let i = 1; i < k; i++) ts.push(lerp(a, c, i / k)); }
  const ss = [0, e.length];
  for (const t of ts) if (t > lo + 0.3 && t < hi - 0.3) { const s = sAt(ax, e, t); if (s !== null && s > 0.3 && s < e.length - 0.3) ss.push(s); }
  ss.sort((p, q) => p - q);
  let j = 0;
  return ss.map((s) => {
    while (j < d.sta.length - 2 && d.sta[j + 1].s < s) j++;
    const A = d.sta[j], B = d.sta[j + 1], f = clamp((s - A.s) / (B.s - A.s || 1), 0, 1);
    const st = staOf(city, city.at(e.id, s)) as Sec;
    if (s > 0 && s < e.length) { st.lx = lerp(A.lx, B.lx, f); st.lz = lerp(A.lz, B.lz, f); }
    st.side = [0, 1].map((q) => {
      const a = A.side[q], c = B.side[q], near = f < 0.5 ? a : c;
      return (a.join < 0) === (c.join < 0) ? { ...near, k: lerp(a.k, c.k, f), o: lerp(a.o, c.o, f), dy: lerp(a.dy, c.dy, f) } : { ...near };
    }) as Sta['side'];
    st.t = axisT(ax, st.x, st.z);
    const inside = st.t > ax.piers[0] - 0.2 && st.t < ax.piers[n] + 0.2;
    const [i, p] = inside ? phase(ax, clamp(st.t, ax.piers[0] + 0.01, ax.piers[n] - 0.01)) : [-1, 0];
    st.span = i;
    st.h = i < 0 ? 0 : Math.abs(p * 2 - 1);
    return st;
  });
}

const live = (b: Build, r: Sec[], each: (r: Sec[]) => void) => runs(b.ctx, r, (s) => !cutAt(b, s), each);
const pair = (a: number, c = a): [number, number] => [a, c];

function under(b: Build, r: Sta[]) {
  if (b.lod === 2) return;
  b.m.use('concrete', 0xc8c8c4);
  ribbon(b.m, r, (i) => [P(r[i], -outer(r[i], 1), -0.1 + Math.min(0, r[i].side[1].dy)), P(r[i], outer(r[i], 0), -0.1 + Math.min(0, r[i].side[0].dy))], 0, 1);
}

/** Girder whose underside hangs to `low(s)`. `inset` and `batter` shape the web from springing to crown. */
function haunched(b: Build, r: Sec[], w: MeshBuilder, o: { edge: number; low: (s: Sec) => number; inset: (s: Sec) => number; batter: (s: Sec) => number; glow: (s: Sec) => number; light: number; gain?: number; finish?: number }) {
  const set = () => cast(w, o.light, o.finish ?? CAST, 0, o.gain ?? 1.1);
  for (const q of [0, 1]) {
    const sg = SG[q], L = (s: Sec, k = 0) => sg * Math.max(0.3, outer(s, q) - (open(s, q) ? k : -0.01));
    const top = (s: Sec) => (open(s, q) ? s.side[q].top - 0.03 : -0.12 + s.side[q].dy);
    const midY = (s: Sec) => (open(s, q) ? s.y - o.edge - (b.lod ? 0.1 : 0) : o.low(s));
    const webTop = (s: Sec) => PA(s, L(s, o.inset(s)), open(s, q) ? Math.max(o.low(s), midY(s) - 0.1) : o.low(s));
    set();
    if (b.lod === 2) ribbon(w, r, (i) => [P(r[i], L(r[i]), top(r[i])), webTop(r[i])], sg, -0.5, 0.9, 0.7, 0, (i) => [o.glow(r[i]) * 0.5, o.glow(r[i])]);
    else {
      ribbon(w, r, (i) => [P(r[i], L(r[i]), top(r[i])), PA(r[i], L(r[i]), midY(r[i]))], sg, 0, 1, 0.95, 0, (i) => [o.glow(r[i]) * 0.3, o.glow(r[i]) * 0.6]);
      ribbon(w, r, (i) => [PA(r[i], L(r[i]), midY(r[i])), webTop(r[i])], sg * 0.2, -1, 0.8, 0.55, 1, (i) => [o.glow(r[i]) * 0.8, o.glow(r[i])]);
    }
    ribbon(w, r, (i) => [webTop(r[i]), PA(r[i], L(r[i], o.inset(r[i]) + o.batter(r[i])), o.low(r[i]))], sg, -0.4, 0.6, 0.85, 2, (i) => [o.glow(r[i]), o.glow(r[i]) * 1.1]);
  }
  set();
  const S = (s: Sec, q: number) => PA(s, SG[q] * Math.max(0.3, outer(s, q) - (open(s, q) ? o.inset(s) + o.batter(s) : -0.01)), o.low(s));
  ribbon(w, r, (i) => [S(r[i], 0), S(r[i], 1)], 0, -1, 0.7, 0.6, 0, (i) => [o.glow(r[i]), o.glow(r[i])]);
}

const arc = (s: Sec, k = 2) => s.h ** k;
/** Longitudinal ribs under a slab. */
function ribs(w: MeshBuilder, r: Sta[], count: number, depth: (s: Sta) => number, slab: number, glow: (s: Sta) => number) {
  const gl = (k: number, k2: number) => (i: number): [number, number] => [glow(r[i]) * k, glow(r[i]) * k2];
  const lit0 = gl(1.15, 1.15), lit1 = gl(1.1, 0.7);
  for (let k = 0; k < count; k++) {
    const f = -1 + (2 * (k + 0.5)) / count;
    const at = (s: Sta, o: number, top: boolean) => { const l = f * s.side[f > 0 ? 0 : 1].k + o; return PA(s, l, s.y - (top ? slab : depth(s))); };
    ribbon(w, r, (i) => [at(r[i], -0.2, false), at(r[i], 0.2, false)], 0, -1, 0.75, 0.75, 0, lit0);
    for (const sg of SG) ribbon(w, r, (i) => [at(r[i], sg * 0.2, false), at(r[i], sg * 0.25, true)], sg, 0, 0.8, 0.45, 0, lit1);
  }
}

/** Approaches beyond the outer piers are carried on solid fill. */
function approach(b: Build, d: Deck, r: Sec[], w: MeshBuilder, light: number) {
  const city = b.ctx.city;
  for (const q of [0, 1]) {
    const sg = SG[q], L = (s: Sec) => sg * (outer(s, q) - 0.05);
    runs(b.ctx, r, (s, t) => open(s, q) && open(t, q), (run) => {
      cast(w, light, TIDE, 0, 1.1);
      const foot = (s: Sec) => { const p = P(s, L(s)); return Math.min(s.y - 0.3, (city.isLandFast(p[0], p[2]) ? city.ground(p[0], p[2]) : city.data.waterY) - 1.2); };
      strip(w, run, (i) => [PA(run[i], L(run[i]), foot(run[i])), P(run[i], L(run[i]), run[i].side[q].top - 0.03)], sg, 0, { ao: [0.6, 1] });
      if (b.lod === 0 && d.style !== 'elgin') along(run, q, 8, (s, o, k, n) => {
        if (k === 0 || k === n) return;
        const p = P(s, sg * (o + 0.45));
        block(w, p[0], p[2], s.dx, s.dz, 0.4, 0.15, p[1] - 4, p[1] - 0.05, 0, 0.6);
      });
    });
  }
}

/** Thin deck slab with a fascia on open sides. */
function slab(b: Build, r: Sec[], w: MeshBuilder, o: { edge: number; deep: number; inset: number; light: number; gain: number; fascia: (s: Sec) => [number, number]; soffit: (s: Sec) => [number, number]; finish?: number; led?: number }) {
  const fin = o.finish ?? CAST;
  for (const q of [0, 1]) {
    const sg = SG[q];
    runs(b.ctx, r, (s, t) => open(s, q) && open(t, q), (run) => {
      const L = (s: Sec, k = 0) => sg * (outer(s, q) - k);
      cast(w, o.light, fin, 0, o.gain);
      strip(w, run, (i) => [P(run[i], L(run[i]), run[i].side[q].top - 0.02), P(run[i], L(run[i]), -o.edge)], sg, 0, { ao: [1, 0.9], glow: (i) => o.fascia(run[i]) });
      strip(w, run, (i) => [P(run[i], L(run[i]), -o.edge), P(run[i], L(run[i], o.inset), -o.deep)], sg * 0.1, -1, { ao: [0.8, 0.5], glow: (i) => o.soffit(run[i]) });
      if (o.led) {
        // continuous fitting tucked under the fascia
        lamp(w, o.light, o.led * (b.lod ? 0.6 : 1));
        const t = b.lod ? 0.22 : 0.1;
        strip(w, run, (i) => [P(run[i], L(run[i], -0.03), -o.edge + t), P(run[i], L(run[i], -0.03), -o.edge)], sg, -0.3);
      }
    });
  }
  cast(w, o.light, fin, 0, o.gain);
  const S = (s: Sec, q: number) => P(s, SG[q] * (open(s, q) ? outer(s, q) - o.inset : outer(s, q)), -o.deep);
  strip(w, r, (i) => [S(r[i], 0), S(r[i], 1)], 0, -1, { ao: [0.5, 0.5], glow: (i) => pair(o.soffit(r[i])[1]) });
}

// ---------------------------------------------------------------- Esplanade

const ESP_SLAB = 0.55, ESP_GAP = 0.56;
const espSpring = (wy: number, y: number) => Math.min(wy + 0.9, y - 2.4);
/** The single broad arch rib under each carriageway: [centre, half width at the crown]. */
function espRib(s: Sta): [number, number] {
  const e = (q: number) => (open(s, q) ? outer(s, q) - 2.2 : Math.min(s.side[q].o, s.side[q].k) - 0.8);
  return [(e(0) - e(1)) / 2, Math.max(1, (e(0) + e(1)) / 2)];
}

function esplanadeBody(b: Build, _d: Deck, r: Sec[], w: MeshBuilder) {
  const wy = b.ctx.city.data.waterY, lod = b.lod;
  const low = (s: Sec) => lerp(s.y - 1.9, espSpring(wy, s.y), Math.min(1, s.h / 0.97) ** 2.3);
  const top = (s: Sec) => {
    const ceil = s.y - ESP_SLAB + 0.02;
    if (s.h <= ESP_GAP) return ceil;
    return Math.max(low(s) + 1.1, lerp(ceil, espSpring(wy, s.y) + 1.3, (s.h - ESP_GAP) / (1 - ESP_GAP)));
  };
  // green uplights graze the lower legs of each arch
  const green = (s: Sec) => smooth(0.55, 0.85, s.h) * (1 - 0.5 * smooth(0.92, 1, s.h));
  slab(b, r, w, { edge: 0.35, deep: ESP_SLAB, inset: 2.2, light: COOL, gain: 1.25, led: 2.4, fascia: () => [0.05, 0.5], soffit: (s) => [0.65, 0.1 + 0.2 * s.h] });
  const rib = r.map(espRib);
  // the web leans in toward the soffit and narrows toward the pier
  const up = (i: number) => rib[i][1] * (1 - 0.12 * r[i].h), dn = (i: number) => rib[i][1] * (0.82 - 0.3 * r[i].h);
  const at = (i: number, o: number, y: number) => PA(r[i], rib[i][0] + o, y);
  const ch = lod === 0 && (upper(b) || !newEdges(r[r.length >> 1])) ? 0.2 : 0;
  for (const q of [0, 1]) {
    const f = SG[q], seen = open(r[r.length >> 1], q);
    cast(w, seen ? GREEN : COOL, CAST, 0, 1.2);
    const g = (s: Sec) => (seen ? green(s) * 1.15 : 0.15 + 0.3 * s.h);
    strip(w, r, (i) => [at(i, f * dn(i), low(r[i]) + ch), at(i, f * up(i), top(r[i]) - ch)], f, -0.2, { ao: [0.95, 0.75], glow: (i) => [g(r[i]), g(r[i]) * 0.35] });
    if (ch) {
      strip(w, r, (i) => [at(i, f * (dn(i) - ch), low(r[i])), at(i, f * dn(i), low(r[i]) + ch)], f, -1, { ao: [0.9, 0.95], glow: (i) => pair(g(r[i])) });
      cast(w, COOL, CAST, 0, 1.5);
      strip(w, r, (i) => [at(i, f * up(i), top(r[i]) - ch), at(i, f * (up(i) - ch), top(r[i]))], f, 1, { ao: [1, 1], glow: (i) => pair(0.25 * r[i].h) });
    }
  }
  cast(w, COOL, CAST, 0, 1.3);
  strip(w, r, (i) => [at(i, -dn(i) + ch, low(r[i])), at(i, dn(i) - ch, low(r[i]))], 0, -1, { ao: [0.75, 0.75], glow: (i) => pair(0.2 + 0.5 * r[i].h) });
  if (lod < 2) strip(w, r, (i) => [at(i, -up(i) + ch, top(r[i])), at(i, up(i) - ch, top(r[i]))], 0, 1, { ao: [0.55, 0.55], glow: (i) => pair(0.15 * r[i].h) });
}

// ---------------------------------------------------------------- Bayfront

const bayDeep = (s: Sec) => 1.25 + 0.75 * arc(s, 2.5);
const bayGlow = (s: Sec) => 0.15 + 0.8 * s.h ** 2;
const bayInset = 2.6;

function bayfrontBody(b: Build, d: Deck, r: Sec[], w: MeshBuilder) {
  const lod = b.lod, gain = 1.3;
  slab(b, r, w, { edge: 0.4, deep: 0.55, inset: bayInset, light: AMBER, gain, finish: lod < 2 ? SCALLOP : CAST, fascia: () => [0.1, 0.45], soffit: (s) => [0.55 + 0.4 * s.h, 0.4 + 0.6 * s.h] });
  const web = (s: Sec, q: number, k = 0) => SG[q] * Math.max(0.5, outer(s, q) - (open(s, q) ? bayInset + k : 0));
  for (const q of [0, 1]) {
    const sg = SG[q];
    runs(b.ctx, r, (s, t) => open(s, q) && open(t, q), (run) => {
      cast(w, AMBER, CAST, 0, gain);
      strip(w, run, (i) => [P(run[i], web(run[i], q), -0.55), P(run[i], web(run[i], q, 0.5), -bayDeep(run[i]))], sg, -0.3, { ao: [0.5, 0.85], glow: (i) => [bayGlow(run[i]) * 0.7, bayGlow(run[i])] });
      if (lod === 0) {
        // transverse cantilever ribs under the wing
        along(run, q, upper(b) ? 3 : b.fine ? 4 : 6, (s, o, k, n) => {
          if (k === n) return;
          const y0 = -s.side[q].top, g = 0.55 + 0.5 * (s as Sec).h;
          const A = (l: number, y: number, a: number) => { const p = P(s, sg * l, y0 + y); return [p[0] + s.dx * a, p[1], p[2] + s.dz * a]; };
          const li = o + 0.45 - bayInset - 0.1, lo = o + 0.3;
          for (const f of SG) litQuad(w, [A(li, -1.2, f * 0.16), A(lo, -0.55, f * 0.13), A(lo, -0.38, f * 0.13), A(li, -0.5, f * 0.16)], [g, g * 0.8, g * 0.6, g * 0.6], s.dx * f, 0, s.dz * f, [0.7, 0.9, 0.7, 0.5]);
          litQuad(w, [A(li, -1.2, -0.16), A(li, -1.2, 0.16), A(lo, -0.55, 0.13), A(lo, -0.55, -0.13)], [g * 1.1, g * 1.1, g, g], s.lx * sg * 0.3, -1, s.lz * sg * 0.3);
        });
      }
    });
  }
  cast(w, AMBER, CAST, 0, gain);
  strip(w, r, (i) => [P(r[i], web(r[i], 0, 0.5), -bayDeep(r[i])), P(r[i], web(r[i], 1, 0.5), -bayDeep(r[i]))], 0, -1, { ao: [0.7, 0.6], glow: (i) => pair(bayGlow(r[i]) * 0.9) });
  if (lod === 0) ribs(w, r, upper(b) ? clamp(Math.round(d.e.width / 3.5), 2, 4) : 2, (s) => bayDeep(s as Sec) + 0.35, 1.2, (s) => bayGlow(s as Sec));
}

// ---------------------------------------------------------------- Elgin

const ELG = 1.6;
function elginBody(b: Build, _d: Deck, r: Sec[], w: MeshBuilder) {
  const lod = b.lod;
  // curved haunches where the deck meets the abutments
  const deep = (s: Sec) => 0.9 + 1.3 * smooth(0.72, 1, s.h) ** 1.5;
  slab(b, r, w, { edge: 0.35, deep: 0.45, inset: 0.9, light: BLUE, gain: ELG, finish: lod < 2 ? SCALLOP : CAST, fascia: () => [0.15, 0.45], soffit: () => [0.9, 0.7] });
  const web = (s: Sec, q: number) => SG[q] * (outer(s, q) - (open(s, q) ? 0.9 : 0));
  cast(w, BLUE, lod < 2 ? SCALLOP : CAST, 0, ELG);
  for (const q of [0, 1]) runs(b.ctx, r, (s, t) => open(s, q) && open(t, q), (run) => {
    strip(w, run, (i) => [P(run[i], web(run[i], q), -0.45), P(run[i], web(run[i], q), -deep(run[i]))], SG[q], 0, { ao: [0.6, 0.9], glow: () => [1.1, 0.5] });
    if (lod === 0) along(run, q, 1.5, (s, o, k, n) => {
      if (k === n) return;
      const y0 = -s.side[q].top, sg = SG[q];
      const A = (l: number, y: number, a: number) => { const p = P(s, sg * l, y0 + y); return [p[0] + s.dx * a, p[1], p[2] + s.dz * a]; };
      const li = o - 0.5, lo = o + 0.42;
      for (const f of SG) litQuad(w, [A(li, -0.95, f * 0.18), A(lo, -0.55, f * 0.18), A(lo, -0.33, f * 0.18), A(li, -0.4, f * 0.18)], [0.7, 0.6, 0.5, 0.6], s.dx * f, 0, s.dz * f);
      litQuad(w, [A(li, -0.95, -0.18), A(li, -0.95, 0.18), A(lo, -0.55, 0.18), A(lo, -0.55, -0.18)], [0.8, 0.8, 0.7, 0.7], 0, -1, 0);
      litQuad(w, [A(lo, -0.55, -0.18), A(lo, -0.55, 0.18), A(lo, -0.33, 0.18), A(lo, -0.33, -0.18)], [0.5, 0.5, 0.5, 0.5], s.lx * sg, 0, s.lz * sg);
    });
  });
  strip(w, r, (i) => [P(r[i], web(r[i], 0), -deep(r[i])), P(r[i], web(r[i], 1), -deep(r[i]))], 0, -1, { ao: [0.7, 0.7], glow: () => [0.9, 0.6] });
  if (lod === 0) along(r, 0, 3, (s, _o, k, n) => {
    if (k === 0 || k === n) return;
    const y = -s.side[0].top - 1.15;
    w.glow = 0.8;
    beam(w, P(s, web(s as Sec, 0), y), P(s, web(s as Sec, 1), y), 0.4, 0.5);
  });
}

function body(b: Build, d: Deck) {
  const { ctx, lod } = b, w = wash(b);
  if (d.style === 'sheares' || !d.axis) { shearesBody(b, d, w); return; }
  const ax = d.axis, wy = ctx.city.data.waterY;
  const per = (b.fine ? [16, 8, 4] : [12, 8, 4])[lod];
  const gap = (1 - ESP_GAP) / 2;
  const secs = d.style === 'bayfront' ? sections(b, d, ax, [10, 6, 2][lod], [])
    : d.style === 'elgin' ? sections(b, d, ax, lod ? 6 : 10, lod ? [] : [0.03, 0.07, 0.11, 0.89, 0.93, 0.97], 4)
    : d.style === 'esplanade' ? sections(b, d, ax, per, [gap, 1 - gap]) : sections(b, d, ax, per);
  const inSpan = (s: Sec, t: Sec) => { const m = (s.t + t.t) / 2; return m > ax.piers[0] && m < ax.piers[ax.piers.length - 1]; };
  live(b, secs, (r) => {
    under(b, r);
    if (d.style === 'coleman') {
      const low = (s: Sec) => (s.span < 0 ? s.y - 1.2 : lerp(s.y - 0.9, Math.min(wy + 2.4, s.y - 1.8), Math.min(1, arc(s, 2) / 0.85)));
      haunched(b, r, w, { edge: 0.5, low, inset: () => 0.35, batter: () => 0.05, glow: (s) => 0.15 + 0.6 * s.h, light: WARM });
      return;
    }
    runs(ctx, r, inSpan, (run) => (d.style === 'esplanade' ? esplanadeBody : d.style === 'bayfront' ? bayfrontBody : elginBody)(b, d, run, w));
    runs(ctx, r, (s, t) => !inSpan(s, t), (run) => approach(b, d, run, w, COOL));
  });
  if (d.style === 'elgin') elginArches(b, d, ax);
  if (d.style === 'coleman' || d.style === 'esplanade') for (let i = 0; i < ax.piers.length; i++) {
    const s = sAt(ax, d.e, ax.piers[i]);
    if (s === null) continue;
    const f = ctx.city.at(d.e.id, s);
    if (!ctx.owns(f.x, f.z)) continue;
    const sec = secAt(d, s);
    for (const q of [0, 1]) {
      if (!open(sec, q) || !sec.side[q].walk) continue;
      const sg = SG[q];
      if (d.style === 'esplanade') {
        const free = (o: number) => { const c = P(sec, sg * o, sec.side[q].top); return ctx.clear.blocked('props', c[0], c[2], 0.4, c[1], c[1] + 8) ? null : c; };
        // a race corridor pushes the mast out toward the railing
        const p = free(sec.side[q].k + 1.0) ?? free(sec.side[q].o - 0.4);
        if (!p || ctx.clear.picked('lamps', p[0], p[2], 0.4, p[1], p[1] + 10)) continue;
        if (newEdges(sec)) esplanadeMasts(b, p, -sec.lx * sg, -sec.lz * sg, sec.dx, sec.dz, i, (c, x, z, l) => head(b, c, x, z, l));
        else swanLamp(b, p, -sec.lx * sg, -sec.lz * sg, sec.dx, sec.dz, i);
      } else if (!noPara(b, sec, q)) {
        const p = P(sec, sg * (sec.side[q].o + 0.5), sec.side[q].top);
        cast(w, WARM, CAST, 0.5, 1.1);
        const u = -1.9;
        block(w, p[0], p[2], sec.dx, sec.dz, 1.4, 0.6, p[1] + u, p[1] + 1.25, 3, 0.7);
        if (lod === 0) {
          cast(w, WARM, CAST, 0.6, 1.25);
          for (const o of [-0.8, 0, 0.8]) block(w, p[0] + sec.dx * o + sec.lx * sg * 0.62, p[2] + sec.dz * o + sec.lz * sg * 0.62, sec.dx, sec.dz, 0.28, 0.08, p[1] - 1.5, p[1] + 1.0, 3);
          for (const o of [-0.9, 0, 0.9]) block(w, p[0] + sec.dx * o, p[2] + sec.dz * o, sec.dx, sec.dz, 0.18, 0.5, p[1] + u - 0.6, p[1] + u, 2, 0.6);
        }
        lampPost(b, [p[0], p[1] + 1.25, p[2]], sec.dx, sec.dz, 4.2);
      }
    }
    if (d.style === 'esplanade' && lod < 2 && i > 0 && i < ax.piers.length - 1) {
      // cross tie between the ribs over each pier
      const [c] = espRib(sec), y = espSpring(wy, sec.y) + 0.6 - sec.y;
      cast(w, COOL, CAST, 0.2, 1.3);
      for (const q of [0, 1]) if (!open(sec, q)) beam(w, P(sec, c, y), P(sec, SG[q] * (sec.side[q].o + 0.05), y), 1.4, 0.8);
    }
  }
}

function secAt(d: Deck, s: number): Sta {
  let j = 0;
  while (j < d.sta.length - 2 && d.sta[j + 1].s < s) j++;
  const A = d.sta[j], B = d.sta[j + 1], f = clamp((s - A.s) / (B.s - A.s || 1), 0, 1), N = f < 0.5 ? A : B;
  return { ...N, x: lerp(A.x, B.x, f), y: lerp(A.y, B.y, f), z: lerp(A.z, B.z, f), lx: lerp(A.lx, B.lx, f), lz: lerp(A.lz, B.lz, f), s };
}

// ---------------------------------------------------------------- Sheares

function shearesBody(b: Build, d: Deck, w: MeshBuilder) {
  const { ctx, lod } = b, sups = b.M.supports(d.e);
  const near = (s: Sta) => { let m = 60; for (const u of sups) m = Math.min(m, Math.abs(u.s - s.s)); return Math.max(0, 1 - m / 26); };
  const below = (s: Sta) => lod === 0 && b.fine && seenBelow(s.x, s.z);
  runs(ctx, d.sta, (s) => !cutAt(b, s) && below(s), (r0) => { under(b, thin(r0, 24, 0.12)); viaductBody(b, d, w, r0); });
  runs(ctx, d.sta, (s, t) => !cutAt(b, s) && !(below(s) && below(t)), (r0) => {
    const litZone = r0[0].x > 900 && r0[0].x < 1500 && r0[0].z > -1350 && r0[0].y - r0[0].g > 8;
    const g = (s: Sta) => (litZone ? 0.12 + 0.75 * near(s) : 0);
    if (lod > 0 && !litZone) return girder(b, d, thin(r0, lod === 1 ? 30 : 80, lod === 1 ? 0.2 : 0.8));
    const r = thin(r0, [litZone ? 12 : 24, litZone ? 25 : 40, 80][lod], [0.12, 0.3, 0.8][lod]) as Sec[];
    under(b, r);
    const D = d.depth, sl = lod === 0 ? 0.5 : D;
    haunched(b, r, w, { edge: 0.45, low: (s) => s.y - sl, inset: () => (lod === 0 ? 0.6 : 0.8), batter: () => 0.3, glow: g, light: AMBER, gain: 1.05 });
    if (lod === 0) {
      cast(w, AMBER, CAST, 0, 1.05);
      ribs(w, r, clamp(Math.round(d.e.width / (b.fine ? 2.2 : 3)), 2, 6), () => D, sl - 0.02, g);
      // diaphragms
      along(r, 0, b.fine ? 9 : 14, (s) => {
        const hw = s.side[0].k * 0.95;
        w.glow = g(s);
        beam(w, P(s, -hw, -D * 0.55 - s.side[0].top), P(s, hw, -D * 0.55 - s.side[0].top), 0.35, D * 0.75, 3);
      });
    }
  });
}

// ---------------------------------------------------------------- lamps

/** Slim flattened luminaire pointing along (ix, iz). */
function head(b: Build, c: V3, ix: number, iz: number, light: number) {
  const w = wash(b), k = b.lod ? 1.8 : 1, L = 0.42 * k, W = 0.17 * k;
  const at = (a: number, o: number, y: number) => [c[0] + ix * a + iz * o, c[1] + y, c[2] + iz * a - ix * o];
  if (b.lod === 0) {
    const ring = [[-L, -W * 0.5], [0, -W], [L, -W * 0.6], [L, W * 0.6], [0, W], [-L, W * 0.5]];
    lit(w, 'paint', light, PLAIN, 0xc8cccc);
    const apex = at(0, 0, 0.1);
    for (let i = 0; i < 6; i++) {
      const [a0, o0] = ring[i], [a1, o1] = ring[(i + 1) % 6], p = at(a0, o0, 0), q = at(a1, o1, 0);
      tri(w, p, q, apex, 0, 1, 0);
      quad(w, p, q, at(a1, o1, -0.05), at(a0, o0, -0.05), (p[0] + q[0]) / 2 - c[0], 0, (p[2] + q[2]) / 2 - c[2]);
    }
  }
  lamp(w, light, b.lod ? 4 : 6);
  quad(w, at(-L * 0.8, -W * 0.8, -0.05), at(L * 0.9, -W * 0.8, -0.05), at(L * 0.9, W * 0.8, -0.05), at(-L * 0.8, W * 0.8, -0.05), 0, -1, 0);
  if (b.lod) quad(w, at(-L, 0, -0.2), at(L, 0, -0.2), at(L, 0, 0.2), at(-L, 0, 0.2), iz, 0, -ix);
}

/** Pair of bowed masts, the tall one over the road and the short one over the footway. (ix, iz) points toward the carriageway. */
function swanLamp(b: Build, p: V3, ix: number, iz: number, dx: number, dz: number, i: number) {
  const { lod, ctx } = b, w = wash(b);
  ctx.note?.({ target: 'lamps', kind: 'bridgeMast', x: p[0], y: p[1], z: p[2], heading: Math.atan2(-ix, -iz), height: 10.5 });
  ctx.light({ x: p[0] + ix * 3.5, y: p[1] + 10, z: p[2] + iz * 3.5, color: 0xffe8d2, intensity: 2, radius: 26, kind: 'street', lamp: { gain: 1, trim: 1 } });
  if (lod < 2) ctx.light({ x: p[0] - ix * 1.8, y: p[1] + 6.5, z: p[2] - iz * 1.8, color: 0xffc48c, intensity: 1, radius: 13, kind: 'arcade', lamp: { gain: 1, trim: 1 } });
  if (lod === 2) return;
  const at = (o: number, h: number, a = 0): V3 => [p[0] + ix * o + dx * a, p[1] + h, p[2] + iz * o + dz * a];
  const seg = lod ? 4 : 12;
  for (const [H, reach, sgn, a, r0] of [[10.5, 3.6, 1, 0.35, 0.15], [7.6, 2.3, -1, -0.35, 0.12]]) {
    // a gentle lean that bends over into a near-level arm
    const pts: V3[] = [];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, ang = t * 1.45;
      pts.push(at(sgn * reach * (1 - Math.cos(ang)) / (1 - Math.cos(1.45)), H * Math.sin(ang) / Math.sin(1.45), a));
    }
    lit(w, 'paint', LED, PLAIN, 0xc4c8ca);
    pipe(w, pts, (k) => lerp(r0, 0.05, k / seg) * (lod ? 1.6 : 1), lod ? 3 : 8);
    const e = pts[seg];
    head(b, [e[0] + ix * sgn * 0.3, e[1] - 0.02, e[2] + iz * sgn * 0.3], ix * sgn, iz * sgn, sgn > 0 ? LED : WARM);
    if (lod === 0 && sgn > 0) {
      // banner on the road mast
      const c = pts[5];
      lit(w, 'paint', LED, PLAIN, [0x9a4a44, 0xc8a050, 0x4a6a8a][i % 3], 0.25);
      const q = (o: number, y: number) => [c[0] + ix * o, c[1] + y, c[2] + iz * o];
      for (const f of SG) quad(w, q(0.2, -1.1), q(0.85, -1.1), q(0.85, 1.1), q(0.2, 1.1), dx * f, 0, dz * f);
      lit(w, 'paint', LED, PLAIN, 0xe0dcd0, 0.25);
      for (const f of SG) { const z = (o: number, y: number) => [c[0] + ix * o + dx * f * 0.01, c[1] + y, c[2] + iz * o + dz * f * 0.01]; quad(w, z(0.3, 0.2), z(0.75, 0.2), z(0.75, 0.8), z(0.3, 0.8), dx * f, 0, dz * f); }
    }
  }
  if (lod === 0) { cast(w, LED, BARRIER, 0, 1.2); block(w, p[0], p[2], dx, dz, 0.7, 0.3, p[1] - 0.1, p[1] + 0.55, 1, 0.7); }
}

/** Cast-iron heritage lamp with a cluster of lanterns. */
function lampPost(b: Build, p: V3, dx: number, dz: number, H: number) {
  const { m, near, lod, ctx } = b;
  if (ctx.clear.picked('lamps', p[0], p[2], 0.4, p[1], p[1] + H)) return;
  ctx.note?.({ target: 'lamps', kind: 'bridgeLamp', x: p[0], y: p[1], z: p[2], heading: Math.atan2(-dx, -dz), height: H });
  ctx.light({ x: p[0], y: p[1] + H, z: p[2], color: 0xffc98a, intensity: 1, radius: 14, kind: 'arcade', lamp: { gain: 1, trim: 1 } });
  if (lod === 2) return;
  m.use('steelDark', 0x8a8070);
  if (lod === 0) column(m, p[0], p[2], 0.32, p[1], p[1] + 0.9, 8, 0.14);
  column(m, p[0], p[2], 0.12, p[1], p[1] + H, lod ? 4 : 8, 0.08);
  const spots: V3[] = [[p[0], p[1] + H + 0.35, p[2]]];
  if (lod === 0) for (const [a, c] of [[dx, dz], [-dx, -dz], [dz, -dx], [-dz, dx]]) {
    const q = [p[0] + a * 0.55, p[1] + H - 0.15, p[2] + c * 0.55];
    near.use('steelDark', 0x8a8070);
    beam(near, [p[0], p[1] + H - 0.7, p[2]], [q[0], q[1] - 0.25, q[2]], 0.05, 0.05, 3);
    spots.push(q);
  }
  m.use('nightGlow', 0xffcf90, 1, 5);
  for (const q of spots) ball(m, q[0], q[1], q[2], lod ? 0.4 : 0.24, lod ? 4 : 8, lod ? 2 : 4);
}

interface Rib { lat: (s: Sta) => number; out: number }

function elginArches(b: Build, d: Deck, ax: Axis) {
  const mid = secAt(d, d.e.length / 2), sp = ribSpan(ax, d.e);
  if (!sp) return;
  const list: Rib[] = [];
  let other = 0;
  for (const q of [0, 1]) {
    const sg = SG[q], side = mid.side[q];
    // the footway runs outside the arch; the central rib stands in the median
    if (side.join < 0) { const o = side.walk ? side.k + 0.6 : side.o; list.push({ lat: () => sg * o, out: sg }); }
    else if (side.join > d.e.id && side.o - side.k > 0.5) list.push({ lat: (s) => sg * s.side[q].o, out: 0 });
    else if (side.o - side.k > 0.5) other = sg;
  }
  for (const r of list) bowstring(b, d, ax, sp, r);
  if (b.lod === 2 || !list.length) return;
  const owner = secAt(d, sAt(ax, d.e, (sp[0] + sp[1]) / 2)!);
  if (!b.ctx.owns(owner.x, owner.z) || cutAt(b, owner)) return;
  // cross bracing between neighbouring arches
  const w = cast(wash(b), BLUE, CAST, 0.18, ELG);
  let lats: ((s: Sta) => number)[] = list.map((r) => r.lat);
  if (other && lats.length === 1) { const sg = other; lats = [lats[0], (s) => sg * s.side[sg > 0 ? 0 : 1].o]; }
  if (lats.length < 2) return;
  const rise = clamp((sp[1] - sp[0]) * 0.22, 5, 10);
  const at = (u: number, k: number) => { const s = secAt(d, sAt(ax, d.e, lerp(sp[0], sp[1], u))!); return P(s, lats[k](s), archH(u, rise) + 0.1); };
  const us = [0.3, 0.4, 0.5, 0.6, 0.7];
  for (let i = 0; i < us.length; i++) {
    if (archH(us[i], rise) < 6) continue;
    beam(w, at(us[i], 0), at(us[i], 1), 0.5, 0.6);
    if (b.lod === 0 && i + 1 < us.length && archH(us[i + 1], rise) >= 6) {
      beam(w, at(us[i], 0), at(us[i + 1], 1), 0.3, 0.35);
      beam(w, at(us[i], 1), at(us[i + 1], 0), 0.3, 0.35);
    }
  }
}

const archH = (u: number, rise: number) => { const v = u * 2 - 1; return rise * Math.max(0, 1 - v * v) ** 0.8; };

/** One bowstring rib whose feet sweep down into the deck. */
function bowstring(b: Build, d: Deck, ax: Axis, sp: [number, number], rib: Rib) {
  const w = wash(b), e = d.e, n = b.lod === 0 ? 22 : 10, { lat, out } = rib;
  const [t0, t1] = sp;
  const owner = secAt(d, sAt(ax, e, (t0 + t1) / 2)!), c = P(owner, lat(owner));
  if (!b.ctx.owns(c[0], c[2]) || cutAt(b, owner)) return;
  const rise = clamp((t1 - t0) * 0.22, 5, 10), th = 1.1;
  const line: { lx: number; lz: number; s: number; base: Sta; h: number; v: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, s = secAt(d, sAt(ax, e, lerp(t0, t1, u)) ?? 0);
    line.push({ lx: s.lx, lz: s.lz, s: u * (t1 - t0), base: s, h: archH(u, rise) - 0.1, v: Math.abs(u * 2 - 1) });
  }
  // depth of the rib grows toward the springing
  const up = (i: number) => 0.5 + 0.5 * line[i].v ** 3, dn = (i: number) => -0.5 - 0.9 * line[i].v ** 3;
  const at = (i: number, o: number, h: number) => P(line[i].base, lat(line[i].base) + o, line[i].h + h);
  // light rises from the deck and fades toward the crown
  const fall = (i: number) => 0.14 + 0.4 * line[i].v ** 3;
  cast(w, BLUE, CAST, 0, ELG);
  for (const sg of SG) {
    const k = sg === out ? 0.7 : 1.2;
    strip(w, line, (i) => [at(i, (sg * th) / 2, dn(i)), at(i, (sg * th) / 2, up(i))], sg, 0, { ao: [0.9, 1], glow: (i) => [fall(i) * k * 1.3, fall(i) * k * 0.6] });
  }
  strip(w, line, (i) => [at(i, -th / 2, up(i)), at(i, th / 2, up(i))], 0, 1, { glow: (i) => pair(fall(i) * 0.4) });
  strip(w, line, (i) => [at(i, -th / 2, dn(i)), at(i, th / 2, dn(i))], 0, -1, { ao: [0.8, 0.8], glow: (i) => pair(fall(i) * 1.5) });
  const count = b.lod === 0 ? 13 : 7;
  for (let k = 1; k < count; k++) {
    const u = k / count, h = archH(u, rise);
    if (h < 1.6) continue;
    const s = secAt(d, sAt(ax, e, lerp(t0, t1, u))!), p = P(s, lat(s));
    const A = [p[0], p[1] + 0.6, p[2]], M = [p[0], p[1] + 0.6 + (h - 0.6) * 0.4, p[2]], B = [p[0], p[1] + h, p[2]];
    if (b.lod === 0) { strut(w, A, M, s.dx, s.dz, 0.22, 0.2, 0.2, 0.18, 1.5, 0.95, 1, 1); strut(w, M, B, s.dx, s.dz, 0.2, 0.18, 0.24, 0.2, 0.95, 0.5, 1, 0.8); }
    else strut(w, A, B, s.dx, s.dz, 0.25, 0.25, 0.25, 0.25, 1.4, 0.6);
  }
  // tie beam
  cast(w, BLUE, b.lod < 2 ? SCALLOP : CAST, 0, ELG);
  strip(w, line, (i) => [at(i, -0.45, 0.7 - line[i].h), at(i, 0.45, 0.7 - line[i].h)], 0, 1, { glow: () => [0.5, 0.5] });
  for (const sg of SG) strip(w, line, (i) => [at(i, sg * 0.45, -0.2 - line[i].h), at(i, sg * 0.45, 0.7 - line[i].h)], sg, 0, { ao: [0.7, 1], glow: () => [0.8, 0.4] });
  if (b.lod === 0) {
    cast(w, BLUE, CAST, 0.3, ELG);
    const m0 = Math.round(n * 0.22), mid = line.slice(m0, n - m0 + 1), ra = (i: number, o: number, h: number) => P(mid[i].base, lat(mid[i].base) + o, h);
    ribbon(w, mid, (i) => [ra(i, -0.3, 1.9), ra(i, 0.3, 1.9)], 0, 1);
    ribbon(w, mid, (i) => [ra(i, -0.3, 1.6), ra(i, 0.3, 1.6)], 0, -1);
    for (const sg of SG) ribbon(w, mid, (i) => [ra(i, sg * 0.3, 1.6), ra(i, sg * 0.3, 1.9)], sg, 0);
  }
  if (b.lod < 2) for (const i of [0, n]) {
    const s = line[i].base, p = P(s, lat(s)), dir = (i ? 1 : -1) * (s.dx * ax.ux + s.dz * ax.uz > 0 ? 1 : -1);
    const q = [p[0] + s.dx * dir * 0.6, p[1], p[2] + s.dz * dir * 0.6];
    cast(w, BLUE, CAST, 0.5, ELG);
    block(w, q[0], q[2], s.dx, s.dz, 0.5, 0.5, q[1] - 0.2, q[1] + 1.1, 1, 0.7);
    lampPost(b, [q[0], q[1] + 1.1, q[2]], s.dx, s.dz, 3.6);
  }
}

// ---------------------------------------------------------------- deck edges

/** Profile measured outward from the kerb and up from the carriageway. */
type Pool = (s: Sta) => number;
function fromKerb(m: MeshBuilder, r: Sta[], q: number, prof: Prof, pool?: Pool) {
  if (!pool) { profile(m, r.map((s) => ({ ...s, side: s.side.map((z) => ({ ...z, o: z.k, top: 0 })) as Sta['side'] })), q, prof); return; }
  const sg = SG[q], g = r.map(pool), at = (i: number, o: number, y: number) => P(r[i], sg * (r[i].side[q].k + o), y);
  for (let k = 0; k + 1 < prof.length; k++) {
    const [a0, y0, o0] = prof[k], [a1, y1, o1] = prof[k + 1], f0 = 0.7 + 0.5 * clamp(y0, 0, 1), f1 = 0.7 + 0.5 * clamp(y1, 0, 1);
    ribbon(m, r, (i) => [at(i, a0, y0), at(i, a1, y1)], -sg * (y1 - y0), a1 - a0, o0, o1, k * 0.7, (i) => [g[i] * f0, g[i] * f1]);
  }
}
/** Light falling from the masts over each Esplanade pier. */
const mastPool = (ax: Axis, k: number): Pool => (s) => {
  const t = axisT(ax, s.x, s.z);
  let d = 99;
  for (const p of ax.piers) d = Math.min(d, Math.abs(t - p));
  return k * (0.25 + 0.75 * (1 - smooth(3, 16, d)));
};
/** Frames along a run at carriageway height. */
function each(r: Sta[], q: number, step: number, fn: (s: Sta, k: number, n: number) => void) {
  along(r, q, step, (s, _o, k, n) => fn({ ...s, y: s.y - s.side[q].top }, k, n));
}
const centre = (r: Sta[], q: number, o: number, y: number) => r.map((s) => P(s, SG[q] * (s.side[q].k + o), y));

/** Low concrete barrier carrying two tubular rails. `o` is its inner face from the kerb. */
function railBarrier(b: Build, r: Sta[], q: number, o: number, H: number, pool?: Pool, gain = 1.6) {
  const w = wash(b), lod = b.lod;
  cast(w, LED, BARRIER, 0, gain);
  const W = 0.42;
  if (lod === 2) { fromKerb(w, r, q, [[o + 0.1, 0, 0.8], [o + 0.15, H + 0.2, 1], [o + W, 0, 0.8]]); return; }
  fromKerb(w, r, q, lod ? [[o + 0.04, -0.1, 0.6], [o + 0.12, H, 1], [o + W, H, 1], [o + W, -0.1, 0.7]] : [[o, -0.1, 0.55], [o, 0.08, 0.6], [o + 0.08, 0.22, 0.85], [o + 0.12, H, 1], [o + W, H, 1], [o + W, -0.1, 0.7]], pool);
  const c = o + 0.27;
  lit(w, 'paint', LED, PLAIN, 0xb8bcbc);
  for (const y of lod ? [H + 0.42] : [H + 0.2, H + 0.44]) pipe(w, centre(r, q, c, y), () => (lod ? 0.08 : 0.05), lod ? 3 : 6);
  if (lod) return;
  each(r, q, b.fine ? 2.5 : 4, (s, k, n) => {
    if (k === n) return;
    const p = P(s, SG[q] * (s.side[q].k + c + 0.06));
    block(w, p[0], p[2], s.dx, s.dz, 0.05, 0.05, p[1] + H, p[1] + H + 0.46, 1);
    if (b.fine) block(w, p[0], p[2], s.dx, s.dz, 0.1, 0.1, p[1] + H, p[1] + H + 0.03, 1);
  });
  // end caps
  cast(w, LED, BARRIER, 0, 1.5);
  for (const [s, f] of [[r[0], -1], [r[r.length - 1], 1]] as [Sta, number][]) {
    const k = s.side[q].k, sg = SG[q];
    quad(w, P(s, sg * (k + o), -0.1), P(s, sg * (k + o + W), -0.1), P(s, sg * (k + o + W), H), P(s, sg * (k + o + 0.1), H), s.dx * f, 0, s.dz * f);
  }
}

/** Bed of flowering shrubs between two offsets from the kerb. */
function shrubs(b: Build, r: Sta[], q: number, o0: number, o1: number, y: number, h: number, glow = 0, pool?: Pool) {
  const w = lit(wash(b), 'hedge', WARM, BLOOM, 0xffffff, glow);
  const mid = (o0 + o1) / 2, hw = (o1 - o0) / 2;
  fromKerb(w, r, q, [[o0, y, 0.6], [mid, y + h * 0.7, 1], [o1, y, 0.6]], pool);
  if (b.lod) return;
  const step = b.fine ? 1.1 : 2;
  each(r, q, step, (s, k, n) => {
    if (k === n) return;
    const j = hash(Math.round(s.s * 3), q), j2 = hash(Math.round(s.s * 3), q + 7);
    const p = P(s, SG[q] * (s.side[q].k + mid + (j - 0.5) * hw * 0.5), y);
    const g = pool ? pool(s) : glow;
    mound(w, p[0] + s.dx * step * 0.5, p[1], p[2] + s.dz * step * 0.5, s.dx, s.dz, step * 0.75, hw * (0.95 + 0.25 * j2), h * (0.8 + 0.45 * j), 6, j * 6, g * 1.2, g * 1.3);
  });
}

/** Open metal railing with horizontal bars, leaning outward by `lean`. */
function bars(b: Build, r: Sta[], q: number, tint: number, H: number, lean: number, ys: number[], surf: SurfaceName = 'paint', light = 0) {
  const x = (y: number) => 0.15 + lean * (y / H) ** 2, sg = SG[q], w = wash(b);
  const line = (y: number) => r.map((s) => P(s, sg * (s.side[q].o + x(y)), s.side[q].top + y));
  lit(w, surf, WARM, PLAIN, tint, light);
  pipe(w, line(H), () => (b.lod ? 0.08 : 0.045), b.lod ? 3 : 6);
  if (b.lod) return;
  for (const y of ys) pipe(w, line(y), () => 0.02, 3);
  along(r, q, b.fine ? 2 : 3.5, (s, o, k, n) => {
    if (k === n) return;
    if (lean) {
      beam(w, P(s, sg * (o + x(0)), -0.05), P(s, sg * (o + x(H * 0.55)), H * 0.55), 0.06, 0.14, 4);
      beam(w, P(s, sg * (o + x(H * 0.55)), H * 0.55), P(s, sg * (o + x(H)), H - 0.02), 0.06, 0.12, 4);
    } else beam(w, P(s, sg * (o + x(0)), -0.05), P(s, sg * (o + x(H)), H - 0.03), 0.07, 0.07, 4);
  });
}

function namedParapet(b: Build, d: Deck, r0: Sta[], q: number) {
  const mid = r0[r0.length >> 1].side[q];
  if (d.style === 'sheares' && b.fine) {
    runs(b.ctx, r0, (s, t) => seenBelow(s.x, s.z) && seenBelow(t.x, t.z), (r) => viaductParapet(b, wash(b), r, q));
    runs(b.ctx, r0, (s, t) => !(seenBelow(s.x, s.z) && seenBelow(t.x, t.z)), (r) => oldParapet(b, d, r, q));
    return;
  }
  if (d.axis && mid.walk && d.style === 'bayfront') return bayfrontEdge(b, r0, q);
  if (d.axis && mid.walk && d.style === 'esplanade') {
    const ax = d.axis;
    runs(b.ctx, r0, (s, t) => newEdges(s) && newEdges(t), (r) => esplanadeEdge(b, ax, r, q));
    runs(b.ctx, r0, (s, t) => !(newEdges(s) && newEdges(t)), (r) => oldParapet(b, d, r, q));
    return;
  }
  oldParapet(b, d, r0, q);
}

function oldParapet(b: Build, d: Deck, r0: Sta[], q: number) {
  const { m, near, lod } = b, sg = SG[q], mid = r0[r0.length >> 1].side[q];
  if (d.style === 'sheares' || !d.axis || (!mid.walk && lod < 2)) return parapet(b, d, thin(r0, [14, 30, 80][lod], [0.06, 0.2, 0.8][lod]), q);
  const r = thin(r0, [10, 25, 60][lod], [0.04, 0.2, 0.6][lod]), w = wash(b), top = mid.top;
  if (d.style === 'esplanade') {
    const inner = (fn: (run: Sta[]) => void) => runs(b.ctx, r0, (s, t) => !noEdge(b, s, q) && !noEdge(b, t, q), (run) => fn(thin(run, [5, 25, 60][lod], [0.04, 0.2, 0.6][lod])));
    inner((run) => {
      railBarrier(b, run, q, 0.05, 0.5, lod ? undefined : mastPool(d.axis!, 0.55));
      if (lod < 2) { cast(w, WARM, BARRIER, 0, 1.4); fromKerb(w, run, q, [[1.45, top + 0.35, 1], [1.6, top + 0.35, 1], [1.6, top - 0.05, 0.7]]); }
      shrubs(b, run, q, 0.47, 1.5, top + 0.25, 0.5, 0.35, lod ? undefined : mastPool(d.axis!, 0.8));
    });
    if (lod === 0) profile(cast(w, COOL, CAST, 0, 1.4), r, q, [[0, -0.1, 0.8], [0, 0.1, 1], [0.45, 0.1, 1], [0.45, -0.05, 0.9]]);
    if (lod < 2) bars(b, r, q, 0xb4b8ba, 1.15, 0.25, [0.35, 0.55, 0.75, 0.95], 'paint', 0.3);
    return;
  }
  if (lod === 2) return;
  if (d.style === 'coleman') {
    profile(m.use('concreteWeathered'), r, q, [[0, -0.1, 0.8], [0, 0.25, 1], [0.5, 0.25, 1], [0.5, -0.4, 0.8]]);
    bars(b, r, q, 0x9fb4bd, 1.2, 0, [0.4, 1.0]);
    if (lod === 0) {
      near.use('paint', 0x9fb4bd);
      along(r, q, b.fine ? 0.5 : 1, (s, o, k, n) => {
        if (k === n) return;
        const a = P(s, sg * (o + 0.2), 0.4), c = P(s, sg * (o + 0.2), 1.02), step = (r[r.length - 1].s - r[0].s) / n;
        const e2 = [c[0] + s.dx * step, c[1], c[2] + s.dz * step], e3 = [e2[0], a[1], e2[2]];
        for (const f of [1, -1]) quad(near, a, [a[0] + s.dx * 0.07, a[1], a[2] + s.dz * 0.07], [e2[0] + s.dx * 0.07, e2[1], e2[2] + s.dz * 0.07], e2, s.lx * f, 0, s.lz * f);
        quad(near, e3, [e3[0] + s.dx * 0.07, e3[1], e3[2] + s.dz * 0.07], [c[0] + s.dx * 0.07, c[1], c[2] + s.dz * 0.07], c, s.lx, 0, s.lz);
        quad(near, e3, [e3[0] + s.dx * 0.07, e3[1], e3[2] + s.dz * 0.07], [c[0] + s.dx * 0.07, c[1], c[2] + s.dz * 0.07], c, -s.lx, 0, -s.lz);
      });
      b.drapes.push({ species: 'bougainvillea-drape', points: r.map((s) => P(s, sg * (s.side[q].o + 0.5), s.side[q].top + 0.3) as Pt3), opts: { flip: sg < 0, seed: 11 + q, scale: [0.35, 0.55] } });
    }
    return;
  }
  // Elgin balustrade between the abutments, plain railing on the approaches
  const ax = d.axis, inside = (s: Sta) => { const t = axisT(ax, s.x, s.z); return t > ax.piers[0] - 1.6 && t < ax.piers[ax.piers.length - 1] + 1.6; };
  runs(b.ctx, r0, (s, t) => inside(s) && inside(t), (run) => balustrade(b, run, q));
  runs(b.ctx, r0, (s, t) => !(inside(s) && inside(t)), (run) => parapet(b, d, run, q));
}

function balustrade(b: Build, r: Sta[], q: number) {
  const w = wash(b), lod = b.lod, sg = SG[q];
  cast(w, BLUE, SCALLOP, 0.6, ELG);
  profile(w, r, q, [[0, -0.1, 0.8], [0, 0.4, 1], [0.4, 0.4, 1], [0.4, -0.1, 0.8]]);
  cast(w, BLUE, CAST, 0.4, ELG);
  profile(w, r, q, [[0.05, 1.0, 1], [0.05, 1.15, 1], [0.35, 1.15, 1], [0.35, 1.0, 1], [0.05, 1.0, 1]]);
  if (lod === 0) {
    cast(w, BLUE, PLAIN, 0, ELG);
    along(r, q, b.fine ? 0.4 : 0.8, (s, o, k, n) => {
      if (k === n) return;
      const p = P(s, sg * (o + 0.2));
      strut(w, [p[0], p[1] + 0.4, p[2]], [p[0], p[1] + 1.0, p[2]], s.dx, s.dz, 0.06, 0.06, 0.05, 0.05, 1.2, 0.6, 1, 1);
    });
  } else { cast(w, BLUE, SCALLOP, 0.9, ELG); profile(w, r, q, [[0.2, 0.4, 0.7], [0.2, 1.0, 0.7]]); profile(w, r, q, [[0.2, 1.0, 0.7], [0.2, 0.4, 0.7]]); }
}

function median(b: Build, d: Deck, r0: Sta[], q: number) {
  if (!d.axis || (d.style !== 'esplanade' && d.style !== 'bayfront') || b.lod === 2) return;
  const r = thin(r0, [d.style === 'esplanade' ? 5 : 10, 25][b.lod], [0.04, 0.2][b.lod]), w = wash(b), pool = b.lod ? undefined : mastPool(d.axis, 0.4);
  const room = Math.min(...r.map((s) => s.side[q].o - s.side[q].k));
  if (d.style === 'esplanade') {
    if (room > 1.2) {
      railBarrier(b, r, q, 0.15, 0.6, pool);
      // paved strip between the two barriers
      lit(w, 'concreteSlab', LED, PLAIN, 0xd8d4cc);
      const sg = SG[q];
      ribbon(w, r, (i) => [P(r[i], sg * (r[i].side[q].k + 0.5), 0.3), P(r[i], sg * (r[i].side[q].o + 0.02), 0.3 + r[i].side[q].dy)], 0, 1);
    } else railBarrier(b, r, q, Math.max(0, room - 0.42), 0.6, pool);
    return;
  }
  // low raised median strip, each carriageway drawing its half
  const sg = SG[q], L = (s: Sta, o: number, y: number) => P(s, sg * o, y);
  cast(w, LED, BARRIER, 0.25, 1.7);
  ribbon(w, r, (i) => [L(r[i], r[i].side[q].k, -0.05), L(r[i], r[i].side[q].k + 0.06, 0.28)], -sg, 0.2, 0.6, 0.95);
  lit(w, 'concreteSlab', LED, CAST, 0xffffff, 0.25, 1.4);
  ribbon(w, r, (i) => [L(r[i], r[i].side[q].k + 0.06, 0.28), L(r[i], r[i].side[q].o + 0.02, 0.28 + r[i].side[q].dy)], 0, 1);
}

// ---------------------------------------------------------------- supports

function namedSupport(b: Build, d: Deck, u: Support) {
  const w = wash(b), { ctx, lod } = b, wy = ctx.city.data.waterY;
  const at = (o: number, y: number, a = 0): V3 => [u.x + u.dz * o + u.dx * a, y, u.z - u.dx * o + u.dz * a];
  const ax = d.axis;
  if (!ax) {
    // Sheares: clusters of slender splayed legs joined by a raised tie
    const H = u.y1 - u.y0;
    if (H >= 6 && u.e.width >= 6 && b.fine && lod < 2 && seenBelow(u.x, u.z)) return viaductPier(b, d, w, u);
    if (H < 6 || u.e.width < 3.5) return drawSupport(b, u);
    const c = u.shafts[0], foot = u.shaft, hc = c * 0.4, head = Math.max(foot + 1, Math.min(u.e.width * 0.5, u.head * 1.05 - Math.abs(hc) * 0.5)), yc = u.y1 - 0.9;
    const zone = u.x > 900 && u.x < 1500 && u.z > -1350 ? 1 : 0;
    const fin = u.wet ? TIDE : CAST;
    cast(w, AMBER, fin, 0, 1.1);
    const yb = u.wet ? wy + 1.1 : u.y0 + 0.8;
    const leg = clamp(H * 0.035, 0.42, 0.65), rows = lod === 0 ? [-1.5, 1.5] : [0], deep = lod === 0 ? 0.75 : 1.3;
    const p0 = at(c, 0);
    block(w, p0[0], p0[2], u.dx, u.dz, 2.6, foot * 0.7 + 0.6, u.y0, yb, 1, 0.7);
    const legAt = (sg: number, f: number) => lerp(c + sg * Math.max(leg, foot * 0.7 - leg), hc + sg * (head - leg), f);
    for (const a of rows) {
      for (const sg of SG) {
        const A = at(legAt(sg, 0), yb - 0.1, a), B = at(legAt(sg, 1), yc + 0.2, a);
        if (lod === 0 && zone) {
          const M = at(legAt(sg, 0.35), lerp(yb, yc, 0.35), a);
          strut(w, A, M, u.dx, u.dz, deep, leg, deep, leg, 0.75, 0.4, 0.8, 1, 1.4);
          strut(w, M, B, u.dx, u.dz, deep, leg, deep, leg * 1.1, 0.4, 0.25, 1, 0.7, 1.2);
        } else strut(w, A, B, u.dx, u.dz, deep, leg, deep, leg * 1.1, 0.9 * zone, 0.35 * zone, 0.8, 0.7);
      }
      if (lod < 2) {
        const f = clamp(3.2 / (yc - yb), 0.18, 0.4), y = lerp(yb, yc, f);
        w.glow = 0.5 * zone;
        beam(w, at(legAt(-1, f), y, a), at(legAt(1, f), y, a), deep * 1.5, 0.9);
      }
    }
    cast(w, AMBER, CAST, 0.4 * zone, 1.1);
    const pc = at(hc, 0);
    block(w, pc[0], pc[2], u.dx, u.dz, 2.4, head + 0.5, yc, u.y1 + 0.3, 2, 0.7);
    if (lod === 0 && zone) {
      lamp(w, AMBER, 3);
      for (const sg of SG) { const p = at(c + sg * (foot * 0.7 + 0.3), 0); block(w, p[0], p[2], u.dx, u.dz, 0.25, 0.15, yb, yb + 0.3, 1); }
    }
    return;
  }
  const edge = Math.min(Math.abs(axisT(ax, u.x, u.z) - ax.piers[0]), Math.abs(axisT(ax, u.x, u.z) - ax.piers[ax.piers.length - 1])) < 1;
  const sec = secAt(d, u.s);
  // extents across the deck, reaching the meeting line on joined sides
  const sgn = u.dx * sec.dx + u.dz * sec.dz > 0 ? 1 : -1;
  const ext = (q: number) => (open(sec, q) ? outer(sec, q) * (edge ? 1 : d.style === 'bayfront' ? 0.8 : 0.95) : sec.side[q].o);
  const midO = ((ext(0) - ext(1)) / 2) * sgn, hw = (ext(0) + ext(1)) / 2, p = at(midO, 0);
  if (edge && d.style !== 'coleman') {
    const light = d.style === 'elgin' ? BLUE : d.style === 'bayfront' ? AMBER : COOL;
    cast(w, light, TIDE, d.style === 'elgin' ? 0.12 : 0.2, 1.1);
    block(w, p[0], p[2], u.dx, u.dz, 1.5, hw, u.y0, sec.y - 0.1, 1, 0.65);
    return;
  }
  if (d.style === 'esplanade') {
    const top = espSpring(wy, sec.y), [c, h] = espRib(sec), f = at(c * sgn, 0), fw = h * 0.6 + 1.2;
    cast(w, COOL, TIDE, 0, 1.2, 0xfff0e0);
    if (lod === 2) { block(w, f[0], f[2], u.dx, u.dz, 2.2, fw, u.y0, top, 1); return; }
    plinth(w, f[0], f[2], u.dx, u.dz, 2.8, fw, [[u.y0, 0, 0, 0.7], [top - 0.5, 0, 0.2, 1], [top - 0.2, 0.5, 0.35, 1]], lod ? 3 : 6);
    cast(w, COOL, CAST, 0.2, 1.3);
    block(w, f[0], f[2], u.dx, u.dz, 1.0, h * 0.55, top - 0.3, top + 1.1, 1);
    if (lod === 0) for (const q of [0, 1]) if (open(sec, q)) {
      lamp(w, GREEN, 3);
      for (const a of [-1.8, 1.8]) { const g = at((c + SG[q] * (h * 0.6 + 0.3)) * sgn, 0, a); block(w, g[0], g[2], u.dx, u.dz, 0.2, 0.15, top - 0.25, top, 1); }
    }
    return;
  }
  if (d.style === 'bayfront') {
    const yc = sec.y - 2.3, yb = Math.min(wy + 1.0, yc - 1.2);
    cast(w, AMBER, TIDE, 0, 1.2);
    if (lod === 2) { w.glow = 0.8; block(w, p[0], p[2], u.dx, u.dz, 1.3, hw, u.y0, sec.y - 1.5, 0, 0.7); return; }
    plinth(w, p[0], p[2], u.dx, u.dz, 2.4, hw, [[u.y0, 0, 0, 0.7], [yb - 0.15, 0, 0.4, 1], [yb, 0.2, 0.7, 1]], lod ? 3 : 6);
    cast(w, AMBER, CAST, 0, 1.25);
    const spread = clamp((yc - yb) * 1.1, 1.8, 4.5);
    // one V frame near each side, on a shared grid so twins line up
    const spots = hw > 9 ? [-0.5 * hw, 0.5 * hw] : [0];
    for (const o of spots) {
      strut(w, at(midO + o, yb - 0.1), at(midO + o, yb + 0.5), u.dx, u.dz, 1.2, 2.2, 1.2, 2.2, 1.0, 1.0, 0.9, 1);
      for (const sg of SG) strut(w, at(midO + o, yb + 0.4, sg * 0.55), at(midO + o, yc + 0.5, sg * spread), u.dx, u.dz, 0.6, 2.0, 0.75, 2.4, 1.15, 0.6, 1, 0.7, lod ? 0 : 1.15);
      if (lod === 0) { lamp(w, AMBER, 3); const g = at(midO + o, 0); block(w, g[0], g[2], u.dx, u.dz, 0.2, 0.3, yb + 0.5, yb + 0.65, 1); cast(w, AMBER, CAST, 0, 1.25); }
    }
    w.glow = 0.75;
    for (const sg of SG) { const g = at(midO, 0, sg * spread); block(w, g[0], g[2], u.dx, u.dz, 0.8, hw, yc + 0.1, sec.y - 1.2, 2, 0.7); }
    return;
  }
  cast(w, WARM, TIDE, 0.7, 1.1);
  block(w, p[0], p[2], u.dx, u.dz, edge ? 2 : 1.0, hw, u.y0, edge ? sec.y - 0.5 : wy + 2.8, 1, 0.65);
  if (!edge && lod < 2) for (const q of [0, 1]) if (open(sec, q)) {
    const n = at(SG[q] * sgn * ext(q), 0);
    column(w, n[0], n[2], 1.05, u.y0, wy + 3.0, 10, 0.95, 0.65, true);
  }
}

export const NAMED: Custom = { body, parapet: namedParapet, support: namedSupport, median, bare: (s) => seenBelow(s.x, s.z) };
