import { defineBuild } from '../_kit/kit';
import bake from './bake';
import { centre, endWall, flank, rearWall, skyline, wing } from './facade';
import { COURT_Y, COURTS, FACES } from './plan';
import { grounds, mast, roof } from './site';

export default defineBuild({
  bake,
  build(b, lod) {
    for (const f of FACES) {
      if (lod === 2) skyline(b, f);
      else if (f.kind === 'wing' || f.kind === 'chamfer') wing(b, f);
      else if (f.kind === 'centre') centre(b, f);
      else if (f.kind === 'return') flank(b, f);
      else if (f.kind === 'end') endWall(b, f);
      else rearWall(b, f);
    }
    if (lod < 2) for (const f of COURTS) rearWall(b, f, COURT_Y);
    roof(b);
    mast(b);
    grounds(b);
  },
});
