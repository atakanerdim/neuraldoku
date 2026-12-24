/** Doku during the game: it watches the board and comments on the pace. */
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import { colOf, rowOf } from '../engine/grid';
import type { GameRecord } from '../game/events';
import { filledAt } from '../game/race';
import type { Progress } from '../game/race';
import type { GameSession } from '../game/session';
import { attemptsInGame } from '../predict/attempts';
import { rivalTime } from '../predict/rounds';
import { lastTempo } from '../predict/stuck';
import type { Pace, Tempo } from '../predict/stuck';
import styles from './GameScreen.module.css';
import { formatMinutes, formatRange } from './labels';
import { useClock } from './Lanes';
import { MOVES, plural } from './words';

/** About the pace only: a word about right or wrong would give a mistake away. */
const LINES: Record<Tempo, readonly string[]> = {
  quick: [
    'Whoa, that was quick.',
    'You did not even blink.',
    'Faster than I thought.',
    'Hey, slow down!',
    'I had barely sat down.',
  ],
  usual: [
    'As I thought.',
    'Right on my clock.',
    'I saw that pace coming.',
    'Mm-hm.',
    'Just like you.',
  ],
  slow: [
    'That one took a while.',
    'Tricky corner, was it?',
    'I had you faster there.',
    'No rush.',
    'I was about to nod off.',
  ],
};
const MOODS: Record<Tempo, Mood> = { quick: 'wow', usual: 'smug', slow: 'hmm' };

/** What it says before the first digit, and what there is to know about this puzzle. */
function opening({ race, forecast, choice, broke, daily }: GameRecord): [string, string] {
  const says = race
    ? 'Same board, same clock. Go!'
    : forecast
      ? `I say ${formatMinutes(forecast.expected)}.`
      : 'Go on, I am watching.';
  if (choice?.trying)
    return [
      says,
      `New to you: ${choice.trying.map((id) => MOVES[id].name.toLowerCase()).join(', ')}.`,
    ];
  if (broke) return [says, 'My own network got this one wrong.'];
  if (daily) return [says, 'Everyone gets this one today.'];
  if (race || !forecast) return [says, 'I guess your moves, too.'];
  return [says, `Likely ${formatRange(forecast.low, forecast.high)}. I guess your moves, too.`];
}

type Props = {
  session: GameSession;
  pace: Pace;
  rival: Progress[] | null;
  filled: number;
  /** The cell it looks at. */
  selected: number;
  /** What else is on the screen: an open hint, an offer of one, or a full board with mistakes. */
  about: 'hint' | 'offer' | 'full' | null;
};

export function Watcher({ session, pace, rival, filled, selected, about }: Props) {
  const elapsed = useClock(session);
  const { record, state } = session;
  const last = record.events.findLast(({ type }) => type === 'place');
  const sealed = attemptsInGame(record).length;
  const [greeting, note] = opening(record);

  const say = (): [Mood, string] => {
    if (state.status === 'completed') return ['glad', 'Done! Now let us see my guesses.'];
    if (state.status === 'paused') return ['sleep', 'Wake me when you are back.'];
    if (about === 'hint') return ['calm', 'Here, look at this.'];
    if (about === 'full') return ['hmm', 'Full, but something is off.'];
    if (about === 'offer') return ['hmm', 'Stuck? I could drop a hint.'];
    // Digits taken back leave the board as it was before the first one.
    if (!last || filled === 0) return ['calm', greeting];
    const itsTime = rivalTime(record);
    if (itsTime !== null && elapsed >= itsTime && last.t < itsTime)
      return ['smug', record.race ? 'I am done! Take your time.' : 'That was my guess. Go on.'];
    const lead = rival ? filled - filledAt(rival, last.t) : 0;
    if (filled % 5 === 0 && Math.abs(lead) > 1)
      return lead > 0
        ? ['hmm', `You are ${lead} digits ahead of me.`]
        : ['smug', `I am ${-lead} digits ahead of you.`];
    const tempo = lastTempo(record, pace) ?? 'usual';
    return [MOODS[tempo], LINES[tempo][filled % LINES[tempo].length]!];
  };
  const [mood, line] = say();

  return (
    <>
      <span className={styles.watcher}>
        <Doku mood={mood} look={{ x: (colOf(selected) - 4) / 5, y: 0.35 + rowOf(selected) / 14 }} />
      </span>
      <p className={`paper ${styles.bubble}`}>
        <strong key={line}>{line}</strong>
        <small>{sealed > 0 ? `${plural(sealed, 'guess', 'guesses')} face down` : note}</small>
      </p>
    </>
  );
}
