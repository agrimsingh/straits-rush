# Transit layers attribution

All sources were accessed on 2026-12-29. These layers are an unofficial adaptation and imply no endorsement by any agency or operator.

## LTA DataMall API
- Source: Land Transport Authority. GTFS Schedule (Train), BusStops, BusRoutes, BusServices, Passenger Volume by Train Stations and by Bus Stops (November 2026).
- URL: https://datamall.lta.gov.sg/content/datamall/en/dynamic-data.html
- Licence: Singapore Open Data Licence version 1.0 (commercial use allowed); https://datamall.lta.gov.sg/content/datamall/en/api-terms-of-service.html
- Accessed: 2026-12-29
- Credit: Contains information from LTA DataMall transport datasets accessed on 2026-12-29 from LTA DataMall (Land Transport Authority) which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence

## LTA DataMall static datasets
- Source: Land Transport Authority. Train Station (Sep 2026), Train Station Exit, Bus Stop Location (Sep 2026), Train Station Codes and Chinese Names.
- URL: https://datamall.lta.gov.sg/content/datamall/en/static-data.html
- Licence: Singapore Open Data Licence version 1.0
- Accessed: 2026-12-29
- Credit: Contains information from LTA DataMall geospatial datasets accessed on 2026-12-29 from LTA DataMall (Land Transport Authority) which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence

## data.gov.sg
- LTA MRT Station Exit (GEOJSON): https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view
- Amendment to Master Plan 2025 Rail Line Layer and Rail Station Layer (URA), used only as fallback geometry: https://data.gov.sg/datasets/d_6615da031916f656152eafa013748d73/view and https://data.gov.sg/datasets/d_6f5107a8cf6c9a32439cffbfa9013423/view
- Licence: Singapore Open Data Licence version 1.0
- Accessed: 2026-12-29
- Credit: Contains information from LTA MRT Station Exit (GEOJSON), Amendment to Master Plan 2025 Rail Line Layer and Amendment to Master Plan 2025 Rail Station Layer accessed on 2026-12-29 from data.gov.sg which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence

## OpenStreetMap
- Source: OpenStreetMap contributors, extract from Geofabrik GmbH. Tracks, exit and entrance positions, bus route guidance, shelters, jetties, river centreline.
- URL: https://www.openstreetmap.org/copyright
- Licence: Open Database License (ODbL) 1.0
- Accessed: 2026-12-29
- Credit: © OpenStreetMap contributors

## MRTDown
- Source: MRTDown data by Foldaway contributors (https://github.com/foldaway/mrtdown-data). Line and service structure, station names, colours, opening dates, platform labels, some first and last train times, public holidays (originally MOM, Singapore Open Data Licence).
- Licence: CC BY 4.0 https://creativecommons.org/licenses/by/4.0/
- Accessed: 2026-12-29
- Credit: Rail network data adapted from MRTDown (https://github.com/foldaway/mrtdown-data), CC BY 4.0. Modified and combined with other sources.

## Curated station facts
Individual facts (platform layout and levels, depths, step-free exits) compiled in `curated/stations.json`; citations sit in each platform's `depthRef`. No article text is reproduced.
- Wikipedia, https://en.wikipedia.org and https://ms.wikipedia.org, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ — credit "Wikipedia contributors". Accessed 2026-12-29.
- SgWiki, https://sgwiki.miraheze.org, CC BY-SA 4.0 — credit "SgWiki contributors". Accessed 2026-12-29.
- Single measurements cited from engineering publications (New Civil Engineer 2008, ITA-AITES proceedings 2017, Nishimatsu Construction project page). These carry no open licence; only the measurements are used.

## Boats
Jetty names, operators and approximate hours for the Singapore River services are general public facts compiled by hand in `curated/boats.json`. The cruise path and timings are modelled.

## Fallbacks (not used in the delivered build)
Without an LTA cache or key the pipeline reads unmodified copies of the same LTA files from https://github.com/cheeaun/sgbusdata (`data/v1/raw` only), https://github.com/Plentk/LTA_DataMall_API_Output and https://github.com/Vorld/singapore-gtfs (`BusServices.csv` only). All three repositories are MIT-licensed; the underlying data remains under the Singapore Open Data Licence and takes the credit line above.

## Deliberately excluded
Third-party geometry and timetable compilations with unclear or proprietary origins, and an unlicensed community spreadsheet of transfer times.
