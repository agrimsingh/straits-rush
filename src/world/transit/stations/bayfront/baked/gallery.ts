/** Signage shown only with the baked hall: inside the glazed gallery east of the void and under the escalator bank. */
import type { Build } from '../../../kit/build';
import { FE, FW, glow } from '../common';
import { directory, goH, goSign, standMap, tvScreen, wrapAd, type Go } from '../signs';

/** One board on the gallery's back wall. `kind` tells the modeller which frame to build. */
export interface Board { kind: 'pier' | 'posters' | 'screens' | 'maps'; z: number }

export function galleryBoards(B: Build, x: number, y: number, z0: number, z1: number, rows: Go[]): Board[] {
  const A = B.atlas, out: Board[] = [], kinds: Board['kind'][] = ['posters', 'screens', 'pier', 'maps', 'posters', 'screens', 'pier', 'posters', 'maps'];
  const put = (uv: ReturnType<typeof wrapAd>, z: number, h0: number, w: number, h: number, e = 0.5) => B.onWall(uv, x, y + h0, z, w, h, FW, glow(e), 0);
  for (let i = 0, z = z0 + 2.4; z < z1 - 1.8; i++, z += 3.9) {
    const kind = kinds[i % kinds.length];
    out.push({ kind, z });
    if (kind === 'posters') for (const s of [-1, 1]) put(wrapAd(A, i * 2 + (s > 0 ? 1 : 0)), z + s * 0.72, 1.6, 1.1, 1.75, 0.45);
    else if (kind === 'maps') { put(standMap(A, i % 3), z - 0.55, 1.6, 0.9, 1.63); put(directory(A), z + 0.55, 1.6, 0.98, 1.63); }
    else if (kind === 'screens') { for (const s of [-1, 1]) put(tvScreen(A, s > 0 ? 1 : 0), z + s * 0.62, 1.55, 1.1, 0.62, 0.8); put(goSign(A, rows), z, 2.55, 1.9, goH(rows.length, 1.9), 0.7); }
  }
  return out;
}

/** Direction boards on the enclosure beneath a bank that climbs toward +z and ends at `z`. */
export function enclosureBoards(B: Build, hw: number, y: number, z: number, rows: Go[]) {
  const uv = goSign(B.atlas, rows), w = 2.4, h = goH(rows.length, w);
  for (const s of [-1, 1]) {
    B.onWall(uv, s * 1.7, y + 2.925, z + 0.03, w, h, 0, glow(0.7), 0);
    B.onWall(uv, s * (hw + 0.03), y + 2.925, z - 2.35, w, h, s > 0 ? FE : FW, glow(0.7), 0);
  }
}

/** A direction board on the end of the enclosure beneath a bank on B3. */
export interface EndBoard { x: number; y: number; z: number; w: number; h: number; dir: number }
export function endBoard(B: Build, x: number, y: number, z: number, dir: number, w: number, rows: Go[]): EndBoard {
  const h = goH(rows.length, w);
  B.onWall(goSign(B.atlas, rows), x, y, z, w, h, dir > 0 ? 0 : Math.PI, glow(0.7), 0);
  return { x, y, z, w, h, dir };
}
