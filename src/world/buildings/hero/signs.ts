// Every shown hero's signs in one draw. Lettering is held from one update to the next, and new lettering
// is painted a few signs per frame.
import * as THREE from 'three';
import { shadowReceiveOn } from '../../../render/lighting/sun/receive';
import { hexToRgb } from '../core/geom';
import type { TextReq } from '../core/sink';
import type { TextAtlas, TextSlot } from '../text/types';
import type { HeroSign } from './api';

interface Face { key: string; req: TextReq; n: THREE.Vector3; col: ArrayLike<number>; glow: number }
interface Held { s: HeroSign; f: Face; slot: TextSlot | null; seen: number; /** when a refused sign may ask again */ retry: number }

const faces = new WeakMap<HeroSign, [Face | null, Face | null]>();
function faceOf(s: HeroSign, far: boolean): Face | null {
  let c = faces.get(s);
  if (!c) {
    const [a, b, , d] = s.quad.map((q) => new THREE.Vector3(...q)), u = b.clone().sub(a), v = d.clone().sub(a);
    if (!s.text || u.length() < 1e-3 || v.length() < 1e-3) c = [null, null];
    else {
      const req: TextReq = { text: s.text, face: s.font === 'serif' ? 'serif' : s.font === 'condensed' ? 'condensed' : (s.weight ?? 400) >= 600 ? 'bold' : 'sans', vertical: !!s.vertical, aspect: u.length() / v.length() / (s.stretch ?? 1), far: false };
      const n = u.cross(v).normalize(), col = hexToRgb(s.color), glow = Math.min(255, Math.round((s.glow ?? 1.2) * 60));
      // the same sign on two LODs shares a key, so swapping between them changes nothing
      const key = `${s.text}|${req.face}|${req.vertical}|${req.aspect}|${s.quad.join(';')}|${s.color}|${glow}`;
      c = [{ key: 'n' + key, req, n, col, glow }, { key: 'f' + key, req: { ...req, far: true }, n, col, glow }];
    }
    faces.set(s, c);
  }
  return c[far ? 1 : 0];
}

export class HeroSigns {
  mesh: THREE.Mesh | null = null;
  private held = new Map<string, Held>();
  private stamp = 0;
  private order = '';
  private whole = false;

  constructor(private atlas: Pick<TextAtlas, 'acquire' | 'release' | 'flush'>, private mat: THREE.Material, private root: THREE.Object3D) {}

  /**
   * Shows these signs. New lettering stops once `ms` is spent and the rest waits for the next call.
   * `fresh` starts over from nothing. Returns true while signs are still waiting.
   */
  sync(near: HeroSign[], far: HeroSign[], x: number, z: number, ms = Infinity, fresh = false): boolean {
    if (fresh) {
      // captures take every sign anew in the given order, so the result doesn't hang on earlier frames
      const order = [...near.map((s) => faceOf(s, false)?.key), ...far.map((s) => faceOf(s, true)?.key)].join('\n');
      if (order === this.order && this.whole) return false;
      this.dispose(); this.order = order; ms = Infinity;
    } else this.order = '';
    const t0 = performance.now(), st = ++this.stamp, add: [HeroSign, Face][] = [];
    for (const [list, isFar] of [[near, false], [far, true]] as const) for (const s of list) {
      const f = faceOf(s, isFar); if (!f) continue;
      const h = this.held.get(f.key);
      if (!h) { this.held.set(f.key, { s, f, slot: null, seen: st, retry: 0 }); add.push([s, f]); }
      else if (h.seen !== st) { h.seen = st; if (!h.slot && (ms === Infinity || t0 >= h.retry)) add.push([s, f]); }
    }
    let changed = false, more = false, gone = false;
    const drop = () => {
      gone = true;
      for (const [k, h] of this.held) if (h.seen !== st) { if (h.slot) { this.atlas.release(h.f.req); changed = true; } this.held.delete(k); }
    };
    let took = 0;
    for (const [, f] of add) {
      if (took && performance.now() - t0 > ms) { more = true; break; }
      took++;
      // lettering shared with a departing sign is taken over before that sign lets go
      let slot = this.atlas.acquire(f.req);
      if (!slot && !gone) { drop(); slot = this.atlas.acquire(f.req); }
      const h = this.held.get(f.key)!;
      if (slot) { h.slot = slot; changed = true; } else h.retry = t0 + 2000;
    }
    if (!gone) drop();
    this.whole = !more && [...this.held.values()].every((h) => h.slot);
    if (changed) this.build(Math.round(x), Math.round(z));
    return more;
  }

  private build(ox: number, oz: number) {
    this.clear();
    const list = [...this.held.values()].filter((h) => h.slot), N = list.length;
    if (!N) return;
    this.atlas.flush();
    const pos = new Float32Array(N * 12), nrm = new Float32Array(N * 12), uv = new Float32Array(N * 8), tint = new Uint8Array(N * 16), kind = new Uint8Array(N * 16);
    const idx = N * 4 > 65535 ? new Uint32Array(N * 6) : new Uint16Array(N * 6);
    list.forEach(({ s, f, slot: r }, j) => {
      for (let k = 0; k < 4; k++) {
        const q = s.quad[k], i = j * 4 + k;
        pos[i * 3] = q[0] - ox; pos[i * 3 + 1] = q[1]; pos[i * 3 + 2] = q[2] - oz;
        nrm[i * 3] = f.n.x; nrm[i * 3 + 1] = f.n.y; nrm[i * 3 + 2] = f.n.z;
        uv[i * 2] = k === 1 || k === 2 ? r!.u1 : r!.u0; uv[i * 2 + 1] = k >= 2 ? r!.v1 : r!.v0;
        tint[i * 4] = f.col[0]; tint[i * 4 + 1] = f.col[1]; tint[i * 4 + 2] = f.col[2]; tint[i * 4 + 3] = 255;
        kind[i * 4 + 2] = f.glow;
      }
      const i = j * 4; idx.set([i, i + 1, i + 2, i, i + 2, i + 3], j * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('bUv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('bTint', new THREE.BufferAttribute(tint, 4, true)); g.setAttribute('bKind', new THREE.BufferAttribute(kind, 4, false)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = (this.mesh = new THREE.Mesh(g, this.mat)); mesh.matrixAutoUpdate = false; mesh.name = 'hero-text'; mesh.receiveShadow = shadowReceiveOn;
    mesh.position.set(ox, 0, oz); mesh.updateMatrix(); this.root.add(mesh);
  }
  private clear() { if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh = null; } }
  dispose() {
    this.clear();
    for (const h of this.held.values()) if (h.slot) this.atlas.release(h.f.req);
    this.held.clear();
  }
}
