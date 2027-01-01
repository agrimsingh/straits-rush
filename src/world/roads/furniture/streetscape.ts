import { cumulative, frameAt, hash, hashStr, headingOf, inRect, project } from '../kit/geom';
import type { Feature, RoadEdge} from '../kit/types';
import type { Item, Placer } from './plan';
import { circuitDist, frame, inBay, insetAt, kitOf, onBoardwalk, shoreGlow, onCircuit, isCore, isFast, RANK, towardRoad, usable, Zones } from './space';
import { toWorld, type ItemKind, type SmallKind } from './specs';

// Taxi stands and small street objects. Pure placement.

const rnd = (f: Feature, k = 0) => hash(hashStr(f.geo), k);
const pointOk = (f: Feature) => !f.props?.level || f.props.level === '0';

export function placeTaxis(P: Placer) {
  const c = P.c, sp = P.sp;
  const stand = (e: RoadEdge, s: number, side: 1 | -1, kind: number, lots: number, extra: { geo?: string }) => {
    const sign = P.along('taxi', e, s, side, 0.8, 8, Math.PI / 2, { ...extra, sign: kind });
    if (!sign) return;
    // queue rail behind the waiting strip
    const a = side > 0 ? s - lots * 5.5 : s, b = side > 0 ? s : s + lots * 5.5;
    const pts: number[] = [];
    for (let q = Math.max(a, e.trimA + 1); q <= Math.min(b, e.length - e.trimB - 1); q += 2) {
      const p = sp.beside(e, q, side, 2.2);
      if (!sp.free(p.x, p.z, 0.2) || sp.onRoad(p.x, p.z, 1.5) || (pts.length && sp.onRoad((p.x + pts[pts.length - 3]) / 2, (p.z + pts[pts.length - 1]) / 2, 0.3))) { if (pts.length) break; continue; }
      pts.push(p.x, p.y, p.z);
    }
    if (pts.length >= 12 && Math.hypot(pts[0] - pts[pts.length - 3], pts[2] - pts[pts.length - 1]) > 5) {
      P.lines.push({ k: isCore(e.district) ? 'railDark' : 'rail', pts, seed: e.id, ...extra });
      sp.used.add(pts[0], pts[2], 0.15, pts[1], pts[pts.length - 3], pts[pts.length - 1]);
    }
  };
  for (const f of P.feats('taxiStand')) {
    const sub = String(f.props?.subtype ?? 'stand');
    if (sub === 'pickup_dropoff' || !pointOk(f)) continue;
    let e: RoadEdge, s: number, lat: number;
    if (f.at) { e = c.edge(f.at.edge); s = f.at.s; lat = f.at.lat; }
    else { const h = c.nearEdges(f.x, f.z, 25, (q) => q.grade === 'ground')[0]; if (!h) continue; e = h.edge; s = h.s; lat = h.lat; }
    if (e.grade !== 'ground' || isFast(e)) continue;
    const side = f.at?.dir === -1 ? -1 : e.oneway || f.at?.dir === 1 || lat >= 0 ? 1 : -1;
    const lots = Math.min(Number(f.props?.lots ?? 2) || 2, 4);
    stand(e, s, side, sub === 'stop' ? 1 : 0, sub === 'stop' ? 0 : lots, { geo: f.geo });
  }
  if (P.rules('taxiStand')) for (const e of c.data.edges) {
    if (usable(c, e) && RANK[e.kind] === 2 && e.length > 120 && hash(e.id, 77) < 0.3) stand(e, e.length * 0.6, 1, 0, 3, {});
  }
}

/** Bolt-on furniture around shelters. */
function dressStops(P: Placer) {
  for (const it of P.items.filter((i) => i.k === 'shelter')) {
    const L = it.len! / 2, D = it.depth! / 2, o: Partial<Item> = it.geo ? { geo: it.geo } : {};
    // chevron bollards stand inside the shelter's reserved boarding strip
    const n = Math.max(2, Math.round(L / 2.2));
    for (let i = 0; i <= n; i++) {
      const u = -L + 1 + ((2 * L - 2) * i) / n;
      const [x, z] = toWorld(it.x, it.z, it.h, u, -D - 0.45);
      if (!P.sp.onRoad(x, z, 0.3)) P.items.push({ k: 'chevron', x, y: it.y, z, h: it.h, seed: it.seed, ...o });
    }
    const at = (k: ItemKind, u: number, v: number) => { const [x, z] = toWorld(it.x, it.z, it.h, u, v); return P.try(k, x, z, it.h, o); };
    if (!at('bin', -L - 1, -0.3)) at('bin', L + 2.6, 0.2);
    if (L >= 6) at(hash(it.seed, 8) < 0.5 ? 'recycle' : 'bin', L + 3.6, 0.4);
    if (P.rules('postBox') && hash(it.seed, 9) < 0.25) at('postBox', -L - 2.4, 0.2);
  }
}

/** Temporary barriers and cones inside the gates of bayside sites. */
function siteWorks(P: Placer) {
  for (const l of P.lines) {
    if (!l.k.startsWith('hoarding') || !inBay(l.pts[0], l.pts[2]) || l.pts.length < 9) continue;
    const p = l.pts, n = p.length - 3, L = Math.hypot(p[n] - p[n - 3], p[n + 2] - p[n - 1]) || 1, dx = (p[n] - p[n - 3]) / L, dz = (p[n + 2] - p[n - 1]) / L;
    const h = headingOf(dz, -dx);
    for (const [k, a, o] of [['roadwork', 1.8, 0.5], ['cones', 4.8, 1.4]] as [SmallKind, number, number][]) {
      const x = p[n] + dx * a + dz * o, z = p[n + 2] + dz * a - dx * o;
      if (!P.sp.onRoad(x, z, 2.5) && !P.sp.walkAt(x, z, 1)) P.try(k, x, z, h, { geo: l.geo });
    }
  }
}

export function placeSmall(P: Placer) {
  const c = P.c, sp = P.sp;
  const ruleBollards = (x: number, z: number) => P.rules('bollard') && !(P.bollardBox && inRect(P.bollardBox, x, z, 60));
  dressStops(P);
  siteWorks(P);

  const each = (kind: string, f: (q: Feature) => void) => { for (const q of P.feats(kind)) if (pointOk(q)) f(q); };
  each('postBox', (f) => P.surveyed('postBox', f, { min: 0.8 }));
  const hydrant = (it: Item | null) => { if (it) sp.used.add(it.x, it.z, 1.6, it.y); return it; };
  each('hydrant', (f) => hydrant(P.surveyed('hydrant', f, { min: 0.6 })));
  const cabinets = new Zones();
  each('cabinet', (f) => {
    const k = rnd(f) < 0.6 ? 'cabinet' : 'cabinetSmall';
    if (!inBay(f.x, f.z)) { P.surveyed(k, f, { min: 2.2 }); return; }
    // around the bay: fewer cabinets, set back against a wall or behind the pavement
    if (cabinets.hits(f.x, f.z, 70)) return;
    const n = sp.near(f.x, f.z);
    if (!n) { if (sp.inBuilding(f.x, f.z, 2.5) && P.surveyed(k, f, { min: 2.5 })) cabinets.add(f.x, f.z, 0.1); return; }
    const sd = n.lat >= 0 ? 1 : -1;
    if (n.e.grade !== 'ground' || (sd < 0 && n.e.twin >= 0)) return;
    const walk = Math.max(2, sd > 0 ? n.e.walkL : n.e.walkR);
    let out = 0;
    for (let o = walk + 0.8; o < walk + 10; o += 0.5) { const q = sp.beside(n.e, n.s, sd, o + 1.2); if (sp.walled(q.x, q.z)) { out = o; break; } }
    // open ground only takes the odd cabinet, well back from the kerb
    if (!out) { if (rnd(f, 1) > 0.35) return; out = walk + 3; }
    const it = P.along(k, n.e, n.s, sd, out, 3, 0, { geo: f.geo });
    if (it) cabinets.add(it.x, it.z, 0.1);
  });
  each('bikeParking', (f) => {
    const sub = String(f.props?.subtype ?? 'rack');
    if (sub === 'private') return;
    P.surveyed(sub === 'yellow_box' || sub === 'sharing' ? 'bikeBox' : 'bikeRack', f, { min: 1.4, reach: 4.5 });
  });
  const benchFor = (x: number, z: number): SmallKind => (isCore(P.district(x, z))  || inBay(x, z) ? 'benchBay' : 'bench');
  /** Beside an independent path, facing it. */
  const byWalk = (f: Feature, k: SmallKind, gap: number) => {
    const w = sp.near(f.x, f.z) ? null : sp.walkAt(f.x, f.z, 0.5);
    if (!w) return P.surveyed(k, f, { min: 1.0, align: false });
    const cum = c.walkCum[w.id], fr = frameAt(w.pts, cum, project(w.pts, cum, f.x, f.z).s), o = w.width / 2 + gap;
    for (const sd of [1, -1]) {
      const it = P.try(k, fr.x + fr.dz * o * sd, fr.z - fr.dx * o * sd, towardRoad(fr, sd), { geo: f.geo });
      if (it) return it;
    }
    return null;
  };
  each('bench', (f) => byWalk(f, benchFor(f.x, f.z), 0.8));
  each('bin', (f) => byWalk(f, f.props?.subtype === 'recycling' ? 'recycle' : 'bin', 0.6));
  each('drinkingFountain', (f) => byWalk(f, 'fountain', 0.6));
  each('lifeRing', (f) => {
    // stand it by the water's edge, facing inland
    for (const sh of c.data.shores) for (let i = 0; i + 3 < sh.pts.length; i += 2) {
      const ax = sh.pts[i], az = sh.pts[i + 1], ex = sh.pts[i + 2] - ax, ez = sh.pts[i + 3] - az, L = Math.hypot(ex, ez);
      if (L < 0.5 || Math.abs(ax - f.x) > L + 20 || Math.abs(az - f.z) > L + 20) continue;
      const t = Math.max(0, Math.min(1, ((f.x - ax) * ex + (f.z - az) * ez) / (L * L))), dx = ex / L, dz = ez / L;
      const px = ax + ex * t, pz = az + ez * t;
      if (Math.hypot(px - f.x, pz - f.z) > 15) continue;
      const o = insetAt(px, pz) + 1.4;
      for (const a of [0, 2, -2, 4, -4]) if (P.try('lifeRing', px + dz * o + dx * a, pz - dx * o + dz * a, headingOf(dz, -dx), { geo: f.geo })) return;
      return;
    }
    P.surveyed('lifeRing', f, { align: false, reach: 6 });
  });
  each('mirror', (f) => P.surveyed('mirror', f, { align: false, min: 0.5 }));
  const bollardFor = (x: number, z: number): SmallKind => (sp.near(x, z)?.e.name === 'Nicoll Highway' ? 'bollardSteel' : P.district(x, z) === 'civic-district' ? 'bollardStone' : 'bollard');
  each('bollard', (f) => P.surveyed(bollardFor(f.x, f.z), f, { min: 0.35, reach: 0.75, soft: false }));

  // ---- rules along streets
  const R = (k: string) => P.rules(k);
  const spaced = new Zones();
  // continuous rows of pots along planted medians
  for (const e of c.data.edges) {
    if (kitOf(e)?.median !== 'pots' || e.twin < 0 || e.grade !== 'ground' || c.innerEdges.has(e.id)) continue;
    const t = c.edge(e.twin);
    if (t.twin === e.id && t.id < e.id && t.grade === 'ground') continue;
    for (let s = e.trimA + 4; s < e.length - e.trimB - 4; s += 4.4) {
      const f = frame(e, s), q = project(t.pts, t.cum, f.x, f.z), gap = q.dist - e.width / 2 - t.width / 2;
      if (gap < 1.1 || gap > 8) continue;
      const p = P.spot(e, s, -1, Math.min(gap / 2, 1.2));
      const [ax, az, bx, bz] = P.axis(p.x, p.z, p.h, 1.8);
      if (sp.used.hits(ax, az, 0.45, f.y, bx, bz) || sp.keepOut.hits(ax, az, 0.4, f.y, bx, bz) || sp.trees.hits(ax, az, 0.6, NaN, bx, bz)) continue;
      if (sp.onRoad(ax, az, 0.45) || sp.onRoad(bx, bz, 0.45) || sp.onRoad(p.x, p.z, 0.45)) continue;
      P.add('pots', p.x, p.z, p.h);
    }
  }
  for (const e of c.data.edges) {
    if (!usable(c, e) || isFast(e) || e.kind === 'motorway' || e.link || e.roundabout) continue;
    const s0 = e.trimA + 8, s1 = e.length - e.trimB - 8, r = RANK[e.kind];
    if (s1 - s0 < 15 && !(s1 > s0 && onCircuit(e))) continue;
    for (const side of [1, -1] as const) {
      const walk = side > 0 ? e.walkL : e.walkR;
      if (walk < 1.5 || (side < 0 && e.twin >= 0)) continue;
      if (onCircuit(e) || (e.name === 'Nicoll Highway' && inBay(e.pts[0], e.pts[2]))) { circuitRow(P, e, side, walk, s0 - 5, s1 + 5); continue; }
      const key = e.id * 2 + (side > 0 ? 1 : 0), back = Math.max(1.6, walk - 0.3);
      const put = (k: SmallKind, t: number, out: number) => P.along(k, e, s0 + (s1 - s0) * t, side, out, 3);
      // one hydrant roughly every 100-150 m
      if (kitOf(e) && inBay(e.pts[0], e.pts[2])) continue;
      if (R('hydrant') && hash(key, 1) < (s1 - s0) / 160) hydrant(put('hydrant', 0.15 + hash(key, 2) * 0.7, 1.1));
      if (R('cabinet') && hash(key, 3) < 0.2) put(hash(key, 4) < 0.5 ? 'cabinet' : 'cabinetSmall', 0.1 + hash(key, 5) * 0.8, back + 0.8);
      if (R('postBox') && r >= 2 && hash(key, 6) < 0.06) put('postBox', 0.3 + hash(key, 7) * 0.4, 1.4);
      if (R('bikeParking') && r >= 2 && r <= 4 && hash(key, 8) < 0.2) put('bikeBox', 0.5, walk + 1.6);
      if (R('bin')) for (let s = s0 + 20; s < s1; s += isCore(e.district) ? 60 : 110) if (hash(key, s | 0) < 0.6) P.along('bin', e, s, side, 1.3, 2);
      // dressed frontages downtown
      if (isCore(e.district) || /^(Orchard Road|Stamford Road|Saint Andrew's Road|Connaught Drive)$/.test(e.name ?? '') || (e.district === 'orchard' && r >= 3)) {
        for (let s = s0 + 10; s < s1 - 20; s += 45) {
          if (hash(key, 100 + (s | 0)) > 0.55) continue;
          const p = sp.beside(e, s, side, walk + 1.2);
          if (spaced.hits(p.x, p.z, 20)) continue;
          spaced.add(p.x, p.z, 10);
          const out = walk + 1.3;
          for (const [k, d] of [['planter', 0], ['benchBay', 3.2], ['planter', 6.4], ['bin', 8.8]] as [SmallKind, number][]) {
            if (k === 'bin' && !R('bin')) continue;
            if (k === 'benchBay' && !R('bench')) continue;
            const q = P.spot(e, s + d, side, out);
            if (s + d < s1 && !sp.walkAt(q.x, q.z, 0.3)) P.try(k, q.x, q.z, q.h);
          }
        }
      } else if (R('bench') && r <= 3 && hash(key, 11) < 0.15) put('bench', 0.5, back + 0.6);
    }
  }
  if (R('bollard')) for (const { at, kind, width } of c.data.crossings) {
    const e = c.edge(at.edge);
    if (kind !== 'signal' || !usable(c, e)) continue;
    const f = frame(e, at.s);
    if (!ruleBollards(f.x, f.z)) continue;
    for (const side of [1, -1] as const) {
      if (!(side > 0 ? e.walkL : e.walkR)) continue;
      for (const d of [-1, 1]) {
        const p = P.spot(e, at.s + d * (width / 2 + 1.1), side, 0.6);
        if (P.fits('bollard', p.x, p.z, p.h, 0.1, false)) P.add(bollardFor(p.x, p.z), p.x, p.z, p.h);
      }
    }
  }

  // ---- rules along waterfront and park paths
  for (const sh of c.data.shores) {
    if (sh.kind !== 'promenade' && sh.kind !== 'quay') continue;
    const p3: number[] = [];
    for (let i = 0; i < sh.pts.length; i += 2) p3.push(sh.pts[i], 0, sh.pts[i + 1]);
    const cum = cumulative(p3), L = cum[cum.length - 1];
    const put = (k: SmallKind, s: number, o: number, turn = 0) => {
      const f = frameAt(p3, cum, s), d = insetAt(f.x, f.z) + o, x = f.x + f.dz * d, z = f.z - f.dx * d;
      if (sp.near(x, z) || c.roadAt(x, z, 3, undefined, (e) => e.grade !== 'tunnel' && e.grade !== 'trench')) return null;
      return P.try(k, x, z, headingOf(-f.dz, f.dx) + turn);
    };
    for (let s = 20; s < L - 5; s += 20) {
      const f = frameAt(p3, cum, s), n = Math.round(s / 20);
      if (!inBay(f.x, f.z)) {
        if (R('bench') && n % 2) put(sh.kind === 'promenade' ? 'benchBay' : 'bench', s, sh.kind === 'promenade' ? 5 : 4);
        if (R('bin') && n % 4 === 0) put('bin', s, 4);
        continue;
      }
      const wide = onBoardwalk(f.x, f.z), back = wide ? 9.5 : sh.kind === 'quay' ? 5.2 : 6;
      if (R('bench')) { put('benchBay', s - 2.4, back); if (n % 2) put('benchBay', s + 1.2, back); }
      if (R('bin') && n % 2 === 0) put('bin', s + 0.2, back);
      if (n % 3 === 1) put('planterRound', s + 5, back + 0.3);
      else if (n % 3 === 2) put('planter', s + 5.5, back);
      if (n % 9 === 4) put('totem', s + 8, back - 0.5, Math.PI / 2);
      // low fixtures at the foot of the railing, far enough apart to leave dark deck between their pools
      const glow = shoreGlow(f.x, f.z), j = (hash(sh.id ?? 0, n) - 0.5) * 3;
      for (const d of glow < 0.5 ? [0] : [-5, 5]) {
        const fr = frameAt(p3, cum, s + d + j), o = insetAt(fr.x, fr.z) + 0.6, x = fr.x + fr.dz * o, z = fr.z - fr.dx * o;
        if (sp.near(x, z) || !c.isLand(x, z) || sp.used.hits(x, z, 0.3) || sp.walled(x, z) || c.roadAt(x, z, 3, undefined, (e) => e.grade !== 'tunnel' && e.grade !== 'trench')) continue;
        P.add('glowPost', x, z, headingOf(fr.dz, -fr.dx), { shore: true });
      }
      if (sh.kind === 'promenade' && n % 12 === 7) put('lifeRing', s + 0.5, 1.4, Math.PI);
    }
  }
  for (const w of c.data.walks) {
    if (w.grade !== 'ground' || w.owner !== 'ground' || w.covered || (w.kind !== 'pedestrian' && w.kind !== 'footway')) continue;
    const cum = c.walkCum[w.id], L = cum[cum.length - 1];
    if (L < 50) continue;
    const ped = w.kind === 'pedestrian';
    for (let s = 15; s < L - 10; s += ped ? 30 : 55) {
      const v = hash(w.id, s), f = frameAt(w.pts, cum, s), o = w.width / 2 + 0.9, x = f.x + f.dz * o, z = f.z - f.dx * o;
      const bay = inBay(x, z);
      if ((v > (ped ? 0.9 : 0.5) && !bay) || sp.near(x, z) || sp.walkAt(x, z, 0.5)) continue;
      if (bay && (v > 0.5 || circuitDist(x, z) < 40)) continue;
      const h = towardRoad(f, 1);
      if (v < (bay ? 0.45 : 0.25)) { if (R('bench')) P.try(benchFor(x, z), x, z, h); }
      else if (v < (bay ? 0.7 : 0.4)) { if (R('bin')) P.try('bin', x, z, h); }
      else P.try(!ped || (v * 10) % 1 < 0.5 ? 'planterRound' : 'planter', x, z, h);
    }
    // bollard row where a pedestrian street meets a road
    if (ped) for (const [s, d] of [[4, 1], [L - 4, -1]]) {
      const f = frameAt(w.pts, cum, s === 4 ? 0 : L);
      if (!ruleBollards(f.x, f.z) || !sp.near(f.x - f.dx * 4 * d, f.z - f.dz * 4 * d)) continue;
      const g = frameAt(w.pts, cum, s);
      for (let l = -w.width / 2 + 0.6; l < w.width / 2; l += 1.5) {
        const x = g.x + g.dz * l, z = g.z - g.dx * l;
        P.try(bollardFor(x, z), x, z, headingOf(g.dx, g.dz));
      }
    }
  }
}

/** Dressing along the footways beside the circuit, chosen per street. */
function circuitRow(P: Placer, e: RoadEdge, side: 1 | -1, walk: number, s0: number, s1: number) {
  const sp = P.sp, stone = e.district === 'civic-district' || e.pts[0] < 120;
  const kit = kitOf(e) ?? { kerb: stone ? 'stone' : 'bollard', back: false };
  const put = (k: SmallKind, s: number, out: number) => {
    if (s < s0 || s > s1) return null;
    const q = P.spot(e, s, side, out);
    return out > walk && sp.walkAt(q.x, q.z, 0.4) ? null : P.try(k, q.x, q.z, q.h);
  };
  const back = walk + 2.4;
  if (kit.kerb === 'steel') for (let s = s0; s < s1; s += 2.4) { if (s % 60 < 30) put('bollardSteel', s, 0.7); }
  else if (kit.kerb !== 'none') for (let i = 0; i < 5; i++) for (const s of [s0 + i * 2.2, s1 - i * 2.2]) put(stone ? 'bollardStone' : 'bollard', s, 0.6);
  if (kit.kerb === 'pots') for (let s = s0 + 14; s < s1 - 4; s += 5) if (s % 25 < 15) put('pots', s, 1.3);
  for (let s = s0 + 12, i = 0; s < s1 - 8; s += 24, i++) {
    const v = hash(e.id * 7 + i, side + 3);
    if (P.rules('hydrant') && v < 0.15) { const h = P.along('hydrant', e, s + 4, side, 1.1, 3); if (h) sp.used.add(h.x, h.z, 1.6, h.y); }
    if (!kit.back) continue;
    if (i % 2 === 0 && P.rules('bin') && !P.along('bin', e, s, side, 1.4, 3)) put('bin', s, back);
    if (v > 0.85) put('totem', s + 3, back - 1);
    else if (v < 0.55) { put('pots', s + 6, back); if (P.rules('bench')) put('benchBay', s + 10, back); put('pots', s + 14, back); }
  }
}
