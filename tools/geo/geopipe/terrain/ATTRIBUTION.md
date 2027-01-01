# Terrain attribution

Accessed 2026-12-29.

## Used in the shipped layers
| source | URL | licence | credit line |
|---|---|---|---|
| GEM-15 v1.1, DTM and DSM (Google Research) | https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1_1 | CC BY 4.0 | "This dataset is produced by Google". GEM-15 v1.1, Batchu et al. 2026, doi:10.31223/X55N75. Modified. |
| ESA WorldCover 10 m 2021 v200 (canopy mask) | https://esa-worldcover.org | CC BY 4.0 | © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium |
| OpenStreetMap (masks, roads, water) | https://www.openstreetmap.org/copyright | ODbL 1.0 | © OpenStreetMap contributors |
| EGM2008 geoid, 2.5' grid (NGA) | https://cdn.proj.org/us_nga_egm08_25.tif | Public domain | EGM2008, US National Geospatial-Intelligence Agency |
| SGeoid09 geoid formula (Singapore Land Authority) | https://fig.net/resources/proceedings/2015/2015_07_vrfp_comm5/5A_Khoo_Singapore_Height_Datum.pdf | Published formula (FIG 2015) | Vertical conversion after SGeoid09, Singapore Land Authority |

GEM-15 is an openly licensed Google Research dataset, distributed separately from Google Maps and Earth.

## Fallback only where GEM-15 is missing
| source | URL | licence | credit line |
|---|---|---|---|
| GEDTM30 v1.2 | https://doi.org/10.5281/zenodo.18887460 | CC BY 4.0 | GEDTM30 v1.2, Ho et al., OpenGeoHub, PeerJ 2025. Modified. |

## Comparison only (not in the shipped layers)
| source | URL | licence |
|---|---|---|
| Copernicus GLO-30 | https://registry.opendata.aws/copernicus-dem/ | Copernicus WorldDEM-30 licence |
| DeltaDTM v1.1.1 | https://doi.org/10.4121/21997565.v4 | CC BY 4.0 |
| FABDEM V1-2 | https://doi.org/10.5523/bris.s5hqmjcdj8yo2ibzi9b4ew3sn | **CC BY-NC-SA 4.0, non-commercial** |
| Sea-level-referenced DeltaDTM | https://zenodo.org/records/23341921 | **CC BY-NC-SA 4.0, non-commercial** |

Published facts used as single values are cited in `structures.json` (deck and tunnel heights) and `spots.json` (evaluation).
