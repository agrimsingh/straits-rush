/**
 * `*.world.ts` ids races never read. Track compilation takes only warnings from buildings, and race
 * tracks ignore every world collider without `inRaces`, which none of these has.
 * tools/phone/load/sim-proof.sh checks that driving on all five tracks stays bit-identical.
 * The phone build reads this table to leave the modules out of the startup code.
 */
export const RACE_SKIPS: Readonly<Record<string, string>> = {
  'landmarks': 'world/landmarks/_kit/landmarks.world.ts',
  'buildings': 'world/buildings/buildings.world.ts',
  'transit': 'world/transit/transit.world.ts',
  'interiors': 'world/interiors/venues/maxwell/site.world.ts',
  'interiors:national-gallery': 'world/interiors/venues/national-gallery/site.world.ts',
  'vegetation': 'world/vegetation/vegetation.world.ts',
};
