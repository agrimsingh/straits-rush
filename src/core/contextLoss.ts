/** State of the central handler for a lost WebGL context (src/app/contextLoss.ts). */
declare module './events' { interface AppEvents { 'gl:lost': { message: string } } }

export const contextLoss = {
  /** True when losing the context stops the game and asks for a reload. */
  guarded: false,
  /** True in live play, automated runs included: systems may drop CPU copies of data held on the GPU. */
  canRelease: false,
  /** True from the first loss on, also after the browser restores the context. */
  lost: false,
};
