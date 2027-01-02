// Compact stand-ins for the plain number arrays that tree batches are gathered in.
import * as THREE from 'three';
import { indexArray, narrow } from '../../../world/vegetation/gpumem/narrow';
import { List, type Store } from './scratch';
import { dressingSave } from './stats';

/** Positions and coordinates keep full precision so the narrowed result is unchanged. */
export class TreeBatch {
  P = new List(Float64Array); U = new List(Float32Array);
  L = new List(Uint8Array); M = new List(Uint8Array); I = new List(Uint32Array);

  static make() { return dressingSave() ? new TreeBatch() : null; }

  reserve(verts: number, indices: number) {
    this.P.room(verts * 3); this.U.room(verts * 2); this.L.room(verts * 4); this.M.room(verts * 4); this.I.room(indices);
  }

  /** Fills `g` as the plain path does and returns the narrowed ranges and the index list. */
  finish(g: THREE.BufferGeometry, lean: boolean, verts: number) {
    const P = this.P.view(), U = this.U.view();
    let p = null as ReturnType<typeof narrow> | null, u = p;
    if (lean) {
      p = narrow(P, 3, 4); u = narrow(U, 2);
      g.setAttribute('position', new THREE.BufferAttribute(p.data, 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(u.data, 2, true));
    } else {
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(this.U.take(), 2));
    }
    g.setAttribute('nbL', new THREE.BufferAttribute(this.L.take(), 4, true));
    g.setAttribute('nbM', new THREE.BufferAttribute(this.M.take(), 4, true));
    const all = indices(this.I, verts);
    this.P.free(); this.U.free(); this.L.free(); this.M.free(); this.I.free();
    return { p: p!, u: u!, all };
  }
}

function indices(I: List<Uint32Array>, verts: number) {
  const out = indexArray(verts, I.n);
  out.set(I.view());
  return out;
}

/** `push` onto a typed list, so gathering code written for plain arrays can fill it. */
class Sink<T extends Store> extends List<T> {
  push(a: number, b?: number, c?: number, d?: number) {
    const o = this.room(4), i = this.n;
    o[i] = a;
    if (b === undefined) { this.n = i + 1; return; }
    o[i + 1] = b;
    if (c === undefined) { this.n = i + 2; return; }
    o[i + 2] = c;
    if (d === undefined) { this.n = i + 3; return; }
    o[i + 3] = d; this.n = i + 4;
  }
  get length() { return this.n; }
}

/** The same for the park trees, which keep per-tree values in a table. */
export class ParkBatch {
  readonly P = new Sink(Float32Array); readonly U = new Sink(Float64Array);
  readonly L = new Sink(Uint8Array); readonly R = new Sink(Int8Array); readonly I = new Sink(Uint32Array); readonly who = new Sink(Uint16Array);

  static make(trees: number) { return dressingSave() && trees < 65536 ? new ParkBatch() : null; }

  /** The sinks in the shape of the plain arrays. Only `push` and `length` are supported. */
  lists() { const c = (s: unknown) => s as number[]; return { P: c(this.P), U: c(this.U), L: c(this.L), Rl: c(this.R), I: c(this.I), who: c(this.who) }; }

  finish(g: THREE.BufferGeometry, n: number) {
    const P = this.P.a, who = this.who.a, Q = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) { Q[v * 4] = P[v * 3]!; Q[v * 4 + 1] = P[v * 3 + 1]!; Q[v * 4 + 2] = P[v * 3 + 2]!; Q[v * 4 + 3] = who[v]!; }
    g.setAttribute('nfP', new THREE.BufferAttribute(Q, 4));
    const U = this.U.view();
    if (U.every((u) => u >= 0 && u <= 1)) {
      const q = new Uint16Array(U.length);
      for (let i = 0; i < U.length; i++) q[i] = Math.round(U[i]! * 65535);
      g.setAttribute('nfU', new THREE.BufferAttribute(q, 2, true));
    } else g.setAttribute('nfU', new THREE.BufferAttribute(Float32Array.from(U), 2));
    g.setAttribute('nfL', new THREE.BufferAttribute(this.L.take(), 4, true));
    g.setAttribute('nfR', new THREE.BufferAttribute(this.R.take(), 4, true));
    const all = indices(this.I, n);
    for (const l of [this.P, this.U, this.L, this.R, this.I, this.who]) l.free();
    return all;
  }
}
