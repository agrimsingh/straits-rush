/** Leaves out the people of a laid-out grandstand crowd that cannot show: those beside the view and those tucked behind their group. */
import * as THREE from 'three';
import { IA } from './material';

/** Metres the camera may move and radians it may turn before the list is sifted again. The lens may widen by 1.5 degrees. */
const MOVE = 1.5, TURN = 0.04, SLACK = TURN + 0.02, COS = Math.cos(TURN / 2);
/** Radius around a body's middle that holds all of it, motion included. */
const BODY_R = 1.6;
/** Floats kept per group: middle x z, row x z, yaw, side, scale, half span, pitch, length, furthest member, height. */
const GS = 12;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

export interface Sifted { data: Float32Array; n: number; flush(): void }
interface Held { B: Sifted; all: Float32Array; n: number; groups: Float64Array; ends: Int32Array; count: number; keep: Uint8Array }

/** Where the crowd's vertex shader (material.ts) puts the members of one group, seen from one spot. */
export class Seat {
  private mx = 0; private mz = 0; private ax = 0; private az = 0; private co = 0; private si = 0;
  private seen = 1; private deep = 0; private half = 0; private pitch = 1; private whole = 0; private s = 1;
  private fit = 1; private shown = 0; private rel = 0; private far = 0;
  x = 0; z = 0;

  constructor(private T: THREE.Vector4, private F: THREE.Vector4) {}

  /** Writes the constants of the group that the person at `o` belongs to. */
  static group(D: Float32Array, o: number, G: Float64Array, g = 0) {
    const s = D[o + 3]!, yaw = D[o + 4]!, side = Math.sign(D[o + 6]!), rx = side * Math.cos(yaw), rz = -side * Math.sin(yaw);
    G[g] = D[o]! - rx * D[o + 20]!; G[g + 1] = D[o + 2]! - rz * D[o + 20]!; G[g + 2] = rx; G[g + 3] = rz;
    G[g + 4] = yaw; G[g + 5] = side; G[g + 6] = s; G[g + 7] = D[o + 22]!; G[g + 8] = D[o + 23]! * s; G[g + 9] = D[o + 19]! * s;
    G[g + 10] = Math.abs(D[o + 20]!); G[g + 11] = D[o + 1]!;
    return G;
  }

  /** No member is put further than this from the group's middle. */
  reach(G: Float64Array, g: number) {
    return Math.max(G[g + 10]!, Math.hypot((G[g + 9]! * 0.5 + G[g + 8]! * 0.3) * this.F.z, G[g + 7]! * Math.abs(this.T.z) + 0.3));
  }

  private turnAt(rel: number) { const T = this.T; return T.x + clamp((rel - T.x) * T.y, -T.w, T.w); }
  private fitAt(seen: number) { return clamp((2 * this.half * seen) / (this.whole + this.pitch), this.F.y, this.F.z); }
  private shownAt(seen: number, fit: number) { return clamp((2 * this.half * seen) / fit - this.pitch * (1 - this.F.w), 0, this.whole); }

  /** Faces group `g` toward a camera at (cx, cz). */
  face(G: Float64Array, g: number, cx: number, cz: number) {
    this.mx = G[g]!; this.mz = G[g + 1]!;
    const rx = G[g + 2]!, rz = G[g + 3]!, side = G[g + 5]!, dx = cx - this.mx, dz = cz - this.mz;
    this.s = G[g + 6]!; this.half = G[g + 7]!; this.pitch = G[g + 8]!; this.whole = G[g + 9]!;
    this.far = Math.sqrt(dx * dx + dz * dz);
    this.rel = wrap(Math.atan2(dx, dz) - G[g + 4]!) * -side;
    const face = G[g + 4]! - side * this.turnAt(this.rel);
    this.co = Math.cos(face); this.si = Math.sin(face); this.ax = side * this.co; this.az = -side * this.si;
    this.seen = Math.max(rx * this.ax + rz * this.az, 0.12); this.deep = rx * this.si + rz * this.co;
    this.fit = this.fitAt(this.seen); this.shown = this.shownAt(this.seen, this.fit);
  }

  /** 0 while the member `u` metres across the photograph shows in full, 1 once hidden behind the group. */
  over(u: number, shown = this.shown) {
    const t = clamp((u * this.s - shown) / (this.pitch * 0.7), 0, 1);
    return t * t * (3 - 2 * t) * this.F.x;
  }

  /** The most of the group that can show while the camera stays within `move` metres. */
  widest(move: number) {
    if (this.far <= move) return this.whole;
    const d = Math.asin(move / this.far);
    if (Math.abs(this.rel) + d >= Math.PI) return this.whole;
    const a = this.turnAt(this.rel - d), b = this.turnAt(this.rel + d), lo = Math.min(a, b), hi = Math.max(a, b);
    const seen = Math.max(Math.cos(clamp(0, lo, hi)), 0.12);
    return Math.max(this.shown, this.shownAt(seen, this.fitAt(seen)));
  }

  /** Puts the member at `o` of `D` in place. */
  place(D: Float32Array, o: number, over: number) {
    const x = D[o]!, z = D[o + 2]!, k = this.F.x;
    const lat = (Math.min(D[o + 21]! * this.s, this.shown + this.pitch * 0.3) - this.shown * 0.5) * this.fit;
    const along = clamp(lat / this.seen, -this.half, this.half) * this.deep * this.T.z - over * 0.3;
    this.x = x + (this.mx + this.ax * lat + this.si * along - x) * k;
    this.z = z + (this.mz + this.az * lat + this.co * along - z) * k;
  }
}

export class Sieve {
  private held: Held[];
  private seat: Seat;
  private frustum = new THREE.Frustum();
  private M = new THREE.Matrix4();
  private eye = new THREE.Vector3();
  private was = new THREE.Vector3();
  private wasQ = new THREE.Quaternion();
  private fov = 0;
  private aspect = 0;
  private whole = false;
  /** Triangles kept. */
  triangles = 0;

  /** `several` tells whether more than one camera draws the crowd, which then stays whole. */
  constructor(batches: Sifted[], turn: THREE.Vector4, fit: THREE.Vector4, private several: () => boolean = () => false) {
    this.held = batches.map((B) => {
      const cap = B.data.length / IA;
      return { B, all: new Float32Array(B.data.length), n: 0, groups: new Float64Array(cap * GS), ends: new Int32Array(cap), count: 0, keep: new Uint8Array(cap) };
    });
    this.seat = new Seat(turn, fit);
  }

  /** Takes over what was just written to the batches. */
  take(cam: THREE.PerspectiveCamera) {
    for (const h of this.held) {
      const A = h.all, G = h.groups;
      h.n = h.B.n; h.count = 0;
      A.set(h.B.data.subarray(0, h.n * IA));
      for (let i = 0, o = 0; i < h.n; i++, o += IA) {
        const g = (h.count - 1) * GS, p = o - IA;
        // Members of one group follow one another.
        if (i > 0 && A[o + 4] === A[p + 4] && A[o + 3] === A[p + 3] && A[o + 6] === A[p + 6] && A[o + 1] === A[p + 1] && A[o + 19] === A[p + 19] && A[o + 22] === A[p + 22] && A[o + 23] === A[p + 23]
          && Math.abs(A[o]! - G[g + 2]! * A[o + 20]! - G[g]!) + Math.abs(A[o + 2]! - G[g + 3]! * A[o + 20]! - G[g + 1]!) < 0.01) G[g + 10] = Math.max(G[g + 10]!, Math.abs(A[o + 20]!));
        else Seat.group(A, o, G, h.count++ * GS);
        h.ends[h.count - 1] = i + 1;
      }
    }
    this.sift(cam, true);
  }

  /** Sifts again once the camera has moved on. Returns whether the batches changed. */
  follow(cam: THREE.PerspectiveCamera) {
    cam.getWorldPosition(this.eye);
    if (this.eye.distanceToSquared(this.was) < MOVE * MOVE && Math.abs(cam.quaternion.dot(this.wasQ)) > COS && Math.abs(cam.fov - this.fov) < 1.5 && cam.aspect === this.aspect && this.several() === this.whole) return false;
    return this.sift(cam, false);
  }

  private sift(cam: THREE.PerspectiveCamera, fresh: boolean) {
    cam.updateMatrixWorld();
    const e = cam.getWorldPosition(this.eye), S = this.seat;
    this.was.copy(e); this.wasQ.copy(cam.quaternion); this.fov = cam.fov; this.aspect = cam.aspect; this.whole = this.several();
    this.frustum.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // Only the side planes: a mirror on the water sees the same sides but other tops and bottoms.
    const L = this.frustum.planes[0]!, R = this.frustum.planes[1]!;
    const lx = L.normal.x, ly = L.normal.y, lz = L.normal.z, lc = L.constant, rx = R.normal.x, ry = R.normal.y, rz = R.normal.z, rc = R.constant;
    let changed = fresh;
    this.triangles = 0;
    for (const h of this.held) {
      const A = h.all, G = h.groups, K = h.keep;
      let moved = fresh;
      for (let c = 0, i = 0; c < h.count; c++) {
        const g = c * GS, end = h.ends[c]!, s = G[g + 6]!, y = G[g + 11]! + s, gx = G[g]!, gz = G[g + 1]!;
        const body = BODY_R * Math.max(1, s) + MOVE, reach = S.reach(G, g);
        const span = body + reach + (Math.sqrt((gx - e.x) ** 2 + (gz - e.z) ** 2) + reach) * SLACK;
        const l = lx * gx + ly * y + lz * gz + lc, r = rx * gx + ry * y + rz * gz + rc;
        const out = !this.whole && (l < -span || r < -span), inside = l > span && r > span;
        if (!this.whole && !out) S.face(G, g, e.x, e.z);
        let wide = -1;
        for (; i < end; i++) {
          const o = i * IA;
          let k = out ? 0 : 1;
          if (k && !this.whole) {
            const u = A[o + 21]!, over = S.over(u);
            if (over > 0.98) {
              if (wide < 0) wide = S.widest(MOVE);
              if (S.over(u, wide) > 0.98) k = 0;
            }
            if (k && !inside) {
              S.place(A, o, over);
              const x = S.x, z = S.z, m = body + Math.sqrt((x - e.x) ** 2 + (z - e.z) ** 2) * SLACK;
              if (lx * x + ly * y + lz * z + lc < -m || rx * x + ry * y + rz * z + rc < -m) k = 0;
            }
          }
          if (K[i] !== k) { K[i] = k; moved = true; }
          if (k) this.triangles += A[o + 17]!;
        }
      }
      if (!moved) continue;
      changed = true;
      const B = h.B, D = B.data;
      let n = 0;
      for (let i = 0; i < h.n; i++) {
        if (!K[i]) continue;
        const o = i * IA, w = n++ * IA;
        for (let k = 0; k < IA; k++) D[w + k] = A[o + k]!;
      }
      B.n = n; B.flush();
    }
    return changed;
  }
}
