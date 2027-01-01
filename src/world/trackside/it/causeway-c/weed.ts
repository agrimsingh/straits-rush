// Hides trees that other systems planted on ground the stands occupy; clearances only reach the city's own trees.
import { clearanceBounds, clearanceSpan, query, type Clearance } from '../../../vegetation/core/api';
import { INFO, IS_TALL, type VegField } from '../../../vegetation/runtime/field';

export function weeder(areas: Clearance[]) {
  let field: VegField | null = null, off: (() => void) | null = null;
  const boxes = areas.map((c) => ({ c, b: clearanceBounds(c).map((v, i) => v + (i < 2 ? -1 : 1)) }));
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { b } of boxes) { bounds[0] = Math.min(bounds[0], b[0]!); bounds[1] = Math.min(bounds[1], b[1]!); bounds[2] = Math.max(bounds[2], b[2]!); bounds[3] = Math.max(bounds[3], b[3]!); }
  const update = () => {
    const f = query.current as VegField | null;
    if (f === field || !areas.length) return;
    off?.(); off = null; field = f;
    if (!f?.hide) return;
    off = f.hide({ bounds, plant(i) {
      const d = f.d, sp = d.sp[i]!;
      if (!d.custom[i] || !IS_TALL[sp]) return false;
      const x = d.x[i]!, y = d.y[i]!, z = d.z[i]!, h = INFO[sp]!.height * d.scale[i]!;
      for (const { c, b } of boxes) {
        if (x < b[0]! || z < b[1]! || x > b[2]! || z > b[3]!) continue;
        const s = clearanceSpan(c, x, z, 0.5);
        if (s && y + h > s[0] && y < s[1]) return true;
      }
      return false;
    } });
  };
  update();
  return { update, release() { off?.(); off = null; field = null; } };
}
