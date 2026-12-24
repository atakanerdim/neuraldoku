import { MODELS, predictionsFor } from '../predict';
import type { Attempt, ModelId } from '../predict/types';
import { formatPercent } from '../ui/labels';
import { logLoss, MIN_TO_COMPARE } from './analysis';
import styles from './Profile.module.css';
import { usePerson } from './text';
import type { Person } from './text';

const ideas = ({ they, them, their }: Person): Record<ModelId, string> => ({
  baseline: `Does not know ${them}; says the same number to everyone.`,
  markov: `Looks only at ${their} last result with that technique.`,
  bkt: `Tries to work out whether ${they} know the technique.`,
  elo: `Rates ${them} and the technique, as in chess.`,
  vote: `Listens to the last three, most to the one that predicts ${them} best.`,
});

const lossFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

type Props = {
  attempts: readonly Attempt[];
  selected: ModelId;
  onSelect: (id: ModelId) => void;
};

export function ModelComparison({ attempts, selected, onSelect }: Props) {
  const person = usePerson();
  const enough = attempts.length >= MIN_TO_COMPARE;
  return (
    <section className={styles.panel} aria-labelledby="models-title">
      <h2 id="models-title">Four models and a vote</h2>
      <p>Pick one to see {person.self} through its eyes.</p>
      <ul className={styles.models}>
        {Object.values(MODELS).map((model) => {
          const loss = logLoss(predictionsFor(model, attempts));
          return (
            <li key={model.id}>
              <button
                type="button"
                aria-pressed={model.id === selected}
                onClick={() => onSelect(model.id)}
              >
                {model.name}
              </button>
              <p>
                {ideas(person)[model.id]}
                {enough && (
                  <small>
                    Chance given to what happened: {formatPercent(Math.exp(-loss))} (log loss{' '}
                    {lossFormat.format(loss)})
                  </small>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      <p className={styles.soft}>
        {enough
          ? `A higher chance and a lower log loss mean better predictions. A model that cannot beat the baseline has learned nothing from ${person.them}. This is one player’s record, so small differences may be luck.`
          : `Comparing the models takes ${MIN_TO_COMPARE} attempts; ${person.they} have ${attempts.length} so far.`}
      </p>
    </section>
  );
}
