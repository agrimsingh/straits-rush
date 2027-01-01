import type { ScreenDef } from '../../core/types';
import { confirmScreen } from './confirm';
import { pauseScreen } from './pause';
import { settingsScreen } from './settings';

const stage = (id: string) => (...a: Parameters<NonNullable<ScreenDef['fixture']>>) => import('../../system/staging').then((m) => m.stage(id, ...a));

export default [
  { id: 'pause', layer: 'overlay', hideHud: true, wrap: true, fixture: stage('pause'), create: pauseScreen },
  { id: 'settings', layer: 'overlay', fixture: stage('settings'), create: settingsScreen },
  { id: 'confirm', layer: 'overlay', wrap: true, fixture: stage('confirm'), create: confirmScreen },
  { id: 'credits', create: (ui, p, hd) => import('./credits').then((m) => m.creditsScreen(ui, p, hd)) },
] satisfies ScreenDef[];
