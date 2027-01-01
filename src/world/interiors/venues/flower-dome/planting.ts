import { cell, G, type Field } from './field';
import { doorAt, doorO, doorT } from './frame';
import { BLOOMS, bloomAt, isHallWall, isLedge, leafyBed, SOFT, wallBed, type Edge } from './ground';
import { beforeCafe, beforeHall, CENTRE, CENTRE_R, GRATES, hallTop, isArrival, isCafe, POND, Zone } from './layout';
import type { Species } from './plants';
import type { World } from './scene';
import { fbm2, lin, noise2, Rand, TAU, type V3 } from './util';

type Mix = [string, number][];
interface Flora { trees: Mix; treeGap: number; mid: Mix; midGap: number; low: Mix; lowGap: number; rocks?: number }
const FLORA: Record<number, Flora> = {
  [Zone.Baobab]: { trees: [['baobab', 2], ['baobab2', 2], ['dragon', 1], ['cactus', 0.6]], treeGap: 7, mid: [['shrub', 2], ['aloe', 1], ['agave', 1.5], ['cycad', 0.4], ['mixshrub', 2]], midGap: 1.9, low: [['succ', 3], ['mixshrub', 2.5], ['cover', 1.5], ['agave2', 0.7], ['grass', 0.5]], lowGap: 0.72, rocks: 0.6 },
  [Zone.Succulent]: { trees: [['cactus', 4], ['dragon', 1]], treeGap: 4, mid: [['barrel', 6], ['agave', 1], ['opuntia', 1], ['aloe', 1]], midGap: 1.4, low: [['barrel', 1.5], ['agave2', 1.5], ['succ', 1.5]], lowGap: 1.2, rocks: 9 },
  [Zone.Australia]: { trees: [['gum', 6], ['grasstree', 1]], treeGap: 4.2, mid: [['grasstree', 2], ['native', 3], ['cycad', 0.6], ['chap', 1]], midGap: 1.7, low: [['native', 3.5], ['grass', 2], ['cover', 1]], lowGap: 0.85, rocks: 0.8 },
  [Zone.SouthAmerica]: { trees: [['palm', 5], ['palm2', 1.5], ['conifer', 1]], treeGap: 5.2, mid: [['cactus', 0.2], ['agave', 2], ['bougain', 0.6], ['shrub', 2], ['bigleaf', 1]], midGap: 1.9, low: [['grass', 2.5], ['agave2', 1.2], ['cover', 1.5], ['strap', 1], ['bedB', 0.6]], lowGap: 0.85, rocks: 1.2 },
  [Zone.SouthAfrica]: { trees: [['dragon', 1], ['aloe', 2], ['broad', 1]], treeGap: 5.5, mid: [['protea', 3], ['aloe', 1.2], ['fynbos', 2], ['cycad', 0.6]], midGap: 1.7, low: [['fynbos', 3], ['geranium', 1.2], ['daisy', 1.2], ['succ', 0.6]], lowGap: 0.85, rocks: 0.7 },
  [Zone.Med]: { trees: [['cypress', 4], ['olive', 1], ['palm2', 1.5], ['blossom', 0.8]], treeGap: 4.2, mid: [['shrub', 2], ['bougain', 0.8], ['rose', 1.5], ['hedge', 2]], midGap: 1.7, low: [['lavender', 3], ['silver', 1], ['rose', 1], ['geranium', 1], ['tulip', 0.6], ['cover', 0.8]], lowGap: 0.8, rocks: 0.3 },
  [Zone.Olive]: { trees: [['olive', 3], ['olive2', 3]], treeGap: 5.5, mid: [['silver', 1.5], ['hedge', 1], ['shrub', 0.6]], midGap: 2.6, low: [['lavender', 3], ['grass', 1.5], ['silver', 2]], lowGap: 0.95, rocks: 1 },
  [Zone.California]: { trees: [['olive2', 1], ['broad', 1]], treeGap: 11, mid: [['chap', 5], ['silver', 1]], midGap: 1.5, low: [['chap', 4], ['silver', 0.8], ['grass', 1], ['daisy', 0.6], ['spike', 0.3]], lowGap: 0.9, rocks: 1.2 },
  [Zone.Field]: { trees: [['canopy', 3], ['olive', 1.5], ['cloud', 1]], treeGap: 6, mid: [['bigleaf', 2], ['shrub', 3], ['fern', 1.5], ['hedge', 1]], midGap: 1.6, low: [['cover', 3], ['fern', 1.5], ['strap', 0.6], ['hydrangea', 0.4]], lowGap: 0.8 },
};
const BEDS = ['bedA', 'bedB', 'bedA', 'begonia', 'bedB', 'geranium', 'bedA', 'rose'];
const WARM: V3 = [1, 0.84, 0.68], NEUTRAL: V3 = [0.85, 0.92, 1], COOL: V3 = [0.62, 0.8, 1], SHOW: V3[] = [[1, 0.3, 0.55], [0.45, 0.35, 1], [1, 0.55, 0.2], [0.3, 0.7, 1]];

export function* plant(f: Field, W: World, species: Species[], edges: Edge[], density: number) {
  const S = new Map(species.map((s) => [s.id, s])), r = new Rand(77);
  const pick = (m: Mix) => { let t = 0; for (const [, w] of m) t += w; t *= r.f(); for (const [id, w] of m) if ((t -= w) <= 0) return id; return m[0][0]; };
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, gap: number) => taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > Math.max(gap, t[2]) );
  const ok = (x: number, z: number, clear: number) => f.d(x, z) > clear && f.inside(x, z) < -0.8 && !(doorO(x, z) > -10 && Math.abs(doorT(x, z)) < 7) && f.zoneAt(x, z) !== Zone.Pond && !(z > POND.z - 8 && Math.abs(x - POND.x) < POND.rx + 0.3 && z < POND.z + 1);
  const add = (sp: string, x: number, z: number, s: number, tint: V3 = [0.8, 0.8, 0.8], o: { y?: number; rot?: number; w?: number; margin?: number; fit?: number; tone?: number } = {}) => {
    const q = S.get(sp)!, y = o.y ?? f.bed(x, z);
    // Keep the whole crown under the shell and inside the volume.
    const room = Math.min(f.top(x, z), f.top(x + q.r * s * 0.7, z), f.top(x - q.r * s * 0.7, z), f.top(x, z + q.r * s * 0.7), f.top(x, z - q.r * s * 0.7)) - y - (o.margin ?? 1.5);
    let w = o.w ?? r.r(0.9, 1.1);
    // Trees near the glazing grow narrower.
    if (q.cast) w = Math.max(0.7, Math.min(w, -f.inside(x, z) / (q.r * s * 1.05)));
    const fitR = -f.inside(x, z) / (q.r * w * 1.05), s0 = s;
    s = Math.min(s, room / Math.max(q.h, 0.1), fitR);
    if (s < s0 * (o.fit ?? 0.6)) return false;
    W.inst.push({ sp, x, y: y - 0.03, z, s, rot: o.rot ?? r.r(0, TAU), w, tint, tone: o.tone });
    return true;
  };
  const tree = (sp: string, x: number, z: number, s: number, gap: number, tint?: V3, hero = false) => {
    const q = S.get(sp)!;
    if (!ok(x, z, sp === 'baobab' ? 2.6 : sp === 'baobab2' ? 2.1 : hero ? 0.6 : 1.1) || !free(x, z, gap)) return;
    // Keep the view from the overlook clear.
    if (!hero && (Math.hypot(x + 60, z + 50) < 10 || Math.hypot(x + 50, z + 52) < 8 || Math.hypot(x + 38, z + 38) < 8 || Math.hypot(x + 46, z + 42) < 7 || Math.hypot(x + 58, z + 26) < 8 || Math.hypot(x + 58, z + 40) < 5)) return;
    // Stay off terrace rims.
    const lv = f.terrace[cell(x, z)];
    const rim = hero ? 1.2 : 1.6;
    for (let a = 0; a < 6; a++) if (f.terrace[cell(x + Math.cos(a) * rim, z + Math.sin(a) * rim)] !== lv) return;
    if (!add(sp, x, z, s, tint ?? (sp === 'blossom' ? lin(0xf0a0b8) : undefined))) return;
    taken.push([x, z, gap]);
    const bao = sp.startsWith('baobab');
    if (q.cast && (bao || r.f() < 0.6)) {
      // Uplights face the nearest path.
      let a = r.r(0, TAU);
      if (bao) { const gx = f.d(x - 1, z) - f.d(x + 1, z), gz = f.d(x, z - 1) - f.d(x, z + 1); if (Math.hypot(gx, gz) > 0.1) a = Math.atan2(gz, gx) + r.r(-0.6, 0.6); }
      W.inst[W.inst.length - 1].lit = 10 + a;
      const d = bao ? 2.2 : 1.3;
      W.lamps.push({ x: x + Math.cos(a) * d, y: f.bed(x, z), z: z + Math.sin(a) * d, r: bao ? 5 : 4, c: bao ? WARM : f.zoneAt(x, z) === Zone.Baobab ? NEUTRAL : COOL, i: bao ? 3.2 : 2.6, up: 1 });
    }
    return true;
  };

  // Hero placements.
  for (const [x, z] of GRATES) { W.inst.push({ sp: 'olive2', x, y: f.y(x, z), z, s: 0.7, rot: x, w: 0.9, tint: [1, 1, 1], lit: 11 }); f.obstacles.push({ x, z, r: 0.55 }); taken.push([x, z, 3]); }
  for (const [sp, x, z, s] of [['baobab', -30, -50, 1.1], ['baobab2', -21, -45, 1.05], ['baobab', -37, -55, 0.95], ['baobab2', -25, -54, 1], ['baobab', -17, -50, 0.9], ['baobab', -36, -48, 0.85], ['baobab2', -6, -40, 0.9], ['conifer', -54.3, -59, 1.1],
    ['baobab2', -26, -43, 0.85], ['baobab2', -41, -56, 0.75], ['baobab', -48, -66, 0.7],
    ['palm', -72, -16, 1.1], ['palm', -80, -22, 1.2], ['palm', -86, -24, 1], ['palm', -76, -40, 1.05], ['palm', -88, -40, 1],
    ['fanpalm', -62, -11, 1.0], ['fanpalm', -70, -12, 1], ['gum', -68, -1.5, 0.8], ['gum', -50, 0, 0.8], ['gum', -72, -2, 0.8], ['gum', -40, -1, 0.7], ['gum', -66, 7, 0.7], ['gum', -56, 7.5, 0.7], ['gum', -46, -1, 0.7],
    ['olive', -17, -27, 1], ['cloud', -36, -29.5, 1], ['conifer', -61.6, -48.6, 0.75], ['conifer', -63.2, -46.6, 0.8], ['blossom', -68, -44, 0.7], ['blossom', -76, -66, 0.7],
    // Shade trees arching over the arrival promenade.
    ['canopy', -14, -15.5, 1], ['canopy', -19.5, -17.5, 1.1], ['canopy', -36, -21, 1.05], ['canopy', -41, -23.5, 1], ['canopy', -13, -25, 0.95]] as [string, number, number, number][]) tree(sp, x, z, s, 3.5, undefined, true);
  // Row of Italian cypresses directly against the waterfront glazing.
  for (let x = -94; x < -50; x += 3) for (let z = -90; z < -66; z += 0.25) {
    if (f.inside(x, z) > -1.1) continue;
    if (f.d(x, z) < 0.7) break;
    if (add('cypress', x, z, r.r(0.75, 0.95), undefined, { w: 0.85, fit: 0.5 })) { taken.push([x, z, 2]); W.inst[W.inst.length - 1].lit = 11.57; }
    break;
  }

  const flora = (zn: number, x: number, z: number) => (zn === Zone.Field && !isArrival(x, z) ? undefined : FLORA[zn]);
  const scatter = function* (gap: number, fn: (x: number, z: number) => void) {
    let n = 0;
    for (let z = G.z0; z < G.z0 + G.nz * G.s; z += gap) for (let x = G.x0; x < G.x0 + G.nx * G.s; x += gap) { fn(x + r.r(-0.45, 0.45) * gap, z + r.r(-0.45, 0.45) * gap); if (++n % 1500 === 0) yield; }
  };

  // Trees.
  yield* scatter(2.5, (x, z) => {
    const zn = f.zoneAt(x, z), fl = flora(zn, x, z);
    if (zn === Zone.Field && x > -36 && x < -18 && z < -24) return;
    if (fl) tree(pick(fl.trees), x, z, r.r(0.8, 1.2) * (zn === Zone.Baobab ? 0.8 : 1), fl.treeGap * r.r(0.8, 1.2));
    else if (zn === Zone.Field && f.d(x, z) > 1.3 && Math.hypot(x - CENTRE[0], z - CENTRE[1]) > 11 && !beforeHall(x, z)) tree(r.pick(['conifer', 'blossom', 'cypress', 'cloud']), x, z, r.r(0.65, 0.9), 7);
  });

  // Mid layer and rocks.
  yield* scatter(1.5, (x, z) => {
    const zn = f.zoneAt(x, z), fl = flora(zn, x, z), d = f.d(x, z);
    if (fl) {
      if (!ok(x, z, 0.9) || (zn === Zone.Field && beforeCafe(x, z))) return;
      if (zn === Zone.Succulent && r.f() < 0.3 && add(r.pick(['rock', 'rock2']), x, z, r.r(0.5, 1.0), undefined, { w: r.r(0.9, 1.3), fit: 0.4 })) return;
      if (fl.rocks && r.f() < 0.035 * fl.rocks) { add(r.pick(['rock', 'rock2']), x, z, r.r(0.45, 1.2), undefined, { w: r.r(0.9, 1.4) }); return; }
      if (r.f() > (2.25 / (fl.midGap * fl.midGap)) * (d > 9 ? 0.7 : 1)) return;
      const sp = pick(fl.mid); add(sp, x, z, r.r(0.8, 1.3) * (sp === 'barrel' ? r.r(0.6, 0.95) : 1) * (d < 2.5 && sp !== 'barrel' ? 0.7 : 1.05) * (beforeHall(x, z) ? 0.5 : 1), sp === 'bougain' ? lin(r.pick([0xd0207a, 0xe8602a, 0xc03090])) : sp === 'rose' ? BLOOMS[r.i(9)] : undefined);
    } else if (zn === Zone.Field && d > 1.2 && ok(x, z, 1.2) && !beforeHall(x, z) && Math.hypot(x - CENTRE[0], z - CENTRE[1]) > CENTRE_R) {
      const leafy = leafyBed(x, z);
      if (leafy) { if (d > 1.3 && Math.hypot(x + 59.4, z + 48.4) > 1.5 && r.f() < 0.35) { const sp = r.pick(['silver', 'purple', 'hedge', 'purple', 'mixshrub']); add(sp, x, z, r.r(0.9, 1.3), undefined, { tone: sp === 'silver' ? 0.7 : 0.6 }); } }
      else if (!wallBed(x, z) && r.f() < 0.14) add(r.pick(['hedge', 'purple', 'begonia', 'shrub', 'begonia', 'silver']), x, z, r.r(0.9, 1.4), BLOOMS[bloomAt(x, z)]);
    }
  });

  // Ground layer.
  const gap = 0.62 / Math.sqrt(density);
  yield* scatter(gap, (x, z) => {
    const k = cell(x, z), d = f.walk[k], zn = f.zone[k];
    if (d < 0.35 || !ok(x, z, 0.35)) return;
    const fl = flora(zn, x, z);
    if (zn === Zone.Field && !fl) {
      if (Math.hypot(x - CENTRE[0], z - CENTRE[1]) < CENTRE_R + 0.3 && d < 1) return;
      const b = bloomAt(x, z), leafy = leafyBed(x, z);
      let kind = BEDS[(b * 3 + Math.floor(noise2(x * 0.1, z * 0.1) * 4)) % BEDS.length];
      if (kind === 'begonia' && d < 1.5) kind = 'bedA';
      if (wallBed(x, z)) kind = r.f() < 0.4 ? 'geranium' : r.pick(['cover', 'cover', 'fern']);
      if (leafy) {
        if (Math.hypot(x + 59.4, z + 48.4) < 0.8) return;
        kind = noise2(x * 0.8, z * 0.8) > 0.66 ? 'geranium' : r.pick(['cover', 'mixshrub', 'cover', 'fern', 'cover', 'silver']);
        add(kind, x, z, r.r(0.85, 1.15) * (0.8 + Math.min(d, 3) * 0.1), SOFT[b], { tone: kind === 'silver' ? 0.65 : 0.45 });
        return;
      }
      add(kind, x, z, r.r(1.0, 1.3) * (beforeHall(x, z) ? 0.7 : 0.85 + Math.min(d, 4) * 0.12) / Math.sqrt(density) * (0.5 + density * 0.5), BLOOMS[b]);
      return;
    }
    if (!fl) return;
    const patch = fbm2(x * 0.15 + 3, z * 0.15);
    if (r.f() > ((gap * gap) / (fl.lowGap * fl.lowGap)) * (d > 8 ? 0.6 : 1.3) * (0.8 + patch * 0.5)) return;
    if (zn === Zone.Field && beforeCafe(x, z)) { add('cover', x, z, 0.6); return; }
    const sp = pick(fl.low);
    add(sp, x, z, r.r(0.9, 1.35) * (d < 1.5 ? 0.8 : 1) * (sp === 'chap' ? 0.7 : sp === 'barrel' ? 0.75 : 1), zn === Zone.Field ? SOFT[r.pick([7, 8, 3])] : BLOOMS[zn === Zone.California ? r.pick([1, 1, 2]) : zn === Zone.SouthAfrica ? r.pick([0, 1, 3, 7]) : r.pick([0, 2, 3, 7])]);
  });

  // Layered planting in the strips along the glazing.
  yield* scatter(0.8 / Math.sqrt(density), (x, z) => {
    const e = -f.inside(x, z), d = f.d(x, z), zn = f.zoneAt(x, z);
    if (e < 0.6 || e > 5 || d < 0.3 || d > 6 || (doorO(x, z) > -10 && Math.abs(doorT(x, z)) < 7)) return;
    const deep = Math.min(1, d / 3), fl = FLORA[zn], show = zn === Zone.Field && !isArrival(x, z);
    if (zn === Zone.Succulent) { if (r.f() < 0.5) add(r.pick(['barrel', 'agave2', 'succ']), x, z, r.r(0.5, 0.8), undefined, { fit: 0.4, margin: 0.8 }); return; }
    const sp = show && r.f() < 0.55 ? r.pick(['bedA', 'bedB', 'geranium', 'hydrangea']) : deep > 0.5 && r.f() < 0.3 ? (show ? 'hedge' : fl.mid[1][0]) : pick(fl.low);
    add(sp, x, z, r.r(0.7, 1) * (0.8 + deep * 0.7), BLOOMS[show ? bloomAt(x, z) : 2], { fit: 0.4, margin: 0.8 });
    if (show && d > 1.2 && e > 2 && r.f() < 0.03 && free(x, z, 6) && add('cloud', x, z, 0.6, undefined, { fit: 0.7 })) taken.push([x, z, 5]);
  });

  // Low cover beside the vestibule.
  for (let o = -10; o < -2; o += 0.8) for (const t of [6, 6.9, 7.8]) for (const sg of [-1, 1]) {
    const [x, z] = doorAt(o + r.r(-0.3, 0.3), sg * (t + r.r(-0.3, 0.3)));
    if (f.d(x, z) > 0.6 && f.inside(x, z) < -0.8) add('cover', x, z, 0.9);
  }

  // Creepers and lamps along walls.
  for (const e of edges) {
    let acc = 0, lacc = r.r(0, 8);
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i], q = e.pts[i - 1], L = Math.hypot(p.x - q.x, p.z - q.z); acc += L; lacc += L;
      if ((doorO(p.x, p.z) > -9 && Math.abs(doorT(p.x, p.z)) < 7) || f.inside(p.x, p.z) > -1.5) continue;
      const rise = p.hi - p.lo, rot = Math.atan2(-p.nx, -p.nz);
      const put = (sp: string, o: number, y: number, s: number, w = 1, tint: V3 = [1, 1, 1], a = rot) => W.inst.push({ sp, x: p.x - p.nx * o, y, z: p.z - p.nz * o, s, rot: a, w, tint });
      const n = noise2(p.x * 0.12, p.z * 0.12);
      if (rise > 1.5 && acc > 1.3) {
        acc = 0;
        const hall = isHallWall(p.x, p.z, rise);
        if (hall) { if (noise2(p.x * 0.3, p.z * 0.3) > (isCafe(p.x, p.z) ? 0.3 : 0.62)) put('vine', 0.16, hallTop(p.x) + 0.05, 0.6); }
        else {
          if (n > 0.42 || (p.x > -45 && p.z > -30 && n > 0.2)) for (let y = p.lo + 0.9; y < p.hi - 0.2; y += 1.4) put(n > 0.65 ? 'ivy' : 'climber', 0.08, y, r.r(0.8, 1.1));
          if (noise2(p.x * 0.3, p.z * 0.3) > 0.25) put('vine', 0.1, p.hi + 0.35, Math.min(1.2, rise / 2.4));
          // Shrubs and flowers banked against the foot.
          if (!e.path && !isArrival(p.x, p.z) && r.f() < 0.7) { const x = p.x - p.nx * 0.9, z = p.z - p.nz * 0.9; if (f.d(x, z) > 0.5) put(r.pick(['hedge', 'hydrangea', 'geranium', 'cover', 'mixshrub']), 0.9, f.bed(x, z), r.r(0.8, 1.0), 1, BLOOMS[r.pick([3, 7, 8])], r.r(0, 6)); }
        }
      } else if (rise > 0.4 && rise <= 1.5 && acc > 2.2 && (p.zone !== Zone.Field || isArrival(p.x, p.z)) && !isLedge(p) && Math.hypot(p.x - POND.x, p.z - POND.z) > 8) {
        acc = 0;
        if (r.f() < 0.25) put('vine', 0.08, p.hi + 0.08, 0.25, 1.6);
        if (r.f() < 0.6) put(FLORA[p.zone]?.low[0][0] ?? 'cover', -0.6, p.hi, 0.8, 1, [1, 1, 1], r.r(0, 6));
      }
      if (e.path && lacc > 10) {
        lacc = 0;
        const field = p.zone === Zone.Field && !isArrival(p.x, p.z);
        W.lamps.push({ x: p.x + p.nx * 0.8, y: p.lo, z: p.z + p.nz * 0.8, r: field ? 4.5 : 3.4, c: field ? r.pick(SHOW) : p.zone === Zone.Succulent ? NEUTRAL : COOL, i: field ? 2.6 : 2.2, up: 0.1 });
      }
    }
  }
}
