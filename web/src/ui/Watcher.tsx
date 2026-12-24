/** Doku during the game: it watches the board and comments on the pace. */
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import { clash, colOf, rowOf } from '../engine/grid';
import type { GameRecord } from '../game/events';
import type { Progress } from '../game/race';
import type { GameSession } from '../game/session';
import { attemptsInGame } from '../predict/attempts';
import { leadAt, rivalTime } from '../predict/rounds';
import { lastTempo } from '../predict/stuck';
import type { Pace, Tempo } from '../predict/stuck';
import styles from './GameScreen.module.css';
import { formatMinutes, formatRange } from './labels';
import { useClock } from './Lanes';
import { filledUp, hasAlready, MOVES, plural, standing } from './words';

/**
 * About the pace of the last move. A word about right or wrong would give a mistake away, so there
 * is one only for a digit that the board already marks.
 */
const LINES: Record<Tempo, readonly string[]> = {
  quick: [
    'Whoa, that was quick.',
    'You did not even blink.',
    'You had that one ready.',
    'Hey, slow down!',
    'I had barely sat down.',
  ],
  usual: [
    'Your usual pace.',
    'That took as long as I thought.',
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
    ? 'A race! First one done wins.'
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
  if (race) return [says, 'Same board, same clock.'];
  if (!forecast) return [says, 'I guess your moves, too.'];
  return [says, `Likely ${formatRange(forecast.low, forecast.high)}. I guess your moves, too.`];
}

type Props = {
  session: GameSession;
  pace: Pace;
  rival: Progress[] | null;
  filled: number;
  /** The cell it looks at. */
  selected: number;
  /** Cells whose digit a hint has shown to be wrong. */
  wrong: readonly number[];
  /** What else is on the screen: an open hint, or a full board with mistakes. */
  about: 'hint' | 'full' | null;
  /** The player looks stuck, and these answer its offer. */
  offer: OfferProps | false;
};

export function Watcher(props: Props) {
  const { session, pace, rival, filled, selected, wrong, about, offer } = props;
  const elapsed = useClock(session);
  const { record, state } = session;
  const placed = record.events.filter((event) => event.type === 'place');
  const last = placed.at(-1);
  const sealed = attemptsInGame(record).length;
  const [greeting, note] = opening(record);

  const say = (): [Mood, string] => {
    if (state.status === 'completed') return ['glad', 'Done! Now let us see my guesses.'];
    if (state.status === 'paused') return ['sleep', 'Wake me when you are back.'];
    if (about === 'hint') return ['calm', 'Here, look at this.'];
    if (about === 'full') return ['hmm', 'Full, but something is off.'];
    // Digits taken back leave the board as it was before the first one.
    if (!last || filled === 0) return ['calm', greeting];
    const itsTime = rivalTime(record);
    if (itsTime !== null && elapsed >= itsTime && last.t < itsTime)
      return ['smug', record.race ? 'I am done! Take your time.' : 'That was my guess. Go on.'];
    if (state.values[last.cell] !== last.digit) return ['hmm', 'Changed your mind?'];
    // As on the board, a digit known to be wrong is to blame for its clashes itself.
    const known = state.values.map((digit, cell) => (wrong.includes(cell) ? 0 : digit));
    const problem = clash(known, last.cell, last.digit);
    if (problem) return ['hmm', `Hey, ${hasAlready(problem.kind, last.digit)}`];
    // What it said before the break is old news.
    const latest = record.events.findLast(({ type }) => type === 'place' || type === 'resume');
    if (latest?.type === 'resume') return ['glad', 'There you are. Your move.'];
    const lead = leadAt(record, rival, filled, elapsed);
    if (lead !== null) {
      // While the player was thinking.
      if (lead < 0 && leadAt(record, rival, filled, last.t)! > 0)
        return ['smug', 'I just passed you.'];
      if (filled % 5 === 0 && Math.abs(lead) > 1)
        return [lead > 0 ? 'hmm' : 'smug', standing(lead)];
    }
    const feat = filledUp(known, last.cell);
    if (feat) return ['wow', feat];
    const tempo = lastTempo(record, pace) ?? 'usual';
    return [MOODS[tempo], LINES[tempo][placed.length % LINES[tempo].length]!];
  };
  const [mood, line] = say();

  return (
    <>
      <span className={styles.watcher}>
        <Doku
          lead
          mood={offer ? 'hmm' : mood}
          look={{ x: (colOf(selected) - 4) / 5, y: 0.35 + rowOf(selected) / 14 }}
          jumps={offer ? 1 : 0}
        />
      </span>
      {offer ? (
        <Offer {...offer} />
      ) : (
        <p className={`paper ${styles.bubble}`}>
          <strong key={line}>{line}</strong>
          <small>{sealed > 0 ? `${plural(sealed, 'guess', 'guesses')} face down` : note}</small>
        </p>
      )}
    </>
  );
}

type OfferProps = { onAccept: () => void; onDecline: () => void };

/** Neither stops the game nor takes focus, and leaves the board and the digits free. */
function Offer({ onAccept, onDecline }: OfferProps) {
  return (
    <section className={`paper ${styles.bubble} ${styles.offer}`} aria-label="Hint offer">
      <strong>
        <span>Stuck? </span>Want a hint?
      </strong>
      <div>
        <button type="button" className="primary" aria-label="Yes, show a hint" onClick={onAccept}>
          Yes
        </button>
        <button type="button" aria-label="No, thanks" onClick={onDecline}>
          No
        </button>
      </div>
    </section>
  );
}
