import { useState } from 'react';
import { TECHNIQUES, type Technique } from '../engine/techniques';
import { MODELS } from '../predict';
import type { Attempt } from '../predict/types';
import { logLoss } from '../profile/analysis';
import { inSentence } from '../profile/text';
import { TECHNIQUE_NAMES } from '../ui/labels';
import { BeliefChart } from './BeliefChart';
import { Select, StepSlider } from './controls';
import { formatChance, formatNumber } from './format';
import styles from './Lab.module.css';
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
  type Belief,
  type Case,
  type OpenModel,
  type Setting,
  type Settings,
} from './playerModels';
import { useTicker } from './useTicker';

const MODEL_IDS: readonly OpenModel[] = ['markov', 'bkt', 'elo'];
const TECHNIQUE_OPTIONS = TECHNIQUES.map(({ id }) => [id, TECHNIQUE_NAMES[id]] as const);
const ATTEMPTS_PER_SECOND = 3;
const FIRST_RESULTS = parseResults('--+-++-+');

const IDEAS: Record<OpenModel, string> = {
  markov: 'It remembers one thing: whether your last try with this technique was right.',
  bkt: 'It assumes you either know the technique or you do not. It cannot see which, so it works out how likely each is from your results.',
  elo: 'It rates you like a chess player. A result it did not expect moves your rating a lot, an expected one hardly at all.',
};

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
    hint: 'How likely one try is to teach you a technique you did not know.',
    steps: [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5],
    format: formatChance,
  },
  slip: {
    label: 'Slip',
    hint: 'How often you miss although you know the technique.',
    steps: [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5],
    format: formatChance,
  },
  guess: {
    label: 'Guess',
    hint: 'How often you get it right without knowing the technique.',
    steps: [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5],
    format: formatChance,
  },
  known: {
    label: 'Known from the start',
    hint: 'How likely you are to know the technique before the first try.',
    steps: [0.05, 0.2, 0.4, 0.6, 0.8, 0.95],
    format: formatChance,
  },
  step: {
    label: 'Step',
    hint: 'How far one surprise moves your ratings.',
    steps: [0, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2],
    format: formatNumber,
  },
  decay: {
    label: 'Step decay',
    hint: 'How quickly the steps shrink as results add up. At 0 they never do.',
    steps: [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1],
    format: formatNumber,
  },
};

/** The slider's stops, with the game's own value among them. */
const stops = (setting: Setting, value: number) =>
  [...new Set([...SLIDERS[setting].steps, value])].sort((a, b) => a - b);

const signed = (value: number) => (value < 0 ? '−' : '+') + formatNumber(Math.abs(value));

/** What the latest result did to the model's belief, in its own terms. */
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
  const start = `Attempt ${results.length}: the model said ${formatChance(before.chance)}, and it was ${success ? 'right' : 'a miss'}.`;
  switch (model) {
    case 'markov':
      return `${start} All it keeps is “the last try was ${success ? 'right' : 'a miss'}”, so ${expected}.`;
    case 'bkt': {
      const judged = beforeLearning(next.known!, settings.learn);
      return `${start} That moves “you know it” from ${formatChance(before.known!)} to ${formatChance(judged)}. You may also have learned from this try, which makes it ${formatChance(next.known!)}. So ${expected}.`;
    }
    case 'elo':
      return `${start} That is a surprise of ${signed(Number(success) - before.chance)}, which moves your overall ability by ${signed(next.ability! - before.ability!)} and your skill in this technique by the same amount. So ${expected}.`;
  }
}

const MATH: Record<OpenModel, string> = {
  markov:
    'A Markov chain with two states, “last try right” and “last try a miss”. P(success) is one fixed number for each state, plus one for the very first try.',
  bkt: 'A hidden Markov model with two states (Bayesian knowledge tracing). P(success) = P(known) · (1 − slip) + P(not known) · guess. After each result, Bayes’ rule updates P(known); then P(known) grows by P(not known) · learn. If slip + guess = 1, both states give the same results, so results say nothing.',
  elo: 'P(success) = sigmoid(overall ability + skill in the technique − difficulty). After each result, both ratings move by step / (1 + decay · earlier results) · (result − P(success)), where the result is 1 or 0. A new player’s ratings are 0.',
};

/** `attempts`: the player's whole history, oldest first. */
export function PlayerModelSection({ attempts }: { attempts: readonly Attempt[] }) {
  const [model, setModel] = useState<OpenModel>('bkt');
  const [telling] = useState(() => mostTelling(attempts));
  const [technique, setTechnique] = useState<Technique>(telling ?? CASE_TECHNIQUE);
  const [changes, setChanges] = useState<Partial<Settings>>({});
  const [source, setSource] = useState<'example' | 'own'>(telling ? 'own' : 'example');
  const [history, setHistory] = useState<readonly boolean[]>(() =>
    telling ? resultsWith(attempts, telling) : FIRST_RESULTS,
  );
  /** How many results of the history the model has seen. */
  const [seen, setSeen] = useState(history.length);
  const [playing, setPlaying] = useState(false);
  const [openCase, setOpenCase] = useState<Case | null>(null);

  const finished = seen >= history.length;
  const active = playing && !finished;
  useTicker(active, () => setSeen((n) => Math.min(n + 1, history.length)), ATTEMPTS_PER_SECOND);

  const inGame = gameSettings(technique);
  const settings = { ...inGame, ...changes };
  const results = history.slice(0, seen);
  const yours = beliefs(model, technique, settings, results);
  const game = beliefs(model, technique, inGame, results);
  const changed = SETTINGS_OF[model].some((setting) => settings[setting] !== inGame[setting]);
  const other = otherTechnique(technique);

  const ownResults = (of: Technique) => resultsWith(attempts, of);
  const show = (next: readonly boolean[], from: 'example' | 'own') => {
    setHistory(next);
    setSeen(next.length);
    setSource(from);
    setPlaying(false);
    setOpenCase(null);
  };
  const changeTechnique = (next: Technique) => {
    setTechnique(next);
    // The game's own values differ between techniques, and so do the sliders' stops.
    setChanges({});
    setOpenCase(null);
    if (source === 'own') {
      const own = ownResults(next);
      if (own.length > 0) show(own, 'own');
      else show(FIRST_RESULTS, 'example');
    }
  };
  const changeSettings = (patch: Partial<Settings>) => setChanges({ ...changes, ...patch });
  const useGameSettings = () =>
    changeSettings(
      Object.fromEntries(SETTINGS_OF[model].map((setting) => [setting, inGame[setting]])),
    );
  /** Whatever was still to come is replaced: the visitor decides what happens next. */
  const add = (success: boolean) => show([...results, success], 'example');
  const start = () => {
    if (finished) setSeen(0);
    setPlaying(true);
  };
  const openReadyCase = (next: Case) => {
    show(next.results, 'example');
    setModel(next.model);
    setTechnique(CASE_TECHNIQUE);
    setChanges(next.changes);
    setOpenCase(next);
  };

  const score = (of: Settings) =>
    results.length === 0
      ? '–'
      : formatChance(Math.exp(-logLoss(predictions(model, technique, of, results))));
  const rows = [
    ['Success on the next try', ...[yours, game].map((p) => formatChance(p.at(-1)!.chance))],
    ...(model === 'bkt'
      ? [['You know the technique', ...[yours, game].map((p) => formatChance(p.at(-1)!.known!))]]
      : []),
    ...(model === 'elo'
      ? [['Overall ability', ...[yours, game].map((p) => formatNumber(p.at(-1)!.ability!))]]
      : []),
    [
      `Success with ${other === 'x-wing' ? 'an X-wing' : `a ${inSentence(other)}`}, judged from these results`,
      ...[yours, game].map((p) => formatChance(p.at(-1)!.otherChance)),
    ],
    ['Chance it gave to what happened, on average', score(settings), score(inGame)],
  ];
  const ownCount = ownResults(technique).length;

  return (
    <section className={styles.section} aria-labelledby="models-title">
      <h2 id="models-title">3. How does a model get to know you?</h2>
      <p>
        Three small models guess whether you will get your next move right. All three watch the same
        results and draw different conclusions. Change what a model assumes, or decide what happens
        next, and see its estimate move.
      </p>
      <div className={styles.buttons} role="group" aria-label="Model">
        {MODEL_IDS.map((id) => (
          <button key={id} type="button" aria-pressed={id === model} onClick={() => setModel(id)}>
            {MODELS[id].name}
          </button>
        ))}
      </div>
      <p>{IDEAS[model]}</p>

      <h3>Ready-made cases</h3>
      <div className={styles.buttons}>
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
      </div>
      {openCase && <p>{openCase.question}</p>}

      <p className={styles.notice}>
        {source === 'own'
          ? `Your own results: your latest ${ownCount} with this technique. The profile page reads all your results together, so its numbers can differ.`
          : `Made-up results, not yours. ${ownCount === 0 ? 'Your own can be used here once you have played moves that need this technique.' : ''}`.trim()}
      </p>

      <div className={styles.modelWorkspace}>
        <div className={styles.results}>
          <div className={styles.buttons}>
            <button
              type="button"
              className="primary"
              disabled={history.length === 0}
              onClick={active ? () => setPlaying(false) : start}
            >
              {active ? 'Pause' : 'Play from the start'}
            </button>
            <button type="button" disabled={active || seen === 0} onClick={() => setSeen(seen - 1)}>
              1 back
            </button>
            <button type="button" disabled={active || finished} onClick={() => setSeen(seen + 1)}>
              1 forward
            </button>
          </div>
          <div className={styles.buttons} role="group" aria-label="Decide the next result">
            <button
              type="button"
              disabled={active || seen >= MAX_RESULTS}
              onClick={() => add(true)}
            >
              Next: right
            </button>
            <button
              type="button"
              disabled={active || seen >= MAX_RESULTS}
              onClick={() => add(false)}
            >
              Next: miss
            </button>
          </div>
          <BeliefChart results={results} yours={yours} game={game} total={history.length} />
          <p className={styles.explanation} aria-live={active ? 'off' : 'polite'}>
            {explain(model, settings, results, yours)}
          </p>
        </div>
        <div className={styles.controls}>
          {SETTINGS_OF[model].map((setting) => {
            const { label, hint, format } = SLIDERS[setting];
            return (
              <StepSlider
                key={setting}
                label={label}
                hint={`${hint} In the game: ${format(inGame[setting])}.`}
                value={settings[setting]}
                steps={stops(setting, inGame[setting])}
                format={format}
                onChange={(value) => changeSettings({ [setting]: value })}
              />
            );
          })}
          <button type="button" disabled={!changed} onClick={useGameSettings}>
            Back to the game’s settings
          </button>
          <Select
            label="Technique"
            hint="Sets what the model expects from a new player. Changing it brings back the game’s settings."
            value={technique}
            options={TECHNIQUE_OPTIONS}
            onChange={changeTechnique}
          />
          <Select
            label="Results"
            disabled={ownCount === 0}
            value={source}
            options={[
              ['example', 'Made up'],
              ['own', 'Your own'],
            ]}
            onChange={(next) => show(next === 'own' ? ownResults(technique) : FIRST_RESULTS, next)}
          />
        </div>
      </div>
      <div>
        <table className={styles.table}>
          <caption>
            After {seen} of {history.length} attempts
          </caption>
          <thead>
            <tr>
              <th scope="col">{MODELS[model].name}</th>
              <th scope="col">Your settings</th>
              <th scope="col">The game’s</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, ...values]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {values.map((value, i) => (
                  <td key={i}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <details>
          <summary>Every attempt in numbers</summary>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Attempt</th>
                <th scope="col">Your settings</th>
                <th scope="col">The game’s</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {yours.map(({ chance }, i) => (
                <tr key={i}>
                  <th scope="row">{i + 1}</th>
                  <td>{formatChance(chance)}</td>
                  <td>{formatChance(game[i]!.chance)}</td>
                  <td>{i === results.length ? 'next' : results[i] ? 'right' : 'miss'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <details>
          <summary>The math</summary>
          <p>{MATH[model]}</p>
          <p>
            “Chance it gave to what happened” is the geometric mean of the chances the model gave to
            the actual results, each before seeing it. Higher is better, but settings that suit a
            dozen results may only suit their luck. The game’s settings were chosen by hand, not
            learned from players.
          </p>
        </details>
      </div>
    </section>
  );
}
