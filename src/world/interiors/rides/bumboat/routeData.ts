// Compact Singapore River and Marina Bay circuit, fitted offline to the mapped water, piers and bridges.
// Points are decimetre deltas in world x, z.
export const ROUTE_POINTS = [-9725,-7915,30,-52,30,-26,37,-12,39,7,50,34,60,79,88,179,131,292,102,172,190,258,71,70,70,38,78,14,99,-10,112,-42,119,-74,169,-141,306,-287,146,-105,278,-158,200,-90,172,-53,158,-25,160,-1,258,32,371,79,250,74,221,92,378,183,513,223,319,167,272,169,175,132,128,127,109,143,121,207,134,291,140,374,185,528,120,275,135,245,147,215,155,183,159,151,176,132,174,99,185,75,174,44,179,17,160,-9,157,-33,168,-61,178,-92,199,-134,137,-116,134,-148,212,-291,234,-324,229,-278,156,-155,143,-110,139,-78,150,-55,156,-33,200,-14,600,5,158,17,116,32,89,46,74,66,53,84,30,95,9,120,-18,158,-98,429,-41,337,-64,273,-127,400,-177,467,-235,552,-96,263,-48,194,-18,179,10,160,39,175,77,206,108,214,171,270,354,485,364,477,351,436,216,236,163,147,133,89,127,57,97,22,100,2,98,-21,90,-42,96,-72,94,-103,129,-202,170,-318,111,-257,78,-247,58,-274,35,-298,10,-320,-26,-599,-17,-499,11,-320,31,-238,57,-233,81,-226,97,-197,118,-186,150,-187,169,-170,186,-151,234,-154,299,-161,384,-171,374,-140,269,-76,217,-38,180,-9,159,15,135,35,127,58,82,58,65,75,34,72,10,59,-7,59,-24,55,-42,43,-53,25,-60,7,-97,-22,-147,-62,-189,-113,-348,-234,-195,-102,-224,-85,-309,-85,-490,-100,-591,-100,-592,-94,-595,-78,-596,-71,-595,-75,-458,-46,-379,-11,-540,-3,-420,-19,-179,14,-156,36,-148,59,-156,90,-158,122,-156,155,-150,187,-120,159,-275,418,-138,171,-130,124,-194,141,-225,131,-182,82,-172,52,-158,23,-160,-1,-158,-24,-172,-52,-182,-84,-169,-106,-171,-138,-168,-171,-162,-203,-152,-235,-129,-249,-123,-295,-162,-494,-151,-455,-100,-240,-97,-175,-97,-127,-113,-113,-177,-131,-257,-155,-375,-187,-544,-254,-327,-151,-172,-51,-178,-26,-239,-6,-299,23,-276,47,-251,70,-260,102,-430,213,-448,222,-205,80,-155,38,-139,10,-160,-14,-135,-33,-129,-56,-116,-77,-102,-96,-84,-111,-99,-174,-57,-150,-28,-136,-5,-120,18,-98];

/** `at` is the berth, `h` the heading alongside, `quay` a candidate landing on shore. */
export const ROUTE_STOPS: { id: string; name: string; at: [number, number]; h: number; quay: [number, number] }[] = [
  { id: 'read-bridge', name: 'Read Bridge', at: [-912.3, -719.3], h: -2.513, quay: [-900, -723.5] },
  { id: 'clarke-quay', name: 'Clarke Quay', at: [-779.8, -752.1], h: -1.011, quay: [-784.5, -759.5] },
  { id: 'fort-canning', name: 'Fort Canning', at: [-691.0, -785.0], h: -1.565, quay: [-690, -794] },
  { id: 'merlion-park', name: 'Merlion Park', at: [209.9, -435.1], h: 3.052, quay: [198, -434.5] },
  { id: 'clifford-pier', name: 'Clifford Pier', at: [131.0, -186.5], h: 3.063, quay: [102.5, -220.5] },
  { id: 'bayfront-south', name: 'Bayfront South', at: [404.1, 86.7], h: -0.580, quay: [420, 98] },
  { id: 'bayfront-north', name: 'Bayfront North', at: [776.7, -418.7], h: 1.334, quay: [776, -407] },
];

/** River crossings: name and the span line across the water. */
export const BRIDGES: [string, number, number, number, number][] = [
  ['Elgin Bridge', -428, -642, -393, -698],
  ['Coleman Bridge', -584, -715, -526, -785],
  ['Clemenceau Bridge', -1201, -816, -1149, -904],
  ['Cavenagh Bridge', -86, -419, -58, -367],
  ['Read Bridge', -881, -655, -877, -714],
  ['Anderson Bridge', -27, -495, 28, -452],
  ['Ord Bridge', -986, -897, -1011, -855],
  ['Esplanade Bridge', 101, -413, 146, -689],
];

/** Low ends of the Cavenagh Bridge deck that a hull should pass wide of: x, z, radius. */
export const KEEP_OUT: [number, number, number][] = [[-61.3, -375.5, 5.5], [-83.1, -412.5, 6.5]];
/** Sights worth stopping the skip at on long legs: name, a point on the water, reach in metres. */
export const SIGHTS: [string, number, number, number][] = [
  ['Boat Quay', -350, -560, 90],
  ['Cavenagh Bridge', -140, -380, 70],
  ['Marina Bay', 330, -560, 200],
  ['Marina Bay Sands', 440, -250, 120],
  ['ArtScience Museum', 560, -450, 120],
  ['Merlion', 260, -450, 60],
  ['Clarke Quay', -740, -745, 60],
  ['Robertson Quay', -1100, -880, 80],
];
/** Preferred landings where the authored one hides the boat: berth x, z and landing x, z. */
export const LANDINGS: Record<string, [number, number, number, number]> = {
  'clifford-pier': [107.6, -147.9, 102, -124],
};
/** Sunken riverwalks beside stops, drawn below the walkable ground: shoreline polyline, land to the north. */
export const SUNKEN: number[][] = [[-762.6, -772.2, -751.3, -782.2, -734.1, -784.8, -707.2, -790.1, -640, -788.3]];
