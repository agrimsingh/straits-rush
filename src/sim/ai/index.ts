import type { Course } from '../race/course';
import type { KartState, Tuning } from '../race/kart';
import type { Race, Racer } from '../race/types';
import { createDriver } from './driver';
import { makeHandling, nativeOf, type NativeHandling } from './handling';
import { makeNav, navDataFor, type BakedNav } from './nav';
import { assignSkills, tierSkill } from './skill';
import { createTactics, personaFor } from './tactics';
import { DEFAULT_HANDLERS, controlsFor, type Controls, type ModeHandlers } from './traversal';
import type { AiFactory, AiNav, AiTeam, Persona, TacticsTeam } from './types';

export * from './types';
export { makeNav, navDataFor, bakeNav, type BakedNav, type Corner, type NavData, type NavRoute } from './nav';
export { assignSkills, pacedProfile, skillProfile, tierSkill, ROLES, TIER_BANDS } from './skill';
export { makeHandling } from './handling';
export type { ModeHandler, ModeHandlers, TraversalCtx } from './traversal';
export type { Driver, DriverStats } from './driver';

/** Bake or fetch navigation data for a course at one speed class. */
export function navFor(course: Course, t: Tuning, topSpeed: number, scale = topSpeed / t.speed.topSpeed, sample?: KartState, ctl?: Controls, native?: NativeHandling): BakedNav {
  return makeNav(course, navDataFor(course, makeHandling(t, topSpeed, scale, sample, native)), ctl?.moves);
}

export const navOf = (race: Race, ctl = controlsFor(race)): BakedNav =>
  navFor(race.course, race.session.t, race.topSpeed, race.topSpeed / race.session.t.speed.topSpeed, race.racers[0]?.kart, ctl, nativeOf(race.sim));

export interface DriveOptions {
  tactics?: (race: Race, nav: AiNav) => TacticsTeam;
  persona?: (race: Race, racer: number) => Persona;
  /** Replace or add control for traversal modes. */
  modes?: ModeHandlers;
  /** Scale on per-racer line spread. */
  spread?: number;
  /** Force detection of rail, wall ride and water handling on or off. */
  traversalMoves?: boolean;
}

/** The AI team with replaceable tactics and traversal handlers. */
export function makeAiFactory(o: DriveOptions = {}): AiFactory {
  const handlers = o.modes ? { ...DEFAULT_HANDLERS, ...o.modes } : DEFAULT_HANDLERS;
  return (race: Race): AiTeam => {
    // Skills handed in without a role keep the plain skill curve.
    const drawn = race.racers.map((r) => r.entrant.skill === undefined || r.entrant.role !== undefined);
    assignSkills(race.racers.map((r) => r.entrant), race.tier, race.seed);
    const ctl = controlsFor(race, o.traversalMoves);
    const nav = navOf(race, ctl);
    const tactics = (o.tactics ?? createTactics)(race, nav);
    return {
      update: (r) => tactics.update(r),
      driver(r: Race, me: Racer) {
        const persona = (o.persona ?? personaFor)(r, me.id);
        return createDriver(r, me, nav, tactics, persona, me.entrant.skill ?? tierSkill(r.tier), handlers, o.spread ?? 1, ctl, drawn[me.id]);
      },
    };
  };
}

export const createAiTeam: AiFactory = makeAiFactory();
