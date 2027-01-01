import * as THREE from 'three';
// Per-race layers wrap shared callbacks one over another. Systems end in the order they started, so the
// lowest wrapper usually goes first. Unlinking it from the middle keeps finished races from piling up.

type Fn = (...a: any[]) => any;
interface Link { below: Fn | null; fn: Fn | null }
const links = new WeakMap<Fn, Link>();
const none: Fn = () => {};

function forward(l: Link): Fn {
  return function (this: any, ...a: unknown[]) {
    const f = live(l.below);
    // The stock cache key is the source of the compile hook, which must stay that of the hook at the bottom.
    if (f && f === THREE.Material.prototype.customProgramCacheKey) if (links.has(this.onBeforeCompile)) { let c = this.onBeforeCompile; for (let x = links.get(c); x; x = links.get(c)) c = x.below; return c.toString(); }
    return f?.apply(this, a);
  };
}
function entry(l: Link): Fn { return function (this: unknown, ...a: unknown[]) { return (l.fn ?? l.below ?? none).apply(this, a); }; }
/** The nearest callback at or below `f` that is still in use. */
function live(f: Fn | null): Fn | null { for (let l = f && links.get(f); l && !l.fn; l = f && links.get(f)) f = l.below; return f; }

export interface Wrap<F extends Fn> {
  /** Calls whatever is below this wrapper. */
  below: F;
  /** Puts `fn` on top. */
  set(fn: F): void;
  /** Takes the wrapper out, wherever it sits, and lets go of it. */
  off(): void;
}

export function wrap<T, K extends keyof T, F extends Fn = Extract<T[K], Fn>>(host: T, key: K): Wrap<F> {
  const h = host as any, l: Link = { below: h[key] ?? null, fn: null }, top = entry(l);
  links.set(top, l);
  return {
    below: forward(l) as F,
    set(fn) { l.fn = fn; h[key] = top; },
    off() {
      if (!l.fn) return;
      l.fn = null; l.below = live(l.below);
      if (h[key] === top) h[key] = l.below;
    },
  };
}

type Hooked = Pick<THREE.Material, 'onBeforeCompile' | 'customProgramCacheKey'>;
/** Layers over a material's compile hook and cache key. Returns the function that removes both. */
export function wrapMaterial(m: Hooked, compile: (prev: Hooked['onBeforeCompile']) => Hooked['onBeforeCompile'], key: (prev: () => string) => () => string) {
  const c = wrap(m, 'onBeforeCompile'), k = wrap(m, 'customProgramCacheKey');
  k.set(key(k.below));
  c.set(compile(c.below));
  const restore = (n: string) => { const o = m as any; if (Object.prototype.hasOwnProperty.call(o, n) && o[n] === Object.getPrototypeOf(o)[n]) delete o[n]; };
  return () => { c.off(); k.off(); restore('onBeforeCompile'); restore('customProgramCacheKey'); };
}
