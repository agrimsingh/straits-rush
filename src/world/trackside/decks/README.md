# Decks and event circuits

Finishes the tarmac on the main route that the rebuilt street (`../street`) leaves bare: authored decks, flyovers and off-street stretches. On by default with the street; `?decks=0` turns it off. Collision and simulation are untouched.

- `styles.ts` defines three finishes. **Bridge**: lanes that stretch with the deck, edge lines close beside a continuous grate or flush channel, and expansion joints. **Circuit**: white limit lines, a painted edge strip that opens into run-off outside bends, low kerbs and sealed joints. **Road**: lanes with flush striped kerb stones. Known decks get their own drain, joint and legend.
- `layout.ts` finds the stretches, fits lanes, places joints, legends, run-off and kerbs, and writes them into the free rows of the street layout texture.
- `shader.ts` draws over the kit's tarmac inside the street-patched road shader, keeping its rubber, seams and baked light. Medium uses a lean path with one extra texture fetch. High and up ease transitions and add scuffs and shading relief.
- `bake.ts` writes wheel ruts and contact shade into the kit's rubber and occlusion maps.
- `relief.ts` models joints, studs, grates and kerbs as near-flush geometry in the kit's LOD cells. The painted version stands in at a distance.

Paint and relief stay clear of ramps, pads, rails, pickups and cut arrows. Run-off that the track painted, as decals or as lit paint in the feature batch, is kept and the limit line follows its edge. Paved, steel and timber surfaces and the garden and heritage themes are left alone.

## Authored stretches

`styles.ts` lists spans left to their integrators. Elsewhere a `decal` cut through the middle of a deck returns the kit surface and removes the relief; a cut at one edge removes that edge.
