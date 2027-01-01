// Layout of pedestrian bridges: cleaned deck profiles, piers, stairs and lift towers. Pure: no three.js.
import type { City } from '../kit/city';
import { bbox, clamp, cumulative, frameAt, Grid } from '../kit/geom';
import type { Structure, WalkEdge } from '../kit/types';
import { routeDist } from './routes';
import { isBelow, modelOf } from './model';

export interface Span { w: WalkEdge; pts: number[]; cum: number[]; hw: number; stairs: boolean; /** which ends connect to another span */ joined: [boolean, boolean]; /** bitmask of ends served by stairs or a lift */ attached: number; /** the clad, open-sided span over Shenton Way */ framed?: boolean }
export interface Pier { x: number; z: number; y0: number; y1: number; dx: number; dz: number; hw: number }
export interface Access { kind: 'lift' | 'stairs' | 'steps' | 'ramp'; x: number; y: number; z: number; g: number; /** direction leaving the deck */ dx: number; dz: number; hw: number; /** run of a flight */ run: number; flights: number; span: Span }
export interface Crossing {
  key: number; st: Structure | null; spans: Span[]; piers: Pier[]; access: Access[];
  /** 'poh' = LTA overhead bridge, 'enclosed' = building link, 'foot' = low footbridge */
  kind: 'poh' | 'enclosed' | 'foot'; roof: boolean; depth: number; x: number; z: number; seed: number;
  /** Detailed treatment for named crossings and those seen from the race routes. */
  look?: Look;
}
export type Look = 'read' | 'gardenBay' | 'boardwalk' | 'overhead' | 'link';

function lookOf(name: string, kind: Crossing['kind'], x: number, z: number, total: number): Look | undefined {
  if (/^Read Bridge/i.test(name)) return 'read';
  if (/Garden Bay/i.test(name)) return 'gardenBay';
  if (/Anderson|Cavenagh|Helix|Skyway|Barrage|Flyover/i.test(name) || total < 8 || routeDist(x, z) >= 80) return undefined;
  if (kind === 'poh') return 'overhead';
  if (kind === 'enclosed') return 'link';
  // open timber boardwalks belong to Gardens by the Bay
  return !name && x > 1000 && z > -300 && z < 700 ? 'boardwalk' : undefined;
}

const keyOf = (w: WalkEdge, end: number) => {
  const id = end ? w.to : w.from, i = end ? w.pts.length - 3 : 0;
  return id ?? `${Math.round(w.pts[i] * 2)},${Math.round(w.pts[i + 2] * 2)}`;
};
const endPt = (p: number[], end: number) => (end ? p.slice(-3) : p.slice(0, 3));

export class Spans {
  private comp = new Map<number, number>();
  private comps: WalkEdge[][] = [];
  private grid = new Grid<number>(64);
  private built = new Map<number, Crossing | null>();
  private foot: Map<string, WalkEdge[]> | null = null;

  constructor(readonly city: City) {
    const adj = new Map<string, WalkEdge[]>(), list: WalkEdge[] = [];
    for (const w of city.data.walks) {
      if (w.owner !== 'structures' || (w.grade !== 'elevated' && w.grade !== 'ramp') || w.pts.length < 6) continue;
      if (w.edge !== undefined && city.edge(w.edge) && !isBelow(city.edge(w.edge))) continue; // carried on the road deck
      list.push(w);
      for (const k of [0, 1]) { const id = keyOf(w, k), l = adj.get(id); if (l) l.push(w); else adj.set(id, [w]); }
    }
    for (const w of list) {
      if (this.comp.has(w.id)) continue;
      const c = this.comps.length, members = [w];
      this.comp.set(w.id, c);
      for (let i = 0; i < members.length; i++) for (const k of [0, 1]) for (const o of adj.get(keyOf(members[i], k))!) if (!this.comp.has(o.id)) { this.comp.set(o.id, c); members.push(o); }
      this.comps.push(members);
      for (const o of members) { const r = bbox(o.pts, 3); this.grid.insert({ minX: r.minX - 20, minZ: r.minZ - 20, maxX: r.maxX + 20, maxZ: r.maxZ + 20 }, c); }
    }
  }

  in(r: { minX: number; minZ: number; maxX: number; maxZ: number }) { return this.grid.query(r).map((c) => this.get(c)).filter((c): c is Crossing => !!c); }
  all() { return this.comps.map((_, c) => this.get(c)).filter((c): c is Crossing => !!c); }
  get(c: number) { if (!this.built.has(c)) this.built.set(c, this.layout(c)); return this.built.get(c)!; }

  private groundWalks(id: string) {
    if (!this.foot) {
      this.foot = new Map();
      for (const w of this.city.data.walks) if (w.grade === 'ground') for (const k of [w.from, w.to]) if (k) { const l = this.foot.get(k); if (l) l.push(w); else this.foot.set(k, [w]); }
    }
    return this.foot.get(id) ?? [];
  }

  private layout(c: number): Crossing | null {
    const city = this.city, M = modelOf(city), ws = this.comps[c];
    const st = ws.map((w) => M.structure(w)).find((s) => !!s) ?? null;
    const deg = new Map<string, number>();
    for (const w of ws) for (const k of [0, 1]) deg.set(keyOf(w, k), (deg.get(keyOf(w, k)) ?? 0) + 1);

    let total = 0, crest = -Infinity,  wet = 0, covered = 0, lift = 0,  inside = 0, need = 0, cycle = 0, liftRoad = 0;
    for (const w of ws) {
      const cum = city.walkCum[w.id], L = cum[cum.length - 1];
      let wmax = -Infinity;
      for (let i = 1; i < w.pts.length; i += 3) { wmax = Math.max(wmax, w.pts[i]); lift = Math.max(lift, w.pts[i] - city.ground(w.pts[i], w.pts[i + 2])); }
      crest = Math.max(crest, wmax);
      total += L; if (w.covered) covered += L; if (w.kind === 'cycleway') cycle += L;
      if (w.kind === 'steps') continue;
      const step = Math.max(2, L / 60);
      for (let s = 0; s <= L; s += step) {
        const f = frameAt(w.pts, cum, s);
        if (!city.isLandFast(f.x, f.z)) wet += step;
        if (city.buildingAt(f.x, f.z)) inside += step;
        for (const h of city.nearEdges(f.x, f.z, 16, (e) => e.grade !== 'tunnel')) {
          // anything close to or above the walk's crest is not crossed from above
          if (h.dist > h.edge.width / 2 + 0.5 || h.y > wmax - 3) continue;
          const g = frameAt(h.edge.pts, h.edge.cum, h.s), cos = Math.abs(g.dx * f.dx + g.dz * f.dz);
          if (cos < 0.75 || h.edge.kind === 'motorway') {
            liftRoad = Math.max(liftRoad, wmax);
            need = Math.max(need, h.edge.grade === 'trench' ? Math.max(h.y, city.ground(f.x, f.z) - 5) : h.y);
          }
        }
      }
    }
    if (total < 4 || (inside > total * 0.85 && wet === 0)) return null;
    const overRoad = need > 0;
    const main = ws.filter((w) => w.kind !== 'steps');
    if (!main.length) return null;
    const seed = Math.abs(Math.round(ws[0].pts[0] * 3 + ws[0].pts[2] * 7)) % 997;
    const depth = overRoad ? 0.8 : 0.55;
    const roofed = covered > total * 0.4;
    const ends = ws.flatMap((w) => [0, 1].filter((k) => deg.get(keyOf(w, k)) === 1).map((k) => ({ w, k })));
    const inBld = (x: number, z: number) => !!city.buildingAt(x, z);
    const bothIn = ends.filter(({ w, k }) => { const p = endPt(w.pts, k); return inBld(p[0], p[2]); }).length;
    const sky = /skyway/i.test(st?.name ?? '') || lift > 16;
    // long cycle routes keep their gentle ramps from data
    const route = (cycle > total * 0.5 && total > 100) || (!!st && st.edges.length > 0) || (st?.kind === 'footbridge' && !roofed && total > 100);
    const bay = /Garden Bay/i.test(st?.name ?? '');
    const kind: Crossing['kind'] = bay && overRoad ? 'poh' : !overRoad || sky || route ? 'foot' : bothIn >= 2 || (/link|gateway/i.test(st?.name ?? '') && !roofed) ? 'enclosed' : 'poh';
    const top = kind !== 'foot' ? Math.max(liftRoad, need + 5.4 + depth + 0.05) : crest;
    const C: Crossing = { key: c, st, spans: [], piers: [], access: [], kind, roof: kind !== 'foot' || roofed, depth, x: ws[0].pts[0], z: ws[0].pts[2], seed };
    if (kind !== 'foot' && bay) C.roof = false;
    const look = lookOf(st?.name ?? '', kind, C.x, C.z, total);
    if (look) C.look = look;

    // Nodes that keep their data height because a gentle ramp reaches them.
    const nodeY = new Map<string, number>();
    const keepRamp = new Set<number>();
    if (kind !== 'foot') {
      for (const w of main) {
        const cum = city.walkCum[w.id], L = cum[cum.length - 1];
        // a long smooth climb is a real ramp
        let rough = false;
        for (let i = 1; i < cum.length; i++) if (Math.abs(w.pts[i * 3 + 1] - w.pts[i * 3 - 2]) / Math.max(0.5, cum[i] - cum[i - 1]) > 0.2) rough = true;
        if (!rough && L > 25 && Math.abs(w.pts[1] - w.pts[w.pts.length - 2]) > 1.5 && !roadBelow(city, w, cum, depth, top)) keepRamp.add(w.id);
      }
      for (const w of ws) for (const k of [0, 1]) {
        const id = keyOf(w, k), y = endPt(w.pts, k)[1];
        const fixed = keepRamp.has(w.id) && y < top - 0.5;
        if (!nodeY.has(id) || (!fixed && w.kind !== 'steps')) nodeY.set(id, fixed ? y : w.kind === 'steps' ? nodeY.get(id) ?? (deg.get(id) === 1 ? y : top) : top);
      }
    }

    for (const w of ws) {
      const cum = city.walkCum[w.id], L = cum[cum.length - 1];
      if (L < 0.3) continue;
      const pts = w.pts.slice();
      let hw = clamp(w.width / 2, 1.1, 5);
      if (kind !== 'foot') {
        const ya = nodeY.get(keyOf(w, 0))!, yb = nodeY.get(keyOf(w, 1))!;
        const da = ya - w.pts[1], db = yb - w.pts[w.pts.length - 2];
        for (let i = 0; i < cum.length; i++) {
          const t = cum[i] / L;
          pts[i * 3 + 1] = keepRamp.has(w.id) ? w.pts[i * 3 + 1] + da + (db - da) * t : ya + (yb - ya) * t;
        }
        hw = w.kind === 'steps' ? clamp(hw, 1.2, 1.6) : clamp(w.covered || kind === 'poh' ? hw + 0.2 : hw, 1.3, 4);
        if (kind === 'enclosed' && st?.deck && ws.length === 1) hw = clamp(Math.abs(area(st.deck.ring)) / L / 2, 1.6, 5);
      } else if (cum.length > 3) {
        // soften single-point kinks
        for (let i = 1; i < cum.length - 1; i++) pts[i * 3 + 1] = (w.pts[i * 3 - 2] + 2 * w.pts[i * 3 + 1] + w.pts[i * 3 + 4]) / 4;
      }
      if (kind === 'foot' && ws.length === 1 && st?.deck && L > 15) hw = clamp(Math.abs(area(st.deck.ring)) / L / 2, hw, Math.max(hw, 3.5));
      if (look === 'read') {
        // a level deck with the faintest camber, easing down to the quays
        const y0 = pts[1], y1 = pts[pts.length - 2];
        for (let i = 0; i < cum.length; i++) {
          const t = cum[i] / L, e = clamp(Math.min(cum[i], L - cum[i]) / 9, 0, 1);
          pts[i * 3 + 1] = y0 + (y1 - y0) * t + 1.0 * e * e * (3 - 2 * e) + 0.25 * Math.sin(Math.PI * t);
        }
        hw = 6.5;
      }
      if (look === 'boardwalk' && !overRoad && ws.length === 1) {
        // lakeside boardwalks keep close to the banks and ease down toward the water
        const y0 = pts[1], y1 = pts[pts.length - 2];
        for (let i = 0; i < cum.length; i++) {
          const f = frameAt(w.pts, cum, cum[i]), y = y0 + ((y1 - y0) * cum[i]) / L, e = Math.min(cum[i], L - cum[i]);
          let low = Math.max(y - Math.min(1.5, e / 14), city.data.waterY + 0.8);
          for (const o of [-3, 0, 3]) { const x = f.x + f.dz * o, z = f.z - f.dx * o; if (city.isLandFast(x, z)) low = Math.max(low, Math.min(y, city.ground(x, z))); }
          pts[i * 3 + 1] = Math.min(pts[i * 3 + 1], low);
        }
        // no kinks where the deck meets a bank
        for (let i = 1; i < cum.length; i++) pts[i * 3 + 1] = Math.max(pts[i * 3 + 1], pts[i * 3 - 2] - (cum[i] - cum[i - 1]) / 10);
        for (let i = cum.length - 2; i >= 0; i--) pts[i * 3 + 1] = Math.max(pts[i * 3 + 1], pts[i * 3 + 4] - (cum[i + 1] - cum[i]) / 10);
      }
      if (look === 'gardenBay' && w.kind !== 'steps') hw = Math.max(hw, 2.4);
      if (look === 'boardwalk' || look === 'overhead') hw = Math.max(hw, w.kind === 'steps' ? hw : 1.4);
      const sp: Span = { w, pts, cum, hw, stairs: w.kind === 'steps', joined: [deg.get(keyOf(w, 0))! > 1, deg.get(keyOf(w, 1))! > 1], attached: 0 };
      // the span from V on Shenton to OUE Downtown; the Robinson Road end of this crossing keeps the shared look
      if (look === 'overhead' && w.geo === 'w448084972:0') { sp.framed = true; sp.hw = 2.6; }
      C.spans.push(sp);
    }
    if (!C.spans.length) return null;

    // access at free ends left in the air
    if (!sky) for (const sp of C.spans) for (const k of [0, 1]) {
      if (sp.joined[k]) continue;
      let p = endPt(sp.pts, k), g = city.ground(p[0], p[2]);
      if (p[1] - g < 1.2) continue;
      const L = sp.cum[sp.cum.length - 1], f = frameAt(sp.pts, sp.cum, k ? L : 0), sgn = k ? 1 : -1;
      const dx = f.dx * sgn, dz = f.dz * sgn;
      const base = p, at = (d: number) => [base[0] + dx * d, base[1], base[2] + dz * d];
      const extend = (d: number) => { p = at(d); if (k) sp.pts.push(...p); else sp.pts.unshift(...p); sp.cum = cumulative(sp.pts); };
      if (!sp.stairs && !inBld(p[0], p[2]) && inBld(p[0] + dx * 2.5, p[2] + dz * 2.5)) {
        // stop short of a facade: carry the deck into the building
        let d = 0.5;
        while (d < 2.5 && !inBld(at(d)[0], at(d)[2])) d += 0.5;
        extend(d + 0.8);
        continue;
      }
      if (inBld(p[0], p[2]) || !city.isLandFast(p[0], p[2]) || sp.stairs) continue;
      const blocked = (d: number, r: number) => { const q = at(d); return M.obstructed(null, q[0], q[2], q[1] - 1, r); };
      if (blocked(0, 1.2) || blocked(2, 1.2)) {
        // data end sits on the kerb: carry the deck out to the pavement
        let ext = 0;
        while (ext <= 12 && (blocked(ext, 1.5) || blocked(ext + 3, 1.2))) ext++;
        if (ext > 12 || inBld(at(ext)[0], at(ext)[2])) continue;
        extend(ext); g = city.ground(p[0], p[2]);
      }
      this.attach(C, sp, k, p, g, dx, dz);
      if (p === base && !(sp.attached & (1 << k)) && kind !== 'foot') {
        // a facade a little further on will take the end
        for (let d = 3; d <= 8; d++) if (inBld(at(d)[0], at(d)[2])) { extend(d + 0.8); break; }
      }
    }

    // piers
    if (look === 'read') {
      C.depth = 1.1;
      const sp = C.spans[0], f = frameAt(sp.pts, sp.cum, sp.cum[sp.cum.length - 1] / 2);
      C.piers.push({ x: f.x, z: f.z, dx: f.dx, dz: f.dz, y0: M.floor(f.x, f.z) - 0.4, y1: f.y - C.depth, hw: sp.hw });
      return C;
    }
    if (look === 'boardwalk' && !overRoad && ws.length === 1) return C;
    const pitch = kind === 'foot' ? (wet > 10 && total < 80 ? 22 : 14) : look === 'gardenBay' ? 30 : 18;
    for (const sp of C.spans) {
      const L = sp.cum[sp.cum.length - 1];
      if (sp.framed) continue; // one clear span between the buildings
      if (sp.stairs) { const mid = L * 0.5, f = frameAt(sp.pts, sp.cum, mid); if (f.y - city.ground(f.x, f.z) > 2) C.piers.push({ x: f.x, z: f.z, dx: f.dx, dz: f.dz, y0: city.ground(f.x, f.z) - 0.3, y1: f.y - 0.3, hw: sp.hw * 0.7 }); continue; }
      const cands: number[] = [];
      if (L > 3) { cands.push(0.8, L - 0.8); }
      const n = Math.floor(L / pitch);
      for (let i = 1; i <= n; i++) cands.push((L * i) / (n + 1));
      if (overRoad && wet < 5) for (let s = 4; s < L; s += 4) cands.push(s);
      for (const s0 of cands) for (const ds of [0, 2, -2, 4, -4]) {
        const f = frameAt(sp.pts, sp.cum, clamp(s0 + ds, 0.5, Math.max(0.5, L - 0.5))), g = M.floor(f.x, f.z);
        if (f.y - g < (city.isLandFast(f.x, f.z) ? 1.8 : 2.8) || inBld(f.x, f.z)) break;
        if (C.access.some((a) => (a.kind === 'lift' && Math.hypot(a.x - f.x, a.z - f.z) < 2.5) || (a.kind === 'stairs' && nearStair(a, f.x, f.z, 0.3)))) break;
        if (C.piers.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < pitch * 0.7)) break;
        if (M.obstructed(null, f.x, f.z, f.y - depth + 0.6, 0.9)) continue;
        C.piers.push({ x: f.x, z: f.z, dx: f.dx, dz: f.dz, y0: g - 0.4, y1: f.y - depth, hw: sp.hw });
        break;
      }
    }
    return C;
  }

  private clearRun(x: number, z: number, dx: number, dz: number, len: number, hw: number, loose = false) {
    const M = modelOf(this.city);
    for (let s = 0; s <= len + 0.01; s += 1.5) for (const o of [-hw, hw]) {
      const px = x + dx * s + dz * o, pz = z + dz * s - dx * o, g = this.city.ground(px, pz);
      if (!this.city.isLandFast(px, pz) || this.city.buildingAt(px, pz)) return false;
      if (loose ? !!this.city.roadAt(px, pz, 0, undefined, (e) => e.grade !== 'tunnel' && e.grade !== 'elevated' && e.kind !== 'service') : M.obstructed(null, px, pz, g + 4, 0)) return false;
    }
    return true;
  }

  private attach(C: Crossing, sp: Span, k: number, p: number[], g: number, dx: number, dz: number) {
    const [x, y, z] = p, H = y - g, before = C.access.length;
    if (H < 2.5 || C.kind === 'foot') {
      const run = H / (C.kind === 'foot' ? 0.15 : 0.5);
      if ((H < 2.5 || run < 14) && this.clearRun(x, z, dx, dz, run, 0.8, true)) C.access.push({ kind: C.kind === 'foot' ? 'ramp' : 'steps', x, y, z, g, dx, dz, hw: sp.hw, run, flights: 1, span: sp });
      else if (H / 0.5 > 2 && this.clearRun(x, z, dx, dz, H * 2, 0.8, true)) C.access.push({ kind: 'steps', x, y, z, g, dx, dz, hw: sp.hw, run: H * 2, flights: 1, span: sp });
      if (C.access.length > before) sp.attached |= 1 << k;
      return;
    }
    const hasStair = C.spans.some((o) => o.stairs && [0, o.pts.length - 3].some((i) => Math.hypot(o.pts[i] - x, o.pts[i + 2] - z) < 10));
    const link = this.groundWalks(keyOf(sp.w, k))[0];
    const run = clamp(H / 3 / 0.62, 3, 5.5);
    const tries: [number, number, number][] = [[dz, -dx, 0], [-dz, dx, 0], [dx, dz, 0.5], [-dx, -dz, 1]];
    if (link) {
      const q = link.pts.slice(link.to === keyOf(sp.w, k) ? Math.max(0, link.pts.length - 9) : Math.min(6, link.pts.length - 3));
      const hx = q[0] - x, hz = q[2] - z, hl = Math.hypot(hx, hz) || 1;
      for (const t of tries) t[2] -= (t[0] * hx + t[1] * hz) / hl;
    }
    tries.sort((a, b) => a[2] - b[2]);
    let stair: Access | null = null;
    if (!hasStair && C.kind === 'poh') search: for (const loose of [false, true]) for (const [tx, tz] of tries) for (const lead of [0, 2.5]) for (const side of [1, -1]) {
      let ox = x, oz = z;
      const dot = tx * dx + tz * dz;
      if (dot < -0.5) { ox += tz * side * (sp.hw + 1.3); oz -= tx * side * (sp.hw + 1.3); }
      else if (dot < 0.5) { ox += dx * (1.2 + lead); oz += dz * (1.2 + lead); }
      else { ox += dx * lead; oz += dz * lead; }
      const lat = side * 2.4;
      if (!this.clearRun(ox + tx * 1.5, oz + tz * 1.5, tx, tz, run + 1.5, 1, loose)) continue;
      if (!this.clearRun(ox + tz * lat, oz - tx * lat, tx, tz, run + 3, 1, loose)) continue;
      stair = { kind: 'stairs', x: ox, y, z: oz, g, dx: tx, dz: tz, hw: 1.15, run, flights: side, span: sp };
      C.access.push(stair);
      break search;
    }
    // lift tower beside the landing
    const spots = [[3.6, 0], [0.5, 4.4], [0.5, -4.4], [4.5, 2.5], [4.5, -2.5], [5, 0], [1.3, 0]];
    if (stair && !C.st?.lift && C.seed % 4 === 0) spots.length = 0;
    tower: for (const loose of [false, true]) {
      if (loose && stair) break;
      for (const [f, l] of spots) {
        const lx = x + dx * f + dz * l, lz = z + dz * f - dx * l;
        if (stair && nearStair(stair, lx, lz, 2)) continue;
        if (!this.clearRun(lx - dx * 1.3, lz - dz * 1.3, dx, dz, 3, 1.3, loose)) continue;
        C.access.push({ kind: 'lift', x: lx, y, z: lz, g: this.city.ground(lx, lz), dx, dz, hw: 1.4, run: 0, flights: 0, span: sp });
        break tower;
      }
    }
    if (C.access.length > before) sp.attached |= 1 << k;
  }
}

function area(r: number[]) { let a = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; }

/** Does the kept ramp pass too low over a road? */
function roadBelow(city: City, w: WalkEdge, cum: number[], depth: number, top: number) {
  const L = cum[cum.length - 1];
  for (let s = 0; s <= L; s += 2) {
    const f = frameAt(w.pts, cum, s);
    if (f.y > top - 0.3) continue;
    const h = city.roadAt(f.x, f.z, 1, undefined, (e) => e.grade !== 'tunnel' && e.kind !== 'service');
    if (h && f.y - h.y < 5.4 + depth) return true;
  }
  return false;
}

export const spansOf = (city: City) => city.memo('structures.spans', () => new Spans(city));

function nearStair(a: Access, x: number, z: number, r: number) {
  const along = (x - a.x) * a.dx + (z - a.z) * a.dz, lat = ((x - a.x) * a.dz - (z - a.z) * a.dx) * a.flights;
  return along > -r - 0.5 && along < a.run + 3.3 + r && lat > -1.2 - r && lat < 3.6 + r;
}
