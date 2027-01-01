# Lookdev stretch: Upper Hokien Street

## Scanned surfaces
`scan-512.jpg` and `scan-1024.jpg` repack five CC0 textures from Poly Haven (https://polyhaven.com):
asphalt_pit_lane, asphalt_01, clean_asphalt, concrete_wall_008 and leafy_grass.

## Shared assets
Trees and beds use the game's vegetation models; race artwork and building materials come from the shared dressing kit. See `lookdev-stretch.md`.

## Layout
Street alignment, lamp columns and the covered linkway follow the game's road data
(© OpenStreetMap contributors, ODbL; LTA DataMall). Contains information from LTA DataMall geospatial datasets accessed on 2026-12-29 from LTA DataMall (Land Transport Authority) which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence
Markings, planting and frontages were modelled by hand after street photographs credited in the reference library.
Road lettering and signs are drawn in code.

## Facade textures
`fronts.jpg` packs AI-generated photographs made for this project (cladding, roller shutter, louvred and steel doors, vent, car park, loading dock, concrete, painted render, hose and utility cabinets, a hotel room and lobbies, and masks of rain staining and grime). `leaves.webp` packs AI-generated creepers and shrubs. They contain no people, brands or readable text.
`tools/lookdev/hokien/pack.py --fronts` derives the weathering masks from those images, the slatted wall from the louvre blades and the breeze blocks from the concrete.
Street photographs from KartaView and Mapillary (CC BY-SA 4.0) guided layout and colour only; none of their pixels are in the assets.

## Canopy shadows
`lookdev/trials/canopy/hokien.bin` is composed by `tools/lookdev/trials/canopy/photo.py` from five AI-generated photographs of tree shadows and dapple on plain concrete, made for this project from text prompts alone.
