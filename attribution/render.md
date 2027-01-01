# Rendering

<!-- Post-processing -->
## Post-processing

No external assets ship with the post pipeline. SMAA shaders and lookup tables come from three.js (MIT), ported from SMAA by Jimenez et al. (MIT).
<!-- /Post-processing -->

<!-- Materials -->
## Materials

All scans are from Poly Haven, CC0 1.0. `src/render/materials/tools/pack.py` and `tools/synth.py` colour-correct them and, for masonry and boards, reassemble them on a regular layout.

| Set | Source | Licence |
|---|---|---|
| asphalt | https://polyhaven.com/a/asphalt_07 | CC0 |
| asphalt | https://polyhaven.com/a/clean_asphalt | CC0 |
| asphalt-worn | https://polyhaven.com/a/asphalt_02 | CC0 |
| concrete | https://polyhaven.com/a/concrete_wall_008 | CC0 |
| concrete-board | https://polyhaven.com/a/wood_textured_concrete | CC0 |
| concrete-board | https://polyhaven.com/a/concrete_wall_008 | CC0 |
| kerb | https://polyhaven.com/a/brushed_concrete | CC0 |
| concrete-floor | https://polyhaven.com/a/brushed_concrete_03 | CC0 |
| paving | https://polyhaven.com/a/concrete_pavers_02 | CC0 |
| paving-brick | https://polyhaven.com/a/factory_brick | CC0 |
| granite | https://polyhaven.com/a/rock_surface | CC0 |
| granite-sett | https://polyhaven.com/a/square_cobblestone | CC0 |
| terracotta-roof | https://polyhaven.com/a/seaside_rock | CC0 |
| brick | https://polyhaven.com/a/red_brick | CC0 |
| stone | https://polyhaven.com/a/seaside_rock | CC0 |
| plaster | https://polyhaven.com/a/plastered_wall | CC0 |
| plaster-weathered | https://polyhaven.com/a/plastered_wall | CC0 |
| timber | https://polyhaven.com/a/oak_veneer_01 | CC0 |
| timber-deck | https://polyhaven.com/a/brown_planks_08 | CC0 |
| timber-deck | https://polyhaven.com/a/oak_veneer_01 | CC0 |
| painted-metal | https://polyhaven.com/a/blue_metal_plate | CC0 |
| cast-iron | https://polyhaven.com/a/granular_concrete | CC0 |
| roof-membrane | https://polyhaven.com/a/concrete_wall_009 | CC0 |
| roof-metal | https://polyhaven.com/a/corrugated_iron_02 | CC0 |
| grass | https://polyhaven.com/a/leafy_grass | CC0 |
| grass | https://polyhaven.com/a/sparse_grass | CC0 |
| soil | https://polyhaven.com/a/farm_soil | CC0 |
| sand | https://polyhaven.com/a/coast_sand_03 | CC0 |
| rubber | https://polyhaven.com/a/rubberized_track | CC0 |
| ceramic-tile | https://polyhaven.com/a/plastered_wall | CC0 |
| terrazzo | https://polyhaven.com/a/terrazzo_tiles | CC0 |
| marble | https://polyhaven.com/a/marble_01 | CC0 |
| fabric | https://polyhaven.com/a/rough_linen | CC0 |
| bark | https://polyhaven.com/a/bark_brown_02 | CC0 |

Generated procedurally: granite-polished, brushed-metal, stainless, aluminium, carbon, all glass and the no-asset fallback.
<!-- /Materials -->

<!-- Sky-and-sunlight -->
## Sky-and-sunlight

No external assets ship. Noise, clouds and lighting are procedural. Reference photos stay in the reference library with their authors and licences.
<!-- /Sky-and-sunlight -->

<!-- City-lighting -->
## City-lighting

The shipped code is procedural and contains no third-party assets or imagery.
<!-- /City-lighting -->

<!-- Water -->
## Water

No external assets ship with the water system. Wave and foam data is generated procedurally. Shorelines and water kinds are read at runtime from the geo data (see attribution/geo.md).
<!-- /Water -->

<!-- Weather -->
## Weather

All weather code, noise and effects are procedural and original. No third-party assets ship.
<!-- /Weather -->

<!-- Shared-scans -->
## Shared-scans

Every source is CC0 1.0 from Poly Haven or ambientCG. `src/render/materials/tools/pbr_pack.py` flattens lighting, calibrates colour and roughness, reassembles masonry, panels and boards on regular layouts, and packs the result into KTX2 arrays. The same list is exported as `PBR_SOURCES`.

| Source | Library | URL | Licence | Used by |
|---|---|---|---|---|
| asphalt_pit_lane | Poly Haven | https://polyhaven.com/a/asphalt_pit_lane | CC0 1.0 | asphalt-race, tyre-rubber, repair-patch |
| asphalt_04 | Poly Haven | https://polyhaven.com/a/asphalt_04 | CC0 1.0 | asphalt-city |
| worn_asphalt | Poly Haven | https://polyhaven.com/a/worn_asphalt | CC0 1.0 | asphalt-worn |
| Concrete031 | ambientCG | https://ambientcg.com/view?id=Concrete031 | CC0 1.0 | concrete-barrier |
| Concrete044D | ambientCG | https://ambientcg.com/view?id=Concrete044D | CC0 1.0 | concrete-floor |
| concrete_wall_008 | Poly Haven | https://polyhaven.com/a/concrete_wall_008 | CC0 1.0 | concrete, concrete-board, grc-panel |
| plastered_wall_04 | Poly Haven | https://polyhaven.com/a/plastered_wall_04 | CC0 1.0 | concrete-white |
| wood_textured_concrete | Poly Haven | https://polyhaven.com/a/wood_textured_concrete | CC0 1.0 | concrete-board |
| Concrete046 | ambientCG | https://ambientcg.com/view?id=Concrete046 | CC0 1.0 | precast |
| Concrete040 | ambientCG | https://ambientcg.com/view?id=Concrete040 | CC0 1.0 | kerb, paving, edge-wear |
| Granite002A | ambientCG | https://ambientcg.com/view?id=Granite002A | CC0 1.0 | granite-grain, granite |
| Granite005B | ambientCG | https://ambientcg.com/view?id=Granite005B | CC0 1.0 | granite-polished |
| seaside_rock | Poly Haven | https://polyhaven.com/a/seaside_rock | CC0 1.0 | stone, terracotta |
| Travertine009 | ambientCG | https://ambientcg.com/view?id=Travertine009 | CC0 1.0 | limestone |
| Marble012 | ambientCG | https://ambientcg.com/view?id=Marble012 | CC0 1.0 | marble, marble-grain |
| plastered_wall | Poly Haven | https://polyhaven.com/a/plastered_wall | CC0 1.0 | tile |
| painted_plaster_wall | Poly Haven | https://polyhaven.com/a/painted_plaster_wall | CC0 1.0 | plaster |
| plastered_wall_03 | Poly Haven | https://polyhaven.com/a/plastered_wall_03 | CC0 1.0 | plaster-weathered |
| green_metal_rust | Poly Haven | https://polyhaven.com/a/green_metal_rust | CC0 1.0 | painted-metal, louvre, perforated |
| Metal009 | ambientCG | https://ambientcg.com/view?id=Metal009 | CC0 1.0 | brushed-metal |
| Metal011 | ambientCG | https://ambientcg.com/view?id=Metal011 | CC0 1.0 | aluminium |
| Grass007 | ambientCG | https://ambientcg.com/view?id=Grass007 | CC0 1.0 | grass |
| leafy_grass | Poly Haven | https://polyhaven.com/a/leafy_grass | CC0 1.0 | grass |
| farm_soil | Poly Haven | https://polyhaven.com/a/farm_soil | CC0 1.0 | soil, gutter-grime |
| wood_chips | Poly Haven | https://polyhaven.com/a/wood_chips | CC0 1.0 | soil |
| red_brick | Poly Haven | https://polyhaven.com/a/red_brick | CC0 1.0 | brick |
| oak_veneer_01 | Poly Haven | https://polyhaven.com/a/oak_veneer_01 | CC0 1.0 | timber |
| bark_brown_02 | Poly Haven | https://polyhaven.com/a/bark_brown_02 | CC0 1.0 | bark |
| concrete_wall_009 | Poly Haven | https://polyhaven.com/a/concrete_wall_009 | CC0 1.0 | roof |
| rough_linen | Poly Haven | https://polyhaven.com/a/rough_linen | CC0 1.0 | fabric |
| Concrete049 | ambientCG | https://ambientcg.com/view?id=Concrete049 | CC0 1.0 | shanghai-plaster |
| clay_roof_tiles_02 | Poly Haven | https://polyhaven.com/a/clay_roof_tiles_02 | CC0 1.0 | clay-tile |
| sapele_veneer | Poly Haven | https://polyhaven.com/a/sapele_veneer | CC0 1.0 | timber-grain |
| Concrete047A | ambientCG | https://ambientcg.com/view?id=Concrete047A | CC0 1.0 | cast-stone |
| gravel_floor_02 | Poly Haven | https://polyhaven.com/a/gravel_floor_02 | CC0 1.0 | gravel |
| Leaking003 | ambientCG | https://ambientcg.com/view?id=Leaking003 | CC0 1.0 | leak |
| Leaking001 | ambientCG | https://ambientcg.com/view?id=Leaking001 | CC0 1.0 | leak-b |
| Leaking007 | ambientCG | https://ambientcg.com/view?id=Leaking007 | CC0 1.0 | base-grime |
| Moss002 | ambientCG | https://ambientcg.com/view?id=Moss002 | CC0 1.0 | moss |
| Smear001 | ambientCG | https://ambientcg.com/view?id=Smear001 | CC0 1.0 | scuff |
| AsphaltDamageSet001 | ambientCG | https://ambientcg.com/view?id=AsphaltDamageSet001 | CC0 1.0 | spall |

Looks that recolour an existing layer: steel-brushed (brushed-metal), steel-dark (brushed-metal), bronze (brushed-metal), paint (painted-metal), foliage (grass), spandrel (aluminium), emissive (aluminium), glass-clear (aluminium).

The louvre and perforation shapes, the broad variation masks and the remaining decal shapes are generated procedurally.
<!-- /Shared-scans -->

<!-- Photographic-sky -->
## Photographic sky

The skies in `src/render/sky/hdri/` are derived from Poly Haven HDRIs (CC0 1.0). `bake.py` removes the sun disc from the daytime sky, separates its cumulus and relights the same clouds over the broad colour gradient of skies photographed at later hours.

| Sky | Source | Authors | Licence |
|---|---|---|---|
| midday, and the clouds of every sky | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | Greg Zaal, Jarod Guest | CC0 |
| afternoon and sunset gradient | https://polyhaven.com/a/qwantani_sunrise_puresky | Greg Zaal, Jarod Guest | CC0 |
| dusk gradient | https://polyhaven.com/a/industrial_sunset_02_puresky | Jarod Guest, Sergej Majboroda | CC0 |
| night gradient | https://polyhaven.com/a/qwantani_dawn_puresky | Greg Zaal, Jarod Guest | CC0 |
<!-- /Photographic-sky -->
