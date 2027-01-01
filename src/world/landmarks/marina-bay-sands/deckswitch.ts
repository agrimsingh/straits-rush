// Two SkyPark decks share the landmark's meshes. Each mesh that holds either lays its indices out as
// [earlier deck][shared][rebuilt deck], so one draw range shows one deck. The ranges travel as plain data
// in userData, which worker builds carry to the main thread.
import * as THREE from 'three';
import type { MeshBuilder } from '../_kit/builder';
import { reduceCaster } from '../_kit/bake/caster';
import { DECK } from './layout';

/** Index counts of the three runs. */
export interface DeckRuns { old: number; shared: number; next: number }

interface Grow { a: Uint32Array; n: number }
interface Bucket { idx: Grow }
interface Inner { part: { buckets: Map<string, Bucket> }; parts: Map<string, { name: string; bake?: unknown; buckets: Map<string, Bucket> }>; details: Map<string, { b: MeshBuilder }> }
const inner = (b: MeshBuilder) => b as unknown as Inner;

const bucketsOf = (b: MeshBuilder): Bucket[] => {
  const I = inner(b), out = [...I.part.buckets.values()];
  for (const d of I.details.values()) for (const p of inner(d.b).parts.values()) out.push(...p.buckets.values());
  return out;
};

/** Records which indices belong to which deck while a level builds. */
export class DeckRecorder {
  private runs = new Map<Bucket, { old: [number, number]; next: [number, number] }>();
  constructor(private b: MeshBuilder) {}
  record(which: 'old' | 'next', fn: () => void) {
    const from = new Map(bucketsOf(this.b).map((k) => [k, k.idx.n]));
    fn();
    for (const k of bucketsOf(this.b)) {
      const a = from.get(k) ?? 0;
      if (k.idx.n === a) continue;
      let r = this.runs.get(k);
      if (!r) this.runs.set(k, (r = { old: [0, 0], next: [0, 0] }));
      r[which] = r[which][1] > r[which][0] ? [r[which][0], k.idx.n] : [a, k.idx.n];
    }
  }
  /** Tag the meshes once they exist. */
  install() {
    const b = this.b, finish = b.finish.bind(b), runs = this.runs;
    b.finish = () => {
      const root = finish();
      const I = inner(b), list: { k: Bucket; baked: boolean }[] = [];
      const take = (B: Inner, baked: (p: { bake?: unknown }) => boolean) => {
        for (const p of B.parts.values()) for (const k of p.buckets.values()) if (k.idx.n) list.push({ k, baked: baked(p) });
      };
      take(I, (p) => !!p.bake);
      for (const d of I.details.values()) take(inner(d.b), () => false);
      const meshes = root.children.flatMap((c) => (c.userData.lmGroup ? c.children : [c])).filter((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.attributes.lmInfo) as THREE.Mesh[];
      if (meshes.length !== list.length) { console.warn('[skypark] deck switch skipped'); return root; }
      list.forEach(({ k, baked }, i) => {
        const r = runs.get(k);
        if (!r) return;
        const g = meshes[i].geometry, ix = g.index!.array as Uint32Array;
        const [o0, o1] = r.old, [n0, n1] = r.next;
        if (baked) {
          // The bake is keyed to this order. The earlier deck closes the buffer, so a prefix hides it.
          if (o1 !== ix.length || n1 > n0) { console.warn('[skypark] unexpected order in baked deck'); return; }
          meshes[i].userData.deckRuns = { old: o1 - o0, shared: o0, next: 0, tail: true };
        } else {
          const out = new Uint32Array(ix.length);
          let w = 0;
          const put = (a: number, c: number) => { out.set(ix.subarray(a, c), w); w += c - a; };
          put(o0, o1);
          const cuts = [[o0, o1], [n0, n1]].filter(([a, c]) => c > a).sort((x, y) => x[0] - y[0]);
          let at = 0;
          for (const [a, c] of cuts) { put(at, a); at = c; }
          put(at, ix.length);
          put(n0, n1);
          ix.set(out);
          meshes[i].userData.deckRuns = { old: o1 - o0, shared: ix.length - (o1 - o0) - (n1 - n0), next: n1 - n0 };
        }
        showDeck(meshes[i], true);
      });
      return root;
    };
  }
}

type Runs = DeckRuns & { tail?: boolean };
function rangeOf(r: Runs, on: boolean): [number, number] {
  if (r.tail) return [0, on ? r.shared : r.shared + r.old];
  return on ? [r.old, r.shared + r.next] : [0, r.old + r.shared];
}

function showDeck(m: THREE.Mesh, on: boolean) {
  const r = m.userData.deckRuns as Runs | undefined;
  if (!r) return;
  const g = m.geometry, [start, count] = rangeOf(r, on);
  g.setDrawRange(start, count);
  m.visible = count > 0;
  // The rebuilt deck draws every surface through one costly program, so its depth goes down first. The only
  // vertices that program moves are lamps, which have no area in the buffer.
  if (m.userData.lmDetail && (m.material as THREE.Material).polygonOffset) m.userData.depthVouched = on;
  if (m.userData.lmDetail?.shadow && m.castShadow) {
    m.onBeforeShadow = (_r, _o, _c, cam) => { const o = cam as THREE.OrthographicCamera; if (o.isOrthographicCamera && (o.right - o.left) / 2 > 35) g.setDrawRange(0, 0); };
    m.onAfterShadow = () => g.setDrawRange(start, count);
  }
}

/** Show one deck on every mesh of a level. */
export function switchDeck(root: THREE.Object3D, on: boolean) {
  for (const c of root.children) if (c.userData.deckRuns) showDeck(c as THREE.Mesh, on);
  (root.userData.deckCaster as ((on: boolean) => void) | undefined)?.(on);
}

/** Triangles each deck may add to the shadow caster. */
const CASTER_DECK = 5000;

/**
 * The shadow caster is merged from the whole coarser level, both decks included. Replace what stands on the deck
 * with one set per deck.
 */
export function splitCaster(near: THREE.Object3D, far: THREE.Object3D, on: boolean) {
  const proxy = near.children.find((c) => c.userData.lmProxy) as THREE.Mesh | undefined;
  if (!proxy || near.userData.deckCaster) return;
  const g = proxy.geometry, P = g.attributes.position?.array as Float32Array | undefined, I = g.index?.array as Uint32Array | undefined;
  if (!P?.length || !I?.length) return;
  const cut = DECK - 0.3;
  const shared: number[] = [];
  for (let i = 0; i < I.length; i += 3) {
    if (Math.min(P[I[i] * 3 + 1], P[I[i + 1] * 3 + 1], P[I[i + 2] * 3 + 1]) > cut) continue;
    shared.push(I[i], I[i + 1], I[i + 2]);
  }
  const pos: number[] = Array.from(P);
  const side = (which: 'old' | 'next') => {
    const local: number[] = [], idx: number[] = [], weld = new Map<string, number>();
    for (const c of far.children) {
      const m = c as THREE.Mesh, r = m.userData.deckRuns as Runs | undefined;
      if (!r || !m.isMesh || (m.material as THREE.Material).transparent || (!m.castShadow && !m.userData.lmCasts)) continue;
      const Q = m.geometry.attributes.position.array as Float32Array, J = m.geometry.index!.array as Uint32Array;
      if (!Q.length || !J.length) return null;
      const a = which === 'old' ? 0 : r.old + r.shared, n = r[which];
      for (let i = a; i < a + n; i++) {
        const v = J[i] * 3, key = `${Math.round(Q[v] * 50)},${Math.round(Q[v + 1] * 50)},${Math.round(Q[v + 2] * 50)}`;
        let w = weld.get(key);
        if (w === undefined) { w = local.length / 3; weld.set(key, w); local.push(Q[v], Q[v + 1], Q[v + 2]); }
        idx.push(w);
      }
    }
    const red = reduceCaster(Float32Array.from(local), Uint32Array.from(idx), CASTER_DECK);
    const base = pos.length / 3;
    for (const v of local) pos.push(v);
    return Array.from(red, (v) => v + base);
  };
  const old = side('old'), next = side('next');
  if (!old || !next) return;
  const runs: DeckRuns = { old: old.length, shared: shared.length, next: next.length };
  const all = new Uint32Array(runs.old + runs.shared + runs.next);
  all.set(old); all.set(shared, runs.old); all.set(next, runs.old + runs.shared);
  g.dispose();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3));
  g.setIndex(new THREE.BufferAttribute(all, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  let now = rangeOf(runs, on);
  proxy.onBeforeShadow = () => g.setDrawRange(now[0], now[1]);
  proxy.onAfterShadow = () => g.setDrawRange(0, 0);
  g.setDrawRange(0, 0);
  near.userData.deckCaster = (v: boolean) => { now = rangeOf(runs, v); };
}
