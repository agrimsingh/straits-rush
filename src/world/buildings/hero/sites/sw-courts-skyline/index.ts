// Skyline around the State Courts: the two court towers, One Upper Pickering and Hong Lim blocks 532 and 533.
// People's Park Complex stays as it is: the race cameras never see it.
import type { HeroBuilding } from '../../api';
import { COURTS_HERO } from './courts';
import { HONGLIM_HERO } from './honglim';
import { PICKERING_HERO } from './pickering';

export const SITE: HeroBuilding[] = [COURTS_HERO, PICKERING_HERO, HONGLIM_HERO];
