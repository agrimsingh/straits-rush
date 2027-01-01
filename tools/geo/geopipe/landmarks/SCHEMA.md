# landmarks.json

One site record per landmark for the modelling teams. Shared conventions from the main geo `SCHEMA.md` apply (envelope, `[x, z]` metres, open rings).

Build: `uv run python -m geopipe.landmarks --area core --base <base dir> --out <dir> --cache <dir> [--osm file.osm.pbf] [--ground terrain dir] [--sheet sheet.jpg]` from `tools/geo`. Tests: `GEO_BASE=<base dir> uv run python -m unittest geopipe.landmarks.test_landmarks`.

Curated facts live in `catalogue.json` beside this file, keyed by `lat`/`lon`, OSM ids and Wikidata ids. Only records inside the coverage are emitted. Geometry comes from the base layers; objects absent there (point landmarks, Supertrees tagged only as towers, bridge centre lines) come from the OSM extract and are cached in `--cache/osm-subset.json`.

| field | meaning |
|---|---|
| `id`, `name` | stable kebab-case id (the landmarks roster id where one exists) and display name |
| `kind` | `landmark` \| `bridge` \| `tower` \| `park-feature` \| `interior` |
| `district` | `marina-bay`, `gardens-by-the-bay`, `cbd`, `civic-district`, `singapore-river`, `chinatown`, `tanjong-pagar`, … |
| `tier` | 1 most prominent … 3 least |
| `group` | optional roster id shared by several records (`flower-dome-cloud-forest`) |
| `status` | `built` \| `construction` \| `closed`. For `construction`, dimensions and year are the planned ones |
| `buildings` | ids in `buildings.json` that the model replaces; a parent's list includes its subsites'. Subsites carved from one building share its id |
| `parts` | optional ids of `buildings[].parts[]`. When present, the record covers only these parts and `buildings` names the complexes that contain them |
| `bridges`, `water`, `piers`, `ground` | optional ids of items in the base layer of the same name that belong to the site. `bridges` includes line items such as `w29377119:0`. A parent's lists include its subsites'. Roads on a bridge (Elgin) are listed for reference; keep them drivable |
| `footprint`, `holes` | main outline. `extraFootprints: [{footprint, holes}]` holds detached pieces when present |
| `tile` | tile of the anchor |
| `anchor` | `{x, z, y}` suggested model origin: centre of the oriented box, unless curvature or a defining element (hub, core, tallest tree, deck midpoint) calls for another point. `y` is absolute world ground level |
| `anchorYSource` | `terrain`, or `estimated` (4.0 m default) without terrain. Sampled as `geopipe.assemble` does, from `--ground` or else the sibling `terrain/` beside `--out` or a `terrain.json` in `--base`. `--ground` takes a terrain directory, its `terrain.json`, or `{"<site id>": y}`. Bridges use the mean at both ends of `axis`; subsites inherit the parent's value |
| `heading` | radians, three.js `rotation.y` for a model whose front faces local -Z. 0 = north, positive turns left; forward = (-sin h, 0, -cos h) |
| `bearingDeg` | same direction as compass degrees clockwise from north |
| `front` | which facade that direction faces. Bridges point along their axis toward the end named here. Towers that name a street face the facade nearest the closest point on that street |
| `obb` | `{cx, cz, length, width, heading}`. `length` >= `width`. `heading` (same convention) runs along the length, in the sense nearer the site heading. For single towers the box and anchor describe the shaft and the podium may extend beyond it; some other sites are likewise scoped to their main structure |
| `dimensions` | metres, or counts for `storeys`; null when unknown. `height` is the top of the whole site above `anchor.y`, so a parent's height is at least that of its subsites. For `kind: bridge`, `height` is the structure above the deck (railings count) and `clearance` is the soffit above water. `deckHeight` and `minHeight` are levels above `anchor.y`. `length` and `width` are in plan. Extra keys per site, e.g. `span`, `diameter`, `cantilever`, `areaM2`, `podiumHeight`, `heightAboveWater`. Counts and non-metre units are named accordingly (`petals`, `slopeDeg`) |
| `dimensionSources` | per key: `published`, `osm` (tag or measured from the OSM outline) or `estimated` |
| `axis` | polyline for bridges and walkways, ordered the way `heading` points; else null |
| `subsites` | nested records with the same shape |
| `year`, `architect`, `wikidata` | or null. `wikidata` may name the institution rather than the building |
| `interior` | true for explorable interiors |
| `osm` | source OSM ids |
| `refs` | source URLs for the curated facts |
| `confidence` | `high` \| `medium` \| `low` |
| `discrepancies` | differences between published and OSM values beyond tolerance (12% height, 15% length, 20% width) |
| `notes` | scope, caveats and conflicting sources |
