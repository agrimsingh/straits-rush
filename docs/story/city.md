# Building the city

[Back to the overview](../../README.md)

The game covers 22 km² of central Singapore. With no open 3D model to download, agents assembled the city from open data, and the full data set was ready about an hour into the build. Effort then followed the race camera: generators fill the city, and more than 90 buildings and shophouse rows beside the routes were modelled by hand, on top of the [34 landmarks](landmarks.md).

Critic agents scored realism out of 10, where 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph. Each prompt is a **template**, rewritten in general form from the work our agents did.

## Data

![Map of central Singapore with buildings coloured by height, roads, parks and trees](../media/city/city-map.jpg)

*Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Other sources are in [ATTRIBUTION.md](../../ATTRIBUTION.md).*

| Layer | Source | Size |
|---|---|---|
| Layout | OpenStreetMap | 4,580 buildings, about 10,000 road segments |
| Streets | Land Transport Authority survey | About 78,000 features, from kerbs to lamp posts |
| Shops | Merged open place data | 2,713 storefronts |
| Greenery | Parks data and canopy maps | About 26,000 trees |
| Transport | Official data from late 2026 | Bus routes, MRT timetable, ridership |

The data comes to under 9 MB, and the world streams in 256 m squares. The pipeline is in `tools/geo/`.

### Give every data layer its own critic

**Goal.** Catch wrong data before dozens of agents build on it.

**Prompt template**

```text
Build the <layer> data layer for <area> from open sources. Give every item
a stable id, record where each value came from and flag estimates. Measure
accuracy on held-back samples, draw the layer over the base map and check
15 records against independent references.
```

**How it works.** A separate critic picked about 20 samples of its own for each layer and compared them with public records and street photos.

**Result.** The map as a whole is shifted less than 0.3 m from the survey data, though a single outline can be a few metres off. 98% of road arrows face with traffic. Critics scored the layers 8 or 9 for accuracy, and six needed a second round.

### Correct heights and record their source

**Goal.** Give every building a believable height.

**How it works.** 44% of the buildings have a recorded or published height and 33% get one from a storey count. For the other 23%, a statistical model using footprint shape, zoning, planning limits and neighbours replaced a simpler estimate based mostly on nearby buildings. Each height carries its source. 96 of the 99 towers on a published list of Singapore's tallest are within 5 m of the listed height, partly because the data draws on that list.

**Result.** Tested on known heights, the average error fell from 9.3 m to 6.8 m. Without the predictable housing blocks and shophouses it is still 14 m. One shophouse came down from 102 m to about 15 m. The critic also caught about 200 conserved shophouses that the model had made one storey tall, and a two-storey minimum fixed nearly all of them.

## Buildings

### Generate by type, then fit the visible ones

**Goal.** Fill the city plausibly and make the most visible buildings look like themselves.

**How it works.** Each building goes to a generator for its type: glass tower, concrete block, condominium, shophouse, colonial building or mall. For the most visible ones, agents read style, colours, window rhythm and roofline from photos and saved them as overrides. Shops carry their real names where open data has one, and logos are left out.

**Result.** Fitting 57 concrete buildings raised realism from 3.5 to 4 and more than halved their colour error. A few hundred buildings were fitted in all. Their window counts and entrances often differ, and public housing blocks remain plain placeholders.

### Model one building per agent

**Goal.** Replace the generic blocks that dominate a stretch of route.

![Maxwell Reserve as a plain generated block and as a hand-built hotel with brick bays and balconies](../media/city/maxwell-reserve.jpg)

**Prompt template**

```text
Model <building> in its own folder. Collect at least eight photos covering
each visible face, street level, a raking angle and night. Near the player,
build relief as geometry: recessed windows, sills, cornices, balconies.
Give the ground floor the most care and keep hidden faces simple. Compare
four views from the real chase camera.
```

**How it works.** A shared pipeline bakes each model and picks up new folders by itself, so many agents could work at once. Critics scored depth too, and a flat result could not pass.

**Result.** Maxwell Reserve went from 3 to 5.5 for realism. Early scores ran high. Three early shophouse rows had better geometry and still lost, because up close their shopfronts looked cruder and emptier than the generated ones. Under [stricter reviews](the-loop.md#stricter-reviews) of whole race frames, the Singapore Flyer car park gained 0.44 and won all nine views. By the end, fully generic buildings filled about 1% of an average race frame.

## Greenery and life

The trees follow real maps of parks and canopy cover, though most individual positions are generated.

### Replace the tree models

**Goal.** Make street trees look less tidy across whole laps.

![Clumpy street trees compared with fuller trees on forked trunks, by day and at night](../media/city/street-trees.jpg)

**Prompt template**

```text
Build a reusable library of trees for <species> with sturdy trunks that
fork into visible limbs and fine foliage at true scale. Avoid round lumps
and repeated clumps. Reuse the existing renderer and add an off switch.
Have two critics judge chase views by day and night and a clip in motion.
```

**How it works.** Agents tried several treatments at once. Six that retuned the existing trees failed. The winner was a new library of 26 models for 12 broadleaf species.

**Result.** Two critics compared the same six views and preferred the new trees in 10 of 12 judgements, with two ties. Vegetation used 36% fewer triangles. The new trees appear in free roam and on four of the five tracks at medium quality and above. Add `?veggrown=0` to the address to see the old trees.

### Fit planting one stretch at a time

**Goal.** Put the right amount of greenery on each street.

**How it works.** A script shrank oversized trees and thinned crowded rows to match a survey of the routes, checked against street photos.

**Result.** On Skyline Leap, 92 trees were resized and 10 removed, and each of two critics preferred the change in 7 of 8 views. None of 13 later attempts to improve canopies across whole tracks passed. Taller or thinner crowns applied by rule hid landmarks or left too little cover.

### City life

Buses follow real routes and crowds follow station ridership. Bayfront, Raffles Place and Dhoby Ghaut MRT stations can be walked through.

![Commuters on the platform of Bayfront MRT station](../media/city/bayfront-mrt.jpg)

## What bends for racing

Handling and tracks came before a faithful city. Driving corridors are often wider than the real road, and medians, trees and street furniture in the way are removed during races. About 70% of the Marina Bay night race is on real streets. The rest adds a causeway, a glide, a water section and a flyover loop. Skyline Leap launches karts onto the roof of Marina Bay Sands.

Smith Street is dressed for a festival on purpose. The lanterns over the street were once removed to match present-day photos, then put back for atmosphere, with paving modelled on the older food street.

![A kart drives under red and gold lanterns on Smith Street](../media/city/smith-street.jpg)

## What held up

- **Freeze ids, outlines and ground level early.** Low ground was fixed at one level so every team could place content.
- **Measure how much of the frame a thing fills.** Three rounds of facade polish were dropped because each changed only a few percent of it.
- **Keep what won.** A rebuild of two streets gained only 0.16. The street that had won 5 of 6 views later passed alone.

Sources and licences for data and assets are in [ATTRIBUTION.md](../../ATTRIBUTION.md).

---

← [The loop](the-loop.md) · [Back to the overview](../../README.md) · [Landmarks and accuracy](landmarks.md) →
