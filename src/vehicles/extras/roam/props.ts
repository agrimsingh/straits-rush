/** Free-roam props, authored with -Z along the route. */
import * as THREE from 'three';
import { Anim, Geo, Surf, type Mat } from './geo';

export const PAL = { beacon: '#FFB21E', channel: '#0FA3A0', sail: '#F3EDE1', mist: '#9FB3B5', ink: '#0C1B21', deep: '#12343D', gold: '#E8B04A', canopy: '#3F8F5A', coral: '#FF6A4D' };

const STEEL: Mat = { c: '#2a3236', r: 0.45, m: 0.6, s: Surf.Metal };
const ALU: Mat = { c: '#b4b8ba', r: 0.35, m: 1, s: Surf.Metal };
const BODY: Mat = { c: '#1c3a42', r: 0.4, m: 0.2 };
const CONC: Mat = { c: '#8a8780', r: 0.9, s: Surf.Concrete };
const RUBBER: Mat = { c: '#1e1f20', r: 0.85 };
const BRASS: Mat = { c: '#e0b060', r: 0.3, m: 1, s: Surf.Metal };
const WHITE: Mat = { c: '#d8d4ca', r: 0.5 };
const lamp = (c: string, e: number): Mat => ({ c, r: 0.3, e, s: Surf.Lamp });

export const KINDS = ['reach', 'collect', 'gates', 'chase', 'stunts', 'shadow', 'claim'];
/** 0 undiscovered, 1 found, 2 passed, 3 gold. */
export const startState = (d: Record<string, any>) => (d.grade === 'gold' ? 3 : d.grade ? 2 : d.found ? 1 : 0);
export const START_COL = [PAL.mist, PAL.beacon, PAL.channel, PAL.gold];
export const gateCol = (d: Record<string, any>) => (d.last ? PAL.sail : d.next ? PAL.beacon : PAL.channel);

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), W = new THREE.Vector3();
const place = (g: Geo, x: number, y: number, z: number, yaw: number) => g.set(M.makeRotationY(yaw).setPosition(x, y, z));

function truss(g: Geo, a: number[], b: number[], w: number, side: number[], other: number[]) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / (w * 2.4)));
  const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const at = (t: number, i: number) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t + (side[k] * c[i % 4][0] + other[k] * c[i % 4][1]) * w);
  g.use(ALU);
  for (let i = 0; i < 4; i++) {
    g.tube(at(0, i), at(1, i), 0.035, 6);
    for (let j = 0; j < n; j++) g.tube(at(j / n, i + (j & 1)), at((j + 1) / n, i + 1 - (j & 1)), 0.016, 4);
  }
}

/** Feather flag on a pole. `dir` is the local X direction the cloth flies. */
function flag(g: Geo, h: number, w: number, col: string, dir: number, e: number, light = false) {
  g.use(RUBBER); g.lathe(0, 0, [[0.42, -0.2], [0.42, 0.06], [0.34, 0.14], [0.1, 0.18], [0, 0.18]], 12);
  g.use(STEEL); g.tube([0, 0.1, 0], [0, h, 0], 0.045, 8, 0.025);
  g.use(lamp(col, e * 3 + 0.2)); g.lathe(0, 0, [[0, h - 0.02], [0.09, h + 0.04], [0.09, h + 0.14], [0, h + 0.2]], 8);
  W.set(0, 0, 1).transformDirection(g.xf);
  g.anim = Anim.Flutter; g.piv = [W.x, W.y, W.z]; g.par[1] = light ? 1 : 0;
  g.use({ c: col, r: 0.85, e, s: Surf.Flag });
  const y0 = h * 0.28;
  g.grid(5, 10, (u, v) => {
    const taper = v > 0.7 ? Math.sqrt(Math.max(0.02, 1 - ((v - 0.7) / 0.3) ** 2)) : 1;
    const x = dir * (0.03 + u * w * taper * (0.75 + 0.25 * Math.min(1, v * 3)));
    return [x, y0 + v * (h - 0.1 - y0) - u * 0.15, Math.sin(v * 5 + u * 2) * 0.05 * u, 0, 0, dir, u * (0.4 + 0.6 * v)];
  });
  g.anim = Anim.None; g.par[1] = 0;
}

/** Kiosk totem with a sign on each broad face. */
export function kiosk(g: Geo, x: number, y: number, z: number, yaw: number, d: Record<string, any>, seed: number) {
  const st = startState(d), col = START_COL[st], e = [0.5, 1.1, 0.8, 1.1][st];
  place(g, x, y, z, yaw); g.floor = y;
  g.par = [Math.max(0, KINDS.indexOf(d.kind)) + (KINDS.includes(d.kind) ? 0 : 9), d.difficulty ?? 1, st, seed];
  g.use(CONC); g.box(0, -0.4, 0, 1.5, 0.62, 0.8, 0.05);
  g.use(STEEL); g.box(0, 0.22, 0, 1.3, 0.12, 0.6, 0.02);
  g.use(st === 3 ? { c: '#b98a3a', r: 0.35, m: 0.8, s: Surf.Metal } : BODY); g.box(0, 0.34, 0, 1.2, 4.0, 0.42, 0.06);
  const trim = st === 3 ? BRASS : ALU;
  g.use(trim);
  for (const s of [-1, 1]) g.box(s * 0.61, 0.34, 0, 0.06, 4.0, 0.3, 0.01);
  g.use(lamp(col, e * 1.6));
  for (const s of [-1, 1]) g.box(s * 0.645, 0.6, 0, 0.03, 3.5, 0.1, 0.005);
  for (const f of [1, -1]) {
    g.use(STEEL); g.box(0, 2.2, f * 0.21, 1.08, 1.72, 0.05, 0.01);
    g.use({ c: col, e, s: Surf.Sign }); g.panel(0, 3.06, f * 0.24, 0.98, 1.568, f);
    // Lower service panel with louvres.
    g.use(STEEL); for (let i = 0; i < 6; i++) g.box(0, 0.7 + i * 0.12, f * 0.215, 0.7, 0.05, 0.03, 0.005);
    g.use(st === 3 ? BRASS : WHITE); g.box(0, 1.75, f * 0.215, 0.8, 0.06, 0.02, 0.005);
    if (st >= 2) { g.use(st === 3 ? BRASS : ALU); g.box(0, 1.9, f * 0.215, 0.8, 0.06, 0.02, 0.005); }
  }
  // Crown: a lantern, taller and gilded for gold.
  g.use(trim); g.box(0, 4.34, 0, 1.32, 0.1, 0.54, 0.02);
  g.use(lamp(col, e * 2.2)); g.box(0, 4.44, 0, 1.0, 0.34, 0.32, 0.03);
  g.use(st === 3 ? BRASS : STEEL); g.box(0, 4.78, 0, 1.2, 0.1, 0.48, 0.03);
  if (st === 3) { g.use(BRASS); g.lathe(0, 0, [[0.16, 4.88], [0.05, 5.0], [0.05, 5.2], [0.22, 5.42], [0, 5.7]], 4); }
  else if (st === 0) { g.use(STEEL); g.tube([0, 4.88, 0], [0, 5.5, 0], 0.03); g.use(lamp(PAL.beacon, 3)); g.lathe(0, 0, [[0, 5.45], [0.13, 5.58], [0, 5.72]], 8); }
  g.floor = -1e9;
}

/** Truss gantry spanning ±half across local X. */
export function gantry(g: Geo, x: number, y: number, z: number, yaw: number, half: number, h: number, col: string, finish: boolean, e: number) {
  place(g, x, y, z, yaw); g.floor = y;
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  for (const s of [-1, 1]) {
    g.use(STEEL); g.box(s * half, -0.5, 0, 1.1, 0.62, 1.1, 0.03);
    g.use(CONC); g.box(s * half, 0.12, 0, 0.95, 0.5, 0.95, 0.06);
    truss(g, [s * half, 0.6, 0], [s * half, h + 0.25, 0], 0.22, X, Z);
    g.use({ c: col, r: 0.8, s: Surf.Stripes }); g.box(s * half, 0.7, 0, 0.56, 1.6, 0.56, 0.04);
    g.use(lamp(finish ? PAL.beacon : col, e * 2)); g.box(s * (half - 0.27), 2.5, 0, 0.06, h - 3.9, 0.12, 0.01);
  }
  truss(g, [-half, h, 0], [half, h, 0], 0.22, Y, Z);
  const bw = half * 2 - 1.0, bh = finish ? 1.6 : 1.9;
  g.use(STEEL); g.box(0, h - bh / 2 - 0.3, 0, bw + 0.1, bh + 0.1, 0.62, 0.02);
  g.par = [bw / bh, finish ? 1 : 0, 0, 0];
  g.use({ c: finish ? PAL.beacon : col, e: e * 0.9, s: Surf.Banner });
  for (const f of [1, -1]) g.panel(0, h - 0.25, f * 0.32, bw, bh, f);
  // Floodlights under the beam.
  const n = Math.max(2, Math.round(bw / 3.5));
  for (let i = 0; i < n; i++) {
    const lx = -bw / 2 + ((i + 0.5) / n) * bw, ly = h - bh / 2 - 0.3;
    g.use(STEEL); g.box(lx, ly - 0.22, 0, 0.6, 0.22, 0.36, 0.03);
    g.use(lamp('#fff0d8', e * 2.5)); g.box(lx, ly - 0.25, 0, 0.5, 0.04, 0.28, 0.005);
  }
  g.floor = -1e9;
}

export function gate(g: Geo, x: number, y: number, z: number, yaw: number, half: number, d: Record<string, any>) {
  if (d.last) { gantry(g, x, y, z, yaw, half, 6.2, PAL.sail, true, d.next ? 1.2 : 0.5); return; }
  const col = gateCol(d), c = Math.cos(yaw), s = Math.sin(yaw);
  for (const k of [-1, 1]) {
    place(g, x + c * half * k, y, z - s * half * k, yaw); g.floor = y;
    flag(g, d.next ? 6 : 4.6, d.next ? 1.5 : 1.1, col, -k, d.next ? 0.45 : 0.12);
  }
  if (d.next) {
    // Bunting strung overhead closes the outline of the gate to take.
    place(g, x, y, z, yaw); g.floor = -1e9;
    const top = 5.9, sag = (u: number) => top - 0.7 * Math.sin(u * Math.PI);
    const n = Math.round(half * 2.4);
    g.use(RUBBER);
    for (let i = 0; i < 8; i++) g.tube([-half + (i / 8) * 2 * half, sag(i / 8), 0], [-half + ((i + 1) / 8) * 2 * half, sag((i + 1) / 8), 0], 0.02, 4);
    W.set(0, 0, 1).transformDirection(g.xf);
    g.anim = Anim.Flutter; g.piv = [W.x, W.y, W.z];
    for (let i = 1; i < n - 1; i++) {
      const u0 = (i + 0.1) / n, u1 = (i + 0.9) / n, um = (i + 0.5) / n;
      g.use({ c: i % 2 ? PAL.sail : PAL.beacon, r: 0.85, e: 0.35, s: Surf.Cloth });
      const A = g.v(-half + u0 * 2 * half, sag(u0), 0, 0, 0, 1, 0, 0, 0), B = g.v(-half + u1 * 2 * half, sag(u1), 0, 0, 0, 1, 0.6, 0, 0), C = g.v(-half + um * 2 * half, sag(um) - 0.75, 0, 0, 0, 1, 0.3, 0.7, 1);
      g.tri(A, C, B);
    }
    g.anim = Anim.None;
  }
  g.floor = -1e9;
}

/** Four masts around the finish of a reach errand. */
export function goal(g: Geo, x: number, y: number, z: number, r: number, yaw: number) {
  for (let i = 0; i < 4; i++) {
    const a = yaw + Math.PI / 4 + (i * Math.PI) / 2;
    place(g, x + Math.cos(a) * r, y, z - Math.sin(a) * r, a); g.floor = y;
    flag(g, 7, 1.7, i % 2 ? PAL.sail : PAL.beacon, -1, 0.4);
  }
  g.floor = -1e9;
}

export function areaPost(g: Geo, x: number, y: number, z: number, yaw: number, i: number) {
  place(g, x, y, z, yaw); g.floor = y;
  flag(g, 5, 1.2, i % 2 ? PAL.sail : PAL.channel, 1, 0.3, i % 2 === 0);
  g.floor = -1e9;
}

/** Courier parcel in kraft card. */
export function parcel(g: Geo, x: number, y: number, z: number, seed: number) {
  const cy = y + 1.3;
  g.set(M.makeRotationFromEuler(new THREE.Euler(0.18, seed * 6, 0.12)).setPosition(x, cy, z));
  g.anim = Anim.Float; g.piv = [x, cy, z];
  const w = 1.15, h = 0.8, d = 0.85;
  g.use({ c: '#a57c50', r: 0.85, s: Surf.Card, e: 0.1 }); g.box(0, -h / 2, 0, w, h, d, 0.03);
  // Packing tape over the lid seam and down both ends.
  g.use({ c: PAL.beacon, r: 0.35, e: 0.45 });
  g.box(0, h / 2 - 0.01, 0, w + 0.012, 0.018, 0.2, 0.004);
  for (const f of [1, -1]) g.box(f * (w / 2), h / 2 - 0.3, 0, 0.014, 0.3, 0.2, 0.004);
  // Printed courier band.
  g.use({ c: '#12343D', r: 0.6, e: 0.1 }); g.box(0, -h / 2 + 0.08, 0, w + 0.01, 0.16, d + 0.01, 0.01);
  g.use({ c: PAL.beacon, r: 0.5, e: 0.5 }); g.box(0, -h / 2 + 0.14, 0, w + 0.016, 0.04, d + 0.016, 0.005);
  for (const f of [1, -1]) {
    g.use({ c: '#e6e1d6', r: 0.6, e: 0.15 }); g.panel(0.22 * f, 0.1, f * (d / 2 + 0.004), 0.42, 0.3, f);
    g.use({ c: '#222222', r: 0.6 });
    for (let i = 0; i < 7; i++) g.panel((0.07 + i * 0.05) * f, 0.04, f * (d / 2 + 0.007), 0.015 + (i % 3) * 0.01, 0.1, f);
    g.panel(0.18 * f, 0.18, f * (d / 2 + 0.007), 0.26, 0.03, f);
    for (const o of [-0.38, -0.24]) { g.panel(o * f, 0.08, f * (d / 2 + 0.005), 0.035, 0.2, f); g.panel(o * f, 0.18, f * (d / 2 + 0.005), 0.1, 0.035, f); }
  }
  g.anim = Anim.None;
}

/** Oversized postcard with a gentle curl. */
export function postcard(g: Geo, x: number, y: number, z: number, seed: number) {
  const cy = y + 1.5;
  g.set(M.makeRotationFromEuler(new THREE.Euler(-0.08, 0, 0.1, 'YXZ')).setPosition(x, cy, z));
  g.anim = Anim.Sway; g.piv = [x, cy, z]; g.par = [0, 0, 0, seed];
  const w = 1.8, h = 1.2;
  for (const f of [1, -1]) {
    g.use(f > 0 ? { c: '#ffffff', r: 0.5, e: 0.35, s: Surf.Front } : { c: '#d8d2c4', r: 0.7 });
    g.grid(8, 4, (u, v) => {
      const px = (u - 0.5) * w * f, py = (v - 0.5) * h, k = 0.12;
      return [px, py, k * px * px + 0.04 * py * px + f * 0.008, -2 * k * px * f, 0, f];
    });
  }
  g.anim = Anim.None;
}

/** Mast at the centre of a claim zone. The gauge beside it shows the fill. */
export function zoneMast(g: Geo, x: number, y: number, z: number) {
  place(g, x, y, z, 0); g.floor = y;
  g.use(RUBBER); g.lathe(0, 0, [[0.6, -0.2], [0.6, 0.08], [0.45, 0.2], [0, 0.22]], 12);
  g.use(STEEL); g.tube([0, 0.2, 0], [0, 5.2, 0], 0.07, 8, 0.05);
  g.use(ALU); g.lathe(0, 0, [[0.1, 1.3], [0.1, 1.4]], 8);
  g.use(lamp(PAL.beacon, 2)); g.lathe(0, 0, [[0, 5.1], [0.3, 5.45], [0, 5.8]], 4);
  g.floor = -1e9;
}
