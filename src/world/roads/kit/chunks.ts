// Paired LOD0 channels for kerbside detail. The runtime draws the fine mesh near the focus and the coarse one beyond.
export const FINE = 'solid:flat:kerb:close', COARSE = 'solid:flat:kerb:far';
/** Side of one chunk in metres; matches the runtime grid. Split geometry on it so both levels switch together. */
export const CHUNK = 64;
