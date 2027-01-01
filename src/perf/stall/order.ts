// Eases the stall Apple's paravirtual GPU shows once a frame draws more than about 95 pipeline states.
// That GPU keeps roughly that many states ready and drops the one used longest ago, so drawing the same
// order every frame misses on every state. Drawing the opaque list forwards on one frame and backwards on
// the next starts each frame with the states the last one ended on.
import * as THREE from 'three';

export interface OrderItem { id: number; groupOrder: number; renderOrder: number; material: THREE.Material; object: THREE.Object3D }
type Sort = (a: OrderItem, b: OrderItem) => number;
interface List { opaque: OrderItem[]; sort(a?: Sort | null, b?: Sort | null): void }
interface Lists { get(s: THREE.Object3D, d: number): List }

export const ORDER = {
  /** Distinct programs in the opaque list from which the order alternates, and below which it stops. */
  on: 50, off: 46,
};

/** Draws whose result doesn't depend on what was drawn before them. */
export const movable = (m: THREE.Material) => m.depthTest && m.depthWrite && m.colorWrite && m.depthFunc === THREE.LessEqualDepth && !m.stencilWrite && m.blending === THREE.NormalBlending && !m.transparent;

/**
 * Regroup the movable items of each run of equal group and render order by `key`, ascending or descending.
 * Other items keep their places, and items of one key keep their order.
 */
export function regroup<I extends OrderItem>(list: I[], key: (i: I) => number, back: boolean, free: (i: I) => boolean, tmp: I[] = [], at: number[] = []) {
  const cmp = back ? (a: I, b: I) => key(b) - key(a) : (a: I, b: I) => key(a) - key(b);
  for (let s = 0; s < list.length;) {
    let e = s + 1;
    while (e < list.length && list[e].groupOrder === list[s].groupOrder && list[e].renderOrder === list[s].renderOrder) e++;
    tmp.length = at.length = 0;
    for (let i = s; i < e; i++) if (free(list[i])) { tmp.push(list[i]); at.push(i); }
    if (tmp.length > 1) { tmp.sort(cmp); for (let i = 0; i < at.length; i++) list[at[i]] = tmp[i]; }
    s = e;
  }
  tmp.length = 0;
}

export class DrawOrder {
  enabled = true;
  readonly stats = { active: false, programs: 0, frames: 0, reason: null as string | null };
  private back = false;
  private keys = new Map<OrderItem, number>();
  private seen = new Set<number>();
  private tmp: OrderItem[] = []; private at: number[] = [];
  private undo: (() => void)[] = [];
  private wrapped = new WeakSet<List>();
  private live = true;

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private wanted: () => boolean, private o = ORDER) {
    const lists = (r as unknown as { renderLists: Lists }).renderLists, get = lists.get;
    const mine = (s: THREE.Object3D, d: number) => {
      const l = get.call(lists, s, d);
      if (this.live && s === scene && d === 0 && !this.wrapped.has(l)) this.wrap(l);
      return l;
    };
    lists.get = mine;
    this.undo.push(() => { if (lists.get === mine) lists.get = get; });
  }

  private key = (i: OrderItem) => this.keys.get(i)!;
  private free = (i: OrderItem) => this.keys.has(i);

  private wrap(l: List) {
    this.wrapped.add(l);
    const sort = l.sort;
    const mine: List['sort'] = (a, b) => {
      sort.call(l, a, b);
      if (this.live && !a && this.enabled && this.r.getRenderTarget()?.texture.name === 'post.scene' && !this.scene.overrideMaterial && this.wanted()) this.apply(l.opaque);
    };
    l.sort = mine;
    this.undo.push(() => { if (l.sort === mine) l.sort = sort; });
  }

  apply(list: OrderItem[]) {
    const { keys, seen, stats } = this;
    keys.clear(); seen.clear();
    for (const i of list) {
      const p = (this.r.properties.get(i.material) as { currentProgram?: { id: number } }).currentProgram;
      if (!p) continue;
      seen.add(p.id);
      if (movable(i.material)) keys.set(i, p.id);
    }
    stats.programs = seen.size;
    stats.active = seen.size >= (stats.active ? this.o.off : this.o.on);
    if (stats.active) { this.back = !this.back; regroup(list, this.key, this.back, this.free, this.tmp, this.at); stats.frames++; }
    keys.clear();
  }

  dispose() { this.live = false; for (const f of this.undo.splice(0).reverse()) f(); }
}
