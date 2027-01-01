// Open boundary along Banda Street and Maxwell Road on chinatown-sprint. Safe to import anywhere.
// `?it.maxwell-rails=0` restores the barred railing and the large chevron boards, `=dev` keeps both switchable.

export const FLAG = 'it.maxwell-rails';
export const LOOKS = ['mixed', 'rail'] as const;
export type Look = (typeof LOOKS)[number];

export const openOf = (flag: string | null): Look | 'dev' | null => (flag === '0' ? null : flag === 'dev' ? 'dev' : LOOKS.find((l) => l === flag) ?? LOOKS[0]);

/** Stretches where the barred railing stays: the real one beside the crossing past the junction island (kartaview-1880737401-f100). */
const KEPT: [number, number, number][] = [[1076, 1085, 1]];
/** Stretches where bollards already stand behind the kerb. */
const STOOD: [number, number, number][] = [[1157, 1167, 1]];
const within = (l: [number, number, number][], s: number, side: number) => l.some(([a, b, d]) => d === side && s >= a && s < b);

/** Whether the railing at s gives way. The end of Cross Street keeps its own. */
export const opens = (s: number, side: number) => s < 1700 && !within(KEPT, s, side);
export const stood = (s: number, side: number) => within(STOOD, s, side);

/** Banda Street past Kreta Ayer Square, where the Smith Street dressing keeps its crowd barriers and chevron boards. */
export const BANDA: [number, number] = [905, 975];
/** Where that dressing's barrier ends on the left. */
export const BANDA_LEFT = 922;
export const BANDA_BOARDS = [914, 970];
/** The outside of the sweep, where the kit's railing stood. */
export const SWEEP: [number, number, number] = [930, 1050, -1];
/** Low hedge along that kerb, ending where the streetscape's own hedge begins. */
export const HEDGE: [number, number] = [960, 1030];
/** Chevron boards of the kit that give way, and those near these positions that keep a smaller sign. */
export const BOARDS: [number, number] = [960, 1110];
export const SIGNS = [986, 1000, 1029, 1064, 1086];
