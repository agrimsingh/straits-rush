# Fitted daytime pedestrians

The fitted daytime pedestrians (`tools/characters/it/pedfit/`, `tools/characters/it/pedfit2/`, `tools/characters/it/pedfit3/`, `src/characters/it/pedfit/`) use AI-generated turnaround sheets of 67 invented adults, made from text-only prompts. Ten of the sheets are shared with the promenade visitors. The textures are de-lit and projected onto meshes fitted for this game, which move with the game's own rig and animation. Each sheet's prompt is recorded with its source, and the baker skips sheets without one.

The ground heights and obstacles that keep their feet on the drawn ground (`tools/characters/it/footing/`) are measured from the game's own geometry and use no outside material.
