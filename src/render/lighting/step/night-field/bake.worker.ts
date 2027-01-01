import type { ResolvedLight } from '../../city/presets';
import type { FieldFixture, FieldRoute } from './api';
import { LOOK, RouteField, TEXEL, TILE, TILE_M } from './bake';
import { packTile } from './pack';

export type ToBaker =
  | { t: 'route'; route: FieldRoute; ground: boolean }
  | { t: 'lights'; gen: number; live: ResolvedLight[]; extra: FieldFixture[]; look: typeof LOOK }
  | { t: 'tile'; gen: number; i: number; j: number; ground?: Float32Array; sig?: number };
/** `need` lists the texels whose ground height the main thread has to supply before the tile can bake. */
export type FromBaker = { gen: number; i: number; j: number; sig: number; same: boolean; px: Uint16Array | null; ms: number; need?: Uint16Array };

let field: RouteField | null = null, gen = -1, asks = false;
let ground: Float32Array | undefined, gx = 0, gz = 0;
const groundAt = (x: number, z: number) => (ground ? ground[Math.floor((z - gz) / TEXEL) * TILE + Math.floor((x - gx) / TEXEL)]! : NaN);
const scope = self as unknown as { onmessage: (e: MessageEvent<ToBaker>) => void; postMessage(m: FromBaker, t: Transferable[]): void };

scope.onmessage = ({ data: m }) => {
  if (m.t === 'route') { asks = m.ground; field = new RouteField(m.ground ? { ...m.route, groundAt } : m.route); return; }
  if (!field) return;
  if (m.t === 'lights') { Object.assign(LOOK, m.look); field.setLights(m.live, m.extra); gen = m.gen; return; }
  const t0 = performance.now(), sig = field.signature(m.i, m.j);
  if (m.sig === sig) { scope.postMessage({ gen, i: m.i, j: m.j, sig, same: true, px: null, ms: 0 }, []); return; }
  if (asks && !m.ground) {
    const need = field.groundTexels(m.i, m.j);
    if (need.length) { scope.postMessage({ gen, i: m.i, j: m.j, sig, same: false, px: null, ms: 0, need }, [need.buffer]); return; }
  }
  ground = m.ground; gx = m.i * TILE_M; gz = m.j * TILE_M;
  const t = field.tile(m.i, m.j), px = t && packTile(t);
  field.tiles.clear();
  scope.postMessage({ gen, i: m.i, j: m.j, sig, same: false, px, ms: performance.now() - t0 }, px ? [px.buffer] : []);
};
