import * as THREE from 'three';
import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';
import { BRIDGES, DECK_DEPTH, MID, TOP, TOWERS, tp, type P2, type Tower } from './layout';
import { M } from './palette';
import { along, blk, cube, deck, field, flat, front, panel, quadUV, sweepAlong } from './shapes';
import { roofBeds, HUMPS, LEDGE, PIPES, BEACH, bridgeTheme, COTTAGE, GYM, isleEdge, LOUNGE, LOUNGE_BEDS, LOUNGERS, LOUNGES, MOUND, moundH, NET, ROCKS, roofSide, roofV, SPAN_W, spanAt, spanRot, STONES, STRIP_LOUNGERS, Theme, ROOF_THEME } from './skygarden';

/** Railing along a→c with its outside on the right. */
function railing(b: MeshBuilder, a: Vec2, c: Vec2, y: number, h: number) { railRun(b, [a, c], y, h); }
/** Railing along a polyline. */
function railRun(b: MeshBuilder, e: readonly Vec2[], y: number, h: number) {
  sweepAlong(b, M.bridgeRail, e, y, [[0, 0], [0, 0.3], [0.35, 0.3], [0.35, 0]]);
  sweepAlong(b, M.strip, e, y, [[0.0, 0.3], [0.0, 0.45], [0.3, 0.45]]);
  if (b.lod === 2) return;
  if (b.lod === 1) { sweepAlong(b, M.railFar, e, y, [[0.15, 0.42], [0.15, 0.85], [0.25, 0.85], [0.25, 0.42]]); return; }
  sweepAlong(b, M.bridgeRail, e, y, [[0.25, h - 0.08], [0.15, h - 0.08], [0.15, h], [0.25, h], [0.25, h - 0.08]]);
  for (let k = 1; k < e.length; k++) along(b, e[k - 1], e[k], (l) => {
    front(b, M.bars, 0, l, y + 0.42, y + h - 0.08, -0.2, 0, l, 0, h - 0.5);
    const n = Math.max(1, Math.round(l / 2.4));
    for (let i = k > 1 ? 1 : 0; i <= n; i++) blk(b, M.bridgeRail, (i / n) * l, y + 0.3, -0.2, 0.08, h - 0.3, 0.08, 'bt');
  });
}
/** Every other point of a curve at a distance. */
const coarse = (e: P2[], step: number) => (step === 1 || e.length < 13 ? e : e.filter((_, i) => i % step === 0));

/** Smooth curve through control points. */
function curve(pts: P2[], n: number): P2[] {
  const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return c.getSpacedPoints(n).map((p): P2 => [p.x, p.y]);
}

/** Moulded shell swept across z along a side profile, with rounded edges. */
function shell(b: MeshBuilder, s: Surf, prof: P2[], w: (t: number) => number, th: number, n = 14) {
  const P = curve(prof, n);
  const at = (u: number, off: number, v: number): Vec3 => {
    const i = Math.round(u * n), a = P[Math.max(0, i - 1)], c = P[Math.min(n, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const e = (v - 0.5) * 2, lip = 0.05 * e * e * e * e;
    const o = off + lip;
    return [P[i][0] - ((c[1] - a[1]) / l) * o, P[i][1] + ((c[0] - a[0]) / l) * o, e * w(u) * 0.5];
  };
  b.grid(s, n, 4, (u, v) => at(u, 0, v), { flip: true });
  b.grid(s, n, 2, (u, v) => at(u, -th, v));
  for (const v of [0, 1]) b.grid(s, n, 1, (u, k) => at(u, -th * k, v));
}

/** Curved lounger with its foot at -x. */
function lounger(b: MeshBuilder, s: Surf = M.lounger) {
  if (b.lod > 0) { cube(b, s, -0.9, 0.25, -0.32, 0.3, 0.4, 0.32, 'b'); b.beam(s, [0.3, 0.35, 0], [0.9, 0.95, 0], 0.64, 0.1); return; }
  shell(b, s, [[-1.0, 0.02], [-0.95, 0.3], [-0.7, 0.5], [-0.35, 0.5], [0.05, 0.36], [0.4, 0.42], [0.7, 0.75], [1.0, 1.0]], (t) => 0.62 + 0.08 * Math.sin(t * 3), 0.07);
  b.strut(M.steel, [0.45, 0.36, 0], [0.6, 0, 0], 0.04, 5);
  b.cylinder(M.steel, 0.6, 0, 0, 0.16, 0.03, 8);
}
function sideTable(b: MeshBuilder) {
  b.lathe(M.lounger, [[0.16, 0], [0.24, 0.08], [0.22, 0.2], [0.13, 0.3], [0.22, 0.42], [0.25, 0.52], [0.18, 0.6], [0.01, 0.62]], 0, 0, 0, 12);
}
function bench(b: MeshBuilder, s: Surf = M.lounger) {
  blk(b, s, 0, 0.4, 0, 1.8, 0.08, 0.55, '');
  blk(b, s, 0, 0.6, -0.28, 1.8, 0.35, 0.06, '');
  for (const x of [-0.75, 0.75]) blk(b, s, x, 0, 0, 0.08, 0.65, 0.5);
}
const onSpan = (b: MeshBuilder, i: number, x: number, v: number, y: number, turn: number, fn: () => void) => { const p = spanAt(i, x, v); b.at(p[0], y, p[1], spanRot(i, x, v) + turn, fn); };
/** Run fn on the open roof with +z pointing away from the crown. */
const onRoof = (b: MeshBuilder, t: Tower, u: number, d: number, fn: () => void, lift = 0) => { const p = tp(t, u, roofV(t, d)); b.at(p[0], TOP + lift, p[1], t.rot + (roofSide(t) > 0 ? 0 : Math.PI), fn); };

/** Deck between the gables with UVs that follow the skew. */
function spanDeck(b: MeshBuilder, s: Surf, i: number, y: number, planar?: (p: Vec2) => P2, down = false) {
  const span = BRIDGES[i].span, n = b.lod === 0 ? 12 : b.lod === 1 ? 4 : 2, m = b.lod === 0 && !down ? 3 : 1;
  const V = (x: number, v: number): Vec3 => { const p = spanAt(i, x, v); return [p[0], y, p[1]]; };
  for (let a = 0; a < n; a++) for (let c = 0; c < m; c++) {
    const q: P2[] = [[(span * a) / n, (SPAN_W * c) / m], [(span * (a + 1)) / n, (SPAN_W * c) / m], [(span * (a + 1)) / n, (SPAN_W * (c + 1)) / m], [(span * a) / n, (SPAN_W * (c + 1)) / m]];
    quadUV(b, s, q.map(([x, v]) => V(x, v)), [0, down ? -1 : 1, 0], planar ? q.map(([x, v]) => planar(spanAt(i, x, v))) : q);
  }
}

function lounge(b: MeshBuilder, k: number) {
  if (b.lod > 0) { for (let i = 0; i < 3; i++) b.at(0, 0, 0, i * 2.1, () => blk(b, M.lounger, 1.4, 0, 0, 0.8, 0.6, 1.2)); return; }
  for (let i = 0; i < 2; i++) b.at(0, 0, 0, i * 2.3 + k, () => b.at(1.3, 0, 0, 0, () => {
    shell(b, M.lounger, [[-0.45, 0.02], [-0.5, 0.3], [-0.35, 0.45], [0.1, 0.4], [0.3, 0.6], [0.42, 1.05]], (t) => 1.3 - 0.35 * t * t, 0.22, 10);
    for (const z of [-0.55, 0.55]) b.ellipsoid(M.lounger, [0, 0.3, z], [0.42, 0.32, 0.14], 8, 5);
  }));
  // Low cloud-shaped table.
  b.at(0, 0, 0, 4.4 + k, () => {
    for (const [x, z, r] of [[1.3, 0, 0.42], [1.45, 0.45, 0.32], [1.2, -0.45, 0.34]]) b.ellipsoid(M.lounger, [x, 0.24, z], [r, 0.26, r], 10, 6);
  });
  b.lathe(M.red, [[0.2, 0], [0.3, 0.12], [0.31, 0.3], [0.24, 0.42], [0.01, 0.44]], 0, 0, 0, 12);
}

const DODECA = (() => {
  const g = new THREE.DodecahedronGeometry(1), p = g.getAttribute('position'), faces: Vec3[][] = [];
  // Three triangles per pentagon.
  for (let i = 0; i < p.count; i += 9) {
    const ring: Vec3[] = [];
    for (let j = 0; j < 9; j++) {
      const v: Vec3 = [p.getX(i + j), p.getY(i + j), p.getZ(i + j)];
      if (!ring.some((q) => Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2]) < 1e-3)) ring.push(v);
    }
    const c = ring.reduce((s, v) => s.add(new THREE.Vector3(...v)), new THREE.Vector3()).normalize();
    const e1 = new THREE.Vector3(...ring[0]).sub(c.clone().multiplyScalar(c.dot(new THREE.Vector3(...ring[0])))).normalize(), e2 = c.clone().cross(e1);
    const ang = (v: Vec3) => { const q = new THREE.Vector3(...v); return Math.atan2(q.dot(e2), q.dot(e1)); };
    faces.push(ring.sort((a, d) => ang(a) - ang(d)));
  }
  return faces;
})();

/** Faceted climbing boulder with holds. */
function rock(b: MeshBuilder, r: number, tone: number, k: number) {
  const body = [M.rockDark, M.rockBlue, M.stone][tone], accent = [M.rockBlue, M.rockDark, M.rockPink][tone];
  DODECA.forEach((f, i) => {
    const P = f.map((v): Vec3 => [v[0] * r, v[1] * r, v[2] * r]);
    b.poly((i * 5 + k) % 6 === 0 ? accent : body, P);
    if (b.lod > 0) return;
    const mid = (a: number) => P.reduce((s, v) => s + v[a], 0) / 5, c: Vec3 = [mid(0), mid(1), mid(2)];
    if (c[1] < -0.5 * r) return;
    for (let j = 0; j < 2; j++) {
      const v = P[(i + j * 2 + k) % 5], m = 0.3 + 0.25 * ((i + j) % 2);
      blk(b, M.rockHold, c[0] + (v[0] - c[0]) * m, c[1] + (v[1] - c[1]) * m - 0.04, c[2] + (v[2] - c[2]) * m, 0.09, 0.08, 0.09, '');
    }
  });
}

function gym(b: MeshBuilder, k: number) {
  b.cylinder(M.steel, 0, 0, 0, 0.07, 1.9, 6);
  b.cylinder(M.lounger, 0, 1.9, 0, 0.2, 0.1, 8);
  for (const s of [-1, 1]) {
    if (k % 2) { b.beam(M.gym, [0, 0.5, 0], [s * 0.8, 0.5, 0], 0.08); b.cylinder(M.gym, s * 0.8, 0.5, 0, 0.2, 0.06, 8); }
    else { b.beam(M.gym, [0, 1.5, 0], [s * 0.6, 0.4, 0], 0.07); blk(b, M.gym, s * 0.6, 0.35, 0, 0.3, 0.06, 0.5, ''); }
  }
}

function spaceNet(b: MeshBuilder) {
  const apex: Vec3 = [0, 4.2, 0], N = 6, R = 3.4;
  b.cylinder(M.steel, 0, 0, 0, 0.1, 4.4, 6);
  const P = (k: number, f: number): Vec3 => { const a = (k / N) * Math.PI * 2; return [Math.cos(a) * R * f, 0.3 + 3.9 * (1 - f), Math.sin(a) * R * f]; };
  for (let k = 0; k < N; k++) {
    b.strut(M.steel, apex, P(k, 1), 0.04, 4);
    b.strut(M.steel, P(k, 1), [P(k, 1)[0], 0, P(k, 1)[2]], 0.07, 5);
    for (const f of [0.25, 0.45, 0.65, 0.85, 1]) b.strut(M.post, P(k, f), P(k + 1, f), 0.02, 3);
    b.strut(M.post, P(k, 1), P(k + 1, 0.45), 0.02, 3);
    b.strut(M.post, P(k + 1, 1), P(k, 0.45), 0.02, 3);
  }
}

function roofGarden(b: MeshBuilder, t: Tower) {
  const th = ROOF_THEME[t.i], near = b.lod === 0;
  if (th === Theme.Mound) {
    b.at(t.x, TOP, t.z, t.rot, () => field(b, M.lawn, near ? 20 : 6, near ? 8 : 3, (u, v) => { const x = MOUND.u + (u * 2 - 1) * MOUND.ru, d = MOUND.d + (v * 2 - 1) * MOUND.rd; return [x, moundH(x, d) - 0.04, roofV(t, d)]; }));
    if (near) {
      STONES.forEach(([u, d]) => onRoof(b, t, u, d, () => b.lathe(M.stone, [[0.2, -0.3], [0.45, 0.1], [0.62, 0.3], [0.64, 0.42], [0.58, 0.46], [0.01, 0.46]], 0, 0, 0, 14), moundH(u, d) - 0.05));
      // Broad seat on the crest.
      onRoof(b, t, MOUND.u, MOUND.d - 0.6, () => {
        b.lathe(M.stone, [[0.6, -0.3], [1.0, 0.2], [1.5, 0.4], [1.55, 0.55], [0.01, 0.58]], 0, 0, 0, 18);
        b.lathe(M.stone, [[0.5, 0.5], [0.9, 0.8], [1.0, 0.95], [0.01, 1.0]], 0.3, 0, 0, 14);
      }, moundH(MOUND.u, MOUND.d - 0.6) - 0.1);
    }
  } else if (th === Theme.Meadow) {
    onRoof(b, t, COTTAGE[0], COTTAGE[1], () => {
      for (const x of [-2.6, 0, 2.6]) for (const z of [-2, 2]) blk(b, M.steel, x, 0, z, 0.14, 2.8, 0.14, 'bt');
      blk(b, M.timberDark, 0, 0, -2, 5.2, 2.8, 0.12);
      blk(b, M.timberDark, -2.6, 0, -0.5, 0.12, 2.8, 3);
      blk(b, M.steel, 0, 2.8, 0, 5.8, 0.22, 4.6, '');
      if (near) {
        for (let x = -2.5; x < 2.5; x += 0.25) cube(b, M.timber, x, 0.05, -1.94, x + 0.16, 2.75, -1.88, 'kbt');
        flat(b, M.clear, -2.7, 2.7, -2.1, 2.1, 3.04);
        blk(b, M.timber, 0, 0, -1.5, 4.6, 0.45, 0.6); blk(b, M.timber, -2.1, 0, 0, 0.6, 0.45, 2.4);
        b.cylinder(M.timber, 0.4, 0, 0, 0.5, 0.7, 10);
      }
    });
    if (near) for (const [u, d] of [[-9, 6.5], [-3, 7.2], [4.5, 6.8]]) onRoof(b, t, u, d, () => b.ellipsoid(M.lounger, [0, 0.3, 0], [0.8, 0.38, 0.6], 10, 6));
  } else if (th === Theme.Play) {
    ROCKS.forEach(([u, d, h, r, tone], k) => onRoof(b, t, u, d, () => {
      b.at(0, h, 0, k * 0.9, () => rock(b, r, tone, k));
    }));
  } else if (th === Theme.Strip && near) {
    STRIP_LOUNGERS.forEach((u, k) => onRoof(b, t, u, 4.6, () => {
      b.at(0, 0, 0, -Math.PI / 2, () => lounger(b, k % 2 ? M.loungerGrey : M.lounger));
      if (k % 2 === 0) b.at(-1.2, 0, 0.5, 0, () => sideTable(b));
    }));
  } else if (t.i === 6 && near) {
    for (const u of [-9, -3, 3, 9]) onRoof(b, t, u, 2.6, () => bench(b, M.timber));
  } else if (t.i === 4 && near) {
    for (const u of [-10, 0, 10]) onRoof(b, t, u, 3.2, () => bench(b, M.timber));
  }
}

/** Arched blue hump with grey flanks and a crawl tunnel. */
function hump(b: MeshBuilder, len: number) {
  const near = b.lod === 0, n = near ? 16 : 6, w = 1.3, H = 1.15;
  const X = (u: number) => (u - 0.5) * len, Y = (u: number) => H * Math.sin(u * Math.PI) ** 1.3;
  field(b, M.playPad, n, near ? 4 : 1, (u, v) => [X(u), Y(u) + 0.03 - 0.08 * (v * 2 - 1) ** 4 * Math.sin(u * Math.PI), (v * 2 - 1) * w]);
  for (const s of [-1, 1]) {
    const z = s * w;
    for (let i = 0; i < n; i++) {
      const a = i / n, c = (i + 1) / n;
      quadUV(b, M.concrete, [[X(a), 0, z], [X(c), 0, z], [X(c), Y(c), z], [X(a), Y(a), z]], [0, 0, s], [[X(a), 0], [X(c), 0], [X(c), Y(c)], [X(a), Y(a)]]);
    }
    if (!near) continue;
    const arch = (r: number, d: number): Vec3[] => Array.from({ length: 11 }, (_, i) => { const t = (i / 10) * Math.PI; return [Math.cos(t) * r * s, 0.02 + Math.sin(t) * r * 1.1, z + s * d]; });
    b.poly(M.slab, arch(0.78, 0.02));
    b.poly(M.tunnel, arch(0.66, 0.04));
  }
}

const PIPE_TONES = [M.pipeRed, M.pipeBlue, M.pipeGreen, M.pipeYellow];
const PIPE_SHAPES: P2[][] = [
  [[-0.7, -0.2], [-0.6, 0.6], [-0.3, 1.0], [0.1, 0.8], [0.3, 0.4], [0.7, 0.5], [0.9, -0.2]],
  [[0, -0.2], [0.1, 0.7], [-0.15, 1.1], [0.1, 1.4], [0.45, 1.3]],
  [[-0.9, -0.2], [-0.8, 0.7], [-0.5, 0.9], [-0.2, 0.3], [0.2, 0.3], [0.5, 0.9], [0.8, 0.7], [0.9, -0.2]],
  [[-0.6, -0.2], [-0.5, 0.5], [0, 0.7], [0.5, 0.5], [0.6, -0.2]],
];
function playPipe(b: MeshBuilder, k: number) {
  const s = PIPE_TONES[k % 4], prof = PIPE_SHAPES[(k + (k >> 2)) % 4];
  b.tube(s, curve(prof, 20).map(([x, y]): Vec3 => [x, y, 0.15 * Math.sin(x * 3)]), 0.09, { radial: 8, caps: true });
}

function crater(b: MeshBuilder, i: number, y: number) {
  const near = b.lod === 0;
  // Grassy hummocks around the hollow.
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + 0.3, cx = 16 + Math.cos(a) * 8.6, cv = 11 + Math.sin(a) * 3.5, p = spanAt(i, cx, cv);
    const r = 1.5 + (k % 3) * 0.4;
    b.ellipsoid(M.lawn, [p[0], y - 0.35, p[1]], [r * 1.3, 0.8 + (k % 2) * 0.2, r], near ? 14 : 6, near ? 8 : 4);
  }
  for (const [x, v, turn, len] of HUMPS) onSpan(b, i, x, v, y, turn, () => hump(b, len));
  if (near) PIPES.forEach(([x, v, turn], k) => onSpan(b, i, x, v, y, turn, () => playPipe(b, k)));
}

/** Two ledges with a sunken planter between them. */
function doubleLedge(b: MeshBuilder, e: P2[], y: number) {
  const { outer, inner, kerb, bed, top, wall } = LEDGE;
  sweepAlong(b, M.concrete, e, y, [[0.35, top], [outer, top], [outer, bed]]);
  sweepAlong(b, M.bed, e, y, [[outer, bed], [inner, bed]]);
  sweepAlong(b, M.ledgeKerb, e, y, [[inner, bed], [inner, wall], [kerb, wall], [kerb, 0]]);
}

function spanGarden(b: MeshBuilder, i: number, y: number) {
  const span = BRIDGES[i].span, near = b.lod === 0;
  if (y === MID) {
    for (const e of BRIDGES[i].curves) doubleLedge(b, coarse(e, near ? 1 : 6), y);
    if (i === BEACH) crater(b, i, y);
    if (!near) return;
    if (i === LOUNGE) {
      onSpan(b, i, NET[0], NET[1], y, 0, () => spaceNet(b));
      GYM.forEach(([x, v], k) => onSpan(b, i, x, v, y, k, () => gym(b, k)));
    } else if (i !== BEACH && span > 12) onSpan(b, i, span / 2, 10, y, 0, () => bench(b));
    return;
  }
  if (i === BEACH) LOUNGERS.forEach((x, k) => {
    const v = isleEdge(x) + 0.9, p = spanAt(i, x, v), q = spanAt(i, x, v + 1);
    b.at(p[0], y, p[1], Math.atan2(-(q[1] - p[1]), q[0] - p[0]), () => {
      lounger(b, k === 3 ? M.loungerGrey : M.lounger);
      if (near && k % 2 === 0) b.at(-0.5, 0, 1.05, 0, () => sideTable(b));
    });
  });
  for (const [x, v, r] of roofBeds(i)) { const p = spanAt(i, x, v); b.cylinder(M.bed, p[0], y, p[1], r, 0.15, near ? 16 : 8); }
  if (i === LOUNGE) {
    LOUNGES.forEach(([x, v], k) => onSpan(b, i, x, v, y, k, () => lounge(b, k)));
    for (const [x, v, r] of LOUNGE_BEDS) { const p = spanAt(i, x, v); b.cylinder(M.bed, p[0], y, p[1], r, 0.12, near ? 16 : 8); }
  }
}

export function buildBridges(b: MeshBuilder) {
  const lod = b.lod;
  BRIDGES.forEach((br, i) => {
    const dx = br.b[0] - br.a[0], dz = br.b[1] - br.a[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    const uv = (p: Vec2): P2 => { const x = p[0] - br.a[0], z = p[1] - br.a[1]; return [x * ux + z * uz, -x * uz + z * ux]; };
    const linked = br.edges.length === 2;
    for (const y of [MID, TOP]) {
      const s = y === TOP ? M.garden : M.gardenMid;
      const th = bridgeTheme(i, y === TOP), plan = (p: Vec2): P2 => [uv(p)[0], uv(p)[1] + 11];
      const slab = (m: Surf, at: number, f: (p: Vec2) => P2, down = false) => {
        if (!linked) { deck(b, m, br.ring, at, f, down); return; }
        spanDeck(b, m, i, at, f, down);
        // Strips tucked into both towers.
        const r = br.ring, n = br.curves[0].length;
        deck(b, m, [r[0], r[1], r[2], r[r.length - 1]], at, f, down);
        deck(b, m, [r[n + 1], r[n + 2], r[n + 3], r[n + 4]], at, f, down);
      };
      b.shade({ phase: th }, () => { if (linked && (th || y === MID)) spanDeck(b, s, i, y, y === TOP && th === Theme.Paving ? uv : undefined); else slab(s, y, plan); });
      // The trusses are encased, leaving a plain soffit.
      slab(M.bridgeSoffit, y - DECK_DEPTH, uv, true);
      for (const full of br.curves) {
        const e = coarse(full, [1, 3, 6][lod]);
        let u = 0;
        for (let k = 1; k < e.length; k++) {
          panel(b, M.fascia, e[k - 1], e[k], y - DECK_DEPTH, y, u, 0);
          u += Math.hypot(e[k][0] - e[k - 1][0], e[k][1] - e[k - 1][1]);
        }
        // Projecting coping and a shallow lower lip.
        if (lod < 2) {
          sweepAlong(b, M.coping, e, y, [[0.1, -0.4], [-0.22, -0.4], [-0.22, 0], [0, 0]]);
          sweepAlong(b, M.rib, e, y - DECK_DEPTH, [[0.1, 0], [-0.12, 0], [-0.12, 0.3], [0.1, 0.3]]);
        }
        railRun(b, e, y, y === TOP ? 1.7 : 1.4);
      }
      if (lod < 2 && linked && br.span > 12) spanGarden(b, i, y);
    }
  });
  for (const t of TOWERS) {
    const h = t.L / 2, w = t.W / 2;
    if (t.c1 < w - 0.1) railing(b, tp(t, -h, w), tp(t, h, w), TOP, 1.7);
    if (t.c0 > -w + 0.1) railing(b, tp(t, h, -w), tp(t, -h, -w), TOP, 1.7);
    if (lod < 2) roofGarden(b, t);
  }
}
