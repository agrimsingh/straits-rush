# Cue ids

`(L)` marks a loop. Missing cues are silent, so runtime and authors can land independently.

## vehicle (tools/audio/vehicle, assets veh/, 9 MB)
Engines in `engines`: quayside (first), breezeblock, channel-gt, tongkang, louvre, hauler.
- drive.tyre (L), drive.skid (L), drive.kerb (L), drive.grass (L), drive.dirt (L), drive.sand (L), drive.wind (L), drive.boostwind (L), drive.overrun, drive.shift
- drive.hop, drive.hopland, drive.takeoff, drive.land, drive.land.hard, drive.trick
- drift.start, drift.loop (L), drift.charge.1 (L), drift.charge.2 (L), drift.charge.3 (L), drift.tier.1, drift.tier.2, drift.tier.3
- boost.drift.1, boost.drift.2, boost.drift.3, boost.pad, boost.item, boost.trick, boost.launch, boost.draft, boost.small, boost.end, boost.loop (L)
- launch.stall, draft.start, draft.loop (L)
- hit.wall.light, hit.wall.heavy, hit.scrape (L), hit.bump.light, hit.bump.heavy, hit.knock, hit.spin (L)
- water.enter, water.land, water.hop, water.wake (L), water.idle (L), water.exit, water.skid (L)
- rail.on, rail.loop (L), rail.off, wallride.on, wallride.loop (L), wallride.off
- glide.open, glide.loop (L), glide.close
- rescue.horn, rescue.rotor (L), rescue.attach, rescue.release

## items and ui (tools/audio/items, assets item/, 7 MB)
- guli.get, guli.full, guli.lost
- pickup.get, pickup.double, pickup.roll (L), pickup.granted, pickup.shift
- <item>.use, <item>.loop (L), <item>.hit, plus <item>.bounce, <item>.warn, <item>.end, <item>.block, <item>.windup where relevant.
  Items: kopi_boost takraw_ball homing_kite durian_trap sky_toll showtime chope_lane guli_tin ice_kacang tow_line
  ice_kacang.burst, threat.warn, hit.light, hit.medium, hit.heavy, hit.severe, item.lost, item.poof
- race.count, race.go, race.lap, race.wrongway, race.overtake, race.overtaken, race.final
- ui.move, ui.select, ui.back, ui.tab, ui.toggle, ui.slider, ui.error, ui.start, ui.pause, ui.resume, ui.unlock, ui.count, ui.points

## ambience (tools/audio/ambience, assets amb/, 12 MB)
Prefix `amb.`, authors choose the rest. Required families: amb.cross.*, amb.mrt.*, amb.hawker.*, amb.traffic.*, amb.bird.*, amb.rain.*, amb.crowd.*, amb.water.*, amb.city.*, amb.nature.*.
Mobile emitters other teams may attach by cue: amb.mobile.car (L), amb.mobile.bus (L), amb.mobile.bike (L), amb.mobile.boat (L), amb.mobile.train (L), amb.mrt.chime, amb.mrt.doors, amb.mrt.gate, amb.cross.walk (L), amb.cross.wait (L), amb.crowd.cheer.

## optional extras
- `<item>.loop.<phase>` (L) overrides `<item>.loop` in one entity phase (fly, track, chase, lob, rest, windup, strike, fade).
- Driven by live city systems: amb.mrt.arrive, amb.mrt.depart, amb.mrt.doors.open, amb.mrt.doors.close, amb.mrt.platform (L), amb.mrt.escalator (L), amb.crowd.murmur (L), amb.crowd.night (L), amb.crowd.spectators (L), amb.crowd.avoid, amb.traffic.flow (L), amb.traffic.airbrake, amb.traffic.honk, amb.city.hall (L), amb.hawker.chatter (L).
- On foot: step.<surface>, step.indoor, step.default, step.land, ui.interact.
