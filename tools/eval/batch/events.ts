/** Maps contract events and likely custom spellings onto one set of names. */

export interface Ev {
  type: string;
  kart: number;
  raw: any;
}

const ALIASES: Record<string, string> = {
  stuck: 'stuck', kartstuck: 'stuck',
  fall: 'fall', fell: 'fall', fallout: 'fall', outofbounds: 'fall', offworld: 'fall',
  respawn: 'respawn', respawned: 'respawn', recover: 'respawn', recoverstart: 'respawn', recovery: 'respawn',
  wallhit: 'wallHit', wall: 'wallHit', wallbump: 'wallHit', wallcollision: 'wallHit', crash: 'wallHit',
  bump: 'bump', kartbump: 'bump',
  hit: 'hit', itemhit: 'hit', knocked: 'hit',
  blocked: 'blocked', itemblocked: 'blocked',
  hazard: 'hazard',
  itemget: 'itemGet', itemgot: 'itemGet', itemgranted: 'itemGet', granted: 'itemGet', itempickup: 'itemGet', itemreceived: 'itemGet',
  itemuse: 'itemUse', itemused: 'itemUse', itemfire: 'itemUse', itemfired: 'itemUse', used: 'itemUse',
  overtake: 'overtake', overtook: 'overtake',
  shortcut: 'shortcut', shortcutenter: 'shortcut',
  shortcutexit: 'shortcutExit',
  lap: 'lap', finish: 'finish', finished: 'finish', eliminated: 'eliminated',
};

const cache = new Map<string, string | null>();
export function canonical(type: string): string | null {
  let c = cache.get(type);
  if (c !== undefined) return c;
  const norm = type.toLowerCase().replace(/[^a-z]/g, '');
  c = Object.prototype.hasOwnProperty.call(ALIASES, norm) ? ALIASES[norm] : null;
  // 'item:roll', 'race:overtake' style namespaces.
  if (!c && /[:./]/.test(type)) {
    const tail = type.split(/[:./]/).pop()!.toLowerCase().replace(/[^a-z]/g, '');
    if (Object.prototype.hasOwnProperty.call(ALIASES, tail)) c = ALIASES[tail];
  }
  cache.set(type, c);
  return c;
}

const firstNum = (...v: any[]) => { for (const x of v) if (typeof x === 'number' && Number.isFinite(x)) return x; return -1; };
export const kartOf = (e: any) => firstNum(e.kart, e.racer, e.kartId, e.racerId, e.victim);
export const byOf = (e: any): number | null => {
  const b = firstNum(e.by, e.attacker, e.byKart, e.owner, e.racer !== undefined && e.kart === undefined ? e.target : undefined);
  return b >= 0 ? b : null;
};
export const itemOf = (e: any): string => {
  const v = e.item ?? e.itemId ?? e.id ?? e.source;
  return typeof v === 'string' ? v : v && typeof v.id === 'string' ? v.id : 'unknown';
};
export const posOf = (e: any): { x: number; z: number } | null => (e.pos && Number.isFinite(e.pos.x) && Number.isFinite(e.pos.z) ? e.pos : null);

/** Do two item ids plausibly name the same thing, e.g. 'spark_x3' and 'spark_bolt'? */
export function sameFamily(a: string, b: string): boolean {
  if (a === b) return true;
  const strip = (s: string) => s.toLowerCase().replace(/^item[:._-]/, '').replace(/[_-]?x\d+$|[_-]?(triple|\d)$|^(triple|multi)[_-]/, '');
  const x = strip(a), y = strip(b);
  if (x === y) return true;
  if (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x))) return true;
  // 'kite_x3' and 'homing_kite'.
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 3 && (x !== a.toLowerCase() || y !== b.toLowerCase()) && long.split(/[_\-. ]/).includes(short);
}
