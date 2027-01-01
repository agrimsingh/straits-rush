// Palms, frangipani, shrubs and green walls of the sky gardens, podium and street beds, drawn by the vegetation system.
import { pointInRing, rng, type Vec3 } from '../_kit/pure';
import { CUT_X, LEDGE, TIER_LINES, TIER_Y, outline } from './parkroyal-mat-plan';
import { CABANAS, CORES, CORE_REAR, CORR, COURTS, COURT_G, DECK, DROP, FRAME, GROUND, LIP, LOW_COLS, LZ0, LZ1, PERGOLA, PONDS, POOL, REAR_BAYS, REAR_COLS, REAR_X, SIGN, SITE, STRATA, TERRACES, UPPER_COLS, UPPER_G, WATERWALL, WINGS, at, edge, floorY, resample, sOfX, stratumEdge, type Edge, type P2 } from './plan';

interface Plant { species: string; position: Vec3; height?: number; crown?: number; scale?: number; heading?: number; variant?: number }
const plants: Plant[] = [];
const R = rng('parkroyal-planting');
const r2 = (v: number) => Math.round(v * 100) / 100;
const put = (species: string, x: number, y: number, z: number, o: Omit<Plant, 'species' | 'position'> = {}) => plants.push({ species, position: [r2(x), r2(y), r2(z)], ...o });
const pick = <T,>(a: readonly T[]) => a[Math.floor(R() * a.length)];
const near = (x: number, z: number, pts: readonly P2[], d: number) => pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < d);

const PALMS = ['golden-cane-palm', 'golden-cane-palm', 'golden-cane-palm', 'macarthur-palm', 'macarthur-palm', 'foxtail-palm', 'bucida', 'fan-palm'];
// Green foliage only: [species, variant, share of the nominal height].
const SHRUBS: [string, number, number][] = [['wild-scrub', 0, 1], ['fern-clump', 0, 0.75], ['broadleaf-cluster', 0, 1], ['wild-scrub', 1, 1], ['broadleaf-cluster', 1, 1], ['fern-clump', 1, 0.75], ['broadleaf-cluster', 2, 1], ['ornamental-grass', 1, 0.9]];

function shrub(x: number, y: number, z: number, h: number) {
  const [s, variant, k] = pick(SHRUBS);
  put(s, x, y, z, { variant, height: r2(h * k * (0.85 + R() * 0.3)) });
}
/** Heading that lays a segment along an edge with its front outward. */
const along = (nx: number, nz: number) => r2(Math.atan2(-nx, -nz));
/** A run of leafy bed along an edge, sunk a little so its base stays inside the planter. */
function bedRun(e: Edge, y: number, off: number, scale: number, s0 = 1, s1 = e.len - 1, skip?: (x: number, z: number) => boolean) {
  for (let s = s0 + 1.5 * scale; s < s1 - 1; s += 3.0 * scale) {
    const q = at(e, s, off);
    if (skip?.(q.x, q.z)) continue;
    put('bed-layered', q.x, y, q.z, { scale: r2(scale * (0.9 + R() * 0.2)), heading: along(q.nx, q.nz), variant: 1 });
  }
}
function tree(x: number, y: number, z: number, h: number) {
  const s = R() < 0.25 ? 'frangipani' : pick(PALMS);
  const hh = s === 'golden-cane-palm' || s === 'frangipani' ? Math.min(h, 6) : h;
  put(s, x, y, z, { height: r2(hh) });
}

// Sky terraces.
for (const t of TERRACES) {
  const e = edge(resample(t.line, 1)), y = t.y + 0.3;
  const ring: P2[] = [...e.p, t.back[0], t.back[1]];
  const inside = (x: number, z: number) => pointInRing(x, z, ring) && x > t.x0 + 0.7 && x < t.x1 - 0.7;
  bedRun(e, y, -1.0, t.rear ? 0.8 : 1.0, 0.5, e.len - 0.5, (x, z) => !inside(x, z));
  for (let s = 1.5; s < e.len - 1; s += 2.2) {
    const q = at(e, s, -0.6);
    if (inside(q.x, q.z) && R() < (t.rear ? 0.5 : 0.85)) put(R() < 0.6 ? 'fern-clump' : 'wild-scrub', q.x, t.y + LIP - 0.3, q.z, { height: r2(1.0 + R() * 0.5) });
  }
  for (let s = 3 + R() * 2; s < e.len - 2; s += (t.rear ? 6 : 3.4) + R() * 2.2) {
    const q = at(e, s, -1.2);
    if (!inside(q.x, q.z) || near(q.x, q.z, REAR_COLS, 1)) continue;
    tree(q.x, y, q.z, t.rear ? 3.5 + R() * 2 : 4 + R() * 3.5);
  }
  // Fill the deeper corners.
  const zs = t.rear ? [LZ1 + 1, LZ1 + 3] : [LZ0 - 15, LZ0 - 1];
  for (let x = t.x0 + 1.5; x < t.x1 - 1; x += 2.4) for (let z = zs[0]; z <= zs[1]; z += 2.2) {
    const px = x + R() - 0.5, pz = z + R() * 0.6 - 0.3;
    if (inside(px, pz) && R() < (t.rear ? 0.5 : 0.8)) { if (R() < 0.25) put('golden-cane-palm', px, y, pz, { height: r2(3 + R() * 2) }); else shrub(px, y, pz, 1.8); }
  }
}

// Corridor parapets and green walls.
COURTS.forEach(([x0, x1], c) => {
  for (let k = 0; k < 11; k++) {
    const y = floorY(k);
    if (k % 4) for (let x = x0 + 2; x < x1 - 1; x += 4.5) put('fern-clump', x + R(), y + 0.9, LZ1 - 0.3, { height: 0.9 });
    for (let x = x0 + 4.3; x < x1 - 2; x += 8.58) put('creeper-wall', x, y + 0.2, LZ1 - CORR + 0.02, { heading: r2(Math.PI), variant: 0 });
  }
  for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) put('creeper-wall', c ? x1 - 0.06 : x0 + 0.06, floorY(k * 4 + j) + 0.3, LZ0 - 2.2, { scale: 1.3, heading: r2(c ? Math.PI / 2 : -Math.PI / 2), variant: 0 });
  for (let x = x0 + 3; x < x1 - 2; x += 5) shrub(x, floorY(11), LZ0 + 3 + R() * 3, 1.6);
});

// Podium ledges.
const onCabana = (x: number, z: number) => CABANAS.some((c) => Math.hypot(c[0] - x, c[1] - z) < 2.6);
for (const st of STRATA) {
  if (!st.planted) continue;
  const e = stratumEdge(st, 1.5), top = st.y1 === DECK;
  bedRun(e, st.y1 - 0.15, top ? -1.1 : -0.8, top ? 1.15 : 0.8, 1, sOfX(CUT_X), onCabana);
  if (top) for (let s = 3; s < sOfX(CUT_X) - 1; s += 5) {
    const q = at(e, s + R() * 2, top ? -1.5 : -0.7);
    if (onCabana(q.x, q.z) || near(q.x, q.z, UPPER_COLS, 1.3)) continue;
    tree(q.x, st.y1, q.z, 3.5 + R() * 2.5);
  }
}
// Remodelled east end.
TIER_LINES.forEach((l, k) => {
  const e = outline(l, 1, 1.5), y = TIER_Y[k][1], top = y === DECK;
  bedRun(e, y - 0.15, top ? -1.1 : -0.8, top ? 1.15 : 0.7, 1, e.len - 3, onCabana);
  if (top) for (let s = 3; s < e.len - 4; s += 5) {
    const q = at(e, s + R() * 2, -1.5);
    if (onCabana(q.x, q.z) || near(q.x, q.z, UPPER_COLS, 1.3)) continue;
    tree(q.x, y, q.z, 3.5 + R() * 2.5);
  }
});
put('frangipani', 76.6, LEDGE, 11.0, { height: 3.4, crown: 3.4 });
// Rear planter of the deck.
for (let x = SITE.x0 + 2; x < REAR_X - 1; x += 3.4) {
  if (near(x, SITE.z1 - 0.8, UPPER_COLS, 1.2) || (x > CORE_REAR[0] - 1.5 && x < CORE_REAR[1] + 1.5)) continue;
  put('bed-layered', x, DECK + 0.7, SITE.z1 - 0.9, { scale: 0.9, heading: r2(Math.PI), variant: 1 });
  if (R() < 0.35) tree(x + 1, DECK + 0.75, SITE.z1 - 1.1, 3.5 + R() * 2.5);
}
// Planting in the water gardens and on the deck.
const blocked = (x: number, z: number) =>
  (x > POOL.x0 - 1.5 && x < POOL.x1 + 1.5 && z > POOL.z0 - 1.5 && z < POOL.z1 + 4.5) ||
  [...CORES, CORE_REAR].some((c) => x > c[0] - 1.5 && x < c[1] + 1.5 && z > c[2] - 3 && z < c[3] + 1.5) || near(x, z, UPPER_COLS, 1.5) || near(x, z, REAR_COLS, 1.5) || onCabana(x, z);
for (const p of PONDS) for (let i = 0; i < 12; i++) {
  const x = p.x0 + 1 + R() * (p.x1 - p.x0 - 2), z = p.z0 + 1 + R() * (p.z1 - p.z0 - 2);
  if (blocked(x, z)) continue;
  if (i % 2) put('golden-cane-palm', x, DECK + 0.2, z, { height: r2(4 + R() * 3) });
  for (let j = 0; j < 3; j++) shrub(x + R() * 2 - 1, DECK + 0.2, z + R() * 2 - 1, 1.2);
}
for (let i = 0; i < 32; i++) {
  const x = SITE.x0 + 4 + R() * 150, z = -10 + R() * 23;
  if (blocked(x, z) || PONDS.some((p) => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1)) continue;
  const covered = WINGS.some((w) => x > w[0] && x < w[1]) || (z > LZ0 - 2 && x > WINGS[0][0]);
  tree(x, DECK, z, covered ? 4 + R() * 2 : 5 + R() * 2.5);
  for (let j = 0; j < 3; j++) shrub(x + R() * 3 - 1.5, DECK, z + R() * 3 - 1.5, 1.3);
}

// Street beds along Upper Pickering Street: dense shrubs under a close row of frangipani.
for (let x = -55; x < 74; x += 3.0) {
  const sign = Math.abs(x - SIGN.x) < SIGN.w / 2 + 1.2;
  if (sign) { put('hedge-low', x, 0.05, SIGN.z - 0.45, { scale: 0.9, heading: 0, variant: 1 }); put('wild-scrub', x, 0.05, SIGN.z + 1.6, { height: 2.8 }); continue; }
  put('bed-layered', x, 0.1, -15.6, { scale: 1.8, heading: 0, variant: R() < 0.8 ? 1 : 3 });
  put('wild-scrub', x + 1, 0.05, -13.8, { height: r2(2.8 + R() * 0.8) }); put('wild-scrub', x - 0.8, 0.05, -12.6, { height: r2(3 + R()) }); put('broadleaf-cluster', x - 0.5, 0.05, -15.0, { height: 2.3 }); put('fern-clump', x + 1.2, 0.05, -16.3, { height: 1.3 });
}
for (let x = -54; x < 74; x += 4.0) {
  if (Math.abs(x - SIGN.x) < SIGN.w / 2 + 1.5) continue;
  const px = near(x, -14.8, LOW_COLS, 1.6) ? x + 2 : x;
  put('frangipani', px, 0.05, -14.2 + R() * 0.6, { height: r2(5.2 + R() * 1.2), crown: 6.5 });
}
// Planted edge over the ground floor and the garden court.
for (let x = GROUND.x0 + 2; x < CUT_X; x += 3.4) {
  if (Math.abs(x - WATERWALL.x) < WATERWALL.w / 2 + 1.5) continue;
  put('bed-layered', x, UPPER_G - 0.1, GROUND.z0 - 0.2, { scale: 0.9, heading: 0, variant: 1 });
}
for (let i = 0; i < 16; i++) {
  const x = COURT_G.x0 + 1.5 + R() * 14, z = GROUND.z0 + 1 + R() * 8;
  if (i < 4) put('golden-cane-palm', x, 0.1, z, { height: 4 }); else shrub(x, 0.1, z, 1.4);
}
for (let x = COURT_G.x0 + 1.5; x < COURT_G.x1 - 1; x += 3) put('creeper-wall', x, 0.5, COURT_G.z1 - 0.05, { scale: 1.4, heading: 0, variant: 0 });
// East end and drop-off.
for (let z = PERGOLA.z0 + 2; z < PERGOLA.z1; z += 3.6) put('hedge-low', PERGOLA.x1 + 0.4, 0.05, z, { scale: 1.1, heading: r2(-Math.PI / 2), variant: 1 });
for (let i = 0; i < 10; i++) { const a = i * 0.628; shrub(DROP[0] + Math.cos(a) * 2.6, 0.45, DROP[1] + Math.sin(a) * 2.6, 1.2); }
for (const [x, z] of LOW_COLS) if (x < -50 && z > -10) put('broadleaf-cluster', x + 1.1, 0.05, z, { height: 1.1 });
// Low hedges along the rear wall, clear of the openings.
for (let x = GROUND.x0 + 1.5; x < REAR_X - 1; x += 4) {
  if (REAR_BAYS.some(([a, c, y0, , k]) => y0 === 0 && k !== 'stair' && x > a - 2.4 && x < c + 2.4)) continue;
  put('hedge-low', x, 0, SITE.z1 + 0.9, { scale: 1.5, heading: r2(Math.PI), variant: 0 });
}

export default { frame: FRAME, plants };
