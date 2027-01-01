// Writes the street layout under a set of routes.
// npm run headless -- src/world/roads/markings/route-layout-cli.ts routes.json out.json
// routes.json maps a name to points [{ x, y, z, s }] in driving order.
import fs from 'node:fs';
import { loadCity } from '../sim/data';
import { routeLayout, type RoutePoint } from './route-layout';

export default async function main([input, out = 'route-layout.json']: string[]) {
  const city = await loadCity(), routes: Record<string, RoutePoint[]> = JSON.parse(fs.readFileSync(input, 'utf8'));
  const tracks: Record<string, unknown> = {};
  for (const [id, route] of Object.entries(routes)) {
    const { lanes, boxes } = routeLayout(city, route);
    tracks[id] = { samples: route.map((p, i) => ({ ...p, street: lanes[i] })), boxes };
    console.log(`${id}: ${lanes.filter(Boolean).length}/${route.length} samples on streets, ${boxes.length} boxes`);
  }
  const note = 'Offsets are metres left of the route. bus: full = red and yellow, part = yellow, only = red. street is null off painted streets. boxes are straight-sided world-space quads.';
  fs.writeFileSync(out, JSON.stringify({ note, tracks }, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
}
