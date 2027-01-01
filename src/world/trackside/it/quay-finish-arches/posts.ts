// Slim roadside masts with chequered banners, standing where the feet of the arches stood.
import type { Track } from '../../../../sim/track';
import { Soup, up, v, type V } from '../../../../tracks/skyline-glide/mesh';
import { BEFORE } from './flag';

const STEEL = 0x8e9294, DARK = 0x34373a, PALE = 0xc8c6c0, STONE = 0x8f8b84, GOLD = 0xc49a50;
const H = 6.4, TOP = 6.0, DROP = 2.6, WIDE = 0.8;

export function markerPosts(t: Track, rich: boolean): Soup {
  const S = new Soup(), seg = rich ? 10 : 6;
  const P = (s: number, o: number, h = 0) => { const p = t.pointAt(0, s, o, h); return v(p.x, p.y, p.z); };
  BEFORE.forEach((before, i) => {
    const s = t.data.finishS - before, hw = t.sampleAt(0, s).halfWidth, yaw = t.poseAt(0, s).heading;
    const fwd = P(s + 1, 0).sub(P(s, 0)).setY(0).normalize(), back = fwd.clone().negate();
    S.foot = P(s, 0).y;
    for (const side of [1, -1]) {
      const o = side * (hw + 1.2), at = (k: number, h: number, f = 0): V => P(s, o + side * k, h).addScaledVector(fwd, f);
      S.use('cast').box(at(0, 0.15), 0.7, 0.9, 0.7, yaw, STONE, 0.6);
      S.use('iron').box(at(0, 0.63), 0.4, 0.06, 0.4, yaw, DARK, 0.8, 0);
      S.use('galv').rod(at(0, 0.6), at(0, H), 0.08, 0.055, STEEL, seg, true);
      S.rod(at(0, H), up(at(0, H), 0.08), 0.08, 0.04, STEEL, seg, true);
      // Arms hold the banner out over the verge, away from the road.
      for (const h of [TOP + 0.04, TOP - DROP - 0.04]) S.rod(at(0, h), at(WIDE + 0.2, h), 0.025, 0.025, STEEL, 5);
      // Chequered head over a plain field, gold on the last pair before the line.
      S.use('cloth');
      const cols = 4, c = WIDE / cols, field = i === BEFORE.length - 1 ? GOLD : i % 2 ? 0x4a5666 : 0x5c6066;
      const cell = (x0: number, x1: number, y0: number, y1: number, col: number) => {
        for (const [f, n] of [[-0.01, back], [0.01, fwd]] as const) S.quad(at(0.15 + x0, y0, f), at(0.15 + x1, y0, f), at(0.15 + x1, y1, f), at(0.15 + x0, y1, f), col, n);
      };
      for (let r = 0; r < 3; r++) for (let k = 0; k < cols; k++) cell(k * c, (k + 1) * c, TOP - (r + 1) * c, TOP - r * c, (r + k) % 2 ? DARK : PALE);
      cell(0, WIDE, TOP - DROP, TOP - 3 * c, field);
      // A pale stripe sits just proud of the field.
      for (const [f, n] of [[-0.015, back], [0.015, fwd]] as const) S.quad(at(0.15, TOP - DROP + 0.3, f), at(0.15 + WIDE, TOP - DROP + 0.3, f), at(0.15 + WIDE, TOP - DROP + 0.42, f), at(0.15, TOP - DROP + 0.42, f), PALE, n);
    }
  });
  return S;
}
