/** The set written by tools/characters/it/parks/build.py and the choice of bodies. Node-safe. */

export type V3 = [number, number, number];
/** Motion the shader plays; matches ACTS in tools/characters/it/parks/leisure.py. `rig` marks a rigged body. */
export const ACT = { idle: 0, chat: 1, phone: 2, eat: 3, lie: 4, walk: 5, jog: 6, morph: 7, prop: 8, rig: 9 } as const;

export interface Body {
  person: string; sex: string; senior: boolean; role: 'rest' | 'jog' | 'chi' | 'prop'; pose: string; act: number; h: number;
  neck: V3; hip: V3; sh: [V3, V3]; el: [V3, V3]; knee: V3; move: [number, number]; look: number; sway: number;
  /** Footprint in body space: min x, min z, max x, max z. */
  box: [number, number, number, number];
  /** Index among the rigged people. */
  rig?: number;
  v: [number, number]; t: number; lods: [number, number][];
}
export interface Manifest { v: 1; size: [number, number]; seat: number; cloth: number; apron?: number; blocks: [number, number][]; bodies: Body[] }

/** A rigged person as the cast sees them: runners jog and stretch, older people play tai chi. */
export function riggedBody(p: { id: string; sex: string; kind: string; h: number }, i: number): Body {
  const z: V3 = [0, 0, 0], kit = p.kind === 'kit';
  return { person: p.id, sex: p.sex, senior: !kit, role: kit ? 'jog' : 'chi', pose: kit ? 'jog' : 'chi', act: ACT.rig, h: p.h, neck: z, hip: z, sh: [z, z], el: [z, z], knee: z,
    move: [0, 0], look: 0, sway: 0, box: [-0.3, -0.3, 0.3, 0.3], rig: i, v: [0, 0], t: 0, lods: [] };
}

export function hash(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}
export const rnd = (seed: number, k: number) => hash(Math.imul(seed | 0, 0x9e3779b1) + k * 0x85ebca6b) / 4294967296;

/** Bodies by what they are doing. */
export class Cast {
  private by = new Map<string, number[]>();
  private used = new Map<string, [number, number][]>();
  constructor(readonly bodies: Body[]) {
    bodies.forEach((b, k) => {
      const [kind, what = 'rest'] = b.pose.split(':');
      const add = (key: string) => { const l = this.by.get(key); if (l) l.push(k); else this.by.set(key, [k]); };
      add(b.pose); if (b.pose.includes(':')) add(kind!);
      if (kind === 'cross' || kind === 'knees' || kind === 'side') {
        add(what === 'rest' ? 'sit:rest' : what === 'phone' || what === 'book' ? 'sit:alone' : 'sit:group');
        if (what === 'rest' || what === 'chat' || what === 'eat' || what === 'drink') add(`picnic:${kind}`);
      }
    });
  }
  has(key: string) { return this.by.has(key); }
  clear() { this.used.clear(); }
  /** A body for `key`, preferring people not seen nearby. -1 when there is none. */
  pick(key: string, seed: number, x: number, z: number, o: { senior?: boolean; not?: Set<string> } = {}) {
    const l = this.by.get(key);
    if (!l) return -1;
    let best = -1, top = -Infinity;
    for (const k of l) {
      const b = this.bodies[k]!;
      let s = rnd(seed, k) * 2;
      if (o.not?.has(b.person)) s -= 10;
      if (o.senior !== undefined && b.senior !== o.senior) s -= 3;
      for (const [ux, uz] of this.used.get(b.person) ?? []) { const d = Math.hypot(ux - x, uz - z); if (d < 40) s -= 4 * (1 - d / 40); }
      if (s > top) { top = s; best = k; }
    }
    const p = this.bodies[best]!.person, u = this.used.get(p);
    if (u) { u.push([x, z]); if (u.length > 12) u.shift(); } else this.used.set(p, [[x, z]]);
    o.not?.add(p);
    return best;
  }
}
