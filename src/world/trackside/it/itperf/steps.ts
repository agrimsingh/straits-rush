/** Work that pauses now and then so its caller can hand the frame back. */
export type Steps<T = void> = Generator<void, T, void>;

/** Runs steps to the end at once. */
export function finish<T>(g: Steps<T>): T {
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
