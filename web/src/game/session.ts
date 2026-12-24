import { candidatesOf } from '../engine/grid';
import { deduceNext } from '../engine/techniques';
import type { Step } from '../engine/techniques';
import type { GameEvent, GameRecord, HintStage } from './events';
import { apply, correctPart, eventsFor, replay } from './state';
import type { Action, GameState } from './state';

export type Help =
  /** `candidates`: the candidates before the first step. */
  | { kind: 'steps'; steps: Step[]; candidates: readonly number[] }
  | { kind: 'wrong'; cells: number[] }
  /** The techniques the engine knows are not enough on this board. */
  | { kind: 'none' };

export const isFinished = (record: GameRecord) =>
  record.events.some((e) => e.type === 'complete' || e.type === 'abandon');

let sessions = 0;

/** The screen calls `tick` every second. After a gap this long (ms), the device must have slept. */
const SLEPT = 30_000;

/** The game in progress: runs the clock, logs every move and notifies the screen. */
export class GameSession {
  /** Tells the sessions of one game apart. */
  readonly key = ++sessions;
  record: GameRecord;
  state: GameState;
  /** For measuring the time since the last event while the clock is running. */
  private since: number | null;
  /** When the device was last known to be awake; null while no screen calls `tick`. */
  private awake: number | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly save: (record: GameRecord) => void;
  private readonly now: () => number;

  constructor(
    record: GameRecord,
    save: (record: GameRecord) => void,
    now: () => number = () => performance.now(),
  ) {
    const state = replay(record);
    // The tab closed before it could pause; time spent closed does not count. Saved only with the
    // next move: the game may be going on in another window.
    const events: GameEvent[] =
      record.events.length > 0 && state.status === 'playing'
        ? [{ t: state.elapsed, type: 'pause' }]
        : [];
    this.record = { ...record, events: [...record.events, ...events] };
    this.state = events.reduce(apply, state);
    this.save = save;
    this.now = now;
    this.since = null;
    if (record.events.length === 0) {
      this.since = now();
      save(record);
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  private hasSlept = () => this.awake !== null && this.now() - this.awake > SLEPT;

  /** Time asleep does not count. */
  elapsed = () => {
    if (this.since === null) return this.state.elapsed;
    const until = this.hasSlept() ? this.awake! : this.now();
    return this.state.elapsed + Math.round(until - this.since);
  };

  /** Pauses a game that a sleeping device left running: the page need not hear of the sleep. */
  tick() {
    if (this.hasSlept()) this.pause();
    this.awake = this.now();
  }

  act(action: Action) {
    this.push(eventsFor(this.state, action, this.elapsed()));
  }

  pause() {
    if (this.state.status === 'playing') this.push([{ t: this.elapsed(), type: 'pause' }]);
  }

  resume() {
    if (this.state.status === 'paused') this.push([{ t: this.elapsed(), type: 'resume' }]);
  }

  abandon() {
    if (!isFinished(this.record)) this.push([{ t: this.elapsed(), type: 'abandon' }]);
  }

  help(): Help | null {
    if (this.state.status !== 'playing') return null;
    const { values, solution } = this.state;
    const wrong = values.flatMap((d, c) => (d !== 0 && d !== solution[c] ? [c] : []));
    if (wrong.length > 0) {
      this.push([{ t: this.elapsed(), type: 'check', wrong }]);
      return { kind: 'wrong', cells: wrong };
    }
    const candidates = candidatesOf(correctPart(this.state));
    const steps = deduceNext(candidates);
    if (!steps) return { kind: 'none' };
    const { cell, digit } = steps.at(-1)!.placement!;
    const techniques = steps.map((s) => s.technique);
    this.push([{ t: this.elapsed(), type: 'hint', techniques, cell, digit, stage: 'where' }]);
    return { kind: 'steps', steps, candidates };
  }

  /** The open hint shows its view number `index` (0 is the opening one); logged the first time. */
  reveal(index: number, step: number, stage: HintStage) {
    const { events } = this.record;
    const opened = events.findLastIndex((e) => e.type === 'hint');
    const revealed = events.slice(opened + 1).filter((e) => e.type === 'reveal').length;
    if (this.state.status === 'playing' && opened >= 0 && index > revealed)
      this.push([{ t: this.elapsed(), type: 'reveal', step, stage }]);
  }

  /** The player looks stuck: logs the hint offer. */
  offer(stuck: number, model: string) {
    if (this.state.status === 'playing')
      this.push([{ t: this.elapsed(), type: 'offer', stuck, model }]);
  }

  decline() {
    if (this.state.status === 'playing') this.push([{ t: this.elapsed(), type: 'decline' }]);
  }

  private push(events: GameEvent[]) {
    if (events.length === 0) return;
    this.state = events.reduce(apply, this.state);
    this.record = { ...this.record, events: [...this.record.events, ...events] };
    this.since = this.state.status === 'playing' ? this.now() : null;
    if (this.awake !== null) this.awake = this.now();
    this.save(this.record);
    for (const listener of this.listeners) listener();
  }
}
