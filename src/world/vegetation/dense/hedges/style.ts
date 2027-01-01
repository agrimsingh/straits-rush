// Planting mixes for beds whose ids come from the rollout survey (`trials/rollout/<track>.json`).
export type Style = '' | 'red' | 'gold' | 'strap' | 'fern' | 'plain' | Garden;
/** Planting recorded in the garden survey of supertree-loop. */
export type Garden = 'lily' | 'crinum' | 'liriope' | 'dianella' | 'tufts' | 'reeds' | 'bromeliad' | 'dracaena' | 'understorey' | 'fernbed' | 'goldedge' | 'flowering' | 'blossom';

const SPECIES: Record<string, Garden> = { 'spider-lily': 'lily', crinum: 'crinum', liriope: 'liriope', ophiopogon: 'liriope', dianella: 'dianella', 'ornamental-grass': 'tufts', reeds: 'reeds', bromeliad: 'bromeliad', dracaena: 'dracaena' };
const WORDS: [RegExp, Garden][] = [
  [/song of india|dracaena/, 'dracaena'], [/bromeliad/, 'bromeliad'], [/liriope|ophiopogon/, 'liriope'], [/dianella/, 'dianella'], [/\breeds\b/, 'reeds'],
  [/loose clumps of strappy/, 'tufts'], [/spider lil/, 'lily'], [/crinum/, 'crinum'],
  [/understorey of ferns/, 'understorey'], [/ferns with clipped edging/, 'goldedge'], [/ferns and low leafy/, 'fernbed'],
  [/flowering shrubs with yellow/, 'flowering'], [/white flowers and burgundy/, 'blossom'],
];

/** Survey planting named by a bed's optional `species` or its `look`. */
function gardenOf(look: string, species?: string): Garden | null {
  if (typeof species === 'string' && Object.hasOwn(SPECIES, species)) return SPECIES[species];
  for (const [re, g] of WORDS) if (re.test(look)) return g;
  return null;
}

const IDS: Record<string, string> = {
  red: 'cs-v002 cs-v005 cs-v008 cs-v011 cs-v020 cs-v034 cs-v050 cs-v054 mn-v026 mn-v036 mn-v060 mn-v083 mn-v086 mn-v091 mn-v098 rr-v004 rr-v007 rr-v050 sg-v010 sg-v019 sg-v029 sg-v039 sg-v041 sg-v044 sg-v046 sg-v064 sg-v076 sg-v079 sg-v081 sg-v083 sg-v087 sg-v096 sg-v097 sg-v110 sg-v114 sg-v115 sg-v116 sg-v123',
  strap: 'cs-v009 cs-v038 cs-v072 sg-v007 sg-v012 sg-v022 sg-v024 sg-v025 sg-v043 sg-v056 sg-v067 sg-v077',
  gold: 'cs-v069 cs-v070',
  fern: 'st-v008 st-v010 st-v015 st-v017 st-v020 st-v021 st-v022 st-v023 st-v027 st-v029 st-v032 st-v034 st-v036 st-v044 st-v047 st-v049 st-v052 st-v054 st-v055 st-v057 st-v060 st-v061 st-v062 st-v071 st-v077 st-v080',
  plain: 'st-v025 st-v042 st-v043 st-v056 st-v066 st-v068 st-v074 st-v078 st-v079',
};
const BY_ID = new Map<string, Style>();
for (const [s, ids] of Object.entries(IDS)) for (const id of ids.split(' ')) BY_ID.set(id, s as Style);

/** The mix for a bed, from its optional `look` text or else its survey id. */
export function styleOf(form: string, id: string, look?: string, species?: string): Style {
  const g = form === 'clipped-hedge' || form === 'clipped-mounds' || form === 'grass' ? null : gardenOf((look ?? '').toLowerCase(), species);
  if (g) return g;
  if (!look) return BY_ID.get(/^[a-z]+-v\d+/.exec(id ?? '')?.[0] ?? '') ?? '';
  const l = look.toLowerCase(), red = /dark red|reddish/.test(l);
  if (form === 'clipped-hedge') return red && !l.includes('turning') ? 'red' : l.endsWith('yellow-green') ? 'gold' : '';
  if (form === 'loose-shrubs') return red ? 'red' : l.includes('strap') ? 'strap' : '';
  if (form === 'mixed-bed') return red ? 'red' : '';
  if (form === 'garden-bed') return l.includes('fern') ? 'fern' : /silver/.test(l) || (l.includes('variegated') && !l.includes('yellow')) ? 'plain' : '';
  return '';
}
