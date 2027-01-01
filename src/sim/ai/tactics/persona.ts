import { forkRng } from '../../race/rng';
import { CHARACTERS } from '../../race/roster';
import type { Race } from '../../race/types';
import type { Persona } from '../types';
import { TACTICS_TUNING as T, clamp } from './tuning';

/** Archetype name for a roster character; unknown characters are balanced. */
export function archetypeOf(character: string): string {
  const c = CHARACTERS.find((q) => q.id === character);
  const a = c?.archetype?.toLowerCase() ?? 'balanced';
  return T.persona.archetypes[a] ? a : 'balanced';
}

export function personaFor(race: Race, racer: number): Persona {
  const rng = forkRng(race.seed, 'persona', racer);
  const [aggression, risk, flair, greed, patience] = T.persona.archetypes[archetypeOf(race.racers[racer]?.entrant.character ?? '')];
  const j = (v: number) => clamp(v + rng.range(-T.persona.jitter, T.persona.jitter), 0, 1);
  // Spread sides across the grid so neighbouring starters prefer different lanes.
  const side = (racer + (race.seed & 1)) % 2 ? -1 : 1;
  return { aggression: j(aggression), risk: j(risk), flair: j(flair), greed: j(greed), patience: j(patience), bias: side * rng.range(0.1, T.persona.bias) };
}
