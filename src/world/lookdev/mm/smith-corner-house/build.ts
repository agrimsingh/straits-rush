import type * as THREE from 'three';
import type { CornerHouse, CornerLot } from '../../../../tracks/chinatown-sprint/facade';
import { Mesh, SIGN } from '../../../../tracks/chinatown-sprint/kit';
import { cornerHouse } from './house';

const ROW = 96;
/** Repaints the two name boards of the house in the shared sign atlas. Returns a switch back to the earlier ones. */
function repaint(tex: THREE.Texture, keep = false) {
  const c = tex.image as HTMLCanvasElement, x = c.getContext('2d')!, y = SIGN.nanyang * ROW;
  const before = keep ? x.getImageData(0, y, c.width, 2 * ROW) : null;
  const font = (px: number) => `700 ${px}px "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", Arial, sans-serif`;
  const paint = () => {
    for (const r of [0, 1]) {
      x.save(); x.translate(0, y + r * ROW); x.scale(1, 0.75);
      x.fillStyle = '#9c2c34'; x.fillRect(0, 0, 1024, 128);
      x.fillStyle = '#f2e6cc'; x.textAlign = 'center'; x.textBaseline = 'middle';
      // Atlas cells are 8:1 and the boards about 5:1.
      [...'南洋老咖啡'].forEach((ch, k) => { x.save(); x.translate(512 + (k - 2) * 150, 52); x.scale(1.6, 1); x.font = font(72); x.fillText(ch, 0, 0); x.restore(); });
      x.translate(512, 106); x.scale(1.6, 1); x.font = font(26); x.fillText('NANYANG OLD COFFEE', 0, 0, 460);
      x.restore();
    }
  };
  paint();
  tex.needsUpdate = true;
  const after = keep ? x.getImageData(0, y, c.width, 2 * ROW) : null;
  return (on: boolean) => { const d = on ? after : before; if (d) { x.putImageData(d, 0, y); tex.needsUpdate = true; } };
}

/** `a` followed by `b` in one mesh. */
function join(a: Mesh, b: Mesh) {
  const m = new Mesh(), n = a.pos.length / 3;
  for (const k of ['pos', 'nor', 'col', 'uv', 'mat'] as const) m[k] = a[k].concat(b[k]);
  m.idx = a.idx.concat(b.idx.map((i) => i + n));
  return m;
}

/**
 * Builds the repainted corner house into the merged mesh `into`. In dev mode the body is held back
 * until `attach`, which exposes `__smithCornerHouse.set(on)` to swap it in place.
 */
export function smithCornerHouse(mode: 'on' | 'dev', into: Mesh, rich: boolean, signs: THREE.Texture) {
  let held: { lot: CornerLot; old: (g: Mesh) => void } | null = null;
  const house: CornerHouse = (lot, old) => {
    if (mode === 'dev') { held = { lot, old }; return; }
    repaint(signs); cornerHouse(into, lot, rich);
  };
  const attach = (mesh: THREE.Mesh | undefined) => {
    if (!held || !mesh) return () => {};
    const { lot, old } = held, flip = repaint(signs, true);
    const o = new Mesh(); o.shade = into.shade; old(o);
    const m = new Mesh(); cornerHouse(m, lot, rich);
    const base = join(into, o).geometry(), made = join(into, m).geometry();
    let shown = true;
    const set = (on: boolean) => {
      mesh.geometry = on ? made : base;
      if (shown !== !!on) { shown = !!on; flip(shown); }
      return { tris: (on ? m : o).tris };
    };
    const win = window as unknown as { __smithCornerHouse?: unknown };
    win.__smithCornerHouse = { set };
    const empty = mesh.geometry;
    set(true); empty.dispose();
    return () => { delete win.__smithCornerHouse; mesh.geometry = base; made.dispose(); };
  };
  return { house, attach };
}
