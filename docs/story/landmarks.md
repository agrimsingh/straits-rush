# Landmarks and accuracy

The game has 34 individually modelled landmarks, from Marina Bay Sands and the Supertrees to Lau Pa Sat and the main towers of the business district. Each has its own folder under `src/world/landmarks/`, with notes on its sources and approximations.

Positions and heights come from mapped outlines and published figures. Many other dimensions were fitted from photographs. Some structures were altered for racing: Lau Pa Sat has a lowered floor and fewer columns, and the Helix Bridge walkway and the Supertree Skyway are wider.

## Photo and game

Each pair shows a photograph on the left and an unretouched render from the same viewpoint on the right.

![Marina Bay Sands at night, photo and render](../media/compare-marina-bay-sands.jpg)

![The ArtScience Museum, photo and render](../media/compare-artscience.jpg)

![The Helix Bridge, photo and render](../media/compare-helix-bridge.jpg)

![Lau Pa Sat, photo and render](../media/compare-lau-pa-sat.jpg)

![The Old Hill Street Police Station at night, photo and render](../media/compare-old-hill-street.jpg)

## Test on unseen photos

A set of photos was kept away from the builders. The finished game was rendered from each viewpoint, and a critic agent scored the pairs out of 10.

| Views | Scored | Geometry | Lighting | Recognisable | Partly | Not |
|---|--:|--:|--:|--:|--:|--:|
| Main landmarks | 8 | 7.3 | 5.1 | 8 | 0 | 0 |
| Other notable places | 3 | 4.8 | 4.3 | 1 | 1 | 1 |
| Streets on race routes | 10 | 6.1 | 4.9 | 5 | 5 | 0 |
| Streets away from race routes | 8 | 4.4 | 4.5 | 1 | 3 | 4 |
| Night views | 5 | 7.0 | 5.0 | 2 | 3 | 0 |
| **All views** | 34 | 6.0 | 4.8 | 17 | 12 | 5 |

Views across Marina Bay did best, with 8.5 for geometry. Away from the race routes only one street in eight was clearly recognisable, because many distinctive buildings there are still generic blocks. Raffles Hotel and CHIJMES never got their own models.

Most camera positions were approximate, typically within about 10 m, and some photos are several years old.

## Photo credits

All photographs are from Wikimedia Commons. They were resized and placed beside a game render. The photographers do not endorse this use.

- Marina Bay Sands: [Marina Bay Sands Singapore (17256120250)](https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_Singapore_%2817256120250%29.jpg) by Lenny K Photography, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)
- ArtScience Museum: [Singapore Skyline and ArtScience Museum](https://commons.wikimedia.org/wiki/File:Singapore_Skyline_and_ArtScience_Museum.jpg) by Alexeyevitch, [public domain](https://commons.wikimedia.org/wiki/Template:PD-self)
- Helix Bridge: [The Helix Bridge, Singapore (2023-11-24 08-43)](https://commons.wikimedia.org/wiki/File:The_Helix_Bridge,_Singapore_%282023-11-24_08-43%29.jpg) by William Warby, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)
- Lau Pa Sat: [Amongst the skyscrapers lies Lau Pa Sat (2025) - img 01](https://commons.wikimedia.org/wiki/File:Amongst_the_skyscrapers_lies_Lau_Pa_Sat_%282025%29_-_img_01.jpg) by Chainwit., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0)
- Old Hill Street Police Station: [MICA Building, Singapore, at night - 20120904](https://commons.wikimedia.org/wiki/File:MICA_Building,_Singapore,_at_night_-_20120904.jpg) by Erwin Soo, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)
