import type { ScreenDef } from '../core/types';
import { driverScreen } from './driver';
import { eventScreen } from './event';
import { homeScreen, titleScreen } from './home';
import { loadingScreen } from './loading';

export default [
  { id: 'title', create: (ui) => titleScreen(ui) },
  { id: 'home', create: (ui, p) => homeScreen(ui, p) },
  { id: 'driver', create: (ui, p, hd) => driverScreen(ui, p, 'driver', hd) },
  { id: 'kart', create: (ui, p, hd) => driverScreen(ui, p, 'kart', hd) },
  { id: 'event', create: (ui, p) => eventScreen(ui, p) },
  { id: 'loading', create: (ui, p) => loadingScreen(ui, p) },
] satisfies ScreenDef[];
