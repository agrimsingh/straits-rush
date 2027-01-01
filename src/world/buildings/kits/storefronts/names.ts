// Invented trade names for units without a recorded business.
// Each pool is a fixed list, so the text atlas stores every lettering once.
import type { Rng } from '../../core/geom';
import type { FontFace } from '../../core/sink';
import type { Lang, SignCopy } from './copy';

export interface Trade { cat: string; copy: SignCopy }

const pool = (lang: Lang | null, face: FontFace, rows: string): Trade[] => rows.trim().split('\n').map((l) => {
  const [cat, main, sub] = l.split('|');
  return { cat, copy: { main, sub, lang, generic: true, vertical: lang === 'zh' ? main : undefined, face } };
});

const MALL = pool(null, 'sans', `
cafe|Avelune Cafe
cafe|Brew Meridian
cafe|Nori & Oat
restaurant|Verde Social
restaurant|The Glasshouse Table
restaurant|Sakura Tide
restaurant|Pasta Vela
restaurant|Hoshi Dining
restaurant|Grove & Grain
restaurant|Lumen Bistro
clothes|Atelier Nord
clothes|Maison Selva
clothes|Line & Layer
clothes|Onda Studio
shoes|Vesta Footwear
beauty|Lumi Skin Lab
beauty|Sora Aesthetics
jewelry|Orée Fine Jewels
watches|Meridian Timepieces
bakery|Flour & Fontaine
dessert|Sorbet Sol
books|Chapter Lane
florist|Bloom Atelier
home|Hearth Loft
optician|Vista Eyewear
fitness|Elevate Pilates
cafe|Kite & Kettle
cafe|Bayfront Roastery
restaurant|Kirin & Kelp
restaurant|Casa Brisa
restaurant|Noodle Meridian
restaurant|The Larder Room
restaurant|Spice Harbour
restaurant|Oakember Grill
fast-food|Bowl Theory
fast-food|Bao Studio
drinks|Jasmine Tide Tea
bar|Skyline Cellar
bar|Amber Lounge
bar|Tap & Table
clothes|Vela Mode
clothes|Harbour & Hide
clothes|Kova Denim
shoes|Ardent Steps
beauty|Iris Beauty Bar
hairdresser|Gloss Atelier
jewelry|Lustre & Co
electronics|Pulse Digital
toys|Little Comet Toys
gift|Keepsake Bay`);

const CITY = pool(null, 'bold', `
restaurant|Wok & Ladle
restaurant|Lucky Pot Noodles
restaurant|Five Spice Kitchen
restaurant|Uncle Boon Kitchen
kopitiam|Soon Lee Kopitiam
kopitiam|Morning Kaya House
kopitiam|Corner Toast & Kopi
fast-food|Sunny Bowl
fast-food|Rice & Roll
drinks|Teapress Corner
drinks|Fresh Cane Stop
dessert|Snow Melon Desserts
convenience|Daily Jaya Mart
convenience|Brightway Mart
convenience|Good Day Grocers
pharmacy|Wellcare Plus
clinic|Carewell Family Clinic
optician|Kestrel Optical
hairdresser|Fringe Works Salon
hairdresser|Shear Delight
beauty|Glow Petal Nails
electronics|Voltline Mobile
travel|Skyway Holidays
shoes|Stride Footwear
variety|Treasure Trove Mart
money-changer|Pacific Link Exchange
fitness|Tidal Reps Gym`);

const DINING = pool(null, 'serif', `
cafe|Patient Kettle
cafe|Kopi & Kiln
restaurant|Table & Timber
restaurant|Maison Oro
restaurant|Saltbush Dining
restaurant|Juniper Room
restaurant|Rempah & Rye
restaurant|Osteria Verde
restaurant|Bumi Table
bakery|Petite Levain
spa|Still Water Spa
gallery|North Light Gallery
books|Folded Page
florist|Stem & Stone`);

const EVENING = pool(null, 'condensed', `
bar|The Pewter Anchor
bar|Low Tide Tavern
bar|Harbour & Hops
bar|The Copper Tiffin
bar|Paper Tiger Social
bar|Hour of Jade
bar|Canopy & Cask
pub|The Salted Crane
restaurant|Ember & Leaf
restaurant|Crab & Coconut
restaurant|Casa Marea
restaurant|Trattoria Lume
restaurant|Saffron Pier
restaurant|Kaya & Char`);

const ZH = pool('zh', 'serif', `
restaurant|金滿樓|Kim Mui Lou
restaurant|福興茶館|Hock Heng Kitchen
restaurant|長樂軒|Cheong Lok Hin
restaurant|聯發海南雞飯|Lian Huat Chicken Rice
kopitiam|永樂園|Eng Lok Kopitiam
kopitiam|合興茶室|Hup Heng Coffee
dessert|怡心糖水|Ee Sin Desserts
bakery|香蘭餅家|Heong Lan Bakery
food-shop|廣源肉乾|Kwong Guan Bak Kwa
drinks|碧春茶莊|Peck Choon Tea
tcm|仁和堂|Ren He Medical Hall
goldsmith|寶華金莊|Poh Hua Goldsmith
optician|明光眼鏡|Ming Guang Optical`);

const MS = pool('ms', 'bold', `
restaurant|Selera Kampung|Nasi Padang
restaurant|Dapur Mak Som|Masakan Melayu
restaurant|Restoran Nur Iman|Murtabak & Prata
kopitiam|Kopi Tepi Jalan|Teh Tarik
dessert|Kuih Lapis Mak Teh|Kuih Tradisional
dessert|Kuih Kak Yam|Kek & Kuih
bakery|Roti Ria|Roti & Kek
clothes|Butik Seri Wangi|Baju Kurung`);

const TA = pool('ta', 'bold', `
restaurant|அமுதம்|Amudham Bhavan
restaurant|மலர் உணவகம்|Malar Vilas
restaurant|வாழை இலை|Vazhai Ilai Mess
kopitiam|சுடச்சுட காப்பி|Suda Suda Filter Coffee
dessert|இன்பம் இனிப்பு|Inbam Sweets
goldsmith|தங்கம் நகை|Thangam Jewellers`);

const LANE = pool(null, 'bold', `
kopitiam|Ah Huat Eating House
kopitiam|Sin Hock Coffee Stall
restaurant|Golden Ladle Zi Char
restaurant|Mee Pok Corner
restaurant|Claypot Lane
fast-food|Curry Puff Stop
bakery|Butter Bun Bakery
convenience|Neighbourhood Mart
variety|Dollar Corner Store
home|Seng Hardware
tailor|Lotus Textiles
tailor|Golden Thread Tailor
laundry|Suds & Spin Laundry
hairdresser|Uncle Tan Barber
dentist|Bright Smile Dental
clinic|Harmony Clinic
tcm|Evergreen Herbs
gift|Lantern Lane Gifts
florist|Morning Petals
pawnshop|Trusty Pawn
books|Page & Pencil
food-shop|Dried Goods House`);

const HERITAGE = pool('zh', 'serif', `
tcm|同春堂|Tong Choon Medical Hall
tailor|美華布莊|Bee Wah Textiles
gift|吉祥禮品|Jixiang Gifts
food-shop|源成海味|Guan Seng Provisions
books|文華書局|Boon Wah Books
home|順利五金|Soon Lee Hardware
pawnshop|大信當|Tai Sin Pawn`);

const BAZAAR = pool(null, 'bold', `
tailor|Peacock Silks
tailor|Rose Bazaar Textiles
clothes|Saffron Sarees
gift|Spice Route Gifts
florist|Jasmine Garland House
variety|Bazaar Bargain Store
home|Brass & Copper House`);

/** Every invented name, for glyph coverage checks. */
export const TRADES = [...MALL, ...CITY, ...DINING, ...EVENING, ...ZH, ...MS, ...TA, ...LANE, ...HERITAGE, ...BAZAAR];

/** Tenant mix of a building's ground floor. */
export type Mix = 'mall' | 'hotel' | 'city' | 'zh' | 'ms' | 'ta' | 'lane' | 'old' | 'boutique' | 'evening' | 'bazaar-ms' | 'bazaar-ta';

const FOOD = /restaurant|kopitiam|cafe|fast-food|food-court|drinks|dessert|bakery|^bar$|pub|nightclub/;
export const isFood = (cat: string) => FOOD.test(cat);
const food = (l: Trade[]) => l.filter((t) => isFood(t.cat));

const MIXES: Record<Mix, [Trade[], number][]> = {
  mall: [[MALL, 7], [CITY.filter((t) => /cafe|fast-food|drinks|dessert|pharmacy|optician|convenience|electronic|money/.test(t.cat)), 2], [EVENING, 1], [food(ZH), 0.7], [food(MS), 0.6]],
  hotel: [[MALL.filter((t) => /cafe|restaurant|bar|florist|jewel|watches|bakery|beauty/.test(t.cat)).map((t) => ({ ...t, copy: { ...t.copy, face: 'serif' as FontFace } })), 4], [DINING, 4], [EVENING, 2]],
  city: [[CITY, 6], [EVENING, 1.5], [ZH, 1.2], [MS, 1], [TA, 0.6]],
  zh: [[ZH, 6], [CITY, 3], [MS, 0.5]],
  ms: [[MS, 6], [CITY, 3]],
  ta: [[TA, 6], [CITY, 3]],
  lane: [[LANE, 5], [CITY, 4], [ZH, 1], [HERITAGE, 0.7], [MS, 0.8], [TA, 0.4]],
  old: [[ZH, 4], [HERITAGE, 3], [LANE, 2.5], [DINING, 0.8]],
  boutique: [[DINING, 6], [MALL.filter((t) => /cafe|clothes|books|florist|home|bakery|beauty/.test(t.cat)), 2], [EVENING, 1]],
  evening: [[EVENING, 6], [DINING, 2]],
  'bazaar-ms': [[MS, 5], [BAZAAR, 3], [LANE, 1]],
  'bazaar-ta': [[TA, 5], [BAZAAR, 3], [LANE, 1]],
};
const cache = new Map<string, [Trade[], number][]>();

/** A plausible tenant, avoiding names already used on the building. */
export function inventTrade(mix: Mix, r: Rng, foodOnly: boolean, taken?: Set<string>): Trade {
  const key = mix + (foodOnly ? '+' : '');
  let m = cache.get(key);
  if (!m) cache.set(key, (m = foodOnly ? MIXES[mix].map(([l, w]): [Trade[], number] => [food(l), w]).filter(([l]) => l.length) : MIXES[mix]));
  const total = m.reduce((a, q) => a + q[1], 0);
  let out = m[0][0][0];
  for (let tries = 0; tries < 6; tries++) {
    let x = r.next() * total, list = m[0][0];
    for (const [l, w] of m) if ((x -= w) < 0) { list = l; break; }
    out = r.pick(list);
    if (!taken?.has(out.copy.main)) break;
  }
  return out;
}
