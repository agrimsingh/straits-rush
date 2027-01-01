// Shopfronts along the back of the arcade.
import type { Hex } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroRoom } from '../../api';
import { FIN, LEDGE, M, S, WALK, art, beam, face } from './kit';
import type { K } from './kit';
import { INNER, MEZZ, seen } from './podium';

interface Shop { sign: string; room: HeroRoom; fascia: Hex; lit?: number; poster?: string; led?: boolean; gain?: number }
const SHOPS: Record<number, Shop[]> = {
  2: [{ sign: 's_money', room: 'lobby', fascia: '#1f4a3a', lit: 0.3 }],
  3: [{ sign: 's_tea', room: 'restaurant', fascia: '#6e2420', gain: 0.6 }, { sign: 's_cafe', room: 'cafe', fascia: '#2f3a30', lit: 0.4, gain: 0.7 },
    { sign: 's_coin', room: 'shop', fascia: '#8a2c22', poster: 'p_coin', lit: 0.3, gain: 0.5 }, { sign: 's_bird', room: 'shop', fascia: '#8a5a44', led: true, lit: 0.3, gain: 0.5 }],
  5: [{ sign: 's_bird', room: 'shop', fascia: '#8a5a44', led: true, lit: 0.28, gain: 0.5 }, { sign: '', room: 'meeting', fascia: '#6e645a', lit: 0.15, gain: 0.9 },
    { sign: 's_furama', room: 'lobby', fascia: '#3a2c22', lit: 0.5, gain: 0.8 }, { sign: 's_furama', room: 'lobby', fascia: '#3a2c22', lit: 0.5, gain: 0.8 },
    { sign: '', room: 'dark', fascia: '#5a5048', lit: 0 }, { sign: 's_spa', room: 'meeting', fascia: '#7a2c28', poster: 'p_spa', lit: 0.35, gain: 0.9 }, { sign: 's_spa', room: 'cafe', fascia: '#7a2c28', lit: 0.3 }],
};
const OTHER: Shop[] = [{ sign: '', room: 'lobby', fascia: '#6a625a', lit: 0.25 }, { sign: '', room: 'office', fascia: '#5e5850', lit: 0.15, gain: 0.9 }, { sign: 's_money', room: 'cafe', fascia: '#1f4a3a', lit: 0.3 }];

export function shops(k: K) {
  const { m, g, lod } = k;
  if (lod === 2) return;
  INNER.forEach((a, i) => {
    const f = frameOn(a, INNER[(i + 1) % 8]), L = f.len, y0 = g + WALK, y1 = g + MEZZ - 0.75;
    if (i === 0 || i === 7) { service(k, f, i); return; }
    if (i === 4) { corner(k, f); return; }
    const list = SHOPS[i], n = list ? list.length : Math.max(1, Math.round(L / 8)), w = L / n;
    m.use(M.wallIn).rect(f, 0, y1, L, g + MEZZ);
    for (let b = 0; b < n; b++) {
      const sh = list ? list[b] : OTHER[(b + i) % 3], s0 = b * w + 0.4, s1 = (b + 1) * w - 0.4, lit = sh.lit ?? 0.3;
      const win = { room: sh.room, tint: '#4a443e' as Hex, lit, kelvin: 2900 + (b % 3) * 350, reflect: 0.5, depth: 6, seed: 300 + i * 17 + b * 5, grade: { gain: sh.gain ?? 0.6 } };
      if (lod) { m.pane(f, b * w, y0, (b + 1) * w, y1, 0, { ...win, frame: [0.1, 0], frameColor: '#6e5a50' }); continue; }
      m.use(M.stone).box(f, b * w, y0, -0.3, s0, y1, 0.05, 9); m.box(f, s1, y0, -0.3, (b + 1) * w, y1, 0.05, 5);
      face(m, [at(f, s0, y1, -0.3), at(f, s1, y1, -0.3), at(f, s1, y1, 0), at(f, s0, y1, 0)], [0, -1, 0]);
      m.pane(f, s0, y0, s1, y1, -0.3, win);
      const cols = Math.max(2, Math.round((s1 - s0) / 1.8));
      m.use(M.frame);
      for (let c = 1; c < cols; c++) { const s = s0 + ((s1 - s0) * c) / cols; m.box(f, s - 0.04, y0, -0.3, s + 0.04, y1, -0.22, FIN); }
      m.box(f, s0, y0 + 2.2, -0.3, s1, y0 + 2.28, -0.22, LEDGE);
      m.use(S('paint', sh.fascia, { rough: 0.5, bounce: 0.6 })).box(f, s0, y1, 0, s1, g + MEZZ - 0.05, 0.12, 45);
      if (sh.sign) { const c = (s0 + s1) / 2, hw = Math.min(2.4, (s1 - s0) / 2 - 0.1); m.use(art(sh.sign, { glow: 0.2, glowColor: '#fff0dc', fill: 0.3 })).rect(f, c - hw, y1 + 0.06, c + hw, g + MEZZ - 0.11, 0.13); }
      if (seen(i)) {
        const cw = (s1 - s0) / cols, c = s0 + cw * Math.floor(cols / 2); m.use(M.steel);
        for (const d of [-0.12, 0.12]) m.box(f, c + d - 0.02, y0 + 0.8, -0.25, c + d + 0.02, y0 + 1.6, -0.18, FIN);
        m.use(M.frame).box(f, s0, y0, -0.3, s1, y0 + 0.15, -0.22, 17);
        if (sh.poster) { const pc = s1 - cw / 2, ph = Math.min(0.7, cw / 2 - 0.1); m.use(art(sh.poster, { glow: 0.12, glowColor: '#fff0dc', fill: 0.1 })).rect(f, pc - ph, y0 + 0.7, pc + ph, y0 + 0.7 + ph * 2, -0.28); }
        if (sh.led) m.use(art('s_red', { glow: 0.8, glowColor: '#ff5030', fill: 0.5 })).rect(f, s1 - cw + 0.15, y0 + 1.75, s1 - 0.15, y0 + 2.15, -0.27);
      }
    }
  });
}

/** Shop behind the corner arch. */
function corner(k: K, f: HeroFrame) {
  const { m, g, lod } = k, L = f.len, y0 = g + WALK, y1 = g + MEZZ - 0.75;
  const win = { room: 'shop' as HeroRoom, tint: '#4a443e' as Hex, lit: 0.4, kelvin: 3200, reflect: 0.5, depth: 6, seed: 911, grade: { gain: 0.6 } };
  m.use(M.wallIn).rect(f, 0, y1, L, g + MEZZ);
  if (lod) { m.pane(f, 0, y0, L, y1, 0, win); return; }
  m.use(M.stone).reveal(f, 0, y0, L, y1, -0.3, 0);
  m.pane(f, 0, y0, L, y1, -0.3, win);
  m.use(M.frame);
  for (let c = 0; c <= 2; c++) m.box(f, (c * L) / 2 - 0.04, y0, -0.3, (c * L) / 2 + 0.04, y1, -0.22, FIN);
  m.box(f, 0, y0 + 2.2, -0.3, L, y0 + 2.28, -0.22, LEDGE);
  m.use(S('paint', '#8a5a44', { rough: 0.5, bounce: 0.6 })).box(f, 0, y1, 0, L, g + MEZZ - 0.05, 0.12, 45);
  m.use(art('s_horse', { glow: 0.2, glowColor: '#fff0dc', fill: 0.3 })).rect(f, 0.2, y1 + 0.08, L - 0.2, g + MEZZ - 0.13, 0.13);
  m.use(art('s_red', { glow: 0.8, glowColor: '#ff5030', fill: 0.5 })).rect(f, L / 2 + 0.2, y0 + 1.75, L - 0.2, y0 + 2.15, -0.27);
  m.light({ pos: at(f, L / 2, g + 2.8, 3.8), color: '#ffd6a6', intensity: 0.7, range: 11, live: true });
}

function service(k: K, f: HeroFrame, i: number) {
  const { m, g, lod } = k, y0 = g + WALK;
  m.use(M.wallIn).rect(f, 0, y0, f.len, g + MEZZ);
  if (lod) return;
  const n = Math.max(1, Math.round(f.len / 9));
  for (let b = 0; b < n; b++) {
    const c = ((b + 0.5) * f.len) / n;
    m.use(i === 7 && b === 0 ? M.hole : M.louvre).rect(f, c - 2.5, y0, c + 2.5, y0 + 3, 0.04);
    m.use(M.iron).box(f, c - 2.6, y0 + 3, 0, c + 2.6, y0 + 3.2, 0.2, 45);
  }
  beam(m.use(M.steel), at(f, 0.5, g + MEZZ - 0.15, 0.15), at(f, f.len - 0.5, g + MEZZ - 0.15, 0.15), 0.08);
}
