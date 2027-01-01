# Shophouse interiors

These tools build `public/__cursor/assets/buildings/shophouse/rooms.jpg`, an 8 × 4 sheet of 30 rendered rooms, a cell of menu boards and a cell of shelf stock.

They borrow the Blender room renderer in `src/world/buildings/hero/mats` (branch `wip/buildings-hero-mats`, commit `09150682`). Prepare its room assets first, as its README describes.

```sh
export HERO_MATS_TIER=high
blender -b --python layouts.py -- <heroMatsDir> <rawDir> 448 16
python3 pack.py <heroMatsDir> <rawDir> public/__cursor/assets/buildings/shophouse/rooms.jpg
```

Keep the order in `pack.py` equal to `LAYERS` in `../../interiors.ts`.
