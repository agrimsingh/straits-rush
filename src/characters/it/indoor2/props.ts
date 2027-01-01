/** Things carried through a hawker hall. Node-safe. */
import { B_BAG, B_PHONE, type V3 } from '../../../world/crowds/people/rig';
import { Kit, type PropMesh } from '../pedfit/props';

/** `dabao` and `drink` hang from the left hand; the rest sit level on bone 21, between the hands or on the right palm. */
export type Ware = 'dabao' | 'drink' | 'tray' | 'tray2' | 'crockery' | 'bowl' | 'plate' | 'cleaver' | 'ladle' | 'cloth' | 'takeaway' | 'snack' | 'box';
/** How each is held: `both` level between the hands, `palm` on the right palm, `tool` fixed to the right hand. */
export const GRIP: Partial<Record<string, 'both' | 'palm' | 'tool'>> = { tray: 'both', tray2: 'both', crockery: 'both', bowl: 'palm', plate: 'palm', snack: 'palm', box: 'palm', cleaver: 'tool', ladle: 'tool', cloth: 'tool' };

const TRAYS = [0x8a3a2e, 0x3e5a48, 0x7a5a3a, 0x4a5a6e, 0xa8683a];
const BAGS = [0xc8c6c0, 0xc8c6c0, 0xb04a40, 0xc8a8a8, 0x4a6a9a, 0xc8b478, 0x3a3c40];
const DRINKS = [0x8a6444, 0x6a4a30, 0xc08a3a, 0x9aa860, 0xa8b8a0, 0x5a3a28];
export const wareTint = (t: string, u: number): number | undefined => {
  const l = t === 'dabao' || t === 'takeaway' ? BAGS : t === 'drink' ? DRINKS : t === 'tray' || t === 'tray2' || t === 'crockery' ? TRAYS : null;
  return l ? l[Math.floor(u * l.length) % l.length] : undefined;
};

/** Takeaway boxes in a knotted plastic bag. */
function dabao() {
  const k = new Kit(B_BAG);
  k.use(0xffffff, 2).lathe([0, 0, 0], [[0.001, -0.4], [0.08, -0.4], [0.105, -0.38], [0.11, -0.32], [0.105, -0.27], [0.085, -0.2], [0.05, -0.13], [0.018, -0.07], [0.012, -0.02], [0.001, 0.005]], 12, 0.8, 1.25, 0.6, 0.07);
  k.lathe([0, 0, 0], [[0.012, 0.0], [0.022, 0.03], [0.001, 0.05]], 6);
  return k.m;
}
/** An iced drink in a plastic bag hung from a string, with a straw. */
function drink() {
  const k = new Kit(B_BAG);
  k.use(0xffffff, 2).lathe([0, 0, 0], [[0.001, -0.36], [0.04, -0.355], [0.058, -0.32], [0.058, -0.26], [0.045, -0.21]], 10, 1, 1, 1, 0.05);
  k.use(0xc8c8c4).lathe([0, 0, 0], [[0.045, -0.21], [0.02, -0.17], [0.012, -0.15], [0.03, -0.12], [0.001, -0.12]], 8);
  k.use(0xa83a34).rod([0, -0.16, 0], [0, 0.01, 0], 0.005, 4);
  k.use(0xd8d4c8).rod([0.005, -0.18, 0], [0.03, -0.08, 0.01], 0.006, 4);
  return k.m;
}

const slab = (k: Kit) => {
  k.use(0xffffff, 3).box([0, 0, 0], [0.2, 0.008, 0.14], 0.95);
  k.use(0xffffff, 3, 0.8);
  for (const s of [-1, 1]) { k.box([s * 0.2, 0.012, 0], [0.008, 0.012, 0.14]); k.box([0, 0.012, s * 0.14], [0.2, 0.012, 0.008]); }
};
const bowlAt = (k: Kit, c: V3, r: number, fill: number, bits: number) => {
  k.use(0xd8d4ca).lathe(c, [[0.001, 0], [r * 0.45, 0], [r * 0.85, r * 0.4], [r, r * 0.8]], 12);
  k.use(fill).lathe(c, [[r * 0.95, r * 0.72], [r * 0.5, r * 0.8], [0.001, r * 0.82]], 12);
  k.use(bits).lathe([c[0] + r * 0.2, c[1] + r * 0.75, c[2]], [[r * 0.35, 0], [r * 0.2, r * 0.15], [0.001, r * 0.18]], 6);
  k.use(0x4f7a35).lathe([c[0] - r * 0.35, c[1] + r * 0.75, c[2] + r * 0.2], [[r * 0.25, 0], [0.001, r * 0.12]], 5);
};
const plateAt = (k: Kit, c: V3, r: number, main: number) => {
  k.use(0xd8d4ca).lathe(c, [[0.001, 0], [r * 0.6, 0], [r, 0.02], [r * 0.7, 0.012]], 12);
  k.use(0xd8ccaa).lathe([c[0] - r * 0.25, c[1] + 0.01, c[2]], [[r * 0.45, 0], [r * 0.35, 0.035], [0.001, 0.05]], 8);
  k.use(main).lathe([c[0] + r * 0.35, c[1] + 0.01, c[2] + r * 0.1], [[r * 0.38, 0], [r * 0.3, 0.025], [0.001, 0.03]], 7, 1, 1.3, 0.7);
  k.use(0x5a8a40).box([c[0] + r * 0.1, c[1] + 0.02, c[2] - r * 0.5], [r * 0.25, 0.008, r * 0.1]);
};
const mug = (k: Kit, c: V3, fill: number) => {
  k.use(fill).lathe(c, [[0.001, 0], [0.028, 0], [0.036, 0.11], [0.001, 0.105]], 8);
  k.use(0xd0d0c8).rod([c[0], c[1] + 0.1, c[2]], [c[0] + 0.015, c[1] + 0.17, c[2]], 0.004, 4);
};
function tray(two: boolean) {
  const k = new Kit(B_PHONE); slab(k);
  if (two) { plateAt(k, [-0.07, 0.01, 0], 0.11, 0x8a4a22); bowlAt(k, [0.11, 0.01, -0.05], 0.06, 0xb8a070, 0xd8d0c0); mug(k, [0.12, 0.01, 0.08], 0x7a5436); }
  else { bowlAt(k, [-0.06, 0.01, 0], 0.095, 0xb8642c, 0xd8c090); mug(k, [0.12, 0.01, -0.05], 0xc08a3a); k.use(0xc8b088).rod([0.06, 0.015, 0.04], [0.17, 0.015, 0.1], 0.005, 4); }
  return k.m;
}
function crockery() {
  const k = new Kit(B_PHONE); slab(k);
  for (let i = 0; i < 4; i++) k.use(0xd0ccc2, 1, 0.8 + i * 0.05).lathe([-0.07, 0.01 + i * 0.025, 0], [[0.001, 0], [0.06, 0], [0.1, 0.025], [0.06, 0.015]], 10);
  for (let i = 0; i < 3; i++) k.use(0xc8c4ba, 1, 0.85).lathe([0.11, 0.01 + i * 0.03, 0], [[0.001, 0], [0.035, 0], [0.07, 0.05], [0.05, 0.03]], 10);
  return k.m;
}
function bowl() { const k = new Kit(B_PHONE); bowlAt(k, [0, 0, 0], 0.095, 0xa8783c, 0x6a3a22); return k.m; }
function plate() { const k = new Kit(B_PHONE); plateAt(k, [0, 0, 0], 0.12, 0x9a5a2a); return k.m; }

export const wares = (): [string, PropMesh][] => [['dabao', dabao()], ['drink', drink()], ['tray', tray(false)], ['tray2', tray(true)], ['crockery', crockery()], ['bowl', bowl()], ['plate', plate()]];
