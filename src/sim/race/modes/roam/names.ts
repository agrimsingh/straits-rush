// Wording for generated city content.

const KNOWN: Record<string, string> = { cbd: 'CBD' };
const SMALL = new Set(['by', 'the', 'of', 'and']);
export const districtName = (id: string) => KNOWN[id] ?? id.split(/[-_ ]+/).map((w, i) => (i && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

/** Street name without its suffix, for titles. */
export function shortRoad(name: string): string {
  const s = name.replace(/\s+(Road|Street|Avenue|Drive|Boulevard|Way|Lane|Link|Place|Highway|Crescent|Quay|Bridge|Walk|Close|Terrace|Circus|Square)$/i, '');
  return s.length >= 4 ? s : name;
}

interface Flavour { cargo: string[]; bits: string[] }
const FLAVOUR: Record<string, Flavour> = {
  'marina-bay': { cargo: ['Concert Tickets', 'Satay', 'Race Passes'], bits: ['Confetti', 'Glow Sticks'] },
  'gardens-by-the-bay': { cargo: ['Seedlings', 'Orchids', 'Fertiliser'], bits: ['Petals', 'Seed Packets'] },
  cbd: { cargo: ['Kopi', 'Contracts', 'Lunch Orders'], bits: ['Business Cards', 'Receipts'] },
  'singapore-river': { cargo: ['Spice Sacks', 'Ferry Tickets', 'Ice Kacang'], bits: ['Streamers', 'Kites'] },
  'civic-district': { cargo: ['Programmes', 'Sheet Music', 'Paintings'], bits: ['Leaflets', 'Flyers'] },
  chinatown: { cargo: ['Mooncakes', 'Dim Sum', 'Tea Leaves'], bits: ['Lanterns', 'Red Packets'] },
  'tanjong-pagar': { cargo: ['Kaya Jars', 'Supper Orders', 'Vinyl Records'], bits: ['Menus', 'Takeaway Bags'] },
  outram: { cargo: ['First Aid Kits', 'Fresh Flowers', 'Newspapers'], bits: ['Balloons', 'Parcels'] },
  bugis: { cargo: ['Fabric Rolls', 'Perfume', 'Phone Cases'], bits: ['Scarves', 'Trinkets'] },
  orchard: { cargo: ['Shopping Bags', 'Durian Puffs', 'Gift Boxes'], bits: ['Ribbons', 'Coupons'] },
};
const PLAIN: Flavour = { cargo: ['Kopi', 'Tiffin Tins', 'Fresh Bread', 'Newspapers'], bits: ['Parcels', 'Flyers', 'Balloons'] };
export const flavour = (d: string): Flavour => FLAVOUR[d] ?? PLAIN;

export const singular = (s: string) => s.replace(/rves$/, 'rf').replace(/ies$/, 'y').replace(/(ch|x|ss)es$/, '$1').replace(/([^s])s$/, '$1');
