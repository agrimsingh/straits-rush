/** Turns resolved desktop buildings into lean massing with textured facades. */
import { Rng, area, centroid, clamp, cleanRing, obb, obbCorners, obbPoint, offsetEdges, orient, pointInPoly, safeInset, signedArea, simplify, distToSeg } from '../../../src/world/buildings/core/geom';
import type { Layout } from '../../../src/world/buildings/core/build';
import type { Building, Edge, Frontage, OBB, Params, Part, Vec2 } from '../../../src/world/buildings/core/types';
import { makeFrame } from '../../../src/sim/track/surface';
import type { Corridor } from './corridor';
import { cheeks, costOf, deepWall, ledgeShadow, openingOf, sunIn } from './depth';
import { TILE, at, cells, frame, lightByte, mix, mul, rgb, type Frame, type RGB, type Sink, type V3 } from './mesh';

interface Side { f: Frame; a: Vec2; b: Vec2; abut: number; front: boolean; rank: number; curved: boolean; src?: Edge; hole: boolean; near: number; facing: boolean; vista?: boolean }
interface Mass { poly: Vec2[]; holes: Vec2[][]; y0: number; y1: number; ground: boolean; sides: Side[]; o: OBB; area: number; p: Params; part: Part; trimmed: boolean; covered: boolean; terrace?: Side[] }

export interface BuildEnv {
  cor: Corridor;
  /** Whether a point lies inside some other standing building. */
  solidAt(x: number, z: number, y: number, self: string): boolean;
  /** Whether the building with this id is drawn. */
  drawn(id: string): boolean;
  stats: Record<string, number>;
  sun?: V3 | null;
  /** Sink for modelled facades and the triangles still allowed for them. */
  detail?: { g: Sink; proxy: Sink; left: number; reach: number };
}

const WHITE: RGB = [255, 255, 255];
const count = (e: BuildEnv, k: string) => (e.stats[k] = (e.stats[k] ?? 0) + 1);

/** Lifts very dark or very bright wall colours into a range that reads on a phone. */
function tone(c: RGB, lo = 70, hi = 225): RGB {
  const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  if (l < lo) return mix(c, [lo * 1.6, lo * 1.6, lo * 1.6], (lo - l) / (lo * 1.6 - l + 1));
  if (l > hi) return mul(c, hi / l);
  return c;
}

interface Style { tile: number; col: RGB; trim: RGB; bay: number; floor: number; glass: boolean; plain: string; relief: 'fins' | 'ledge' | 'balcony' | 'none' }

const MASONRY: RGB[] = [[206, 150, 92], [164, 88, 66], [100, 112, 128], [222, 190, 136], [146, 112, 88], [84, 90, 100], [150, 176, 160], [214, 150, 118], [112, 138, 164], [228, 222, 210], [170, 112, 80], [128, 146, 118]];
const PASTEL: RGB[] = [[226, 190, 120], [150, 190, 170], [220, 150, 130], [150, 175, 205], [232, 214, 160], [200, 160, 185], [170, 200, 150], [230, 170, 110]];
const GLAZING: RGB[] = [[90, 130, 170], [80, 140, 135], [150, 125, 95], [110, 120, 140], [70, 100, 130], [120, 150, 165]];

/** Pulls washed-out greys and beiges toward a wider set of building colours. */
function vary(c: RGB, set: RGB[], r: Rng, k: number): RGB {
  const sat = (Math.max(...c) - Math.min(...c)) / Math.max(1, ...c);
  return sat > 0.4 ? c : mix(c, r.pick(set), k * (1 - sat * 1.2));
}

function styleOf(p: Params, r: Rng, h: number): Style {
  const old = p.kit === 'shophouse' || p.kit === 'colonial';
  const wall = tone(vary(rgb(p.wall), old ? PASTEL : MASONRY, r, old ? 0.7 : 0.9)), glassC = vary(rgb(p.glass), GLAZING, r, 0.6);
  const t0 = tone(rgb(p.trim), 80, 235), wl = wall[0] * 0.3 + wall[1] * 0.59 + wall[2] * 0.11;
  // trim stands off the wall in value
  const trim = old ? t0 : wl < 140 ? mix(t0, [225, 220, 210], 0.6) : r.chance(0.5) ? mix(t0, [78, 80, 84], 0.6) : mix(t0, [245, 242, 235], 0.5);
  const glazing = p.win[0] * p.win[1];
  let t = 'grid', glass = false, bay = clamp(p.bay, 2.6, 6), relief: Style['relief'] = 'none';
  const curtain = p.mat === 'glass' || (p.kit === 'glass' && glazing > 0.6) || p.pattern === 'mullion' || p.pattern === 'diagrid';
  switch (p.kit) {
    case 'shophouse': {
      t = p.style === 'late' || p.style === 'transitional' ? r.pick(['shophouse2', 'shophouse3', 'shophouse']) : p.style === 'deco' || p.style === 'modern' ? r.pick(['shophouse', 'shophouse4']) : r.pick(['shophouse', 'shophouse2', 'shophouse3', 'shophouse4']);
      bay = clamp(Number(p.x.unit) || p.bay || 5.5, 4, 8); break;
    }
    case 'colonial': t = p.pattern === 'arched' ? 'arched' : 'colonial'; bay = clamp(p.bay, 3.2, 5); relief = 'ledge'; break;
    case 'hdb': t = 'hdb'; bay = 4.2; relief = 'ledge'; break;
    case 'condo': {
      const rail = String(p.x.rail ?? '');
      t = p.style === 'lowrise' ? r.pick(['home', 'balcony2', 'home']) : rail === 'glass' || p.style === 'modern' || p.style === 'luxury' ? r.pick(['balcony', 'balcony', 'curtain2']) : r.pick(['balcony2', 'home', 'balcony']);
      glass = t === 'curtain2'; bay = glass ? 2.2 : 4.6; relief = 'balcony'; break;
    }
    case 'mall':
      if (p.style === 'hawker') { t = 'corridor'; bay = 5; }
      else if (p.pattern === 'blank') { t = 'mall'; bay = 4; }
      else if (p.pattern === 'ribbon' || p.pattern === 'bands') { t = r.pick(['ribbon', 'grid', 'bands']); glass = t === 'bands'; bay = glass ? 2.4 : 4; }
      else { t = p.pattern === 'vertical' ? 'vertical' : p.pattern === 'arched' ? 'arched' : 'grid'; }
      relief = 'ledge'; break;
    case 'utility': t = p.pattern === 'mullion' ? 'curtain' : 'ribbon'; glass = t === 'curtain'; break;
    default:
      if (p.style === 'carpark' || p.interior === 'carpark') { t = 'carpark'; bay = 8; }
      else if (p.pattern === 'louvre') t = 'louvre';
      else if (p.pattern === 'blank') { t = h > 8 ? 'vertical' : 'ribbon'; relief = 'fins'; }
      else if (curtain) {
        glass = true;
        t = p.pattern === 'fins' || p.style === 'fins' ? 'mullion' : p.pattern === 'bands' || p.pattern === 'ribbon' || p.style === 'sunshade' ? 'bands' : p.style === 'flush' ? 'curtain' : r.pick(['curtain', 'curtain2', 'mullion', 'bands']);
        bay = t === 'mullion' ? 1.6 : t === 'curtain' ? 3 : 2.2;
        relief = t === 'bands' ? 'ledge' : t === 'mullion' || p.style === 'framed' ? 'fins' : 'none';
      } else if (p.style === 'hotel') { t = r.pick(['balcony2', 'grid', 'eggcrate']); relief = 'ledge'; }
      else if (p.pattern === 'ribbon' || p.pattern === 'bands') { t = 'ribbon'; relief = 'ledge'; }
      else if (p.pattern === 'vertical' || p.pattern === 'fins' || p.style === 'fins') { t = 'vertical'; bay = clamp(p.bay, 2, 3.2); relief = 'fins'; }
      else if (p.pattern === 'arched') t = 'arched';
      else if (p.pattern === 'balcony' || p.pattern === 'corridor') { t = 'corridor'; bay = 4.5; }
      else if (p.style === 'brutalist') { t = 'eggcrate'; relief = 'fins'; }
      else if (p.pattern === 'punched') t = p.mat === 'granite' || p.mat === 'stone' || h > 40 ? 'punched2' : 'punched';
      else { t = r.pick(['grid', 'grid', 'eggcrate', 'punched2']); relief = r.chance(0.5) ? 'ledge' : 'fins'; }
  }
  if (relief === 'none') relief = t === 'curtain' || t === 'mullion' ? 'fins' : t === 'corridor' ? 'ledge' : r.chance(0.5) ? 'ledge' : 'fins';
  const col = glass ? mix(tone(glassC, 90, 200), wall, t === 'bands' ? 0.6 : 0.3) : wall;
  const plain = p.mat === 'metal' ? 'cladding' : p.mat === 'brick' ? 'brick' : p.mat === 'stone' || p.mat === 'granite' ? 'stone' : p.mat === 'concrete' ? 'concrete' : p.mat === 'timber' ? 'timber' : 'plaster';
  return { tile: TILE[t], col: glass ? mix(col, WHITE, 0.25) : col, trim, bay, floor: t === 'mall' ? 8 : clamp(p.floor || 3.5, 2.8, 6), glass, plain, relief };
}

function side(a: Vec2, b: Vec2, src: Edge | undefined, hole: boolean): Side {
  const ab = src && !src.ctx.exposed ? src.ctx.abut : 0;
  return { f: frame(a, b), a, b, abut: ab, front: !!src?.front, rank: src?.rank ?? 0.5, curved: !!src?.curved, src, hole, near: 999, facing: false };
}

function massOf(part: Part, b: Building, env: BuildEnv, lod: number): Mass | null {
  let poly = part.poly, holes = part.holes, trimmed = false;
  const y0 = part.y0, y1 = part.y1;
  if (y1 - y0 < 0.8 || poly.length < 3) return null;
  const lo = part.onGround ? y0 - 2 : y0;
  if (lod === 0 && env.cor.hit(poly, lo, y1)) {
    const t = env.cor.trim(poly, lo, y1, centroid(poly));
    if (!t || area(t) < Math.max(12, part.area * 0.3)) { count(env, 'dropped'); return null; }
    poly = orient(cleanRing(t, 0.2)); holes = []; trimmed = true; count(env, 'trimmed');
  }
  let sides: Side[];
  if (lod === 0 && !trimmed) sides = part.edges.map((e) => side(e.a, e.b, e, false));
  else {
    if (lod > 0) {
      const o = part.obb, fill = part.area / Math.max(1, 4 * o.hu * o.hv);
      if (lod === 2 && (fill > 0.72 || part.area < 300)) poly = obbCorners(fill > 0.72 ? o : { ...o, hu: o.hu * Math.sqrt(fill), hv: o.hv * Math.sqrt(fill) });
      else poly = orient(simplify(poly, lod === 2 ? Math.max(3, o.hv * 0.3) : 1.2));
      if (lod === 2 || part.area < 1500) holes = [];
    }
    sides = poly.map((a, i) => {
      const c = poly[(i + 1) % poly.length], mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      let best: Edge | undefined, bd = 0.8;
      if (lod < 2) for (const e of part.edges) { const d = distToSeg(mx, mz, e.a[0], e.a[1], e.b[0], e.b[1]); if (d < bd) { bd = d; best = e; } }
      const s = side(a, c, best, false);
      if (trimmed && !best) { s.front = true; s.rank = 1; }
      return s;
    });
  }
  if (lod < 2) for (const h of holes) for (let i = 0; i < h.length; i++) sides.push(side(h[i], h[(i + 1) % h.length], undefined, true));
  const covered = part.covered.reduce((s, c) => s + area(c), 0) > part.area * 0.8;
  void b;
  return { poly, holes, y0, y1, ground: part.onGround, sides, o: trimmed ? obb(poly) : part.obb, area: trimmed ? area(poly) : part.area, p: part.p, part, trimmed, covered };
}

/** Wall with whole bays and floors of the facade tile. */
function facade(g: Sink, s: Side | Frame, y0: number, y1: number, st: Style, u0: number, v0: number, ao0 = 1, ao1 = 1, d = 0, floors?: number) {
  const f = 'f' in s ? s.f : s, [cx, cy] = cells(st.tile);
  const h = y1 - y0; if (h < 0.05) return;
  const curved = 'f' in s && s.curved;
  const bays = curved || f.len < st.bay * 0.6 ? f.len / st.bay : Math.max(1, Math.round(f.len / st.bay));
  const fl = floors ?? (h < st.floor * 0.6 ? h / st.floor : Math.max(1, Math.round(h / st.floor)));
  g.set(st.tile, st.col);
  g.rect(f, 0, f.len, y0, y1, d, [u0, v0, u0 + bays / cx, v0 + fl / cy], ao0, ao1);
  return bays / cx;
}

export function buildBuilding(g: Sink, b: Building, layout: Layout | undefined, lod: number, env: BuildEnv) {
  const r = new Rng(b.seed ^ 0x9e37);
  const p0 = b.p;
  if (p0.kit === 'utility' && (p0.style === 'site' || (lod > 0 && (b.src.area < 150 || p0.style === 'canopy' || p0.style === 'exit')))) return false;
  let parts = b.parts;
  if (lod === 2) {
    const big = [...parts].sort((a, c) => c.area * (c.top - c.base) - a.area * (a.top - a.base));
    parts = big.filter((q, i) => i === 0 || (q.area > 120 && q.top - q.base > 6)).slice(0, b.h > 80 ? 5 : 2);
  } else if (lod === 1 && parts.length > 6) {
    parts = [...parts].sort((a, c) => c.area * (c.top - c.base) - a.area * (a.top - a.base)).slice(0, 8);
  }
  const masses = parts.map((q) => massOf(q, b, env, lod)).filter((m): m is Mass => !!m);
  if (!masses.length) return false;
  // A tower whose podium was cut away loses its support.
  if (lod === 0 && masses.length < parts.length && !masses.some((m) => m.ground) && parts.some((q) => q.onGround)) return false;
  support(masses, b, env, lod);

  const lit = clamp(0.15 + p0.lit * 0.8, 0.2, 0.8);
  g.light = lightByte(b.seed >>> 3, lit, p0.warm > 0.5 || p0.kit === 'hdb' || p0.kit === 'condo' || p0.kit === 'shophouse');
  if (env.detail) env.detail.g.light = env.detail.proxy.light = g.light;
  const G = b.groundY;
  const styles = new Map<string, Style>();
  const style = (p: Params) => { const k = p.kit + p.pattern + p.wall + p.glass; let s = styles.get(k); if (!s) styles.set(k, (s = styleOf(p, r.fork(k), b.h))); return s; };

  if (lod === 0) for (const m of masses) for (const s of m.sides) {
    const [mx, mz] = at(s.f, s.f.len / 2);
    let n = env.cor.near(mx, mz, 160), px = mx, pz = mz;
    if (s.f.len > 30) for (const k of [0.1, 0.9]) { const [qx, qz] = at(s.f, s.f.len * k), q = env.cor.near(qx, qz, 160); if (q && (!n || q.d < n.d)) { n = q; px = qx; pz = qz; } }
    if (n) { s.near = n.d; const dx = n.px - px, dz = n.pz - pz, l = Math.hypot(dx, dz) || 1; s.facing = (dx * s.f.nx + dz * s.f.nz) / l > -0.25 || n.d < 12; }
    if (!s.hole && s.f.len > 3 && env.cor.vista(mx, mz, s.f.nx, s.f.nz, s.f.len / 2)) { s.vista = true; s.facing = true; s.near = Math.min(s.near, 30); }
    // neighbours removed for this track leave walls exposed
    if (s.abut > 0) {
      let held = 0;
      for (const k of [0.2, 0.5, 0.8]) { const [ox, oz] = at(s.f, s.f.len * k, 0.8); if (env.solidAt(ox, oz, G + 1.5, b.id) && env.cor.dist(ox, oz, 4, G, G + 6) > env.cor.margin + 0.5) held++; }
      if (held < 3) s.abut = 0;
    }
  }

  // Single tall slabs get a podium and a set-back shaft.
  if (lod < 2 && masses.length === 1) {
    const m = masses[0], h = m.y1 - m.y0;
    if (m.ground && h > (lod ? 45 : 22) && m.area > (lod ? 500 : 220) && m.o.hv > (lod ? 9 : 6) && !m.holes.length && ['glass', 'concrete', 'condo', 'hdb'].includes(m.p.kit)) {
      const ph = h > 45 ? clamp(m.p.gf + m.p.floor * r.int(1, 3), 8, 18) : m.p.gf + m.p.floor * Math.max(2, Math.round(((h - m.p.gf) / m.p.floor) * 0.6));
      const inset = h > 45 ? clamp(m.o.hv * 0.18, 2, 5) : clamp(m.o.hv * 0.25, 1.8, 3.5);
      const inner = safeInset(m.poly, inset);
      if (area(inner) > m.area * 0.4) {
        const shaft: Mass = { ...m, poly: inner, y0: m.y0 + ph, ground: false, sides: inner.map((a, i) => ({ ...side(a, inner[(i + 1) % inner.length], undefined, false), near: m.sides[i]?.near ?? 999, facing: m.sides[i]?.facing ?? false, vista: m.sides[i]?.vista, curved: m.sides[i]?.curved ?? false })), o: obb(inner), area: area(inner), trimmed: true };
        m.y1 = m.y0 + ph; m.p = { ...m.p, roofline: 'parapet', roofH: 0, top: 'garden', glowMode: 'none' };
        masses.push(shaft);
        if (h > 60 && r.chance(0.8)) {
          const top = shaft.y1, cut = top - clamp(h * 0.15, 10, 30), inner2 = safeInset(inner, clamp(m.o.hv * 0.15, 2, 4));
          shaft.y1 = cut; const keep = shaft.p; shaft.p = { ...keep, roofline: 'parapet', roofH: 0, glowMode: 'none', top: 'none' };
          masses.push({ ...shaft, p: keep, poly: inner2, y0: cut, y1: top, sides: inner2.map((a, i) => ({ ...side(a, inner2[(i + 1) % inner2.length], undefined, false), near: shaft.sides[i]?.near ?? 200, facing: shaft.sides[i]?.facing ?? false })), o: obb(inner2), area: area(inner2) });
        }
      }
    }
  }

  if (lod === 0) for (const m of masses) if (m.terrace) {
    // columns around a sky terrace carry the slab above
    g.set('concrete', [150, 150, 150], 4);
    for (const s of m.terrace) {
      const n = Math.max(1, Math.round(s.f.len / 9));
      for (let i = 0; i < n; i++) { const x = 1.5 + (i / n) * s.f.len; g.box(s.f, x, x + 1.4, m.y0, m.y1, -3, -1.6, 15, 0.7); }
    }
  }
  for (const m of masses) {
    const st = style(m.p);
    if (m.p.kit === 'utility' && m.p.style === 'canopy') { canopy(g, m, st); continue; }
    if (m.p.kit === 'shophouse' && lod < 2) { shophouse(g, m, b, st, layout, lod, r.fork(m.part.index), env); continue; }
    mass(g, m, b, st, layout, lod, r.fork(m.part.index + 7), env);
  }
  g.aoFn = null;
  return true;
}

/** Closes gaps under raised parts, so no slab hangs in the air. */
function support(masses: Mass[], b: Building, env: BuildEnv, lod: number) {
  for (const m of [...masses].sort((p, q) => p.y0 - q.y0)) {
    if (m.ground) continue;
    const c = centroid(m.poly), probes: Vec2[] = [c, ...m.poly.filter((_, i) => i % Math.ceil(m.poly.length / 8) === 0).map((q) => [q[0] + (c[0] - q[0]) * 0.15, q[1] + (c[1] - q[1]) * 0.15] as Vec2)];
    let below = -Infinity, held = 0;
    for (const o of masses) {
      if (o === m || o.y0 >= m.y0 - 0.5) continue;
      const n = probes.filter((q) => pointInPoly(q[0], q[1], o.poly)).length;
      if (n < probes.length * 0.4) continue;
      if (o.y1 >= m.y0 - 1) held = Math.max(held, n);
      below = Math.max(below, o.y1);
    }
    if (held) continue;
    if (lod === 0 && env.solidAt(c[0], c[1], m.y0 - 1, b.id)) continue;
    const gap = m.y0 - (below > -Infinity ? below : b.groundY);
    if (below === -Infinity && (m.p.kit === 'utility' || m.area < 60)) continue;
    if (below === -Infinity && gap < 12 && m.o.hu > m.o.hv * 3) continue; // link bridges
    const floor = below > -Infinity ? below : b.groundY;
    if (lod === 0 && env.cor.hit(m.poly, floor, m.y0)) {
      // over a passage: carry the slab on a recessed core where there is room
      const core = env.cor.trim(safeInset(m.poly, 2), floor, m.y0, c, 2);
      if (core && area(core) > 30) {
        const poly = orient(core);
        masses.push({ ...m, poly, holes: [], y0: floor, y1: m.y0, ground: below === -Infinity, sides: poly.map((a, i) => side(a, poly[(i + 1) % poly.length], undefined, false)), o: obb(poly), area: area(poly), trimmed: true, covered: true, p: { ...m.p, roofline: 'flat', roofH: 0, glowMode: 'none' } });
      }
      continue;
    }
    if (below > -Infinity && gap > 4 && gap < 20 && m.area > 400) {
      // sky terrace: a recessed glazed storey between podium and tower
      const poly = safeInset(m.poly, clamp(m.o.hv * 0.3, 3, 8));
      masses.push({ ...m, terrace: m.sides.filter((s) => !s.hole), poly, holes: [], y0: floor, y1: m.y0, ground: false, sides: poly.map((a, i) => side(a, poly[(i + 1) % poly.length], undefined, false)), o: obb(poly), area: area(poly), trimmed: true, covered: true, p: { ...m.p, roofline: 'flat', roofH: 0, glowMode: 'none', top: 'none' } });
      continue;
    }
    m.y0 = floor;
    if (below === -Infinity) m.ground = true;
  }
}

function canopy(g: Sink, m: Mass, st: Style) {
  const y = Math.min(m.y1, m.y0 + 6);
  g.set('cladding', st.col, 4);
  g.walls(m.poly, y - 0.35, y); g.cap(m.poly, y); g.cap(m.poly, y - 0.35, [], true, 0.6);
  g.set('flat', [90, 92, 95]);
  const step = Math.max(1, Math.floor(m.sides.length / 6));
  for (let i = 0; i < m.sides.length; i += step) { const s = m.sides[i]; if (!s.hole) g.box(s.f, 0.2, 0.4, m.y0 - 0.5, y - 0.35, -0.4, -0.2, 15); }
}

const PITCHED = new Set(['gable', 'hip', 'pyramidal', 'mansard', 'dome', 'pediment']);

function roofLook(p: Params): [string, RGB, number] {
  const c = rgb(p.roof);
  switch (p.roofMat) {
    case 'clay': return ['clay', tone(c, 90, 190), 5];
    case 'slate': return ['clay', tone(c, 70, 150), 5];
    case 'metal': return ['cladding', tone(c, 90, 200), 6];
    case 'green': return ['foliage', WHITE, 6];
    case 'glass': return ['solar', WHITE, 8];
    default: return ['roof', tone(c, 95, 185), 10];
  }
}

function frontTile(kind: string, old: boolean, r: Rng) {
  if (old) return kind === 'food' ? r.pick(['oldfood', 'oldfood2', 'oldfood3']) : kind === 'residence' ? 'door' : r.pick(['oldshop', 'oldshop2', 'oldfood3', 'food']);
  switch (kind) {
    case 'food': return r.pick(['food', 'food2']);
    case 'lobby': return r.pick(['lobby', 'lobby2']);
    case 'residence': return 'door';
    case 'service': return 'service';
    default: return r.pick(['shop', 'shop2', 'shop', 'food2']);
  }
}

function sign(g: Sink, f: Frame, s0: number, s1: number, y0: number, y1: number, d: number, old: boolean, r: Rng) {
  s0 = Math.max(s0, 0.5); s1 = Math.min(s1, f.len - 0.5);
  if (s1 - s0 < 2.4) return;
  const t = old ? r.pick(['signs0', 'signs1', 'signs4', 'signs4']) : r.pick(['signs2', 'signs3']);
  const k = r.int(0, 3), v0 = 1 - (k + 1) / 4;
  // keep the lettering near its 6:1 shape
  const w = Math.min(s1 - s0, (y1 - y0) * 6), h = w / 6, mid = (s0 + s1) / 2, my = (y0 + y1) / 2;
  s0 = mid - w / 2; s1 = mid + w / 2; y0 = my - h / 2; y1 = my + h / 2;
  g.set('flat', [50, 50, 52]); g.box(f, s0, s1, y0, y1, d, d + 0.12, 4 | 8 | 16 | 32);
  g.set(t, WHITE); g.rect(f, s0, s1, y0, y1, d + 0.12, [0.005, v0 + 0.005, 0.995, v0 + 0.245]);
}

const AWNINGS: RGB[] = [[140, 58, 46], [62, 98, 74], [62, 78, 112], [176, 132, 70], [150, 140, 120], [84, 112, 116], [120, 84, 60]];

function awning(g: Sink, f: Frame, s0: number, s1: number, y: number, d: number, out: number, col: RGB) {
  const P = (s: number, yy: number, dd: number): V3 => { const q = at(f, s, dd); return [q[0], yy, q[1]]; };
  g.set('awning', col, 2);
  const u = (s1 - s0) / 2.4;
  g.quad(P(s0, y - 0.6, d + out), P(s1, y - 0.6, d + out), P(s1, y, d), P(s0, y, d), [0, 0.1, u, 0.1, u, 0.9, 0, 0.9]);
  g.quad(P(s1, y - 0.6, d + out), P(s0, y - 0.6, d + out), P(s0, y, d), P(s1, y, d), [0, 0.1, u, 0.1, u, 0.9, 0, 0.9], [0.5, 0.5, 0.4, 0.4]);
  g.rect(f, s0, s1, y - 0.85, y - 0.6, d + out, [0, 0, u, 0.1]);
  g.faceTo(P(s0, y - 0.6, d + out), P(s0, y, d), P(s0, y - 0.6, d), [-f.tx, 0, -f.tz]);
  g.faceTo(P(s1, y - 0.6, d + out), P(s1, y, d), P(s1, y - 0.6, d), [f.tx, 0, f.tz]);
}

/** Room in front of a wall before the corridor. */
const room = (env: BuildEnv, f: Frame, s: number, y: number) => { const [x, z] = at(f, s, 0); return env.cor.dist(x, z, 12, y - 2, y + 6) - env.cor.margin; };

function groundFloor(g: Sink, m: Mass, b: Building, st: Style, layout: Layout | undefined, r: Rng, env: BuildEnv, gh: number, old: boolean): number {
  const plan = layout?.plans[m.part.index];
  const G = m.y0, top = G + gh;
  // small trim only shows up close
  const fine = env.detail?.g ?? g;
  const fronts = new Map<number, Frontage[]>();
  if (!m.trimmed) for (const fr of layout?.frontages ?? []) if (fr.part === m.part.index) { const l = fronts.get(fr.edge); if (l) l.push(fr); else fronts.set(fr.edge, [fr]); }
  const outer = m.sides.filter((s) => !s.hole);
  const kit = m.p.kit;
  const defKind = kit === 'glass' || kit === 'condo' ? 'lobby' : kit === 'colonial' || kit === 'hdb' ? 'residence' : kit === 'utility' ? 'service' : 'shop';

  if (plan?.walkable && !m.trimmed) {
    // void deck: open ground floor on columns around a core
    const core = safeInset(m.poly, Math.min(m.o.hv * 0.55, 5));
    g.set(kit === 'hdb' ? 'void' : 'arcade', kit === 'hdb' ? st.col : WHITE); for (let i = 0; i < core.length; i++) { const f = frame(core[i], core[(i + 1) % core.length]); g.rect(f, 0, f.len, G - 1, top, 0, [0, 0, Math.max(1, Math.round(f.len / 8)), 1], 0.7, 0.5); }
    g.set('concrete', st.col, 6); g.cap(m.poly, top, [], true, 0.5);
    g.set('concrete', tone(st.col, 120));
    for (const s of outer) { const n = Math.max(1, Math.round(s.f.len / 6)); for (let i = 0; i < n; i++) { const x = (i / n) * s.f.len + 0.3; g.box(s.f, x, x + 0.5, G - 1, top, -0.7, -0.2, 15, 0.7); } }
    return top;
  }

  const active = outer.map((s) => {
    if (s.abut > 2 || s.f.len < 2.6) return false;
    if (s.src && fronts.has(s.src.i)) return true;
    if (kit === 'utility') return !!s.vista;
    return !!s.vista || (s.near < 45 && s.facing && s.f.len > 3.5) || (m.trimmed && s.front) || (old && s.front);
  });
  let recess = plan?.recess ?? m.p.arcade ?? 0;
  if (old) recess = Math.max(recess, 2.8);
  else if (kit === 'glass' || kit === 'mall') recess = Math.max(recess, 2.6);
  else if (kit === 'colonial') recess = Math.max(recess, 2.5);
  else if (recess < 0.6) recess = kit === 'utility' ? 0 : m.o.hv > 7 && gh > 3.8 ? 2 : 0.7;
  recess = Math.min(recess, m.o.hv * (old ? 0.5 : 0.35), old ? 3.4 : 4.5);
  const offs = outer.map((_, i) => (active[i] ? recess : 0));
  let inner = recess > 0.05 && active.some(Boolean) ? offsetEdges(m.poly, offs) : m.poly;
  if (inner !== m.poly && (signedArea(inner) <= m.area * 0.25 || signedArea(inner) > m.area * 1.01)) { inner = m.poly; recess = 0; }
  const deep = recess > 1;

  outer.forEach((s, i) => {
    const a = inner[i], c = inner[(i + 1) % inner.length], f = frame(a, c);
    if (s.abut >= gh) return;
    if (!active[i]) {
      if (kit === 'colonial' && s.abut < 2) facade(g, s, G, top, st, 0, 0, 0.6, 0.95);
      else if (s.abut < 2 && f.len > 3 && s.near < 100) {
        g.set(kit === 'utility' ? 'louvre' : 'service', st.col); g.rect(f, 0, f.len, G, top, 0, [0, 0, Math.max(1, Math.round(f.len / 6)), 1], 0.6, 0.9);
        g.set('stone', [110, 106, 100]); g.wall(a, c, G - 1.5, G, undefined, 0.5, 0.6);
      } else { g.set(st.plain, mul(st.glass ? st.trim : st.col, 0.85), 6); g.wall(a, c, G - 1.5, top, undefined, 0.5, 0.9); }
      if (kit === 'colonial' && s.abut < 2) { g.set('stone', mul(st.col, 0.8)); g.wall(a, c, G - 1.5, G + 0.3, undefined, 0.5, 0.6); }
      return;
    }
    const list = s.src ? fronts.get(s.src.i) : undefined;
    const unit = old ? 5.5 : defKind === 'lobby' ? 9 : 7;
    const n = Math.max(1, Math.round(f.len / unit)), w = f.len / n;
    const lobby = frontTile('lobby', false, r);
    const S = sunIn(f, env.sun);
    const near60 = s.near < 50 && s.facing && !s.curved;
    for (let k = 0; k < n; k++) {
      const fr = list?.[Math.min(list.length - 1, Math.floor((k / n) * list.length))];
      let kind: string = fr?.kind ?? (defKind === 'shop' && r.chance(0.4) ? 'food' : defKind);
      if (kind === 'service' && s.near < 40 && kit !== 'utility') kind = defKind;
      if (s.vista && (kind === 'service' || kind === 'residence')) kind = r.chance(0.5) ? 'food' : 'shop';
      const tile = kind === 'lobby' && !old ? lobby : frontTile(kind, old, r);
      const s0 = k * w, s1 = s0 + w;
      const fh = Math.min(gh, old ? 3.6 : 5.5);
      g.set(tile, st.col);
      const sh = recess > 0.05 ? ledgeShadow(S, recess + 0.3, fh, gh - fh) : undefined;
      g.fq(f, [[s0, G, 0], [s1, G, 0], [s1, G + fh, 0], [s0, G + fh, 0]], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], [deep ? 0.75 : 0.8, deep ? 0.75 : 0.8, deep ? 0.6 : 0.85, deep ? 0.6 : 0.85], sh);
      if (near60 && kind !== 'lobby') {
        // piers and a stall riser frame each shopfront
        fine.set(old ? 'plaster' : 'stone', old ? mix(st.col, st.trim, 0.5) : mul(st.trim, 0.9), 3);
        fine.box(f, s0, s0 + 0.35, G, G + fh, 0, 0.4, 1 | 4 | 8, 0.7);
        fine.box(f, s1 - 0.35, s1, G, G + fh, 0, 0.4, 1 | 4 | 8, 0.7);
        fine.box(f, s0, s1, G + fh - (deep ? 0.5 : 1.05), G + fh, 0, 0.45, 1 | 32, 0.85);
        if (!old && kind === 'shop') { fine.set('stone', [90, 88, 86], 3); fine.box(f, s0 + 0.35, s1 - 0.35, G, G + 0.4, 0, 0.2, 1 | 16, 0.7); }
      } else if (near60) {
        fine.set('cladding', mul(st.trim, 0.8), 3);
        for (let x = s0; x < s1 - 0.5; x += w / 4) fine.box(f, x, x + 0.15, G, G + fh, 0, 0.25, 1 | 4 | 8, 0.8);
        fine.box(f, s0, s1, G + Math.min(3.2, fh - 0.6), G + Math.min(3.2, fh - 0.6) + 0.2, 0, 0.25, 1 | 32);
      }
      if (gh > fh + 0.05) { g.set(gh - fh > 1.5 ? 'louvre' : st.plain, st.glass ? st.trim : st.col, 4); g.shade = S && recess > 1 ? 1 : 0; g.rect(f, s0, s1, G + fh, top, 0, undefined, 0.8, 0.6); g.shade = 0; }
      const close = s.near < 50 && s.facing;
      if (close && (kind === 'shop' || kind === 'food') && w > 3.4 && !s.curved && (old || r.chance(0.75))) {
        if (deep) sign(g, s.f, (k / n) * s.f.len + 0.6, ((k + 1) / n) * s.f.len - 0.6, top - 0.78, top - 0.04, 0.03, old, r);
        else sign(g, f, s0 + 0.6, s1 - 0.6, G + fh - 0.95, G + fh - 0.15, near60 ? 0.46 : 0.02, old, r);
        if (!deep && r.chance(0.5)) { const out = Math.min(1.4, room(env, f, s0 + w / 2, G) - 0.2); if (out > 0.7) awning(g, f, s0 + 0.4, s1 - 0.4, G + fh - 1.1, 0, out, r.pick(AWNINGS)); }
        if (deep && old && r.chance(0.35)) { const x = (k / n) * s.f.len, sw = s.f.len / n, out = Math.min(1.3, room(env, s.f, x + sw / 2, G) - 0.2); if (out > 0.7) awning(g, s.f, x + 0.4, x + sw - 0.4, top - 0.85, 0, out, r.pick(AWNINGS)); }
      }
      if (close && kind === 'lobby' && !deep && k === (n >> 1)) {
        const out = Math.min(2.5, room(env, f, s0 + w / 2, G) - 0.3);
        if (out > 1) { g.set('cladding', mul(st.trim, 0.7), 4); g.box(f, s0 + 0.5, s1 - 0.5, G + Math.min(fh, 4.2), G + Math.min(fh, 4.2) + 0.3, 0, out, 61); }
      }
    }
    g.set('stone', [110, 106, 100]); g.rect(f, 0, f.len, G - 1.5, G + (deep ? 0.12 : 0.05), 0, undefined, 0.6, 0.7);
    if (deep) {
      // walkway floor, soffit and columns on the outer line
      const A = s.a, B = s.b, fy = G + 0.12;
      g.set('paving', [200, 190, 175], 3);
      const lit = S ? clamp((gh * S[2]) / S[1] / recess, 0, 1) : 1, hi = 0.5 + (1 - lit) * 0.5, lo = hi - 0.5;
      g.fq(s.f, [[0, fy, 0], [s.f.len, fy, 0], [s.f.len, fy, -recess], [0, fy, -recess]], [0, 1, 0], undefined, [0.9, 0.9, 0.6, 0.6], lit < 0.98 ? [lo, lo, hi, hi] : undefined);
      g.set('stone', [120, 115, 108]); g.wall(A, B, G - 1.5, fy, undefined, 0.6, 0.8);
      g.set('plaster', mul(st.trim, 0.9), 5);
      g.quadTo([A[0], top, A[1]], [B[0], top, B[1]], [c[0], top, c[1]], [a[0], top, a[1]], [0, -1, 0], undefined, [0.7, 0.7, 0.45, 0.45]);
      const cols = Math.max(1, Math.round(s.f.len / (old ? 5.5 : 7))), cw = old ? 0.5 : 0.8;
      g.set(old ? 'plaster' : st.plain === 'plaster' ? 'concrete' : st.plain, old ? mix(st.col, st.trim, 0.5) : st.trim, 4);
      for (let k = 0; k <= cols; k++) {
        const x = clamp((k / cols) * s.f.len, cw / 2, s.f.len - cw / 2);
        if (k === cols && !old) break;
        g.box(s.f, x - cw / 2, x + cw / 2, G, top - 0.8, -cw - 0.05, -0.05, 15, 0.7);
        if (near60) {
          fine.set(g.tile, g.col, 4);
          // plinth, capital and a cross beam back to the shopfront
          fine.box(s.f, x - cw / 2 - 0.08, x + cw / 2 + 0.08, G, G + 0.6, -cw - 0.13, 0.03, 31, 0.7);
          fine.box(s.f, x - cw / 2 - 0.1, x + cw / 2 + 0.1, top - 1.1, top - 0.8, -cw - 0.15, 0.05, 15 | 32, 0.8);
          fine.box(s.f, x - 0.15, x + 0.15, top - 0.4, top, -recess, -0.35, 4 | 8 | 32, 0.6);
        }
      }
      // downstand beam
      g.box(s.f, 0, s.f.len, top - 0.8, top, -0.35, 0, 1 | 2 | 32, 0.85);
      if (old || near60) { g.set('glow', [255, 200, 140]); for (let k = 0; k < cols; k++) { const x = ((k + 0.5) / cols) * s.f.len; g.box(s.f, x - 0.3, x + 0.3, top - 0.08, top, -recess / 2 - 0.3, -recess / 2 + 0.3, 32); } }
    }
  });
  for (const s of m.sides) if (s.hole) { g.set(st.plain, st.col); g.wall(s.a, s.b, G - 1, top, undefined, 0.5, 0.8); }
  void b;
  return top;
}

function mass(g: Sink, m: Mass, b: Building, st: Style, layout: Layout | undefined, lod: number, r: Rng, env: BuildEnv) {
  const p = m.p, H = m.y1 - m.y0, G = b.groundY;
  let rh = clamp(p.roofH || 0, 0, H * 0.4);
  const pitched = PITCHED.has(p.roofline) && rh > 0.5;
  if (pitched && lod === 2 && m.area < 400) rh = 0;
  const eave = m.y1 - (pitched || ['crown', 'stepped', 'slanted', 'spire', 'curved'].includes(p.roofline) ? rh : 0);
  let y0 = m.y0;
  const plan = layout?.plans[m.part.index];
  const gh = clamp(plan?.height ?? p.gf ?? 4, 3, Math.min(9, Math.max(3, H)));
  const u0 = r.int(0, 7), v0 = r.int(0, 7);
  const [, cy] = cells(st.tile);

  if (m.ground) {
    if (lod === 0 && eave - m.y0 > gh + 2) y0 = groundFloor(g, m, b, st, layout, r, env, gh, false);
    else if (lod === 0) {
      if ((p.kit === 'utility' && eave - m.y0 < 14) || (eave - m.y0 > 2.2 && eave - m.y0 < 8)) { pavilion(g, m, st, eave, r, env); return; }
      // single storey
      for (const s of m.sides) {
        if (s.near < 60 && s.facing && s.f.len > 3 && p.kit !== 'utility' && !s.hole) {
          g.set(frontTile(p.kit === 'condo' || p.kit === 'colonial' ? 'residence' : 'shop', false, r), st.col);
          g.rect(s.f, 0, s.f.len, m.y0, eave, 0, [0, 0, Math.max(1, Math.round(s.f.len / 6)), 1], 0.7, 1);
        } else { g.set(p.kit === 'utility' && s.front && s.f.len > 4 ? 'service' : st.plain, st.col); g.rect(s.f, 0, s.f.len, m.y0, eave, 0, [0, 0, Math.max(1, Math.round(s.f.len / 6)), 1], 0.6, 1); }
        g.set('concrete', [110, 108, 104]); g.wall(s.a, s.b, m.y0 - 1.5, m.y0);
      }
      y0 = eave;
    } else if (lod === 1 && eave - m.y0 > gh + 3 && p.kit !== 'utility') {
      for (const s of m.sides) {
        if (s.abut > gh) continue;
        g.set(p.kit === 'condo' || p.kit === 'hdb' || p.kit === 'colonial' ? 'door' : st.glass ? 'lobby' : 'shop', st.col);
        g.rect(s.f, 0, s.f.len, m.y0, m.y0 + gh, 0, [0, 0, Math.max(1, Math.round(s.f.len / 8)), 1], 0.6, 0.85);
      }
      g.set('concrete', [100, 98, 95]); if (G > 4.5) g.walls(m.poly, m.y0 - 3, m.y0, 0.5, 0.6);
      y0 = m.y0 + gh;
    }
  } else if (lod < 2) {
    g.set('concrete', mul(st.trim, 0.95)); g.cap(m.poly, m.y0, m.holes, true, 0.75);
  }

  const wallH = eave - y0;
  if (wallH > 0.05) {
    const floors = Math.max(1, Math.round(wallH / st.floor)), fh = wallH / floors;
    let u = u0;
    const hood = r.chance(0.7) ? r.range(0.4, 0.8) : 0;
    for (const s of m.sides) {
      let base = y0;
      if (m.ground && s.abut > 0) base = Math.max(y0, Math.min(eave, G + s.abut - 0.5));
      if (eave - base < 0.3) continue;
      const vb = v0 + ((base - y0) / fh) / cy;
      const narrow = s.f.len < 1.6 && !s.curved;
      const blank = narrow;
      if (blank) { g.set(st.plain, st.glass ? st.trim : st.col, 6); g.wall(s.a, s.b, base, eave, undefined, 0.7, 1); continue; }
      const end = p.kit === 'hdb' && s.f.len < m.o.hv * 2.3 && m.o.hu > m.o.hv * 2;
      const sst = s.vista && !openingOf(st.tile) ? { ...st, tile: TILE.grid, glass: false } : p.kit !== 'hdb' || lod > 0 ? st : end ? { ...st, tile: TILE.punched, bay: 5, relief: 'none' as const } : s.rank < 0.5 && !s.front ? { ...st, tile: TILE.corridor } : st;
      const lowAo = base - G < 1 ? 0.55 : base - G < 12 ? 0.78 : 0.92;
      const det = lod === 0 && !s.hole && !s.curved && s.facing && s.f.len > 3.5 && base === y0 ? model(g, s, m, base, eave, fh, sst, u, vb, lowAo, hood, r, env) : null;
      if (det) {
        u += det.du;
        if (det.top < eave - 0.1) {
          facade(g, s, det.top, eave, sst, u - det.du, vb + Math.round((det.top - base) / fh) / cy, 1, 1, 0, Math.max(1, Math.round((eave - det.top) / fh)));
          relief(g, s, det.top, eave, fh, sst, r, env, true);
        }
        continue;
      }
      if (lod === 0 && wallH > 14 && base - G < 12) {
        const split = Math.round(8 / fh) * fh, yb = base + split;
        facade(g, s, base, yb, sst, u, vb, lowAo, 1, 0, Math.round(split / fh));
        const du = facade(g, s, yb, eave, sst, u, vb + Math.round(split / fh) / cy, 1, 1, 0, Math.max(1, Math.round((eave - yb) / fh)))!;
        u += s.curved ? du : Math.ceil(du);
      } else {
        const yb = lod > 0 && m.ground && base === m.y0 ? base - 1 : base;
        const du = facade(g, s, yb, eave, sst, u, vb, lowAo, lod === 2 ? 1.0 : 1, 0, Math.max(1, Math.round((eave - base) / fh)))!;
        u += s.curved ? du : Math.ceil(du);
      }
      if (lod === 0 && !s.hole && !s.curved && s.facing && s.near < 160 && s.f.len > 5) relief(g, s, base, eave, fh, sst, r, env, floors > 6 && s.near > (env.detail?.reach ?? 160));
      else if (lod === 0 && !s.hole && !s.curved && s.f.len > 10 && wallH > 25 || lod === 1 && !s.hole && s.f.len > 12 && wallH > 30) {
        // coarse fins and bands keep mid-distance towers from reading flat
        g.set('flat', st.trim);
        if (st.relief === 'ledge') for (let k = 4; k < floors; k += 5) g.box(s.f, 0, s.f.len, base + k * fh, base + k * fh + 1, 0, 1, 1 | 16 | 32);
        else for (let x = 0.5; x < s.f.len; x += Math.max(8, s.f.len / 5)) g.box(s.f, x - 0.5, x + 0.5, base, eave, 0, 1.2, 1 | 4 | 8, 0.8);
      }
    }
  }

  // cornice over the ground floor and at the roofline
  if (lod === 0 && !pitched) {
    for (const s of m.sides) {
      if (s.hole || s.curved || s.f.len < 3 || s.abut > H - 1) continue;
      g.set(st.plain === 'cladding' || st.glass ? 'flat' : st.plain, st.trim, 4);
      const free = s.near < 8 ? clamp(Math.min(room(env, s.f, 0.5, y0), room(env, s.f, s.f.len - 0.5, y0)) + 0.6, 0.2, 2) : 2;
      if (s.near < 100 && !m.covered) {
        g.box(s.f, -0.3, s.f.len + 0.3, eave - 0.5, eave + 0.1, 0, Math.min(free, 1.1), 1 | 16 | 32 | 4 | 8);
        if (s.near < 60) (env.detail?.g ?? g).set(g.tile, g.col, 4).box(s.f, -0.1, s.f.len + 0.1, eave - 0.9, eave - 0.5, 0, Math.min(free, 0.7), 1 | 32, 0.8);
      }
      if (m.ground && y0 > m.y0 && y0 < eave && s.near < 60 && s.abut < 2) (env.detail?.g ?? g).set(g.tile, g.col, 4).box(s.f, -0.2, s.f.len + 0.2, y0 - 0.15, y0 + 0.3, 0, Math.min(free, 1.0), 1 | 16 | 32 | 4 | 8);
    }
  }
  roof(g, m, b, st, eave, rh, lod, r, env.detail?.g ?? g);
}

/** Builds the lower floors of a wall in real geometry when the allowance permits. */
function model(g: Sink, s: Side, m: Mass, y0: number, y1: number, fh: number, st: Style, u0: number, v0: number, ao: number, hood: number, r: Rng, env: BuildEnv) {
  const D = env.detail, o = openingOf(st.tile);
  if (!D || !o || s.near > D.reach || (D.left < 200 && !s.vista) || m.o.hv < 2.5) return null;
  const f = s.f, bays = Math.max(1, Math.round(f.len / st.bay)), all = Math.max(1, Math.round((y1 - y0) / fh));
  const tier = s.near < D.reach * 0.5 ? 0 : 1;
  const cap = o.kind === 'glass' ? 120 : o.kind === 'slot' ? 90 : o.kind === 'band' ? 60 : tier ? 26 : 40;
  let floors = Math.min(all, Math.max(2, Math.round((cap + Math.max(0, 12 - (y0 - m.part.y0))) / fh)));
  if (all - floors <= 2) floors = all;
  while (floors > 1 && costOf(st.tile, bays, floors, tier) > Math.min(D.left, 6000)) floors = Math.floor(floors * 0.7);
  if (floors < 1 || costOf(st.tile, bays, floors, tier) > D.left) return null;
  const free = s.near < 8 ? Math.min(room(env, f, 0.5, y0), room(env, f, f.len - 0.5, y0), room(env, f, f.len / 2, y0)) + 0.5 : 3;
  const front = clamp(free - 0.3, 0, 0.45), maxDepth = front + Math.min(2.4, m.o.hv * 0.3);
  const top = floors === all ? y1 : y0 + floors * fh;
  const d = D.g, before = d.tris, [cx, cy] = cells(st.tile), seed = r.int(1, 1e9);
  // the first storeys above the street, nearest the eye, are cut deepest
  const low = o.kind === 'slot' || o.kind === 'glass' ? floors : Math.min(floors, Math.max(0, Math.round((16 - (y0 - m.part.y0 + m.part.base)) / fh)));
  const spec = { f, bays, tile: st.tile, col: st.col, trim: st.trim, plain: st.plain, glass: st.glass, u0, front, maxDepth, sun: env.sun ?? null, seed, proud: free - front };
  if (low > 0) deepWall(d, { ...spec, y0, y1: y0 + low * fh, floors: low, v0, tier, ao, hood: clamp(free - front, 0, Math.max(hood, 0.5) * 1.5), boost: o.kind === 'slot' || o.kind === 'glass' ? 1.2 : 1.45 });
  if (low < floors) deepWall(d, { ...spec, y0: y0 + low * fh, y1: top, floors: floors - low, v0: v0 + low / cy, tier: 1, ao: 1, hood: 0 });
  d.set(st.glass ? 'cladding' : st.plain, st.glass ? st.trim : st.col, 4);
  cheeks(d, f, y0, top, 0, front);
  // close the gap between the recessed glass and the flat wall above or the storey below
  const back = maxDepth - front;
  if (back > 0) d.box(f, 0, f.len, y0, top, -back, 0, 16 | 32);
  D.proxy.set(st.tile, st.col); D.proxy.rect(f, 0, f.len, y0, top, front, [u0, v0, u0 + bays / cx, v0 + floors / cy], ao, 1);
  D.left -= d.tris - before;
  count(env, 'deepWalls');
  void g;
  return { top, du: Math.ceil(bays / cells(st.tile)[0]) };
}

/** Single-storey kiosks, station exits and sheds: framed glazing, louvres and an overhanging roof. */
function pavilion(g: Sink, m: Mass, st: Style, eave: number, r: Rng, env: BuildEnv) {
  const G = m.y0, H = eave - G, util = m.p.kit === 'utility';
  const glassy = st.glass || m.p.style === 'exit';
  const body = tone(st.glass ? st.trim : st.col, 110, 200);
  const tile = util ? (glassy ? 'lobby' : 'louvre') : m.p.kit === 'condo' || m.p.kit === 'colonial' ? 'door' : frontTile(r.chance(0.5) ? 'food' : 'shop', false, r);
  const inset = Math.min(0.6, m.o.hv * 0.2);
  const inner = safeInset(m.poly, inset);
  const band = Math.min(0.7, H * 0.2);
  for (let i = 0; i < inner.length; i++) {
    const f = frame(inner[i], inner[(i + 1) % inner.length]);
    const t = util && i % 2 ? (glassy ? 'louvre' : 'service') : tile;
    const S = sunIn(f, env.sun);
    g.set(t, t === 'louvre' ? mix(body, WHITE, 0.5) : body);
    const n = Math.max(1, Math.round(f.len / (t === 'louvre' ? 4 : 6)));
    const rows = Math.max(1, Math.round((H - band) / 4.5));
    g.fq(f, [[0, G, 0], [f.len, G, 0], [f.len, eave - band, 0], [0, eave - band, 0]], [0, 0, 1], [0, 0, n, 0, n, rows, 0, rows], [0.75, 0.75, 0.7, 0.7], ledgeShadow(S, inset + 0.8, H - band, band));
    g.set('stone', [105, 102, 98], 3); g.box(f, 0, f.len, G - 1.5, G + 0.35, 0, 0.15, 1 | 16, 0.7);
  }
  g.set('cladding', body, 3);
  for (const s of m.sides) {
    if (s.hole || s.f.len < 1) continue;
    const n = Math.max(1, Math.round(s.f.len / 4.5));
    for (let k = 0; k < n; k++) g.box(s.f, (k / n) * s.f.len, (k / n) * s.f.len + 0.3, G - 0.5, eave - band, -inset, 0, 1 | 4 | 8, 0.75);
  }
  const near = Math.min(...m.sides.map((s) => s.near));
  const out = safeInset(m.poly, -clamp(near - 0.8, 0.1, 1.1));
  g.set('cladding', mul(body, 0.8), 4); g.walls(out, eave - band, eave + 0.1);
  g.set('timber', [210, 190, 170], 4); g.cap(out, eave - band, [], true, 0.6);
  g.set(r.chance(0.5) ? 'foliage' : 'roof', [200, 200, 200], 6); g.cap(out, eave + 0.1);
  if (m.area > 80 && m.o.hv > 3) {
    const q = obbCorners({ ...m.o, hu: m.o.hu * 0.4, hv: m.o.hv * 0.4 });
    if (q.every((c) => pointInPoly(c[0], c[1], m.poly))) { g.set('louvre', [190, 190, 190], 3); g.walls(q, eave, eave + 1.2, 0.7, 1); g.set('solar', WHITE, 6); g.cap(q, eave + 1.2); }
  }
}

function relief(g: Sink, s: Side, y0: number, y1: number, fh: number, st: Style, r: Rng, env: BuildEnv, upper = false) {
  const f = s.f, H = y1 - y0, floors = Math.round(H / fh);
  const free = s.near < 6 ? Math.min(room(env, f, 0.5, y0), room(env, f, f.len - 0.5, y0), room(env, f, f.len / 2, y0)) : 5;
  if (free < 0.4) return;
  const bays = Math.max(1, Math.round(f.len / st.bay)), bw = f.len / bays;
  const limit = Math.min(floors, 8);
  if (upper) {
    // a heavier frame carries the relief up the tower
    g.set(st.glass ? 'flat' : st.plain, st.trim, 4);
    const d = Math.min(free, 1.4), every = Math.max(3, Math.ceil(floors / 8));
    for (let i = 0; i < floors; i += every) g.box(f, 0, f.len, y0 + i * fh - 0.3, y0 + i * fh + 0.6, 0, d, 1 | 16 | 32);
    const n = clamp(Math.round(f.len / 9), 1, 6);
    for (let i = 0; i <= n; i++) { const x = clamp((i / n) * f.len, 0.5, f.len - 0.5); g.box(f, x - 0.5, x + 0.5, y0, y1, 0, d * 0.85, 1 | 4 | 8, 0.85); }
    return;
  }
  switch (st.relief) {
    case 'fins': {
      const d = Math.min(free, 1.0), step = Math.max(1, Math.ceil(bays / 10));
      g.set(st.glass ? 'flat' : st.plain, st.trim, 4);
      for (let i = 0; i <= bays; i += step) { const x = clamp(i * bw, 0.3, f.len - 0.3); g.box(f, x - 0.3, x + 0.3, y0, y1, 0, d, 1 | 4 | 8, 0.8); }
      break;
    }
    case 'ledge': {
      const d = Math.min(free, 0.9), step = Math.max(1, Math.ceil(floors / 12));
      g.set(st.glass ? 'flat' : st.plain, st.trim, 4);
      for (let i = 1; i < floors; i += step) g.box(f, 0, f.len, y0 + i * fh - 0.2, y0 + i * fh + 0.2 * step, 0, d, 1 | 16 | 32);
      break;
    }
    case 'balcony': {
      const d = Math.min(free, 1.5); if (d < 0.8) return;
      g = env.detail?.g ?? g;
      const step = bays > 6 ? 2 : 1;
      for (let i = (bays > 2 ? 1 : 0); i < bays; i += step + (bays > 3 ? 1 : 0)) {
        const a = i * bw + 0.3, c = (i + 1) * bw - 0.3;
        for (let k = 0; k < limit; k++) {
          const y = y0 + k * fh;
          g.set('flat', st.trim); g.box(f, a, c, y - 0.1, y + 0.12, 0, d, 1 | 4 | 8 | 16 | 32);
          g.set('flat', [120, 140, 150]); g.box(f, a, c, y + 0.12, y + 1.05, d - 0.06, d, 1 | 2);
          g.box(f, a, a + 0.06, y + 0.12, y + 1.05, 0, d, 4); g.box(f, c - 0.06, c, y + 0.12, y + 1.05, 0, d, 8);
        }
        g.set('plaster', st.trim); g.box(f, a - 0.2, a, y0, y0 + limit * fh, 0, d, 1 | 4 | 8 | 16, 0.8);
      }
      break;
    }
  }
  void r;
}

function roof(g: Sink, m: Mass, b: Building, st: Style, eave: number, rh: number, lod: number, r: Rng, fine: Sink) {
  const p = m.p, [rt, rc, rs] = roofLook(p), top = eave + rh;
  const glow = p.glowMode === 'crown' || p.glowMode === 'edges' || p.glowMode === 'bands';
  if (rh > 0.5 && PITCHED.has(p.roofline)) { pitched(g, m, eave, rh, p.roofline !== 'gable', st, [rt, rc, rs], lod, false); return; }
  if (rh > 0.5) {
    const kind = p.roofline;
    if (kind === 'slanted' || kind === 'curved') {
      const o = m.o, hAt = (q: Vec2) => { const t = ((q[0] - o.c[0]) * o.u[0] + (q[1] - o.c[1]) * o.u[1]) / (o.hu || 1); return eave + rh * (kind === 'curved' ? 1 - t * t * 0.9 : 0.5 + 0.5 * t); };
      const c = centroid(m.poly), cy = hAt(c);
      for (let i = 0; i < m.poly.length; i++) {
        const a = m.poly[i], d = m.poly[(i + 1) % m.poly.length], L = Math.hypot(d[0] - a[0], d[1] - a[1]);
        g.set(st.tile, st.col);
        g.quad([a[0], eave, a[1]], [d[0], eave, d[1]], [d[0], Math.max(eave + 0.05, hAt(d)), d[1]], [a[0], Math.max(eave + 0.05, hAt(a)), a[1]], [0, 0, L / 12, 0, L / 12, (hAt(d) - eave) / 14, 0, (hAt(a) - eave) / 14]);
        g.set(rt, rc, rs); g.faceTo([a[0], Math.max(eave + 0.05, hAt(a)), a[1]], [d[0], Math.max(eave + 0.05, hAt(d)), d[1]], [c[0], cy, c[1]], [0, 1, 0]);
      }
      return;
    }
    if (kind === 'crown' || kind === 'stepped' || kind === 'spire') {
      g.set(rt, rc, rs); g.cap(m.poly, eave, m.holes);
      const k = clamp(m.o.hv * 0.25, 1.5, 6);
      const i1 = safeInset(m.poly, k);
      const mid = kind === 'crown' ? top : eave + rh * 0.5;
      if (kind === 'crown') { g.set('louvre', mix(st.trim, [150, 150, 150], 0.4), 4); g.walls(i1, eave, mid, 0.7, 1); }
      else for (let i = 0; i < i1.length; i++) facade(g, frame(i1[i], i1[(i + 1) % i1.length]), eave, mid, st, 0, 0, 0.8, 1);
      g.set(rt, rc, rs); g.cap(i1, mid);
      if (glow && lod < 2) { g.set('glow', rgb(p.glow)); g.walls(safeInset(i1, -0.15), mid - 1.2, mid - 0.2); }
      else if (glow) { g.set('glow', rgb(p.glow)); g.walls(safeInset(i1, -0.3), mid - 2.5, mid); }
      if (kind !== 'crown') {
        const i2 = safeInset(i1, k);
        if (kind === 'spire') { const c = centroid(i2); g.set('cladding', st.trim); for (let i = 0; i < i2.length; i++) { const a = i2[i], d = i2[(i + 1) % i2.length]; g.face([a[0], mid, a[1]], [d[0], mid, d[1]], [c[0], top, c[1]]); } }
        else { g.set('louvre', st.trim, 4); g.walls(i2, mid, top); g.set(rt, rc, rs); g.cap(i2, top); }
      }
      return;
    }
  }
  // flat roof
  const garden = p.top === 'garden' || p.top === 'pool';
  if (garden && lod < 2) g.set('foliage', WHITE, 8); else g.set(rt === 'clay' ? 'roof' : rt, rc, rs);
  g.cap(m.poly, eave, m.holes, false, lod === 0 ? 0.9 : 1);
  if (glow && lod < 2 && b.h > 30) { g.set('glow', rgb(p.glow)); g.walls(safeInset(m.poly, -0.35), eave - 1.6, eave - 0.7); }
  if (lod === 2 || m.covered) return;
  if (lod === 0 && m.area > 40 && !m.holes.length) {
    const inner = safeInset(m.poly, 0.3), ph = 1.0;
    g.set(st.glass ? 'flat' : st.plain, st.trim, 4);
    g.walls(m.poly, eave, eave + ph);
    g.walls([...inner].reverse(), eave, eave + ph, 0.6, 0.9);
    g.loft(m.poly, eave + ph, inner, eave + ph);
  }
  if ((p.top === 'none' && lod > 0) || m.area < (lod ? 150 : 60) || m.o.hv < (lod ? 4 : 2.5)) return;
  const o = m.o;
  const fits = (q: Vec2[]) => q.every((c) => pointInPoly(c[0], c[1], m.poly, m.holes));
  const block = (u: number, v: number, hu: number, hv: number) => obbCorners({ ...o, c: obbPoint(o, u, v), hu, hv });
  if (p.top === 'pool') { const q = block(o.hu * 0.3, 0, Math.min(10, o.hu * 0.3), Math.min(4, o.hv * 0.4)); if (fits(q)) { g.set('pool', WHITE, 8); g.prism(q, eave, eave + 0.4); } }
  const hu = clamp(o.hu * 0.35, 1.5, 12), hv = clamp(o.hv * 0.4, 1.2, 8), ph = clamp(b.h * 0.05, 2.8, 6);
  const q = block(garden ? -o.hu * 0.4 : r.range(-0.2, 0.2) * o.hu, 0, garden ? hu * 0.6 : hu, hv);
  if (fits(q) && (!garden || m.area > 600)) {
    g.set(p.kit === 'hdb' || p.kit === 'condo' ? 'concrete' : 'louvre', p.kit === 'hdb' ? st.col : [175, 178, 180], 4); g.walls(q, eave, eave + ph, 0.7, 1);
    g.set('roof', [140, 140, 138], 8); g.cap(q, eave + ph);
    if (lod === 0) {
      const lip = safeInset(q, -0.4);
      g.set('cladding', [150, 152, 155], 4); g.prism(lip, eave + ph - 0.1, eave + ph + 0.3, true);
      const c = centroid(q), f = frame(c, [c[0] + o.u[0], c[1] + o.u[1]]), y = eave + ph + 0.3;
      // cooling towers with fan cowls, or a mast on tall roofs
      const n = clamp(Math.floor(hu / 2), 1, 4);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 3, w = Math.min(1.2, hv * 0.7);
        g.set('cladding', [190, 192, 190], 3); g.box(f, x - w, x + w, y, y + 1.8, -w, w, 31, 0.75);
        g.set('flat', [60, 62, 64]); g.box(f, x - w * 0.7, x + w * 0.7, y + 1.8, y + 2.3, -w * 0.7, w * 0.7, 31);
      }
      if (b.h > 60) { g.set('flat', [170, 170, 172]); g.box(f, -0.2, 0.2, y, y + 12, -0.2, 0.2, 15); g.set('glow', [255, 60, 40]); g.box(f, -0.4, 0.4, y + 12, y + 12.8, -0.4, 0.4, 31); }
    }
  }
  if (lod === 0 && !garden) {
    const g = fine, n = clamp(Math.floor(m.area / 120), 2, 10);
    for (let i = 0; i < n; i++) {
      const cu = r.range(-0.75, 0.75) * o.hu, cv = r.range(-0.7, 0.7) * o.hv, a = r.range(0.8, 2.2), c2 = r.range(0.7, 1.5);
      if (!fits(block(cu, cv, a, c2))) continue;
      const c = obbPoint(o, cu, cv), f = frame(c, [c[0] + o.u[0], c[1] + o.u[1]]);
      if (p.top === 'solar' || (i % 4 === 3 && m.area > 300)) { g.set('solar', WHITE, 4); g.box(f, -a, a, eave + 0.3, eave + 0.5, -c2, c2, 31); continue; }
      const h = r.range(1.2, 2.4);
      g.set(i % 3 ? 'cladding' : 'louvre', [185, 188, 190], 3); g.box(f, -a, a, eave, eave + h, -c2, c2, 31, 0.7);
      g.set('flat', [70, 72, 75]); g.box(f, -a * 0.5, a * 0.5, eave + h, eave + h + 0.25, -c2 * 0.6, c2 * 0.6, 31);
      if (i % 2 && fits(block(cu + a + 2, cv, 2, 0.4))) { g.set('cladding', [160, 162, 165], 3); g.box(f, a, a + 4, eave + 0.4, eave + 1.1, -0.35, 0.35, 1 | 2 | 8 | 16); }
    }
  }
  if (lod === 0 && garden && m.area > 200) {
    const g = fine;
    // pergola and planters on roof gardens
    const c = obbPoint(o, o.hu * 0.3, 0), f = frame(c, [c[0] + o.u[0], c[1] + o.u[1]]);
    if (p.top !== 'pool' && fits(block(o.hu * 0.3, 0, 4, 2.5))) {
      g.set('timber', [200, 180, 160], 3);
      for (const [x, z] of [[-3.5, -2], [3.5, -2], [-3.5, 2], [3.5, 2]]) g.box(f, x - 0.12, x + 0.12, eave, eave + 3, z - 0.12, z + 0.12, 15);
      for (let x = -4; x <= 4; x += 0.8) g.box(f, x, x + 0.3, eave + 3, eave + 3.25, -2.5, 2.5, 4 | 8 | 16 | 32);
    }
    g.set('hedge', WHITE, 3);
    for (const s of m.sides) if (!s.hole && s.f.len > 8) g.box(s.f, 1, s.f.len - 1, eave, eave + 1.5, -1.4, -0.5, 1 | 2 | 16, 0.7);
  }
}

function pitched(g: Sink, m: Mass, eave: number, rh: number, hip: boolean, st: Style, look: [string, RGB, number], lod: number, across: boolean, over = 0.8) {
  const [rt, rc, rs] = look, o = m.o;
  const fill = m.area / Math.max(1, 4 * o.hu * o.hv);
  if (fill < 0.8 || m.holes.length || m.trimmed && fill < 0.9) {
    const d = Math.min(m.o.hv * 0.8, rh * 1.8), inner = safeInset(m.poly, d);
    g.set(rt, rc, rs);
    if (lod === 0) { const out = safeInset(m.poly, -0.7); g.loft(out, eave - 0.1, inner, eave + rh); g.set('timber', [170, 150, 130], 4); g.walls(out, eave - 0.35, eave - 0.1); g.cap(out, eave - 0.35, [], true, 0.5); g.set(rt, rc, rs); }
    else g.loft(m.poly, eave, inner, eave + rh);
    g.cap(inner, eave + rh);
    return;
  }
  const U = across ? o.v : o.u, V = across ? o.u : o.v, hu = across ? o.hv : o.hu, hv = across ? o.hu : o.hv;
  const e = lod === 0 ? over : 0, eu = hip ? e : Math.min(e, 0.15);
  const P = (u: number, v: number, y: number): V3 => [o.c[0] + U[0] * u + V[0] * v, y, o.c[1] + U[1] * u + V[1] * v];
  const ey = eave - (e * rh) / hv, ry = eave + rh;
  const slope = Math.hypot(hv + e, rh) / rs, len = (2 * (hu + eu)) / rs;
  const ridge = hip ? Math.max(0, hu - hv) : hu + eu;
  g.set(rt, rc, rs);
  for (const sg of [1, -1]) {
    const dir: V3 = [V[0] * sg, 1, V[1] * sg];
    const a = P(-hu - eu, sg * (hv + e), ey), b = P(hu + eu, sg * (hv + e), ey), c = P(ridge, 0, ry), d = P(-ridge, 0, ry);
    const k = (hu + eu - ridge) / rs;
    if (ridge < 0.05) g.faceTo(a, b, c, dir, [0, 0, len, 0, len / 2, slope]);
    else g.quadTo(a, b, c, d, dir, [0, 0, len, 0, len - k, slope, k, slope]);
    if (e > 0.5 && !hip) {
      // fascia board and soffit following the slope
      const dn = (q: V3, h = 0.22): V3 => [q[0], q[1] - h, q[2]];
      g.set('flat', mul(st.trim, 0.8)); g.quadTo(dn(a), dn(b), b, a, [V[0] * sg, 0, V[1] * sg]);
      g.set('timber', [170, 150, 130], 4); g.quadTo(dn(a), dn(b), P(hu + eu, sg * hv, eave - 0.2), P(-hu - eu, sg * hv, eave - 0.2), [0, -1, 0], undefined, [0.7, 0.7, 0.5, 0.5]);
      g.set(rt, rc, rs);
    }
  }
  if (lod === 0 && ridge > 0.5) {
    g.set('flat', mul(rc, 0.75));
    for (const sg of [1, -1]) g.quadTo(P(-ridge, sg * 0.25, ry - 0.12), P(ridge, sg * 0.25, ry - 0.12), P(ridge, 0, ry + 0.14), P(-ridge, 0, ry + 0.14), [V[0] * sg, 1, V[1] * sg]);
  }
  for (const sg of [1, -1]) {
    const dir: V3 = [U[0] * sg, hip ? 1 : 0, U[1] * sg];
    if (hip) { g.set(rt, rc, rs); g.faceTo(P(sg * (hu + e), -hv - e, ey), P(sg * (hu + e), hv + e, ey), P(sg * ridge, 0, ry), dir, [0, 0, (2 * hv) / rs, 0, hv / rs, slope]); }
    else {
      g.set(st.plain, mul(st.col, 0.92), 6); g.faceTo(P(sg * hu, -hv, eave), P(sg * hu, hv, eave), P(sg * hu, 0, ry), dir);
      if (lod === 0 && rh > 1.5) { g.set('louvre', [90, 84, 78], 2); const o2 = sg * (hu + 0.04); g.quadTo(P(o2, -0.5, eave + rh * 0.3), P(o2, 0.5, eave + rh * 0.3), P(o2, 0.5, eave + rh * 0.3 + 0.6), P(o2, -0.5, eave + rh * 0.3 + 0.6), dir); }
    }
  }
  if (e > 0.5 && hip) { g.set('flat', mul(st.trim, 0.8)); for (const sg of [1, -1]) { g.quadTo(P(-hu - eu, sg * (hv + e), ey - 0.25), P(hu + eu, sg * (hv + e), ey - 0.25), P(hu + eu, sg * (hv + e), ey), P(-hu - eu, sg * (hv + e), ey), [V[0] * sg, 0, V[1] * sg]); g.quadTo(P(sg * (hu + eu), -hv - e, ey - 0.25), P(sg * (hu + eu), hv + e, ey - 0.25), P(sg * (hu + eu), hv + e, ey), P(sg * (hu + eu), -hv - e, ey), [U[0] * sg, 0, U[1] * sg]); } }
  if (e > 0 && (hip || e <= 0.5)) { g.set('timber', [150, 130, 110], 4); const sy = hip && e > 0.5 ? ey - 0.25 : ey; g.quadTo(P(-hu - eu, -hv - e, sy), P(hu + eu, -hv - e, sy), P(hu + eu, hv + e, sy), P(-hu - eu, hv + e, sy), [0, -1, 0], undefined, [0.5, 0.5, 0.5, 0.5]); }
}

function shophouse(g: Sink, m: Mass, b: Building, st: Style, layout: Layout | undefined, lod: number, r: Rng, env: BuildEnv) {
  const p = m.p, H = m.y1 - m.y0, G = m.y0;
  const rh = clamp(p.roofH || 2, 1.2, Math.min(3.5, H * 0.3));
  const eave = m.y1 - rh;
  const plan = layout?.plans[m.part.index];
  const gh = clamp(plan?.height ?? p.gf, 3.2, 4.6);
  const outer = m.sides.filter((s) => !s.hole);
  let front = outer.find((s) => s.front) ?? [...outer].sort((a, c) => c.rank - a.rank || a.near - c.near)[0];
  if (m.trimmed) front = [...outer].filter((s) => s.f.len > 3).sort((a, c) => a.near - c.near)[0] ?? front;
  const look = roofLook(p.roofMat === 'membrane' ? { ...p, roofMat: 'clay', roof: '#9a5a40' } : p);
  // ridge runs parallel to the street front
  const across = Math.abs(front.f.nx * m.o.u[0] + front.f.nz * m.o.u[1]) > 0.7;
  const two = eave - G > gh + 2.2;
  const parapet = p.style === 'deco' || p.style === 'late' || p.style === 'modern' || (String(p.x.crown) !== 'eave' && r.chance(0.4));
  let y0 = G;
  if (lod === 0 && two) {
    for (const s of outer) if (s === front) s.front = true;
    y0 = groundFloor(g, m, b, st, layout, r, env, gh, true);
  }
  const floors = Math.max(1, Math.round((eave - y0) / clamp(p.floor, 3, 4.5))), fh = (eave - y0) / floors;
  for (const s of m.sides) {
    const isFront = s === front || s.front || (!!s.vista && s.abut < 2) || (s.abut < 2 && (s.rank > 0.55 || (s.near < 40 && s.facing && s.f.len > 3.5)));
    let base = y0;
    if (s.abut > 2 && !isFront) base = Math.max(y0, G + s.abut - 0.3);
    if (eave - base < 0.3) continue;
    if (isFront && !s.hole && s.f.len > 2.5) {
      const n = Math.max(1, Math.round(s.f.len / st.bay));
      g.set(st.tile, st.col);
      const yb = lod > 0 ? base - 0.5 : base;
      const D = env.detail, cost = costOf(st.tile, n, floors, 0);
      const close = lod === 0 && s.near < (env.detail?.reach ?? 60) && s.facing;
      const free = close ? Math.min(room(env, s.f, 0.3, eave), room(env, s.f, s.f.len / 2, eave), room(env, s.f, s.f.len - 0.3, eave)) + 0.5 : 0;
      if (close && D && s.near < D.reach && cost < D.left && base === y0) {
        const d = D.g, before = d.tris, fr = clamp(free - 0.6, 0, 0.35);
        deepWall(d, { f: s.f, y0: base, y1: eave, bays: n, floors, tile: st.tile, col: st.col, trim: st.trim, plain: 'plaster', glass: false, u0: 0, v0: 0, front: fr, maxDepth: 0.7, boost: 1.3, sun: env.sun ?? null, tier: 0, ao: 0.9, seed: r.int(1, 1e9), hood: 0.25 });
        d.set('plaster', st.col, 4); cheeks(d, s.f, base, eave, 0, fr);
        D.proxy.set(st.tile, st.col); D.proxy.rect(s.f, 0, s.f.len, base, eave, fr, [0, 0, n, floors], 0.85, 1);
        if (parapet) { D.proxy.set('plaster', st.col, 4); D.proxy.box(s.f, 0, s.f.len, eave, eave + clamp((p.roofH || 2) * 0.75, 1.1, 2), fr - 0.35, fr + 0.08, 1 | 2 | 16); }
        const [x, z] = at(s.f, 0, fr);
        if (free - fr > 0.3) shopRelief(d, { ...s.f, x, z }, base, eave, n, floors, st, p, free - fr, parapet, r);
        D.left -= d.tris - before; count(env, 'deepWalls');
        continue;
      }
      g.rect(s.f, 0, s.f.len, yb, eave, 0, [0, 0, n, floors], lod ? 0.6 : 0.85, 1);
      if (free > 0.45) shopRelief(D?.g ?? g, s.f, base, eave, n, floors, st, p, free, parapet, r);
    } else if (s.abut < 2 && s.f.len > 3 && !s.hole) {
      // rear and exposed side walls
      g.set(lod === 0 ? 'punched' : 'plaster', mul(st.col, 0.88), 6);
      const n = Math.max(1, Math.round(s.f.len / 4.5)) / 3;
      const D = env.detail, nb = Math.round(n * 3), cost = costOf(TILE.punched, nb, floors, 1);
      if (lod === 0 && D && s.near < D.reach * 0.5 && s.facing && cost < D.left) {
        const before = D.g.tris;
        deepWall(D.g, { f: s.f, y0: base, y1: eave, bays: nb, floors, tile: TILE.punched, col: mul(st.col, 0.88), trim: st.trim, plain: 'plaster', glass: false, u0: 0, v0: 0, front: 0, maxDepth: 0.35, sun: env.sun ?? null, tier: 1, ao: 0.7, seed: 1 });
        D.proxy.set('punched', mul(st.col, 0.88)); D.proxy.rect(s.f, 0, s.f.len, base, eave, 0, [0, 0, nb / 3, floors / 3], 0.7, 1);
        D.left -= D.g.tris - before;
      } else g.rect(s.f, 0, s.f.len, lod ? base - 0.5 : base, eave, 0, [0, 0, n, floors / 3], 0.65, 1);
    } else if (s.f.len > 2.5 && eave - base > 2.5) {
      // party wall showing above a lower neighbour
      g.set('punched', mul(st.col, 0.88), 6);
      g.rect(s.f, 0, s.f.len, base, eave, 0, [0, 0, Math.max(1, Math.round(s.f.len / 4.5)) / 3, Math.max(1, Math.round((eave - base) / fh)) / 3], 0.75, 1);
    } else { g.set('plaster', mul(st.col, 0.85), 6); g.wall(s.a, s.b, base, eave, undefined, 0.7, 1); }
  }
  const close = lod === 0 && front.near < 70;
  const over = close ? clamp(Math.min(room(env, front.f, 0.3, eave), room(env, front.f, front.f.len - 0.3, eave)) + 0.4, 0, parapet ? 0.3 : 1.3) : 0;
  pitched(g, m, eave, rh, p.roofline === 'hip', st, look, close ? 0 : 1, across, over);
}

/** Raised trim, window surrounds, sunshades and parapets on a shophouse front. */
function shopRelief(g: Sink, f: Frame, base: number, eave: number, n: number, floors: number, st: Style, p: Params, free: number, parapet: boolean, r: Rng) {
  const w = f.len / n, fh = (eave - base) / floors, D = (d: number) => Math.min(d, free - 0.05);
  const wins = st.tile === TILE.shophouse2 || st.tile === TILE.shophouse4 ? 2 : 3;
  const arched = st.tile === TILE.shophouse2 || st.tile === TILE.shophouse3;
  const shade = r.chance(0.4) ? r.pick(AWNINGS) : null, balcony = !shade && free > 1 && r.chance(0.25);
  const rich = n * floors <= 12;
  g.set('plaster', st.trim, 3);
  for (let k = 0; k <= n; k++) {
    const x = clamp(k * w, 0.25, f.len - 0.25);
    g.box(f, x - 0.25, x + 0.25, base, eave, 0, D(0.3), 1 | 4 | 8, 0.85);
    if (rich) for (let fl = 0; fl < floors; fl++) { const y = base + (fl + 1) * fh; g.box(f, x - 0.33, x + 0.33, y - 0.6, y - 0.25, 0, D(0.4), 1 | 4 | 8 | 32, 0.8); }
  }
  for (let k = 0; k <= floors; k++) {
    const y = base + k * fh, last = k === floors;
    g.box(f, 0, f.len, y - (last ? 0.35 : 0.25), y + 0.1, 0, D(last ? 0.75 : 0.45), 1 | 16 | 32 | 4 | 8);
    if (last) {
      g.box(f, 0, f.len, y - 0.6, y - 0.35, 0, D(0.45), 1 | 32, 0.8);
      if (rich) for (let x = 0.3; x < f.len - 0.3; x += 0.6) g.box(f, x, x + 0.2, y - 0.85, y - 0.6, 0, D(0.35), 1 | 4, 0.7);
    }
  }
  for (let k = 0; k < n; k++) for (let fl = 0; fl < floors; fl++) {
    const y0 = base + fl * fh;
    for (let i = 0; i < wins; i++) {
      const span = (w * (400 / 480)) / wins, cx = k * w + w * (40 / 480) + (i + 0.5) * span, hw = span * 0.36;
      const yt = y0 + fh * (1 - 120 / 480), ys = y0 + fh * (1 - 395 / 480);
      g.set('plaster', st.trim, 3);
      g.box(f, cx - hw - 0.15, cx + hw + 0.15, ys - 0.16, ys + 0.02, 0, D(0.35), 1 | 32 | 4 | 8);
      if (rich) { g.box(f, cx - hw - 0.16, cx - hw, ys, yt, 0, 0.16, 1 | 4 | 8); g.box(f, cx + hw, cx + hw + 0.16, ys, yt, 0, 0.16, 1 | 4 | 8); }
      if (shade && fl === 0 || shade && !arched && rich) awning(g, f, cx - hw - 0.1, cx + hw + 0.1, yt + 0.4, 0.05, D(0.9), shade);
      else if (!arched) g.box(f, cx - hw - 0.22, cx + hw + 0.22, yt + 0.12, yt + 0.3, 0, D(0.55), 1 | 32 | 4 | 8);
      else if (rich) g.box(f, cx - 0.12, cx + 0.12, yt + hw * 0.9, yt + hw * 0.9 + 0.35, 0, D(0.25), 1 | 4 | 8);
    }
    if (balcony && fl === 0) {
      const a = k * w + 0.6, c = (k + 1) * w - 0.6, d = D(1.0);
      g.set('plaster', st.trim, 3); g.box(f, a, c, y0 + 0.1, y0 + 0.3, 0, d, 61);
      g.set('flat', [45, 48, 46]); g.box(f, a, c, y0 + 1.15, y0 + 1.22, d - 0.06, d, 1 | 16);
      for (let x = a; x <= c; x += 0.35) g.rect(f, x, x + 0.05, y0 + 0.3, y0 + 1.15, d - 0.02);
    }
  }
  if (parapet) {
    const ph = clamp((p.roofH || 2) * 0.75, 1.1, 2);
    g.set('plaster', st.col, 4); g.box(f, 0, f.len, eave, eave + ph, -0.35, 0.08, 1 | 2 | 4 | 8 | 16);
    g.set('plaster', st.trim, 3); g.box(f, 0, f.len, eave + ph, eave + ph + 0.2, -0.4, D(0.25), 1 | 16 | 32 | 4 | 8);
    for (let k = 0; k <= n; k++) { const x = clamp(k * w, 0.25, f.len - 0.25); g.box(f, x - 0.25, x + 0.25, eave, eave + ph + 0.6, -0.4, D(0.22), 61); }
    for (let k = 0; k < n; k++) {
      const mid = (k + 0.5) * w, hw = Math.min(1.8, w * 0.3), y = eave + ph + 0.2;
      g.set('plaster', st.col, 4);
      if (p.style === 'deco' || p.style === 'modern') { g.box(f, mid - hw, mid + hw, y, y + 0.6, -0.35, 0.08, 61); g.box(f, mid - hw * 0.5, mid + hw * 0.5, y + 0.6, y + 1.1, -0.35, 0.08, 61); }
      else {
        const P = (s: number, h: number, d: number): V3 => { const q = at(f, s, d); return [q[0], y + h, q[1]]; };
        const arc: [number, number][] = [[-1, 0], [-0.8, 0.55], [-0.4, 0.9], [0, 1], [0.4, 0.9], [0.8, 0.55], [1, 0]];
        for (let i = 0; i + 1 < arc.length; i++) {
          const [u0, v0] = arc[i], [u1, v1] = arc[i + 1];
          g.set('plaster', st.col, 4);
          g.faceTo(P(mid, 0, 0.08), P(mid + u0 * hw, v0, 0.08), P(mid + u1 * hw, v1, 0.08), [f.nx, 0, f.nz]);
          g.faceTo(P(mid, 0, -0.3), P(mid + u0 * hw, v0, -0.3), P(mid + u1 * hw, v1, -0.3), [-f.nx, 0, -f.nz]);
          g.set('plaster', st.trim, 3);
          g.quadTo(P(mid + u0 * hw, v0, 0.08), P(mid + u1 * hw, v1, 0.08), P(mid + u1 * hw, v1, -0.3), P(mid + u0 * hw, v0, -0.3), [f.tx * (u0 + u1), 1, f.tz * (u0 + u1)]);
        }
      }
    }
  }
}

/**
 * The track roofs the arcade shortcut with a row of shophouses whose end walls and back are plain
 * (layout from `chinatown` in src/phone/track/setpieces.ts). Dress those faces just outside them.
 */
export function dressArcade(g: Sink, cor: Corridor) {
  const a = cor.track.pathIndex('arcade'), path = cor.track.data.paths[a];
  if (!a || !path?.branch) return;
  const S = path.samples.filter((m) => m.style === 'arcade');
  if (!S.length) return;
  const WALLS = ['#d8b48a', '#9cc0b0', '#d89a8a', '#e0cc90', '#a8b8cc', '#c8a0b0'];
  const st = cor.track.strips[a], back = path.branch.side, s0 = S[0].s + 3, s1 = S[S.length - 1].s - 1;
  const n = Math.max(3, Math.round((s1 - s0) / 5)), L = (s1 - s0) / n, H = 5.2, TOP = 9.4;
  const trim: RGB = [238, 230, 214], r = new Rng(77);
  const pt = (s: number, side: number, out: number) => {
    const f = st.frame(s, makeFrame()), d = side * ((side > 0 ? f.L : f.R) + out);
    return { p: [f.x + f.fz * d, f.z - f.fx * d] as Vec2, y: f.y + f.g * clamp(d, -f.R, f.L), fx: f.fx, fz: f.fz };
  };
  /** Frame from p to q whose normal points along (nx, nz). */
  const face = (p: Vec2, q: Vec2, nx: number, nz: number) => { const f = frame(p, q); return f.nx * nx + f.nz * nz > 0 ? f : frame(q, p); };
  const upper = (f: Frame, y0: number, y1: number, col: RGB) => {
    const bays = Math.max(1, Math.round(f.len / 5)), tile = TILE[r.pick(['shophouse', 'shophouse2', 'shophouse3'])];
    deepWall(g, { f, y0, y1, bays, floors: 1, tile, col, trim, plain: 'plaster', glass: false, u0: 0, v0: 0, front: 0.5, maxDepth: 0.45, sun: null, tier: 0, ao: 0.9, seed: r.int(1, 1e9) });
    g.set('plaster', trim, 4);
    cheeks(g, f, y0, y1, 0, 0.5);
    g.box(f, -0.1, f.len + 0.1, y1 - 0.2, y1 + 0.25, -0.3, 0.95, 1 | 4 | 8 | 16 | 32);
    g.box(f, 0, f.len, y1 - 0.45, y1 - 0.2, 0.5, 0.7, 1 | 32, 0.8);
    g.box(f, 0, f.len, y0 - 0.1, y0 + 0.2, -0.3, 0.75, 1 | 4 | 8 | 16 | 32);
    for (let i = 0; i <= bays; i++) { const x = clamp((i / bays) * f.len, 0.25, f.len - 0.25); g.box(f, x - 0.25, x + 0.25, y0, y1, 0.5, 0.7, 1 | 4 | 8, 0.85); }
  };
  const lower = (f: Frame, y: number, top: number, col: RGB) => {
    const bays = Math.max(1, Math.round(f.len / 5)), bw = f.len / bays;
    for (let i = 0; i < bays; i++) {
      g.set(frontTile(r.chance(0.5) ? 'food' : 'shop', true, r), col);
      g.rect(f, i * bw, (i + 1) * bw, y - 0.3, top - 1.1, 0.06, [0, 0, 1, 1], 0.8, 0.9);
      g.set('plaster', col, 4); g.box(f, i * bw, (i + 1) * bw, top - 1.1, top, 0, 0.3, 1 | 32, 0.8);
      sign(g, f, i * bw + 0.5, (i + 1) * bw - 0.5, top - 1.05, top - 0.2, 0.3, true, r);
      awning(g, f, i * bw + 0.5, (i + 1) * bw - 0.5, top - 1.15, 0.3, 1.1, r.pick(AWNINGS));
    }
    g.set('plaster', mix(col, trim, 0.5), 4);
    for (let i = 0; i <= bays; i++) { const x = clamp(i * bw, 0.25, f.len - 0.25); g.box(f, x - 0.25, x + 0.25, y - 1, top, 0, 0.5, 1 | 4 | 8, 0.7); }
  };
  for (let k = 0; k < n; k++) {
    const u = s0 + k * L, v = u + L, col = rgb(WALLS[k % WALLS.length]), mid = pt(u + L / 2, back, 0);
    g.light = lightByte(k * 5 + 3, 0.8, true);
    const R0 = pt(u, back, 5.4), R1 = pt(v, back, 5.4);
    const fb = face(R0.p, R1.p, mid.fz * back, -mid.fx * back);
    upper(fb, R0.y + 4.6, R0.y + TOP, col);
    lower(fb, R0.y, R0.y + 4.6, col);
    for (const [s, sg] of [[u, -1], [v, 1]]) {
      if ((sg < 0 && k > 0) || (sg > 0 && k < n - 1)) continue;
      const F = pt(s, -back, 0.5), B = pt(s, back, 0.4), R = pt(s, back, 5.4);
      const nx = mid.fx * sg, nz = mid.fz * sg;
      upper(face(F.p, R.p, nx, nz), F.y + H, F.y + TOP, col);
      lower(face(B.p, R.p, nx, nz), B.y, B.y + H, col);
    }
  }
}
