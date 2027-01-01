// Written by e-r2/tiles.py in the site's data folder. e-r9/trim.py shrinks its normal and ORM maps.
export const ROUND = 'e-r9';
export type TileName = 'clad7' | 'clad9' | 'clad5' | 'rear' | 'fascia' | 'band' | 'beam' | 'span' | 'fin' | 'fins' | 'sal0' | 'tau0' | 'sal1' | 'tau1' | 'sal2' | 'tau2' | 'lobby' | 'drum' | 'render' | 'coat' | 'granite' | 'conc' | 'stone' | 'pave' | 'sheet' | 'louvre' | 'blocks' | 'door' | 'service' | 'grille' | 'front' | 'red' | 'green' | 'ti' | 'leaf' | 'gdark' | 'gdark2' | 'gsky' | 'gmix' | 'gfilm' | 'slats' | 'menu' | 'shelf' | 'dir' | 'signs' | 'fp' | 'hawkers' | 'library' | 'board' | 'board2' | 'screen';
/** Tiles stored neutral, to be coloured by the surface tint. */
export const TINTED = new Set<string>(['render', 'coat', 'granite', 'conc', 'stone', 'slats']);
