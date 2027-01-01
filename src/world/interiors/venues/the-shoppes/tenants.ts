import { P } from './geo';
import type { Category, Frontage, ShopStyle } from './shop';
import type { FontKind } from './signs';

export interface Tenant { name: string; category: Category; style: ShopStyle }

const GOLD = 0xc4a060, STEEL = 0xb8bcc0, BRONZE = 0x8a6a48, BLACK = 0x2c2c2e;
const PAL: Record<Category, number[][]> = {
  fashion: [[0x8a1c1c, 0x1c1c1e, 0xc8b49a, 0x6d5a48, 0x4a5060, 0xa88a70], [0x24324a, 0xb9b2a4, 0x5a6b58, 0x8c6f52, 0x7a8aa0, 0x2a2a2a], [0xc9a0a0, 0xe0d6c6, 0x3a3a40, 0x7a4a3a, 0x9a8aa8, 0xb0a080]],
  leather: [[0xa0522d, 0x1e1c1a, 0xc9b08a, 0x7a1f24, 0x3a4a6a, 0x8a8a70], [0x2f4f4a, 0xd8c3a0, 0x5a3020, 0xc77b5a]],
  shoes: [[0xb01e28, 0x151515, 0xd0b090, 0xc0a060], [0x4a2c1a, 0x181818, 0x9a6a40, 0xe0d8cc]],
  jewellery: [[0xd4b06a, 0xd8d8dc, 0xc08870]],
  beauty: [[0xd9a0a0, 0xc8a870, 0x80a8a0, 0xe8e0d0], [0x3f7f78, 0xe0d0b0, 0xb08050]],
  cafe: [[0x6a3a2a, 0xd8a070, 0xf0e0d0], [0x2e4a40, 0xc09060, 0x7a4a30]],
  tea: [[0xc8a040, 0xd0aa48, 0x8a2a20, 0xc8a040, 0x2a2a2a, 0xb89038]],
  dining: [[0x7a2e20, 0xc08040], [0x30403a, 0xa08050]],
  gallery: [[0xb5452c, 0x2a4a6a, 0xd9a845, 0x1e1e1e], [0x5a7a70, 0xd8cbb0, 0x8a5a6a, 0x303040]],
};

let n = 0;
function T(name: string, category: Category, front: Frontage, fascia: number, o: Partial<ShopStyle> & { font?: FontKind } = {}): Tenant {
  const i = n++, pals = PAL[category];
  const light = ((fascia >> 16) + ((fascia >> 8) & 255) + (fascia & 255)) / 3 > 120;
  return { name, category, style: { front, fascia, trim: GOLD, wall: 0xb8b2a8, floor: 0xa8a298, floorPat: P.marble, accent: 0x6a4a34, pal: pals[i % pals.length], sign: light ? 0x3a3028 : 0xf0e2c8, ...o } };
}

/** Tenants reported at The Shoppes. Names are set in plain type; bays are approximate. */
export const TENANTS: Record<string, Tenant[]> = {
  'c0': [
    T('RADO', 'jewellery', 'stone', 0x202022, { trim: STEEL, wall: 0xa8a49e, accent: 0x303030, font: 'sans', temp: 0.8 }),
    T('SALVATORE FERRAGAMO', 'leather', 'arch', 0x5a2420, { wall: 0xb89a80, framed: true }),
    T('VALENTINO', 'fashion', 'classic', 0xc8bcae, { pal: [0xa01818, 0xe4d8c8, 0x202020, 0xc8a0a0, 0x6a1a24, 0xb8a088], wall: 0xc4b0a8, framed: true, trim: BLACK, floor: 0xbcb4a8, temp: 0.3 }),
    T('JIMMY CHOO', 'shoes', 'portal', 0x7a7c78, { trim: 0x2a2a28, wall: 0xb8ac98, accent: 0xc04a38, floor: 0xb8b2a6, framed: true, sign: 0xfff0d8, temp: 0.35, look: 'boutique', pal: [0x151515, 0xd0b090, 0xc8b070, 0x8a2a30, 0xc0c0c4] }),
    T('TASAKI', 'jewellery', 'glass', 0x30343a, { trim: STEEL, wall: 0xa8b0b4, accent: 0x3a4048, temp: 0.7, font: 'sans', floor: 0x909498 }),
    T('TWG TEA', 'tea', 'portal', 0xc8b088, { wall: 0x8a6c4c, floor: 0xb08a58, temp: 0.1, floorPat: P.tileGrid, accent: 0x3a2618, sign: 0xfff4e0, look: 'salon' }),
    T('GIVENCHY', 'fashion', 'stone', 0x1a1a1c, { wall: 0xc4c0ba, floor: 0xb8b8b4, trim: STEEL, accent: 0x2a2a2a, font: 'grotesk', temp: 0.6 }),
    T('BOUCHERON', 'jewellery', 'arch', 0x1f3a34, { wall: 0x7a9078, accent: 0x2a4a40, floor: 0x9a9488 }),
    T('ANGELINA', 'cafe', 'arch', 0x4a3a2c, { wall: 0xc0a888, accent: 0x5a3a28, font: 'serif' }),
  ],
  'v0': [
    T('BACHA COFFEE', 'cafe', 'classic', 0x2a2218, { wall: 0xc08040, accent: 0x4a2a18, pal: [0xc06020, 0xe0a040, 0x6a3018], sign: 0xf0c880 }),
    T('MANOLO BLAHNIK', 'shoes', 'portal', 0xb8b0a4, { wall: 0xa88a90, floorPat: P.plank, floor: 0x8a6a4a }),
    T('DELVAUX', 'leather', 'stone', 0x3a1414, { wall: 0x8a6a58, floor: 0x6a5a4a, floorPat: P.carpet }),
    T('FENDI', 'leather', 'glass', 0xc8b490, { trim: 0xc8b490, wall: 0x9a7a58, floor: 0x8a8070, accent: 0x1e3a2c, pal: [0xb08040, 0x1e1a16, 0xe0c080, 0x6a4028, 0x7a8a9a, 0xa04a30], look: 'clear', font: 'grotesk', sign: 0x2a241c }),
    T('LA MER', 'beauty', 'glass', 0x2a4a44, { trim: STEEL, wall: 0x9aa8a0, accent: 0x3a6a60, temp: 0.5, pal: PAL.beauty[1] }),
    T('MONCLER', 'fashion', 'grid', 0x202428, { trim: STEEL, wall: 0xb0b8c0, accent: 0x304050, font: 'grotesk', temp: 0.8 }),
    T('FRANCK MULLER', 'jewellery', 'stone', 0x1c2434, { wall: 0x988f84, accent: 0x2a3048, floor: 0x5a5a60, floorPat: P.carpet }),
    T('MAX MARA', 'fashion', 'classic', 0xb09a7c, { wall: 0xc0a888, pal: [0xa87a48, 0xd8c0a0, 0x5a4030, 0x242424, 0x8a8078, 0xc09060], font: 'sans', floorPat: P.plank, floor: 0x90704c }),
    T('POMELLATO', 'jewellery', 'slatted', 0x8a6a50, { wall: 0xc09a90, accent: 0x7a5a50 }),
    T('BIMBA Y LOLA', 'leather', 'glass', 0x1a1a1a, { trim: STEEL, wall: 0xc0c0c0, accent: 0x202020, font: 'grotesk', temp: 0.8, pal: [0xd05030, 0x2a60a0, 0xe0c040, 0x202020] }),
  ],
  'c1': [
    T('CHOPARD', 'jewellery', 'stone', 0x14243a, { wall: 0x8a94a8, accent: 0x24304a, framed: true, font: 'serif' }),
    T('CHRISTIAN LOUBOUTIN', 'shoes', 'slatted', 0x7a4c2c, { wall: 0xb8a080, accent: 0x8a1a1a, font: 'serif', framed: true }),
    T('BALENCIAGA', 'fashion', 'glass', 0x3a3a3a, { trim: STEEL, wall: 0x8c8c8a, floor: 0x6a6a68, floorPat: P.stone, accent: 0x404040, font: 'grotesk', temp: 0.9, pal: [0x181818, 0x5a5c50, 0xb8b8b8, 0x804020, 0x3a4a70, 0x8a2020] }),
    T('SEPHORA', 'beauty', 'grid', 0x141414, { trim: BLACK, wall: 0xb8b4b0, font: 'grotesk', temp: 0.8 }),
    T('COACH', 'leather', 'slatted', 0x8a5a34, { wall: 0xa88a68, floorPat: P.plank, floor: 0x8a6444, font: 'sans' }),
    T('ODE TO ART', 'gallery', 'glass', 0x444444, { trim: STEEL, wall: 0xbab8b4, floor: 0x7a7874, floorPat: P.stone, font: 'sans', temp: 0.6 }),
    T('TAG HEUER', 'jewellery', 'stone', 0x24262a, { trim: STEEL, wall: 0x808890, accent: 0x6a1a1a, font: 'grotesk', temp: 0.8 }),
    T('MAISON BOULUD', 'dining', 'slatted', 0x5a4030, { wall: 0xa08870, accent: 0x5a3c28, floorPat: P.plank, floor: 0x6a4a30 }),
  ],
  'v1': [
    T('VAN CLEEF & ARPELS', 'jewellery', 'classic', 0xc0bcb4, { wall: 0xb0b4a8, accent: 0x607060 }),
    T('MICHAEL KORS', 'leather', 'glass', 0x5a5448, { wall: 0xc4bca8, font: 'sans' }),
    T('YARDBIRD', 'dining', 'open', 0x6a5038, { wall: 0xa89070, accent: 0x7a5434, floorPat: P.plank, floor: 0x7a5a3a, font: 'sans', trim: BRONZE }),
    T('JO MALONE LONDON', 'beauty', 'arch', 0xd0c8b4, { trim: BLACK, wall: 0xc8c0a8, accent: 0x2a2a2a }),
    T('DIN TAI FUNG', 'dining', 'open', 0x3a2a20, { wall: 0xb09878, accent: 0x6a3a24, floorPat: P.plank, floor: 0x7a5a40, font: 'sans', pal: PAL.dining[0] }),
  ],
};
