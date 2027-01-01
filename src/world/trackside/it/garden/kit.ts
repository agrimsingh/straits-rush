// Built pieces of the garden edge: boulders, bollards, totems, rails, walls and benches.
import * as THREE from 'three';
import { add, cross, dirOf, Geo, GLOW, lift, mix, mul, norm, pbr, PLAIN, Rng, SCAN, SIGN, sub, UP, type V } from './geo';

export const WARM: V = [1.12, 0.98, 0.74];
export const LEAFY: V = [1.25, 0.97, 0.62];
export const M = {
  timber: pbr('timber-grain'), boards: pbr('timber'), stone: pbr('stone'), granite: pbr('granite-grain'), cast: pbr('cast-stone'),
  concrete: pbr('concrete'), board: pbr('concrete-board'), kerb: pbr('kerb'), steel: pbr('steel-dark'), brushed: pbr('steel-brushed'),
  paint: pbr('painted-metal'), soil: pbr('soil'), gravel: pbr('gravel'), leaf: pbr('foliage'), brick: pbr('brick'), lime: pbr('limestone'),
};
export const IRON: V = [0.05, 0.052, 0.055];

// ---------------------------------------------------------------- signs
type Rect = [number, number, number, number];
const SW = 1024, SH = 1024;
const CELLS: Record<string, [number, number, number, number]> = {
  info: [0, 0, 112, 640], way0: [112, 0, 456, 160], way1: [568, 0, 456, 160], way2: [112, 160, 456, 160], way3: [568, 160, 456, 160],
  way4: [112, 320, 456, 160], way5: [568, 320, 456, 160], way6: [112, 480, 456, 160], way7: [568, 480, 456, 160],
  name0: [0, 640, 512, 128], name1: [512, 640, 512, 128], name2: [0, 768, 512, 128], name3: [512, 768, 512, 128],
  map: [0, 896, 256, 128], exit: [256, 896, 256, 128], race0: [512, 896, 256, 128], race1: [768, 896, 256, 128],
};
export const cell = (k: string): Rect => { const [x, y, w, h] = CELLS[k]; return [(x + 2) / SW, 1 - (y + h - 2) / SH, (x + w - 2) / SW, 1 - (y + 2) / SH]; };

export function signTexture() {
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#15141a'; g.fillRect(0, 0, SW, SH);
  const text = (s: string, x: number, y: number, px: number, col = '#f4f4f0', w = 500) => { g.fillStyle = col; g.font = `${w} ${px}px Helvetica, Arial, sans-serif`; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const arrow = (x: number, y: number, r: number, a: number) => {
    g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = '#f4f4f0'; g.lineWidth = r * 0.28; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(r * 0.2, -r * 0.8); g.lineTo(r, 0); g.lineTo(r * 0.2, r * 0.8); g.stroke(); g.restore();
  };
  g.textAlign = 'center';
  g.strokeStyle = '#ff4a3a'; g.lineWidth = 8; g.beginPath(); g.arc(56, 52, 16, 0, 6.3); g.stroke();
  'INFORMATION'.split('').forEach((ch, i) => text(ch, 56, 112 + i * 48, 50, '#ffffff', 700));
  g.textAlign = 'left';
  const ways = [['Cloud Forest', 'Flower Dome', 0], ['Supertree Grove', 'Visitor Centre', -1.57], ["Children's Garden", 'Lily Pond', 3.14], ['Heritage Gardens', 'Malay Garden', 0],
    ['Chinese Garden', 'Indian Garden', -1.57], ['Silver Garden', 'Dragonfly Lake', 3.14], ['Main Entrance', 'Car Park', -1.57], ['Toilets', 'Dining', 0]] as const;
  ways.forEach(([a, b, r], i) => {
    const [x, y, w, h] = CELLS['way' + i];
    g.fillStyle = '#1f2a48'; g.fillRect(x, y, w, h); g.fillStyle = '#14161c'; g.fillRect(x, y + h / 2 - 2, w, 4);
    text(a, x + 22, y + 42, 40); text(b, x + 22, y + 120, 40); arrow(x + w - 44, y + 42, 17, r); arrow(x + w - 44, y + 120, 17, r === 0 ? -1.57 : 0);
  });
  const names = [['Lakeside Promenade', 'Bay South Garden'], ['Golden Garden', 'World of Plants'], ['Heritage Gardens', 'Bay South Garden'], ['Silver Garden', 'World of Plants']];
  names.forEach(([a, b], i) => {
    const [x, y, w, h] = CELLS['name' + i];
    g.fillStyle = '#241a2a'; g.fillRect(x, y, w, h); g.fillStyle = ['#5aa0c8', '#d8a83a', '#b05aa8', '#b8c4c8'][i]; g.fillRect(x + 18, y + 22, 10, h - 44);
    text(a, x + 48, y + 50, 44, '#ffffff', 600); text(b, x + 50, y + 96, 26, '#c8c0cc');
  });
  { const [x, y, w, h] = CELLS.map; g.fillStyle = '#4a5e48'; g.fillRect(x, y, w, h); g.fillStyle = '#4e6272'; g.beginPath(); g.ellipse(x + 60, y + 90, 70, 30, 0.3, 0, 6.3); g.fill();
    g.strokeStyle = '#e8e2cc'; g.lineWidth = 7; g.beginPath(); g.moveTo(x, y + 40); g.bezierCurveTo(x + 80, y + 10, x + 140, y + 120, x + w, y + 60); g.stroke();
    g.fillStyle = '#7a6a78'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(x + 120 + i * 18, y + 30 + (i % 2) * 16, 8, 0, 6.3); g.fill(); } }
  { const [x, y, w, h] = CELLS.exit; g.fillStyle = '#1c1c22'; g.fillRect(x, y, w, h); text('Exit', x + 24, y + 64, 54, '#fff', 600); arrow(x + 200, y + 64, 24, 0); }
  g.textAlign = 'center';
  { const [x, y, w, h] = CELLS.race0; g.fillStyle = '#1d4f3a'; g.fillRect(x, y, w, h); g.fillStyle = '#e8c25a'; g.fillRect(x, y + 104, w, 10); text('GARDEN RUSH', x + w / 2, y + 56, 34, '#f4f1ea', 700); }
  { const [x, y, w, h] = CELLS.race1; g.fillStyle = '#e6e2d8'; g.fillRect(x, y, w, h); g.fillStyle = '#b3261e'; g.fillRect(x, y + 104, w, 10); text('CANOPY CUP', x + w / 2, y + 56, 34, '#1d4f3a', 700); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Local frame: x to the viewer's right, y up, z toward the viewer. */
export function frame(o: V, face: V) {
  const f = norm([face[0], 0, face[2]]), r: V = [f[2], 0, -f[0]];
  return { f, r, at: (x: number, y: number, z: number): V => [o[0] + r[0] * x + f[0] * z, o[1] + y, o[2] + r[2] * x + f[2] * z] };
}
type Fr = ReturnType<typeof frame>;
const sign = (g: Geo, F: Fr, k: string, x0: number, y0: number, x1: number, y1: number, z: number, gain = 1) => {
  g.use(SIGN, [gain, gain, gain]).panel(F.at(x0, y0, z), F.at(x1, y0, z), F.at(x1, y1, z), F.at(x0, y1, z), cell(k));
};
const slab = (g: Geo, F: Fr, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, ch = 0.015) =>
  g.beam(F.at(x0, (y0 + y1) / 2, (z0 + z1) / 2), F.at(x1, (y0 + y1) / 2, (z0 + z1) / 2), z1 - z0, y1 - y0, { ch, seg: 3, skip: 0 });

// ---------------------------------------------------------------- rock
/** Angular boulder: a squashed lump clipped by random fracture planes. */
export function boulder(g: Geo, R: Rng, o: V, sx: number, sy: number, sz: number, tone: V, detail = 1) {
  const nu = detail > 0.5 ? 11 : 6, nv = detail > 0.5 ? 6 : 3, rot = R.r(0, 6.28), cs = Math.cos(rot), sn = Math.sin(rot);
  const cuts = Array.from({ length: 9 }, () => ({ n: dirOf(R.r(0, 6.28), R.r(-0.2, 1.4)), d: R.r(0.62, 0.9) }));
  const ph = R.r(0, 9), u0 = R.r(0, 5), tint = mul(tone, R.r(0.8, 1.2));
  const P: V[][] = [];
  for (let j = 0; j <= nv; j++) {
    const row: V[] = [], el = -0.35 + (j / nv) * (1.5708 + 0.35);
    for (let i = 0; i <= nu; i++) {
      const a = ((i % nu) / nu) * 6.2832, d = dirOf(a, el);
      let r = 1.15;
      for (const c of cuts) { const k = d[0] * c.n[0] + d[1] * c.n[1] + d[2] * c.n[2]; if (k > 0.05) r = Math.min(r, c.d / k); }
      r *= 1 + 0.07 * Math.sin(a * 5 + el * 7 + ph) + 0.05 * Math.sin(a * 3 - el * 11 + ph * 2);
      const x = d[0] * r * sx, z = d[2] * r * sz, y = d[1] * r * sy;
      row.push([o[0] + x * cs - z * sn, o[1] + y + sy * 0.15, o[2] + x * sn + z * cs]);
    }
    P.push(row);
  }
  g.use(SCAN.rock, tint, 0.12);
  const k = 0.7;
  // Faceted, with normals pulled a little toward the round so the form still reads.
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const q = [P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]];
    let n = norm(cross(sub(q[2], q[0]), sub(q[3], q[1])));
    const c = mix(q[0], q[2], 0.5), rad = norm(sub(c, o));
    if (n[0] * rad[0] + n[1] * rad[1] + n[2] * rad[2] < 0) n = mul(n, -1);
    const i0 = g.count, an = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
    for (const p of q) {
      const N = norm(mix(n, norm(sub(p, o)), 0.35));
      const [u, v] = an[1] > an[0] && an[1] > an[2] ? [p[0] - o[0], p[2] - o[2]] : an[0] > an[2] ? [p[2] - o[2], p[1] - o[1]] : [p[0] - o[0], p[1] - o[1]];
      const h = (p[1] - o[1]) / sy;
      g.vert(p, N, u * k + u0, v * k + u0, 0.35 + 0.65 * Math.min(1, Math.max(0, h * 1.6 + 0.1)));
    }
    g.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
}

// ---------------------------------------------------------------- fittings
/** Capped garden bollard with a louvred head. `face` turns the aperture. */
export function bollard(g: Geo, o: V, face: V, body: V = [0.06, 0.062, 0.065], H = 0.95, r = 0.12) {
  const a = Math.atan2(face[2], face[0]);
  g.use(M.paint, body, 0.45);
  g.lathe(o, [[r * 1.25, -0.3], [r * 1.25, 0.04], [r, 0.07], [r, H - 0.3]], 12);
  g.lathe(o, [[r, H - 0.3], [r, H - 0.1]], 6, a + 1.6, a + 6.283 - 1.6);
  g.lathe(o, [[r * 0.6, H - 0.11], [r * 1.08, H - 0.1], [r * 1.08, H - 0.06], [r * 0.85, H - 0.015], [0.01, H + 0.01]], 12);
  for (let i = 0; i < 2; i++) g.lathe(o, [[r * 0.98, H - 0.24 + i * 0.07], [r * 0.98, H - 0.225 + i * 0.07]], 6, a - 1.6, a + 1.6);
  g.use(GLOW, mul(WARM, 2.4)).lathe(o, [[r * 0.8, H - 0.3], [r * 0.8, H - 0.1]], 6, a - 1.7, a + 1.7);
}

/** Square timber-clad bollard. */
export function post(g: Geo, R: Rng, o: V, f: V, H = 0.9) {
  g.use(M.timber, mul([0.2, 0.12, 0.07], R.r(0.85, 1.15)), 0.15).beam(lift(o, -0.3), lift(o, H - 0.22), 0.18, 0.18, { ref: f, ch: 0.02, u0: R.r(0, 9) });
  g.use(GLOW, mul(WARM, 2.2)).box(lift(o, H - 0.22), f, 0.13, 0.12, 0.13, { ch: 0 });
  g.use(M.steel, IRON, 0.5).box(lift(o, H - 0.1), f, 0.21, 0.08, 0.21, { ch: 0.02, skip: 0 });
}

/** Ground spot aimed along `aim`. */
export function spike(g: Geo, o: V, aim: V) {
  const a = lift(o, 0.22), b = add(a, aim, 0.16);
  g.use(PLAIN, IRON, 0.4).tube([lift(o, -0.2), a], 0.02, 4);
  g.tube([a, b], (i) => (i ? 0.075 : 0.05), 6);
  g.use(GLOW, mul(LEAFY, 3)).tube([b, add(b, aim, 0.01)], (i) => (i ? 0.005 : 0.06), 6);
}

/** Tall wayfinding totem with a lit information strip and direction blades. */
export function totem(g: Geo, o: V, face: V, name: number, way: number, kind: number) {
  const F = frame(o, face), B = frame(o, mul(face, -1));
  g.use(M.granite, [0.2, 0.2, 0.2], 0.2); slab(g, F, -0.75, 0.75, -0.5, 0.18, -0.3, 0.3, 0.03);
  if (kind === 0) {
    // Monolith with vertical lettering.
    g.use(M.paint, [0.035, 0.03, 0.045], 0.5); slab(g, F, -0.3, 0.3, 0.15, 3.0, -0.14, 0.14, 0.03);
    g.use(M.brushed, [0.4, 0.4, 0.42], 0.8); slab(g, F, -0.32, 0.32, 3.0, 3.05, -0.16, 0.16, 0.01);
    for (const S of [F, B]) sign(g, S, 'info', -0.2, 0.6, 0.2, 2.85, 0.15, 1.3);
    g.use(M.paint, [0.035, 0.03, 0.045], 0.5);
    for (let i = 0; i < 2; i++) { g.use(M.paint, [0.03, 0.04, 0.1], 0.4); slab(g, F, 0.3, 1.5, 2.5 - i * 0.46, 2.92 - i * 0.46, -0.04, 0.04, 0.01); sign(g, F, 'way' + ((way + i) % 8), 0.32, 2.52 - i * 0.46, 1.48, 2.9 - i * 0.46, 0.05, 0.8); }
  } else if (kind === 1) {
    // Stacked blades between two posts.
    g.use(M.paint, [0.04, 0.045, 0.07], 0.5);
    for (const x of [-0.68, 0.68]) g.tube([F.at(x, 0.1, 0), F.at(x, 3.3, 0)], 0.055, 8);
    for (let i = 0; i < 3; i++) {
      const y = 2.75 - i * 0.5;
      g.use(M.paint, [0.03, 0.04, 0.1], 0.4); slab(g, F, -0.64, 0.64, y, y + 0.45, -0.04, 0.04, 0.01);
      for (const S of [F, B]) sign(g, S, 'way' + ((way + i) % 8), -0.62, y + 0.015, 0.62, y + 0.435, 0.05, 0.8);
    }
  } else if (kind === 3) {
    // Waist-high marker for stretches lined with spectators.
    g.use(M.paint, [0.05, 0.035, 0.06], 0.4); slab(g, F, -0.7, 0.7, 0.15, 1.45, -0.12, 0.12, 0.03);
    g.use(M.timber, [0.22, 0.13, 0.07], 0.15);
    for (let i = 0; i < 3; i++) g.beam(F.at(0.76 + i * 0.09, 0.15, 0), F.at(0.76 + i * 0.09, 1.45 - i * 0.1, 0), 0.2, 0.06, { ref: F.r, ch: 0.01, u0: i * 1.3 });
    sign(g, F, 'name' + name, -0.64, 1.05, 0.64, 1.37, 0.13, 1.2);
    sign(g, F, 'way' + (way % 8), -0.6, 0.55, 0.6, 0.97, 0.13, 0.8);
  } else {
    // Garden name board on a timber and stone plinth.
    g.use(M.paint, [0.05, 0.035, 0.06], 0.4); slab(g, F, -0.7, 0.7, 0.15, 2.5, -0.12, 0.12, 0.03);
    g.use(M.timber, [0.22, 0.13, 0.07], 0.15);
    for (let i = 0; i < 4; i++) g.beam(F.at(0.76 + i * 0.09, 0.15, 0), F.at(0.76 + i * 0.09, 2.5 - i * 0.12, 0), 0.2, 0.06, { ref: F.r, ch: 0.01, u0: i * 1.3 });
    sign(g, F, 'name' + name, -0.64, 2.05, 0.64, 2.37, 0.13, 1.2);
    sign(g, F, 'map', -0.6, 1.3, 0.6, 1.9, 0.13, 0.45);
    sign(g, F, 'way' + (way % 8), -0.6, 0.8, 0.6, 1.22, 0.13, 0.8);
  }
}

/** Slatted bench on white tubular frames. `face` points where a sitter looks. */
export function bench(g: Geo, R: Rng, o: V, face: V, L = 2.2) {
  const F = frame(o, face), w = L / 2;
  for (let i = 0; i < 5; i++) { g.use(M.timber, mul([0.2, 0.1, 0.055], R.r(0.8, 1.2)), 0.2); g.beam(F.at(-w, 0.45, 0.2 - i * 0.1), F.at(w, 0.45, 0.2 - i * 0.1), 0.085, 0.04, { ch: 0.01, u0: R.r(0, 9) }); }
  for (let i = 0; i < 3; i++) { g.use(M.timber, mul([0.2, 0.1, 0.055], R.r(0.8, 1.2)), 0.2); g.beam(F.at(-w, 0.6 + i * 0.13, -0.27 - i * 0.035), F.at(w, 0.6 + i * 0.13, -0.27 - i * 0.035), 0.04, 0.11, { ch: 0.01, u0: R.r(0, 9), skip: 0 }); }
  g.use(M.paint, [0.6, 0.6, 0.58], 0.4);
  for (const x of [-w + 0.25, 0, w - 0.25]) {
    g.tube([F.at(x, -0.1, 0.18), F.at(x, 0.58, 0.2), F.at(x, 0.67, 0.13), F.at(x, 0.68, 0.0), F.at(x, 0.68, -0.29)], 0.025, 6);
    g.tube([F.at(x, 0.41, 0.2), F.at(x, 0.41, -0.22), F.at(x, 0.92, -0.37)], 0.022, 5);
    g.tube([F.at(x, 0.41, -0.2), F.at(x, -0.1, -0.26)], 0.022, 5);
  }
}

// ---------------------------------------------------------------- runs along the edge
/** A station on the edge: `at(o, h)` is o metres out and h above the road edge. */
export interface St { s: number; o: V; out: V; f: V; g: (o: number) => number }
export const P = (q: St, o: number, h: number): V => [q.o[0] + q.out[0] * o, q.o[1] + h, q.o[2] + q.out[2] * o];

/** Sweep a profile of [out, up, ao] along stations. */
export function sweep(g: Geo, st: St[], prof: [number, number, number?][], k = 1, smooth = false) {
  if (st.length < 2) return;
  let acc = 0;
  const N = (i: number): [number, number] => { const a = prof[i], b = prof[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  if (smooth) {
    const i0 = g.count, accs = [0];
    for (let i = 1; i < prof.length; i++) accs.push(accs[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    for (const q of st) for (let i = 0; i < prof.length; i++) {
      const a = N(Math.max(0, i - 1)), b = N(Math.min(prof.length - 2, i)), no = a[0] + b[0], ny = a[1] + b[1];
      g.vert(P(q, prof[i][0], prof[i][1]), norm([q.out[0] * no, ny, q.out[2] * no]), q.s * k, accs[i] * k, prof[i][2] ?? 1);
    }
    g.grid(i0, st.length, prof.length); return;
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const a = prof[i], b = prof[i + 1], [no, ny] = N(i), l = Math.hypot(b[0] - a[0], b[1] - a[1]), i0 = g.count;
    for (const q of st) {
      const n: V = [q.out[0] * no, ny, q.out[2] * no];
      g.vert(P(q, a[0], a[1]), n, q.s * k, acc * k, a[2] ?? 1); g.vert(P(q, b[0], b[1]), n, q.s * k, (acc + l) * k, b[2] ?? 1);
    }
    g.grid(i0, st.length, 2); acc += l;
  }
}

/** Close the end of a swept solid between o0 and o1. */
export function endCap(g: Geo, q: St, o0: number, o1: number, h0: number, h1: number, dir: number) {
  g.quad(P(q, o0, h0), P(q, o1, h0), P(q, o1, h1), P(q, o0, h1), mul(q.f, dir), 0.5, 1, 1, q.s);
}

/** Individual coping stones along a run. */
export function coping(g: Geo, R: Rng, st: St[], o: number, h: number, w: number, t: number, code: number, tone: V, piece = 1.2) {
  for (let i = 0; i < st.length - 1; i++) {
    const a = P(st[i], o, h + t / 2), b = P(st[i + 1], o, h + t / 2), L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / piece));
    for (let j = 0; j < n; j++) {
      const e = 0.008 / L, dy = R.r(-0.006, 0.006);
      g.use(code, mul(tone, R.r(0.88, 1.1)), 0.15).beam(lift(mix(a, b, j / n + e), dy), lift(mix(a, b, (j + 1) / n - e), dy), w, t, { ch: 0.025, u0: R.r(0, 20), seg: 2, skip: 0 });
    }
  }
}

/** Coursed masonry face of separate blocks standing proud of a dark core. */
export function masonry(g: Geo, R: Rng, st: St[], o: number, h0: number, h1: number, code: number, tone: V, course = 0.22, depth = 0.3) {
  g.use(PLAIN, mul(tone, 0.3), 0, 0.5); sweep(g, st, [[o + 0.06, h0 - 1.5], [o + 0.06, h1]]);
  const rows = Math.max(1, Math.round((h1 - h0) / course)), ch = (h1 - h0) / rows;
  for (let i = 0; i < st.length - 1; i++) {
    const A = st[i], B = st[i + 1], L = Math.hypot(B.o[0] - A.o[0], B.o[2] - A.o[2]);
    for (let r = 0; r < rows; r++) {
      let t = 0;
      while (t < 0.999) {
        let w = R.r(0.45, 0.95) / L; if (t === 0 && r % 2) w *= 0.5; if (1 - (t + w) < 0.25 / L) w = 1 - t;
        const y = h0 + (r + 0.5) * ch, d = o + depth / 2 + R.r(-0.015, 0.02), e = 0.01 / L;
        g.use(code, mul(tone, R.r(0.78, 1.15)), 0.08).beam(mix(P(A, d, y), P(B, d, y), t + e), mix(P(A, d, y), P(B, d, y), t + w - e), depth, ch - 0.015, { ch: 0.02, u0: R.r(0, 30), seg: 2, ao0: 0.55 + 0.4 * (r / rows), ao1: 0.65 + 0.35 * (r / rows) });
        t += w;
      }
    }
  }
}

/** Horizontal timber slats on a dark backing. */
export function slats(g: Geo, R: Rng, st: St[], o: number, h0: number, h1: number, tone: V, pitch = 0.13) {
  g.use(PLAIN, [0.02, 0.018, 0.016], 0, 0.4); sweep(g, st, [[o + 0.07, h0 - 1.5], [o + 0.07, h1]]);
  const rows = Math.max(1, Math.round((h1 - h0) / pitch)), ch = (h1 - h0) / rows;
  for (let i = 0; i < st.length - 1; i++) for (let r = 0; r < rows; r++) {
    const y = h0 + (r + 0.5) * ch;
    g.use(M.timber, mul(tone, R.r(0.8, 1.2)), 0.18).beam(P(st[i], o + 0.03, y), P(st[i + 1], o + 0.03, y), 0.05, ch - 0.025, { ch: 0.012, u0: R.r(0, 30), seg: 1.5, ao0: 0.6 + 0.4 * (r / rows), ao1: 0.65 + 0.35 * (r / rows), caps: i === 0 || i === st.length - 2 });
  }
}

/** Timber handrail on steel posts with cable infill. */
export function rail(g: Geo, R: Rng, st: St[], o: number, base: number, H = 1.05, o2: { cables?: number; wood?: V; lit?: boolean; steel?: V } = {}) {
  const wood = o2.wood ?? [0.24, 0.14, 0.075], steel = o2.steel ?? IRON, n = o2.cables ?? 4;
  for (let i = 0; i < st.length; i++) {
    const q = st[i];
    g.use(M.steel, steel, 0.6).beam(P(q, o, base - 0.3), P(q, o, base + H - 0.04), 0.05, 0.09, { ref: q.out, ch: 0.01, seg: 2 });
    g.box(P(q, o, base), q.f, 0.14, 0.03, 0.16, { ch: 0 });
    if (i === st.length - 1) break;
    const b = st[i + 1];
    g.use(M.timber, mul(wood, R.r(0.9, 1.1)), 0.3).beam(P(q, o, base + H), P(b, o, base + H), 0.14, 0.06, { ch: 0.02, u0: q.s, seg: 1.5, skip: 0 });
    g.use(M.brushed, [0.35, 0.36, 0.37], 0.8);
    for (let c = 1; c <= n; c++) { const y = base + (H * c) / (n + 1); g.tube([P(q, o, y), P(b, o, y)], 0.012, 3); }
    if (o2.lit) g.use(GLOW, mul(WARM, 1.0)).beam(P(q, o - 0.05, base + H - 0.04), P(b, o - 0.05, base + H - 0.04), 0.025, 0.02, { ch: 0, seg: 4, skip: 0, caps: false });
  }
}

/** Post-and-rail timber fence. */
export function fence(g: Geo, R: Rng, st: St[], o: number, base: (q: St) => number, H = 0.85, wood: V = [0.2, 0.13, 0.08]) {
  for (let i = 0; i < st.length; i++) {
    const q = st[i], y = base(q);
    g.use(M.timber, mul(wood, R.r(0.8, 1.15)), 0.1).beam(P(q, o, y - 0.4), P(q, o, y + H + 0.06), 0.14, 0.14, { ref: q.out, ch: 0.02, u0: R.r(0, 9), seg: 2 });
    if (i % 2 === 0) g.use(GLOW, mul(WARM, 1.8)).beam(P(q, o - 0.075, y + H - 0.16), P(q, o - 0.075, y + H - 0.08), 0.02, 0.07, { ref: q.f, ch: 0 });
    if (i === st.length - 1) break;
    const b = st[i + 1], yb = base(b);
    for (const h of [H - 0.04, H * 0.5]) g.use(M.timber, mul(wood, R.r(0.8, 1.15)), 0.12).beam(P(q, o - 0.02, y + h), P(b, o - 0.02, yb + h), 0.07, 0.13, { ch: 0.015, u0: R.r(0, 9), seg: 1.5, skip: 0, caps: false });
  }
}

/** Event banner on a bay of rail. */
export function banner(g: Geo, a: St, b: St, o: number, y0: number, y1: number, k: number) {
  const A = P(a, o, y0), B = P(b, o, y0), inward = mul(a.out, -1);
  const flip = (cross(sub(B, A), UP)[0] * inward[0] + cross(sub(B, A), UP)[2] * inward[2]) < 0;
  const [l, r] = flip ? [mix(B, A, 0.03), mix(A, B, 0.03)] : [mix(A, B, 0.03), mix(B, A, 0.03)];
  g.use(SIGN, [0.3, 0.3, 0.3]).panel(l, r, lift(r, y1 - y0), lift(l, y1 - y0), cell('race' + (k % 2)));
}
