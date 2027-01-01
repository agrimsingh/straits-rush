# Landmarks and accuracy

[Back to the overview](../../README.md)

Tested against 34 photos the builders never saw, the city was clearly recognisable in 17 views, partly in 12 and not at all in 5. All eight main landmarks tested were recognised.

Each of the 34 landmarks has a folder under `src/world/landmarks/` listing its sources and approximations. Positions and heights come from maps and published figures. Many other dimensions were fitted from photographs.

Critic agents scored realism out of 10, where 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph. Each prompt is a **template**, rewritten in general form from the work our agents did.

## Survey first and ship a rough model early

**Goal.** Get recognisable landmarks in quickly so tracks can be routed around them.

**Prompt template**

```text
Model <landmark>. First collect 10 to 25 photos from different directions,
including night and aerial views. Write down sourced dimensions and the
five to eight features that make it recognisable. Deliver a first version
with the right silhouette, placement, night lighting and collision within
<triangles> triangles. Render it from each photo's camera.
```

**How it works.** A shared kit handled levels of detail, materials and capture. The critic added at least two photos the builder hadn't used.

**Result.** Six landmarks, including Marina Bay Sands, were in the game within the first hour.

## Split a large landmark between agents

**Goal.** Take the Fullerton Hotel and its neighbours well beyond what more polish could reach.

![The Fullerton colonnade before and after its rebuild, by day and at night](../media/city/fullerton.jpg)

**Prompt template**

```text
Rebuild <part> of <landmark>. Keep the shared outline and heights so the
parts meet. Stay under <triangles> triangles. Model real depth in reveals,
mouldings and columns, and light the facade from individual fittings.
```

**How it works.** Five agents each took one part, with its own budget. Stacked drums became fluted columns, and an even orange wash gave way to an uplight on each column.

**Result.** All five parts landed within an hour. The hotel body rose from 4.5 to 6 for geometry and from 3.5 to 5 for realism, and the other parts each gained a point or more. No part reached the 6.5 target for geometry.

## Spend effort where a landmark fills the frame

**Goal.** Improve what the player sees from the kart.

![The inside of Lau Pa Sat before and after, with a timber floor, deeper stalls and diners](../media/city/lau-pa-sat.jpg)

**Prompt template**

```text
Find where <landmark> fills the most of the chase view and confirm in game
that nothing hides it. Try two or three clearly different fixes for its
most visible weakness. Prove the look on fixed chase views, and cut cost
only after a blind review shows a clear gain.
```

**How it works.** Inside Lau Pa Sat the hall covers 91% of the view, about half of it floor. Over four passes it got weathered timber-look boards, layered kitchens 3.2 m deep and diners at the tables.

**Result.** In an early blind review the hall won all four views and gained 0.75. New photographic surfaces and planting on the roof deck of Marina Bay Sands gained 0.69. Retuning shaders alone had topped out near 0.2.

Distant detail paid less. Deeper windows on The Pinnacle@Duxton changed about 1% or less of the view from the route. See [why close-ups flatter](realism.md#close-ups-flatter).

## Keep the silhouette and bend the driving surface

**Goal.** Let karts race through famous structures that still look right from outside.

**How it works.** Each model publishes fixed driving paths that tracks can be fitted to.

| Landmark | What changed for racing |
|---|---|
| Lau Pa Sat | Floor lowered, eaves raised 0.75 m, some columns removed |
| Helix Bridge | Walkway widened from 6 m to 7.2 m inside the same shape |
| Marina Bay Sands | A 12 m strip cleared along the roof deck |
| Cloud Forest | An invented drive-through passage, built for a shortcut the track never used |

## Photo and game

Each pair shows a photo from the builders' library on the left and an unretouched render from the same viewpoint on the right.

![Marina Bay Sands at night, photo and render](../media/compare-marina-bay-sands.jpg)

**Marina Bay Sands.** Towers, museum and Flyer line up. The lighting follows a 2026 photo and lacks the blue waterfront roofs of this 2015 one.

![The ArtScience Museum, photo and render](../media/compare-artscience.jpg)

**ArtScience Museum.** Petals and skyline match. The waterfront is plainer and the water choppier.

![The Helix Bridge, photo and render](../media/compare-helix-bridge.jpg)

**Helix Bridge.** Spirals and piers follow the real bridge. Struts are simplified and the hotel looks warmer.

![Lau Pa Sat, photo and render](../media/compare-lau-pa-sat.jpg)

**Lau Pa Sat.** Roof, clock tower and skyline match. Racing widened the entrance and lowered the floor.

![The Old Hill Street Police Station at night, photo and render](../media/compare-old-hill-street.jpg)

**Old Hill Street Police Station.** Rows of coloured shutters match. The brick is cooler and the road darker.

## Test on unseen photos

**Goal.** Measure accuracy from viewpoints nobody tuned for.

**Prompt template**

```text
Score each render against its photo. Nobody is waiting for a pass. Score
geometry and lighting separately out of 10, and say whether someone who
knows the spot would recognise it: yes, partly or no. Ignore traffic and
small shifts in framing.
```

**How it works.** About one in nine early reference photos with a known camera position was set aside, off limits to builders. 36 were picked before any results were seen, and 34 were scored after two views blocked by a misplaced camera were dropped. One critic scored an earlier build, and a second adjusted those scores for the finished game.

| Views | Scored | Geometry | Lighting | Recognisable | Partly recognisable | Not recognisable |
|---|--:|--:|--:|--:|--:|--:|
| Main landmarks | 8 | 7.3 | 5.1 | 8 | 0 | 0 |
| Other notable places | 3 | 4.8 | 4.3 | 1 | 1 | 1 |
| Streets on race routes | 10 | 6.1 | 4.9 | 5 | 5 | 0 |
| Streets away from race routes | 8 | 4.4 | 4.5 | 1 | 3 | 4 |
| Night views | 5 | 7.0 | 5.0 | 2 | 3 | 0 |
| **All views** | 34 | 6.0 | 4.8 | 17 | 12 | 5 |

**Result.** Views across Marina Bay did best, with 8.5 for geometry. Off the race routes many distinctive buildings are still generic blocks. The Civilian War Memorial is missing, and Raffles Hotel and CHIJMES have no models of their own.

Most cameras were approximate, typically within 10 m.

## What held up

- **Distrust photo metadata.** Coordinates often mark the subject and headings can be reversed.
- **Confirm visibility in the game.** An offline estimate gave the Fullerton about a third of one race view. In the game it had 7%.
- **Hold back test photos on the first day.**

## Photo credits

The photographs in the comparisons above are from Wikimedia Commons. They were resized and placed beside a game render. The photographers do not endorse this use.

- Marina Bay Sands: [Marina Bay Sands Singapore (17256120250)](https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_Singapore_%2817256120250%29.jpg) by Lenny K Photography, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)
- ArtScience Museum: [Singapore Skyline and ArtScience Museum](https://commons.wikimedia.org/wiki/File:Singapore_Skyline_and_ArtScience_Museum.jpg) by Alexeyevitch, [public domain](https://commons.wikimedia.org/wiki/Template:PD-self)
- Helix Bridge: [The Helix Bridge, Singapore (2023-11-24 08-43)](https://commons.wikimedia.org/wiki/File:The_Helix_Bridge,_Singapore_%282023-11-24_08-43%29.jpg) by William Warby, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)
- Lau Pa Sat: [Amongst the skyscrapers lies Lau Pa Sat (2025) - img 01](https://commons.wikimedia.org/wiki/File:Amongst_the_skyscrapers_lies_Lau_Pa_Sat_%282025%29_-_img_01.jpg) by Chainwit., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0)
- Old Hill Street Police Station: [MICA Building, Singapore, at night - 20120904](https://commons.wikimedia.org/wiki/File:MICA_Building,_Singapore,_at_night_-_20120904.jpg) by Erwin Soo, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)

Photographs used in game textures, including the stalls inside Lau Pa Sat, are credited in [ATTRIBUTION.md](../../ATTRIBUTION.md#textures-and-materials).

---

← [Building the city](city.md) · [Back to the overview](../../README.md) · [Marina Bay at night](night.md) →
