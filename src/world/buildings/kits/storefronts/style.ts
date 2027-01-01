import { Rng, hashStr, hexToRgb, mixHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { FontFace } from '../../core/sink';
import type { Frontage, Hex, Knob, Material, Part } from '../../core/types';
import { catOf, genericWord, signCopy, zoneAt } from './copy';
import type { SignCopy, Zone } from './copy';
import { inventTrade, isFood } from './names';
import type { Mix } from './names';
import { onRoute } from './budget';
import { addressKey, staggered, tenantFor } from './tenants';
import type { Tenant } from './tenants';

export const SCHEMES = ['heritage', 'heartland', 'nightlife', 'boutique', 'podium', 'bazaar'] as const;
export type Scheme = (typeof SCHEMES)[number];
export const FRONTS = ['timber', 'glazing', 'office', 'condo', 'entrance', 'kopitiam', 'goldsmith', 'minimart', 'shutter', 'house', 'service'] as const;
export type FrontType = (typeof FRONTS)[number];
export type SignMount = 'board' | 'lightbox' | 'letters';

/** Read from `part.p.x`; host kits may adopt these declarations. */
export const KNOBS: Record<string, Knob> = {
  signage: { min: 0, max: 1, default: 0.5, doc: 'density of blade and vertical signs; 0 leaves unnamed units unsigned' },
  wallDress: { min: 0, max: 1, default: 1, doc: '0 leaves blind ground walls undressed' },
  shopAwning: { min: 0, max: 1, default: 0.3, doc: 'chance of awnings on exposed storefronts' },
  closed: { min: 0, max: 1, default: 0.18, doc: 'share of unnamed units with shutters down' },
  signGlow: { min: 0, max: 1.5, default: 1, doc: 'night emission scale of signage' },
  signScheme: { values: ['auto', ...SCHEMES], default: 'auto', doc: 'storefront sign scheme' },
  storefront: { values: ['auto', ...FRONTS], default: 'auto', doc: 'force one storefront type' },
};

type Pair = [Hex, Hex];
const PALETTES: Record<Scheme, Pair[]> = {
  heritage: [['#2a2726', '#cdaa62'], ['#c99a2e', '#6e2418'], ['#8a2a28', '#d8bc72'], ['#d4cfc2', '#962c2a'], ['#2c4638', '#d6cbb0'], ['#3b261c', '#cfa858'], ['#7c2422', '#dcd4c0'], ['#26364c', '#d2c49c'], ['#d8b84a', '#8a2a20'], ['#6a2d34', '#e0d0b0']],
  heartland: [['#2a559f', '#dcdad4'], ['#a3322c', '#dcdad4'], ['#d4d2ca', '#a32c28'], ['#2a6e4e', '#dcdad4'], ['#d2b03a', '#2a3a66'], ['#d4d2ca', '#28508f'], ['#34464e', '#d8c27a'], ['#b9622c', '#dcd8cc'], ['#d4d2ca', '#2c6a48'], ['#2a7476', '#e0ded6'], ['#26282c', '#e0c060'], ['#c8c03e', '#8a2a2a']],
  nightlife: [['#26282b', '#d8c8a0'], ['#24303c', '#dcd6c8'], ['#3a2426', '#dcb270'], ['#2b2d30', '#dcdad4'], ['#1f3340', '#c4d8d4'], ['#4a2f22', '#d8c8a8'], ['#2a2a30', '#d89060'], ['#7a2c2c', '#e8dcc4'], ['#d8d0bc', '#2a2a2c'], ['#2c4a3c', '#e0d4b0']],
  boutique: [['#2e3236', '#d6d0c2'], ['#4d5a4a', '#d8d2c2'], ['#6b4a34', '#dccfb6'], ['#cfc8b6', '#33302c'], ['#34424e', '#d4cbb6'], ['#7d4a3e', '#dcd2c0'], ['#c8bfae', '#5a3a2c'], ['#a8704a', '#ece4d4'], ['#5e6e7e', '#e8e4da']],
  podium: [['#2e3033', '#dcd6c8'], ['#cfcbc2', '#2c2c2c'], ['#54402f', '#dccdb4'], ['#34404c', '#dcdad4'], ['#7a3a32', '#dcd6c8'], ['#2f4a44', '#d8d4c8'], ['#c9c4b8', '#34506e'], ['#34506a', '#dcdad4'], ['#3e3238', '#d8c09a'], ['#8e6040', '#dcd6c8'], ['#2c3634', '#d0d8d2'], ['#9a3a32', '#e8e2d8'], ['#28544f', '#e4e0d4'], ['#b08a48', '#2a2622'], ['#d8d2c6', '#8a3a30']],
  bazaar: [['#285c9e', '#dcdad0'], ['#b03e36', '#dcc85a'], ['#2f7c86', '#dcdad0'], ['#d0bc48', '#8a2a26'], ['#2e6a46', '#dccfa0'], ['#8a2e48', '#dcc890'], ['#d6d2c4', '#a0302c']],
};
const GOLD: Pair[] = [['#8e2220', '#d8b464'], ['#2a2524', '#d4ae5c'], ['#c9a24a', '#7a1e1a'], ['#7a1c22', '#dcc07a']];
const MART: Pair[] = [['#2a6a48', '#dcdad4'], ['#b0402e', '#dcdad4'], ['#2d5a96', '#d8d8c8'], ['#d0a83a', '#7a2a22'], ['#3a7a7a', '#dcdad4']];
const CLINIC: Pair[] = [['#d4d4ce', '#2a6a5a'], ['#d4d4ce', '#2e5688'], ['#3a7a66', '#dcdcd6'], ['#d2d0c8', '#8a3030']];
const AWNINGS = ['#35609c', '#8a3434', '#3c6650', '#c4b898', '#b0703a', '#3a3c40', '#6e7a80', '#6a2d34', '#b8b4aa', '#2f4670'];
const HOTEL: Pair[] = [['#3a2e26', '#e2c898'], ['#2c2a28', '#dcc49a'], ['#d6cfc0', '#4a3a2a'], ['#4a3a2c', '#ecdcbc'], ['#26332f', '#dcc8a0']];
const TIMBERS = ['#5a3a26', '#6e4a30', '#4a3022', '#3c4e44', '#7a2e26', '#2f3e4a'];

export const lum = (h: Hex) => { const c = hexToRgb(h); return (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255; };
/** Emission multiplier that keeps the perceived brightness of a colour near `target`. */
export function emit(h: Hex, target: number) {
  const c = hexToRgb(h), l = Math.max(0.03, (0.3 * (c[0] / 255) ** 2.2 + 0.59 * (c[1] / 255) ** 2.2 + 0.11 * (c[2] / 255) ** 2.2));
  return Math.min(1.6, target / l);
}

export interface Look {
  type: FrontType; scheme: Scheme; cat: string; zone: Zone; copy: SignCopy | null;
  bg: Hex; fg: Hex; face: FontFace; mount: SignMount; upper: boolean;
  frame: Hex; frameMat: Material; awning: Hex | null;
  on: boolean; spill: number; glow: number;
  /** front of a modern mall, podium or tower, dressed by `city.ts` */ urban: boolean;
  hotel: boolean; food: boolean;
  /** per-tenant layout and light variant, staggered along a row */ vary: number;
  /** letters stand free of any board */ bare: boolean;
  tenant: Tenant;
}



const knob = (p: Part['p'], k: string, d: number) => { const v = p.x?.[k]; return typeof v === 'number' ? v : d; };
const isOld = (p: Part, name: string) => /strata|hawker|brutalist|ribbon/.test(p.p.style) || /complex|people'?s park|food cent|market|hawker|peninsula|fortune|orchard plaza|lucky plaza|golden mile|textile/i.test(name);

export function isHotel(ctx: BuildCtx, part: Part) {
  const s = ctx.b.src;
  return part.p.style === 'hotel' || /hotel|resort/i.test(`${s.type} ${s.use ?? ''}`) || /\bhotel\b|ritz|sheraton|hilton|marriott|pan pacific|conrad|hyatt|fairmont|swiss[oô]tel|intercontinental|pullman|novotel|mandarin oriental/i.test(s.name ?? '');
}

/** Malls, podiums and towers downtown take the urban treatment; shophouses and heartland blocks keep their own. */
export function isUrban(ctx: BuildCtx, part: Part) {
  const p = part.p, d = ctx.b.src.district;
  if (!/^(concrete|mall|condo|glass)$/.test(p.kit) || /hawker/.test(p.style)) return false;
  if (SCHEMES.includes(p.x?.signScheme as Scheme)) return p.x.signScheme === 'podium';
  return d === 'marina-bay' || d === 'cbd' || d === 'civic' || d === 'gardens' || p.kit !== 'concrete' || p.style === 'hotel';
}

/** Downtown office buildings, whose podiums the mall kit also builds. */
export function isOfficeBlock(ctx: BuildCtx, part: Part) {
  const p = part.p, s = ctx.b.src;
  if (p.kit === 'glass') return true;
  if (s.district !== 'cbd' && s.district !== 'civic') return false;
  if (!(p.kit === 'concrete' || (p.kit === 'mall' && /atrium|granite/.test(p.style)))) return false;
  return !/mall|shopping|market|complex|food|convention|exhibition/i.test(s.name ?? '') && !/retail|institutional/.test(`${s.type} ${p.style}`);
}

/** One unnamed bay near the middle of each long office frontage becomes a recessed lobby. */
function officeBay(ctx: BuildCtx, f: Frontage, part: Part) {
  const p = part.p, s = ctx.b.src;
  if (f.name || (p.x?.storefront && p.x.storefront !== 'auto') || (s.district !== 'cbd' && s.district !== 'civic') || !isOfficeBlock(ctx, part)) return false;
  const row = ctx.frontages.filter((q) => q.part === f.part && q.edge === f.edge);
  if (row.length < 4 || row.some((q) => q.kind === 'lobby')) return false;
  const mid = (row.length - 1) / 2;
  let best: Frontage | null = null, err = 1e9;
  row.forEach((q, i) => { if (!q.name && q.kind === 'shop' && q.width > 4 && Math.abs(i - mid) < err) { err = Math.abs(i - mid); best = q; } });
  return (best as Frontage | null)?.id === f.id;
}

export function schemeFor(ctx: BuildCtx, part: Part): Scheme {
  const p = part.p, forced = p.x?.signScheme;
  if (SCHEMES.includes(forced as Scheme)) return forced as Scheme;
  const src = ctx.b.src, zone = zoneAt(src.district, src.c[0], src.c[1]), st = src.street ?? '';
  const old = p.kit === 'hdb' || p.kit === 'utility' || ((p.kit === 'concrete' || p.kit === 'mall') && (isOld(part, src.name ?? '') || (p.kit === 'mall' && p.wear > 0.4)));
  if ((zone === 'ta' || zone === 'ms') && (p.kit === 'shophouse' || p.kit === 'concrete' || old)) return 'bazaar';
  if (isHotel(ctx, part) && isUrban(ctx, part)) return 'podium';
  if (p.kit === 'concrete' && (src.district === 'civic' || (src.district === 'cbd' && zone !== 'zh' && p.wear < 0.6))) return 'podium';
  switch (p.kit) {
    case 'shophouse': {
      const r = new Rng(ctx.b.seed ^ 0x51).next();
      if (p.style === 'riverside' || p.style === 'godown' || src.district === 'river') return 'nightlife';
      if (/club st|ann siang|duxton|keong saik|gemmill|amoy|bukit pasoh|mohamed sultan|craig/i.test(st)) return r < 0.65 ? 'boutique' : 'nightlife';
      if (src.district === 'tanjong-pagar') return r < 0.45 ? 'nightlife' : r < 0.8 ? 'boutique' : 'heritage';
      if (p.style === 'modern' || /new bridge|neil road/i.test(st)) return r < 0.6 ? 'heartland' : 'heritage';
      if (zone === 'zh') return r < 0.7 ? 'heritage' : r < 0.85 ? 'heartland' : 'boutique';
      return r < 0.5 ? 'boutique' : r < 0.8 ? 'heritage' : 'heartland';
    }
    case 'colonial': return 'boutique';
    case 'glass': case 'condo': return 'podium';
    case 'mall': return old ? 'heartland' : 'podium';
    case 'concrete': return src.district === 'marina-bay' || src.district === 'gardens' || p.style === 'hotel' || (src.district === 'cbd' && zone !== 'zh' && p.wear < 0.5) ? 'podium' : 'heartland';
    default: return 'heartland';
  }
}

const TRAD = new Set(['tcm', 'kopitiam', 'goldsmith', 'pawnshop', 'community', 'food-shop', 'tailor']);
const NIGHT = new Set(['bar', 'pub', 'nightclub', 'entertainment']);

function typeFor(f: Frontage, part: Part, scheme: Scheme, cat: string, r: Rng, empty: boolean, urban: boolean): FrontType {
  const k = part.p.kit, forced = part.p.x?.storefront;
  if (FRONTS.includes(forced as FrontType)) return forced as FrontType;
  const old = k === 'shophouse' || k === 'colonial';
  const modern = scheme === 'podium';
  if (f.kind === 'service') return 'service';
  if (f.kind === 'residence') return old ? 'house' : k === 'condo' ? 'condo' : 'entrance';
  if (f.kind === 'lobby') return k === 'condo' ? 'condo' : k === 'glass' || k === 'mall' || (k === 'concrete' && f.width > 8) ? 'office' : old ? 'house' : 'entrance';
  if (!f.name) {
    const base = k === 'concrete' ? (urban ? (modern ? 0.03 : 0.08) : 0.14) : modern ? 0.02 : 0.1;
    if (r.chance(knob(part.p, 'closed', empty && k === 'concrete' && !urban ? 0.2 : base))) return old && r.chance(0.6) ? 'house' : 'shutter';
    if (urban || !cat) {
      if (old) return r.chance(scheme === 'nightlife' ? 0.35 : 0.75) ? 'timber' : 'glazing';
      if (!urban) return 'glazing';
    }
  }
  if (/hawker/.test(part.p.style) && f.kind === 'food') return 'kopitiam';
  switch (cat) {
    case 'kopitiam': case 'food-court': return 'kopitiam';
    case 'goldsmith': case 'pawnshop': return 'goldsmith';
    case 'convenience': case 'supermarket': case 'variety': case 'food-shop': return old && cat === 'food-shop' && r.chance(0.5) ? 'timber' : 'minimart';
    case 'jewelry': return scheme === 'heritage' || scheme === 'bazaar' || scheme === 'heartland' ? 'goldsmith' : 'glazing';
    case 'fast-food': case 'drinks': case 'dessert': return !modern && !f.brand && r.chance(0.5) ? 'kopitiam' : old && r.chance(0.5) ? 'timber' : 'glazing';
    case 'restaurant': if (!f.brand && (scheme === 'heartland' || scheme === 'bazaar' || scheme === 'heritage') && r.chance(0.4)) return 'kopitiam'; break;
    case 'market': case 'florist': return modern ? 'glazing' : 'kopitiam';
    case 'gift': case 'tailor': if (scheme === 'bazaar' || (scheme === 'heritage' && r.chance(0.4))) return 'minimart'; break;
  }
  if (old && scheme !== 'nightlife' && r.chance(scheme === 'heritage' ? 0.8 : 0.55)) return 'timber';
  return 'glazing';
}

const tourist = (f: Frontage) => /^(temple|smith|pagoda|tronoh|sago|boat quay|haji)/i.test(f.street ?? '');

/** Everything about one frontage that must agree across LODs. */
export function lookFor(ctx: BuildCtx, f: Frontage, part: Part, scheme0: Scheme, taken?: Set<string>, prev?: Look): Look {
  const L = baseLook(ctx, f, part, scheme0, taken, prev) as Look;
  L.tenant = tenantFor(ctx, f, part, L, prev?.tenant);
  L.glow *= L.tenant.sign.bright;
  return L;
}

function baseLook(ctx: BuildCtx, f: Frontage, part: Part, scheme0: Scheme, taken?: Set<string>, prev?: Look): Omit<Look, 'tenant'> {
  const seed = hashStr(`${addressKey(ctx, f)}|${ctx.b.id}`) >>> 0, near = onRoute(f.center[0], f.center[2]);
  const r = new Rng(seed ^ 0x9e37), src = ctx.b.src, k = part.p.kit;
  const zone = zoneAt(src.district, f.center[0], f.center[2]);
  let cat = catOf(f.category), scheme = scheme0;
  const traditional = k === 'shophouse' || k === 'colonial';
  if (!SCHEMES.includes(part.p.x?.signScheme as Scheme)) {
    if (TRAD.has(cat) && (traditional || scheme === 'boutique' || scheme === 'nightlife') && scheme !== 'bazaar') scheme = 'heritage';
    else if (NIGHT.has(cat) && scheme !== 'podium') scheme = 'nightlife';
  }
  const named = ctx.frontages.some((q) => q.name);
  const urban = isUrban(ctx, part), hotel = urban && isHotel(ctx, part);
  const trades = f.kind === 'shop' || f.kind === 'food';
  const mix: Mix = hotel ? 'hotel' : scheme === 'podium' ? 'mall' : urban ? zone ?? 'city'
    : zone === 'ms' ? 'bazaar-ms' : zone === 'ta' ? 'bazaar-ta' : scheme === 'nightlife' ? 'evening' : scheme === 'boutique' ? 'boutique' : zone === 'zh' || scheme === 'heritage' ? 'old' : 'lane';
  // A separate stream keeps the tenant stable whatever the type rolls.
  const bay = urban && !hotel && scheme === 'podium' && officeBay(ctx, f, part);
  const tr = new Rng(seed ^ 0x51f3), onlyFood = f.kind === 'food' || hotel || part.p.x?.storefront === 'kopitiam';
  let trade = trades && !f.name && !bay ? inventTrade(mix, tr, onlyFood, taken) : null;
  // the unit next door trades in something else
  for (let i = 0; trade && prev && trade.cat === prev.cat && i < 4; i++) trade = inventTrade(mix, tr, onlyFood, taken);
  if (trade) cat = trade.cat;
  let type = bay ? 'office' : typeFor(f, part, scheme, cat, r, !named && ctx.frontages.length > 4, urban);
  // streets the race passes are mostly trading
  if (near && (type === 'shutter' || type === 'house') && trades && part.p.x?.closed === undefined && !FRONTS.includes(part.p.x?.storefront as FrontType) && r.chance(0.6)) type = typeFor({ ...f, name: f.name ?? '-' }, part, scheme, cat, r, false, urban);
  const density = knob(part.p, 'signage', 0.5);

  let copy = signCopy(f, zone, scheme === 'podium', r);
  const commercial = f.kind === 'shop' || f.kind === 'food';
  // Downtown tenants carry invented names. Hotels sign only some bays, so the rest read as lounge.
  if (trade && /glazing|kopitiam|goldsmith|minimart/.test(type) && r.chance(Math.min(1, density * (hotel ? 0.9 : 2)) * (ctx.frontages.length > 24 && !near ? 0.85 : 1))) copy = trade.copy;
  // Elsewhere most open units trade under an invented name; some keep a plain category word.
  else if (!copy && !urban && trade && commercial && type !== 'shutter' && type !== 'house' && r.chance(Math.min(1, density * (near || tourist(f) ? 2 : scheme === 'podium' ? 0.8 : zone || traditional ? 1.6 : 1.4)))) {
    const en = genericWord(cat, null, r), loc = zone && scheme !== 'podium' ? genericWord(cat, zone, r) : '';
    if (loc && en && r.chance(0.3)) copy = zone === 'zh' ? { main: loc, sub: en, lang: 'zh', generic: true, vertical: loc } : { main: en, sub: loc, lang: zone, generic: true };
    else copy = trade.copy;
  }

  let pal = hotel ? HOTEL : PALETTES[scheme];
  if (type === 'goldsmith') pal = GOLD;
  else if (type === 'minimart' && (cat === 'convenience' || cat === 'supermarket')) pal = MART;
  else if (cat === 'pharmacy' || cat === 'clinic' || cat === 'dentist') pal = CLINIC;
  else if (cat === 'tcm') pal = PALETTES.heritage;
  const [bg, fg] = staggered(pal, f, 7, pal.find((q) => q[0] === prev?.bg));

  let face: FontFace, mount: SignMount;
  switch (scheme) {
    case 'heritage': face = r.chance(0.75) ? 'serif' : 'bold'; mount = r.chance(0.8) ? 'board' : 'lightbox'; break;
    case 'heartland': face = r.pick(['bold', 'bold', 'condensed', 'sans'] as const); mount = r.chance(0.85) ? 'lightbox' : 'board'; break;
    case 'bazaar': face = r.pick(['bold', 'condensed', 'bold'] as const); mount = r.chance(0.6) ? 'lightbox' : 'board'; break;
    case 'nightlife': face = r.pick(['condensed', 'serif', 'script', 'sans', 'bold'] as const); mount = r.pick(['lightbox', 'board', 'letters'] as const); break;
    case 'boutique': face = r.pick(['serif', 'serif', 'sans', 'script', 'mono'] as const); mount = r.chance(0.2) ? 'letters' : 'board'; break;
    default: face = r.pick(['sans', 'sans', 'bold', 'serif'] as const); mount = r.pick(['letters', 'letters', 'board', 'lightbox'] as const);
  }
  if (type === 'minimart' && pal === MART) { mount = 'lightbox'; face = 'bold'; }
  if (type === 'goldsmith') { mount = r.chance(0.5) ? 'lightbox' : 'board'; face = 'serif'; }
  if (pal === CLINIC) { mount = 'lightbox'; face = 'bold'; }
  if (copy && copy.lang === 'ta' && (face === 'script' || face === 'mono')) face = 'bold';
  if (copy && (face === 'script' || face === 'mono') && copy.main.length > 16) face = face === 'mono' ? 'condensed' : 'serif';
  if (copy && (type === 'office' || type === 'condo' || type === 'entrance' || type === 'house')) { face = type === 'office' ? 'sans' : 'serif'; mount = 'letters'; }
  // Filler signs share lettering so the text atlas holds one copy.
  const shared = !f.name && !!copy;
  if (shared) face = copy!.face ?? (scheme === 'heritage' || scheme === 'boutique' ? 'serif' : 'bold');
  if (urban && type === 'office' && hotel) face = 'serif';
  const upper = shared ? face === 'condensed' : face === 'sans' || face === 'condensed' ? r.chance(0.6) : face === 'mono' || (face === 'serif' && scheme === 'podium') || (type === 'office' && r.chance(0.5));

  const wood = type === 'timber' || type === 'house';
  const frame = wood ? (r.chance(0.6) ? mixHex(part.p.frame, '#3a2a20', 0.35) : r.pick(TIMBERS))
    : type === 'goldsmith' ? '#a88a50' : scheme === 'heartland' || scheme === 'bazaar' ? r.pick(['#9a9ea0', '#8a8c8c', '#6a5a48', '#4a4c4e']) : r.pick(['#2e3032', '#3a3c3e', '#8c8070', '#a8acae', '#55585a']);

  const hostAwnings = part.p.x?.awning !== undefined && part.p.x.awning !== 0;
  const exposed = f.recess < 0.6 || !hostAwnings;
  const awnP = knob(part.p, 'shopAwning', { heritage: 0.3, heartland: 0.4, nightlife: 0.5, boutique: 0.4, podium: 0.12, bazaar: 0.5 }[scheme] + (tourist(f) ? 0.3 : 0));
  const awningRoll = r.next(), awnCol = r.chance(0.4) ? (lum(bg) > 0.6 ? fg : bg) : r.pick(AWNINGS);
  const awning = commercial && exposed && type !== 'shutter' && type !== 'house' && type !== 'goldsmith' && awningRoll < awnP * (f.kind === 'food' || isFood(cat) ? 1.3 : 0.7) ? awnCol : null;

  const food = f.kind === 'food' || isFood(cat);
  const litP = type === 'office' || type === 'condo' || type === 'entrance' ? 1 : hotel ? 0.95 : food || NIGHT.has(cat) ? 0.95 : cat === 'bank' || cat === 'clinic' ? 0.7 : 0.88;
  const rolled = type !== 'shutter' && type !== 'service' && r.chance(urban ? litP : near && trades && copy ? Math.max(0.92, litP) : NIGHT.has(cat) || type === 'office' || type === 'condo' ? 0.92 : f.kind === 'food' ? 0.85 : type === 'entrance' ? 0.9 : type === 'house' ? 0.5 : f.name ? (cat === 'bank' || cat === 'clinic' ? 0.5 : 0.8) : copy ? 0.75 : 0.55);
  // beside a race route every shop keeps its lights on
  const on = rolled || (near && type !== 'shutter' && type !== 'service' && type !== 'house');
  const glow = knob(part.p, 'signGlow', 1);
  if (urban) {
    return { type, scheme, cat, zone, copy, bg, fg, face, mount, upper: !!upper, frame: hotel && !wood ? '#6a5640' : frame, frameMat: wood ? 'timber' : 'metal', awning,
      on, spill: on ? glow : 0, glow: type === 'shutter' ? 0 : on ? glow : glow * 0.6, urban, hotel, food,
      vary: (f.index + (ctx.b.seed % 7)) % 12, bare: scheme === 'podium' && pal !== MART && pal !== CLINIC && type === 'glazing' && (f.index * 7 + ctx.b.seed) % 10 < 4 && !prev?.bare };
  }
  return { type, scheme, cat, zone, copy, bg, fg, face, mount, upper: !!upper, frame, frameMat: wood ? 'timber' : 'metal', awning, on, spill: on ? glow : 0, glow: on || (f.name && r.chance(0.4)) ? glow : 0, urban, hotel, food, vary: (f.index * 5 + (ctx.b.seed % 12)) % 12, bare: false };
}
