# Building the city

The game covers 22 km² of central Singapore, about 4.9 by 4.6 km including water. With no open 3D model of Singapore to download, the city was assembled from open data.

## Data

- **Layout.** Roads, building footprints, coastline and water come from OpenStreetMap. As a whole the map sits within 0.3 m of Land Transport Authority survey data.
- **Streets.** About 78,000 surveyed features place kerbs, lane markings, arrows, signals, signs, lamp posts and ERP gantries.
- **Heights.** Of 4,580 mapped buildings, about 44% have a recorded or published height and 33% get one from a storey count. The other 23% are estimated, with an average error of 6.8 m on buildings where the height is known.
- **Transport.** Bus routes, the weekday MRT timetable and station crowding use official data from late 2026.

The processed data comes to under 9 MB. The world streams in 256 m squares around the player.

## Buildings

Most buildings come from a generator for their type: glass tower, concrete block, condominium, shophouse, colonial building or mall. A few hundred were fitted to their own photos. More than 90 buildings and shophouse rows along the race routes were modelled by hand, on top of the [34 landmarks](landmarks.md).

Where open data names a business, its storefront carries that name. Other shops get invented names, and logos are left out.

## Greenery and life

The 26,000 trees follow real maps of parks and canopy cover, though most individual positions are generated. Late in the build, broadleaf street trees were replaced with models that have forked trunks and photographic foliage. Reviewers preferred them in ten views and never chose the old ones.

Buses follow real routes. Crowds follow station ridership. Bayfront, Raffles Place and Dhoby Ghaut MRT stations can be walked through.

## What bends for racing

Driving corridors are often wider than the real road, and medians and street furniture in the way are removed during races. About 70% of the Marina Bay night race is on real streets. The rest adds a causeway, a glide, a water section and a flyover loop. Skyline Leap launches karts onto the roof of Marina Bay Sands.

Smith Street is dressed for a festival on purpose. The lanterns over the street were once removed to match present-day photos, then put back for atmosphere.

![Karts race toward Marina Bay Sands at night](../media/night-race.jpg)

Sources and licences are listed in [ATTRIBUTION.md](../../ATTRIBUTION.md).
