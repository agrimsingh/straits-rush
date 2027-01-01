// Boat Quay from end to end, and streets beside the Chinatown track outside the lookdev stretches.
import type { Crown, Style } from './styles';
import type { House } from './survey';

const W = '#e8e6e0', CREAM = '#e6dcc4';
const paint = (c: string) => c.split(' ').map((q) => (q === 'W' ? W : q === 'C' ? CREAM : '#' + q)) as House['c'];
export const H = (style: Style, floors: number, c: string, crown: Crown, group: number, o: Partial<House> = {}): House =>
  ({ style, floors, c: paint(c), crown, group, ...o });

const DARK = '#2c2c2e', WINE = '#6a3038', GOLD = '#e0b860', PALE = '#f0ece4';
const bd = (bg: string, fg: string): [string, string] => [bg, fg];

/** A Boat Quay house: restaurant awning and a dark board unless recorded otherwise. */
const Q = (style: Style, floors: number, c: string, crown: Crown, group: number, name: string | undefined, o: Partial<House> = {}) =>
  H(style, floors, c, crown, group, { gf: 3.8, floor: 3.2, orn: 0.3, jack: false, awn: DARK, board: bd('#2a2826', PALE), face: 'bold', ...(name ? { name, fit: 'dining' } : {}), ...o });
const wide = (w = 0.72, h = 0.5, nx = 6, ny = 3): Partial<House> => ({ win: [w, h], sill: 0.24, split: [nx, ny], orn: 0.2 });
const shut = (open = 0): Partial<House> => ({ pattern: 'shutter', open });
const back = (d: number, top: Partial<House> = {}): Partial<House> => ({ back: d, top });

const pair38 = (name: string, o: Partial<House> = {}) => Q('transitional2', 3, 'W W 4a3a34 c8c4bc', 'eave', 1, name, { ...wide(0.62, 0.45, 5, 3), gf: 3.8, floor: 3.1, ...o });
const block80 = (name: string, o: Partial<House> = {}) => Q('transitional2', 4, 'e2dfd6 e2dfd6 87524a 2c2a2b', 'parapet', 1, name, { ...wide(0.78, 0.46, 7, 2), surround: '#2c2a2b', rim: 0.24, gf: 4.2, floor: 3.8, flat: true, flank: '#4a4345', awn: '#2a2a2e', board: bd('#2c2a2b', PALE), ...o });

/** 26–85 Boat Quay, south to north. */
export const QUAY: Record<string, House> = {
  w126012562: Q('transitional2', 3, 'C C 1f5a5c 1f5a5c', 'eave', 3, 'beGIN', { win: [0.92, 0.66], ...shut(0), orn: 0.2, sill: 0.14, gf: 4, floor: 3.8, shade: 'tile', top: { group: 1, ...wide(0.7, 0.7, 5, 3), sill: 0.1, shade: undefined, loggia: true }, awn: '#6a5c54', fit: 'bar' }),
  w126012585: Q('transitional2', 3, 'C C 1f6a70 1f6a70', 'eave', 1, 'The Penny Black', { ...wide(0.62, 0.62, 5, 3), surround: '#1a6a70', gf: 4, floor: 3.8, loggia: true, awn: '#1a6a70', fit: 'bar' }),
  w126012559: Q('late', 3, 'e4dcc0 e8e2cc 1c4a9a d8ccb0', 'pediment', 3, "Harry's", { ...shut(0), arch: 'seg', orn: 0.5, gf: 4, floor: 3.8, whole: true, blank: true, fit: 'bar' }),
  w172775226: Q('transitional2', 3, 'W 3e6656 3a3a3c c8c8c4', 'parapet', 1, 'Pasta Fresca', { ...wide(0.74, 0.5, 6, 3), shade: 'tile', pier: W, ...back(2), board: bd('#1e1e20', GOLD), blade: 'PASTA', bladeC: bd('#1e1e20', '#e8783a'), props: ['pots'] }),
  w172775232: Q('transitional2', 3, 'W W 3a2e2a c8c8c4', 'eave', 1, 'Dallas', { ...wide(0.78, 0.6, 6, 3), loggia: true, board: bd('#ece6d0', '#8a2a2a'), blade: 'DALLAS', fit: 'bar' }),
  w172775235: Q('transitional2', 3, 'W W 4a4a48 d0d0cc', 'stepped', 1, "Charlie's", { ...wide(0.7, 0.48, 6, 3), crest: '1956', board: bd('#f0eee8', '#1e1e20') }),
  w172775241: Q('transitional2', 3, 'W W 4a4e54 c8c8c4', 'eave', 1, undefined, { ...wide(0.7, 0.48, 6, 3), fit: 'bar' }),
  w172775244: Q('transitional2', 3, 'W W 3a3a3c c8c8c4', 'eave', 3, '1826', { win: [0.86, 0.6], sill: 0.18, split: [2, 3], loggia: true, fit: 'bar' }),
  w172775246: Q('transitional2', 3, 'W W 4a3a34 c8c8c4', 'parapet', 1, '59.com', { ...wide(0.76, 0.52, 6, 3), shade: 'tile', ...back(2) }),
  w172775248: Q('transitional2', 3, 'W W 3a3a3c c8c8c4', 'parapet', 1, 'Curry Village', { ...wide(0.74, 0.5, 6, 3), jack: true, ...back(2.2) }),
  w172775250: Q('transitional2', 3, 'W W 5a4a40 c8c8c4', 'parapet', 1, 'Harvest Seafood', { ...wide(0.76, 0.5, 7, 3), shade: 'tile', ...back(2) }),
  w172775252: pair38('River Cruise', { fit: 'office', face: 'sans' }),
  w172775254: pair38('BQ Bar', { fit: 'bar' }),
  w172775257: Q('transitional2', 3, 'b85a48 b85a48 e0dcd4 d8b8a0', 'eave', 1, 'Vespetta', { ...wide(0.74, 0.52, 6, 3), shade: 'tile', jack: true, loggia: true, top: { shade: undefined }, fit: 'bar' }),
  w172775259: Q('transitional2', 3, 'W b04a3a 5a4a44 b04a3a', 'eave', 4, 'JU95', { win: [0.8, 0.5], sill: 0.24, split: [1, 3], jack: true }),
  w172775260: Q('transitional2', 3, 'C C 5a4a40 c8b898', 'eave', 2, 'Tian Tian', { win: [0.95, 0.5], sill: 0.24, split: [3, 3], shade: 'tile', jack: true, sub: "Fisherman's Pier" }),
  w172775261: Q('transitional2', 3, 'e6dcc0 e6dcc0 3a3a3c c8b898', 'eave', 1, 'Forum', { ...wide(0.8, 0.55, 8, 3), hood: true, jack: true }),
  w172775262: Q('transitional2', 3, 'C C 3a3a3c c8b898', 'eave', 2, 'Christee', { win: [0.95, 0.5], sill: 0.24, split: [3, 3], shade: 'tile', jack: true, fit: 'bar' }),
  w172775263: Q('transitional2', 4, 'e2d8b8 e2d8b8 4a4a48 c8bc98', 'parapet', 1, 'Cottage & Kettle', { ...wide(0.8, 0.45, 6, 2), hood: true, gf: 3.9, floor: 3.2, flat: true, fit: 'cafe' }),
  w172775265: Q('transitional2', 4, 'e2e2dc e2e2dc c8c8c4 c0c0bc', 'parapet', 1, 'Our Village', { ...wide(0.8, 0.45, 6, 2), hood: true, gf: 3.9, floor: 3.2, flat: true }),
  w172775267: Q('transitional2', 3, 'W W 6a4a38 c8c8c4', 'stepped', 1, 'Shahi Maharaja', { ...wide(0.76, 0.5, 5, 3), awn: WINE }),
  w172775269: Q('transitional2', 2, 'e2dccc e2dccc 5a5a58 c8c0b0', 'eave', 1, "Sultan's Table", { ...wide(0.7, 0.5, 5, 3), gf: 3.6, floor: 3.0 }),
  w172775271: Q('transitional', 2, 'e4dcc8 e4dcc8 4a3a30 c8b898', 'eave', 3, 'Indian House', { ...shut(0), arch: 'round', gf: 3.6, floor: 3.1, awn: '#2a4a8a' }),
  w172775278: Q('transitional2', 3, 'W c89a40 d8d8d4 c89a40', 'stepped', 1, 'Tong Fu Ju', { ...wide(0.74, 0.5, 5, 3), hood: true, jack: true, board: bd('#b0302a', GOLD) }),
  w172775284: Q('transitional', 3, 'e4dcc8 e4dcc8 4a3a30 c8b898', 'eave', 3, 'Sabaai Sabaai', { ...shut(0), arch: 'round', jack: true, fit: 'salon' }),
  w172775286: Q('transitional2', 5, 'e4e6e8 3a4250 2a303a 3a4250', 'parapet', 3, 'Suishin', { win: [0.96, 0.66], sill: 0.2, split: [2, 4], orn: 0.2, gf: 4, floor: 3.3, flat: true, pier: '#e4e6e8', fit: 'bar' }),
  w172775294: Q('transitional2', 3, 'd8cca8 d8cca8 5a4a3a c0b090', 'eave', 1, 'Shrimp Prawn', { ...wide(0.7, 0.55, 5, 3), loggia: true, floor: 3.4 }),
  w172775295: Q('transitional2', 3, '2a6a78 2a6a78 e4e4e0 1e5460', 'stepped', 1, 'My Little Spanish Place', { ...wide(0.72, 0.5, 6, 3), face: 'sans', fit: 'bar' }),
  w172775296: Q('transitional2', 3, 'dcd4bc dcd4bc d8d8d4 b8b098', 'stepped', 1, 'Kinara', { ...wide(0.74, 0.5, 6, 3), fit: 'bar' }),
  w172775298: Q('transitional2', 3, 'W W 2e2e30 c8c8c4', 'parapet', 1, 'Round Two', { ...wide(0.78, 0.55, 6, 3), shade: 'tile', ...back(1.6), fit: 'bar' }),
  w172775305: Q('transitional2', 3, 'e0e0dc e0e0dc 3a3a3c 8a8c8c', 'eave', 1, 'Yabai Izakaya', { ...wide(0.8, 0.6, 6, 2), shade: 'tile', jack: true, top: { ...wide(0.86, 0.7, 6, 2), c: paint('a4a8a8 e0e0dc 4a4a4a 8a8c8c'), shade: undefined } }),
  w172775306: Q('transitional2', 3, 'W W 4a3a34 8a3a34', 'parapet', 1, 'Sahara', { ...wide(0.74, 0.5, 6, 3), ...back(2, { shade: '#5a3a34' }) }),
  w172775317: Q('transitional2', 3, 'e6e5e0 e6e3dc 9fb8c8 c8c8c4', 'parapet', 3, 'The Rainbow Bistro', { win: [0.86, 0.62], sill: 0.16, split: [2, 3], gf: 3.6, floor: 3.2, blank: true, bare: true, roof: '#b8603a', ...back(2, { shade: '#8a5040' }) }),
  w126012601: Q('transitional2', 3, 'e6e3dc e6e3dc 3a302a c8c4bc', 'parapet', 1, 'Haldi Mexicana', { ...wide(0.78, 0.6, 6, 3), gf: 3.8, floor: 3.4, roof: '#a4563a', ...back(1.8), board: bd('#222120', '#e8b860'), upper: 'Taj Bollywood', upperInk: '#5a6c9a' }),
  w126012571: Q('transitional2', 3, 'e2e3e0 e6e3dc a8b0b6 c8c8c4', 'eave', 1, 'Marina Seafood', { ...wide(0.8, 0.6, 6, 2), gf: 3.6, floor: 2.9, loggia: true, roof: '#8e5040', awn: '#2e3034', board: bd('#48a8c4', '#b8302a') }),
  w126012600: Q('transitional2', 3, 'e8e7e3 e6e3dc d8d8d4 c8c8c4', 'eave', 3, 'See Ya Tonight', { win: [0.88, 0.62], sill: 0.18, split: [2, 3], gf: 3.7, floor: 3.15, top: { arch: 'round' }, roof: '#b8603a', awn: '#3e6a58', blade: '今晚有局', bladeC: bd('#1e1e20', PALE), fit: 'bar' }),
  w126012549: Q('deco', 3, 'd2c850 c8be48 e4e2dc 9ea6a8', 'parapet', 1, 'Taste of Seafood', { ...wide(0.72, 0.42, 8, 1), sill: 0.3, surround: '#e4e2dc', gf: 3.7, floor: 3.1, roof: '#a4563a', awn: WINE, board: bd('#e4e2dc', '#b8402e') }),
  w126012575: Q('transitional2', 3, 'c6d2de d8e0e8 d8d8d4 4e7a62', 'balustrade', 1, 'Exquisite', { ...wide(0.72, 0.55, 6, 2), rail: '#4e7a62', gf: 3.7, floor: 3.1, roof: '#b8603a', awn: '#34564e', ...back(2, { shade: '#3e4448' }) }),
  w126012557: Q('transitional2', 3, 'a4b4c4 dcdedc d8d8d4 dcdedc', 'balustrade', 2, 'Maharani Table', { win: [0.9, 0.62], sill: 0.16, split: [2, 3], rail: '#dcdedc', gf: 3.7, floor: 3.0, roof: '#a4563a', ...back(2, { shade: '#34383c' }) }),
  w126012578: Q('deco', 3, 'e2ddcc e2ddcc d8d8d4 c8c0a8', 'parapet', 1, 'Dumpukht', { ...wide(0.74, 0.5, 6, 3), gf: 3.8, floor: 3.1, flank: '#c8c4bc', roof: '#b8603a', awn: WINE, ink: PALE, sign: 'none', blade: 'INDIAN', bladeC: bd('#a8402e', '#f2ece2') }),
  w126012577: Q('transitional2', 3, 'a4844e ebeae5 dcd8cc ebeae5', 'parapet', 1, 'Beijing Roast Duck', { ...wide(0.74, 0.4, 6, 3), sill: 0.14, gf: 4.2, floor: 3.4, upper: '北京烤鸭楼', upperInk: '#f4f0e8', flank: '#d4d2cc', awn: '#7a4a40', blade: '北京烤鸭', bladeC: bd('#e8e6e0', '#a83a34'), ...back(2, { c: paint('e4e2dc ebeae5 3a3a3a c8c8c4'), shade: '#d8d6d0' }) }),
  w126012591: Q('late', 3, 'e8e8e4 ebeae5 3a3a38 c8c8c4', 'balustrade', 3, '山東菜館', { pattern: 'punched', arch: 'round', orn: 0.7, gf: 4.2, floor: 3.5, sub: 'Shandong Restaurant', board: bd('#8a2a28', GOLD), blade: '山東', ...back(2, { shade: '#6e4a44' }) }),
  w126012537: Q('transitional2', 3, 'b2b4b8 b8babe 3a3a3a a0a2a6', 'parapet', 3, 'Tandoori Zaika', { win: [0.86, 0.58], sill: 0.2, split: [2, 3], gf: 4.2, floor: 3.2, ...back(2, { shade: '#4e5054' }) }),
  w126012545: Q('transitional2', 3, 'a4a8ae a4a8ae 34322f 8a8e94', 'parapet', 3, 'CUBE Social', { win: [0.86, 0.5], sill: 0.24, split: [2, 2], orn: 0.2, gf: 4.2, floor: 3.6, fit: 'office' }),
  w126012589: Q('transitional2', 3, 'b8bac0 c0c2c8 3a3a3a a0a2a8', 'parapet', 1, undefined, { ...wide(0.76, 0.5, 6, 3), gf: 4.4, floor: 3.8, sign: 'none', fit: 'dining', ...back(2.2) }),
  w126012565: Q('transitional2', 2, 'e2e0da e2e0da 4a4a48 c8c8c4', 'eave', 1, 'Sultan Palace', { ...wide(0.74, 0.55, 6, 2), gf: 3.6, floor: 2.8, signH: 0.6, roof: '#bc6640', board: bd('#222020', '#e8b040') }),
  w126012604: Q('transitional2', 2, 'dcdad4 dcdad4 7a5c44 c8c4bc', 'eave', 1, 'Our Village', { ...wide(0.74, 0.55, 6, 2), gf: 3.6, floor: 2.8, signH: 0.6, roof: '#bc6640' }),
  w126012558: Q('transitional2', 3, 'e6e6e2 ebeae5 6a5a4a 56706a', 'balustrade', 1, '新海岸海鲜楼', { ...wide(0.76, 0.55, 6, 3), shade: 'tile', rail: '#56706a', gf: 4.1, floor: 3.3, sub: 'Riverfront Seafood', ...back(2, { shade: 'stripe' }) }),
  w126012534: Q('transitional2', 3, 'e3e1db e9e7e1 3a3a3a c8c8c4', 'parapet', 1, 'Heritage Collection', { ...wide(0.76, 0.55, 6, 3), gf: 4, floor: 3.8, crest: 'Heritage Collection', face: 'serif', flank: '#575150', fit: 'office', ...back(2.4, { shade: 'stripe' }) }),
  w126012564: Q('transitional2', 2, 'e2ddd2 e2ddd2 3c5680 3c5680', 'eave', 3, 'Katanashi', { ...shut(0), win: [0.88, 0.62], sill: 0.2, orn: 0.2, gf: 3.7, floor: 3.0, jack: true, awn: '#6a3c4a', signH: 0.6 }),
  w126012595: Q('transitional2', 2, 'd9d8d2 d9d8d2 41709c 41709c', 'eave', 4, 'Three Amigos', { ...shut(0), win: [0.9, 0.62], sill: 0.2, orn: 0.2, gf: 3.7, floor: 3.0, jack: true, awn: '#7a3a48', signH: 0.6 }),
  w126012530: Q('late', 3, 'e6e5e1 e9e7e1 4a4a48 c8c8c4', 'parapet', 3, 'Singapore Seafood', { pattern: 'punched', arch: 'round', orn: 0.7, shade: 'tile', gf: 4.2, floor: 3.8, awn: '#623842', ...back(2, { shade: '#2e3034' }) }),
  w126012535: block80('Mellow', { fit: 'bar', upper: 'Heritage Collection', upperInk: '#3a3a3a', win: [0.78, 0.4], sill: 0.14 }),
  w126012569: block80('George Town Tze Char', { face: 'sans' }),
  w126012594: Q('transitional', 2, 'e0dacd e0dacd 66875f 66875f', 'eave', 2, 'Club Bagawan', { ...shut(0), orn: 0.2, gf: 3.7, floor: 3.2, awn: '#34446a', blade: 'BAGAWAN', bladeC: bd('#2a1a3a', '#e060c0'), fit: 'bar' }),
  w126012563: Q('transitional', 2, 'dcdcd3 dcdcd3 4f7f62 4f7f62', 'eave', 2, 'Bavaria', { ...shut(0), orn: 0.2, gf: 3.8, floor: 3.4, fit: 'bar' }),
  w126012597: Q('transitional2', 3, 'c8c6bd d4d2ca 94b0a4 b0aea6', 'eave', 2, 'Shinya Izakaya', { win: [0.9, 0.66], sill: 0.14, split: [2, 3], gf: 4, floor: 3.9, top: { ...shut(0), win: [0.9, 0.55], sill: 0.2 } }),
  w126012592: Q('transitional2', 3, 'c4c3bb d4d2ca 7a9a80 b0aea6', 'eave', 3, 'FITLUC', { win: [0.88, 0.66], sill: 0.14, split: [2, 3], gf: 4, floor: 3.9, top: { ...shut(0), win: [0.88, 0.55], sill: 0.2 }, fit: 'salon' }),
};

const S = (style: Style, floors: number, c: string, crown: Crown, group: number, o: Partial<House> = {}) =>
  H(style, floors, c, crown, group, { gf: 4.1, floor: 4.0, orn: 0.5, open: 0, jack: false, sign: 'beam', ...o });

const ayer = (o: Partial<House> = {}) => S('late', 2, 'e8e6e0 e8e6e0 3e7a78 3e7a78', 'balustrade', 2, { pattern: 'punched', arch: 'seg', gf: 4.0, floor: 4.0, win: [0.85, 0.62], split: [2, 4], orn: 0.5, rail: '#3e7a78', sign: 'none', props: ['pots'], ...o });
const club = (o: Partial<House> = {}) => S('transitional2', 3, 'e6e4de e6e4de 3a3a3c c8c8c4', 'parapet', 2, { gf: 4.2, floor: 3.6, win: [0.8, 0.5], sill: 0.24, split: [2, 3], orn: 0.2, sign: 'none', ...o });
const neil = (frame: string, o: Partial<House> = {}) => S('late', 3, `e8e6e0 e8e6e0 ${frame} ${frame}`, 'eave', 2, { gf: 4.0, floor: 3.8, orn: 0.5, awn: 'tile', sign: 'none', board: bd('#2e5a40', PALE), ...o });

export const CHINATOWN: Record<string, House> = {
  // Telok Ayer Street
  w172904294: ayer({ floors: 3, floor: 3.8, top: { group: 1, win: [0.8, 0.7], sill: 0.1, arch: undefined } }),
  w172904300: ayer(), w172904304: ayer(), w172904314: ayer(), w172904317: ayer({ awn: '#2e6a60', ink: '#2e6a60' }),
  w172904328: S('transitional', 2, '2e4a78 2e4a78 7a9ac0 7a9ac0', 'eave', 2, { gf: 3.8, floor: 3.8, orn: 0.2, pier: '#2a2a2c', awn: '#222224', sign: 'none', name: 'Teiyoshiya', fit: 'dining' }),
  w172904338: S('transitional', 2, 'e4e2dc e4e2dc 2e3a5a 2e3a5a', 'eave', 2, { gf: 3.8, floor: 3.8, orn: 0.2, surround: '#c8b8a0', awn: '#d85a6a', ink: '#d85a6a', sign: 'none' }),
  w172904343: S('transitional2', 2, 'dcdcd8 dcdcd8 2e3a5a 2e3a5a', 'eave', 2, { gf: 3.8, floor: 3.8, orn: 0.2, surround: '#2e3a5a', win: [0.9, 0.5], sill: 0.24, split: [2, 2], awn: '#4a4444', ink: '#4a4444', sign: 'none' }),
  w172904351: S('transitional2', 2, 'd8c060 d8c060 3a3a3c c0a850', 'eave', 1, { gf: 3.8, floor: 3.8, orn: 0.2, jack: true, win: [0.8, 0.5], sill: 0.24, split: [3, 2], awn: '#2a5a9a', ink: '#2a5a9a', sign: 'none' }),
  w172904354: S('transitional', 3, 'e6e4de 3a5a48 3a5a48 3a5a48', 'eave', 2, { gf: 3.9, floor: 3.6, orn: 0.3, pier: '#e6e4de', awn: 'tile', sign: 'none' }),
  w172904358: S('transitional', 3, 'a84a44 a84a44 4a3a3a 8a3a38', 'eave', 2, { gf: 3.9, floor: 3.6, orn: 0.2, awn: '#8a2a30', ink: '#8a2a30', sign: 'none' }),
  w172904360: S('late', 3, 'e6e4de e6e4de 7a4a40 c8c0b8', 'eave', 2, { gf: 3.9, floor: 3.6, awn: 'tile', sign: 'none' }),
  w172904362: S('late', 3, 'e6e4de e6e4de 6a5a50 c8c0b8', 'eave', 2, { gf: 3.9, floor: 3.6, top: { arch: 'round' }, awn: 'tile', under: '#2a5a9a', sign: 'none' }),
  w172904364: S('late', 3, 'e8dcc4 e8e0cc a83a34 a83a34', 'eave', 3, { gf: 3.9, floor: 3.8, open: 1, win: [0.86, 0.55], sill: 0.32, awn: '#b04a50', ink: '#b04a50', sign: 'wall', signH: 0.9, signW: 0.9, board: bd('#e8dcc4', '#b03a34'), name: '安春藥行', sub: 'An Choon Medical Store', fit: 'herbs' }),
  // Club Street
  w172904285: club({ sign: 'beam', board: bd('#2a2a2c', PALE), fit: 'bakery' }),
  w172904447: club({ group: 1, win: [0.6, 0.5] }),
  w172904470: club(),
  w172904504: S('transitional', 2, 'e8e6e0 e8e6e0 c8c8c4 c8c8c4', 'eave', 1, { gf: 4.0, floor: 4.0, pattern: 'punched', win: [0.5, 0.45], sill: 0.32, split: [3, 3], orn: 0.3, awn: '#5a5e5a', sign: 'wall', signH: 0.5, board: bd('#e8e6e0', '#3a3a3a'), name: 'Merci Marcel', face: 'sans', fit: 'cafe', props: ['pots'] }),
  w172904542: S('transitional', 2, 'e8e6e0 e8e6e0 3a6ab0 3a6ab0', 'eave', 2, { gf: 4.0, floor: 4.0, orn: 0.3, sign: 'none' }),
  // Neil Road
  w172769147: neil('dcdad4'), w172769405: neil('dcdad4'), w172769557: neil('8a4a50'), w172769635: neil('8a4a50'),
  w172768645: neil('5a8ab8'), w172768688: neil('5a8ab8'), w172768735: neil('8a4a50', { props: ['bin'] }), w172768768: neil('dcdad4'),
};
