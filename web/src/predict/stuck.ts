/**
 * Is the player stuck right now? A hidden Markov model with two hidden states.
 *
 * Hidden state: the player is either making progress or stuck. We cannot see it; each second we
 * see only what they did: placed a digit, undid or erased, took a note, or nothing. A stuck
 * player places fewer digits and undoes more; a growing silence makes being stuck more likely.
 *
 * Time is measured in the player's own move length (`Pace`), not in seconds: a minute of silence
 * is normal while looking for an X-wing, but not for a hidden single.
 *
 * `MOVE_SECONDS` was measured on people, though not on players of this game. ASSUMPTION: every
 * other number in this file was chosen by hand.
 */
import { candidatesOf } from '../engine/grid';
import type { Level } from '../engine/difficulty';
import { easiestMove } from '../engine/techniques';
import type { MoveKind } from '../engine/techniques';
import type { GameEvent, GameRecord } from '../game/events';
import { apply, correctPart, replay } from '../game/state';
import type { GameState } from '../game/state';

/** If any number below or the computation changes, this name changes too. */
export const STUCK_MODEL = 'stuck-hmm-3';

/** Time step: every second of active time. */
const TICK = 1000;

/**
 * Mean time per digit (seconds) of practiced players, by what the easiest next digit needs:
 * ml/reports/human-times.md, section 2.
 */
export const MOVE_SECONDS: Record<MoveKind, number> = {
  'box-single': 6,
  'line-single': 24,
  'naked-single': 107,
  advanced: 161,
};

/**
 * The first digit takes a practiced player at least this long (seconds): they read the whole
 * board first. On an untouched board an offer comes after about four times as long.
 */
export const FIRST_MOVE_SECONDS: Record<Level, number> = {
  easy: 15,
  'easy-plus': 18,
  medium: 20,
  hard: 30,
  expert: 45,
};

/**
 * For the offer, no move counts as longer than this (seconds). On a hard move people are busy
 * with notes, not silent: the measured games have no pause of over a minute. So a practiced
 * player gets an offer after at most three minutes of silence, a new player after six.
 */
const LONGEST_SILENT_MOVE = 30;

/** Expected number of events within one move length. */
type Rates = { place: number; doubt: number; note: number };
export const FLOWING: Rates = { place: 1, doubt: 0.05, note: 0.5 };
export const STUCK: Rates = { place: 0.15, doubt: 0.2, note: 0.25 };

/** Rate of switching state within one move length. */
export const GETTING_STUCK = 0.05;
export const RECOVERING = 0.1;

/** Chance of being stuck at the start of the game and after a hint. */
export const START = 0.1;

/** What is seen in one second: one of the events, or silence. */
export type Observation = keyof Rates | 'silence';

function likelihood(rates: Rates, seen: Observation, moves: number): number {
  const total = rates.place + rates.doubt + rates.note;
  const silence = Math.exp(-total * moves);
  return seen === 'silence' ? silence : (1 - silence) * (rates[seen] / total);
}

/**
 * One step of the filter: the state may have changed, then Bayes' rule takes in what was seen.
 * `moves` is the length of the step, in move lengths.
 */
export function filterStep(stuck: number, seen: Observation, moves: number): number {
  const before =
    stuck * Math.exp(-RECOVERING * moves) + (1 - stuck) * (1 - Math.exp(-GETTING_STUCK * moves));
  const ifStuck = before * likelihood(STUCK, seen, moves);
  const ifFlowing = (1 - before) * likelihood(FLOWING, seen, moves);
  return ifStuck / (ifStuck + ifFlowing);
}

/** The player's pace. With `slowness` 2, moves take twice as long as for a practiced player. */
export type Pace = { slowness: number; moves: number };
export const NEW_PLAYER: Pace = { slowness: 2, moves: 0 };

/** A player with no moves yet counts as having made this many at the expected pace. */
const PRIOR_MOVES = 5;
/** Length of the running average: once a player speeds up, old moves are forgotten. */
const PACE_MEMORY = 100;
/** Times are capped at this multiple of the expected one; a move spent stuck must not skew pace. */
const LONGEST_RATIO = 4;

/** How long a digit took, and what the easiest next digit needed at that moment. */
export type DigitTime = { seconds: number; kind: MoveKind };

function updatePace({ slowness, moves }: Pace, { seconds, kind }: DigitTime): Pace {
  const ratio = Math.min(seconds / MOVE_SECONDS[kind], LONGEST_RATIO * slowness);
  const weight = 1 / (Math.min(moves, PACE_MEMORY) + PRIOR_MOVES + 1);
  return { slowness: slowness + weight * (ratio - slowness), moves: moves + 1 };
}

/**
 * Collects the times between consecutive digits. The time before the first digit, spent reading
 * the board, and stretches in which help was given are left out.
 */
export class DigitTimer {
  private from: number | null = null;

  /** `before`: the game when the event happened. */
  observe(event: GameEvent, before: GameState): DigitTime | null {
    if (event.type === 'hint' || event.type === 'check') this.from = null;
    if (event.type !== 'place') return null;
    const { from } = this;
    this.from = event.t;
    if (from === null) return null;
    return { seconds: (event.t - from) / 1000, kind: easiestMoveOf(before) };
  }
}

class PaceMeter {
  pace: Pace;
  private readonly timer = new DigitTimer();

  constructor(pace: Pace) {
    this.pace = pace;
  }

  observe(event: GameEvent, before: GameState) {
    const time = this.timer.observe(event, before);
    if (time) this.pace = updatePace(this.pace, time);
  }
}

/** Judged by the whole board, not by the cell the player fills: so were the measured times. */
const easiestMoveOf = (state: GameState) => easiestMove(candidatesOf(correctPart(state)));

/** How the last digit compared with the player's usual pace; never whether it was right. */
export type Tempo = 'quick' | 'usual' | 'slow';

/** Null if the last digit was the first one, or if help came in between. */
export function lastTempo(record: GameRecord, pace: Pace): Tempo | null {
  const last = lastPlace(record.events);
  const before = record.events.slice(0, last);
  const from = before.findLast(
    ({ type }) => type === 'place' || type === 'hint' || type === 'check',
  );
  if (from?.type !== 'place') return null;
  const kind = easiestMoveOf(replay({ ...record, events: before }));
  const seconds = (record.events[last]!.t - from.t) / 1000;
  const ratio = seconds / (MOVE_SECONDS[kind] * pace.slowness);
  if (ratio < 0.6) return 'quick';
  return ratio > 1.7 ? 'slow' : 'usual';
}

/** Learns the player's pace from their games, given oldest first. `start`: what was known before. */
export function learnPace(games: readonly GameRecord[], start: Pace = NEW_PLAYER): Pace {
  return games.reduce((pace, game) => {
    const meter = new PaceMeter(pace);
    let state = replay({ ...game, events: [] });
    for (const event of game.events) {
      meter.observe(event, state);
      state = apply(state, event);
    }
    return meter.pace;
  }, start);
}

/** Deliberately ignores that a digit is wrong: an offer must not give the mistake away. */
function observationOf(event: GameEvent): Exclude<Observation, 'silence'> | null {
  switch (event.type) {
    case 'place':
    case 'note':
      return event.type;
    case 'erase':
    case 'undo':
      return 'doubt';
    default:
      return null;
  }
}

/** If several events fall in one second, the most telling one counts. */
const PRIORITY: readonly Observation[] = ['silence', 'note', 'doubt', 'place'];

const secondsForNextMove = (state: GameState): number =>
  Math.min(MOVE_SECONDS[easiestMoveOf(state)], LONGEST_SILENT_MOVE);

/** One second of the game: what was seen, and its length in the player's own moves. */
export type Tick = { seen: Observation; moves: number };
/** `tick` is null while the player reads a hint: that second says nothing about being stuck. */
type OnTick = (t: number, tick: Tick | null) => void;

/** Follows a game second by second through its event log. Used for live and past games alike. */
export class StuckTracker {
  /** Chance of being stuck. */
  stuck = START;
  private readonly meter: PaceMeter;
  private state: GameState;
  private moveSeconds: number;
  private readonly firstMoveSeconds: number;
  private started = false;
  private read = 0;
  private ticks = 0;
  private seen: Observation = 'silence';
  /** A hint was shown: until the player plays again, silence does not count as being stuck. */
  private helped = false;

  constructor(record: GameRecord, pace: Pace) {
    this.meter = new PaceMeter(pace);
    this.state = replay({ ...record, events: [] });
    this.moveSeconds = secondsForNextMove(this.state);
    this.firstMoveSeconds = FIRST_MOVE_SECONDS[record.puzzle.level];
  }

  /** False while the player has just acted and `stuck` does not take it into account yet. */
  get settled() {
    return this.seen === 'silence';
  }

  /** Reads the new events in the log and processes the seconds completed up to `elapsed`. */
  update(events: readonly GameEvent[], elapsed: number, onTick?: OnTick) {
    for (; this.read < events.length; this.read++) {
      const event = events[this.read]!;
      this.closeTicks(event.t, onTick);
      this.observe(event);
    }
    this.closeTicks(elapsed, onTick);
  }

  private observe(event: GameEvent) {
    this.meter.observe(event, this.state);
    this.state = apply(this.state, event);
    if (event.type === 'hint' || event.type === 'check') {
      this.helped = true;
      this.stuck = START;
      this.seen = 'silence';
      return;
    }
    const seen = observationOf(event);
    if (seen === null) return;
    if (PRIORITY.indexOf(seen) > PRIORITY.indexOf(this.seen)) this.seen = seen;
    if (seen === 'place') this.started = true;
    if (seen !== 'note') this.helped = false;
    if (seen !== 'note') this.moveSeconds = secondsForNextMove(this.state);
  }

  private closeTicks(until: number, onTick?: OnTick) {
    while ((this.ticks + 1) * TICK <= until) {
      this.ticks++;
      let tick: Tick | null = null;
      if (!this.helped) {
        const seconds = this.started
          ? this.moveSeconds
          : Math.max(this.moveSeconds, this.firstMoveSeconds);
        const moves = TICK / 1000 / (seconds * this.meter.pace.slowness);
        this.stuck = filterStep(this.stuck, this.seen, moves);
        tick = { seen: this.seen, moves };
      }
      this.seen = 'silence';
      onTick?.(this.ticks * TICK, tick);
    }
  }
}

/** Chance of being stuck at each active second of the game. `pace` comes from the earlier games. */
export function stuckTimeline(record: GameRecord, pace: Pace): { t: number; stuck: number }[] {
  const tracker = new StuckTracker(record, pace);
  const points: { t: number; stuck: number }[] = [];
  tracker.update(record.events, record.events.at(-1)?.t ?? 0, (t) =>
    points.push({ t, stuck: tracker.stuck }),
  );
  return points;
}

/**
 * Offer threshold. If interrupting for nothing is four times as harmful as leaving a stuck player
 * waiting, an offer pays off only once the chance reaches 4 / (4 + 1).
 */
export const OFFER_THRESHOLD = 0.8;
/** A player who declines this many times gets no more offers in that game. */
const MOST_DECLINES = 2;

/** True if none was offered since the last digit and the player has not turned offers off. */
export function mayOffer(events: readonly GameEvent[]): boolean {
  if (events.filter((e) => e.type === 'decline').length >= MOST_DECLINES) return false;
  return events.findLastIndex((e) => e.type === 'offer') <= lastPlace(events);
}

/** Is there an offer not yet accepted, declined or passed over by placing a digit? */
export function offerIsOpen(events: readonly GameEvent[]): boolean {
  const answer = events.findLastIndex(
    (e) => e.type === 'hint' || e.type === 'check' || e.type === 'decline',
  );
  return events.findLastIndex((e) => e.type === 'offer') > Math.max(answer, lastPlace(events));
}

const lastPlace = (events: readonly GameEvent[]) => events.findLastIndex((e) => e.type === 'place');
