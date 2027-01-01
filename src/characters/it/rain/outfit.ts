/** Who carries or wears what in the rain. Node-safe. */
import { choose, pick, rnd, type Mood } from '../pedfit/scenes';
import type { CarryName, RainActName } from './acts';
import type { Canopy, Wear } from './gear';

export type Kind = 'umb' | 'coat' | 'bare';
export interface Outfit {
  kind: Kind; canopy: Canopy; tint: number; alt: number; pattern: number; size: number;
  wear: Wear; coat: number; gloss: number;
  armR?: CarryName; armL?: CarryName; bag?: 'bag' | 'takeaway' | 'kraft'; bagTint: number;
  lean: number; fwd: number; furled: boolean; seed: number;
}

/** Most umbrellas on a wet street are dark. */
const DARK = [0x1d1f23, 0x1d1f23, 0x22252b, 0x26304a, 0x2a3550, 0x3a3d42, 0x1f2a26];
const BRIGHT = [0x8a3438, 0x3a5680, 0x446a52, 0xa88e48, 0x5c4e72, 0x406c72, 0x9c6476, 0xa06640, 0x607c9c, 0x6a303c];
const PALE = [0xb4b0a8, 0xa4b0b8, 0xc0a4ac, 0xb4a490, 0x98ac9e];
const TEAM = [0x96343a, 0xae6c38, 0x347470, 0x30427a, 0x305e4a, 0xa8a8a4];
const PONCHO = [0x9aa2a8, 0x9aa2a8, 0x9aa2a8, 0x8c98a2, 0x8c98a2, 0xa89048, 0xa89048, 0x4e6a8e, 0x4e6a8e, 0x8a4c4e, 0x5e7e66, 0x3a4048, 0x2c3444, 0x2c3444];
const JACKET = [0x2c3440, 0x3a4a5c, 0x4a5a48, 0x80403a, 0x365a76, 0x6a6e72, 0xa08440, 0x26282c, 0x446a6a, 0x2c3440];
const BAGS = [0x2a2b2d, 0x3c3f44, 0x2f3848, 0x6a5440, 0x7a3b38];
const CARRIERS = [0xc8c6c0, 0xb04a40, 0x4a6a9a, 0xc8b478];

export interface Mix { /** Share in rainwear, and caught without anything. */ coat: number; bare: number; bright: number }

export function outfit(key: number, mood: Mood | 'race', canWear: boolean, mix: Mix, senior = false, female = false): Outfit {
  const u = (k: number) => rnd(key, 500 + k), race = mood === 'race', office = mood === 'office';
  const coat = canWear ? mix.coat * (office ? 0.5 : race ? 1 : mood === 'sight' ? 1.1 : 1) * (senior ? 0.6 : 1) : 0;
  const bare = senior || race ? 0 : mix.bare;
  const r = u(1), kind: Kind = r < coat ? 'coat' : r < coat + bare ? 'bare' : 'umb';
  const canopy = choose<Canopy>(u(2), race ? [['stick', 4], ['compact', 5], ['golf', 0.5]] : [['stick', 4], ['compact', 5], ['golf', office ? 0.6 : 0.3]]);
  const bright = mix.bright * (office ? 0.6 : 1) * (female ? 1.3 : 0.8);
  const pal = u(3) < bright ? (race && u(4) < 0.5 ? TEAM : u(4) < 0.25 ? PALE : BRIGHT) : DARK;
  const tint = pick(u(5), pal);
  const pattern = canopy === 'golf' ? 0 : choose(u(6), [[0, pal === DARK ? 16 : 10], [1, 1], [2, female ? 1.5 : 0.2], [3, 0.6]]);
  const wear: Wear = u(7) < (race ? 0.65 : office ? 0.15 : mood === 'sight' ? 0.5 : 0.35) ? 'poncho' : 'jacket';
  const o: Outfit = {
    kind, canopy, tint, alt: canopy === 'golf' ? (race && u(8) < 0.5 ? 0xb4b6b4 : tint) : pal === DARK ? 0x6a6e74 : 0xb8b6b0, pattern, size: 0.94 + 0.12 * u(10),
    wear, coat: pick(u(11), wear === 'poncho' ? PONCHO : JACKET), gloss: wear === 'poncho' ? 0.8 : 0.4,
    bagTint: pick(u(12), BAGS),
    lean: -0.04 + 0.1 * u(15), fwd: 0.04 + 0.14 * u(16), furled: u(17) < 0.5, seed: u(18),
  };
  if (kind === 'umb') {
    o.armR = u(19) < 0.3 ? 'umbHigh' : 'umb';
    o.armL = choose<CarryName | undefined>(u(20), [[undefined, 4], ['pocket', 2], ['across', 1.2], ['strap', 1], ['hang', office ? 2.5 : 1.5], ['umbL', 0.8]]);
    if (o.armL === 'umbL') o.armR = 'umb';
    if (o.armL === 'hang') { o.bag = u(21) < (office ? 0.5 : 0.3) ? 'takeaway' : 'bag'; if (o.bag === 'takeaway') o.bagTint = pick(u(12), CARRIERS); }
  } else if (kind === 'coat') {
    if (u(19) < 0.25) o.armR = 'hood';
  }
  return o;
}

type Acts = readonly (readonly [RainActName | DryAct, number])[];
/** Acts of the dry layer that suit waiting under cover. */
export type DryAct = 'phone' | 'call' | 'chat' | 'chat2' | 'listen' | 'listen2' | 'gaze' | 'gazeFold' | 'coffee' | 'takeawayPhone' | 'showPhone' | 'seePhone';

const SHELTER: Acts = [['waitFold', 3], ['waitHug', 1.5], ['waitSky', 2.5], ['waitPalm', 2], ['waitPockets', 2], ['waitPeer', 2], ['phone', 4], ['call', 1.5]];
const SHELTER_FURLED: Acts = [['waitFurled', 3], ['waitFurledPhone', 2]];
const OPEN: Record<Kind, Acts> = {
  umb: [['umbWait', 3], ['umbBoth', 2], ['umbPhone', 3], ['umbBag', 1.2], ['umbFilm', 0.6]],
  coat: [['coatWait', 3], ['coatFold', 2], ['coatFilm', 1]],
  bare: [['caughtHug', 1]],
};
/** What someone standing alone does. */
export function alone(key: number, o: Outfit, dry: boolean, view = false): RainActName | DryAct {
  const u = rnd(key, 601);
  if (dry) return o.kind === 'coat' ? choose(u, OPEN.coat) : choose(u, o.furled && o.kind === 'umb' ? SHELTER_FURLED : SHELTER);
  if (view && o.kind !== 'bare' && rnd(key, 602) < 0.5) return o.kind === 'umb' ? 'umbFilm' : 'coatFilm';
  return choose(u, OPEN[o.kind]);
}

/** What two people standing together do. */
export function together(key: number, a: Outfit, b: Outfit, dry: boolean): [RainActName | DryAct, RainActName | DryAct] {
  const u = rnd(key, 603);
  if (dry && a.kind !== 'coat' && b.kind !== 'coat') {
    if (u < 0.2) return ['showPhone', 'seePhone'];
    return [choose(rnd(key, 604), [['chat', 1], ['chat2', 1]] as Acts), choose(rnd(key, 605), [['listen', 1], ['listen2', 1], ['waitFold', 1], ['waitFurled', 1]] as Acts)];
  }
  const one = (o: Outfit, k: number): RainActName | DryAct => (o.kind === 'umb' && !dry ? (rnd(key, k) < 0.75 ? 'umbChat' : 'umbWait') : o.kind === 'coat' ? (rnd(key, k) < 0.6 ? 'coatChat' : 'coatFold') : alone(key + k, o, dry));
  return [one(a, 606), one(b, 607)];
}

/** A spectator's calm and excited acts. */
export function fanActs(key: number, o: Outfit, film: boolean): [RainActName, RainActName] {
  const u = rnd(key, 611), v = rnd(key, 612);
  if (o.kind === 'umb') {
    const calm: RainActName = film ? 'fanUmbFilm' : u < 0.55 ? 'fanUmb' : 'fanUmb2';
    return [calm, film ? calm : v < 0.4 ? 'fanUmbWave' : 'fanUmbFist'];
  }
  const calm = film ? (u < 0.6 ? 'fanFilm' : 'fanFilm2') : choose<RainActName>(u, [['fanWatch', 3], ['fanWatch2', 2], ['fanWatch5', 2], ['fanWatch7', 1.5], ['coatFold', 1.5]]);
  return [calm, film ? calm : choose<RainActName>(v, [['fanClap', 5], ['fanBob', 2], ['fanFist', 1.5], ['fanWave', 1.5], ['fanUrge', 0.7]])];
}
