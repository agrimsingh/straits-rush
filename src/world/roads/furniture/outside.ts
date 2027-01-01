import { Clearance, type ClearZone } from '../kit/clearance';
import { bbox, Grid, headingOf, wrapAngle } from '../kit/geom';
import { KERB_HEIGHT, type Rect } from '../kit/types';
import { clearRadius, footOnAsphalt, onAsphalt, segmentOnRoad } from './asphalt';
import { DENSITY_REGION, inDensity } from './density';
import { lineLength, reversed, simplify } from './lines';
import { lampsElsewhere, overhead, type Item, type Line, type Plan } from './plan';
import { rectOf, Zones } from './space';
import { BAY, isKit, isKitLamp, isLamp, LAMPS, LINE_SIZE, sizeOf, targetOf, toWorld, type ItemKind, type LampKind } from './specs';

// Furniture cleared by a race corridor is stood again just outside it, so the circuit stays dressed.

const SINGLE: Partial<Record<LampKind, LampKind>> = { crankTwin: 'crank', curvedTwin: 'curved', bayTwin: 'bayBraced', ltaTwin: 'ltaSingle', mastTwin: 'mast' };
/** Left behind: they only make sense at the kerb they were placed on. */
const STAYS = new Set<ItemKind>(['chevron', 'cones', 'roadwork', 'mirror', 'lifeRing']);

export interface Moved {
  items: Item[];
  lines: Line[];
  index: Grid<Item>;
  lineIndex: Grid<Line>;
  lineSet: Set<Line>;
  /** True within `d` metres of the corridor. */
  beside?: (x: number, y: number, z: number, d: number) => boolean;
}
const cache = new WeakMap<Clearance, Moved>();

interface Seg { ax: number; az: number; dx: number; dz: number; L: number; w: number; z: ClearZone }
interface At { cx: number; cz: number; dx: number; dz: number; lat: number; w: number }

/** Centreline pieces of the corridor. Ring overrides such as grandstands only keep things out. */
function segments(zones: ClearZone[]) {
  const g = new Grid<Seg>(48);
  const add = (ax: number, az: number, bx: number, bz: number, w: number, z: ClearZone) => {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.1) return;
    const m = w + 4;
    g.insert({ minX: Math.min(ax, bx) - m, maxX: Math.max(ax, bx) + m, minZ: Math.min(az, bz) - m, maxZ: Math.max(az, bz) + m }, { ax, az, dx: (bx - ax) / L, dz: (bz - az) / L, L, w, z });
  };
  for (const z of zones) {
    if (z.path) for (let i = 0; i + 3 < z.path.length; i += 2) add(z.path[i], z.path[i + 1], z.path[i + 2], z.path[i + 3], z.halfWidth ?? 0, z);
    else if (z.ring && z.id.startsWith('race:')) {
      // generated chunks run out along the left edge and back along the right
      const r = z.ring, n = r.length / 2;
      const mid = (i: number) => { const j = (n - 1 - i) * 2, k = i * 2; return [(r[k] + r[j]) / 2, (r[k + 1] + r[j + 1]) / 2, Math.hypot(r[k] - r[j], r[k + 1] - r[j + 1]) / 2]; };
      for (let i = 0; i + 1 < n / 2; i++) { const a = mid(i), b = mid(i + 1); add(a[0], a[1], b[0], b[1], a[2], z); }
    }
  }
  return g;
}

const tall = (k: ItemKind) => (isLamp(k) && LAMPS[k].h > 7) || isKitLamp(k);
const heightOf = (it: Item) => sizeOf(it.k)[2];

/** True when clearance removes this shelter. */
export function shelterBlocked(cl: Clearance, it: Item, x = it.x, z = it.z, h = it.h, y = it.y) {
  return [-0.4, 0, 0.4].some((u) => { const [px, pz] = toWorld(x, z, h, u * it.len!, 0); return cl.blocked('furniture', px, pz, it.depth! / 2, y, y + 3.5); });
}
export const spanBlocked = (cl: Clearance, p: number[], i: number, h: number) => {
  const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2];
  return cl.blocked('furniture', p[i] + ex / 2, p[i + 2] + ez / 2, Math.min(Math.hypot(ex, ez) / 2, 3), p[i + 1], p[i + 1] + h);
};

export function outsideCorridor(clear: Clearance, plan: Plan): Moved {
  const hit = cache.get(clear);
  if (hit) return hit;
  const out: Moved = { items: [], lines: [], index: new Grid(128), lineIndex: new Grid(128), lineSet: new Set() };
  cache.set(clear, out);
  const zones = clear.zones.filter((z) => z.source === 'track' && z.kinds.includes('props'));
  if (!zones.length) return out;
  const race = new Clearance({ zones }), segs = segments(zones), sp = plan.space, c = sp.c;

  const box: Rect = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const z of zones) {
    const b = bbox(z.ring ?? z.path ?? []), m = (z.halfWidth ?? 0) + 50;
    box.minX = Math.min(box.minX, b.minX - m); box.minZ = Math.min(box.minZ, b.minZ - m); box.maxX = Math.max(box.maxX, b.maxX + m); box.maxZ = Math.max(box.maxZ, b.maxZ + m);
  }

  const locate = (x: number, y: number, z: number): At | null => {
    let best: Seg | null = null, bd = Infinity, bt = 0;
    for (const s of segs.cell(x, z)) {
      if ((s.z.maxY !== undefined && y >= s.z.maxY) || (s.z.minY !== undefined && y + 12 <= s.z.minY)) continue;
      const t = Math.max(0, Math.min(s.L, (x - s.ax) * s.dx + (z - s.az) * s.dz));
      const d = Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t) - s.w;
      if (d < bd) { bd = d; best = s; bt = t; }
    }
    if (!best) return null;
    const { dx, dz, w } = best, cx = best.ax + dx * bt, cz = best.az + dz * bt;
    return { cx, cz, dx, dz, lat: (x - cx) * dz - (z - cz) * dx, w };
  };
  /** Point `o` metres outside the corridor edge on `side`, shifted `a` along it. */
  const beside = (q: At, side: number, o: number, a = 0): [number, number] => {
    const l = side * (q.w + o);
    return [q.cx + q.dz * l + q.dx * a, q.cz - q.dx * l + q.dz * a];
  };
  const facing = (q: At, side: number) => headingOf(-q.dz * side, q.dx * side);
  out.beside = (x, y, z, d) => race.blocked('props', x, z, d, y, y + 1);
  const sideOf = (q: At, seed: number) => (Math.abs(q.lat) > 1.5 ? Math.sign(q.lat) : seed & 1 ? 1 : -1);

  const used = new Zones(), lamps = new Zones(), lows = new Zones(), rails = new Zones();
  const axis = (it: Item, x: number, z: number, h: number): [number, number, number, number, number] => {
    let [r, half] = sizeOf(it.k);
    if (it.k === 'shelter') { r = it.depth! / 2; half = it.len! / 2 - r; }
    return [...toWorld(x, z, h, -half, 0), ...toWorld(x, z, h, half, 0), r];
  };
  const occupy = (it: Item) => {
    const [ax, az, bx, bz, r] = axis(it, it.x, it.z, it.h);
    used.add(ax, az, r, it.y, bx, bz);
    if (tall(it.k)) lamps.add(it.x, it.z, 0.1, it.y); else if (isLamp(it.k) || it.k === 'kFoot') lows.add(it.x, it.z, 0.1, it.y);
  };
  const put = (it: Item) => { occupy(it); out.items.push(it); out.index.insert(rectOf(it.x, it.z), it); return it; };
  const hidden = (it: { geo?: string; st?: number }) => (!!it.geo && clear.isReplaced(it.geo)) || (it.st !== undefined && clear.skipped(c.data.structures[it.st]));

  const lost: Item[] = [];
  const gone = (cl: Clearance, it: Item) => (it.k === 'shelter' ? shelterBlocked(cl, it) : cl.blocked(targetOf(it.k), it.x, it.z, clearRadius(it), it.y, it.y + heightOf(it)));
  for (const it of plan.index.query(box)) {
    if (hidden(it)) continue;
    if (!gone(clear, it)) occupy(it); else if (gone(race, it) && !STAYS.has(it.k)) lost.push(it);
  }
  const cut: { l: Line; pts: number[] }[] = [];
  for (const l of plan.lineIndex.query(box)) {
    if (hidden(l)) continue;
    const p = l.pts, { h, r } = LINE_SIZE[l.k];
    let run: number[] = [];
    for (let i = 0; i + 5 < p.length; i += 3) {
      if (spanBlocked(race, p, i, h)) {
        if (!run.length) run.push(p[i], p[i + 1], p[i + 2]);
        run.push(p[i + 3], p[i + 4], p[i + 5]);
        continue;
      }
      if (run.length) { cut.push({ l, pts: run }); run = []; }
      if (!spanBlocked(clear, p, i, h)) { used.add(p[i], p[i + 2], r, p[i + 1], p[i + 3], p[i + 5]); rails.add(p[i], p[i + 2], 1, p[i + 1], p[i + 3], p[i + 5]); }
    }
    if (run.length) cut.push({ l, pts: run });
  }

  const open = (x: number, z: number, m: number) => !sp.onRoad(x, z, m) && !sp.inBuilding(x, z, 0.4) && sp.dry(x, z);
  const fits = (it: Item, x: number, z: number, h: number) => {
    const [ax, az, bx, bz, r] = axis(it, x, z, h), y = sp.y(x, z);
    if (Math.abs(y - it.y) > 4) return false;
    if (it.k === 'shelter') {
      const L = it.len! / 2, D = it.depth! / 2;
      for (let u = -L; u <= L + 0.01; u += 1.5) for (const v of [-D - 0.6, D]) {
        const [px, pz] = toWorld(x, z, h, u, v);
        if (clear.blocked('furniture', px, pz, 0.4, y, y + 3.5) || !open(px, pz, 0.4)) return false;
      }
      if (shelterBlocked(clear, it, x, z, h, y) || overhead(sp, x, z, y, 4)) return false;
      return !used.hits(ax, az, r + 0.4, y, bx, bz) && !footOnAsphalt(c, it, x, z, h);
    }
    if (clear.blocked(targetOf(it.k), x, z, clearRadius(it) + 0.2, y - 0.5, y + heightOf(it))) return false;
    const m = Math.min(r, 0.6) + 0.2;
    if (!open(x, z, m) || (ax !== bx && (!open(ax, az, m) || !open(bx, bz, m)))) return false;
    if (used.hits(ax, az, r + 0.2, y, bx, bz)) return false;
    if (tall(it.k) && overhead(sp, x, z, y, 11)) return false;
    return !footOnAsphalt(c, it, x, z, h);
  };
  const move = (it: Item, x: number, z: number, h: number): Item => ({ ...it, x, y: sp.y(x, z), z, h, st: undefined });

  /** First free slot walking outward from the corridor edge. */
  const seek = (it: Item, q: At, side: number, o0: number, reach: number, turn: number, slides: number[], step = 1) => {
    const h = facing(q, side) + turn;
    for (const a of slides) for (let o = o0; o <= o0 + reach; o += step) {
      const [x, z] = beside(q, side, o, a);
      if (o > o0 + 3 && sp.walled(x, z)) break;
      if (fits(it, x, z, h)) return move(it, x, z, h);
    }
    return null;
  };

  // ---- shelters, with their poles
  const poles = new Map<number, Item>();
  for (const it of lost) if (it.k === 'busPole') poles.set(it.sign!, it);
  for (const it of lost) {
    if (it.k !== 'shelter') continue;
    const q = locate(it.x, it.y, it.z);
    if (!q) continue;
    const s0 = sideOf(q, it.seed);
    let got: Item | null = null;
    for (const len of [it.len!, Math.max(2 * BAY, Math.min(it.len!, 3 * BAY)), 2 * BAY]) {
      const v = { ...it, len };
      for (const side of [s0, -s0]) if ((got = seek(v, q, side, it.depth! / 2 + 1.2, 16, 0, [0, 6, -6, 12, -12, 20, -20], 1.5))) break;
      if (got) break;
    }
    if (!got) continue;
    put(got);
    const pole = poles.get(it.sign!);
    if (pole) for (const u of [got.len! / 2 + 1, -got.len! / 2 - 1]) {
      const [x, z] = toWorld(got.x, got.z, got.h, u, -got.depth! / 2 + 0.3);
      if (fits(pole, x, z, got.h + Math.PI / 2)) { put(move(pole, x, z, got.h + Math.PI / 2)); poles.delete(it.sign!); break; }
    }
  }

  // ---- lamps
  for (const it of lost) {
    if (!isLamp(it.k) && !tall(it.k) && it.k !== 'kFoot') continue;
    const q = locate(it.x, it.y, it.z);
    if (!q) continue;
    const big = tall(it.k), set = big ? lamps : lows, sep = big ? 14 : 9;
    const v: Item = { ...it, k: isLamp(it.k) ? SINGLE[it.k] ?? it.k : it.k === 'kFoot' ? 'kFoot' : 'kLamp', fixed: undefined };
    const s0 = sideOf(q, it.seed), both = big && (isLamp(it.k) ? LAMPS[it.k].arms === 2 : it.k === 'kLampTwin');
    if (it.seen) {
      // a photographed column steps straight back from its kerb, keeping its side of the road
      let got: Item | null = null;
      for (let o = 1; o <= 20 && !got; o++) for (const a of [0, 3, -3, 6, -6]) {
        const [x, z] = toWorld(it.x, it.z, it.h, a, o);
        if (fits(v, x, z, it.h)) { got = move(v, x, z, it.h); break; }
      }
      if (got) { put(got); continue; }
    }
    for (const side of [s0, -s0]) {
      const [px, pz] = beside(q, side, 2);
      if (set.hits(px, pz, sep, sp.y(px, pz))) { if (both) continue; break; }
      const got = it.fixed ? onDeck(it, v, q, side) : seek(v, q, side, 1.8, 14, 0, [0, 4, -4]);
      if (got) { put(got); if (!both) break; }
    }
  }
  /** A deck lamp moves out only as far as the deck's own footway carries it. */
  function onDeck(it: Item, v: Item, q: At, side: number): Item | null {
    for (let o = 1.2; o < 10; o += 0.5) {
      const [x, z] = beside(q, side, o);
      if (clear.blocked('lamps', x, z, 0.9, it.y, it.y + 12)) continue;
      const n = sp.near(x, z, it.y, (e) => e.grade !== 'tunnel' && e.grade !== 'ground');
      if (!n || n.out < 0.4 || lampsElsewhere(c, n.e)) continue;
      const walk = n.lat > 0 ? n.e.walkL : n.e.walkR;
      if (n.out > walk - 0.4 || used.hits(x, z, 0.5, it.y) || onAsphalt(c, x, z, n.y)) continue;
      return { ...v, x, y: n.y + KERB_HEIGHT, z, h: facing(q, side), fixed: true };
    }
    return null;
  }

  // ---- on the Fullerton stretch, fill gaps so lamps show above the race barriers
  for (const z of zones) {
    if (!z.path || !z.halfWidth || z.halfWidth < 6) continue;
    const b = bbox(z.path), R = DENSITY_REGION;
    if (b.maxX < R.minX || b.minX > R.maxX || b.maxZ < R.minZ || b.minZ > R.maxZ) continue;
    for (let i = 0; i + 3 < z.path.length; i += 2) {
      const ax = z.path[i], az = z.path[i + 1], ex = z.path[i + 2] - ax, ez = z.path[i + 3] - az, L = Math.hypot(ex, ez);
      for (let s = 6; s < L; s += 8) for (const side of [1, -1]) {
        const q: At = { cx: ax + (ex * s) / L, cz: az + (ez * s) / L, dx: ex / L, dz: ez / L, lat: 0, w: z.halfWidth };
        if (!inDensity(q.cx, q.cz)) continue;
        const [px, pz] = beside(q, side, 2), y = sp.y(px, pz);
        if (lamps.hits(px, pz, 22, y) || (z.minY !== undefined && y < z.minY - 1)) continue;
        const v: Item = { k: 'kLamp', x: px, y, z: pz, h: 0, seed: Math.round(px * 7 + pz * 13) };
        const got = seek(v, q, side, 1.8, 16, 0, [0]);
        if (got && inDensity(got.x, got.z) && !lamps.hits(got.x, got.z, 20, got.y)) put(got);
      }
    }
  }

  // ---- railings and barriers
  for (const { l, pts } of cut) {
    const { h, r } = LINE_SIZE[l.k], site = l.k === 'hoarding' || l.k === 'hoardingTall';
    // the race barrier takes the place of a pedestrian railing
    if (l.k === 'rail' || l.k === 'railDark') continue;
    const mid = (Math.floor(pts.length / 6)) * 3, q0 = locate(pts[mid], pts[mid + 1], pts[mid + 2]);
    if (!q0) continue;
    // runs across the corridor would collapse to a point
    const ex = pts[pts.length - 3] - pts[0], ez = pts[pts.length - 1] - pts[2], L = Math.hypot(ex, ez) || 1;
    if (Math.abs(ex * q0.dx + ez * q0.dz) / L < 0.6) continue;
    const side = sideOf(q0, l.seed);
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 6 && lineLength(run) >= 5) {
        let p = simplify(run, 0.04);
        // carriageway on the left; hoardings show their outside to it
        const left = (p[5] - p[2]) * (q0.cx - p[0]) - (p[3] - p[0]) * (q0.cz - p[2]) > 0;
        if (left === site) p = reversed(p);
        const nl: Line = { ...l, pts: p };
        out.lines.push(nl); out.lineSet.add(nl); out.lineIndex.insert(bbox(p, 3), nl);
        for (let i = 3; i < p.length; i += 3) { used.add(p[i - 3], p[i - 1], r, p[i - 2], p[i], p[i + 2]); rails.add(p[i - 3], p[i - 1], 1.5, p[i - 2], p[i], p[i + 2]); }
      }
      run = [];
    };
    let last = 0.8;
    for (let i = 0; i + 5 < pts.length; i += 3) {
      const n = Math.max(1, Math.ceil(Math.hypot(pts[i + 3] - pts[i], pts[i + 5] - pts[i + 2]) / 2.5));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n, x0 = pts[i] + (pts[i + 3] - pts[i]) * t, y0 = pts[i + 1], z0 = pts[i + 2] + (pts[i + 5] - pts[i + 2]) * t;
        const q = locate(x0, y0, z0);
        let got = false;
        if (q) for (const o of run.length ? [last, last + 0.5, Math.max(0.8, last - 0.5)] : (l.k === 'kRail' || l.k === 'kGuard' ? [0.8, 2, 3.5, 5, 7, 9, 11, 13, 16, 19, 22] : [0.8, 2, 3.5, 5, 7, 9, 11, 13])) {
          const [x, z] = beside(q, side, o), y = sp.y(x, z);
          if (clear.blocked('furniture', x, z, r + 0.5, y - 0.5, y + h) || !open(x, z, r + 0.3) || Math.abs(y - y0) > 4) continue;
          if (used.hits(x, z, r + 0.15, y) || rails.hits(x, z, 0.5, y) || onAsphalt(c, x, z, y)) continue;
          if (run.length) {
            const d = Math.hypot(x - run[run.length - 3], z - run[run.length - 1]);
            if (d < 0.8) { got = true; break; }
            if (d > 5 || Math.abs(y - run[run.length - 2]) > 1 || segmentOnRoad(sp, run[run.length - 3], run[run.length - 2], run[run.length - 1], x, y, z, r + 0.05)) flush();
            else if (run.length >= 6) {
              // projections fold back on the inside of bends
              const n6 = run.length, ux = run[n6 - 3] - run[n6 - 6], uz = run[n6 - 1] - run[n6 - 4];
              const cos = (ux * (x - run[n6 - 3]) + uz * (z - run[n6 - 1])) / (d * (Math.hypot(ux, uz) || 1));
              if (cos < 0.3) { got = true; break; }
              if (cos < 0.8) flush();
            }
          }
          run.push(x, y, z); last = o; got = true;
          break;
        }
        if (!got) flush();
      }
    }
    flush();
  }

  // ---- everything else
  const same = new Map<ItemKind, Zones>();
  for (const it of lost) {
    if (isLamp(it.k) || tall(it.k) || it.k === 'kFoot' || it.k === 'shelter' || it.fixed || (it.k === 'busPole' && !poles.has(it.sign!))) continue;
    const q = locate(it.x, it.y, it.z);
    if (!q) continue;
    const [r, half] = sizeOf(it.k), side = sideOf(q, it.seed);
    let set = same.get(it.k);
    if (!set) same.set(it.k, (set = new Zones()));
    const kit = isKit(it.k);
    if (it.k === 'kBikes') continue;
    const sep = it.k === 'bollard' || it.k === 'kBollard' || it.k === 'kStone' ? 1.6 : it.k === 'glowPost' || it.k === 'kGlow' ? 5 : half * 2 + 3;
    const [px, pz] = beside(q, side, 2);
    if (set.hits(px, pz, sep)) continue;
    // keep the pose it had toward its own road
    const turn = it.k === 'busPole' ? Math.PI / 2 : Math.abs(wrapAngle(it.h - facing(q, side))) < 0.6 || half ? 0 : wrapAngle(it.h - facing(q, side));
    const o0 = kit ? 1.2 + r : Math.max(clearRadius(it) + 0.3, 1.6 + r);
    const got = seek(it, q, side, o0, 10, turn, half ? [0, 3, -3] : [0, 1.5, -1.5], 0.8);
    if (got) { put(got); set.add(px, pz, 0.1); }
  }
  return out;
}
