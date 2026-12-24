import { useMemo, useState } from 'react';
import type { GameRecord } from '../../game/events';
import { MODELS, predictionsFor } from '../../predict';
import type { Prediction } from '../../predict';
import { attemptsOf } from '../../predict/attempts';
import type { ModelId } from '../../predict/types';
import {
  biggestMiss,
  calibration,
  isClearGap,
  logLoss,
  MIN_TO_COMPARE,
  skillRows,
} from '../../profile/analysis';
import { SkillRows } from '../../profile/SkillRows';
import { usePerson } from '../../profile/text';
import { formatPercent } from '../../ui/labels';
import { MOVES } from '../../ui/words';
import { formatNumber } from '../format';
import { Calibration } from './Calibration';
import { MIND_IDS, MindFace, mindColors, MINDS } from './minds';
import { ModelDetails } from './ModelDetails';
import styles from './Opinions.module.css';

const percent = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1 });

type Opinion = {
  id: ModelId;
  predictions: Prediction[];
  loss: number;
  /** The typical chance it gave to what then happened: the geometric mean. */
  score: number;
};

function verdict([best, second]: readonly Opinion[], them: string): string {
  const { name } = MINDS[best!.id];
  if (best!.id === 'baseline') {
    return `${name} leads, and it never looks at ${them}. So far the others have learned nothing useful.`;
  }
  const leads = `${name} knows ${them} best so far.`;
  return isClearGap(best!.predictions, second!.predictions)
    ? leads
    : `${leads} But ${MINDS[second!.id].name} is so close behind that it may be luck.`;
}

/** The four models side by side, and the player through the eyes of one of them. */
export function Opinions({ games }: { games: readonly GameRecord[] }) {
  const person = usePerson();
  const { name, they, them } = person;
  const attempts = useMemo(() => attemptsOf(games), [games]);
  const enough = attempts.length >= MIN_TO_COMPARE;
  const opinions = useMemo(() => {
    const all = MIND_IDS.map((id): Opinion => {
      const predictions = predictionsFor(MODELS[id], attempts);
      const loss = logLoss(predictions);
      return { id, predictions, loss, score: Math.exp(-loss) };
    });
    return enough ? all.sort((a, b) => a.loss - b.loss) : all;
  }, [attempts, enough]);
  const [selected, setSelected] = useState<ModelId>('elo');
  const { predictions } = opinions.find(({ id }) => id === selected)!;
  const rows = useMemo(() => skillRows(predictions), [predictions]);
  const bins = useMemo(() => calibration(predictions), [predictions]);
  const miss = biggestMiss(rows);

  // The scores lie close together, so the scale shows only their neighborhood.
  const scores = opinions.map(({ score }) => score);
  const low = Math.floor((Math.min(...scores) - 0.01) * 20) / 20;
  const high = Math.ceil((Math.max(...scores) + 0.01) * 20) / 20;

  return (
    <div className={styles.opinions}>
      <section aria-labelledby="best" className={styles.contest}>
        <h2 id="best">Who knows {name} best?</h2>
        <p>
          Before every move, each of the four says how likely {they} are to get it right. Its score
          is the chance it gave to what then really happened.
        </p>
        <fieldset className={`paper ${styles.minds}`}>
          <legend className="unseen">Look through the eyes of</legend>
          {opinions.map(({ id, score }) => (
            <label key={id} className={mindColors(id)}>
              <input
                type="radio"
                name="mind"
                checked={id === selected}
                onChange={() => setSelected(id)}
              />
              <span className={styles.mind}>
                <MindFace id={id} />
                <span className={styles.name}>
                  <b>{MINDS[id].name}</b> <small>{MINDS[id].proper}</small>
                </span>
                <span className={styles.idea}>
                  {MINDS[id].idea(person)}
                  {id === 'elo' && ' It picks the puzzles in the game.'}
                </span>
                {enough && (
                  <>
                    <span className={styles.lane} aria-hidden="true">
                      <span style={{ left: `${((score - low) / (high - low)) * 100}%` }} />
                    </span>
                    <b className={styles.score}>{percent.format(score)}</b>
                  </>
                )}
              </span>
            </label>
          ))}
          <p className={styles.result}>
            {enough
              ? verdict(opinions, them)
              : `They get a score once there are ${MIN_TO_COMPARE} moves. So far there are ${attempts.length}.`}
          </p>
          {enough && (
            <p className={styles.note}>
              A score of 50% is a coin flip. The lines run from {formatPercent(low)} to{' '}
              {formatPercent(high)}, because the four lie close together.
            </p>
          )}
        </fieldset>
      </section>

      <section aria-labelledby="eyes" className={`paper ${styles.eyes} ${mindColors(selected)}`}>
        <header>
          <MindFace id={selected} />
          <h2 id="eyes">
            What {MINDS[selected].name} expected of {name}
          </h2>
        </header>
        <p>
          {miss
            ? `It expected too ${miss.verdict === 'overrated' ? 'much' : 'little'} on ${MOVES[miss.technique].many}. `
            : ''}
          The bar is where {person.their} score should land if it is right, and the green tile is
          where it did.
        </p>
        <SkillRows rows={rows} voice="it" />
        <Calibration bins={bins} />
        <ModelDetails
          modelId={selected}
          games={games}
          rows={rows}
          loss={enough ? formatNumber(opinions.find(({ id }) => id === selected)!.loss) : null}
        />
      </section>
    </div>
  );
}
