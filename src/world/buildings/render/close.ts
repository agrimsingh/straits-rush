// Runtime side of the close tier: shows the chunks nearest the camera within a triangle budget.
import * as THREE from 'three';
import type { PatchData } from '../core/patch';

/** Reach in metres, the triangle budget shared by all patches, and the crossfade in seconds. */
export const CLOSE = { reach: 102, budget: 450000, hysteresis: 10, fade: 0.6 };

interface Live { d: PatchData; on: Uint8Array; off: Uint8Array; apply: (snap?: boolean) => void; tick: () => void }
export interface CloseHandle {
  bytes: number;
  /** Turn off or restore the chunks of the building whose base indices are [i0, i1). */
  setPart(i0: number, i1: number, on: boolean): void;
  /** Hide the chunks tied to a frontage while it is open. */
  setOpen(id: string, open: boolean): void;
  dispose(): void;
}

const dyn = (a: Uint32Array) => { const b = new THREE.BufferAttribute(a, 1); b.setUsage(THREE.DynamicDrawUsage); return b; };

export class CloseTier {
  reach = CLOSE.reach;
  budget = CLOSE.budget;
  /** seconds a chunk takes to crossfade; 0 switches at once */
  fade = CLOSE.fade;
  /** close geometry casts into shadow cascades up to this half extent in metres; wider ones use the base mesh */
  castExtent = 110;
  /** triangles currently shown */
  tris = 0;
  /** triangles held in memory */
  resident = 0;
  bytes = 0;
  /** x = clock in seconds, y = 1 / fade duration */
  readonly clock = { value: new THREE.Vector2(0, 1 / CLOSE.fade) };
  /** material that dithers chunks in transition; without it chunks switch at once */
  fadeMaterial: THREE.Material | null = null;
  private live = new Set<Live>();
  private fading = new Set<Live>();
  private at = new THREE.Vector3(1e9, 0, 1e9);
  private last = new THREE.Vector3(1e9, 0, 1e9);
  private dirty = false;
  private snapUntil = 0;
  private warmed = false;
  private t0 = performance.now();

  /** Finish every crossfade now and skip those of patches arriving in the next moments. */
  snap() { this.snapUntil = this.clock.value.x + 0.5; for (const L of [...this.fading]) L.apply(true); }

  /** Show a patch over the base mesh whose index attribute is `base`. */
  attach(d: PatchData, group: THREE.Group, attrs: [string, THREE.BufferAttribute][], base: THREE.BufferAttribute, mat: THREE.Material, shadows: boolean): CloseHandle {
    const C = d.chunks, nc = C.length;
    let nClose = 0, nBase = 0;
    for (const c of C) { nClose += c.count; nBase += c.bcount; }
    // [shown][near casters][far casters]
    const out = new Uint32Array(nClose + (shadows ? nBase * 2 + d.cast.length : 0)), ia = dyn(out);
    const mkGeo = (index: THREE.BufferAttribute) => {
      const g = new THREE.BufferGeometry();
      for (const [n, a] of attrs) g.setAttribute(n, a);
      g.setIndex(index); g.setDrawRange(0, 0); g.boundingSphere = new THREE.Sphere(); g.boundingBox = new THREE.Box3();
      return g;
    };
    const mkMesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.name = name; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.visible = false;
      group.add(mesh); return mesh;
    };
    const geo = mkGeo(ia), mesh = mkMesh(geo, mat, 'buildings-close');
    mesh.castShadow = shadows; mesh.userData.shadowAlways = true;
    const R = { shown: 0, near: 0, far: 0 };
    if (shadows) {
      mesh.onBeforeShadow = (_r, _o, _c, cam) => {
        const o = cam as THREE.OrthographicCamera;
        if (o.isOrthographicCamera && o.right > this.castExtent) geo.setDrawRange(R.shown + R.near, R.far); else geo.setDrawRange(R.shown, R.near);
      };
      mesh.onAfterShadow = () => geo.setDrawRange(0, R.shown);
    }
    const idx = base.array as Uint32Array;
    const saved = C.map((c) => { const s: Uint32Array[] = []; for (let i = 0; i < c.hide.length; i += 2) s.push(idx.slice(c.hide[i], c.hide[i] + c.hide[i + 1])); return s; });
    const shut = new Uint8Array(nc), gone = new Uint8Array(nc);
    const hidden = new Uint8Array(nc), on = new Uint8Array(nc), prev = new Uint8Array(nc), off = new Uint8Array(nc), v = new THREE.Vector3();
    // start time of each chunk's transition, or -1 when settled
    const since = new Float32Array(nc).fill(-1);
    let fx: { geo: THREE.BufferGeometry; mesh: THREE.Mesh; ia: THREE.BufferAttribute; fa: THREE.BufferAttribute } | null = null;

    const makeFx = () => {
      const i2 = dyn(new Uint32Array(d.idx.length)), g2 = mkGeo(i2);
      const fa = new THREE.BufferAttribute(new Float32Array(d.slot.length * 2), 2); fa.setUsage(THREE.DynamicDrawUsage);
      g2.setAttribute('bFade', fa);
      return { geo: g2, mesh: mkMesh(g2, this.fadeMaterial!, 'buildings-close-fade'), ia: i2, fa };
    };
    const grow = (box: THREE.Box3, i: number) => { const b = C[i].box; box.expandByPoint(v.set(b[0], b[1], b[2])); box.expandByPoint(v.set(b[3], b[4], b[5])); };
    const progress = (i: number, state: number) => { const p = Math.min(1, Math.max(0, (this.clock.value.x - since[i]) / this.fade)); return state ? p : 1 - p; };

    const rebuild = () => {
      let n = 0, touched = false; const box = geo.boundingBox!.makeEmpty();
      const moving: number[] = [], held: number[] = [];
      for (let i = 0; i < nc; i++) {
        const c = C[i], hide = on[i] || since[i] >= 0 ? 1 : 0;
        if (hide !== hidden[i]) {
          hidden[i] = hide;
          for (let q = 0; q < c.hide.length; q += 2) {
            const s = c.hide[q], k = c.hide[q + 1];
            if (hide) idx.fill(0, s, s + k); else idx.set(saved[i][q / 2], s);
            base.addUpdateRange(s, k); touched = true;
          }
        }
        if (!hide) continue;
        held.push(i); grow(box, i);
        if (since[i] >= 0) { moving.push(i); continue; }
        out.set(d.idx.subarray(c.start, c.start + c.count), n); n += c.count;
      }
      if (touched) { coalesceRanges(base); base.needsUpdate = true; }
      R.shown = n;
      if (shadows) {
        for (const i of held) {
          const c = C[i], near = on[i] === 1;
          if ((!near || c.keep) && c.bcount) { out.set(d.idx.subarray(c.bstart, c.bstart + c.bcount), n); n += c.bcount; }
          if (near && c.ccount) { out.set(d.cast.subarray(c.cstart, c.cstart + c.ccount), n); n += c.ccount; }
        }
        R.near = n - R.shown;
        for (const i of held) { const c = C[i]; if (c.bcount) { out.set(d.idx.subarray(c.bstart, c.bstart + c.bcount), n); n += c.bcount; } }
        R.far = n - R.shown - R.near;
      }
      mesh.visible = n > 0; geo.setDrawRange(0, R.shown);
      if (n) { ia.clearUpdateRanges(); ia.addUpdateRange(0, n); ia.needsUpdate = true; box.getBoundingSphere(geo.boundingSphere!); }
      if (!moving.length) { if (fx && fx.mesh.frustumCulled) fx.mesh.visible = false; this.fading.delete(L); return; }
      const F = fx!, o2 = F.ia.array as Uint32Array, b2 = F.geo.boundingBox!.makeEmpty();
      let k = 0;
      for (const i of moving) {
        const c = C[i];
        o2.set(d.idx.subarray(c.start, c.start + c.count), k); k += c.count;
        o2.set(d.idx.subarray(c.bstart, c.bstart + c.bcount), k); k += c.bcount;
        grow(b2, i);
      }
      F.geo.setDrawRange(0, k); F.mesh.visible = k > 0;
      F.ia.clearUpdateRanges(); F.ia.addUpdateRange(0, k); F.ia.needsUpdate = true; b2.getBoundingSphere(F.geo.boundingSphere!);
      this.fading.add(L);
    };

    const apply = (snap = false) => {
      const now = this.clock.value.x, animate = !snap && this.fade > 0 && !!this.fadeMaterial && now > this.snapUntil;
      let lo = Infinity, hi = -1;
      for (let i = 0; i < nc; i++) {
        if (on[i] === prev[i]) { if (!animate) since[i] = -1; continue; }
        const target = on[i], p = since[i] >= 0 ? progress(i, prev[i]) : prev[i];
        prev[i] = target;
        if (!animate) { since[i] = -1; continue; }
        fx ??= makeFx();
        since[i] = now - (target ? p : 1 - p) * this.fade;
        const c = C[i], arr = fx.fa.array as Float32Array, t = since[i];
        // code: 1 fading in, 2 fading out; +2 on the replaced base geometry
        const code = target ? 1 : 2;
        for (let j = c.start; j < c.start + c.count + c.bcount; j++) {
          const w = d.idx[j]; arr[w * 2] = t; arr[w * 2 + 1] = j < c.bstart ? code : code + 2;
          if (w < lo) lo = w; if (w > hi) hi = w;
        }
      }
      if (fx && hi >= 0) { fx.fa.addUpdateRange(lo * 2, (hi - lo + 1) * 2); fx.fa.needsUpdate = true; }
      rebuild();
    };
    const tick = () => {
      let done = false;
      for (let i = 0; i < nc; i++) if (since[i] >= 0 && this.clock.value.x - since[i] >= this.fade) { since[i] = -1; done = true; }
      if (done) rebuild();
    };
    const L: Live = { d, on, off, apply, tick };
    const bytes = d.pos.byteLength + d.nrm.byteLength + d.uv.byteLength + d.tint.byteLength + d.kind.byteLength + d.slot.byteLength + d.idx.byteLength + d.cast.byteLength + out.byteLength;
    if (!this.warmed && this.fadeMaterial && this.fade > 0) {
      // draw one empty triangle so the fade program compiles before the first transition
      this.warmed = true; const F = (fx = makeFx());
      F.geo.setDrawRange(0, 3); F.mesh.visible = true; F.mesh.frustumCulled = false;
      F.mesh.onAfterRender = () => { F.mesh.onAfterRender = () => {}; F.mesh.frustumCulled = true; if (!this.fading.has(L)) F.mesh.visible = false; };
    }
    this.live.add(L); this.dirty = true; this.resident += nClose / 3; this.bytes += bytes;
    const gate = (hit: (i: number) => boolean, which: Uint8Array, v: number) => {
      let any = false;
      for (let i = 0; i < nc; i++) {
        if (!hit(i)) continue;
        which[i] = v; off[i] = shut[i] | gone[i]; any = true;
        if (off[i]) on[i] = 0;
      }
      if (any) { apply(true); this.dirty = true; }
    };
    return {
      bytes,
      setPart: (i0, i1, show) => gate((i) => C[i].owner >= i0 && C[i].owner < i1, gone, show ? 0 : 1),
      setOpen: (id, open) => gate((i) => C[i].frontage === id, shut, open ? 1 : 0),
      dispose: () => {
        if (!this.live.delete(L)) return;
        on.fill(0); apply(true);
        this.fading.delete(L); this.dirty = true; this.resident -= nClose / 3; this.bytes -= bytes;
        mesh.removeFromParent(); geo.dispose();
        if (fx) { fx.mesh.removeFromParent(); fx.geo.dispose(); }
      },
    };
  }

  update(x: number, y: number, z: number) {
    this.clock.value.x = (performance.now() - this.t0) / 1000 + 10;
    this.clock.value.y = 1 / Math.max(this.fade, 1e-3);
    if (Math.abs(x - this.last.x) + Math.abs(y - this.last.y) + Math.abs(z - this.last.z) > 60) this.snap();
    this.last.set(x, y, z);
    for (const L of this.fading) L.tick();
    const moved = Math.abs(x - this.at.x) + Math.abs(y - this.at.y) + Math.abs(z - this.at.z);
    if (!this.dirty && moved < 6) return;
    this.at.set(x, y, z); this.dirty = false;
    const cand: [number, Live, number][] = [];
    for (const L of this.live) {
      const px = x - L.d.ox, pz = z - L.d.oz, C = L.d.chunks;
      for (let i = 0; i < C.length; i++) {
        if (L.off[i]) continue;
        const b = C[i].box;
        const dx = Math.max(b[0] - px, 0, px - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - pz, 0, pz - b[5]);
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) - (L.on[i] ? CLOSE.hysteresis : 0);
        if (dist < this.reach * (C[i].reach ?? 1)) cand.push([dist, L, i]);
      }
    }
    cand.sort((a, b) => a[0] - b[0]);
    const next = new Map<Live, Uint8Array>();
    for (const L of this.live) next.set(L, new Uint8Array(L.on.length));
    let tris = 0;
    for (const [, L, i] of cand) {
      const t = L.d.chunks[i].count / 3;
      if (tris + t > this.budget) continue;
      tris += t; next.get(L)![i] = 1;
    }
    this.tris = tris;
    for (const [L, n] of next) {
      if (n.some((v, i) => v !== L.on[i])) { L.on.set(n); L.apply(); }
    }
  }
}

/** Gaps up to this many indices are resent so that scattered edits go up in a few large writes. */
const BRIDGE = 1 << 16;
/** Merge nearby pending ranges: hundreds of small writes into an index buffer in use stall the GPU. */
export function coalesceRanges(a: THREE.BufferAttribute) {
  const R = a.updateRanges;
  if (R.length < 2) return;
  R.sort((p, q) => p.start - q.start);
  let n = 0;
  for (let i = 1; i < R.length; i++) {
    const m = R[n], r = R[i], end = m.start + m.count;
    if (r.start - end <= BRIDGE) m.count = Math.max(end, r.start + r.count) - m.start;
    else R[++n] = r;
  }
  R.length = n + 1;
}
