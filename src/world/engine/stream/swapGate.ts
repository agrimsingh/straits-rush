import type * as THREE from 'three';

export type Warm = (o: THREE.Object3D) => Promise<unknown>;

interface Hold { next: THREE.Object3D; prev: THREE.Object3D[]; want: Map<THREE.Object3D, boolean> }

/**
 * Delays a swap between direct children of `root` (typically LOD levels) until the incoming child's
 * shaders are compiled. The outgoing children stay visible meanwhile and are hidden afterwards. Children present at construction,
 * and children shown without replacing another, are never held.
 */
export class SwapGate {
  private pending = new Map<THREE.Object3D, Promise<void>>();
  private shown: THREE.Object3D[];
  private hold: Hold | null = null;
  private onAdd = (e: { child: THREE.Object3D }) => {
    const c = e.child;
    // Only containers: render passes toggle visibility on individual meshes.
    if (!c || (c as THREE.Mesh).material || !this.enabled()) return;
    // Deferred so the owner can finish setting the child up first.
    const p = Promise.resolve().then(() => { if (c.parent !== this.root) return; c.updateWorldMatrix(true, true); return this.warm(c); }).catch(() => {}).then(() => {
      this.pending.delete(c); if (this.hold?.next === c) this.release();
    });
    this.pending.set(c, p);
  };

  constructor(private root: THREE.Object3D, private warm: Warm, private enabled: () => boolean = () => true, private track?: (p: Promise<void>) => void) {
    this.shown = root.children.filter((c) => c.visible);
    root.addEventListener('childadded', this.onAdd);
  }

  get holding() { return !!this.hold; }

  /** Call after the owner has updated visibility and before drawing. */
  check() {
    if (this.hold) {
      const h = this.hold;
      if (!this.enabled() || h.next.parent !== this.root || h.prev.some((p) => p.parent !== this.root)) this.release();
      else return;
    }
    if (this.pending.size && this.enabled()) {
      const next = this.root.children.find((c) => c.visible && this.pending.has(c));
      const prev = next ? this.shown.filter((c) => c !== next && !c.visible && c.parent === this.root && !this.pending.has(c) && !(c as THREE.Mesh).material) : [];
      if (next && prev.length) { this.begin(next, prev); this.track?.(this.pending.get(next)!); return; }
    }
    this.remember();
  }

  private begin(next: THREE.Object3D, prev: THREE.Object3D[]) {
    const want = new Map<THREE.Object3D, boolean>();
    const h: Hold = (this.hold = { next, prev, want });
    for (const c of [next, ...prev]) {
      want.set(c, c.visible);
      const forced = c !== next;
      // Remember what the owner asks for while drawing the old level.
      Object.defineProperty(c, 'visible', {
        configurable: true, enumerable: true,
        get: () => forced,
        set: (v: boolean) => {
          want.set(c, v);
          // The owner moved on to something else.
          if (this.hold === h && c === next && !v) this.release();
        },
      });
    }
  }

  private remember() {
    const kids = this.root.children;
    let n = 0, same = true;
    for (let i = 0; i < kids.length; i++) if (kids[i].visible) { if (this.shown[n] !== kids[i]) { same = false; break; } n++; }
    if (!same || n !== this.shown.length) this.shown = kids.filter((c) => c.visible);
  }

  /** Apply the owner's latest choice now. */
  release() {
    const h = this.hold;
    if (!h) return;
    this.hold = null;
    // While the incoming child is still wanted, the outgoing ones stay replaced. Render passes that hide and
    // restore objects would otherwise leave both levels drawn.
    const swapped = !!h.want.get(h.next) && h.next.parent === this.root;
    for (const [c, v] of h.want) Object.defineProperty(c, 'visible', { configurable: true, enumerable: true, writable: true, value: swapped ? c === h.next : v });
    this.remember();
  }

  dispose() { this.release(); this.pending.clear(); this.root.removeEventListener('childadded', this.onAdd); }
}
