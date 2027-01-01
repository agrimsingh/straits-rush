// Low-poly spectators baked into the structure mesh, for open water where the crowd renderer is costly.
import { Rng, add, cross, mixHex, norm, rgb, scaleHex, sub, type G, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import { X } from './material';

const SHIRTS = [0xcfcbc2, 0xcfcbc2, 0xb8b2a4, 0x2e3034, 0x2e3034, 0x3a4658, 0x56687a, 0x84868a, 0x84868a, 0x8a4a40, 0xa86a4a, 0xb09a62, 0x5a6a58, 0x7a8c98, 0xa88a88, 0x7a6c5c, 0x44605e];
const PANTS = [0x2c3038, 0x3a4658, 0x4a5668, 0x8a7e68, 0x50504e, 0x6a6458, 0xa8a294];
const SKIN = [0xc89a78, 0xb8865e, 0xa8744e, 0x8a5a3c, 0x6e4630, 0xd0a484];
const HAIR = [0x1a1614, 0x1a1614, 0x221a16, 0x3a2a20, 0x5a4430];
const HATS = [0xd8d6d0, 0x2c3c58, 0x9a3a30, 0xc8b890, 0x2a2a2c];

export interface Figure { f: Xf; sit: boolean; pose: string; staff: boolean; seed: number }

/** Tube through rings [centre, rx, rz] in the pen's frame. Each band takes its own colour. */
function limb(g: G, rings: [V, number, number][], seg: number, col: (band: number) => number, ao: [number, number] = [0.8, 1], cap = false) {
  const n = rings.length, f = g.f;
  const dir = (i: number) => norm(sub(rings[Math.min(n - 1, i + 1)][0], rings[Math.max(0, i - 1)][0]));
  const ring = (i: number, c: number) => {
    const [p, rx, rz] = rings[i], d = dir(i);
    const s = norm(sub([1, 0, 0], [d[0] * d[0], d[1] * d[0], d[2] * d[0]])), u = cross(s, d);
    const base = g.b.n, k = ao[0] + ((ao[1] - ao[0]) * i) / (n - 1);
    g.col = rgb(c);
    for (let j = 0; j < seg; j++) {
      const a = ((j + 0.5) / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const o = add([s[0] * ca * rx, s[1] * ca * rx, s[2] * ca * rx], u, sa * rz);
      const nn = norm(add([s[0] * ca, s[1] * ca, s[2] * ca], u, sa));
      g.vw(f.p(p[0] + o[0], p[1] + o[1], p[2] + o[2]), norm(f.d(nn[0], nn[1] + 0.15, nn[2])), j / seg, i * 0.3, k);
    }
    return base;
  };
  let prev = -1, was = -1;
  for (let i = 0; i < n - 1; i++) {
    const c = col(i);
    const A = c === was ? prev : ring(i, c), B = ring(i + 1, c);
    for (let j = 0; j < seg; j++) { const a = A + j, b = A + ((j + 1) % seg), e = B + ((j + 1) % seg), h = B + j; g.quadIdx(a, h, e, b); }
    prev = B; was = c;
  }
  if (cap) {
    const [p] = rings[n - 1], d = dir(n - 1), c = g.vw(f.p(...add(p, d, rings[n - 1][1] * 0.5)), norm(f.d(...d)), 0, 0, ao[1]);
    for (let j = 0; j < seg; j++) g.b.tri(prev + j, c, prev + ((j + 1) % seg));
  }
}

/** Draw one spectator. `f` stands on the floor under the hips with +z forward. */
export function figure(g: G, q: Figure, near: boolean) {
  const r = new Rng(q.seed), old = g.f;
  const skin = r.pick(SKIN), hair = r.pick(HAIR), shirt = q.staff ? r.pick([0xd86a20, 0xc8b030, 0x2c4466]) : scaleHex(r.pick(SHIRTS), r.r(0.85, 1.05));
  const pants = q.staff ? 0x2a2e36 : r.pick(PANTS), shorts = !q.staff && r.p(0.35), long = r.p(0.25), hat = r.p(q.staff ? 0.6 : 0.2) ? r.pick(HATS) : 0;
  const sc = r.r(0.92, 1.05), wide = r.r(1.0, 1.2), lean = r.r(-0.03, q.sit ? 0.1 : 0.08), sway = r.r(0.08, 0.16);
  g.f = q.f.at(0, 0, 0, 0, sc); g.m(X.figure, shirt);
  const hip = q.sit ? 0.52 : 0.92, sh = hip + 0.5, top = hip + 0.58;
  const cheer = /cheer/i.test(q.pose) && r.p(0.5), clap = /clap|photo|work/.test(q.pose) || r.p(0.3), one = r.p(0.6);
  const w = wide;

  if (!near) {
    limb(g, [[[0, q.sit ? hip - 0.05 : 0.1, 0], 0.17 * w, 0.12], [[0, hip + 0.05, 0], 0.18 * w, 0.12], [[0, sh + 0.03, lean], 0.24 * w, 0.13]], 4, (i) => (i ? shirt : pants), [0.6, 1]);
    limb(g, [[[0, top, lean], 0.1, 0.11], [[0, top + 0.24, lean], 0.09, 0.1]], 3, () => mixHex(skin, hat || hair, 0.35), [0.9, 1]);
    if (cheer) for (const s of one ? [1] : [-1, 1]) limb(g, [[[s * 0.2, sh - 0.05, lean], 0.05, 0.05], [[s * 0.32, sh + 0.5, lean], 0.04, 0.04]], 3, () => skin);
    g.f = old; return;
  }

  // Legs.
  for (const s of [-1, 1]) {
    const x = s * 0.1 * w;
    if (q.sit) limb(g, [[[x * 1.2, 0.02, 0.4], 0.06, 0.07], [[x * 1.2, 0.5, 0.42], 0.075, 0.08], [[x, hip + 0.02, 0], 0.095, 0.1]], 3, (i) => (i === 0 && shorts ? skin : pants), [0.5, 0.8]);
    else limb(g, [[[x * 1.2, 0, s * sway * 0.5], 0.055, 0.075], [[x * 1.1, 0.48, 0.03 + s * sway * 0.3], 0.07, 0.075], [[x * 0.95, hip + 0.02, 0], 0.1, 0.11]], 4, (i) => (i === 0 && shorts ? skin : pants), [0.6, 0.85]);
  }
  // Torso.
  limb(g, [[[0, hip - 0.08, 0], 0.16 * w, 0.11], [[0, hip + 0.06, 0], 0.17 * w, 0.115], [[0, hip + 0.22, lean * 0.4], 0.165 * w, 0.12], [[0, hip + 0.4, lean * 0.8], 0.2 * w, 0.13], [[0, sh + 0.02, lean], 0.18 * w, 0.105], [[0, top, lean], 0.07, 0.065]],
    6, (i) => (i === 0 ? pants : i === 1 ? scaleHex(shirt, 0.9) : shirt), [0.75, 1]);
  // Head, turned a little.
  const hx = r.r(-0.02, 0.02), hz = lean + 0.01;
  limb(g, [[[0, top - 0.02, lean], 0.05, 0.05], [[hx, top + 0.08, hz + 0.02], 0.075, 0.09], [[hx, top + 0.18, hz], 0.095, 0.11], [[hx, top + 0.26, hz - 0.01], 0.065, 0.075]],
    6, (i) => (i < 2 ? skin : hat || hair), [0.85, 1], true);
  if (hat) {
    g.col = rgb(hat);
    g.quad([hx - 0.08, top + 0.2, hz + 0.2], [hx + 0.08, top + 0.2, hz + 0.2], [hx + 0.08, top + 0.22, hz + 0.06], [hx - 0.08, top + 0.22, hz + 0.06]);
  }
  // Arms.
  for (const s of [-1, 1]) {
    const a: V = [s * 0.19 * w, sh - 0.05, lean];
    let e: V, h: V;
    if (cheer && (!one || s > 0)) { e = [s * 0.34, sh + 0.12, lean + 0.08]; h = [s * r.r(0.26, 0.4), sh + r.r(0.34, 0.44), lean + 0.16]; }
    else if (q.pose === 'photo' || q.pose === 'sitphone') { e = [s * 0.24, sh - 0.2, lean + 0.2]; h = [s * 0.07, sh + (q.pose === 'photo' ? 0.18 : -0.12), lean + 0.36]; }
    else if (clap) { e = [s * 0.24, sh - 0.26, lean + 0.12]; h = [s * 0.05, sh - 0.14, lean + 0.34]; }
    else if (q.sit) { e = [s * 0.25, sh - 0.28, lean + 0.06]; h = [s * 0.14, hip + 0.1, 0.3]; }
    else { e = [s * 0.24 * w, sh - 0.3, lean + 0.02]; h = [s * 0.22 * w, sh - 0.52, lean + r.r(0.06, 0.2)]; }
    const mid: V = [a[0] + (e[0] - a[0]) * 0.6, a[1] + (e[1] - a[1]) * 0.6, a[2] + (e[2] - a[2]) * 0.6];
    if (long) limb(g, [[a, 0.068, 0.068], [e, 0.055, 0.055], [h, 0.042, 0.042]], 4, (i) => (i === 0 ? shirt : skin), [1, 0.9]);
    else limb(g, [[a, 0.068, 0.068], [mid, 0.06, 0.06], [e, 0.05, 0.05], [h, 0.04, 0.04]], 4, (i) => (i === 0 ? shirt : skin), [1, 0.9]);
  }
  g.f = old;
}
