import type { ScreenDef } from '../core/types';
import { driverScreen } from './driver';
import { assistScreen, eventScreen } from './event';
import { homeScreen, titleScreen } from './home';
import { knockedOutScreen } from './knockout';
import { loadingScreen } from './loading';
import { recordsScreen } from './records';
import { resultsScreen, standingsScreen } from './results';

export default [
  { id: 'title', create: (ui) => titleScreen(ui) },
  { id: 'home', create: (ui) => homeScreen(ui) },
  { id: 'driver', create: (ui, p, hd) => driverScreen(ui, p, hd, 'driver') },
  { id: 'kart', create: (ui, p, hd) => driverScreen(ui, p, hd, 'kart') },
  { id: 'event', create: (ui, p, hd) => eventScreen(ui, p, hd) },
  { id: 'assist', layer: 'overlay', wrap: true, create: (ui, p, hd) => assistScreen(ui, p, hd) },
  { id: 'knockedout', layer: 'overlay', hideHud: true, wrap: true, guard: 0.8, create: (ui, p) => knockedOutScreen(ui, p) },
  { id: 'loading', create: (ui, p) => loadingScreen(ui, p) },
  { id: 'results', guard: 0.8, create: (ui, p) => resultsScreen(ui, p) },
  { id: 'standings', guard: 0.3, create: (ui, p) => standingsScreen(ui, p) },
  { id: 'records', create: (ui, p, hd) => recordsScreen(ui, p, hd) },
] satisfies ScreenDef[];
