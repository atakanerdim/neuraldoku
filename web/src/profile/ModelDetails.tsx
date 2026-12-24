import type { ReactNode } from 'react';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { formatNumber } from '../lab/format';
import { MODELS, trackPlayer } from '../predict';
import { STARTING_PARAMETERS } from '../predict/parameters';
import type { Previous } from '../predict/markov';
import type { ModelId } from '../predict/types';
import { STARTING_WEIGHTS } from '../predict/vote';
import { formatPercent, TECHNIQUE_NAMES } from '../ui/labels';
import styles from './Profile.module.css';
import { capital, usePerson } from './text';
import type { Person } from './text';

type View = {
  explanation: ReactNode;
  columns: string[];
  cells: (technique: Technique) => string[];
};

const LAST: Record<Previous, string> = { first: 'none', failure: 'miss', success: 'success' };

/** The selected model's current inner state, read from its own tracker. */
function viewOf(
  modelId: ModelId,
  games: readonly GameRecord[],
  { they, them, their }: Person,
): View {
  const { baseline, markov, bkt, elo } = STARTING_PARAMETERS;
  switch (modelId) {
    case 'baseline':
      return {
        explanation: `Every technique has a fixed success chance. ${capital(their)} results do not change it.`,
        columns: ['Fixed chance'],
        cells: (t) => [formatPercent(baseline.techniques[t] ?? baseline.overall)],
      };
    case 'markov': {
      const tracker = trackPlayer(MODELS.markov, games);
      return {
        explanation: `The state of the chain is ${their} last result with this technique. The next chance depends only on that state; anything older is forgotten.`,
        columns: ['Last result', 'After a miss', 'After a success'],
        cells: (t) => {
          const rates = { ...markov.overall, ...markov.techniques[t] };
          return [
            LAST[tracker.last.get(t) ?? 'first'],
            formatPercent(rates.failure),
            formatPercent(rates.success),
          ];
        },
      };
    }
    case 'bkt': {
      const tracker = trackPlayer(MODELS.bkt, games);
      return {
        explanation: (
          <>
            Hidden state: {they} either know the technique or {they} do not. It is updated with
            Bayes’ rule after every result. P(success) = P(known) · (1 − slip) + P(not known) ·
            guess.
          </>
        ),
        columns: ['P(known)', 'Learn', 'Slip', 'Guess'],
        cells: (t) => {
          const { learn, slip, guess } = bkt.techniques[t] ?? bkt.overall;
          return [tracker.knownProbability(t), learn, slip, guess].map(formatPercent);
        },
      };
    }
    case 'elo': {
      const tracker = trackPlayer(MODELS.elo, games);
      return {
        explanation: (
          <>
            P(success) = sigmoid(overall skill + technique skill − difficulty). {capital(their)}{' '}
            overall skill is now {formatNumber(tracker.ability)}; a new player starts at 0. A
            surprising result moves the ratings a lot, an expected one only a little.
          </>
        ),
        columns: ['Technique skill', 'Difficulty'],
        cells: (t) => [
          formatNumber(tracker.skill(t)),
          formatNumber(elo.difficulty[t] ?? elo.usualDifficulty),
        ],
      };
    }
    case 'vote': {
      const { voters } = trackPlayer(MODELS.vote, games);
      return {
        explanation: (
          <>
            P(success) = the sum of weight · P(success) over three models. After every result, each
            weight is multiplied by the chance its model gave to that result, so the models that
            predict {them} well gain weight. With {them}, the weights are now{' '}
            {voters.map(({ model, weight }) => `${model.name} ${formatPercent(weight)}`).join(', ')}
            ; they start at {STARTING_WEIGHTS.map(formatPercent).join(', ')}.
          </>
        ),
        columns: voters.map(({ model }) => model.name),
        cells: (technique) =>
          voters.map(({ tracker }) => formatPercent(tracker.predict({ technique }))),
      };
    }
  }
}

type Props = {
  modelId: ModelId;
  games: readonly GameRecord[];
  rows: readonly { technique: Technique }[];
};

export function ModelDetails({ modelId, games, rows }: Props) {
  const person = usePerson();
  const { explanation, columns, cells } = viewOf(modelId, games, person);
  return (
    <details className={styles.details}>
      <summary>Technical details: {MODELS[modelId].name}</summary>
      <p>{explanation}</p>
      <div className={styles.scroll} role="group" aria-label="Model details table" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Technique</th>
              {columns.map((column) => (
                <th key={column} scope="col" className="number">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ technique }) => (
              <tr key={technique}>
                <th scope="row">{TECHNIQUE_NAMES[technique]}</th>
                {cells(technique).map((value, i) => (
                  <td key={columns[i]} className="number">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {STARTING_PARAMETERS.source === 'assumed' && (
        <p>
          The models’ starting values were chosen by hand, not learned from player data. So some of
          the misses in {person.their} first games come from those values, not from {person.them}.
        </p>
      )}
      {modelId !== 'baseline' && modelId !== 'vote' && (
        <p>
          <a href="#lab">Change this model’s numbers in the lab</a> and see how its estimate moves.
        </p>
      )}
      <p>
        The pink band is the 95% range of the success count, built from the chance the model gave
        each move (Poisson binomial). With ten techniques side by side, a row can fall outside its
        band by luck now and then even when the model is right.
      </p>
    </details>
  );
}
