import { TECHNIQUES } from '../engine/techniques';
import type { Attempt, PlayerModel } from '../predict/types';
import { formatPercent, TECHNIQUE_NAMES, TECHNIQUE_NOTES } from '../ui/labels';
import { MIN_ATTEMPTS } from './analysis';
import type { SkillRow, Verdict } from './analysis';
import styles from './Profile.module.css';
import { capital, inSentence, usePerson } from './text';
import type { Person } from './text';

const verdicts = ({ them }: Person): Record<Verdict, string> => ({
  match: 'Prediction held',
  overrated: `Overestimated ${them}`,
  underrated: `Underestimated ${them}`,
  few: 'Too little data yet',
});

const range = ({ low, high }: SkillRow) => `${Math.round(low * 100)}–${formatPercent(high)}`;

type Props = {
  rows: readonly SkillRow[];
  model: PlayerModel;
  attempts: readonly Attempt[];
};

export function SkillTable({ rows, model, attempts }: Props) {
  const person = usePerson();
  const tracker = model.startPlayer();
  for (const attempt of attempts) tracker.observe(attempt);
  const unseen = TECHNIQUES.filter(({ id }) => !rows.some((r) => r.technique === id));

  return (
    <section className={styles.skills} aria-labelledby="skills-title">
      <h2 id="skills-title">{capital(person.name)}, technique by technique</h2>
      <div className={styles.scroll} role="group" aria-label="Techniques table" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Technique</th>
              <th scope="col" className={styles.plotColumn}>
                Predicted and actual
              </th>
              <th scope="col" className="number">
                Expected
              </th>
              <th scope="col" className="number">
                {capital(person.they)} did
              </th>
              <th scope="col" className="number">
                Attempts
              </th>
              <th scope="col" className="number">
                Next move
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.technique}>
                <th scope="row">
                  {TECHNIQUE_NAMES[row.technique]}
                  <small>{TECHNIQUE_NOTES[row.technique]}</small>
                </th>
                <td>
                  <RangePlot row={row} />
                  <small>{verdicts(person)[row.verdict]}</small>
                </td>
                <td className={`number ${styles.modelText}`}>{range(row)}</td>
                <td className={`number ${styles.playerText}`}>{formatPercent(row.actual)}</td>
                <td className="number">{row.attempts}</td>
                <td className={`number ${styles.modelText}`}>
                  {formatPercent(tracker.predict(row))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.soft}>
        “Next move” is the chance the model gives {person.their} next move with that technique. Rows
        with fewer than {MIN_ATTEMPTS} attempts get no verdict.
      </p>
      {unseen.length > 0 && (
        <p className={styles.soft}>
          Techniques {person.they} have not tried yet, with the model’s current guess:{' '}
          {unseen
            .map(
              ({ id }) => `${inSentence(id)} ${formatPercent(tracker.predict({ technique: id }))}`,
            )
            .join(', ')}
          .
        </p>
      )}
    </section>
  );
}

/** The horizontal axis is 0–100%. Hidden from screen readers: the next columns hold the same numbers. */
function RangePlot({ row }: { row: SkillRow }) {
  const mark = row.verdict === 'match' ? styles.matchFill : styles.playerFill;
  return (
    <svg
      viewBox="-1 0 102 32"
      preserveAspectRatio="none"
      className={styles.plot}
      aria-hidden="true"
    >
      <rect x="0" y="15" width="100" height="2" className={styles.lineFill} />
      <rect
        x={row.low * 100 - 0.5}
        y="4"
        width={(row.high - row.low) * 100 + 1}
        height="24"
        className={row.verdict === 'few' ? styles.faintBand : styles.band}
      />
      <rect x={row.actual * 100 - 1} y="0" width="2" height="32" className={mark} />
    </svg>
  );
}
