/** Built-in place names and notes. Coordinates are world x/z. */

export interface District { name: string; x: number; z: number; /** 1 major, 2 minor, 3 outside context. */ tier: 1 | 2 | 3; r?: number }

export const DISTRICTS: District[] = [
  { name: 'Chinatown', x: -1010, z: 190, tier: 1, r: 1.2 },
  { name: 'Tanjong Pagar', x: -1090, z: 760, tier: 1, r: 1.25 },
  { name: 'Raffles Place', x: -250, z: -60, tier: 1 },
  { name: 'Civic District', x: -150, z: -930, tier: 1, r: 1.25 },
  { name: 'Fort Canning', x: -790, z: -1230, tier: 1 },
  { name: 'Gardens by the Bay', x: 1280, z: 150, tier: 1, r: 1.3 },
  { name: 'Bayfront', x: 700, z: 60, tier: 1, r: 0.9 },
  { name: 'Marina Centre', x: 560, z: -1060, tier: 1, r: 1.1 },
  { name: 'Marina South', x: 900, z: 1250, tier: 1, r: 1.9 },
  { name: 'Marina East', x: 2050, z: -650, tier: 1, r: 1.3 },
  { name: 'Downtown', x: -20, z: 620, tier: 2, r: 1 },
  { name: 'Shenton Way', x: -470, z: 560, tier: 2, r: 0.8 },
  { name: 'Clarke Quay', x: -1000, z: -760, tier: 1 },
  { name: 'Robertson Quay', x: -1770, z: -960, tier: 1, r: 1.1 },
  { name: 'Boat Quay', x: -450, z: -450, tier: 2, r: 0.7 },
  { name: 'Telok Ayer', x: -590, z: 140, tier: 2, r: 0.7 },
  { name: 'Bras Basah', x: -170, z: -1500, tier: 2, r: 1 },
  { name: 'Bugis', x: 360, z: -1760, tier: 1 },
  { name: 'Dhoby Ghaut', x: -880, z: -1760, tier: 2 },
  { name: 'River Valley', x: -1930, z: -1650, tier: 2, r: 1.2 },
  { name: 'Outram', x: -1560, z: 250, tier: 2 },
  { name: "Pearl's Hill", x: -1560, z: -280, tier: 2, r: 0.9 },
  { name: 'Everton Park', x: -1800, z: 860, tier: 2 },
  { name: 'Keppel', x: -1700, z: 1650, tier: 2, r: 1.6 },
  { name: 'Nicoll', x: 1230, z: -1760, tier: 2, r: 1 },
  { name: 'Orchard', x: -2300, z: -2450, tier: 3, r: 1.3 },
  { name: 'Little India', x: 0, z: -2750, tier: 3, r: 1.3 },
  { name: 'Kampong Glam', x: 800, z: -2180, tier: 3 },
  { name: 'Tiong Bahru', x: -2650, z: -100, tier: 3, r: 1.3 },
  { name: 'Kallang', x: 1800, z: -3000, tier: 3, r: 1.5 },
  { name: 'Tanjong Rhu', x: 2700, z: -1900, tier: 3 },
  { name: 'Bukit Merah', x: -3500, z: 600, tier: 3, r: 1.5 },
  { name: 'HarbourFront', x: -3400, z: 1900, tier: 3 },
  { name: 'Sentosa', x: -2600, z: 3650, tier: 3, r: 2 },
  { name: 'Tanglin', x: -3900, z: -2800, tier: 3, r: 1.5 },
  { name: 'Novena', x: -1950, z: -4600, tier: 3, r: 1.5 },
  { name: 'Geylang', x: 4100, z: -3900, tier: 3, r: 1.5 },
  { name: 'Marine Parade', x: 5000, z: -2100, tier: 3, r: 1.5 },
  { name: 'Newton', x: -1650, z: -3000, tier: 3 },
];

export function districtAt(x: number, z: number): District | null {
  let best: District | null = null, bd = 1500;
  for (const d of DISTRICTS) {
    const v = Math.hypot(d.x - x, d.z - z) / (d.r ?? 1);
    if (v < bd) { bd = v; best = d; }
  }
  return best;
}

export const WATERS: { name: string; x: number; z: number; a: number; big?: boolean }[] = [
  { name: 'Marina Bay', x: 380, z: -230, a: 0, big: true },
  { name: 'Singapore River', x: -1500, z: -760, a: -28 },
  { name: 'Singapore River', x: -640, z: -560, a: 35 },
  { name: 'Marina Channel', x: 1560, z: -300, a: 50 },
  { name: 'Kallang Basin', x: 1500, z: -2300, a: 0 },
  { name: 'Singapore Strait', x: 900, z: 3300, a: 0, big: true },
  { name: 'Keppel Harbour', x: -1300, z: 2600, a: 25 },
];

export const DISTRICT_IDS: Record<string, string> = {
  'marina-bay': 'Marina Bay', 'gardens-by-the-bay': 'Gardens by the Bay', cbd: 'CBD', 'singapore-river': 'Singapore River',
  'civic-district': 'Civic District', chinatown: 'Chinatown', 'tanjong-pagar': 'Tanjong Pagar', bugis: 'Bugis',
};

type Note = [id: string, name: string, x: number, z: number, tier: number, year: number, note: string];
export const LANDMARKS: Note[] = [
  ['marina-bay-sands', 'Marina Bay Sands', 854, -76, 1, 2010, 'Three hotel towers carry a ship-shaped sky park 200 metres above the bay.'],
  ['supertrees', 'Supertree Grove', 1217, 117, 1, 2012, 'Steel trees up to 50 metres tall, dressed in climbing plants and lit up after dark.'],
  ['esplanade', 'Esplanade', 296, -743, 1, 2002, 'The spiky domes of the performing arts centre on the bay. Locals call them the durians.'],
  ['flower-dome', 'Flower Dome', 1295, -166, 1, 2012, 'A vast cooled glasshouse of Mediterranean and semi-arid planting.'],
  ['cloud-forest', 'Cloud Forest', 1450, -93, 1, 2012, 'A misty indoor mountain with a waterfall and walkways in the air.'],
  ['artscience-museum', 'ArtScience Museum', 687, -342, 2, 2011, 'Ten petals gather rainwater into the pool at the museum’s heart.'],
  ['helix-bridge', 'Helix Bridge', 848, -492, 2, 2010, 'A double spiral of steel carrying walkers across the mouth of the bay.'],
  ['singapore-flyer', 'Singapore Flyer', 1127, -709, 2, 2008, 'Observation wheel, 165 metres from the ground to the top capsule.'],
  ['merlion', 'Merlion Park', 167, -418, 2, 1972, 'Waterfront lookout with the classic view across to Marina Bay Sands.'],
  ['fullerton', 'The Fullerton Hotel', 6, -356, 2, 1928, 'Colonnaded former General Post Office at the river mouth.'],
  ['national-gallery', 'National Gallery', -164, -805, 2, 2015, 'The old Supreme Court and City Hall, joined under one canopy for Southeast Asian art.'],
  ['st-andrews-cathedral', "St Andrew's Cathedral", -84, -1031, 2, 1862, 'Whitewashed Gothic cathedral set in its own lawn.'],
  ['lau-pa-sat', 'Lau Pa Sat', -280, 263, 2, 1894, 'Cast-iron Victorian market hall. Satay stalls take over the street each evening.'],
  ['buddha-tooth-relic-temple', 'Buddha Tooth Relic Temple', -976, 168, 2, 2007, 'Tang-style temple and museum on South Bridge Road.'],
  ['guoco-tower', 'Guoco Tower', -814, 659, 2, 2016, 'Tanjong Pagar’s tall tower, rising straight out of the MRT station.'],
  ['uob-plaza', 'UOB Plaza', -249, -263, 2, 1995, 'Octagonal twin towers by the Singapore River.'],
  ['one-raffles-place', 'One Raffles Place', -238, -151, 2, 1986, 'Slender landmark of the financial district.'],
  ['republic-plaza', 'Republic Plaza', -232, 0, 2, 1996, 'Granite tower that turns from square to octagon as it climbs.'],
  ['capitaspring', 'CapitaSpring', -326, -96, 2, 2021, 'A tower with an open-air garden tucked halfway up.'],
  ['marina-bay-financial-centre', 'Marina Bay Financial Centre', 157, 385, 2, 2010, 'Cluster of glass towers on the bay’s southern shore.'],
  ['anderson-bridge', 'Anderson Bridge', 1, -473, 3, 1910, 'Steel truss bridge, now left to people on foot.'],
  ['cavenagh-bridge', 'Cavenagh Bridge', -72, -395, 3, 1869, 'The oldest surviving bridge over the river, shipped out from Glasgow.'],
  ['supreme-court', 'Supreme Court', -258, -818, 3, 2005, 'Marble courthouse crowned by a hovering disc.'],
  ['maxwell-food-centre', 'Maxwell Food Centre', -921, 291, 3, 0, 'A long-standing market site and one of the busiest hawker centres downtown.'],
  ['chinatown-complex', 'Chinatown Complex', -1090, 78, 3, 1983, 'Market and hawker centre with hundreds of stalls under one roof.'],
  ['victoria-theatre', 'Victoria Theatre', -157, -591, 3, 1909, 'Twin halls and a clock tower facing Empress Place.'],
  ['asian-civilisations-museum', 'Asian Civilisations Museum', -178, -488, 3, 1867, 'Riverside museum in the Empress Place Building.'],
  ['jubilee-bridge', 'Jubilee Bridge', 151, -550, 3, 2015, 'Gentle footbridge curving from the Esplanade to the river mouth.'],
  ['elgin-bridge', 'Elgin Bridge', -410, -670, 3, 1929, 'Iron lamps and lion roundels between North and South Bridge Road.'],
  ['marina-barrage', 'Marina Barrage', 2172, 176, 3, 2008, 'The dam that turned the bay into a reservoir. Its grass roof is kite country.'],
  ['raffles-hotel', 'Raffles Hotel', 139, -1323, 3, 1899, 'Grand colonial hotel with shaded courtyards.'],
  ['sri-mariamman-temple', 'Sri Mariamman Temple', -868, 34, 3, 1827, 'Singapore’s oldest Hindu temple, with an ornate gateway tower.'],
  ['thian-hock-keng', 'Thian Hock Keng Temple', -614, 218, 3, 1842, 'Hokkien temple built when Telok Ayer Street still met the sea.'],
  ['tanjong-pagar-station', 'Tanjong Pagar Railway Station', -1600, 1109, 3, 1932, 'Art deco terminus of the old railway to Malaya.'],
  ['old-hill-street-police-station', 'Old Hill Street Police Station', -553, -860, 3, 1934, 'Hundreds of shutters in every colour along Hill Street.'],
  ['chijmes', 'CHIJMES', -125, -1346, 3, 1904, 'Gothic chapel and lawns inside a former convent.'],
  ['pinnacle-duxton', 'The Pinnacle@Duxton', -1290, 681, 3, 2009, 'Seven public housing blocks linked by sky gardens.'],
  ['parkroyal-pickering', 'PARKROYAL Pickering', -749, -293, 3, 2013, 'Terraced sky gardens spilling over Hong Lim Park.'],
];

/** Stroll-worthy spots used when no other module supplies errands. */
type Spot = [id: string, name: string, x: number, z: number, icon: string, note: string];
export const SPOTS: Spot[] = [
  ['padang', 'The Padang', 20, -800, 'park', 'The city’s old playing field, fronted by the civic buildings.'],
  ['fort-canning-park', 'Fort Canning Park', -860, -1260, 'park', 'Hilltop park of old gates, gardens and shaded trails.'],
  ['empress-lawn', 'Empress Place', -110, -520, 'walk', 'Open lawns between the Fullerton and the civic quarter.'],
  ['boat-quay-walk', 'Boat Quay promenade', -330, -420, 'walk', 'A curve of riverside shophouses facing the towers.'],
  ['clarke-quay-walk', 'Clarke Quay riverside', -880, -860, 'walk', 'Painted warehouses under umbrella canopies.'],
  ['robertson-quay-walk', 'Robertson Quay', -1720, -860, 'walk', 'The calmer upper reach of the river, good for an evening wander.'],
  ['ann-siang', 'Ann Siang Hill', -890, 160, 'walk', 'Pastel shophouses climbing a quiet knoll in Chinatown.'],
  ['pagoda-street', 'Pagoda Street', -960, -60, 'walk', 'Pedestrian market street through the heart of Chinatown.'],
  ['duxton-plain', 'Duxton Plain Park', -1260, 560, 'park', 'A ribbon of green threading between the Duxton blocks.'],
  ['hong-lim-park', 'Hong Lim Park', -720, -420, 'park', 'Leafy green in front of the old police station.'],
  ['amoy-street-food', 'Amoy Street Food Centre', -700, 420, 'food', 'Two floors of office-lunch favourites in Telok Ayer.'],
  ['hong-lim-food', 'Hong Lim Market & Food Centre', -830, -250, 'food', 'Old-school stalls above a morning market.'],
  ['promontory', 'The Promontory', 250, 60, 'walk', 'Open lawns jutting into the bay. Bring a picnic mat.'],
  ['event-plaza', 'Event Plaza', 600, -140, 'walk', 'Front-row waterfront for the evening light show.'],
  ['dragonfly-lake', 'Dragonfly Lake', 960, 330, 'park', 'Boardwalks along the western edge of the Gardens.'],
  ['war-memorial-park', 'War Memorial Park', 180, -1130, 'park', 'Shaded park between the civic quarter and Marina Centre.'],
  ['pearls-hill-park', "Pearl's Hill City Park", -1570, -330, 'park', 'A quiet wooded hill above Outram.'],
  ['marina-bay-cruise', 'Marina South foreshore', 1250, 1250, 'walk', 'Wide open roads and sea breeze at the southern tip.'],
];
