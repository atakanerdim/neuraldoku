/** The journey as a short film: every move gets its moment, and a surprise gets a longer one. */
import type { Hop, Journey } from './journey';
import type { Spot } from './land';

/** A film shows this many games at most; the older ones are in its head from the start. */
export const FILMED = 12;
/** Seconds for a step it expected, and for one that surprised it. */
const [PLAIN, SURPRISE] = [0.022, 0.5];
/** With many moves everything goes faster, so that no film takes longer than this. */
const LONGEST = 16;

export type Beat = Hop & {
  /** Counted from 1. */
  game: number;
  from: Spot;
  /** Both in seconds; the steps before the film take no time. */
  start: number;
  seconds: number;
};

export type Film = {
  beats: Beat[];
  /** So many games are in its head when the film starts. */
  before: number;
  /** When it is over, in seconds. */
  end: number;
};

export function filmOf({ from, games }: Journey): Film {
  const before = Math.max(0, games.length - FILMED);
  let spot = from;
  const beats = games.flatMap(({ hops }, game) =>
    hops.map((hop): Beat => {
      const seconds = game < before ? 0 : hop.surprise ? SURPRISE : PLAIN;
      const beat = { ...hop, game: game + 1, from: spot, start: 0, seconds };
      spot = hop.to;
      return beat;
    }),
  );
  const total = beats.reduce((sum, { seconds }) => sum + seconds, 0);
  const speed = Math.min(1, LONGEST / Math.max(LONGEST, total));
  let start = 0;
  for (const beat of beats) {
    beat.seconds *= speed;
    beat.start = start;
    start += beat.seconds;
  }
  return { beats, before, end: start };
}
