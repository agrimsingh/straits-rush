# Baked road texture

One shared asphalt and worn-paint finish for every road surface on the race routes. `?roadtex=0` turns it off. Tracks listed in `ROADTEX_OFF` in `roadtex.system.ts` behave the same way, and `?roadtex=1` forces it on there. Without the asset the original surfaces stay.

- `bake.mjs` packs scanned aggregate, broad soft tone, lane structure and paint wear into `tracks/roadtex/roadtex-r4.jpg`. The lane layer holds eight lanes over 256 m: two faint, wandering wheel paths whose strength changes from stretch to stretch, paving seams, oil drips and repairs, normalised so mean albedo stays where the host had it. Repairs keep clear of the slots where manhole covers go.
- `glsl.ts` reads that texture twice per pixel. Each patch of road reads its own window of the grain, and grit gains contrast with distance. Paint albedo is solved on the CPU as a multiple of the asphalt beneath it, separately for white, yellow and red and for day and night. Paint is slightly translucent, carries the grit and wears where tyres cross it and on the odd older marking and on hatching. By day, white paint keeps more contrast in shade and coloured paint gives up some grey sheen. Off the lanes, the circuit keeps one broad band along the racing line. High quality and up add a second, turned read of the grain.
- `patches.ts` lists the GLSL substitutions for the kit road (plain and chase finish), `street/`, `decks/` paint, kit decals and overlays, and the lookdev stretches: raffles, esplanade, causeway, hokien, merchant, robinson, the Chinatown stretch, southbridge and meadows.
- `index.ts` wraps those materials' compile hooks from outside, after every other layer, so no host file is edited and the anchors other layers search for stay intact. On the kit road the texture replaces both tarmac scans and frees a sampler.

To adopt it in a new road shader, give the material a name and add a `Host` entry to `patches.ts`: call `rtBegin(p, dx, dy, night)` once, multiply the base albedo by `rtTarOf(base)` and, inside lanes, by `rtLanes(offset, width, lane, 1.0)`, and draw paint as `mix(alb, rtInk(colour), mask * rtCover(load))`, where `load` is traffic crossing the paint. `KIT_LOOK` and the `Look` fields of a host tune grain, its gain in the distance, lane strength, broad tone and paint per road.

Sources are listed in `attribution/tracks-roadtex.md`.
