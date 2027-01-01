/** Wheels, liners and fittings shared across models. */
import { type Mesh, M, clamp, mix, smooth, type V3, type V2, norm, add, scale } from './kit';
import type { Hull, Wheel } from './hull';

/** Opt-in geometry groups, enabled per instance. */
export const G = { always: 0, taxi: 1, police: 2, extra: 3, rails: 4, alt: 5, fit: 6 } as const;

export function wheels4(wb: number, front: number, L: number, halfTrack: number, r: number, w: number): Wheel[] {
  const zf = -L / 2 + front;
  return [
    { x: halfTrack, y: r, z: zf, r, w, steer: true }, { x: -halfTrack, y: r, z: zf, r, w, steer: true },
    { x: halfTrack, y: r, z: zf + wb, r, w, steer: false }, { x: -halfTrack, y: r, z: zf + wb, r, w, steer: false },
  ];
}

/** Revolve a profile of [axial, radial] around the X axis at c. Axial + points outward (side). */
export function revolve(m: Mesh, c: V3, side: number, prof: V2[], seg: number, o: { uvR?: number; ao?: (i: number) => number } = {}) {
  const base = m.count, n = prof.length;
  for (let i = 0; i < n; i++) {
    const a = prof[Math.max(0, i - 1)], b = prof[Math.min(n - 1, i + 1)];
    let ta = b[0] - a[0], tr = b[1] - a[1];
    const l = Math.hypot(ta, tr) || 1; ta /= l; tr /= l;
    // assume profile ordered so that outward is to the left when going +axial then -radial
    const na = -tr, nr = ta;
    for (let j = 0; j < seg; j++) {
      const t = (j / seg) * Math.PI * 2, cy = Math.cos(t), cz = Math.sin(t);
      const [ax, r] = prof[i];
      const R = o.uvR ?? 1;
      m.v(c[0] + side * ax, c[1] + cy * r, c[2] + cz * r, side * na, cy * nr, cz * nr, (cz * r) / R, (cy * r) / R, o.ao ? o.ao(i) : 1 - 0.45 * smooth(0.2, 1, cy));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const k = (j + 1) % seg;
    m.q(base + i * seg + j, base + (i + 1) * seg + j, base + (i + 1) * seg + k, base + i * seg + k);
  }
}

/** `out`: at the far level the arch is painted on, so the tyre face moves out onto the body. */
export function addWheel(m: Mesh, w: Wheel, part: number, lod: number, rimFrac = 0.68, style = 0, out = 0) {
  const side = w.x < 0 ? -1 : 1;
  const c: V3 = [w.x + (lod === 2 ? side * out : 0), w.y, w.z];
  m.part = part;
  const r = w.r, hw = w.w / 2, rr = r * rimFrac;
  const fine = lod === 0 && r < 0.45;
  const seg = [fine ? 54 : 24, 14, 8][lod];
  m.use(M.rubber, 0x1a1a1b);
  if (lod === 0) {
    const sh = Math.min(0.035, (r - rr) * 0.4);
    // rounded shoulder and a bulging sidewall
    revolve(m, c, side, (fine ? [[-hw, r - 0.01], [hw - sh, r], [hw - sh * 0.3, r - sh * 0.3], [hw + 0.004, r - sh], [hw + 0.01, mix(rr, r, 0.45)], [hw - 0.004, rr]] as V2[] : [[-hw + sh, r], [hw - sh, r], [hw, r - sh * 0.7], [hw + 0.008, mix(rr, r, 0.45)], [hw - 0.004, rr]] as V2[]), seg, { uvR: r });
  } else if (lod === 1) {
    revolve(m, c, side, [[-hw, r - 0.02], [-hw + 0.03, r], [hw - 0.03, r], [hw + 0.004, r - 0.035], [hw, rr]], seg, { uvR: r });
  } else {
    revolve(m, c, side, [[-hw, r], [hw, r], [hw, rr]], seg, { uvR: r });
  }
  m.use(M.rim, style << 16);
  const dish = lod === 2 ? 0 : 0.03;
  const face = hw - 0.006;
  revolve(m, c, side, fine ? [[face, rr], [face - dish * 1.1, 0.001]] : lod === 0 ? [[face, rr], [face - dish * 0.9, rr * 0.86], [face - dish * 1.1, 0.001]]
    : lod === 1 ? [[face, rr], [face - dish, rr * 0.8], [face - dish * 0.5, 0.001]] : [[face, rr], [face, 0.001]], seg, { uvR: rr });
  if (lod < 2) { m.use(M.dark); revolve(m, c, side, [[-hw, 0.001], [-hw, fine ? r * 1.01 : rr]], lod ? 8 : 12); }
  m.part = 0;
}

/** Round 70 km/h label of a light goods vehicle, facing rearward. */
export function speedLabel(m: Mesh, x: number, y: number, z: number, r = 0.08) {
  m.use(M.sticker, 2 << 16);
  const c = m.v(x, y, z, 0, 0, 1, 0.5, 0.5), n = 12;
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a); m.v(x + u * r, y + v * r, z, 0, 0, 1, 0.5 + u * 0.5, 0.5 + v * 0.5); }
  for (let k = 0; k < n; k++) m.tri(c, c + 1 + k, c + 1 + ((k + 1) % n));
}

/** Rubber flap hanging behind a wheel from height top. */
export function mudflap(m: Mesh, w: Wheel, top: number, drop = 0.13) {
  const z = w.z + w.r + 0.06, x0 = w.x - w.w * 0.45, x1 = w.x + w.w * 0.42, y0 = Math.max(0.09, Math.min(drop, top - 0.05));
  m.use(M.solid, 0x1a1a1a);
  m.quad([x0, y0, z + 0.02], [x1, y0 + 0.015, z + 0.02], [x1, top, z], [x0, top, z], [0, 0.1, 1]);
  m.quad([x0, y0, z + 0.015], [x1, y0 + 0.015, z + 0.015], [x1, top, z - 0.005], [x0, top, z - 0.005], [0, -0.1, -1]);
}

/** Dark liner inside each arch plus an underbody. */
export function addWells(m: Mesh, h: Hull, lod: number) {
  if (lod === 2) return;
  m.use(M.liner, 0x0c0c0c);
  const seg = lod ? 7 : 12;
  h.axles.forEach((w, i) => {
    const R = h.archR[i] + 0.01;
    const inner = Math.abs(w.x) - w.w / 2 - 0.12;
    const fl = h.floor(h.s(w.z)) + 0.02;
    const a0 = Math.asin(clamp((fl - w.y) / R, -0.95, 0.9));
    for (const sd of [1, -1]) {
      const base = m.count;
      const rim: V3[] = [];
      for (let k = 0; k <= seg; k++) {
        const a = mix(a0, Math.PI - a0, k / seg), cz = -Math.cos(a), cy = Math.sin(a);
        // stay inside the body where its lower edge rises or tucks in toward the ends
        const z = w.z + cz * R, y0 = w.y + cy * R, y = Math.max(y0, h.floor(h.s(z)) + 0.02);
        let ox = h.sideX(z, y + 0.01) || Math.abs(w.x);
        ox = Math.max(inner, ox - 0.012 - (y > y0 ? 0.03 : 0));
        rim.push([ox, y, z]);
        m.v(sd * ox, y, z, 0, -cy, -cz, 0, 0, 0.8);
        m.v(sd * inner, y, z, 0, -cy, -cz, 0, 0, 0.35);
      }
      for (let k = 0; k < seg; k++) { const a = base + k * 2; m.q(a, a + 2, a + 3, a + 1); }
      const cc = m.v(sd * inner, w.y, w.z, sd, 0, 0, 0, 0, 0.3);
      for (const p of rim) m.v(sd * inner, p[1], p[2], sd, 0, 0, 0, 0, 0.3);
      for (let k = 0; k < seg; k++) m.tri(cc, cc + 1 + k, cc + 2 + k);
      // fill below the hub
      const e0 = m.v(sd * inner, Math.max(fl, rim[0][1]), rim[0][2], sd, 0, 0, 0, 0, 0.3), e1 = m.v(sd * inner, Math.max(fl, rim[seg][1]), rim[seg][2], sd, 0, 0, 0, 0, 0.3);
      m.tri(cc, e0, e1);
    }
  });
}

/** Rolled lip around each wheel arch, standing proud of the wing. */
export function addArchLips(m: Mesh, h: Hull, width: number, proud: number, mat: number, col = 0xffffff, seg = 20) {
  m.use(mat, col);
  const from = m.count;
  h.axles.forEach((w, i) => {
    const R = h.archR[i], fl = h.floor(h.s(w.z)) + 0.1, a0 = Math.asin(clamp((fl - w.y) / R, -0.9, 0.9));
    m.both(() => {
      const base = m.count;
      for (let k = 0; k <= seg; k++) {
        const a = mix(a0, Math.PI - a0, k / seg), cz = -Math.cos(a), cy = Math.sin(a);
        const taper = smooth(0, 0.2, Math.min(k, seg - k) / seg);
        const at = (r: number): V3 => { const y = w.y + cy * r, z = w.z + cz * r; return [h.sideX(z, y) || h.o.W / 2 - 0.05, y, z]; };
        const p0 = at(R + 0.004), p1 = at(R + width * 0.35), p2 = at(R + width);
        const pr = proud * taper;
        m.v(p0[0] - 0.03, p0[1] - cy * 0.006, p0[2] - cz * 0.006, 0, -cy, -cz, 0, 0, 0.5);
        m.v(p0[0] + pr * 0.6 - 0.01 * (1 - taper), p0[1], p0[2], ...norm([0.6, -cy, -cz]), 0, 0, 0.9);
        m.v(p1[0] + pr, p1[1], p1[2], 1, 0, 0);
        m.v(p2[0] - 0.002, p2[1], p2[2], ...norm([1, cy * 0.35, cz * 0.35]));
      }
      for (let k = 0; k < seg; k++) for (let j = 0; j < 3; j++) { const a = base + k * 4 + j; m.q(a, a + 4, a + 5, a + 1); }
    });
  });
  // marks lips so the shader can blend them into the body
  if (mat === M.paint) for (let i = from; i < m.count; i++) m.uv[i * 2 + 1] = 2;
}

export function addUnder(m: Mesh, h: Hull) {
  m.use(M.liner, 0x0a0a0a);
  const n = 6;
  // the underbody keeps inboard of the wheels
  const x = Math.min(h.o.W / 2 - 0.2, ...h.axles.map((w) => Math.abs(w.x) - w.w / 2 - 0.1));
  const z0 = h.zf + 0.35, z1 = h.zr - 0.3;
  for (let i = 0; i < n; i++) {
    const a = mix(z0, z1, i / n), b = mix(z0, z1, (i + 1) / n);
    const ya = h.floor(h.s(a)) + 0.03, yb = h.floor(h.s(b)) + 0.03;
    const xa = Math.min(x, h.sideX(a, ya + 0.05) - 0.06), xb = Math.min(x, h.sideX(b, yb + 0.05) - 0.06);
    m.quad([-xa, ya, a], [xa, ya, a], [xb, yb, b], [-xb, yb, b], [0, -1, 0]);
  }
}

type Proj = (u: number, v: number) => { p: V3; n: V3 } | null;

/**
 * A patch lying on the hull over the (u, v) rectangle, lifted by `lift`.
 * uvs run 0..1, x to the viewer's right.
 */
export function patch(m: Mesh, proj: Proj, u0: number, v0: number, u1: number, v1: number, lift = 0.008, nu = 4, nv = 1) {
  const mid = proj((u0 + u1) / 2, (v0 + v1) / 2);
  if (!mid) return;
  const base = m.count;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv;
    let q = proj(mix(u0, u1, s), mix(v0, v1, t));
    if (!q) {
      // walk toward the centre to find surface
      for (let k = 1; k <= 8 && !q; k++) q = proj(mix(mix(u0, u1, s), (u0 + u1) / 2, k / 8), mix(mix(v0, v1, t), (v0 + v1) / 2, k / 8));
      q ??= mid;
    }
    const p = add(q.p, scale(q.n, lift));
    m.v(p[0], p[1], p[2], q.n[0], q.n[1], q.n[2], s, t);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = base + j * (nu + 1) + i;
    m.q(a, a + 1, a + nu + 2, a + nu + 1);
  }
}

export const onFront = (h: Hull): Proj => (u, v) => h.hit([-u, v, h.zf - 0.3], [0, 0, 1], 4);
export const onRear = (h: Hull): Proj => (u, v) => h.hit([u, v, h.zr + 0.3], [0, 0, -1], 4);
/** Right flank seen from the right: viewer's right is toward the nose, so u = -z. */
export const onRight = (h: Hull): Proj => (u, v) => h.hit([h.o.W, v, -u], [-1, 0, 0], h.o.W);
export const onLeft = (h: Hull): Proj => (u, v) => h.hit([-h.o.W, v, u], [1, 0, 0], h.o.W);

/** Flat number plate. dir -1 front, +1 rear. uv.x += 2 marks the rear plate. */
export function plate(m: Mesh, x: number, y: number, z: number, dir: number, w = 0.52, hgt = 0.115, tilt = 0, lod = 0) {
  const s = dir, hw = w / 2, hh = hgt / 2;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const P = (a: number, b: number, d = 0): V3 => [x + s * a, y + b * ct, z + s * (d - b * st)];
  const n: V3 = [0, st, s * ct];
  if (lod < 2) { m.use(M.solid, 0x111111); m.box(x, y, z - s * 0.012, w + 0.012, hgt + 0.012, 0.02); }
  m.use(M.plate);
  const o = dir > 0 ? 2 : 0;
  m.quad(P(-hw, -hh, 0.002), P(hw, -hh, 0.002), P(hw, hh, 0.002), P(-hw, hh, 0.002), n, [o, 0, o + 1, 1]);
}

/** Mirror housing on the right side (mirror with both()). */
export function wingMirror(m: Mesh, at: V3, lod: number, mat: number = M.paint, col = 0xffffff, size = 1) {
  const [x, y, z] = at, k = size;
  if (lod === 2) { m.use(mat, col); m.box(x + 0.1 * k, y + 0.03, z, 0.16 * k, 0.1 * k, 0.08, 'ltb'); return; }
  m.use(M.solid, 0x161616);
  m.tube([[x - 0.06, y - 0.04, z - 0.01], [x + 0.07 * k, y, z]], [0.035 * k, 0.025 * k], lod ? 4 : 6);
  const c: V3 = [x + 0.12 * k, y + 0.035 * k, z + 0.01];
  m.use(mat, col);
  m.blob(c, [0.105 * k, 0.062 * k, 0.075 * k], lod ? 4 : 7, lod ? 8 : 12, 0.75, (p) => {
    let dz = p[2] - c[2];
    if (dz > 0) dz *= 0.35;
    return [p[0], p[1] + (p[0] - c[0]) * 0.08, c[2] + dz + (p[0] - c[0]) * 0.15];
  });
  m.use(M.mirror, 0x9aa0a6);
  const g = c[2] + 0.075 * k * 0.35 + 0.006;
  m.quad([c[0] - 0.085 * k, c[1] - 0.045 * k, g - 0.012 * k], [c[0] + 0.085 * k, c[1] - 0.035 * k, g + 0.012 * k], [c[0] + 0.08 * k, c[1] + 0.05 * k, g + 0.012 * k], [c[0] - 0.085 * k, c[1] + 0.045 * k, g - 0.012 * k], [0, 0, 1]);
  if (lod === 0) {
    m.use(M.blink);
    m.tube([0.1, 0.5, 0.85, 1.25].map((a): V3 => { const dx = Math.sin(a) * 0.1 * k; return [c[0] + dx, c[1] - 0.012 * k + dx * 0.08, c[2] - Math.cos(a) * 0.072 * k + dx * 0.15]; }), 0.008 * k, 4);
  }
}

export function handle(m: Mesh, h: Hull, z: number, y: number, mat: number = M.paint, col = 0xffffff) {
  const x = h.sideX(z, y);
  m.use(mat, col);
  m.tube([[x - 0.005, y, z - 0.1], [x + 0.022, y, z - 0.07], [x + 0.026, y, z + 0.07], [x - 0.005, y, z + 0.1]], [[0.012, 0.012], [0.013, 0.016], [0.013, 0.016], [0.012, 0.012]], 6);
}

/** Taxi roof sign. */
export function taxiSign(m: Mesh, y: number, z: number, top: number, lod: number) {
  m.group = G.taxi;
  const w = 0.44, d = 0.2, hgt = top - y;
  m.use(M.solid, 0x141414);
  if (lod < 2) m.box(0, y + 0.005, z, w, 0.04, d);
  const y0 = y + 0.02, y1 = y + hgt;
  m.use(M.taxi);
  const a = w / 2, b = w / 2 - 0.03, e = d / 2, f = d / 2 - 0.04;
  const nF = norm([0, 0.3, -1]), nB = norm([0, 0.3, 1]);
  m.quad([a, y0, z - e], [-a, y0, z - e], [-b, y1, z - f], [b, y1, z - f], nF);
  m.quad([-a, y0, z + e], [a, y0, z + e], [b, y1, z + f], [-b, y1, z + f], nB);
  m.use(M.gloss, 0x2a2a2a);
  m.quad([-b, y1, z + f], [b, y1, z + f], [b, y1, z - f], [-b, y1, z - f], [0, 1, 0]);
  m.quad([a, y0, z + e], [a, y0, z - e], [b, y1, z - f], [b, y1, z + f], norm([1, 0.3, 0]));
  m.quad([-a, y0, z - e], [-a, y0, z + e], [-b, y1, z + f], [-b, y1, z - f], norm([-1, 0.3, 0]));
  m.group = 0;
}

export function lightbar(m: Mesh, y: number, z: number, w: number, hgt: number, lod: number, both = 0) {
  const d = 0.24;
  m.use(M.solid, 0x222222);
  if (lod < 2) { m.box(0.4, y, z, 0.08, 0.06, 0.16); m.box(-0.4, y, z, 0.08, 0.06, 0.16); }
  const cy = y + 0.02 + hgt / 2;
  // facing forward: driver's right is red on many SPF cars; left blue
  m.use(M.beacon, both === 1 ? 0x1040ff : 0xff2010);
  m.box(w * 0.3, cy, z, w * 0.4, hgt, d);
  m.use(M.beacon, 0x1040ff);
  m.box(-w * 0.3, cy, z, w * 0.4, hgt, d);
  m.use(M.gloss, 0xd8d8d8);
  m.box(0, cy, z, w * 0.2, hgt, d);
}

/** Lettering on both flanks, centred at z. */
export function flankDecal(m: Mesh, h: Hull, z: number, y: number, w: number, hgt: number, group: number, lod: number) {
  m.group = group;
  m.use(M.decal);
  const nu = [6, 3, 1][lod], nv = [2, 1, 1][lod], lift = [0.006, 0.014, 0.04][lod];
  patch(m, onRight(h), -z - w / 2, y - hgt / 2, -z + w / 2, y + hgt / 2, lift, nu, nv);
  patch(m, onLeft(h), z - w / 2, y - hgt / 2, z + w / 2, y + hgt / 2, lift, nu, nv);
  m.group = 0;
}
