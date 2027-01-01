/** Deterministic appearance from (seed, style, body). */
import { BODY, STYLES, type StyleName } from '../shared/contract';
import { HEIGHT } from './rig';
import { P } from './parts';

export function hash32(a: number) {
  a = (a ^ 61) ^ (a >>> 16); a = (a + (a << 3)) | 0; a ^= a >>> 4; a = Math.imul(a, 0x27d4eb2d); a ^= a >>> 15;
  return a >>> 0;
}
class Rng {
  s: number;
  constructor(s: number) { this.s = hash32(s) || 1; }
  f() { let t = (this.s = (this.s + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  p(x: number) { return this.f() < x; }
  n() { return (this.f() + this.f() + this.f() - 1.5) * 1.6; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.f() * a.length)]!; }
  w<T extends string>(o: Partial<Record<T, number>>): T {
    const e = Object.entries(o) as [T, number][];
    let t = 0; for (const [, v] of e) t += v;
    let x = this.f() * t;
    for (const [k, v] of e) if ((x -= v) <= 0) return k;
    return e[e.length - 1]![0];
  }
}

// Palettes (sRGB) read off daylight street and station photographs, normalised toward albedo.
const LIGHT_TOPS = [0xd6d4cf, 0xdcdad4, 0xc9c6bf, 0xb9c4cf, 0xcfc6b4, 0xaeb0b2, 0xc8b9b5, 0xb7bfb3];
const DARK_TOPS = [0x2a2b2e, 0x303236, 0x28303f, 0x3d4147, 0x4a4f55, 0x3a3330];
const MID_TOPS = [0x7d8288, 0x6b7580, 0x8a8173, 0x66705f, 0x5d6e83, 0x9a8f86, 0x746a70];
const ACCENT_TOPS = [0x9c3b38, 0xb8903c, 0x3f6688, 0xb8746a, 0x5c7f6a, 0x7a4e66, 0xc9a35a, 0x4f8a8c];
const OFFICE_TOPS_M = [0xdcdcdc, 0xd2d6da, 0xb5c4d4, 0xa9b9cc, 0xc9cfd6, 0xcfc3c8, 0xc4c8d6, 0x8d9cab];
const OFFICE_TOPS_F = [0xd8d5cf, 0x2c2d31, 0x2d3546, 0xcbbfae, 0xc4a9a4, 0x9fb0bd, 0x7c4a4e, 0x8a8f8a, 0xb9b2a6];
const TROUSERS = [0x2a2b2e, 0x33363b, 0x2c3240, 0x55585c, 0x3b3a38, 0x8c8270, 0xa89c86, 0x4a525c];
const DENIM = [0x3a4a60, 0x4b5d75, 0x2e3848, 0x6a7c90, 0x34373d];
const CASUAL_BOTTOM = [0x2c2d30, 0xa5967c, 0x8f8573, 0x5a5f57, 0x6d7176, 0x3a4252, 0xc4beb2];
const MODEST = [0x8f7f86, 0x6e7a86, 0xa89583, 0x5f6b63, 0x7b5a63, 0x3e4658, 0xb7a99a, 0x877a66, 0x56706f, 0x9a7a6a, 0x6a5f78];
const SCARF = [0xb9a79a, 0x2f3238, 0xc7b3ad, 0x8d7b8c, 0x59677a, 0xd0c8ba, 0x7d8a7a, 0xa0786c, 0x454a55, 0xc2a98a];
const NIGHT = [0x26272b, 0x2b2f3a, 0x5e2f36, 0xcdc8c0, 0x3c4a42, 0x6b6f78, 0x8a6f5a];
const KIT = [0x2b2d31, 0xd4d4d0, 0x5d636b, 0x3d5f80, 0xa8453c, 0xb9a23e, 0x4f7f6c, 0xc26f45];
const BAGS = [0x2a2b2d, 0x2f3135, 0x3c3f44, 0x2f3848, 0x5a4636, 0x7a6248, 0xb8ad98, 0x555b52];
const SHOEBAGS = [0xd2cfc8, 0xa58a68, 0x2e2f32, 0x8c3b38, 0xc8c2b5, 0x4d5d6e];
const UMBRELLAS = [0x232529, 0x283044, 0x8a3036, 0x3d5f86, 0x8a8d90, 0x4b6a50, 0xb89a48, 0xb8bcc0, 0x6a4a78, 0x3f7a7c, 0xb06a40, 0xa87a88];

const TEAMS: [number, number][] = [[0x94443e, 0xa8a49c], [0x465a80, 0xa8a49c], [0x4a7472, 0x2c3240], [0xb07a50, 0x2c3240], [0x5a7c68, 0xa8a49c], [0xb09a5c, 0x2c2e33], [0x8a8e94, 0x94443e], [0x3a3d44, 0x6e908c], [0x6c6078, 0xa8a49c], [0x343a4a, 0x9a5a50]];
const FAN_TOPS = [0x84888c, 0x6a7a90, 0x8c7e6c, 0x707c6c, 0x8e7c76, 0x56667a, 0x7a7480, 0xa09c94];
const FAN_ACCENT = [0x9c4c44, 0xb4944e, 0x4a6a8c, 0xb07c70, 0x5a826c, 0x7c5a70, 0x4e8486, 0xb47850];

type Group = 'cn' | 'my' | 'in' | 'other' | 'visit';
const SKIN: Record<Group, number[]> = {
  cn: [0xd4ab8e, 0xcea486, 0xc79b7c, 0xbf9273, 0xd8b298],
  my: [0xc09473, 0xb98b6b, 0xb08363, 0xc59a7a, 0xa97c5d],
  in: [0xa97a5e, 0x9f7157, 0xb2846a, 0x96694f, 0xb98b6e],
  other: [0xd0a68a, 0xb88a6d, 0xdcb59e, 0xa5775c, 0x93674e],
  visit: [0xdab39a, 0xd2a88d, 0xc09274, 0xae8063, 0x9a6c52],
};

type Outfit = 'tee' | 'office' | 'smart' | 'dress' | 'skirt' | 'modest' | 'kurung' | 'kurta' | 'kit' | 'senior' | 'staff' | 'night' | 'fan' | 'child' | 'cardi' | 'modestOffice' | 'worship' | 'worker';

const MIX: Record<StyleName, Partial<Record<Outfit, number>>> = {
  mixed: { tee: 36, office: 14, smart: 12, dress: 10, skirt: 7, cardi: 6, worker: 7, kit: 4 },
  commuter: { office: 46, smart: 14, tee: 20, dress: 7, skirt: 4, cardi: 5, worker: 4 },
  office: { office: 80, smart: 10, dress: 6, skirt: 4 },
  tourist: { tee: 60, dress: 12, skirt: 6, smart: 8 },
  hawker: { tee: 58, office: 14, dress: 6, skirt: 5, smart: 7, worker: 8 },
  shopper: { tee: 50, smart: 14, dress: 12, skirt: 8, office: 6 },
  worship: { worship: 60, modest: 15, smart: 10 },
  spectator: { fan: 34, tee: 46, smart: 10, dress: 4, cardi: 3, kit: 3 },
  nightlife: { night: 65, smart: 15, dress: 12, tee: 8 },
  family: { tee: 64, dress: 12, skirt: 6, smart: 8 },
  seniors: { senior: 70, tee: 30 },
  jogger: { kit: 85, tee: 15 },
  staff: { staff: 100 },
  visitor: { tee: 40, smart: 22, dress: 12, skirt: 8, cardi: 8 },
};

/** Appearance texels per person (vec4 each). */
export const LOOK_TEXELS = 12;
export const HAIR = { thin: 0, crop: 1, part: 2, shag: 3, bob: 4, pony: 5, bun: 6, long: 7, wavy: 8 } as const;
const HAIR_LEN = [0, 0, 0, 0, 0.42, 0, 0, 0.95, 0.85];

export interface Look {
  scale: number; female: boolean; group: Group; outfit: Outfit;
  girth: number; fem: number; belly: number; loose: number;
  sleeve: number; legs: number; hem: number; layers: number;
  top: number; bottom: number; skin: number; hair: number; shoe: number; accent: number; bag: number; scarf: number; umbrella: number; hat: number;
  portrait: number; hairStyle: number; shape: number; hairLen: number; hairVol: number; hair2: number; skirtLen: number; flare: number; skirtTrim: number;
  mask: number; pattern: number; rough: number; face: number; headScale: number; shoulder: number;
  fan: boolean; tempo: number; gaze: number; gait: number; stride: number; stoop: number; phase: number; idle: number; carry: boolean; calm: boolean;
}

/** `spectator` marks race onlookers dressed in an everyday style. */
export function makeLook(seed: number, styleIdx: number, body: number, spectator = false): Look {
  const style = STYLES[styleIdx] ?? 'mixed';
  const r = new Rng(hash32(seed * 31 + styleIdx * 7919 + body * 104729 + 17));
  const tourist = style === 'tourist' || (style === 'visitor' && r.p(0.5)) || (style === 'mixed' && r.p(0.12));
  // Resident mix roughly 74 / 13.5 / 9 / 3.5; central districts carry visitors too.
  const group: Group = tourist && r.p(0.7) ? 'visit' : r.w<Group>({ cn: 74, my: 13.5, in: 9, other: 3.5, visit: style === 'worship' ? 0 : 6 });
  const female = r.p(0.5);
  const child = body === BODY.child, senior = body === BODY.senior || (!child && body === BODY.adult && (style === 'seniors' ? r.p(0.6) : (style === 'mixed' || style === 'hawker') && r.p(0.08)));

  let outfit: Outfit;
  if (child) outfit = 'child';
  else if (body === BODY.kit) outfit = 'kit';
  else if (senior && style !== 'staff' && style !== 'office') outfit = style === 'worship' ? 'worship' : 'senior';
  else outfit = r.w<Outfit>(MIX[style]);
  if ((outfit === 'dress' || outfit === 'skirt') && !female) outfit = style === 'office' ? 'office' : 'tee';
  if (outfit === 'modest' && !female) outfit = 'worship';
  if (!child && outfit !== 'kit' && outfit !== 'staff') {
    if (group === 'my' && female && r.p(0.65)) outfit = outfit === 'office' ? 'modestOffice' : r.p(style === 'worship' || style === 'family' ? 0.5 : 0.25) ? 'kurung' : 'modest';
    else if (group === 'my' && !female && r.p(style === 'worship' ? 0.5 : 0.04)) outfit = 'kurung';
    else if (group === 'in' && r.p(style === 'worship' ? 0.6 : outfit === 'office' ? 0.08 : 0.15)) outfit = 'kurta';
    else if (group === 'visit' && female && outfit !== 'office' && r.p(0.05)) outfit = 'modest';
  }

  // Stature. Singapore adults average about 1.71 m (men) and 1.60 m (women).
  let h: number;
  if (child) h = r.r(1.08, 1.42);
  else {
    h = (female ? 1.6 : 1.71) + r.n() * 0.065 - (senior ? 0.05 : 0) + (group === 'visit' ? 0.03 : 0);
    h = Math.min(1.92, Math.max(1.45, h));
  }
  const scale = h / HEIGHT;
  const build = clamp(r.n() * 0.6 + 0.1 + (r.p(0.15) ? 0.6 : 0) + (senior ? 0.1 : 0) + (body === BODY.kit ? -0.4 : 0), -0.9, 1.5);
  const calm = style === 'worship';

  const anyTop = () => { const x = r.f(); if (style === 'spectator') return x < 0.22 ? r.pick(FAN_TOPS) : x < 0.6 ? r.pick(DARK_TOPS) : x < 0.82 ? r.pick(MID_TOPS) : r.pick(FAN_ACCENT); return x < 0.36 ? r.pick(LIGHT_TOPS) : x < 0.68 ? r.pick(DARK_TOPS) : x < 0.88 ? r.pick(MID_TOPS) : r.pick(ACCENT_TOPS); };
  const L: Look = {
    scale, female, group, outfit,
    girth: child ? build * 0.4 - 0.1 : build - (female ? 0.15 : 0), fem: female && !child ? r.r(0.75, 1.1) : female ? 0.15 : r.r(-0.2, 0.1),
    belly: child ? 0.3 : Math.min(1.3, Math.max(0, build) * (female ? 0.5 : 0.85) + (senior ? 0.25 : 0)), loose: 0.5,
    sleeve: 0.33, legs: 1, hem: 0.86, layers: 0,
    top: anyTop(), bottom: r.p(0.45) ? r.pick(DENIM) : r.pick(CASUAL_BOTTOM), skin: jitter(r.pick(SKIN[group]), r, 0.05),
    hair: 0x1c1816, shoe: r.pick([0x262628, 0x2e3034, 0x3a3d42, 0x5e6064, 0x4e3b2e, 0x6e5540, 0x2f3a4c, 0x8a8478, 0xb9b6ae, 0x5a3a36]), accent: r.pick([...DARK_TOPS, ...ACCENT_TOPS, ...LIGHT_TOPS]),
    bag: r.pick(BAGS), scarf: r.pick(SCARF), umbrella: r.p(0.2) ? r.pick(UMBRELLAS.slice(0, 2)) : r.pick(UMBRELLAS), hat: r.pick([0x2c2e33, 0xd0ccc2, 0x34405a, 0x8a4a44, 0x4f6a58, 0x5a7a96, 0x7c7f84, 0xb8a47c]),
    portrait: 0, hairStyle: 0, shape: r.f(), hairLen: 0, hairVol: r.r(0.6, 1.2), hair2: 0, skirtLen: 0, flare: 0.1, skirtTrim: 0.3,
    mask: 0, pattern: 0, rough: r.r(0.84, 0.95), face: r.f(), headScale: child ? 1.2 - (h - 1.08) * 0.3 : r.r(0.98, 1.04), shoulder: (female ? -0.012 : 0.006) + build * 0.008 + r.r(-0.006, 0.006),
    gaze: r.r(-0.4, 0.4), fan: style === 'spectator', tempo: style === 'spectator' ? 0.75 + 0.5 * ((r.s % 997) / 997) : 0.85 + 0.3 * ((r.s % 997) / 997), gait: senior ? 2 : r.p(0.5) && !calm ? 1 : 0, stride: r.r(0.93, 1.06) * (senior ? 0.9 : 1),
    stoop: senior ? r.r(0.05, 0.16) : r.r(-0.02, 0.05), phase: r.f(), idle: Math.floor(r.f() * 10), carry: false, calm,
  };
  const on = (bit: number) => { L.mask |= 1 << bit; };
  // layers bits: 1 collar/placket, 2 lanyard, 4 open outer layer (accent = outer), 8 belt, 64 sleeveless vest
  // pattern: 0 plain, 1 stripes, 2 ditsy/floral, 3 colour block, 4 check

  // hair
  const light = group === 'visit' || group === 'other';
  L.hair = senior ? r.pick([0x8e8c88, 0xa9a7a2, 0x6e6b68, 0x4a4643, 0x2a2624]) : light && r.p(0.45) ? r.pick([0x4a3325, 0x6b4c33, 0x9a7b52, 0x3a2a20]) : r.pick([0x2a2421, 0x2e2724, 0x382c25, 0x322a26, ...(female ? [0x4a362b, 0x5a4132] : [0x4a382c, 0x24201e])]);
  let scarf = false;
  const hs = r.f();
  if (female) {
    if (senior) L.hairStyle = hs < 0.45 ? HAIR.bob : hs < 0.75 ? HAIR.shag : HAIR.bun;
    else if (outfit === 'kit') L.hairStyle = hs < 0.75 ? HAIR.pony : HAIR.bun;
    else L.hairStyle = hs < 0.28 ? HAIR.long : hs < 0.45 ? HAIR.wavy : hs < 0.68 ? HAIR.bob : hs < 0.9 ? HAIR.pony : hs < 0.96 ? HAIR.bun : HAIR.shag;
    if (senior && L.hairStyle === HAIR.bob && r.p(0.5)) L.hairLen = -1; // curly perm
  } else {
    if (senior) L.hairStyle = hs < 0.25 ? HAIR.thin : hs < 0.65 ? HAIR.part : HAIR.crop;
    else L.hairStyle = hs < 0.4 ? HAIR.crop : hs < 0.75 ? HAIR.part : HAIR.shag;
  }
  const perm = L.hairLen < 0;
  const fv = female ? (hs * 7.31) % 1 : (hs * 5.17) % 1;
  let portrait = senior ? (female ? 6 : 7) : child ? (female ? 0 : (fv < 0.5 ? 3 : 0)) : female ? Math.floor(fv * 3) : 3 + Math.floor(fv * 3);
  if (group === 'my' || group === 'in') portrait = senior || child ? portrait : female ? (fv < 0.7 ? 1 : 2) : fv < 0.5 ? 4 : fv < 0.75 ? 5 : 3;

  L.portrait = portrait;

  switch (outfit) {
    case 'tee':
      L.sleeve = 0.3; L.loose = r.r(0.3, 0.9);
      if (r.p(tourist ? 0.65 : 0.42)) { L.legs = female ? r.r(0.22, 0.4) : r.r(0.38, 0.46); L.bottom = r.p(0.4) ? r.pick(DENIM) : r.pick(CASUAL_BOTTOM); }
      if (r.p(0.08)) L.pattern = 1; else if (r.p(0.04)) L.pattern = 3;
      if (r.p(0.15) && !female) { on(P.collar); L.layers |= 1; }
      break;
    case 'child':
      L.top = style !== 'spectator' && r.p(0.4) ? r.pick(ACCENT_TOPS) : anyTop(); L.sleeve = 0.32; L.legs = r.p(0.55) ? 0.42 : 1; L.bottom = r.pick(CASUAL_BOTTOM.concat(DENIM));
      if (r.p(0.2)) L.pattern = 1; L.hem = 0.84;
      if (female && r.p(0.25)) { L.skirtLen = 0.45; L.flare = 0.14; L.skirtTrim = 1; L.legs = 0.42; }
      break;
    case 'office': case 'cardi':
      L.bottom = r.pick(TROUSERS); L.shoe = r.pick([0x222224, 0x262322, 0x4a3528]); L.rough = r.r(0.78, 0.88);
      if (!female) { L.top = r.pick(OFFICE_TOPS_M); L.sleeve = r.p(0.7) ? 0.97 : 0.6; L.hem = 1.0; L.layers |= 1 | 8; on(P.collar); L.loose = 0.35; }
      else {
        L.top = r.pick(OFFICE_TOPS_F); L.sleeve = r.pick([0.3, 0.3, 0.65, 0.95]); L.hem = r.p(0.5) ? 1.0 : 0.87; L.loose = 0.6;
        if (r.p(0.3)) { L.skirtLen = r.r(0.42, 0.6); L.flare = 0.04; }
      }
      if (outfit === 'cardi' || r.p(0.14)) { L.layers = (L.layers | 4) & ~1; L.mask &= ~(1 << P.collar); L.accent = r.pick([0x2c2f36, 0x5d6066, 0x8f8473, 0x303a4c]); L.sleeve = 0.96; L.hem = 0.85; L.loose = 0.8; L.layers &= ~8; }
      if (style === 'office' || style === 'commuter' ? r.p(0.45) : r.p(0.15)) L.layers |= 2;
      break;
    case 'smart':
      L.sleeve = r.p(0.5) ? 0.36 : 0.75; L.top = female ? anyTop() : r.pick([...OFFICE_TOPS_M, 0x2b3140, 0x5f6a5c, 0xb3a58c]); L.bottom = r.pick(TROUSERS);
      if (!female) { on(P.collar); L.layers |= 1; }
      L.shoe = r.pick([0xb0ada6, 0x3a2c24, 0x262628, 0x4a3428]);
      break;
    case 'dress': case 'skirt':
      L.skirtLen = r.p(0.12) ? 0.85 : r.r(0.47, 0.72); L.flare = r.r(0.03, 0.1); L.sleeve = r.pick([0.25, 0.3, 0.3, outfit === 'skirt' ? 0.7 : 0.12]); L.hem = 1.0; L.loose = 0.5;
      L.bottom = outfit === 'dress' ? anyTop() : r.pick([...MODEST, ...DARK_TOPS, ...CASUAL_BOTTOM]);
      if (outfit === 'dress') { L.top = L.bottom; L.skirtTrim = 1; }
      if (r.p(0.2)) L.pattern = 2;
      L.shoe = r.pick([0x2a2828, 0x6e5040, 0x8a7058, 0xa8a49c]);
      break;
    case 'modest': case 'modestOffice':
      scarf = true; L.sleeve = 0.97; L.legs = 1; L.loose = 1.0; L.top = outfit === 'modestOffice' ? r.pick(OFFICE_TOPS_F) : r.pick(MODEST);
      L.bottom = r.pick(TROUSERS);
      // Long tunic over an ankle-length skirt or loose trousers.
      L.skirtLen = r.p(0.65) ? 0.93 : 0.5; L.skirtTrim = L.skirtLen > 0.9 ? (r.p(0.6) ? 0.45 : 0.08) : 1; L.flare = 0.08; L.hem = 1.0;
      if (outfit === 'modestOffice' && r.p(0.4)) L.layers |= 2;
      break;
    case 'kurung':
      // Loose knee-length tunic in one colour with the matching long skirt or trousers.
      L.top = L.bottom = r.pick(female ? MODEST : [0x4c5a6e, 0x5d5248, 0x8a8070, 0x3f5448, 0x6b4a4e]); L.sleeve = 0.97; L.legs = 1; L.loose = 1.1; L.hem = 1.0;
      L.accent = 0xc9b48a; L.pattern = r.p(0.5) ? 2 : 0;
      if (female) { scarf = r.p(0.85); L.skirtLen = 0.96; L.flare = 0.07; L.skirtTrim = 0.55; if (L.hairStyle >= HAIR.long) L.hairStyle = HAIR.bun; }
      else { L.skirtLen = 0.45; L.flare = 0.06; L.skirtTrim = 1; L.stride *= 0.95; }
      if (female) L.stride *= 0.88;
      break;
    case 'kurta':
      L.top = r.pick(female ? [0x8c4a4a, 0xb08a3e, 0x3f6a70, 0x7a4f70, 0x557a5a, 0xc08a6a, 0x4a5a86] : [0xd4cfc2, 0xc2b49a, 0x8fa0b0, 0x6e5a4a]);
      L.bottom = r.pick([0xcfc8b8, 0x2f3036, 0x8a7a66, 0x3a4a60]); L.sleeve = female ? 0.75 : 0.9; L.loose = 1.0; L.hem = 1.0;
      L.skirtLen = r.r(0.45, 0.62); L.flare = 0.09; L.skirtTrim = 1; L.accent = 0xc4ab78; L.pattern = female && r.p(0.6) ? 2 : 0;
      if (female && L.hairStyle !== HAIR.bun) L.hairStyle = HAIR.long;
      break;
    case 'worship':
      L.top = r.pick([0xd6d3cc, 0xc9c3b6, 0x8a8274, 0x5c5a56, 0xa89f90, 0x6f5a48]); L.bottom = r.pick(TROUSERS); L.sleeve = r.p(0.5) ? 0.95 : 0.45; L.loose = 0.8;
      if (female) { L.skirtLen = 0.9; L.flare = 0.1; L.skirtTrim = 0.3; L.hem = 1.0; }
      break;
    case 'kit':
      L.top = r.pick(KIT); L.bottom = r.pick([0x26282b, 0x2a2c30, 0x2c3444, 0x4a4e54]); L.sleeve = female ? r.pick([0.06, 0.25, 0.3]) : r.pick([0.06, 0.3, 0.3]);
      L.legs = female && r.p(0.5) ? r.pick([0.75, 0.95]) : r.r(0.28, 0.4); L.loose = L.legs > 0.7 ? 0.15 : 0.7; L.rough = 0.8; L.hem = 0.87;
      L.shoe = r.pick([0x2e3034, 0x3a3d44, 0x5a7a90, 0xa85a50, 0x9a9c9e]); if (r.p(0.2)) L.pattern = 3;
      if (r.p(0.2)) { on(P.visor); if (r.p(0.5)) { on(P.crown); L.hairVol = -1; if (L.hairStyle === HAIR.bun) L.hairStyle = HAIR.pony; } }
      break;
    case 'senior':
      L.top = r.pick([...LIGHT_TOPS, ...MID_TOPS, 0x8a6a62, 0x6a5a6a]); L.bottom = r.pick([0x3a3a3c, 0x6a655c, 0x8c8474, 0x4a5058, 0x2f343e]);
      L.sleeve = r.r(0.3, 0.42); L.loose = 1.0; L.hem = 0.84; L.legs = r.p(0.25) ? 0.62 : 0.97;
      if (!female ? r.p(0.6) : r.p(0.15)) { on(P.collar); L.layers |= 1; }
      if (female && r.p(0.3)) L.pattern = 2; else if (r.p(0.1)) L.pattern = 1;
      L.shoe = r.pick([0x2e2c2a, 0x55504a, 0x7a746a, 0x4a3a30]);
      break;
    case 'staff':
      L.top = r.pick([0x2f3d55, 0x34404a, 0x5a2e33, 0xc9ccce, 0x3d4f48]); L.bottom = 0x2a2c30; L.sleeve = r.p(0.5) ? 0.36 : 0.95; L.hem = 1.0; L.layers = 1 | 8 | (r.p(0.5) ? 2 : 0); L.loose = 0.4;
      on(P.collar); L.shoe = 0x222224; L.accent = r.pick([0xa33a36, 0x9a9ea4, 0x34567a]);
      if (r.p(0.4)) { L.layers = 4 | (L.layers & 2); L.accent = L.top; L.top = 0xd4d4d0; }
      if (female && (L.hairStyle >= HAIR.long || L.hairStyle === HAIR.pony)) L.hairStyle = HAIR.bun;
      if (female && group === 'my' && r.p(0.6)) { scarf = true; L.sleeve = 0.97; }
      break;
    case 'night':
      L.top = r.pick(NIGHT); L.bottom = r.pick([...TROUSERS.slice(0, 4), ...DENIM]); L.sleeve = female ? r.pick([0.08, 0.3, 0.9]) : 0.33; L.rough = 0.78;
      if (female && r.p(0.35)) { L.skirtLen = r.r(0.35, 0.6); L.flare = 0.08; L.skirtTrim = 1; L.hem = 1.0; }
      L.shoe = 0x242426; break;
    case 'worker':
      // Trades and delivery work: a plain work shirt or a high-visibility vest over it.
      L.top = r.pick([0x4a5a6e, 0x6a6e72, 0x8a8474, 0x3c4a44, 0xb8b4aa]); L.bottom = r.pick([0x3a3f48, 0x55524a, 0x6e6450, 0x2f3338]);
      L.sleeve = r.p(0.5) ? 0.36 : 0.95; L.loose = 0.9; L.shoe = r.pick([0x2a2826, 0x4a3a2c]);
      if (r.p(0.45)) { L.layers |= 4 | 64; L.accent = r.pick([0xc0a040, 0xc07a40]); L.sleeve = 0.36; } else { on(P.collar); L.layers |= 1; }
      break;
    case 'fan': {
      // Race-goers in team kit: muted team colours, mostly paired with dark or white trim.
      const [tm, tr] = r.pick(TEAMS);
      L.top = tm; L.accent = tr; L.sleeve = 0.31; L.loose = r.r(0.5, 0.9); L.rough = 0.8;
      L.bottom = r.p(0.6) ? r.pick(DENIM) : r.pick(CASUAL_BOTTOM); L.legs = r.p(0.25) ? 0.42 : 1;
      const k = r.f();
      if (k < 0.35) { on(P.collar); L.layers |= 1; } else if (k < 0.6) L.pattern = 3;
      if (r.p(0.3)) { on(P.crown); on(P.visor); L.hat = r.p(0.7) ? tm : 0x2c2e33; L.hairVol = -1; if (L.hairStyle === HAIR.bun) L.hairStyle = HAIR.pony; }
      break;
    }
    default: { const x: never = outfit; void x; }
  }
  if (calm) { L.sleeve = Math.max(L.sleeve, 0.4); if (L.skirtLen > 0 && L.skirtTrim < 1) L.skirtLen = Math.max(L.skirtLen, 0.8); L.legs = 1; L.mask &= ~((1 << P.crown) | (1 << P.visor) | (1 << P.brim)); }

  if (scarf) { on(P.scarf); L.mask &= ~(1 << P.collar); }
  else if (L.hairStyle !== HAIR.thin) on(P.hair);
  if (L.skirtLen > 0) on(P.skirt);

  // carried things
  if (style === 'spectator') {
    if (outfit === 'dress' && r.p(0.5)) { L.skirtLen = 0; L.mask &= ~(1 << P.skirt); L.legs = 1; L.hem = 0.862; }
    if (r.p(0.15)) on(P.pack);
    if (L.skirtLen === 0 && r.p(0.6)) L.legs = 1;
    if (r.p(0.12) && outfit === 'tee') { on(P.crown); on(P.visor); L.hairVol = -1; if (L.hairStyle === HAIR.bun) L.hairStyle = HAIR.pony; }
  }
  else if (outfit !== 'kit' && outfit !== 'staff' && !calm) {
    const x = r.f();
    const packP = tourist ? 0.5 : style === 'commuter' ? 0.42 : senior ? 0.1 : 0.28;
    if (style === 'shopper' && r.p(0.6)) { on(P.bag); L.carry = true; L.bag = r.pick(SHOEBAGS); }
    else if (x < packP) on(P.pack);
    else if (!child && x < packP + (female ? 0.38 : 0.1)) on(P.tote);
    else if (!child && x < packP + (female ? 0.5 : 0.22) || (senior && r.p(0.3))) { on(P.bag); L.carry = true; L.bag = r.pick(SHOEBAGS); }
  }
  if ((tourist && r.p(0.2)) || (style === 'family' && !child && r.p(0.06))) {
    if (!scarf) {
      // Mostly caps, some open visors, the occasional bucket hat.
      const k = r.f();
      if (k < 0.12) { on(P.crown); on(P.brim); L.hat = r.pick([0xb8a47c, 0xc8c2b5, 0x6e6a5c, 0x3a4050]); }
      else { on(P.visor); if (k > 0.35) on(P.crown); }
      if (L.mask & (1 << P.crown)) { L.hairVol = -1; if (L.hairStyle === HAIR.bun) L.hairStyle = HAIR.pony; }
    }
  }
  L.hairLen = HAIR_LEN[L.hairStyle]! * (L.hairStyle === HAIR.bob ? r.r(0.85, 1.25) : r.r(0.88, 1.08));
  L.hair2 = L.hairStyle === HAIR.pony ? 1 : L.hairStyle === HAIR.bun ? 2 : 0;
  if (L.hair2 && !scarf) on(P.hair2);
  if (scarf) L.hairLen = 0;
  else if (L.mask & (1 << P.pack)) L.hairLen = Math.min(L.hairLen, 0.62);
  if (perm) L.shape = 0.99;
  if (!child && r.p(senior ? 0.45 : outfit === 'office' ? 0.4 : 0.25)) { on(P.glasses); L.face = tourist && r.p(0.35) ? 1.5 + r.f() * 0.4 : L.face; }
  if (spectator) {
    L.fan = true; L.tempo = 0.75 + 0.5 * L.phase; L.gaze *= 0.5;
    if (L.carry) { L.carry = false; L.mask &= ~(1 << P.bag); }
    // Keep pale everyday shirts from merging into one bright mass under floodlights.
    const lum = (((L.top >> 16) & 255) + ((L.top >> 8) & 255) + (L.top & 255)) / 765;
    if (lum > 0.55 && L.shape < 0.92 && L.outfit !== 'staff') {
      const pick = L.shape < 0.25 ? FAN_ACCENT : L.shape < 0.6 ? DARK_TOPS : FAN_TOPS, c = pick[Math.floor(L.phase * 997) % pick.length]!;
      if (L.bottom === L.top) L.bottom = c;
      L.top = c;
    }
  }
  const same = L.top === L.bottom;
  L.top = jitter(L.top, r, 0.06, 0.2); L.bottom = same ? L.top : jitter(L.bottom, r, 0.06, 0.2);
  // Snap garment ends onto the mesh's stepped rows.
  L.hem = L.hem > 0.95 ? 1.0 : 0.862;
  L.sleeve = L.sleeve > 0.85 ? 1 : L.sleeve > 0.55 ? 0.7 : L.sleeve < 0.15 ? 0.1 : 0.315;
  L.legs = L.legs > 0.85 ? 1 : L.legs > 0.58 ? 0.7 : L.legs > 0.37 ? 0.45 : 0.3;
  if (L.skirtLen > 0) {
    const overTrousers = L.skirtTrim >= 1 && L.skirtLen < 0.8 && (outfit === 'kurta' || outfit === 'kurung' || outfit === 'modest' || outfit === 'modestOffice');
    if (!overTrousers) L.legs = Math.min(L.legs, L.skirtLen > 0.8 ? 0.45 : 0.3);
  }
  // Far-field patterns that read as noise are left plain.
  if (L.pattern === 4 || (L.pattern === 2 && r.p(0.5))) L.pattern = 0;
  return L;
}

function clamp(x: number, a: number, b: number) { return x < a ? a : x > b ? b : x; }
function jitter(c: number, r: Rng, k: number, mute = 0) {
  const f = 1 + r.r(-k, k), grey = (((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255)) / 3;
  const ch = (s: number) => { const v = (c >> s) & 255; return Math.max(0, Math.min(255, Math.round((v + (grey - v) * mute) * f))); };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

export function packLook(L: Look, o: Float32Array, at: number) {
  let i = at;
  // Keep albedo inside the plausible 0.04-0.8 range.
  const col = (c: number, w: number, cap = 0.75) => {
    const r = lin((c >> 16) & 255), g = lin((c >> 8) & 255), b = lin(c & 255), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const lift = Math.max(0, 0.04 - l), k = l > cap ? cap / l : 1;
    o[i++] = r * k + lift; o[i++] = g * k + lift; o[i++] = b * k + lift; o[i++] = w;
  };
  const v4 = (a: number, b: number, c: number, d: number) => { o[i++] = a; o[i++] = b; o[i++] = c; o[i++] = d; };
  v4(L.girth, L.fem, L.belly, L.loose);               // 0
  v4(L.sleeve, L.legs, L.hem, L.layers);              // 1
  // Packed spectators under floodlights: hold light cloth down so the stand doesn't read as one pale mass.
  const cap = L.fan ? 0.3 : 0.75;
  col(L.top, L.pattern, cap);                          // 2
  col(L.bottom, L.rough, cap);                         // 3
  col(L.skin, L.face);                                 // 4
  col(L.hair, L.hairStyle === HAIR.thin && !(L.mask & (1 << P.scarf)) ? -1 : L.hairLen); // 5 (length < 0: thinning crown)
  col(L.accent, L.skirtLen, cap);                           // 6
  col(L.bag, L.flare);                                 // 7
  col(L.mask & (1 << P.scarf) ? L.scarf : L.mask & ((1 << P.crown) | (1 << P.visor)) ? L.hat : L.skin, L.skirtTrim, cap); // 8
  col(L.shoe, L.hairVol);                              // 9
  col(L.umbrella, L.hair2);                            // 10
  v4(L.portrait, L.hairStyle, L.shape, L.outfit === 'office' || L.outfit === 'staff' || L.outfit === 'night' ? 1 : L.outfit === 'kit' ? 2 : 0); // 11
}
