/** Full-colour pickup icons on a 48×48 grid. */

const INK = '#0C1B21';
const P = (d: string, fill: string, x = '') => `<path d="${d}" fill="${fill}"${x && ' ' + x}/>`;
const O = (d: string, fill: string) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`;
const L = (d: string, c: string, w = 2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const C = (x: number, y: number, r: number, fill: string, o = false) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${o ? ` stroke="${INK}" stroke-width="2.2"` : ''}/>`;
const OUT = (d: string, c: string, w: number) => L(d, INK, w + 3.4) + L(d, c, w);

const kopi = OUT('M27 16L33 3.5', '#FFF4E0', 3) + L('M30 10l.8-1.7M31.6 6.8l.6-1.4', '#E5402F', 3)
  + O('M18 13h12l9 15c3.5 8-.5 16-15 16S5.5 36 9 28z', '#E9E1D3')
  + P('M11.5 26.5h25l1 2C40.6 35.8 36.8 42.9 24 42.9S7.4 35.8 10.5 28.5z', '#A86A38')
  + P('M28 26.5h8.5l1 2c2.8 6.6.3 12.6-8.5 14 3-4 2-11-1-16z', '#8A5328')
  + P('M15 28l6-1 1 6-6 1zM24 30l5.5-1.6 1.6 5.5-5.5 1.6z', '#E8C49A')
  + L('M13.5 33c0 3.5 1.8 6 5 7', '#F6DDBB', 2.2)
  + O('M21 16l-6-9c4 0 7 1.5 9 4 2-2.5 5-4 9-4l-6 9z', '#F4EEE3')
  + OUT('M18.5 16.5h11', '#E5402F', 3) + OUT('M20 17c-5 2-8 5-8.5 9', '#E5402F', 2);

function takraw(cx = 24, cy = 24, r = 19) {
  let s = C(cx, cy, r, '#5B3512', true);
  for (let i = 0; i < 5; i++) {
    const a = (i * 72 - 90) * Math.PI / 180, b = a + 1.9;
    const pt = (t: number, k: number) => `${(cx + Math.cos(t) * r * k).toFixed(1)} ${(cy + Math.sin(t) * r * k).toFixed(1)}`;
    const d = `M${pt(a, 0.93)}Q${pt(a + 0.9, 0.12)} ${pt(b + 0.5, 0.93)}`;
    s += L(d, '#8C5416', r * 0.4) + L(d, i === 1 ? '#FF7A1F' : i % 2 ? '#E8AE3E' : '#F5C861', r * 0.28);
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${r - 0.6}" fill="none" stroke="#F0BA4C" stroke-width="2.4"/><circle cx="${cx}" cy="${cy}" r="${r + 1.3}" fill="none" stroke="${INK}" stroke-width="1.8"/>`;
}

const kite = OUT('M20 31c-3 4 2 7-4 10s-5 3-8 4', '#F06AAD', 2.4) + OUT('M22 31c1 5 7 5 5 10s-2 3-1 4', '#F06AAD', 2.4)
  + `<g transform="rotate(14 26 18)">` + O('M26 2L45 16 26 35 7 16z', '#F0519F') + P('M26 3.6L43.3 16 26 33.4z', '#C92C7C')
  + P('M17.4 10.4L26 19l8.6-8.6 4.6 3.4L26 27.5 12.8 13.8z', '#2A2B33') + L('M26 3v30M8.5 16h35', '#FFD3E8', 1.3) + '</g>';

function durian() {
  const n = 16; let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, k = i % 2 ? 0.8 : 1;
    d += `${i ? 'L' : 'M'}${(24 + Math.cos(a) * 19 * k).toFixed(1)} ${(26 + Math.sin(a) * 20 * k).toFixed(1)}`;
  }
  let t = '';
  for (const [x, y] of [[18, 16], [27, 15], [13, 25], [22, 24], [32, 23], [17, 33], [27, 32], [35, 31], [24, 39]]) t += P(`M${x - 3.4} ${y + 2.4}L${x} ${y - 3.6}l3.4 6z`, x + y > 52 ? '#6F7A22' : '#DCD86A');
  return `<g transform="rotate(-14 24 24)">${OUT('M24 10V3.5', '#7A5A32', 3.6)}${O(d + 'Z', '#A3B23C')}${P('M36 18c5 10-1 23-13 25-5 .7-7-1-8-2 12-1 20-10 21-23z', '#A9952F')}${t}</g>`;
}

const skyToll = OUT('M10 22L15 40M38 22L33 40', '#B4BEC4', 3.4) + OUT('M14 34h20', '#B4BEC4', 2.4)
  + O('M20 13l2-9h4l2 9z', '#C9D1D6') + C(24, 8.5, 6, '#B4BEC4', true) + C(24, 8.5, 3.2, '#1B2328') + C(24, 8.5, 1.2, '#FF4A3D')
  + O('M2.5 14h43l-2 14h-39z', '#A9B4BB') + P('M6.5 17.5h35l-.8 7H7.3z', '#16090B')
  + L('M11 19.5l3 1.5-3 1.5M22.5 19.5l3 1.5-3 1.5M34 19.5l3 1.5-3 1.5', '#FF6A55', 3)
  + P('M12 43h24l-4-4H16z', '#FF4A3D', 'opacity=".55"');

const bulb = (x: number, y: number) => C(x, y, 10, '#FFC94D').replace('/>', ' opacity=".25"/>') + OUT(`M${x} ${y - 11}v4`, '#59636B', 3) + C(x, y, 7, '#FFD36B', true) + C(x, y, 4, '#FFF3C4');
const showtime = OUT('M3 8c12 12 30 12 42 0', '#8A7660', 2.2)
  + O('M14.5 14.5l7 1.2-4.6 9z', '#FF6A4D') + O('M27 15.7l7-1.2-2.4 10.2z', '#1FB5A8')
  + OUT('M8 12v4M40 12v4M24 33v-17', '#8A7660', 1.8) + bulb(9, 24) + bulb(39, 24) + bulb(24, 38.5);

const chope = `<g transform="rotate(-10 24 26)">` + O('M6 14h36a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V16a2 2 0 0 1 2-2z', '#5BB9EF')
  + P('M5.1 29c6-5 12 4 18.9 0s12.9 4 18.9 0v4c-6 4-12-4-18.9 0S11.1 28 5.1 33z', '#FFFFFF') + P('M5.2 34.5h37.6V36q0 1-1 1H6.2q-1 0-1-1z', '#3A96D2')
  + L('M13 22h22', '#1F6FA8', 2.6) + O('M16 22c1-8 5-13 11-16 0 6 6 9 5 16z', '#FFFFFF') + P('M26.5 9c-1 5-2 8-1.5 12h5.8c.4-5-3.8-7.6-4.3-12z', '#D5E6F0') + '</g>';

const marble = (x: number, y: number, r: number, c = '#35D0C0', c2 = '#FFB21E') => C(x, y, r, '#BDEFEA', true)
  + P(`M${x - r * 0.75} ${y + r * 0.35}C${x - r * 0.3} ${y - r * 0.9} ${x + r * 0.2} ${y + r * 0.3} ${x + r * 0.8} ${y - r * 0.3}C${x + r * 0.4} ${y + r * 0.9} ${x - r * 0.2} ${y - r * 0.1} ${x - r * 0.75} ${y + r * 0.35}z`, c)
  + L(`M${x - r * 0.4} ${y + r * 0.45}Q${x} ${y - r * 0.1} ${x + r * 0.45} ${y - r * 0.35}`, c2, r * 0.22) + C(x - r * 0.4, y - r * 0.42, r * 0.2, '#fff');

const guliTin = O('M6 26v12c0 8 36 8 36 0V26z', '#A9B4BC') + P('M7.2 30c8 4 14 4 17 4v7.5c-8 0-16-2-16.8-4z', '#C9D2D8') + '<ellipse cx="24" cy="26" rx="18" ry="6.5" fill="#3B464E" stroke="#0C1B21" stroke-width="2.2"/>'
  + marble(17, 23.5, 7) + marble(31, 23, 7, '#FF7A59', '#FFE08A')
  + '<ellipse cx="24" cy="11" rx="17" ry="5.5" transform="rotate(-14 24 11)" fill="#D5DCE1" stroke="#0C1B21" stroke-width="2.2"/><ellipse cx="24" cy="11" rx="9" ry="2.4" transform="rotate(-14 24 11)" fill="#9AA6AE"/>'
  + C(24, 38, 2.6, '#5E6A73');

const iceKacang = O('M18 38h12l2 6H16z', '#BFD8E0') + O('M7 33c1-14 8-27 17-29 9 2 16 15 17 29z', '#F2F7F5')
  + P('M9.5 30c1-12 7-23.5 14.5-24.8 7.5 1.3 13 12 14 22-3 5-5-1-7 1s-3 6-6 3-4-4-6-1-3 5-5 1-3 0-4.5-1.2z', '#35BE63')
  + P('M24 5.2c7.5 1.3 13 12 14 22-3 5-5-1-7 1-1-9-3-17-7-23z', '#259C50') + L('M21 10c-3 4-5 8-6 12', '#FF6F9C', 3) + L('M25 8c1.5 5 1.5 9 .5 13', '#8A4B22', 2.6)
  + C(22, 5.5, 2.6, '#5E2A1E', true) + O('M4 32h40c-1 7-9 9-20 9S5 39 4 32z', '#D7EBF2') + L('M10 35.5c3 1.6 7 2.2 11 2.3', '#fff', 2);

const towLine = OUT('M17 38c-20-2-16-24-2-26s20 10 12 18-18 0-12-8 10 2 5 6', '#4C6BFF', 4.2) + L('M8 24l1-3M14 13.5l3-.4M26 17l1 3', '#A9B8FF', 1.8)
  + OUT('M17 38c8 1 14-2 17-8', '#4C6BFF', 4.2)
  + '<g transform="rotate(28 37 20)">' + O('M31 13a6 6 0 0 1 12 0v14a6 6 0 0 1-12 0z', '#F4F6F8') + P('M38.5 8.6A5 5 0 0 1 41.9 13v14a5 5 0 0 1-3.4 4.5z', '#C6CED8') + P('M32.1 11h9.8V9.5a6 5 0 0 0-9.8 0zM32.1 29h9.8v1.5a6 5 0 0 1-9.8 0z', '#2F48D8') + '</g>';

function guliBody() {
  return `<g transform="rotate(-24 24 24)"><path d="M2.8 24a21.2 7.5 0 0 1 42.4 0" fill="none" stroke="${INK}" stroke-width="5"/><path d="M2.8 24a21.2 7.5 0 0 1 42.4 0" fill="none" stroke="#B98A35" stroke-width="2.4"/></g>`
    + C(24, 24, 15, '#0F7F86', true) + C(23, 23, 12.5, '#1BA9AE')
    + P('M12 28C15 12 27 26 36 17c-2 17-15 5-24 11z', '#6FF2DF') + P('M15 32c6-12 12-3 19-10-4 14-12 6-19 10z', '#FFB21E') + `<ellipse cx="18" cy="16.5" rx="4" ry="2.4" transform="rotate(-35 18 16.5)" fill="#fff"/>`
    + `<g transform="rotate(-24 24 24)"><path d="M2.8 24a21.2 7.5 0 0 0 42.4 0" fill="none" stroke="${INK}" stroke-width="5"/><path d="M2.8 24a21.2 7.5 0 0 0 42.4 0" fill="none" stroke="#E5B85A" stroke-width="2.4"/></g>`;
}

const tier = (y: number) => O(`M12 ${y}h24v10a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3z`, '#2BB58F') + P(`M29 ${y + 1}h5.9v9q0 1.9-2 1.9H29z`, '#1D8E70') + P(`M13.1 ${y + 3}h21.8v3H13.1z`, '#F3EAD2');
const tingkat = OUT('M9 40V15C9 -1 39 -1 39 15v25', '#D9A840', 2.8) + tier(30) + L('M13 29.5h22', '#FFE7A0', 2.5) + tier(16.5) + O('M11 14h26v3.5H11z', '#7FE0C0');

const skip = OUT('M15 30l-5 9M33 30l5 9', '#D5DCE0', 2) + OUT('M7 40h34M12 40v4M36 40v4', '#FFC94D', 3)
  + O('M2 16h11v5H2zM35 16h11v5H35z', '#C9D1D6') + OUT('M24 11V5', '#C9D1D6', 2.4) + C(24, 5, 3, '#FFC233', true)
  + O('M16 10h16v12H16z', '#EFE6D2') + P('M19 13h10v4H19z', '#1E3A46')
  + O('M8 20h32c0 8-5 12-16 12S8 28 8 20z', '#FF8A3A') + L('M9.5 22h29', '#5A2A12', 2.4) + C(18.5, 26.5, 2.6, '#FFF0B8') + C(29.5, 26.5, 2.6, '#FFF0B8');

const cache: Record<string, string> = {};
const MAKERS: Record<string, () => string> = {
  kopi_boost: () => kopi, takraw_ball: () => takraw(), homing_kite: () => kite, durian_trap: durian, sky_toll: () => skyToll,
  showtime: () => showtime, chope_lane: () => chope, guli_tin: () => guliTin, ice_kacang: () => iceKacang, tow_line: () => towLine,
  guli: guliBody, tingkat: () => tingkat, skip: () => skip,
};
const VARIANTS: Record<string, string> = { kopi_x3: 'kopi_boost', takraw_x3: 'takraw_ball', kite_x3: 'homing_kite', durian_x3: 'durian_trap' };
const ROLES: Record<string, string> = { boost: 'kopi_boost', straight_projectile: 'takraw_ball', homing_projectile: 'homing_kite', trap: 'durian_trap', leader_attack: 'sky_toll', invincibility: 'showtime', defense: 'chope_lane', economy: 'guli_tin', area_blast: 'ice_kacang', tether: 'tow_line' };
Object.assign(ROLES, { shot: 'takraw_ball', seeker: 'homing_kite', hunter: 'sky_toll', invincible: 'showtime', guard: 'chope_lane', shield: 'chope_lane', blast: 'ice_kacang' });
const EXTRA: Record<string, string> = { coin: 'guli', coins: 'guli_tin', boost: 'kopi_boost', token_tin: 'guli_tin', otter_rush: 'sky_toll', parade_glow: 'showtime', ice_blast: 'ice_kacang', tow: 'tow_line', rescue: 'skip', pickup: 'tingkat', box: 'tingkat', kopi: 'kopi_boost', tiffin: 'tingkat' };

export const ITEM_ICON_IDS = [...Object.keys(MAKERS), ...Object.keys(VARIANTS)];

/** Resolve any item-ish id to [family, triple]. */
export function resolveItem(id: string, family?: string, role?: string): [string, boolean] | null {
  if (Object.hasOwn(VARIANTS, id)) return [VARIANTS[id], true];
  for (const k of [id, family, EXTRA[id]]) if (k && Object.hasOwn(MAKERS, k)) return [k, false];
  if (role && Object.hasOwn(ROLES, role)) return [ROLES[role], false];
  return null;
}

const put = (b: string, x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">${b}</g>`;

export function itemBody(fam: string, n = 1): string {
  const key = fam + n;
  if (cache[key]) return cache[key];
  const b = (cache[fam + 1] ??= MAKERS[fam]());
  if (n <= 1) return b;
  const s = 0.6;
  const out = n === 2 ? put(b, 19, 3, 0.62) + put(b, 0, 17, 0.64)
    : (fam === 'kopi_boost' ? OUT('M10 20C12 -2 36 -2 38 20M24 4v18', '#E5402F', 2) : '') + put(b, 9.6, fam === 'kopi_boost' ? 2 : 0, s) + put(b, 19.6, 19.2, s) + put(b, -0.4, 19.2, s);
  return (cache[key] = out);
}

export function unknownItemBody(color: string) {
  return O('M14 5h24l6 8-10 30H10L4 35z', color) + P('M18 18c6-6 8 6 14 0v6c-6 6-8-6-14 0z', '#0C1B21', 'opacity=".7"');
}
