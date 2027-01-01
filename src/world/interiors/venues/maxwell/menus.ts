/** What each stall sells and when it trades. */
import { hash, Rng, type Stall } from './layout';

/** Chinese name, English name, cell of the dish sheet. */
export type Item = [string, string, number];

const parse = (s: string): Item[] => s.split(';').map((e) => { const [zh, en, c] = e.trim().split(' '); return [zh, en.replace(/_/g, ' '), Number(c)]; });

/** Dish families. Stalls draw their own selection from the family that fits their trade. */
const FAMILY: Record<string, Item[]> = Object.fromEntries(Object.entries({
  chicken: '白鸡饭 Steamed_Chicken 1;烧鸡饭 Roasted_Chicken 0;叉烧饭 Char_Siew_Rice 2;鸡饭套餐 Chicken_Set 1;豉油鸡饭 Soy_Sauce_Chicken 0;烧肉饭 Roast_Pork_Rice 2;蚝油菜 Oyster_Sauce_Greens 15;芽菜 Beansprouts 18',
  rice: '扬州炒饭 Fried_Rice 6;福建面 Hokkien_Mee 4;干炒河粉 Beef_Hor_Fun 3;滑蛋河 Wat_Tan_Hor 11;咕噜肉 Sweet_&_Sour_Pork 2;黑椒牛肉 Black_Pepper_Beef 1;参巴蕹菜 Sambal_Kangkong 15;海鲜炒饭 Seafood_Fried_Rice 5;星洲米粉 Singapore_Noodles 3;蚝煎 Fried_Oyster 8',
  noodle: '云吞面 Wonton_Mee 11;鱼圆面 Fishball_Noodle 13;肉脞面 Bak_Chor_Mee 14;水饺汤 Dumpling_Soup 9;鱼片面 Fish_Slice_Noodle 16;干捞面 Dry_Noodles 11;粿条汤 Kway_Teow_Soup 13;鱼圆汤 Fishball_Soup 15',
  porridge: '鱼片粥 Fish_Porridge 17;皮蛋瘦肉粥 Century_Egg_Porridge 17;鸡肉粥 Chicken_Porridge 16;鱼头米粉 Fish_Head_Bee_Hoon 14;生滚肉丸粥 Meatball_Porridge 13;碎肉粥 Minced_Pork_Porridge 17;潮州粥 Teochew_Porridge 18;海鲜粥 Seafood_Porridge 16',
  soup: '鱼片汤 Sliced_Fish_Soup 14;板面 Ban_Mian 16;排骨汤 Pork_Rib_Soup 13;药材鸡汤 Herbal_Chicken 13;海鲜汤 Seafood_Soup 15;鱼头米粉 Fish_Head_Bee_Hoon 14;莲藕汤 Lotus_Root_Soup 16;苦瓜汤 Bitter_Gourd_Soup 15',
  drink: '咖啡 Kopi 28;冰茶 Iced_Teh 28;咖啡乌 Kopi_O 26;美禄 Milo 26;薏米水 Barley 26;菊花茶 Chrysanthemum 28;酸柑水 Lime_Juice 27;咖椰吐司 Kaya_Toast 22',
  juice: '橙汁 Orange_Juice 27;西瓜汁 Watermelon 27;甘蔗水 Sugar_Cane 26;红萝卜汁 Carrot_Juice 26;苹果汁 Apple_Juice 28;芒果汁 Mango_Juice 27;牛油果汁 Avocado 26;酸柑水 Lime_Juice 27',
  dessert: '豆花 Beancurd 29;煎蕊 Chendol 29;红豆冰 Ice_Kachang 31;芒果西米露 Mango_Sago 29;红豆汤 Red_Bean_Soup 31;摩摩喳喳 Bubur_Cha_Cha 29;黑糯米 Black_Glutinous_Rice 31;龙眼豆花 Longan_Beancurd 29',
  spice: '黄姜饭 Biryani 21;咖喱鸡 Chicken_Curry 20;印度煎饼 Prata 22;羊肉饭 Mutton_Rice 19;椰浆饭 Nasi_Lemak 7;咖喱鱼头 Fish_Head_Curry 20;仁当牛肉 Beef_Rendang 2;马来炒面 Mee_Goreng 4',
  snack: '薄饼 Popiah 23;五香 Ngoh_Hiang 23;咸煎饼 Hum_Jin_Peng 10;炸香蕉 Goreng_Pisang 24;春卷 Spring_Rolls 23;咖喱角 Curry_Puff 22;炸鸡翅 Fried_Wings 24;萝卜糕 Carrot_Cake 5',
  thai: '泰式炒河粉 Pad_Thai 3;冬阴功 Tom_Yum 12;九层塔饭 Basil_Rice 1;青咖喱鸡 Green_Curry 20;菠萝炒饭 Pineapple_Rice 5;泰式炒菜 Stir-fried_Greens 15;船面 Boat_Noodles 13;芒果糯米饭 Mango_Sticky_Rice 29',
  dimsum: '小笼包 Xiao_Long_Bao 9;锅贴 Pan-fried_Dumplings 10;酸辣汤 Hot_&_Sour_Soup 13;生煎包 Sheng_Jian_Bao 9;水饺 Boiled_Dumplings 10;葱油拌面 Scallion_Noodles 11;上海炒饭 Shanghai_Fried_Rice 6;红烧牛肉面 Braised_Beef_Noodles 14',
  wok: '炒粿条 Fried_Kway_Teow 3;炒虾面 Fried_Prawn_Mee 4;蚝煎 Fried_Oyster 8;菜头粿 Carrot_Cake 5',
  roast: '叉烧饭 Char_Siew_Rice 2;烧肉饭 Roast_Pork_Rice 0;烧鸭饭 Roast_Duck_Rice 1;烧腊面 Roast_Meat_Noodles 11;三拼饭 Three_Roast_Rice 2;双拼饭 Mixed_Roast_Rice 0',
  west: '海南鸡扒 Chicken_Chop 1;猪扒 Pork_Chop 2;炸鱼薯条 Fish_&_Chips 24;黑椒鸡扒 Black_Pepper_Chop 0;鸡扒套餐 Chop_Set 1;蘑菇汤 Mushroom_Soup 16',
  fish: '鱼片汤 Sliced_Fish_Soup 14;鱼头米粉 Fish_Head_Bee_Hoon 16;海鲜汤 Seafood_Soup 13;炸鱼汤 Fried_Fish_Soup 14;奶汤鱼片 Creamy_Fish_Soup 16;鱼片虾汤 Fish_&_Prawn_Soup 15',
  soy: '豆花 Beancurd 29;豆浆 Soya_Milk 26;杏仁豆花 Almond_Beancurd 29;龙眼豆花 Longan_Beancurd 29;豆爽 Tau_Suan 29;豆花豆奶 Beancurd_with_Soya_Milk 29',
  fishball: '鱼圆面 Fishball_Noodle 13;鱼圆汤 Fishball_Soup 15;鱼圆肉脞面 Fishball_Bak_Chor_Mee 14;粿条汤 Kway_Teow_Soup 13;鱼片面 Fish_Slice_Noodle 16;鱼圆米粉 Fishball_Bee_Hoon 14',
  herb: '老火汤 Double-boiled_Soup 16;药材鸡汤 Herbal_Chicken 13;莲藕排骨汤 Lotus_Root_Rib_Soup 16;苦瓜汤 Bitter_Gourd_Soup 15;青红萝卜汤 Carrot_Soup 13;花生猪脚汤 Peanut_Trotter_Soup 16',
  viet: '越式法包 Banh_Mi 22;越南河粉 Pho 15;鸡肉法包 Chicken_Banh_Mi 23;越式春卷 Fresh_Rolls 23;烤肉米粉 Grilled_Pork_Vermicelli 11;越式咖啡 Vietnamese_Coffee 28',
}).map(([k, s]) => [k, parse(s)]));

/** Stalls whose trade is narrower than their kind. */
const TRADE: Record<number, string> = {
  14: 'juice', 50: 'juice', 65: 'juice', 75: 'juice', 83: 'juice',
  23: 'thai', 64: 'thai', 85: 'thai',
  62: 'dimsum', 72: 'dimsum', 92: 'dimsum',
  53: 'wok', 71: 'roast', 93: 'roast', 24: 'west', 94: 'west', 77: 'fish', 70: 'fish', 42: 'viet', 98: 'viet',
  12: 'soy', 16: 'soy', 91: 'soy', 26: 'fishball', 59: 'fishball', 74: 'fishball', 63: 'herb',
};

/** Menus taken from a stall's own sign or listing. */
const OWN: Record<number, Item[]> = Object.fromEntries(Object.entries({
  2: '煎蕊 Chendol 29;椰子煎蕊 Coconut_Chendol 29;红豆冰 Ice_Kachang 31;芒果西米露 Mango_Sago 29;摩摩喳喳 Bubur_Cha_Cha 29',
  4: '叻沙 Laksa 12;仁当鸡饭 Rendang_Chicken_Rice 2;椰浆饭 Nasi_Lemak 7;娘惹炒饭 Nyonya_Fried_Rice 5;咖喱鸡 Curry_Chicken 20',
  5: '福州蚝饼 Oyster_Cake 22;蚝饼双份 Two_Oyster_Cakes 24;花生饼 Peanut_Cake 22;红豆饼 Red_Bean_Cake 30',
  6: '菠菜鱼丸面 Spinach_Noodles 11;福州鱼丸汤 Fuzhou_Fishball_Soup 13;云吞面 Wonton_Mee 11;鱼丸云吞面 Fishball_Wonton_Mee 14;云吞汤 Wonton_Soup 9',
  10: '白鸡饭 Steamed_Chicken 1;鸡腿饭 Drumstick_Rice 1;半只鸡 Half_Chicken 0;蚝油菜 Oyster_Sauce_Greens 15;芽菜 Beansprouts 18',
  22: '莆田卤面 Putian_Lor_Mee 4;兴化炒米粉 Heng_Hwa_Bee_Hoon 3;莆田焖豆腐 Putian_Braised_Tofu 20;海鲜炒饭 Seafood_Fried_Rice 5;荔枝肉 Lychee_Pork 2',
  28: '咸煎饼 Hum_Jin_Pang 10;红豆煎饼 Red_Bean_Pang 30;五香煎饼 Five_Spice_Pang 22;蝴蝶饼 Butterfly_Bun 24;糖圈饼 Sugar_Ring 10',
  30: '炸香蕉 Goreng_Pisang 24;炸年糕 Fried_Nian_Gao 24;炸番薯 Fried_Sweet_Potato 22;炸木薯 Fried_Tapioca 23',
  31: '椰丝球 Ondeh_Ondeh 29;木薯糕 Tapioca_Cake 22;九层糕 Kueh_Lapis 30;椰丝糯米糕 Kueh_Salat 29;芋头糕 Yam_Cake 5',
  32: '清蒸鱼 Steamed_Fish 25;潮州蒸鱼 Teochew_Steamed_Fish 13;辣椒螃蟹 Chilli_Crab 20;麦片虾 Cereal_Prawns 24;海鲜河粉 Seafood_Hor_Fun 3',
  33: '生啤 Craft_Beer_on_Tap 26;印度淡色艾尔 IPA 26;瓶装精酿啤酒 Bottled_Craft_Beer 28;世涛 Stout 28;小麦啤酒 Wheat_Beer 26',
  41: '麻辣香锅 Mala_Xiang_Guo 25;麻辣烫 Mala_Soup 12;麻辣拌面 Mala_Noodles 4;酸菜鱼 Pickled_Fish 13',
  43: '卤肉饭 Braised_Pork_Rice 2;卤鸭饭 Braised_Duck_Rice 0;卤猪脚饭 Braised_Trotter_Rice 1;卤蛋 Braised_Egg 18;卤面 Lor_Mee 4',
  44: '椰浆饭 Nasi_Lemak 7;炸鸡椰浆饭 Nasi_Lemak_Ayam_Goreng 7;仁当牛肉椰浆饭 Nasi_Lemak_Rendang 2;炸鸡翅 Fried_Chicken_Wing 24;参巴煎蛋 Sambal_Fried_Egg 8',
  46: '鱼片汤 Sliced_Fish_Soup 14;奶汤鱼片 Creamy_Fish_Soup 16;炸鱼汤 Fried_Fish_Soup 13;炒面 Fried_Noodles 4;炒粿条 Char_Kway_Teow 3;海鲜汤 Seafood_Soup 15;福建炒虾面 Fried_Prawn_Mee 4;鱼头米粉 Fish_Head_Bee_Hoon 14',
  48: '花生格仔饼 Peanut_Waffle 22;巧克力格仔饼 Chocolate_Waffle 30;班兰格仔饼 Pandan_Waffle 29;芝士格仔饼 Cheese_Waffle 22;冰淇淋格仔饼 Waffle_with_Ice_Cream 30',
  49: '石锅拌饭 Bibimbap 2;泡菜炒饭 Kimchi_Fried_Rice 5;韩式炸鸡 Korean_Fried_Chicken 24;泡菜汤 Kimchi_Stew 12',
  52: '蒙古鸡饭 Mongolian_Chicken_Rice 1;黑椒牛肉 Black_Pepper_Beef 2;咕噜肉 Sweet_&_Sour_Pork 5;牛肉滑蛋河 Beef_Wat_Tan_Hor 3;蒙古排骨饭 Mongolian_Ribs_Rice 0',
  54: '鱼片粥 Fish_Porridge 17;鸡肉粥 Chicken_Porridge 16;皮蛋瘦肉粥 Century_Egg_Porridge 17;碎肉粥 Minced_Pork_Porridge 18',
  55: '红龟粿 Ang_Ku_Kueh 23;碗粿 Wa_Kueh 18;发糕 Huat_Kueh 30;芋头糕 Yam_Cake 5',
  56: '罗惹 Rojak 25;薄饼 Popiah 23;鲜蛤 Fresh_Cockles 8;罗惹薄饼 Rojak_&_Popiah 3',
  57: '花生汤 Peanut_Soup 29;红豆汤 Red_Bean_Soup 31;豆爽 Tau_Suan 29;绿豆汤 Mung_Bean_Soup 29',
  60: '扬州炒饭 Fried_Rice 6;牛肉河粉 Beef_Hor_Fun 3;滑蛋河 Wat_Tan_Hor 11;海鲜炒饭 Seafood_Fried_Rice 5;咕噜肉 Sweet_&_Sour_Pork 2;参巴蕹菜 Sambal_Kangkong 15',
  66: '潮州鱼粥 Teochew_Fish_Porridge 17;鱼片汤 Fish_Soup 14;鱼头汤 Fish_Head_Soup 16;海鲜粥 Seafood_Porridge 17;鱼片粥 Sliced_Fish_Porridge 18',
  69: '鸡肉焖饭 Chicken_Dum_Biryani 21;羊肉焖饭 Mutton_Dum_Biryani 19;鸡肉抓饭 Chicken_Pulao 21;羊肉抓饭 Mutton_Pulao 6;咖喱鸡 Chicken_Curry 20',
  73: '滑蛋虾仁饭 Shrimp_Egg_Rice 8;滑蛋牛肉饭 Beef_Egg_Rice 1;滑蛋叉烧饭 Char_Siew_Egg_Rice 2;滑蛋鸡饭 Chicken_Egg_Rice 6',
  76: '板面 Pan_Mee 16;干捞板面 Dry_Pan_Mee 11;面线 Mee_Hoon_Kueh 14;鱼片汤 Fish_Soup 13;辣椒板面 Chilli_Pan_Mee 4',
  78: '鸡肉沙爹 Chicken_Satay 24;羊肉沙爹 Mutton_Satay 24;牛肉沙爹 Beef_Satay 24;综合沙爹 Mixed_Satay 24',
  81: '煎饺 Gyoza 10;鸡肉煎饺 Chicken_Gyoza 10;煎饺定食 Gyoza_Set 6;水饺 Boiled_Gyoza 9;煎饺拉面 Gyoza_Ramen 14',
  83: '牛油果椰子 Avocado_Coconut 27;牛油果奶昔 Avocado_Milkshake 26;牛油果香蕉 Avocado_Banana 27;牛油果巧克力 Avocado_Chocolate 28',
  85: '泰式青咖喱 Thai_Green_Curry 20;泰式炒河粉 Pad_Thai 3;九层塔饭 Basil_Rice 1;泰式红咖喱 Thai_Red_Curry 12;九层塔炒鸡 Basil_Chicken 2',
  86: '鸡肉烤肉卷 Chicken_Kebab 22;羊肉烤肉卷 Lamb_Kebab 23;烤肉饭 Kebab_Rice 21;库纳法 Kunefe 30',
  87: '烤鱼 Grilled_Fish 25;麻婆豆腐 Mapo_Tofu 20;宫保鸡丁 Kung_Pao_Chicken 2;水煮鱼 Boiled_Fish_in_Chilli 12;担担面 Dan_Dan_Noodles 4;酸辣土豆丝 Sour_Potato 3',
  97: '五香 Ngoh_Hiang 23;虾枣 Prawn_Roll 24;灌肠 Sausage 23;炸肉卷 Fried_Meat_Roll 10;五香拼盘 Ngoh_Hiang_Platter 24',
  99: '鸡蛋煎饼 Egg_Appam 8;原味煎饼 Plain_Appam 22;椰糖煎饼 Gula_Melaka_Appam 30;香蕉煎饼 Banana_Appam 29',
}).map(([k, s]) => [k, parse(s)]));
OWN[11] = OWN[10];

export const PRICE: Record<string, number> = { chicken: 5, rice: 6, noodle: 5.5, porridge: 5, soup: 7, drink: 2, dessert: 3.5, spice: 8, snack: 3 };

/** Dish that leads a stall's menu when its name or listing calls for one. */
const LEAD: Record<number, string> = { 9: 'Ice Kachang', 77: 'Fish Head Bee Hoon', 93: 'Roast Duck Rice', 26: 'Fishball Bak Chor Mee' };
/** Prices reported for single dishes. */
const LISTED: Record<string, number> = { '52:Black Pepper Beef': 14 };
/** Base price where a stall differs from others of its kind. */
const BASE: Record<number, number> = { 31: 1.5, 32: 12, 33: 12, 44: 5, 48: 2, 52: 9, 28: 1.5 };

const cache = new Map<number, Item[]>();
/** The dishes one stall offers. The first is its signature. */
export function menuOf(s: Pick<Stall, 'n' | 'kind'>): Item[] {
  let m = cache.get(s.n);
  if (m) return m;
  m = OWN[s.n];
  if (!m) {
    const pool = [...FAMILY[TRADE[s.n] ?? s.kind]], r = new Rng(s.n * 977 + 13);
    const keep = pool.length <= 4 ? pool.length : 1;
    for (let i = pool.length - 1; i > keep; i--) { const j = keep + Math.floor(r.next() * (i - keep + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    // The family's leading dish stays first unless the stall is known for another.
    const lead = pool.findIndex((it) => it[1] === LEAD[s.n]);
    if (lead > 0) pool.unshift(...pool.splice(lead, 1));
    m = pool.slice(0, 6);
  }
  cache.set(s.n, m);
  return m;
}
export const priceOf = (s: Pick<Stall, 'n' | 'kind'>, i: number) => LISTED[`${s.n}:${menuOf(s)[i]?.[1]}`] ?? (BASE[s.n] ?? PRICE[s.kind]) + Math.floor(hash(s.n * 3.3 + i * 1.7) * 4) * 0.5;

/** Reported weekday hours [open, close] in decimal hours. */
const HOURS: Record<number, [number, number]> = {
  4: [10, 21], 5: [9, 20], 6: [11.5, 21], 7: [11, 19.5], 10: [10, 20], 11: [10, 20], 24: [12, 22], 26: [7, 15], 30: [0, 24],
  31: [7, 13], 32: [11, 20], 33: [15, 23], 52: [11.5, 23.5], 54: [5.5, 14], 55: [6, 22], 56: [12, 19], 57: [7.5, 14], 60: [11, 21],
  62: [11.5, 20.5], 66: [10.5, 14.5], 69: [10.5, 20], 71: [12, 17], 73: [11, 20.5], 77: [11.5, 19.5], 85: [10, 20], 86: [10, 21],
  87: [11, 21], 90: [8.5, 16], 92: [11.5, 20.5], 93: [11, 21], 94: [12, 21], 97: [12, 18], 99: [9, 20],
};

/** Closing hour of a stall. Unlisted stalls follow the pattern of their trade. */
export function closesAt(s: Pick<Stall, 'n' | 'kind'>): number {
  const h = HOURS[s.n];
  if (h) return h[1];
  const q = hash(s.n * 9.1);
  if (s.kind === 'porridge' || s.kind === 'noodle') return q < 0.6 ? 15 : 20.5;
  if (s.kind === 'drink' || s.kind === 'dessert' || s.kind === 'snack') return q < 0.45 ? 16 : 21;
  return q < 0.3 ? 15.5 : q < 0.7 ? 20 : 21.5;
}
export function opensAt(s: Pick<Stall, 'n' | 'kind'>): number {
  const h = HOURS[s.n];
  if (h) return h[0];
  return closesAt(s) <= 16 ? 7.5 : 9 + Math.floor(hash(s.n * 4.4) * 3) * 0.5;
}
/** Groups of stalls that shut together, so their staff and queues can leave with them. */
export const SHIFTS = [14, 14.5, 16, 18, 19.5, 20, 21, 22, 24];
export const shiftOf = (s: Pick<Stall, 'n' | 'kind'>) => SHIFTS.find((t) => closesAt(s) <= t)!;
export const trading = (s: Pick<Stall, 'n' | 'kind'>, hour: number) => hour >= opensAt(s) && hour < shiftOf(s);
