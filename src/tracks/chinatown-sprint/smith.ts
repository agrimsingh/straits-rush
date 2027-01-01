import * as THREE from 'three';
import { clearanceMask, type Track } from '../../sim/track';
import type { BuildingIndex } from '../../world/buildings/api';
import type { CrowdSpot } from '../../world/crowds/api';
import { served } from '../../world/crowds/shared/served';
import { pos, tally, type Extras } from './festive';
import { at, child, frame, P, up, v3, type F, type KitUniforms, type Mesh, type V } from './kit';
import { pick, rng, stall } from './props';
import { person, type Site } from './street';

const STEEL = 0xd4d4d0, DARK = 0x26282a;

/** Frame at `a` whose +x runs toward `b` and whose +z is to the right of that, as in the hero rows. */
function rowFrame(a: [number, number], b: [number, number], y: number) {
  const tx = b[0] - a[0], tz = b[1] - a[1];
  return frame([a[0], y, a[1]], Math.atan2(-tz, tx));
}

/** Same hash the city's shophouse kit uses, so new furniture keeps clear of its props and signs. */
function hash(a: number, b: number) {
  let h = Math.imul((a | 0) ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul((b | 0) + 0x9e37, 0x85ebca6b) ^ Math.imul(0x1b87, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** The 2014 glass roof. Its axis runs from the South Bridge end toward Trengganu Street along -z. */
const ROOF = frame([-919.4, 4, 112.5], Math.atan2(94, 53.7));

/**
 * The real columns stand on the centre line, which is the racing line here. Over the track each umbrella
 * head and its upper shaft hang above the headroom from a beam braced off the fronts.
 */
function canopy(g: Mesh, glass: Mesh, track: Track, site: Site, x: Extras, mask: ReturnType<typeof clearanceMask>) {
  const H = 12.6, HW = 5.6, rich = site.rich, A = (px: number, y: number, t: number) => at(ROOF, px, y, -t);
  const slab = (x0: number, x1: number, y0: number, y1: number, t0: number, t1: number, caps = 3) => g.box(ROOF, (x0 + x1) / 2, y0, -(t0 + t1) / 2, x1 - x0, y1 - y0, t1 - t0, 0.9, caps);
  g.cover = 0; g.fill = 0.7;
  // Past no. 30 the opera house stands closer, so the north edge steps in.
  for (const [c, e, xe] of [[3, 72, HW], [72, 106, 2.8]]) {
    g.m(STEEL, P.lacquer);
    slab(-0.22, 0.22, H - 0.5, H, c, e);
    for (const px of [-HW, -2.8, 2.8, HW]) if (px <= xe) slab(px - 0.08, px + 0.08, H - 0.3, H, c, e);
    const n = Math.round((e - c) / (rich ? 1.2 : 2.2));
    for (let i = 0; i <= n; i++) { const t = c + ((e - c) * i) / n, w = i % 4 ? 0.04 : 0.08; slab(-HW, xe, H - 0.14, H, t - w, t + w, 2); }
    if (rich) for (const px of [-4.2, -1.4, 1.4, 4.2]) if (px < xe) slab(px - 0.03, px + 0.03, H - 0.1, H, c, e, 2);
    glass.m(0x6aa8d0).quad(A(-HW, H + 0.01, c), A(xe, H + 0.01, c), A(xe, H + 0.01, e), A(-HW, H + 0.01, e));
  }
  [10, 38, 66, 99].forEach((t, i) => {
    const foot = A(0, 0, t), grounded = mask.distance(foot[0], foot[2], 6) > 2.2 && !site.occupied(foot[0], foot[2]);
    const top = H - 1.7, base = grounded ? 0 : 7.2, w = i === 3 ? 2.4 : 3.0;
    g.m(0xc8c4bc, P.lacquer, 0.04); slab(-w, w, top - 0.15, top + 0.05, t - 3.6, t + 3.6);
    g.m(STEEL, P.lacquer);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.beam(A(sx * 0.5, 8.4, t + sz * 0.5), A(sx * w, top, t + sz * 3.6), 0.32, 0.4);
      g.beam(A(sx * w, top, t + sz * 3.6), A(sx > 0 && i === 3 ? 2.8 : sx * 5.4, H - 0.2, t + sz * 6.8), 0.28, 0.36);
    }
    slab(-0.6, 0.6, base, top, t - 0.6, t + 0.6);
    g.m(0xb4b4b0, P.lacquer);
    for (let y = base + 1.2; y < top - 0.4; y += 1.6) slab(-0.64, 0.64, y, y + 0.08, t - 0.64, t + 0.64);
    g.m(0xffe8d0, P.glow, 6);
    for (const px of [-1.6, 1.6]) slab(px - 0.3, px + 0.3, top - 0.2, top - 0.15, t - 0.5, t + 0.5, 2);
    x.fixtures.push({ position: A(0, 9, t), target: A(0, 0, t), lux: 0.5, range: 24, color: 0xffe8d4 });
    x.lights.push({ position: pos(A(0, 7.5, t)), preset: 'street', color: 0xffe4c8, intensity: 30, range: 20 });
    g.m(STEEL, P.lacquer);
    if (grounded) {
      g.contact(foot, 1.8);
      slab(-1, 1, -0.2, 1.05, t - 1, t + 1, 1); slab(-1.06, 1.06, 1.05, 1.2, t - 1.06, t + 1.06);
      g.m(0x8a8a88, P.lacquer);
      for (let k = 0; k < 4; k++) { const c = child(ROOF, 0, 0, -t, (k * Math.PI) / 2); for (let j = 0; j < 4; j++) g.disc(c, (j - 1.5) * 0.43, 0.75, 1.005, 0.16, 10); }
      return;
    }
    slab(-0.65, 0.65, base - 0.2, base, t - 0.65, t + 0.65);
    const l = track.locateOn(0, foot[0], foot[1], foot[2]), hw = track.sampleAt(0, l.s).halfWidth;
    // Local +x is the driver's right.
    const ends = [1, -1].map((side) => l.offset - side * (hw + 0.75));
    slab(Math.min(...ends), Math.max(...ends), H - 0.75, H - 0.3, t - 0.18, t + 0.18);
    for (const px of ends) {
      // Braced off the fronts, so no post stands in the narrow gap behind the railing.
      const sg = Math.sign(px);
      let wall = px; for (let k = 0; k < 10; k++) { const p = A(wall, 0, t); if (site.occupied(p[0], p[2])) break; wall += sg * 0.3; }
      slab(Math.min(wall + sg * 0.3, px), Math.max(wall + sg * 0.3, px), H - 0.75, H - 0.3, t - 0.18, t + 0.18);
      slab(wall - 0.2, wall + 0.2, 8.6, H - 0.3, t - 0.18, t + 0.18);
      g.beam(A(wall, 8.9, t), A(wall - sg * 3.2, H - 0.6, t), 0.22, 0.28);
      for (const sz of [-1, 1]) g.beam(A(wall, 9.6, t), A(sg * HW, H - 0.2, t + sz * 3), 0.16, 0.2);
    }
  });
  tally(x, 'smithCanopy');
}

/** Tinted glazing of the Smith Street roof. */
export function glassMaterial(u: KitUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uNightK: u.uNightK, uInvK: u.uInvK }, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vC; varying vec3 vW; void main(){ vC = color; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uNightK, uInvK; varying vec3 vC; varying vec3 vW; void main(){
      vec3 V = normalize(cameraPosition - vW); float fr = pow(1.0 - abs(V.y), 3.0);
      vec3 day = mix(vC * 1.6, vec3(1.2, 1.35, 1.5), fr * 0.4), night = vC * vec3(0.10, 0.09, 0.08) * uInvK;
      gl_FragColor = vec4(mix(day, night, uNightK), clamp(0.36 + fr * 0.3, 0.0, 0.9)); }`,
  });
}

/** Square eatery table with two plastic stools along local x. */
function dining(g: Mesh, f: F, k: number, site: Site, R: () => number) {
  const o = at(f, 0, 0, 0), seat = [0xa8322a, 0x2a4a7a, 0x3a3a38, 0x8a6a44][k % 4];
  g.contact(o, 1.3, 0.7, Math.atan2(f.s, f.c), 0.7);
  g.m(DARK, P.iron).box(f, 0, 0, 0, 0.5, 0.04, 0.5, 1, 1); g.box(f, 0, 0.04, 0, 0.07, 0.68, 0.07, 1, 0);
  g.m(k % 3 ? 0x6a4630 : 0xc8c4bc, k % 3 ? P.wood : P.stone).box(f, 0, 0.71, 0, 0.75, 0.05, 0.75);
  const laid = served.table(o[0], o[1] + 0.76, o[2], 0.38);
  for (const s of [-1, 1]) {
    const c = at(f, s * 0.72, 0, 0);
    g.m(seat, P.lacquer, 0.03).shell(c, [[0.19, 0], [0.15, 0.43], [0.14, 0.45], [0.01, 0.45]], site.rich ? 10 : 7);
    if (R() < 0.85) person(site, c, [o[0] - c[0], o[2] - c[2]], R() < 0.6 ? 'eat' : 'drink', 0.45);
    if (!laid) g.m(0xe4e0d8, P.lacquer, 0.1).shell(at(f, s * 0.2, 0.76, s * 0.08), [[0.06, 0], [0.1, 0.07], [0.01, 0.05]], 6);
  }
}

/** Backlit menu stand on a weighted foot. */
function menuStand(g: Mesh, f: F, k: number) {
  g.contact(at(f, 0, 0, 0), 0.55);
  g.m(DARK, P.iron).box(f, 0, 0, 0, 0.6, 0.05, 0.4, 1, 1);
  for (const s of [-1, 1]) g.box(f, s * 0.22, 0.05, 0, 0.04, 0.6, 0.04, 1, 0);
  g.m(k % 2 ? 0x7a2420 : DARK, P.lacquer, 0.05).box(f, 0, 0.6, 0, 0.78, 1.15, 0.1);
  for (const s of [1, -1]) {
    g.sign(k % 7, 1.0).panel(f, 0, 1.5, s * 0.055, 0.7, 0.18, s);
    // A quarter of the four-dish strip fills each half of the stand.
    g.m(0xffffff, P.menuBoard, 0.9);
    const n: V = [f.s * s, 0, f.c * s];
    for (let r = 0; r < 2; r++) {
      const y = 0.66 + r * 0.41, u = ((k + r) % 2) * 0.5, q = (a: number, b: number) => g.vert(at(f, s * (a - 0.5) * 0.7, y + b * 0.4, s * 0.055), n, u + a * 0.5, b);
      const i = q(0, 0); q(1, 0); q(1, 1); q(0, 1); g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  }
}

/** Lit horizontal sign on a bracket, hung under the beam of the five-foot way. */
function hangSign(g: Mesh, f: F, px: number, y: number, out: number, k: number) {
  const w = 1.3, c = child(f, px, y, out - w / 2, Math.PI / 2);
  g.m(DARK, P.iron).beam(at(f, px, y + 0.5, -0.6), at(f, px, y + 0.5, out), 0.04, 0.04, 3);
  g.m(DARK, P.lacquer).box(c, 0, 0, 0, w + 0.08, 0.46, 0.1);
  g.sign(k % 7, 1.3); for (const s of [1, -1]) g.panel(c, 0, 0.06, s * 0.055, w, 0.34, s);
}

/** Market parasol over a crate table. */
function parasolStall(g: Mesh, f: F, k: number, rich: boolean) {
  const o = at(f, 0, 0, 0), R = rng(k + 5), col = [0xa8322a, 0x2a6a4a, 0xc8a040, 0x2a4a7a][k % 4], n = rich ? 12 : 8;
  g.contact(o, 1.8);
  g.m(0x8a8a88, P.iron).beam(o, up(o, 2.7), 0.05, 0.05, 3);
  g.m(col, P.awning, 0.1).lathe(o, [[1.5, 2.05], [1.5, 2.22], [0.8, 2.5], [0.02, 2.75]], n, 0, true);
  g.m(col, P.awning, 0.15, 0.8).lathe(o, [[0.02, 2.72], [0.8, 2.47], [1.5, 2.2], [1.5, 2.05]], n, 0, true);
  g.m(0xffe2b0, P.glow, 5).shell(up(o, 2.3), [[0.01, -0.08], [0.08, 0], [0.01, 0.08]], 5);
  g.m(0x6a4630, P.wood).box(f, 0, 0.75, 0.5, 1.9, 0.05, 0.7);
  g.m(col, P.awning, 0.04, 0.8).box(f, 0, 0.1, 0.5, 1.84, 0.65, 0.64, 0.7, 0);
  for (let i = 0; i < 5; i++) g.m(pick([0xc8782a, 0x8aa040, 0xb83a2a, 0xd8b040], R()), P.lacquer, 0.12).box(f, -0.72 + i * 0.36, 0.8, 0.5, 0.3, 0.12 + R() * 0.08, 0.5, 0.8, 1);
}

/** Free stretches of the authored 8–30 Smith Street walkway: [start along the row, table, menu stand, onlooker]. */
const NORTH: [number, number?, number?, number?][] = [
  [0, 2.7], [5.56, 3.6, 1.6], [11.06, undefined, undefined, 1.4], [16.57, undefined, undefined, 2.7], [22.08, undefined, undefined, 2.6],
  [27.59, undefined, undefined, 2.7], [33.14, undefined, undefined, 1.7], [38.65, 1.9], [44.16, 2.6, 4.6], [49.66, 2.0], [55.22, 3.0], [60.64, undefined, undefined, 1.6],
];
const NORTH_ID = 'w172768667', SOUTH_ID = 'w172768736';
/** Bays of the authored 5–29 row that leave the walkway floor clear. */
const SOUTH = [0, 5.2, 10.57, 16.21, 21.72, 26.78, 31.93, 42.05];

/**
 * Street life on Smith and Trengganu Streets while the authored stretch is off: the glass roof, tables and
 * menu stands in the five-foot ways, food carts by the junction and people along the edges.
 * Returns the spectators.
 */
export function smithStreet(g: Mesh, track: Track, index: BuildingIndex | null, heroes: Set<string>, gone: Set<string>, site: Site, x: Extras, glass: Mesh): CrowdSpot[] {
  const fans: CrowdSpot[] = [];
  if (site.skip) return fans;
  const rich = site.rich, R = rng(2014), mask = clearanceMask(track);
  canopy(g, glass, track, site, x, mask);

  const gap = (p: V) => mask.distance(p[0], p[2], 8);
  const ahead = (p: V, back = 8) => { const l = track.locateOn(0, p[0], p[1], p[2]); return v3(track.pointAt(0, l.s - back, 0)); };
  /** Turn of a child frame at local x that faces approaching drivers, angled toward the road. */
  const turn = (f: F, px: number) => { const p = at(f, px + 1, 0, 0), q = at(f, px - 1, 0, 0), c = ahead(at(f, px, 0, 0), 20); return Math.hypot(p[0] - c[0], p[2] - c[2]) < Math.hypot(q[0] - c[0], q[2] - c[2]) ? 0.9 : -0.9; };
  const watch = (p: V, style?: string) => { const c = ahead(p); person(site, p, [c[0] - p[0], c[2] - p[2]], pick(['watch', 'cheer', 'clap', 'photo', 'watch', 'phone'], R()), undefined, style); tally(x, 'smithPeople'); };
  let k = 0;
  const bay = (f: F, table?: number, menu?: number, who?: number) => {
    k++;
    const ok = (px: number, z: number, r: number) => gap(at(f, px, 0, z)) > r;
    if (table !== undefined && ok(table, -1.2, 0.9)) { dining(g, child(f, table, 0, -1.2, 0), k, site, R); tally(x, 'smithTables'); }
    if (menu !== undefined && ok(menu, -0.8, 0.6)) { menuStand(g, child(f, menu, 0, -0.8, turn(f, menu)), k); tally(x, 'menuStands'); }
    if (who !== undefined && ok(who, -0.6, 0.5)) { watch(at(f, who, 0, -0.6)); if (k % 3 && (menu === undefined || Math.abs(menu - who) > 1.2)) watch(at(f, who + 0.65, 0, -0.75)); }
  };
  g.cover = 0.5; g.fill = 0.9;
  if (index) {
    if (heroes.has(NORTH_ID)) {
      const f = rowFrame([-975.7, 74.8], [-918.7, 107.1], (index.resolved('w172769614')?.groundY ?? 4) + 0.12);
      for (const [s0, t, m, w] of NORTH) bay(child(f, s0, 0, 0, 0), t, m, w);
    }
    if (heroes.has(SOUTH_ID)) {
      const f = rowFrame([-923.9, 117.1], [-983.0, 83.8], (index.resolved('w172769408')?.groundY ?? 4) + 0.12);
      SOUTH.forEach((s0, i) => bay(child(f, s0, 0, 0, 0), 1.9, i % 2 ? undefined : 4.0, i % 2 ? 4.0 : undefined));
    }
    const mid = track.pointAt(0, 745, 0);
    for (const fr of index.frontagesNear(mid.x, mid.z, 75)) {
      if (fr.street !== 'Smith Street' || fr.recess < 2 || fr.width < 4 || heroes.has(fr.buildingId) || gone.has(fr.buildingId)) continue;
      const l = track.locateOn(0, fr.center[0], fr.floorY, fr.center[2]);
      if (l.s < 704 || l.s > 800 || gap([fr.center[0], 0, fr.center[2]]) > 4) continue;
      const f = frame([fr.center[0], fr.floorY, fr.center[2]], Math.atan2(fr.normal[0], fr.normal[1])), hw = fr.width / 2;
      // Which way local x runs against the frontage's own axis, and where the city kit left its props.
      const a = at(f, 1, 0, 0), dir = (a[0] - f.x) * fr.t[0] + (a[2] - f.z) * fr.t[1] > 0 ? 1 : -1;
      const on = hash(fr.seed, 74) < (fr.name ? 0.9 : 0.82), y = hash(fr.seed, 302), bins = on && hash(fr.seed, 301) < 0.18;
      const near = (hash(fr.seed, 303) < 0.5 ? -1 : 1) * dir; // side of the bins; other props take the far side
      const clutter = on && y < 0.25;
      if (on && y < 0.04) continue;
      if (clutter) { if (bins) bay(f, undefined, undefined, 0); else bay(f, near * (hw - 1.9)); }
      else bay(f, -near * (hw - 1.8), bins || k % 2 ? undefined : near * (hw - 1.0), bins || k % 2 ? near * (hw - 1.9) - 0.3 : undefined);
      if (on && hash(fr.seed, 5) >= 0.65) hangSign(g, f, near * (hw - 0.7), 2.75, Math.min(0.5, gap(at(f, near * (hw - 0.7), 0, 0)) - 0.15), k);
    }
  }

  // Food carts and parasols on the open ground around the Trengganu junction and the square.
  g.cover = 0; g.fill = 0.6;
  const mine: [number, number, number][] = [];
  const edge = (s: number, side: number, e: number) => v3(track.pointAt(0, s, side * (track.sampleAt(0, s).halfWidth + e)));
  const open = (p: V, r: number) => gap(p) > Math.min(r, 7) && !site.occupied(p[0], p[2]) && !site.tree?.(p[0], p[2]) && (site.free?.(p[0], p[1], p[2], r * 0.7) ?? true)
    && !mine.some(([a, b, c]) => Math.hypot(a - p[0], b - p[2]) < c + r);
  const seat = (p: V): V => [p[0], site.ground(p[0], p[2], p[1]), p[2]];
  const spot = (s: number, side: number, es: number[], r: number): F | null => {
    for (const d of [0, 2, -2, 4]) for (const e of es) {
      const p = edge(s + d, side, e);
      if (!open(p, r)) continue;
      const c = v3(track.pointAt(0, s + d, 0)), f = frame(seat(p), Math.atan2(c[0] - p[0], c[2] - p[2]) - side * 0.35);
      if ([[-1.4, -1.2], [1.4, -1.2], [-1.4, 1], [1.4, 1]].some(([u, v]) => { const q = at(f, u, 0, v); return site.occupied(q[0], q[2]); })) continue;
      mine.push([p[0], p[2], r]);
      return f;
    }
    return null;
  };
  const CARTS: [number, number][] = [[797, -1], [806, 1], [812, 1], [818, 1], [824, 1], [830, 1], [820, -1], [838, -1], [848, -1], [856, 1], [862, 1], [868, 1], [866, -1]];
  CARTS.forEach(([s, side], i) => {
    const f = spot(s, side, [3.0, 3.6, 4.6], 1.8);
    if (!f) return;
    if (i % 3 === 2) parasolStall(g, f, i, rich); else stall(g, f, i + 1, rich);
    tally(x, 'foodCarts');
    person(site, at(f, 0.4, 0, -1.0), [f.s, f.c], 'work', undefined, 'hawker');
    person(site, at(f, -0.6 + R() * 0.8, 0, 1.5), [-f.s, -f.c], i % 2 ? 'queue' : 'browse');
    if (rich || i % 3 === 0) x.lights.push({ position: pos(at(f, 0, 2.4, 1.2)), preset: 'shop', intensity: 12, range: 11 });
    if (i % 3 === 1) x.fixtures.push({ position: at(f, 0, 4, 1.5), target: at(f, 0, 0, 2.5), lux: 0.4, range: 12, color: 0xffe0c0 });
  });
  for (const [s, side] of [[809, 1], [821, 1], [859, 1], [872, 1], [870, -1]]) {
    const f = spot(s, side, [7, 8], 1.4);
    if (f) { dining(g, f, k++, site, R); tally(x, 'smithTables'); }
  }

  for (const [a, b, side] of [[800, 834, 1], [812, 856, -1], [852, 874, 1], [862, 874, -1], [903, 945, -1], [903, 925, 1]]) {
    for (let s = a + R() * 2; s < b;) {
      const n = 3 + Math.floor(R() * 6);
      for (let j = 0; j < n && s < b; j++, s += 0.8 + R() * 0.4) {
        const p = edge(s, side, 1.4 + R() * 0.3);
        if (!open(p, 0.35) || gap(p) < 1.2) continue;
        const c = v3(track.pointAt(0, s - 6, 0));
        fans.push({ pos: pos(seat(p)), heading: Math.atan2(p[0] - c[0], p[2] - c[2]) + (R() - 0.5) * 0.5, pose: pick(['cheer', 'clap', 'watch', 'cheer', 'photo', 'watch'], R()) });
      }
      s += 3 + R() * 6;
    }
  }
  tally(x, 'smithFans', fans.length);
  g.fill = 0;
  return fans;
}
