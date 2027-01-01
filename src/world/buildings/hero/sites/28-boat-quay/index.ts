// 26-28 Boat Quay (The Penny Black and Harry's), built with the `traced` method.
// Plaster detail derived from "Singapore Buildings 29" by Tony Hisgett, CC BY 2.0 (Wikimedia Commons).
// Geometry and textures come from build.py in this folder.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { loadTraced } from '../../traced/api';

const MANIFEST = 'traced-r1/traced.json';

export const SITE: HeroBuilding[] = [defineHero({
  id: '28-boat-quay',
  replaces: ['w126012559', 'w126012585', 'w126012562'],
  traced: MANIFEST,
  relief: false,
  shadowInset: 0.3,
  build(c) { loadTraced(c, MANIFEST); },
})];
