/** A dish: Chinese, English, price, and a cell of the shared dish sheet or the name of a dish it lacks. */
export type Dish = [zh: string, en: string, price: number, pic: number | string];

const D = {
  charSiew: ['叉烧饭', 'Char Siew Rice', 5, 0], roast: ['烧肉叉烧饭', 'Roast Pork & Char Siew', 6, 0], chop: ['猪扒饭', 'Pork Chop Rice', 6.5, 1],
  braised: ['卤肉饭', 'Braised Pork Rice', 5, 2], kwayteow: ['炒粿条', 'Char Kway Teow', 6, 5], kwayteowS: ['炒粿条', 'Char Kway Teow', 4, 5], kwayteowL: ['炒粿条(大)', 'Char Kway Teow (Large)', 5, 5], friedRice: ['扬州炒饭', 'Fried Rice', 5, 6],
  xlb: ['小笼包', 'Xiao Long Bao', 8, 9], xlb6: ['小笼包(6粒)', 'Xiao Long Bao (6 pcs)', 4.5, 9], bao: ['叉烧包', 'Char Siew Bao', 3.5, 9], guotie: ['锅贴', 'Pan-Fried Dumplings', 6, 10],
  wanton: ['云吞面', 'Wanton Mee', 5, 11], laksa: ['叻沙', 'Laksa', 6, 12], clear: ['清汤面', 'Clear Soup Noodles', 5, 13],
  fishball: ['鱼圆面', 'Fishball Noodle', 5, 13], ytf: ['酿豆腐', 'Yong Tau Foo', 6, 13], horfun: ['河粉汤', 'Kway Teow Soup', 6, 14],
  beef: ['牛肉面', 'Beef Noodle Soup', 8, 15], banmian: ['板面', 'Ban Mian', 5.5, 16], fishsoup: ['鱼片米粉', 'Sliced Fish Bee Hoon', 6.5, 16],
  congee: ['鱼片粥', 'Fish Porridge', 5, 17], century: ['皮蛋瘦肉粥', 'Century Egg Porridge', 4.5, 17], mixed: ['杂菜饭', 'Mixed Rice', 5, 18],
  curryRice: ['咖喱饭', 'Hainanese Curry Rice', 6, 18], curry: ['咖喱鸡', 'Chicken Curry', 6, 20], roll: ['春卷', 'Spring Rolls', 3, 23],
  icedTea: ['冰茶', 'Iced Tea', 2, 28], kopi: ['咖啡', 'Kopi', 1.6, 'kopi'], teh: ['奶茶', 'Teh', 1.6, 'teh'],
  kopiO: ['咖啡乌', 'Kopi O', 1.4, 'kopio'], toast: ['咖椰吐司', 'Kaya Toast', 2.4, 'toast'], chendol: ['煎蕊', 'Chendol', 3.5, 'chendol'],
  peanut: ['花生汤', 'Peanut Soup', 2.8, 'peanut'], balling: ['汤圆', 'Glutinous Rice Balls', 3, 'balling'], bkt: ['肉骨茶', 'Bak Kut Teh', 8, 'bkt'],
  mutton: ['羊肉汤', 'Mutton Soup', 8, 'bkt'], herbal: ['药材汤', 'Herbal Soup', 6, 'herbal'], ccf: ['猪肠粉', 'Chee Cheong Fun', 3.5, 'ccf'],
  popiah: ['薄饼', 'Popiah', 2.2, 'popiah'], kueh: ['水粿', 'Chwee Kueh', 2.5, 'kueh'], glutinous: ['糯米饭', 'Glutinous Rice', 2, 2],
  cheapLaksa: ['叻沙', 'Laksa', 2.5, 12], prawnMee: ['虾面', 'Prawn Noodles', 2.5, 13], cheapHoon: ['经济米粉', 'Economical Bee Hoon', 1.3, 3],
  cheapMee: ['炒面', 'Fried Mee', 1.3, 4], cheapPorridge: ['鱼片花生粥', 'Fish & Peanut Porridge', 1.3, 17], teaRice: ['擂茶饭', 'Thunder Tea Rice', 5, 22],
  hargow: ['虾饺', 'Har Gow', 3.5, 9], chickenRice: ['白鸡饭', 'Poached Chicken Rice', 3.8, 0], caipng: ['什菜饭', 'Economical Rice', 4, 18],
  soyChicken: ['油鸡饭', 'Soya Sauce Chicken Rice', 3.5, 'soy'], soyNoodle: ['油鸡面', 'Soya Sauce Chicken Noodles', 3.5, 11],
  duck: ['卤鸭饭', 'Braised Duck Rice', 4, 'duck'], kwayChap: ['粿汁', 'Kway Chap Set', 7, 'bkt'], duckRamen: ['鸭肉拉面', 'Duck Ramen Soup', 6, 15],
  wahKueh: ['碗粿', 'Wah Kueh', 3, 'kueh'], claypot: ['瓦煲饭', 'Claypot Rice', 8, 'duck'], cucumber: ['老黄瓜排骨汤', 'Old Cucumber Pork Rib Soup', 2.5, 'herbal'],
  soonKueh: ['笋粿', 'Soon Kueh', 4, 'soon'], yamCake: ['芋头糕', 'Yam Cake', 2, 'yam'], riceDumpling: ['绿豆粽', 'Green Bean Rice Dumpling', 3, 'chang'], beeHoon: ['炒米粉', 'Fried Bee Hoon', 1, 3], brisket: ['牛腩面', 'Beef Brisket Noodles', 8.5, 15],
  shengjian: ['生煎包', 'Pan-Fried Buns', 4.8, 10], zhaJiang: ['炸酱面', 'Zha Jiang Mian', 4.5, 11], cheapYtf: ['江鱼仔酿豆腐', 'Ikan Bilis Yong Tau Fu', 4, 13],
  porkVeg: ['梅菜肉片', 'Pork with Preserved Vegetables', 1.2, 2], bitter: ['酿苦瓜', 'Stuffed Bittergourd', 0.8, 13],
} satisfies Record<string, Dish>;
type K = keyof typeof D;

export interface Tenant { unit: string; zh: string; en: string; kind: string; menu: Dish[]; open: boolean; busy: number; style: number; look: string; /** Trading hours of stalls that keep a shorter day. */ from: number; until: number }

// unit | Chinese | English | fitting kind | dishes | flags. Listed in plan order: four red-zone rows (02-089 to
// 02-173), one green-zone row (02-046 to 02-088) and a last red-zone row. Names and unit numbers come from mapped
// places and published stall guides; where no Chinese name is known the board shows the dish.
// A `look` flag recreates the colours and arrangement of a board seen in a reference photo.
const RAW = `
091|客家酿豆腐|Hakka Chinatown Yong Tau Fu|soup|ytf laksa clear|
093|羊肉汤|Ming Shan Mutton Soup|soup|mutton bkt herbal|
094|加东叻沙|Terry Katong Laksa|soup|laksa clear fishsoup|
096|梁师傅肠粉|Chef Leung's Rice Noodle Rolls|snack|ccf congee century|
097|旺角点心|Hong Kong Mong Kok Tim Sum|noodle|hargow bao guotie|
126|了凡香港油雞飯麵|Liao Fan HK Soya Sauce Chicken|chicken|soyChicken soyNoodle charSiew|busy
139|利記熟食|Li Ji Cooked Food|rice|caipng porkVeg bitter|busy liji
131|鸡饭|Heng Ji Chicken Rice|chicken|chickenRice charSiew clear|
135|中国拉面小笼包|Zhong Guo La Mian|noodle|xlb guotie banmian|
145|合興沙煲肉骨茶|Claypot Bak Kut Teh|soup|bkt herbal friedRice|
100|和勝港式牛肉汤|He Sheng Beef Expert|soup|beef horfun clear|
108|海南咖喱饭|Dragon Village Curry Rice|spice|curryRice curry mixed|
123|客家擂茶|Hakka Fun HamCha & Yong Tou Fu|rice|teaRice ytf clear|
113|亚保龄花生汤|Ah Balling Peanut Soup|dessert|peanut balling chendol|
116|阿公碗粿|Ah Kong Wah Kuih|snack|wahKueh|
156|潮州卤鸭|Jin Ji Teochew Braised Duck|chicken|duck kwayChap duckRamen|
164|了凡茶水吧|Liao Fan Drinks Stall|drink|kopi teh icedTea|
165|超记烧腊|Chao Ji Roasted Meat|chicken|roast charSiew braised|
166|佳记美食|Jia Ji Mei Shi|rice|soonKueh yamCake riceDumpling beeHoon|jiaji
167|好味|Taste Good|rice|mixed chop friedRice|
047|歡喜廣東小廚|Huan Xi Canton Cuisine|rice|friedRice kwayteow curry|blue
048|五十年代|The 1950's Coffee|drink|kopi kopiO toast|busy fifties
049|潮州鱼圆面|Ming Fa Fishball Noodles|noodle|fishball wanton clear|busy mingfa
050|尝乐猪肠粉|Chang Le Chee Cheong Fun|snack|ccf kueh roll|
056|叻沙|Woo Ji Cooked Food|soup|cheapLaksa prawnMee|am
110|昌記美食|Chang Ji Gourmet|rice|cheapHoon cheapMee cheapPorridge|changji
111|六十年代|The Sixties|snack|ccf glutinous century|sixties
112|安珍薄饼|Ann Chin Popiah|snack|popiah roll kueh|busy
119|肉骨茶|Happies Bak Kut Teh|soup|bkt herbal friedRice|
198|瓦煲饭|Lian He Ben Ji Claypot Rice|rice|claypot cucumber|pm
205|上海生煎小笼包|Shang Hai Fried Xiao Long Bao|noodle|shengjian xlb6 zhaJiang|
140|卤鸭饭|Run Ji Cooked Food|chicken|duck kwayChap clear|
020|什菜饭|Ye Ji Cooked Food|rice|caipng porkVeg mixed|
032|炒粿条|Hill Street Fried Kway Teow|rice|kwayteowS kwayteowL cheapMee|
087|酿豆腐|Xiu Ji Ikan Bilis Yong Tau Fu|soup|cheapYtf clear bitter|
084|牛腩面|Fatty Ox HK Kitchen|noodle|brisket charSiew wanton|
`;

export const TENANTS: Tenant[] = RAW.trim().split('\n').map((l, i) => {
  const [u, zh, en, kind, menu, flags] = l.split('|'), fl = flags.split(' ');
  return { unit: `02-${u}`, zh, en, kind, menu: menu.split(' ').map((k) => D[k as K] as Dish), open: true, busy: fl.includes('busy') ? 4 : 0, style: i, look: fl.find((f) => f && !['busy', 'am', 'pm'].includes(f)) ?? '', from: fl.includes('pm') ? 15 : 0, until: fl.includes('am') ? 9.25 : fl.includes('pm') ? 21 : 24 };
});
