/** What the league's two texts, notice.ts and terms.ts, have in common. */

export type Language = 'en' | 'tr';

export type Part = { title: string; text?: string; items?: string[]; after?: string };
export type Text = { title: string; parts: Part[] };

/** Set in the build (vite.config.ts insists), so that the code names nobody. */
export const CONTROLLER = import.meta.env.VITE_LEAGUE_CONTROLLER;
export const CONTACT = import.meta.env.VITE_LEAGUE_CONTACT;
