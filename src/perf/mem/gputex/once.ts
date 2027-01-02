// Atlases their owners paint once and never read, repaint or hand on.

const once = new WeakSet<object>();

/** Marks `t` as private to its owner and fixed, so its canvas may go once it is compressed. */
export function paintedOnce<T extends object>(t: T): T { once.add(t); return t; }

export const isPaintedOnce = (t: object | undefined) => !!t && once.has(t);
