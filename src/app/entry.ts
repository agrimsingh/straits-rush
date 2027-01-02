/** Decides before any engine code is fetched whether this device gets the game. */
import { showMobileNotice } from '../mobile/notice';
import { splash } from './splash';

// The mobile seam: replace this call to let phones and tablets in.
if (!showMobileNotice()) {
  import('./main').catch((err) => {
    console.error(err);
    const msg = String(err?.message ?? err);
    // Errors thrown while the engine's modules evaluate arrive here too; show those as they are.
    const lost = /dynamically imported module|module script failed|Unable to preload|Load failed|Failed to fetch|NetworkError/i.test(msg);
    if (!splash.fail(lost ? 'The game files did not download. Check your connection and reload.' : msg)) {
      const ui = document.getElementById('ui');
      if (ui) ui.textContent = `Straits Rush could not start: ${err?.message ?? err}`;
    }
  });
}
