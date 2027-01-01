# Characters

All people are fictional. Their geometry, textures, rigs and animation were built for this game with the scripts in `tools/characters/`.

Some face, hair and clothing textures were AI-generated for invented adults and projected onto our own meshes.

The spectator trial (`tools/characters/trial/`) uses AI-generated photographs of 68 invented adults, de-lit and applied to relief meshes, rigs and animation built for this game.

The multi-angle spectators (`tools/characters/trial/bake2.py`, `src/characters/trial/r2/`) use AI-generated turnaround sheets of 140 invented adults (117 trackside and 23 paired grandstand figures), made from text-only prompts. Each sheet's prompt is recorded with its source, and the baker skips sheets without one.

The solid spectators (`tools/characters/cast/bake_volume.py`) are fitted to the same AI-generated turnaround views as the multi-angle spectators and reuse their textures.
