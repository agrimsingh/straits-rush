// Provides the saved cups to the app as service `uiCups`.
import type { GameSystem } from '../../../core/world-types';
import { browserCupBook, setCupBook } from './book';

export default (): GameSystem => ({
  id: 'cups', order: 6, inSandbox: false,
  enabled: (ctx) => ctx.params?.raw?.get('perf') !== 'bench',
  init(ctx) {
    const book = browserCupBook();
    setCupBook(book);
    ctx.services.provide('uiCups', book);
  },
  dispose() { setCupBook(null); },
});
