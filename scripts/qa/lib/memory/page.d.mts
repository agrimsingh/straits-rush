export const SCREENS: { path: string[]; expected: string[]; track: string; loading: string; ended: string[]; paused: string };
export const SELECTORS: { click: Record<string, string>; steps: { screen: string; selector: string; as: string }[]; screen: string; notice: string; dismiss: string; loadError: string; boot: string; bootError: string; bootWhy: string };
export const TEXT: Record<'passingError' | 'bootError' | 'launchFailed' | 'dismiss' | 'avoid', string>;
export const PROBE: string;
export const STATE: string;
export const ENV: string;
export const END: string;
export function locateExpr(what: object, preboot?: boolean): string;
