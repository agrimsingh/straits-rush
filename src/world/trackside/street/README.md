# Rebuilt street corridor

On by default (`?street=0` turns it off), this rebuilds the real street under the main route inside the existing collision width. Collision and simulation are untouched.

- `layout.ts` matches each stretch to the carriageways beside it and fits their lanes, kerbs and verges into the corridor. Lane counts, bus lanes, kerb paint, dividers, hatching, stop lines, crossings, arrows and yellow boxes come from the roads markings plan through `streetLayout()`.
- `detail/` adds road legends, bus and taxi bays, give-way marks, turn-pocket dividers, splits and markings read from photos of particular stretches (`detail/places.ts`). Its data shares the layout texture.
- `observed.ts` and `segments.ts` hold kerb, verge, railing and planting choices read from street photographs, per street and per stretch.
- `shader.ts` draws the cross-section flush inside the kit's scanned road shader, so it keeps the baked light and kart shadows. It skips the kit shading it replaces and needs the scanned route.
- `edges.ts` swaps solid barriers for one of eleven edge styles. Barriers stay in front of crowds, outside hard corners, beside ramps and hazards, and along water. Walls inside `walledSpans`, where marina-night mounts its debris fence and boards, also stay. Railings are reported in `edgeCover`, and a `furniture` mask keeps city railings from doubling them.

Up close, edges are modelled with jointed kerb stones, base plates, collars, balusters, barrier units and framed banners. `finish.ts` adds galvanised steel, enamelled steel and painted concrete to the kit's prop shader. Kick boards firm up the inside of corners, and planting beds stand behind the edge. High and up add denser balusters, fixings, recessed barrier panels and longer beds.

Race kerbs, painted runoff, braking marks, corner signs, the start grid, crowds and a limit line along the corridor edge are kept. Street paint is cleared around ramps, pads, rails, pickup rows and hazard warnings, divider hatching stops beside coin lines, and sponsor banners hang on railings that replaced boarded walls. Medians inside the corridor are painted or flush paved dividers. Planting stays behind the edge, with asphalt and kerb paint running up to it; footways stay within 1.2 m of the edge.

## Authored stretches

Railings live in the kit's LOD cells and the cross-section lives in the kit's road mesh, so `kit.cut()` on `solid`, `fence`, `sign`, `shade` and `road` removes them with the rest of the kit. A `decal` cut also hides the street paint and limit lines under it until the cut is undone, and a `solid` cut withdraws the planting and furniture mask behind the edges it removes. A span that suppresses `markings`, or both `barriers` and `signs`, keeps the kit surface and is left to whatever replaces it.

## Attribution

All geometry and markings are generated in code. Surfaces use the trackside kit's scans (`attribution/tracks.md`). Bus lanes, zigzags, arrows and boxes derive from the roads markings survey, which contains information from LTA DataMall geospatial datasets accessed on 2026-12-29 from LTA DataMall (Land Transport Authority), made available under the Singapore Open Data Licence version 1.0.
