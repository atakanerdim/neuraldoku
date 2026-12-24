import type { CSSProperties } from 'react';
import styles from './Arena.module.css';
import { Badge } from './Contender';
import { CONTESTANTS } from './contestants';
import type { Contestant } from './contestants';
import { PUZZLE_SETS } from './puzzleSets';
import { PUBLISHED } from './published';
import report from './results.json';
import { formatDuration, NAMES, SET_NAMES } from './text';

const { tool, puzzlesPerSet, results } = report;
const shareOf = (set: keyof typeof results, who: Contestant) =>
  (100 * results[set][who].solved) / puzzlesPerSet;

/** How long it typically takes, over the kinds of puzzles. */
function timesOf(who: Contestant): string {
  const times = PUZZLE_SETS.map((set) => results[set][who].medianMs);
  const [least, most] = [Math.min(...times), Math.max(...times)];
  return `typically ${least < 0.1 ? 'up' : formatDuration(least)} to ${formatDuration(most)}`;
}

/** A hundred little tiles, one for each puzzle; those that were solved are filled in, bottom up. */
function Tiles({ share }: { share: number }) {
  const solved = Math.round(share);
  return (
    <span className={styles.tiles}>
      <b>
        {solved}
        <span className="unseen">%</span>
      </b>
      <i
        aria-hidden="true"
        style={{ '--rows': Math.floor(solved / 10), '--rest': solved % 10 } as CSSProperties}
      />
    </span>
  );
}

/** Who solves what: a row of tiles for each of them. */
export function Scoreboard() {
  return (
    <section className={styles.section} aria-labelledby="scores">
      <h2 id="scores">Who solves what?</h2>
      <p>
        Every little tile is one of {puzzlesPerSet} puzzles, filled in if it was solved. All three
        got the same puzzles, and the same rule check judged every answer. Extreme is{' '}
        <a href="https://huggingface.co/datasets/sapientinc/sudoku-extreme-1k">Sudoku-Extreme</a>, a
        research benchmark, mostly of puzzles that fans collected for being very hard.
      </p>
      <div className={`paper ${styles.sheet}`}>
        <table className={styles.scores} aria-labelledby="scores">
          <thead>
            <tr>
              <td />
              {PUZZLE_SETS.map((set) => (
                <th scope="col" key={set}>
                  {SET_NAMES[set]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CONTESTANTS.map((who) => (
              <tr key={who} data-who={who}>
                <th scope="row">
                  <span className={styles.face}>
                    <Badge who={who} mood="smug" />
                  </span>
                  <span>
                    {NAMES[who]}
                    <small>{timesOf(who)}</small>
                  </span>
                </th>
                {PUZZLE_SETS.map((set) => (
                  <td key={set}>
                    <Tiles share={shareOf(set, who)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>How this was measured</summary>
        <ul className={styles.notes}>
          <li>
            The rulebook solves every puzzle of the game because the game only keeps puzzles it can
            solve. Sudoku-Extreme was not chosen that way.
          </li>
          <li>
            Of Sudoku-Extreme we use the first {puzzlesPerSet} puzzles of its hard test file
            (license: ODC-BY).
          </li>
          <li>
            With {puzzlesPerSet} puzzles, a share near 50% can be off by about 10 points either way.
          </li>
          <li>The times are medians: half of the puzzles took less, half took more.</li>
          <li>
            Measured on {tool.date} on one processor core ({tool.cpu.replace(', one core', '')},
            Node {tool.node.slice(1)}), with the network file {tool.networkSha256.slice(0, 8)}.
          </li>
        </ul>
      </details>
    </section>
  );
}

/** Language models on Sudoku-Extreme, next to the three of the arena. */
export function LanguageModels() {
  const rows = [
    ...CONTESTANTS.map((who) => ({
      name: NAMES[who],
      who,
      percent: shareOf('extreme', who),
      cost: 'free',
    })),
    ...PUBLISHED.models.map(({ name, solvedPercent, dollarsPerPuzzle }) => ({
      name,
      who: undefined,
      percent: solvedPercent,
      cost: `$${dollarsPerPuzzle.toFixed(2)}`,
    })),
  ].sort((a, b) => b.percent - a.percent);
  return (
    <section className={styles.section} aria-labelledby="language">
      <h2 id="language">And the big language models?</h2>
      <p>
        On the extreme puzzles only. We did not measure the language models: these numbers come from{' '}
        <a href={PUBLISHED.url}>a paper</a> that gave them {PUBLISHED.puzzles} puzzles in October
        2026. They are other puzzles of the same benchmark than ours, so look at the size of the
        gaps, not at single points.
      </p>
      <div className={`paper ${styles.sheet}`}>
        <table className={styles.models} aria-labelledby="language">
          <thead>
            <tr>
              <th scope="col">Solver</th>
              <th scope="col">Solved</th>
              <th scope="col" className="number">
                Cost per puzzle
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, who, percent, cost }) => (
              <tr key={name} data-who={who}>
                <th scope="row">{name}</th>
                <td>
                  <span
                    className={styles.bar}
                    style={{ '--share': percent / 100 } as CSSProperties}
                  >
                    <i aria-hidden="true" />
                    <b>{Math.round(percent)}%</b>
                  </span>
                </td>
                <td className="number">{cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="key">
          <span>
            <i className={styles.published} />
            language model, published by others
          </span>
        </p>
      </div>
      <details>
        <summary>What to know about these numbers</summary>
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
            modeled on reports 87.4% on the full test set. The paper above measured 79.5% for it,
            and more than 99.9% for its own network of 800,000 parameters.
          </li>
        </ul>
      </details>
    </section>
  );
}
