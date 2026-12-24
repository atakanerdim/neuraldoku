import type { GameRecord } from '../game/events';
import type { Move } from './rules';

/** Notes stay on the device, and with them what undoes a note. */
export function movesOf({ events }: GameRecord): Move[] {
  const moves: Move[] = [];
  /** What an undo would take back, the last one at the end. */
  const history: ('digit' | 'note')[] = [];
  for (const event of events) {
    const t = Math.floor(event.t / 1000);
    if (event.type === 'place') moves.push([t, 'p', event.cell, event.digit]);
    else if (event.type === 'erase') moves.push([t, 'e', event.cell]);
    else if (event.type === 'hint') moves.push([t, 'h', event.cell, event.digit]);
    else if (event.type === 'check') moves.push([t, 'c']);
    else if (event.type === 'undo' && history.pop() === 'digit') moves.push([t, 'u']);

    if (event.type === 'place' || event.type === 'erase') history.push('digit');
    else if (event.type === 'note') history.push('note');
  }
  return moves;
}
