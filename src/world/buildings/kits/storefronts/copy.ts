// Sign copy: recorded names first, then generic category words where the setting makes them plausible.
import type { Rng } from '../../core/geom';
import type { FontFace } from '../../core/sink';
import type { District, Frontage } from '../../core/types';

export type Lang = 'zh' | 'ms' | 'ta';
export type Zone = Lang | null;

const HAN = /[\u3400-\u9fff]/, TAMIL = /[\u0b80-\u0bff]/;
export const hasHan = (s: string) => HAN.test(s);
export const hasTamil = (s: string) => TAMIL.test(s);
export const hanOnly = (s: string) => (s.match(/[\u3400-\u9fff]/g) ?? []).join('');

/** [Traditional Chinese, Malay, Tamil, generic English] */
type Words = [string?, string?, string?, string?];
const WORDS: Record<string, Words> = {
  restaurant: ['酒樓', 'Restoran', 'உணவகம்', 'Restaurant'],
  kopitiam: ['咖啡店', 'Kedai Kopi', 'காப்பிக் கடை', 'Coffee Shop'],
  cafe: ['咖啡館', 'Kedai Kopi', 'காப்பிக் கடை', 'Café'],
  'fast-food': ['小吃', 'Gerai Makanan', 'சிற்றுண்டி', 'Takeaway'],
  'food-court': ['熟食中心', 'Pusat Makanan', 'உணவு மையம்', 'Food Court'],
  bakery: ['麵包店', 'Kedai Roti', 'பேக்கரி', 'Bakery'],
  dessert: ['糖水甜品', 'Kuih-Muih', 'இனிப்பகம்', 'Desserts'],
  drinks: ['茶飲', 'Minuman', 'பழச்சாறு', 'Drinks'],
  bar: ['', '', '', 'Bar'], pub: ['', '', '', 'Pub'], nightclub: ['', '', '', 'Club'],
  convenience: ['雜貨店', 'Kedai Runcit', 'மளிகைக் கடை', 'Mini Mart'],
  supermarket: ['超級市場', 'Pasar Raya', 'பல்பொருள் அங்காடி', 'Supermarket'],
  'food-shop': ['海味雜貨', 'Kedai Runcit', 'மளிகைக் கடை', 'Provisions'],
  goldsmith: ['金莊', 'Kedai Emas', 'நகைக்கடை', 'Goldsmith'],
  jewelry: ['珠寶', 'Kedai Emas', 'நகைக்கடை', 'Jewellery'],
  watches: ['鐘錶行', '', '', 'Watches'],
  pawnshop: ['當舖', 'Kedai Pajak', 'அடகுக் கடை', 'Pawnshop'],
  tcm: ['藥行', '', '', 'Medical Hall'],
  pharmacy: ['藥房', 'Farmasi', 'மருந்தகம்', 'Pharmacy'],
  clinic: ['醫務所', 'Klinik', 'மருத்துவமனை', 'Clinic'],
  dentist: ['牙科', 'Klinik Gigi', 'பல் மருத்துவமனை', 'Dental'],
  optician: ['眼鏡公司', 'Kedai Cermin Mata', 'கண்ணாடிக் கடை', 'Optical'],
  hairdresser: ['理髮', 'Kedai Gunting', 'முடிதிருத்தும் நிலையம்', 'Hair Salon'],
  beauty: ['美容', '', '', 'Beauty'], spa: ['足浴按摩', '', '', 'Spa'],
  tailor: ['布莊', 'Kedai Kain', 'ஜவுளிக் கடை', 'Textiles'],
  clothes: ['服裝', 'Butik', 'ஆடை அங்காடி', 'Boutique'],
  shoes: ['鞋店', 'Kedai Kasut', '', 'Shoes'],
  florist: ['花店', 'Kedai Bunga', 'பூக்கடை', 'Florist'],
  gift: ['禮品', 'Cenderamata', '', 'Gifts'],
  books: ['書局', 'Kedai Buku', 'புத்தகக் கடை', 'Books'],
  electronics: ['電器', '', 'மின்னணுக் கடை', 'Electronics'],
  furniture: ['家俬', 'Kedai Perabot', '', 'Furniture'],
  home: ['五金', '', '', 'Hardware'],
  laundry: ['洗衣店', 'Dobi', '', 'Laundry'],
  'money-changer': ['錢幣兌換', 'Pengurup Wang', 'நாணய மாற்று', 'Money Changer'],
  bank: ['銀行', 'Bank', 'வங்கி', 'Bank'],
  hostel: ['旅店', 'Rumah Tumpangan', 'விடுதி', 'Inn'], hotel: ['酒店', '', 'விடுதி', 'Hotel'],
  travel: ['旅行社', '', '', 'Travel'],
  'department-store': ['百貨公司', 'Gedung', '', 'Department Store'],
  variety: ['百貨', 'Kedai Serbaneka', 'பல்பொருள் அங்காடி', 'Store'],
  market: ['市場', 'Pasar', 'சந்தை', 'Market'],
  community: ['會館', '', '', ''], services: ['', '', '', 'Services'],
  gallery: ['畫廊', '', '', 'Gallery'], fitness: ['', '', '', 'Gym'], toys: ['', '', '', 'Toys'], music: ['', '', '', 'Music'],
};
const ZH_ALT: Record<string, string[]> = {
  restaurant: ['酒樓', '餐館', '飯店', '菜館'], kopitiam: ['咖啡店', '茶室', '咖啡茶室'], tcm: ['藥行', '中醫', '中藥店'],
  goldsmith: ['金莊', '金舖'], tailor: ['布莊', '洋服'], optician: ['眼鏡', '眼鏡公司'], dessert: ['糖水', '甜品'],
};
const ALIAS: Record<string, string> = { food_court: 'food-court', hawker: 'food-court', fast_food: 'fast-food', ice_cream: 'dessert', coffee: 'cafe', jewellery: 'jewelry', jeweller: 'jewelry', chemist: 'pharmacy', herbalist: 'tcm', money_changer: 'money-changer', bureau_de_change: 'money-changer', fabric: 'tailor', massage: 'spa', hair: 'hairdresser', minimart: 'convenience' };
export const catOf = (c: string | null) => { const k = (c ?? '').toLowerCase(); return ALIAS[k] ?? k; };

/** Cultural setting of a point; the outer zones cover later expansions. */
export function zoneAt(d: District, x: number, z: number): Zone {
  if (x > -750 && x < 350 && z < -2050 && z > -3500) return 'ta'; // Little India
  if ((x > 350 && x < 1100 && z < -1850 && z > -2500) || (x > 5000 && z < -3000 && z > -4200 && x < 8000)) return 'ms'; // Kampong Glam, Geylang Serai
  if (d === 'chinatown' || (d === 'cbd' && x < -520 && z > -80 && z < 450)) return 'zh';
  return null;
}

const TA_NAME = /annalakshmi|komala|ananda bhavan|ananda|bhavan|vilas|(?<!\w)sri (?!lanka)|madras|madurai|chettinad|murugan|ganesh|saravana|muthu|krishna|lakshmi|tamil|dosa|thosai|idli|saree|\bsaris?\b|south.indian|\bamman|indian (overseas )?bank|udupi|veg(etarian)? (vilas|palace|cafe)|mysore|chettiar/i;
const MS_NAME = /nasi (lemak|padang|ambeng|kerabu)|\bhaji|\bwarung|\bmak\b|\bcik\b|selera|dapur|kedai|\bmakan\b|padang|\bayam\b|sambal|\bminang|rendang|batik|\bsongkok|\bteh tarik|murtabak|\broti jala|ikan bakar/i;
const ZH_TRADE = /bak ?kut|kway|hokkien|teochew|hainan|canton|sichuan|szechuan|hot ?pot|dim ?sum|bak ?kwa|wanton|wonton|yong t(a|o)u|chicken rice|porridge|congee|roast(ed)? duck|noodle|herbal|medical hall|ginseng|bird'?s nest|\b(seng|heng|hup|thye|hock|kee|fook|chong|kwong|nam kee|choon)\b/i;
const ZH_AVOID = /italian|french|pizza|mexican|japanese|ramen|sushi|korean|burger|steak|tapas|bistro|wine|western|american|kebab|brunch|thai|vietnam|pho\b|taco|indian|curry|grill|kitchen|coffee|espresso|roaster/i;

export interface SignCopy {
  /** main line and optional second line */
  main: string; sub?: string;
  /** language of the non-English copy */
  lang: Lang | null;
  /** true when the non-English copy is a generic category word */
  generic: boolean;
  /** short CJK text for a vertical board */
  vertical?: string;
  /** fixed lettering for invented names */
  face?: FontFace;
}

/** Trim boilerplate so the name stays legible from a moving kart. */
export function tidy(name: string): string {
  let s = name.replace(/[\u{1d400}-\u{1d7ff}]/gu, (c) => c.normalize('NFKC')).replace(/_+/g, ' ').replace(/^[\s:;,.*_\-|]+(?=[\p{L}\d])/u, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/,?\s*\b(pte\.?|private)\s*(ltd\.?|limited)\.?.*$/i, '').replace(/[®™©]/g, '');
  if (s.length > 22) {
    s = s.replace(/\s*[([].*?[)\]]/g, '') || s;
    const cut = s.split(/\s+[-–—|@]\s+|\s*\|\s*|,\s+|\s+@/)[0];
    if (cut.length >= 4) s = cut;
  }
  if (s.length > 30) s = s.replace(/\s+(singapore|outlet|branch)$/i, '');
  if (s.length > 44) { const w = s.slice(0, 44); s = w.slice(0, Math.max(20, w.lastIndexOf(' '))); }
  return s.replace(/[\s,;:&-]+$/, '').trim() || name.trim();
}

export function genericWord(cat: string, lang: Lang | null, rng: Rng): string {
  const w = WORDS[cat]; if (!w) return '';
  if (lang === 'zh') return ZH_ALT[cat] ? rng.pick(ZH_ALT[cat]) : w[0] ?? '';
  if (lang === 'ms') return w[1] ?? '';
  if (lang === 'ta') return w[2] ?? '';
  return w[3] ?? '';
}

// Chains whose local signage is in Latin script even where OSM records a Chinese name.
const LATIN_ONLY = /subway|starbucks|mcdonald|kfc|pizza hut|burger king|domino|jollibee|guardian|watsons|coffee bean|dunkin|popeyes|five guys|shake shack|gucci|chanel|prada|uniqlo|muji|daiso|miniso|h&m|zara|hsbc|posb|fairprice|7-eleven|seven.eleven|^cheers$|marriott|hilton|sephora|don don donki|texas chicken|nando|wingstop|chateraise|^paul$|haagen|häagen|baskin|krispy/i;
// Chains where a generic category word still fits.
const TRAD_BRAND = /killiney|fun toast|toast box|ya kun|kimly|kopitiam|eu yan sang|poh heng|sk jewell|lee hwa|goldheart|maxicash|maxi-cash|valuemax|value ?max|q ?& ?m|warung|curry/i;
// Recorded values that only describe the category; they go under the name.
const DESCRIPTIVE = new Set(['便利店', '便利商店', '超市', '咖啡店', '餐厅', '餐廳', '快餐店', '银行', '銀行', '药房', '藥店', '面包店', '酒吧', '理发店']);

export function signCopy(f: Pick<Frontage, 'name' | 'names' | 'category' | 'cuisine' | 'brand' | 'kind'> & { nameSource?: string }, zone: Zone, modern: boolean, rng: Rng): SignCopy | null {
  if (!f.name) return null;
  const names = f.names ?? {}, cat = catOf(f.category), cue = `${f.name} ${f.cuisine ?? ''}`;
  let main = tidy(f.name);
  // primary name in a non-Latin script
  if (!/[A-Za-z]{2}/.test(main)) {
    if (names.en && /[A-Za-z]/.test(names.en)) main = tidy(names.en);
    else {
      const lang: Lang | null = hasHan(main) ? 'zh' : hasTamil(main) ? 'ta' : null;
      return { main, lang, generic: false, vertical: lang === 'zh' ? verticalOf(main) : undefined };
    }
  }
  const mixed = hanOnly(main);
  let zh = names.zh; if (!zh && mixed.length > 1 && !/[\u3040-\u30ff]/.test(main)) { zh = mixed; main = main.replace(/[\u3400-\u9fff]+/g, '').replace(/[()（）]/g, '').trim(); }
  // Prefer the script that belongs here when a place records several.
  const fixed = f.nameSource === 'fitted';
  if (names.ta && hasTamil(names.ta) && !/கட்டிடம்/.test(names.ta) && (zone === 'ta' || fixed || cat === 'bank' || /temple|kovil/i.test(main) || (!zh && !modern))) return { main, sub: names.ta, lang: 'ta', generic: false };
  if (names.ms && (zone === 'ms' || (fixed && !names.zh))) return { main, sub: names.ms, lang: 'ms', generic: false };
  if (zh && hasHan(zh)) {
    const core = zh.replace(/[(（][^)）]*[)）]/g, '').replace(/[A-Za-z .'&]+/g, '').replace(/^[^\u3400-\u9fff0-9]+/, '').trim() || hanOnly(zh);
    if (f.kind === 'lobby' && modern && !fixed) return { main, lang: null, generic: false };
    if (LATIN_ONLY.test(main) && !fixed) return { main, lang: null, generic: false };
    if (DESCRIPTIVE.has(core)) return { main, sub: core, lang: 'zh', generic: true };
    if (core) return { main: core.length > 10 ? main : core, sub: core.length > 10 ? undefined : main, lang: 'zh', generic: false, vertical: verticalOf(core) };
  }
  if (names.ms && (!modern || f.kind !== 'lobby') && names.ms.toLowerCase() !== main.toLowerCase() && /food|market|hawker/i.test(cue)) return { main, sub: names.ms, lang: 'ms', generic: false };
  if (f.kind === 'lobby' || !cat) return { main, lang: null, generic: false };

  // Generic secondary copy.
  let lang: Lang | null = null;
  const food = f.kind === 'food', foreign = ZH_AVOID.test(cue);
  const south = TA_NAME.test(' ' + cue) || (/indian/i.test(f.cuisine ?? '') && zone === 'ta');
  const malay = MS_NAME.test(cue) || /malay|indonesia|padang/i.test(f.cuisine ?? '');
  const chance = modern ? 0.12 : 0.75;
  if (f.brand && !TRAD_BRAND.test(main)) return { main, lang: null, generic: false };
  if (south) lang = 'ta';
  else if (malay && food) lang = 'ms';
  else if (zone === 'ta' && !f.brand && !foreign && !/chinese|cantonese/i.test(cue) && rng.chance(chance)) lang = 'ta';
  else if (zone === 'ms' && !f.brand && !food && !foreign && !ZH_TRADE.test(cue) && rng.chance(0.5)) lang = 'ms';
  else if (!foreign && !south && !malay) {
    const trad = cat === 'tcm' || cat === 'pawnshop' || cat === 'goldsmith' || cat === 'kopitiam';
    const cued = ZH_TRADE.test(cue) || /chinese|cantonese|hokkien|teochew|sichuan|hainan/i.test(cue);
    if ((trad && !f.brand) || ((cued || f.brand) && rng.chance(modern ? 0.6 : 0.95)) || (zone === 'zh' && !modern && !food && rng.chance(0.4)) || (zone === 'zh' && food && !f.cuisine && rng.chance(0.25))) lang = 'zh';
  }
  const word = lang ? genericWord(cat, lang, rng) : '';
  if (!lang || !word || main.toLowerCase().includes(word.toLowerCase())) return { main, lang: null, generic: false };
  return { main, sub: word, lang, generic: true, vertical: lang === 'zh' ? word : undefined };
}

function verticalOf(s: string) { const h = hanOnly(s); return h.length >= 2 && h.length <= 6 ? h : undefined; }
