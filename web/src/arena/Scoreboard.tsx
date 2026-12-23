import styles from './Arena.module.css';
import { CONTESTANTS } from './contestants';
import { PUZZLE_SETS } from './puzzleSets';
import { PUBLISHED } from './published';
import report from './results.json';
import { formatDuration, NAMES, SET_NAMES } from './text';

/** A percentage with a bar under it, on a scale from 0 to 100. */
function Share({ percent, who }: { percent: number; who?: string }) {
  return (
    <>
      <strong>{Math.round(percent)}%</strong>
      <span className={styles.track} aria-hidden="true">
        <span data-who={who} style={{ width: `${percent}%` }} />
      </span>
    </>
  );
}

export function Scoreboard() {
  const { tool, puzzlesPerSet, results } = report;
  return (
    <section className={styles.section}>
      <h2>Measured: {puzzlesPerSet} puzzles of each kind</h2>
      <p>
        Share of puzzles solved, and the typical (median) time for one puzzle. Every solver got the
        same puzzles, and the same rule check judged every answer.
      </p>
      <div className="table-wrap">
        <table className={styles.scores}>
          <thead>
            <tr>
              <th scope="col">Puzzles</th>
              {CONTESTANTS.map((who) => (
                <th scope="col" key={who}>
                  {NAMES[who]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PUZZLE_SETS.map((set) => (
              <tr key={set}>
                <th scope="row">{SET_NAMES[set]}</th>
                {CONTESTANTS.map((who) => (
                  <td key={who}>
                    <Share percent={(100 * results[set][who].solved) / puzzlesPerSet} who={who} />
                    <small>{formatDuration(results[set][who].medianMs)}</small>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={styles.notes}>
        <li>
          Techniques solves every puzzle of the game because the game only keeps puzzles it can
          solve. Sudoku-Extreme was not chosen that way.
        </li>
        <li>
          <a href="https://huggingface.co/datasets/sapientinc/sudoku-extreme-1k">Sudoku-Extreme</a>{' '}
          is a research benchmark, mostly of puzzles that fans collected for being very hard. We use
          the first {puzzlesPerSet} of its hard test file (license: ODC-BY).
        </li>
        <li>
          With {puzzlesPerSet} puzzles, a share near 50% can be off by about 10 points either way.
        </li>
        <li>
          Measured on {tool.date} on one processor core ({tool.cpu.replace(', one core', '')}, Node{' '}
          {tool.node.slice(1)}), with the network file {tool.networkSha256.slice(0, 8)}.
        </li>
      </ul>
    </section>
  );
}

export function LanguageModels() {
  return (
    <section className={styles.section}>
      <h2>Published: large language models</h2>
      <p>
        We did not measure these. They come from <a href={PUBLISHED.url}>a paper</a> that, in
        October 2026, gave {PUBLISHED.puzzles} Sudoku-Extreme puzzles to general-purpose language
        models. They are other puzzles from the same benchmark than ours, so compare the size of the
        gaps, not single points.
      </p>
      <div className="table-wrap">
        <table className={styles.scores}>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Solved</th>
              <th scope="col">Cost per puzzle</th>
            </tr>
          </thead>
          <tbody>
            {PUBLISHED.models.map(({ name, solvedPercent, dollarsPerPuzzle }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>
                  <Share percent={solvedPercent} />
                </td>
                <td>${dollarsPerPuzzle.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={styles.notes}>
        <li>
          The models could think at length but were only asked for the finished grid. No answer
          within the limits counted as not solved.
        </li>
        <li>
          In April 2026 the same authors tested three earlier models on 200 puzzles; none solved a
          single one.
        </li>
        <li>
          Small networks can do much better than ours. The{' '}
          <a href="https://arxiv.org/abs/2510.04871">5-million-parameter network</a> that ours is
          modeled on reports 87.4% on the full test set. The paper above measured 79.5% for it, and
          more than 99.9% for its own network of 800,000 parameters.
        </li>
      </ul>
    </section>
  );
}
