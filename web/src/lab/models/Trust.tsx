import { useMemo, useState } from 'react';
import type { PointerEvent } from 'react';
import { MODELS, predictionsFor } from '../../predict';
import type { Attempt } from '../../predict/types';
import { logLoss, MIN_TO_COMPARE } from '../../profile/analysis';
import { usePerson } from '../../profile/text';
import { formatPercent } from '../../ui/labels';
import { useSize } from '../../ui/motion';
import { formatCount } from '../../ui/words';
import { trustPath } from '../playerModels';
import { MindFace, mindColors, MINDS } from './minds';
import type { MindId } from './minds';
import styles from './Trust.module.css';

const HEIGHT = 220;
/** Before the first layout, and where there is none. */
const USUAL_WIDTH = 640;
/** Points drawn at most; more would not be seen. */
const POINTS = 240;
/** A change of its say this small is not worth telling. */
const SMALL = 0.02;

/** From the bottom up: first the one that counts most at the start. */
const VOTERS = ['elo', 'bkt', 'markov'] as const satisfies readonly MindId[];
/** Their places in the vote. */
const ORDER = VOTERS.map((id) =>
  MODELS.vote.startPlayer().voters.findIndex(({ model }) => model.id === id),
);

const percent = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1 });
const scoreOf = (model: 'vote' | 'elo', attempts: readonly Attempt[]) =>
  percent.format(Math.exp(-logLoss(predictionsFor(MODELS[model], attempts))));

/** Who earned more say with this player. */
function change(first: readonly number[], last: readonly number[]): string {
  const gains = VOTERS.map((id, i) => ({ id, gain: last[i]! - first[i]!, now: last[i]! }));
  const most = gains.reduce((a, b) => (b.gain > a.gain ? b : a));
  if (most.gain < SMALL) return 'So far nobody has earned more say than they had at the start.';
  if (most.id === 'elo')
    return 'Doku trusted Scout most from the start, and the moves have proved it right.';
  const { name } = MINDS[most.id];
  const gained = `${name} has gained the most: it was right in moments when Scout was not.`;
  return most.now > gains[0]!.now ? `${gained} By now Doku trusts it more than Scout.` : gained;
}

/** The vote behind every guess in the game: how much each opinion counts, move after move. */
export function Trust({ attempts }: { attempts: readonly Attempt[] }) {
  const { they, them, their } = usePerson();
  const [box, size] = useSize<HTMLDivElement>();
  const [asked, setAsked] = useState<number | null>(null);
  const path = useMemo(
    () => trustPath(attempts).map((weights) => ORDER.map((i) => weights[i]!)),
    [attempts],
  );
  const scores = useMemo(
    () =>
      attempts.length < MIN_TO_COMPARE
        ? null
        : { together: scoreOf('vote', attempts), alone: scoreOf('elo', attempts) },
    [attempts],
  );

  const width = size.width || USUAL_WIDTH;
  const last = path.length - 1;
  const x = (move: number) => (last === 0 ? 0 : (move / last) * width);
  const at = Math.min(asked ?? last, last);
  const now = path[at]!;

  const bands = useMemo(() => {
    const drawn = Math.min(POINTS, last + 1);
    const moves = Array.from({ length: drawn }, (_, i) =>
      Math.round((i / Math.max(1, drawn - 1)) * last),
    );
    const place = (move: number, height: number) =>
      `${((last === 0 ? 0 : move / last) * 100).toFixed(2)},${((1 - height) * 100).toFixed(2)}`;
    return VOTERS.map((id, i) => {
      const under = (move: number) => path[move]!.slice(0, i).reduce((a, b) => a + b, 0);
      const top = moves.map((move) => place(move, under(move) + path[move]![i]!));
      const bottom = moves.toReversed().map((move) => place(move, under(move)));
      return { id, points: [...top, ...bottom].join(' ') };
    });
  }, [path, last]);

  const ask = (event: PointerEvent) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    setAsked(Math.min(last, Math.max(0, Math.round(((event.clientX - left) / width) * last))));
  };

  return (
    <section className={styles.trust} aria-labelledby="trust">
      <h2 id="trust">Whom does Doku listen to?</h2>
      <p>
        Every guess about a move is a vote of its three advisers. After every move, whoever was
        right about {them} gets more say.
      </p>
      <div className={`paper ${styles.sheet}`}>
        <ul className={styles.now}>
          {VOTERS.map((id, i) => (
            <li key={id} className={mindColors(id)}>
              <MindFace id={id} />
              <span>
                <b>{formatPercent(now[i]!)}</b> {MINDS[id].name}
              </span>
            </li>
          ))}
        </ul>
        {last > 0 && (
          <>
            <div
              className={styles.river}
              ref={box}
              onPointerMove={ask}
              onPointerDown={ask}
              onPointerLeave={() => setAsked(null)}
              style={{ height: HEIGHT }}
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                role="img"
                aria-label={`How much each of them counted, from the first to the last of ${last} moves.`}
              >
                {bands.map(({ id, points }) => (
                  <polygon key={id} points={points} className={mindColors(id)} />
                ))}
              </svg>
              {asked !== null && <i className={styles.line} style={{ left: x(at) }} />}
            </div>
            <p className={styles.axis}>
              <span>{their} first move</span>
              <span aria-live="off">
                {asked === null ? `move ${formatCount(last)}` : `after move ${formatCount(at)}`}
              </span>
            </p>
          </>
        )}
        <p className={styles.result}>
          {last > 0
            ? change(path[0]!, path[last]!)
            : `At the start, Scout counts most. Once ${they} make a move, that can change.`}
          {scores &&
            ` Together they score ${scores.together}; Scout alone would score ${scores.alone}.`}
        </p>
        <details>
          <summary>How the vote works</summary>
          <p>
            Every guess about a move is an average of three chances: P(success) = the sum of weight
            · P(success) over the three models. After every move, each weight is multiplied by the
            chance its model had given to what then happened, and the weights are scaled to add up
            to 100% again. They start at{' '}
            {VOTERS.map((id, i) => `${formatPercent(path[0]![i]!)} for ${MINDS[id].name}`).join(
              ', ',
            )}
            . The start was chosen by hand: only Scout can judge kinds of moves that {they} never
            tried, so the others have to earn their say.
          </p>
        </details>
      </div>
    </section>
  );
}
