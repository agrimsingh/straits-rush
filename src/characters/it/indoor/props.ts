/** Things people hold inside malls, museums, temples and conservatories. Node-safe. */
import { B_BAG, B_PHONE, B_UMBRELLA, type V3 } from '../../../world/crowds/people/rig';
import { GRIP, type Ware } from '../indoor2/props';
import { Kit, type PropMesh } from '../pedfit/props';

/**
 * What the hands hold. Bags hang from either hand; everything else sits in the frame of bone 21,
 * whose +Z faces the holder and whose +Y runs up.
 */
export type Thing = 'phone' | 'phoneWide' | 'cup' | 'iced' | 'shopper' | 'shopperS' | 'shopperW' | 'shopperT' | 'carrier' | 'handbag' | 'tote' | 'parcel' | 'book' | 'leaflet' | 'sutra' | 'goods' | 'camera' | 'tablet' | 'sketch' | 'flowers' | Ware;
const HANGING = new Set<Thing>(['shopper', 'shopperS', 'shopperW', 'shopperT', 'carrier', 'handbag', 'tote', 'dabao', 'drink', 'takeaway']);
/** Things that keep their own look on whoever carries them. */
export const fixed = (t: Thing | undefined) => t === 'dabao' || t === 'drink' || t === 'takeaway';
export const gripOf = (t: Thing | undefined) => (t ? GRIP[t] : undefined);
export const hangs = (t: Thing | undefined) => !!t && HANGING.has(t);

const modeOf = (bone: number) => (bone === B_BAG ? 2 : 3);
function cords(k: Kit, top: number, d: number, w: number, r = 0.005) {
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
    const p = (j: number): V3 => { const t = (j / 6) * Math.PI; return [sx * d * (1 - Math.sin(t)) ** 1.2, top - (top - 0.005) * Math.sin(t), -w * Math.cos(t)]; };
    k.rod(p(i), p(i + 1), r, 4);
  }
}

/** A stiff paper shopping bag with cord handles and a folded gusset. `mark` prints a band or a label on its faces. */
function shopper(bone: number, w: number, h: number, d: number, mark: 'none' | 'band' | 'label' | 'stripe' = 'none', cord = 0x3a3430) {
  const k = new Kit(bone), mode = modeOf(bone), top = -0.11, mid = top - h;
  k.use(0xffffff, mode).box([0, mid, 0], [d, h, w], 1.06);
  // The mouth of the bag, a turned-over rim and the crease of each gusset.
  k.use(0x2a2622, 1, 0.5).box([0, top + 0.001, 0], [d * 0.85, 0.002, w * 0.95]);
  k.use(0xffffff, mode, 0.8).box([0, top - 0.012, 0], [d + 0.003, 0.012, w + 0.003]);
  k.use(0xffffff, mode, 0.62);
  for (const s of [-1, 1]) k.box([0, mid, s * (w * 1.03 + 0.002)], [0.006, h * 0.95, 0.002]);
  const face = d * 1.06 + 0.003;
  if (mark === 'band') k.use(0xcfc8ba).box([0, mid - h * 0.45, 0], [face, h * 0.16, w * 1.05 + 0.003]);
  if (mark === 'label') k.use(0xd4cec2).box([0, mid + h * 0.15, 0], [face, h * 0.12, w * 0.45]);
  if (mark === 'stripe') { k.use(0xffffff, mode, 0.55); for (const s of [-0.5, 0, 0.5]) k.box([0, mid, s * w], [face, h * 0.98, w * 0.12]); }
  k.use(cord); cords(k, top, d, w * 0.4);
  return k.m;
}

/** A soft plastic carrier, pinched at the handles and bulging below. */
function carrier(bone: number) {
  const k = new Kit(bone);
  k.use(0xffffff, modeOf(bone)).lathe([0, 0, 0], [[0.001, -0.47], [0.09, -0.465], [0.135, -0.42], [0.145, -0.33], [0.125, -0.22], [0.08, -0.12], [0.035, -0.04], [0.015, 0.005], [0.001, 0.01]], 14, 0.55, 1.15, 0.8, 0.06);
  return k.m;
}

/** A structured leather handbag on short handles. */
function handbag(bone: number) {
  const k = new Kit(bone), mode = modeOf(bone), top = -0.1;
  k.use(0xffffff, mode).lathe([0, 0, 0], [[0.001, -0.3], [0.12, -0.3], [0.135, -0.285], [0.13, -0.2], [0.115, top - 0.01], [0.1, top], [0.001, top]], 16, 0.42, 1.15, 0.45);
  k.use(0xffffff, mode, 0.7).box([0, top - 0.05, 0], [0.056, 0.045, 0.12]);
  k.use(0xb09a68).box([0, top - 0.095, 0], [0.06, 0.012, 0.015]);
  k.use(0xffffff, mode, 0.75); cords(k, top, 0.04, 0.06, 0.008);
  return k.m;
}

/** A flat boxed purchase carried level in both hands. */
function parcel(bone: number) {
  const k = new Kit(bone);
  k.use(0xffffff, 3).box([0, 0.03, 0], [0.15, 0.06, 0.11]);
  k.use(0xffffff, 3, 0.75).box([0, 0.075, 0], [0.154, 0.018, 0.114]);
  k.use(0xd2cabb).box([0, 0.03, 0], [0.018, 0.064, 0.116]);
  return k.m;
}

/** A canvas tote with long straps. */
function tote(bone: number) {
  const k = new Kit(bone);
  k.use(0xffffff, modeOf(bone)).lathe([0, 0, 0], [[0.001, -0.52], [0.1, -0.52], [0.13, -0.5], [0.14, -0.4], [0.14, -0.24], [0.135, -0.22], [0.001, -0.25]], 14, 0.38, 1.25, 0.5, 0.03);
  k.use(0xffffff, modeOf(bone), 0.8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.rod([sx * 0.05, -0.23, sz * 0.08], [sx * 0.008, 0.01, sz * 0.02], 0.009, 4);
  return k.m;
}

/** Two leaves opening toward the holder. */
function leaves(k: Kit, w: number, h: number, open: number, thick: number, page: number, cover: number, mode = 3, lines = 0) {
  for (const s of [-1, 1]) {
    const dx = s * Math.cos(open), dz = Math.sin(open), nx = -s * Math.sin(open), nz = Math.cos(open);
    const at = (u: number, v: number, o: number): V3 => [dx * u * w + nx * o, v * h, dz * u * w + nz * o];
    const face = (u0: number, u1: number, v0: number, v1: number, o: number, f: number) => {
      const n: V3 = [nx * f, 0, nz * f];
      k.quad(k.v(at(u0, v0, o), n), k.v(at(u1, v0, o), n), k.v(at(u1, v1, o), n), k.v(at(u0, v1, o), n));
    };
    k.use(page); face(0, 1, -1, 1, thick, 1);
    k.use(cover, mode); face(0, 1.05, -1.06, 1.06, -0.002, -1); face(1, 1.05, -1.06, 1.06, 0, 1); face(0, 1.05, 1, 1.06, 0, 1); face(0, 1.05, -1.06, -1, 0, 1);
    k.use(page, 1, 0.7); face(0.97, 1, -1, 1, thick + 0.001, 1);
    k.use(0x6a665e, 1, 0.9);
    for (let i = 0; i < lines; i++) { const v = 0.7 - (i * 1.4) / Math.max(1, lines - 1); face(0.15, 0.85 - (i % 3) * 0.08, v - 0.05, v + 0.05, thick + 0.002, 1); }
  }
}

function book() { const k = new Kit(B_PHONE); leaves(k, 0.15, 0.11, 0.35, 0.015, 0xd8d2c4, 0xffffff, 3, 6); return k.m; }
function leaflet() {
  const k = new Kit(B_PHONE); leaves(k, 0.17, 0.12, 0.22, 0.004, 0xd6d0c2, 0xffffff, 3, 0);
  // A plan printed across both leaves.
  for (const s of [-1, 1]) {
    const c = Math.cos(0.22), n = Math.sin(0.22), at = (u: number, v: number): V3 => [s * c * u * 0.17 - s * n * 0.007, v * 0.12, n * u * 0.17 + c * 0.007];
    const N: V3 = [-s * n, 0, c];
    const patch = (col: number, u0: number, u1: number, v0: number, v1: number) => { k.use(col); k.quad(k.v(at(u0, v0), N), k.v(at(u1, v0), N), k.v(at(u1, v1), N), k.v(at(u0, v1), N)); };
    patch(0x8a9a78, 0.12, 0.55, -0.1, 0.7); patch(0xb08a60, 0.6, 0.9, -0.6, 0.3); patch(0x7a8aa0, 0.15, 0.5, -0.7, -0.25);
  }
  return k.m;
}
function sutra() { const k = new Kit(B_PHONE); leaves(k, 0.1, 0.14, 0.3, 0.012, 0xd8ccb0, 0x7a2a22, 1, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const c = Math.cos(0.3), n = Math.sin(0.3), at = (u: number, v: number): V3 => [s * c * u * 0.1 - s * n * 0.015, v * 0.14, n * u * 0.1 + c * 0.015], N: V3 = [-s * n, 0, c], u = 0.2 + i * 0.15;
    k.use(0x4a4038); k.quad(k.v(at(u, -0.75), N), k.v(at(u + 0.06, -0.75), N), k.v(at(u + 0.06, 0.75), N), k.v(at(u, 0.75), N));
  }
  return k.m; }
function sketch() { const k = new Kit(B_PHONE); k.use(0x3a3a3c).box([0, 0, -0.008], [0.15, 0.11, 0.006]); k.use(0xdcd8cc).box([0, 0, 0.004], [0.14, 0.1, 0.006]); k.use(0x77777a).box([0.02, 0.01, 0.011], [0.06, 0.004, 0.001]); k.box([-0.03, -0.03, 0.011], [0.004, 0.04, 0.001]); return k.m; }
/** A boxed purchase turned over in the hands. */
function goods() { const k = new Kit(B_PHONE); k.use(0xffffff, 3).box([0, 0, 0], [0.08, 0.1, 0.04]); k.use(0xd8d0c0).box([0, 0.02, 0.041], [0.05, 0.035, 0.002]); k.use(0xffffff, 3, 0.7).box([0, -0.06, 0], [0.082, 0.012, 0.042]); return k.m; }
function camera() {
  const k = new Kit(B_PHONE);
  k.use(0x1e1f22).box([0, 0, 0], [0.075, 0.048, 0.03]); k.box([0, 0.06, 0], [0.025, 0.014, 0.025]);
  k.use(0x2c2d31).rod([0, 0, -0.03], [0, 0, -0.12], 0.038, 10); k.use(0x101418).rod([0, 0, -0.12], [0, 0, -0.125], 0.03, 10);
  k.use(0x101418).box([0, 0, -0.126], [0.02, 0.02, 0.001]); k.use(0x6a7a88).box([-0.01, 0, 0.031], [0.045, 0.032, 0.001]);
  return k.m;
}
function tablet() { const k = new Kit(B_PHONE); k.use(0x2a2b2e).box([0, 0, 0], [0.12, 0.085, 0.006]); k.use(0x8a9aa8).box([0, 0, 0.007], [0.108, 0.074, 0.001]); return k.m; }
/** A small bunch of orchids wrapped in paper, held upright. */
function flowers() {
  const k = new Kit(B_PHONE);
  k.use(0xc8b89a).lathe([0, 0, 0], [[0.001, -0.14], [0.015, -0.14], [0.03, 0], [0.07, 0.1], [0.001, 0.1]], 8);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = i ? 0.05 : 0;
    k.use(i % 3 ? 0x9a4a88 : 0xd8d0d4).lathe([Math.cos(a) * r, 0.1 + (i % 3) * 0.03, Math.sin(a) * r], [[0.001, -0.03], [0.035, 0], [0.001, 0.035]], 6);
  }
  return k.m;
}

export function things(): [string, PropMesh][] {
  const bags: [string, (b: number) => PropMesh][] = [
    ['shopper', (b) => shopper(b, 0.14, 0.15, 0.055, 'label')], ['shopperS', (b) => shopper(b, 0.1, 0.105, 0.045, 'none', 0xc8c0b0)],
    ['shopperW', (b) => shopper(b, 0.19, 0.125, 0.05, 'band', 0x1e1e20)], ['shopperT', (b) => shopper(b, 0.07, 0.17, 0.055, 'stripe', 0x8a7a60)],
    ['carrier', carrier], ['handbag', handbag], ['tote', tote],
  ];
  return [...bags.flatMap(([n, f]): [string, PropMesh][] => [[n, f(B_BAG)], [n + 'R', f(B_UMBRELLA)]]), ['parcel', parcel(B_PHONE)], ['book', book()], ['leaflet', leaflet()], ['sutra', sutra()], ['sketch', sketch()], ['goods', goods()], ['camera', camera()], ['tablet', tablet()], ['flowers', flowers()]];
}
