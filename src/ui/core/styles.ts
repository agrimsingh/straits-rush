/**
 * Cascade order of the stylesheets the UI loads up front. Several of them style the same selectors with equal
 * weight, so the later one wins: `impact.css` has to come before the screen sheets that refine it.
 * Importing them all here keeps that order fixed however the bundler splits the code into chunks.
 * A new sheet that is loaded with the UI belongs in this list. Sheets loaded on demand do not.
 */
import '../brand/theme.css';
import '../redesign/impact.css';
import '../system/system.css';
import '../redesign/system/system.css';
import '../menus/menus.css';
import '../redesign/event.css';
import '../redesign/driver.css';
import '../redesign/home.css';
import '../redesign/loading.css';
import '../redesign/results/results.css';
import '../hud/glide.css';
import '../hud/hud.css';
import '../edge/edge.css';
import '../system/overlay.css';
import '../redesign/system/toasts.css';
import '../safeguards/recovery.css';
