import { useState } from 'react';
import { TECHNIQUES } from '../../engine/techniques';
import type { Technique } from '../../engine/techniques';
import type { Attempt } from '../../predict/types';
import { logLoss } from '../../profile/analysis';
import { usePerson } from '../../profile/text';
import { TECHNIQUE_NAMES } from '../../ui/labels';
import { MOVES, plural } from '../../ui/words';
import { Select, StepSlider } from '../controls';
import { formatChance, formatNumber } from '../format';
import {
  beforeLearning,
  beliefs,
  CASE_TECHNIQUE,
  CASES,
  gameSettings,
  MAX_RESULTS,
  mostTelling,
  otherTechnique,
  parseResults,
  predictions,
  resultsWith,
  SETTINGS_OF,
} from '../playerModels';
import type { Belief, Case, OpenModel, Setting, Settings } from '../playerModels';
import { useTicker } from '../useTicker';
import { MIND_IDS, MindFace, mindColors, MINDS } from './minds';
import styles from './Playground.module.css';
import { TriesChart } from './TriesChart';
import type { Line } from './TriesChart';

/** All four next to each other, or one of them opened up. */
type View = 'all' | OpenModel;
const VIEWS: readonly View[] = ['all', 'elo', 'bkt', 'markov'];

const TRIES_PER_SECOND = 3;
const FIRST_RESULTS = parseResults('--+-++-+');

const SLIDERS: Record<
  Setting,
  { label: string; hint: string; steps: readonly number[]; format: (value: number) => string }
> = {
  failure: {
    label: 'Chance after a miss',
    hint: 'How likely a success is when the last try was a miss.',
    steps: [0.05, 0.2, 0.4, 0.6, 0.8, 0.95],
    format: formatChance,
  },
  success: {
    label: 'Chance after a success',
    hint: 'How likely a success is when the last try was right.',
    steps: [0.05, 0.2, 0.4, 0.6, 0.8, 0.95],
    format: formatChance,
  },
  learn: {
    label: 'Learn',
    hint: 'How likely one try is to teach a kind of move that was not known.',
    steps: [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5],
    format: formatChance,
  },
  slip: {
    label: 'Slip',
    hint: 'How often a known move goes wrong.',
    steps: [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5],
    format: formatChance,
  },
  guess: {
    label: 'Guess',
    hint: 'How often a move goes right without knowing it.',
    steps: [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5],
    format: formatChance,
  },
  known: {
    label: 'Known from the start',
    hint: 'How likely the move is to be known before the first try.',
    steps: [0.05, 0.2, 0.4, 0.6, 0.8, 0.95],
    format: formatChance,
  },
  step: {
    label: 'Step',
    hint: 'How far one surprise moves the ratings.',
    steps: [0, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2],
    format: formatNumber,
  },
  decay: {
    label: 'Step decay',
    hint: 'How quickly the steps shrink as results add up, down to 0.02. At 0 they never do.',
    steps: [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1],
    format: formatNumber,
  },
};

/** The slider's stops, with the game's own value among them. */
const stops = (setting: Setting, value: number) =>
  [...new Set([...SLIDERS[setting].steps, value])].sort((a, b) => a - b);

const signed = (value: number) => (value < 0 ? '−' : '+') + formatNumber(Math.abs(value));

/** Who made the most of the latest result. */
function compare(results: readonly boolean[], lines: readonly Line[]): string {
  const success = results.at(-1);
  if (success === undefined)
    return 'Before the first try, each of them says what a new player can do.';
  const [most] = lines
    .map(({ mind, chances }) => ({ mind, from: chances.at(-2)!, to: chances.at(-1)! }))
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from));
  const { mind, from, to } = most!;
  const [before, after] = [formatChance(from), formatChance(to)];
  const what = `Try ${results.length} was ${success ? 'right' : 'a miss'}.`;
  if (before === after) return `${what} It hardly moves any of them.`;
  return `${what} It moves ${MINDS[mind].name} the most: from ${before} to ${after}.`;
}

/** What the latest result did to one model's belief, in its own terms. */
function explain(
  model: OpenModel,
  settings: Settings,
  results: readonly boolean[],
  path: readonly Belief[],
): string {
  const next = path.at(-1)!;
  const expected = `it gives the next try a ${formatChance(next.chance)} chance`;
  const success = results.at(-1);
  if (success === undefined) return `Before the first try, ${expected}.`;

  const before = path.at(-2)!;
  const start = `Before try ${results.length} it said ${formatChance(before.chance)}, and it was ${success ? 'right' : 'a miss'}.`;
  switch (model) {
    case 'markov':
      return `${start} All it keeps is “the last try was ${success ? 'right' : 'a miss'}”, so ${expected}.`;
    case 'bkt': {
      const judged = beforeLearning(next.known!, settings.learn);
      return `${start} That moves “they know it” from ${formatChance(before.known!)} to ${formatChance(judged)}. The try may also have taught them something, which makes it ${formatChance(next.known!)}. So ${expected}.`;
    }
    case 'elo':
      return `${start} That is a surprise of ${signed(Number(success) - before.chance)}, which moves the overall ability by ${signed(next.ability! - before.ability!)} and the skill in this kind of move by the same amount. So ${expected}.`;
  }
}

const MATH: Record<OpenModel, string> = {
  markov:
    'A Markov chain with two states, “last try right” and “last try a miss”. P(success) is one fixed number for each state, plus one for the very first try.',
  bkt: 'A hidden Markov model with two states, known as Bayesian knowledge tracing. P(success) = P(known) · (1 − slip) + P(not known) · guess. After each result, Bayes’ rule updates P(known); then P(known) grows by P(not known) · learn. If slip + guess = 1, both states give the same results, so results say nothing.',
  elo: 'P(success) = sigmoid(overall ability + skill in the technique − difficulty). After each result, both ratings move by step / (1 + decay · earlier results) · (result − P(success)), where the result is 1 or 0. A new player’s ratings are 0.',
};

type History = {
  results: readonly boolean[];
  /** So many of the first ones really happened; the visitor made up the others. */
  own: number;
};

/** The visitor decides how the next try goes and sees what the models make of it. */
export function Playground({ attempts }: { attempts: readonly Attempt[] }) {
  const { their } = usePerson();
  const [view, setView] = useState<View>('all');
  const [telling] = useState(() => mostTelling(attempts));
  const [technique, setTechnique] = useState<Technique>(telling ?? CASE_TECHNIQUE);
  const [changes, setChanges] = useState<Partial<Settings>>({});
  const ownResults = (of: Technique): History => {
    const results = resultsWith(attempts, of);
    return { results, own: results.length };
  };
  const [history, setHistory] = useState<History>(() =>
    telling ? ownResults(telling) : { results: FIRST_RESULTS, own: 0 },
  );
  /** How many results of the history the models have seen. */
  const [seen, setSeen] = useState(history.results.length);
  const [playing, setPlaying] = useState(false);
  const [openCase, setOpenCase] = useState<Case | null>(null);
  /** The try the pointer is on. */
  const [asked, setAsked] = useState<number | null>(null);

  const total = history.results.length;
  const finished = seen >= total;
  const active = playing && !finished;
  useTicker(active, (ticks) => setSeen((n) => Math.min(n + ticks, total)), TRIES_PER_SECOND);

  const inGame = gameSettings(technique);
  const settings = { ...inGame, ...changes };
  const results = history.results.slice(0, seen);
  const isYours = history.own > 0;
  const ownCount = resultsWith(attempts, technique).length;

  const show = (next: History) => {
    setHistory(next);
    setSeen(next.results.length);
    setPlaying(false);
    setOpenCase(null);
  };
  const changeTechnique = (next: Technique) => {
    setTechnique(next);
    // The game's own values differ between techniques, and so do the sliders' stops.
    setChanges({});
    setOpenCase(null);
    if (isYours) {
      const own = ownResults(next);
      show(own.own > 0 ? own : { results: FIRST_RESULTS, own: 0 });
    }
  };
  /** Whatever was still to come is replaced: the visitor decides what happens next. */
  const add = (success: boolean) =>
    show({ results: [...results, success], own: Math.min(history.own, seen) });
  const openReadyCase = (next: Case) => {
    show({ results: next.results, own: 0 });
    setView(next.compares ? 'all' : next.model);
    setTechnique(CASE_TECHNIQUE);
    setChanges(next.changes);
    setOpenCase(next);
  };

  const chancesOf = (path: readonly Belief[]) => path.map(({ chance }) => chance);
  const yours = view === 'all' ? null : beliefs(view, technique, settings, results);
  const game = view === 'all' ? null : beliefs(view, technique, inGame, results);
  const lines: Line[] =
    view === 'all' || !yours || !game
      ? MIND_IDS.map((mind) => ({
          name: MINDS[mind].name,
          mind,
          chances: chancesOf(beliefs(mind, technique, inGame, results)),
        }))
      : [
          { name: 'your settings', mind: view, chances: chancesOf(yours) },
          ...(view === 'bkt'
            ? [
                {
                  name: 'the move is known',
                  mind: view,
                  look: 'known' as const,
                  chances: yours.map(({ known }) => known!),
                },
              ]
            : []),
          { name: 'as in the game', mind: view, look: 'game', chances: chancesOf(game) },
        ];
  const at = Math.min(asked ?? seen, seen);
  const whose = isYours
    ? `${their === 'your' ? 'Your' : 'Their'} latest ${plural(Math.min(history.own, total), 'try', 'tries')} with ${MOVES[technique].many}${total > history.own ? `, then ${total - history.own} of your choice` : ''}.`
    : 'These tries are made up.';

  return (
    <section className={styles.playground} aria-labelledby="minds">
      <h2 id="minds">Change their minds</h2>
      <p>
        You decide how the next try goes. Watch how differently the four of them take it: up is what
        they expect, and the tiles at the edges are what happened.
      </p>

      <div className={`paper ${styles.board}`}>
        <div className={styles.stage}>
          <fieldset className="choices">
            <legend className="unseen">Look at</legend>
            {VIEWS.map((id) => (
              <label key={id}>
                <input
                  type="radio"
                  name="view"
                  checked={view === id}
                  onChange={() => {
                    setView(id);
                    setOpenCase(null);
                  }}
                />
                <span>{id === 'all' ? 'All four' : MINDS[id].name}</span>
              </label>
            ))}
          </fieldset>
          <TriesChart
            results={results}
            lines={lines}
            total={total}
            onAsk={setAsked}
            label={`What was expected before each try. ${lines.map(({ name, chances }) => `${name}: ${formatChance(chances.at(-1)!)}`).join(', ')} for the next one.`}
          />
          <ul className={styles.readout}>
            {lines.map(({ name, mind, look, chances }) => (
              <li key={name} className={mindColors(mind)}>
                {look ? (
                  <svg width="26" height="8" aria-hidden="true">
                    <path d="M0 4H26" className={`${styles.line} ${styles[look]}`} />
                  </svg>
                ) : (
                  <MindFace id={mind} />
                )}
                <b>{formatChance(chances[at]!)}</b> {name}
              </li>
            ))}
          </ul>
          <p className={styles.explanation} aria-live={active ? 'off' : 'polite'}>
            {yours && view !== 'all'
              ? explain(view, settings, results, yours)
              : compare(results, lines)}
          </p>
        </div>

        <div className={styles.controls}>
          <div className={styles.next}>
            <button
              type="button"
              disabled={active || seen >= MAX_RESULTS}
              onClick={() => add(true)}
            >
              <i className={styles.rightTile} />
              Next try: right
            </button>
            <button
              type="button"
              disabled={active || seen >= MAX_RESULTS}
              onClick={() => add(false)}
            >
              <i className={styles.missedTile} />
              Next try: missed
            </button>
          </div>
          <div className={styles.player}>
            <button
              type="button"
              onClick={() => {
                if (!active && finished) setSeen(0);
                setPlaying(!active);
              }}
            >
              {active ? 'Pause' : 'Play'}
            </button>
            <label>
              <span>{seen === 0 ? 'Before the first try' : `After try ${seen} of ${total}`}</span>
              <input
                type="range"
                min={0}
                max={total}
                value={seen}
                aria-label="Tries they have seen"
                aria-valuetext={
                  seen === 0 ? 'Before the first try' : `After try ${seen} of ${total}`
                }
                onChange={(event) => {
                  setPlaying(false);
                  setSeen(Number(event.target.value));
                }}
              />
            </label>
          </div>
          <p className="soft">{whose}</p>

          <div className={styles.cases} role="group" aria-labelledby="cases">
            <h3 id="cases">Try one of these</h3>
            {CASES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={openCase?.id === item.id}
                onClick={() => openReadyCase(item)}
              >
                {item.title}
              </button>
            ))}
            {openCase && <p role="status">{openCase.question}</p>}
          </div>

          <Select
            label="Kind of move"
            value={technique}
            options={TECHNIQUES.map(
              ({ id }) => [id, `${MOVES[id].name} (${TECHNIQUE_NAMES[id].toLowerCase()})`] as const,
            )}
            onChange={changeTechnique}
          />
          {ownCount > 0 && (
            <button
              type="button"
              className="text"
              onClick={() =>
                show(isYours ? { results: FIRST_RESULTS, own: 0 } : ownResults(technique))
              }
            >
              {isYours ? 'Use made-up tries' : `Use ${their} own tries`}
            </button>
          )}
        </div>
      </div>

      {view !== 'all' && yours && game && (
        <Inside
          model={view}
          technique={technique}
          settings={settings}
          inGame={inGame}
          results={results}
          yours={yours}
          game={game}
          onChange={(patch) => setChanges({ ...changes, ...patch })}
        />
      )}
    </section>
  );
}

type InsideProps = {
  model: OpenModel;
  technique: Technique;
  settings: Settings;
  inGame: Settings;
  results: readonly boolean[];
  yours: readonly Belief[];
  game: readonly Belief[];
  onChange: (patch: Partial<Settings>) => void;
};

type WatchProps = { model: OpenModel; yours: readonly Belief[]; game: readonly Belief[] };

/** The two lines of the chart once more, small, so that they stay in sight while a slider moves. */
function Watch({ model, yours, game }: WatchProps) {
  const lines = [
    { name: 'your settings', path: yours },
    { name: 'as in the game', path: game, look: styles.game },
  ];
  const points = (path: readonly Belief[]) =>
    path.map(
      ({ chance }, i) => `${(100 * i) / Math.max(1, path.length - 1)},${100 * (1 - chance)}`,
    );
  return (
    <div className={`${styles.watch} ${mindColors(model)}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0H100M0 50H100M0 100H100" className={styles.grid} />
        {lines.toReversed().map(({ name, path, look = '' }) => (
          <polyline
            key={name}
            points={points(path).join(' ')}
            className={`${styles.line} ${look}`}
          />
        ))}
      </svg>
      <ul>
        {lines.map(({ name, path, look = '' }) => (
          <li key={name}>
            <svg width="26" height="8" aria-hidden="true">
              <path d="M0 4H26" className={`${styles.line} ${look}`} />
            </svg>
            <b>{formatChance(path.at(-1)!.chance)}</b> {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One model opened up: its settings, and what they change compared to the game. */
function Inside({
  model,
  technique,
  settings,
  inGame,
  results,
  yours,
  game,
  onChange,
}: InsideProps) {
  const names = SETTINGS_OF[model];
  const changed = names.some((setting) => settings[setting] !== inGame[setting]);
  const score = (of: Settings) =>
    results.length === 0
      ? 'none yet'
      : formatChance(Math.exp(-logLoss(predictions(model, technique, of, results))));
  const both = (value: (belief: Belief) => string) =>
    [yours, game].map((path) => value(path.at(-1)!));
  const other = MOVES[otherTechnique(technique)].one;
  const rows: [string, ...string[]][] = [
    ['The next try goes right', ...both(({ chance }) => formatChance(chance))],
    ...(model === 'bkt'
      ? ([['The move is known', ...both(({ known }) => formatChance(known!))]] as [
          string,
          ...string[],
        ][])
      : []),
    ...(model === 'elo'
      ? ([['Overall ability', ...both(({ ability }) => formatNumber(ability!))]] as [
          string,
          ...string[],
        ][])
      : []),
    [`Success with ${other}, judged from these tries`, ...both((b) => formatChance(b.otherChance))],
    ['Its score on these tries', score(settings), score(inGame)],
  ];

  return (
    <section className={`paper ${styles.inside}`} aria-labelledby="inside">
      <h3 id="inside">Inside {MINDS[model].name}</h3>
      <Watch model={model} yours={yours} game={game} />
      <div className={styles.sliders}>
        {names.map((setting) => {
          const { label, hint, format } = SLIDERS[setting];
          return (
            <StepSlider
              key={setting}
              label={label}
              hint={`${hint} In the game: ${format(inGame[setting])}.`}
              value={settings[setting]}
              steps={stops(setting, inGame[setting])}
              format={format}
              onChange={(value) => onChange({ [setting]: value })}
            />
          );
        })}
      </div>
      <button
        type="button"
        disabled={!changed}
        onClick={() =>
          onChange(Object.fromEntries(names.map((setting) => [setting, inGame[setting]])))
        }
      >
        Back to the game’s settings
      </button>
      <table>
        <thead>
          <tr>
            <th scope="col">What it believes now</th>
            <th scope="col" className="number">
              Your settings
            </th>
            <th scope="col" className="number">
              The game’s
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...values]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {values.map((value, i) => (
                <td key={i} className="number">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Every try in numbers</summary>
        <div className="table-wrap" role="group" aria-label="Every try" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Try</th>
                <th scope="col" className="number">
                  Your settings
                </th>
                <th scope="col" className="number">
                  The game’s
                </th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {yours.map(({ chance }, i) => (
                <tr key={i}>
                  <th scope="row">{i + 1}</th>
                  <td className="number">{formatChance(chance)}</td>
                  <td className="number">{formatChance(game[i]!.chance)}</td>
                  <td>{i === results.length ? 'next' : results[i] ? 'right' : 'missed'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>The math</summary>
        <p>{MATH[model]}</p>
        <p>
          The score is the geometric mean of the chances the model gave to the actual results, each
          before seeing it. Higher is better, but settings that suit a dozen results may only suit
          their luck. The game’s settings were chosen by hand, not learned from players.
        </p>
      </details>
    </section>
  );
}
