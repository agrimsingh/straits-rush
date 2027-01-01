/** Small indexed mesh builder for the shared marine material. */
import * as THREE from 'three';

/** Shading roles understood by material.ts. */
export const enum Role {
  Plain = 0, Band = 1, Led = 2, Cloth = 3, Lamp = 4, Cells = 5, Cargo = 6, Cabin = 7, Hull = 8, Crew = 9,
  /** Tinted per ship. */ Paint = 10,
  /** Navigation light: dark by day. */ Nav = 11,
  /** Lit cabin backdrop, present only after dusk. */ Backlit = 12,
  /** Dark glazing. */ Glass = 13,
  /** Varnished timber with procedural grain; `metal` carries the grain code. */ Timber = 14,
  /** Registration decal picked per boat. */ Reg = 15,
  /** Rows of cabin windows on a large ship. */ Decks = 16,
  /** Framed glazing on a ferry. */ Panes = 17,
  /** Ribbed paper lantern. */ Lantern = 18,
  /** Painted hull plating with seams. */ Plate = 19,
  /** Rubber rubbing strake. */ Rubber = 20,
  /** Pale painted roof. */ Roof = 21,
  /** Anti-slip deck. */ Mat = 22,
  /** A head; `metal` is the angle around it and `glow` the style and height. */ Head = 23,
  /** Cut-out slats for distant railings and benches; `metal` is the pitch in metres, negative for level slats. */ Slats = 24,
  /** Coloured LED line under the strake, lit on some boats. */ HullLed = 25,
  /** Painted red stripe. */ Trim = 26,
  /** Digits-only registration decals. */ Num = 27, NumStack = 28,
  /** Life ring; `metal` is the turn around it. */ Ring = 29,
  /** Painted ceiling panel. */ Ceiling = 30,
}
/** Analytic baked-light rigs in material.ts. */
export const enum Rig { Flat = 0, Bumboat = 1, Catamaran = 2, Ship = 3, /** The rideable bumboat. */ Cabin = 4 }

interface Surf { c: THREE.Color; rough: number; metal: number; glow: number; role: number; cover: number; uv: [number, number, number, number] }
export type V3 = [number, number, number];
/** A figure baked into a hull, kept in `userData.aboard` so that another layer can take its place. */
export interface Aboard { x: number; y: number; z: number; yaw: number; seat: number; occ: number; crew: boolean; /** Range of the index buffer. */ from: number; to: number }

export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; surf: number[] = []; idx: number[] = [];
  s: Surf = { c: new THREE.Color(1, 1, 1), rough: 0.6, metal: 0, glow: 0, role: 0, cover: 0, uv: [0, 0, 0, 0] };
  /** Optional occupancy threshold encoded for passengers: hidden when the boat's fill is lower. */
  occ = 0;
  /** Idle-motion weight 0..1 for the vertices that follow. */
  sway = 0;
  anim: number[] = [];
  rig: number = 0;
  aboard: Aboard[] = [];

  m(color: number, rough = 0.6, o: { metal?: number; glow?: number; role?: number; cover?: number; uv?: [number, number, number, number] } = {}) {
    this.s = { c: new THREE.Color(color), rough, metal: o.metal ?? 0, glow: o.glow ?? 0, role: o.role ?? 0, cover: o.cover ?? this.cover, uv: o.uv ?? this.tex };
    return this;
  }
  cover = 0;
  tex: [number, number, number, number] = [0, 0, 0, 0];
  get count() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }

  v(p: V3, n: V3, u = 0, w = 0): number {
    const s = this.s, i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(s.c.r, s.c.g, s.c.b);
    this.uv.push(s.uv[0] + (s.uv[2] - s.uv[0]) * u, s.uv[1] + (s.uv[3] - s.uv[1]) * w);
    // Packing: integer part of x is shelter in eighths, of w is the role; fraction of w is occupancy.
    this.surf.push(Math.round(s.cover * 8) + Math.min(0.98, s.rough), s.metal, s.glow, s.role + this.occ * 0.9);
    this.anim.push(this.sway, this.rig);
    return i;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }

  /** Flat quad, counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3) {
    const n = normal(a, b, d);
    const i = this.v(a, n, 0, 0); this.v(b, n, 1, 0); this.v(c, n, 1, 1); this.v(d, n, 0, 1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad turned to face along `hint`. */
  face(hint: V3, a: V3, b: V3, c: V3, d: V3) {
    const n = normal(a, b, d);
    if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) this.quad(a, d, c, b); else this.quad(a, b, c, d);
  }
  /** Both sides of a quad. */
  card(a: V3, b: V3, c: V3, d: V3) { this.quad(a, b, c, d); this.quad(b, a, d, c); }
  /** Multiply the colour of vertices from `from` on. */
  shade(from: number, k: (x: number, y: number, z: number) => number) {
    for (let i = from * 3; i < this.pos.length; i += 3) { const s = k(this.pos[i], this.pos[i + 1], this.pos[i + 2]); this.col[i] *= s; this.col[i + 1] *= s; this.col[i + 2] *= s; }
  }
  /** Flat polygon fan. */
  fan(p: V3[]) {
    const n = normal(p[0], p[1], p[p.length - 1]), i = this.count;
    for (const q of p) this.v(q, n, 0.5, 0.5);
    for (let k = 1; k + 1 < p.length; k++) this.tri(i, i + k, i + k + 1);
  }
  /** Box from min/max corners. `skip` drops faces: 1 -y, 2 +y, 4 ±z, 8 ±x. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 1) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (z0 > z1) [z0, z1] = [z1, z0];
    { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; this.grain(dx >= dy && dx >= dz ? 0 : dz >= dy ? 2 : 1); }
    if (!(skip & 4)) { this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); }
    if (!(skip & 8)) { this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); }
    if (!(skip & 2)) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!(skip & 1)) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  /** Centred box. */
  cbox(x: number, y: number, z: number, w: number, h: number, d: number, skip = 1) { this.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, skip); }

  /** Varnished timber. Grain follows each piece unless `axis` is given: 0 x, 1 y, 2 z, 3 planks along z, 4 planks along x, 5 boards along y. */
  timber(color: number, axis = -1, cover?: number, rough = 0.32) {
    this.m(color, rough, { role: Role.Timber, metal: Math.max(0, axis), cover });
    this.auto = axis < 0; this.piece++;
    return this;
  }
  private auto = false; private piece = 0;
  private grain(axis: number) {
    if (this.s.role !== Role.Timber) return;
    this.piece++;
    const a = this.auto ? axis : Math.floor(this.s.metal);
    this.s.metal = a + 0.1 + ((this.piece * 0.618) % 1) * 0.8;
  }
  /**
   * A member running from a to b with a w by h section and chamfered edges. `up` orients the h axis.
   * Chamfers share normals with their faces so edges catch a soft highlight.
   */
  beam(a: V3, b: V3, w: number, h: number, c = 0.008, up: V3 = [0, 1, 0], caps = true) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = B.clone().sub(A), len = D.length(); D.normalize();
    const U = new THREE.Vector3(...up); if (Math.abs(U.dot(D)) > 0.95) U.set(0, 0, 1);
    const R = D.clone().cross(U).normalize(); U.crossVectors(R, D);
    const ax = Math.abs(D.x), ay = Math.abs(D.y), az = Math.abs(D.z);
    this.grain(ax > ay && ax > az ? 0 : ay > az ? 1 : 2);
    const hw = w / 2, hh = h / 2; c = Math.min(c, hw * 0.6, hh * 0.6);
    const sec: [number, number, number, number][] = c > 0
      ? [[hw, -hh + c, 1, 0], [hw, hh - c, 1, 0], [hw - c, hh, 0, 1], [-hw + c, hh, 0, 1], [-hw, hh - c, -1, 0], [-hw, -hh + c, -1, 0], [-hw + c, -hh, 0, -1], [hw - c, -hh, 0, -1]]
      : [[hw, -hh, 1, 0], [hw, hh, 1, 0], [hw, hh, 0, 1], [-hw, hh, 0, 1], [-hw, hh, -1, 0], [-hw, -hh, -1, 0], [-hw, -hh, 0, -1], [hw, -hh, 0, -1]];
    const at = (t: number, x: number, y: number): V3 => [A.x + D.x * t + R.x * x + U.x * y, A.y + D.y * t + R.y * x + U.y * y, A.z + D.z * t + R.z * x + U.z * y];
    const i0 = this.count;
    for (const [x, y, nx, ny] of sec) {
      const n: V3 = [R.x * nx + U.x * ny, R.y * nx + U.y * ny, R.z * nx + U.z * ny];
      this.v(at(0, x, y), n); this.v(at(len, x, y), n);
    }
    for (let k = 0; k < 8; k++) {
      if (c <= 0 && k % 2) continue;
      const p = i0 + k * 2, q = i0 + ((k + 1) % 8) * 2;
      this.idx.push(p, q + 1, q, p, p + 1, q + 1);
    }
    if (caps) for (const f of [0, 1]) {
      const n: V3 = f ? [D.x, D.y, D.z] : [-D.x, -D.y, -D.z], j = this.count, ring = c > 0 ? sec : sec.filter((_, k) => k % 2 === 0);
      for (const [x, y] of ring) this.v(at(f * len, x, y), n);
      for (let k = 1; k + 1 < ring.length; k++) f ? this.tri(j, j + k + 1, j + k) : this.tri(j, j + k, j + k + 1);
    }
  }
  /** Axis-aligned chamfered block running along its longest side. */
  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.008) {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), dz = Math.abs(z1 - z0), x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2;
    if (dx >= dy && dx >= dz) this.beam([x0, y, z], [x1, y, z], dz, dy, c);
    else if (dz >= dy) this.beam([x, y, z0], [x, y, z1], dx, dy, c);
    else this.beam([x, y0, z], [x, y1, z], dx, dz, c, [0, 0, 1]);
  }
  /** Surface of revolution about the vertical through c, from a profile of [radius, height] going up. */
  lathe(c: V3, prof: [number, number][], seg = 12) {
    this.grid(prof.map(([r, y]) => Array.from({ length: seg + 1 }, (_, k) => { const t = (k / seg) * Math.PI * 2; return [c[0] + Math.sin(t) * r, c[1] + y, c[2] + Math.cos(t) * r] as V3; })));
  }

  /** Tapered tube between two points. */
  tube(a: V3, b: V3, r0: number, r1 = r0, seg = 6, caps = false) {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A).normalize();
    const U = new THREE.Vector3(Math.abs(D.y) > 0.9 ? 1 : 0, Math.abs(D.y) > 0.9 ? 0 : 1, 0).cross(D).normalize(), W = D.clone().cross(U);
    const i0 = this.count;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const n: V3 = [U.x * c + W.x * s, U.y * c + W.y * s, U.z * c + W.z * s];
      this.v([a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0], n, k / seg, 0);
      this.v([b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1], n, k / seg, 1);
      if (k < seg) { const q = i0 + k * 2; this.idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    }
    if (caps) for (const [p, r, f] of [[a, r0, -1], [b, r1, 1]] as [V3, number, number][]) {
      const n: V3 = [D.x * f, D.y * f, D.z * f], c0 = this.v(p, n);
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
        this.v([p[0] + U.x * c + W.x * s, p[1] + U.y * c + W.y * s, p[2] + U.z * c + W.z * s], n);
        if (k < seg) f > 0 ? this.tri(c0, c0 + 1 + k, c0 + 2 + k) : this.tri(c0, c0 + 2 + k, c0 + 1 + k);
      }
    }
  }
  /** Torus around axis given by `axis`, optional alternating colour callback per segment. */
  torus(c: V3, R: number, r: number, axis: 'x' | 'y' | 'z', seg = 10, side = 5, alt?: (k: number) => void) {
    const i0 = this.count;
    const map = (a: number, b: number, d: number): V3 => (axis === 'z' ? [a, b, d] : axis === 'x' ? [d, a, b] : [b, d, a]);
    for (let k = 0; k <= seg; k++) {
      alt?.(k);
      const t = (k / seg) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t);
      for (let j = 0; j < side; j++) {
        const q = ((j + 0.5) / side) * Math.PI * 2, cq = Math.cos(q), sq = Math.sin(q);
        const n = map(ct * cq, st * cq, sq), o = map(ct * R, st * R, 0);
        this.v([c[0] + o[0] + n[0] * r, c[1] + o[1] + n[1] * r, c[2] + o[2] + n[2] * r], n, k / seg, j / side);
      }
      if (k < seg) for (let j = 0; j < side; j++) {
        const a = i0 + k * side + j, b = i0 + k * side + ((j + 1) % side), d = a + side, e = b + side;
        this.idx.push(a, d, e, a, e, b);
      }
    }
  }
  blob(c: V3, rx: number, ry: number, rz: number, seg = 6, rings = 4) {
    const i0 = this.count;
    for (let j = 0; j <= rings; j++) {
      const p = (j / rings) * Math.PI, y = -Math.cos(p), r = Math.sin(p);
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, x = Math.sin(t) * r, z = Math.cos(t) * r;
        this.v([c[0] + x * rx, c[1] + y * ry, c[2] + z * rz], [x, y, z], k / seg, j / rings);
        if (j < rings && k < seg) { const a = i0 + j * (seg + 1) + k, b = a + seg + 1; this.idx.push(a, a + 1, b + 1, a, b + 1, b); }
      }
    }
  }
  /** Smooth strip grid: rows[j][i] -> {p, u, v}. Faces point along (di x dj). */
  grid(rows: V3[][], uvs?: [number, number][][], flip = false) {
    const i0 = this.count, nj = rows.length, ni = rows[0].length;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      A.fromArray(rows[j][Math.min(ni - 1, i + 1)]).sub(C.fromArray(rows[j][Math.max(0, i - 1)]));
      B.fromArray(rows[Math.min(nj - 1, j + 1)][i]).sub(C.fromArray(rows[Math.max(0, j - 1)][i]));
      A.cross(B).normalize(); if (flip) A.negate();
      const t = uvs?.[j][i] ?? [i / Math.max(1, ni - 1), j / Math.max(1, nj - 1)];
      this.v(rows[j][i], [A.x, A.y, A.z], t[0], t[1]);
      if (i < ni - 1 && j < nj - 1) {
        const a = i0 + j * ni + i, b = a + 1, d = a + ni, e = d + 1;
        if (flip) this.idx.push(a, e, b, a, d, e); else this.idx.push(a, b, e, a, e, d);
      }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 4));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.anim, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    if (this.aboard.length) g.userData.aboard = this.aboard;
    return g;
  }
}
function normal(a: V3, b: V3, d: V3): V3 {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
