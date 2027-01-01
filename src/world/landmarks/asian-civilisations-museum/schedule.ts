// What each bay of each elevation holds. Shared by geometry and lighting.
import { at, FACES, hash, KWEK, PORCHES, WING, Y, type Face } from './plan';

export type Ground = 'arch' | 'door' | 'loggia' | 'shutter' | 'none' | 'blank';
export interface Bay {
  i: number; c: number; w: number; seed: number;
  ground: Ground;
  /** Half width and springing of the ground opening. */
  rx: number; ry: number; spring: number;
  wide: boolean; room: boolean; lit: number; litG: number;
  /** Ground opening sits behind the Riverfront Wing. */
  covered: boolean;
  /** Width of the small window above. */
  tw: number;
  /** Ground floor opens onto the raised plaza. */
  raised: boolean;
}
export interface Elev { f: Face; bays: Bay[]; light: number; loggia: number; vents: boolean; sign: boolean; balcony: boolean; lanterns: number[] }

const inR = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

function elev(f: Face): Elev {
  const id = f.b.id, key = `${id}.${f.side}`;
  const [, , mz] = at(f, f.L / 2, 0);
  const porch = id === 'porch';
  const light = f.rank === 0 ? 0 : porch ? 1.15 : f.rank === 2 ? 0.85 : 0.5;
  const bays: Bay[] = [];
  for (let i = 0; i < f.bays; i++) {
    const c = (i + 0.5) * f.pitch, seed = hash(f.i * 31.7 + i * 7.3), [x, , z] = at(f, c, 0, 1);
    let ground: Ground = 'arch', rx = 0.75, ry = 0.75, spring = Y.spring;
    const covered = inR({ x0: WING.x0, x1: WING.x1, z0: WING.notch, z1: WING.glass }, x, z)
      || inR({ x0: WING.split, x1: WING.x1, z0: WING.back, z1: WING.glass }, x, z)
      || inR({ x0: WING.x0, x1: -20.5, z0: WING.rear, z1: WING.glass }, x, z);
    const raised = !covered && id === 'se' && (f.side === 's' || (f.side === 'w' && z > WING.glass));
    if (covered) ground = 'none';
    if (PORCHES.some((p) => inR(p, x, z)) || inR(KWEK, x, z)) ground = 'none';
    if (porch) {
      ground = 'loggia';
      if (f.side === 'e') { rx = i === 1 ? 1.5 : 1.2; ry = rx; spring = 3.75; } else { rx = 2.0; ry = 1.25; spring = 3.6; }
    }
    if (key === 'nw.w' && mz < 0 && i === 0) { ground = 'loggia'; rx = 1.5; ry = 1.5; spring = 3.4; }
    if (key === 'nw.w' && mz < 0 && i === 1) { ground = 'shutter'; rx = 1.2; ry = 1.2; spring = 3.4; }
    if (key === 'west.n') { ground = 'loggia'; rx = 1.4; ry = 1.2; spring = 3.5; }
    if (key === 'west.s') { ground = 'door'; rx = 1.5; ry = 0.8; spring = 3.2; }
    if (key === 'se.e' && mz > 12 && i === 0) ground = 'door';
    if (key === 'se.s' && i === 1) ground = 'door';
    if (key === 'central.n' && i === 2) { ground = 'door'; rx = 1.1; ry = 1.1; spring = 3.5; }
    if (f.pitch < 3) ground = 'blank';
    const wide = (porch && f.side !== 'e') || (key === 'nw.w' && mz < 0 && i < 2) || key === 'west.s' || key === 'west.n' || (key === 'link.s' && i === f.bays - 1);
    const east = key === 'porch.e', w = east ? 1.8 : wide ? Math.min(2.8, f.pitch - 1.7) : 1.55;
    bays.push({
      i, c, seed, ground, rx, ry, spring, covered, wide, raised,
      w, tw: east ? 1.8 : w - 0.1,
      room: f.rank === 2 && (ground === 'arch' || ground === 'door') && (ground === 'door' || (i + f.i) % 3 === 0),
      lit: hash(seed * 91) < 0.14 ? 0.35 + 0.4 * hash(seed * 13) : 0.02,
      litG: ground === 'door' ? 0.8 : hash(seed * 57) < 0.3 ? 0.5 : 0.03,
    });
  }
  const lanterns: number[] = [];
  if (f.rank > 0) for (let k = 0; k <= f.bays; k++) {
    const a = bays[k - 1], d = bays[k];
    const open = (q?: Bay) => !q || q.ground !== 'none';
    if (!open(a) || !open(d)) continue;
    if (porch ? k > 0 && k < f.bays : k % 2 === 0 && k > 0 && k < f.bays) lanterns.push(k);
    else if (porch && f.side === 'e') lanterns.push(k);
  }
  return {
    f, bays, light, lanterns, loggia: porch ? 6.2 : 0,
    vents: id === 'se', sign: key === 'porch.e', balcony: key === 'se.s',
  };
}
export const ELEVS = FACES.map(elev);
export const lanternX = (e: Elev, k: number) => Math.min(e.f.L - 0.75, Math.max(0.75, k * e.f.pitch));
export const LANTERN_Y = 3.35;
/** Threshold of a ground opening. */
export const sillOf = (q: Bay) => (q.ground === 'arch' ? (q.raised ? Math.max(Y.sill, Y.terrace + 0.5) : Y.sill) : q.ground === 'door' ? (q.raised ? Y.terrace + 0.15 : 0.3) : 0);
