/** A small network studies the player's moves and then takes an exam on moves it never saw. */
import { useMemo, useRef, useState } from 'react';
import type { Mood } from '../../doku/Doku';
import { TECHNIQUES } from '../../engine/techniques';
import { usePerson } from '../../profile/text';
import type { Person } from '../../profile/text';
import { isStill } from '../../ui/motion';
import { formatCount, MOVES, plural, timesInTen } from '../../ui/words';
import { DEFAULT_CONFIG, EXPERIMENTS } from '../experiments';
import type { Experiment } from '../experiments';
import { formatNumber, formatPercent } from '../format';
import { createDataset, scaled } from '../ml/data';
import type { Dataset } from '../ml/data';
import { gameDataset, isTricky, shortage } from '../ml/gameData';
import type { Move, Shortage } from '../ml/gameData';
import { predict, sigmoid } from '../ml/network';
import type { Task } from '../ml/network';
import {
  advanceTo,
  completedEpochs,
  constantGuess,
  createRun,
  grade,
  guessMetric,
  MAX_EPOCHS,
  toTime,
  validationMetric,
} from '../ml/training';
import type { TrainingConfig, TrainingRun } from '../ml/training';
import { useTicker } from '../useTicker';
import { GuessPlot } from './GuessPlot';
import { LossChart } from './LossChart';
import { NetworkPicture } from './NetworkPicture';
import { Rookie } from './Rookie';
import type { Health } from './Rookie';
import { Settings } from './Settings';
import { spell } from './text';
import styles from './Training.module.css';
import { WeightHistograms } from './WeightHistograms';

export type Source = Dataset['source'];

/** A second network that differs in something and learns at the same time from the same examples. */
type Twin = { label: string; run: TrainingRun };

type Stage = {
  run: TrainingRun;
  twin: Twin | null;
  /** So many examples each of them may have looked at by now. */
  clock: number;
};

const forward = ({ run, twin, clock }: Stage, examples: number): Stage => ({
  clock: clock + examples,
  run: advanceTo(run, clock + examples),
  twin: twin && { ...twin, run: advanceTo(twin.run, clock + examples) },
});
const isOver = ({ run, twin }: Stage) => run.status !== 'running' && twin?.run.status !== 'running';

/** So many steps are shown one by one, slowly: that is where most of the learning happens. */
const SLOW_STEPS = 30;
const SLOW_PER_SECOND = 11;
const FAST_PER_SECOND = 30;
/** From this epoch on, several of them pass at a time. */
const HURRY = 40;

/** How many examples the clock moves on at the next tick. */
function pace({ run, twin, clock }: Stage): { examples: number; perSecond: number } {
  const epoch = run.dataset.train.length;
  const step = Math.min(epoch, run.config.batchSize, twin?.run.config.batchSize ?? Infinity);
  if (clock < SLOW_STEPS * step) return { examples: step, perSecond: SLOW_PER_SECOND };
  return {
    examples: clock < HURRY * epoch ? epoch : 2 * epoch,
    perSecond: FAST_PER_SECOND,
  };
}

/** Goes on by so many ticks. */
function advance(stage: Stage, ticks: number): Stage {
  let next = stage;
  for (let i = 0; i < ticks && !isOver(next); i++) next = forward(next, pace(next).examples);
  return next;
}

/** A grade that is worth a flower. */
const PASSED = 0.05;
const points = (run: TrainingRun) => Math.round(100 * Math.max(0, grade(run)));

/** The epoch after which it knew the exam moves best, if it has clearly forgotten since. */
function betterBefore(run: TrainingRun): number | null {
  const losses = run.history.map(({ validationLoss }) => validationLoss);
  const best = losses.indexOf(Math.min(...losses));
  const [start, now] = [guessLoss(run), losses.at(-1)!];
  return best > 0 && (now - losses[best]!) / start > 0.08 ? best : null;
}
/** The loss of the constant answer, from the grade that the network got. */
function guessLoss(run: TrainingRun): number {
  const share = 1 - grade(run);
  return share === 0 ? Infinity : run.history.at(-1)!.validationLoss / share;
}

/** What it learned, in its own words. */
function learned(run: TrainingRun, moves: readonly Move[], person: Person): string {
  const { dataset, network } = run;
  const { inputScales, inputs } = dataset;
  const whose = person.name === 'you' ? 'yours' : 'theirs';
  if (dataset.task === 'classification') {
    if (dataset.source === 'synthetic') {
      return 'I would worry most about tricky moves made in a hurry, and about easy ones made half asleep.';
    }
    const chances = inputs.map((input) => sigmoid(predict(network, input)));
    const worst = chances.indexOf(Math.max(...chances));
    const { difficulty, seconds } = moves[worst]!;
    return `The riskiest of these is ${MOVES[TECHNIQUES[difficulty]!.id].one} after ${spell(seconds)}. I expect a mistake ${timesInTen(chances[worst]!)}.`;
  }
  const at = (...values: number[]) =>
    toTime(
      dataset,
      predict(
        network,
        values.map((v, i) => scaled(inputScales[i]!, v)),
      ),
    );
  if (dataset.source === 'synthetic') {
    return `I expect about ${Math.round(at(1))} minutes for an easy puzzle and ${Math.round(at(9))} for a hard one.`;
  }
  // In the middle of where the player made such moves; elsewhere it could only make things up.
  const expect = (tricky: boolean) => {
    const own = moves.filter((move) => isTricky(move) === tricky).map(({ empty }) => empty);
    if (own.length === 0) return null;
    const middle = own.sort((a, b) => a - b)[Math.floor(own.length / 2)]!;
    return spell(at(middle, Number(tricky)));
  };
  const [quick, tricky] = [expect(false), expect(true)];
  if (!quick || !tricky) return `I expect about ${quick ?? tricky} for a move of ${whose}.`;
  return `I expect about ${quick} for a quick move of ${whose}, and ${tricky} for a tricky one.`;
}

type Report = { mood: Mood; health: Health; text: string };

function report(
  { run, twin }: Stage,
  active: boolean,
  moves: readonly Move[],
  person: Person,
): Report {
  const { config, dataset, status } = run;
  const steps = run.optimizerState.step;
  const isTime = config.task === 'regression';
  if (status === 'diverged') {
    return {
      mood: 'wow',
      health: 'wilted',
      text: 'Help! Every step overshot and landed farther away than the one before. I need smaller steps.',
    };
  }
  if (steps === 0) {
    return {
      mood: 'calm',
      health: 'growing',
      text: `I have never seen ${dataset.source === 'game' ? `${person.them} play` : isTime ? 'a puzzle' : 'anyone play'}. ${isTime ? 'My line is' : 'My colors are'} a wild guess.`,
    };
  }
  if (active) {
    const pass = Math.min(MAX_EPOCHS, completedEpochs(run) + 1);
    return {
      mood: 'hmm',
      health: 'growing',
      text:
        completedEpochs(run) < 4
          ? `Step ${steps}. Each one ${isTime ? 'bends my line' : 'shifts my colors'} a little.`
          : `I have been through all ${formatCount(dataset.train.length)} of them ${pass - 1} times.`,
    };
  }
  if (config.init === 'zero' && config.hiddenLayers > 0) {
    return {
      mood: 'sore',
      health: 'wilted',
      text: 'My neurons all started the same, and they always learn the same. I cannot get any smarter than this.',
    };
  }
  if (grade(run) < PASSED) {
    const best = betterBefore(run);
    return {
      mood: 'sore',
      health: 'wilted',
      text: best
        ? `I was better after ${plural(best, 'pass', 'passes')}. Since then I have only learned single moves by heart.`
        : status === 'running'
          ? 'I have only just started. Let me study some more.'
          : `I am no better than someone who gives the same answer every time. Maybe I need more moves, or other clues.`,
    };
  }
  const best = status === 'finished' && !twin ? betterBefore(run) : null;
  return {
    mood: 'glad',
    health: 'flower',
    text:
      learned(run, moves, person) +
      (best
        ? ` I did even better after ${plural(best, 'pass', 'passes')}, before I learned some moves by heart.`
        : ''),
  };
}

function missingText({ what, have, need }: Shortage): string {
  return `It takes ${need} ${what} to learn from your own games, and so far there are ${have}. Until then it studies made-up ${what === 'moves' ? 'puzzles' : 'moves'}.`;
}

const TASKS: Record<Task, string> = { regression: 'How long', classification: 'Mistakes' };

const about = (source: Source, task: Task, { their }: Person) =>
  source === 'game'
    ? task === 'regression'
      ? `Every tile is a digit ${their === 'your' ? 'you' : 'they'} placed: how far into the puzzle, and how long it took. The line is its guess.`
      : `Every tile is a digit ${their === 'your' ? 'you' : 'they'} placed: what kind of move, and how long it took. The more orange a square, the more it expects a mistake there.`
    : task === 'regression'
      ? 'Every tile is a made-up puzzle: how hard it is, and how many minutes it took. The line is its guess.'
      : 'Every tile is a made-up move: how tricky it is, and how fast it was. The more orange a square, the more it expects a mistake there.';

/** What an example is: a digit that was placed, or a whole puzzle. */
export const examplesOf = ({ source, task }: Dataset) =>
  source === 'synthetic' && task === 'regression' ? 'puzzles' : 'moves';

/** `moves`: the player's latest moves. The room prefers them and falls back to generated data. */
export function TrainingRoom({ moves }: { moves: readonly Move[] }) {
  const person = usePerson();
  const newRun = (config: TrainingConfig, wanted: Source) =>
    createRun(
      config,
      wanted === 'game' && !shortage(moves, config.task)
        ? gameDataset(moves, config.task, config.seed)
        : createDataset(config.task, config.noise, config.seed),
    );
  /** What the visitor asked for; `run.dataset.source` is what they got. */
  const [wanted, setWanted] = useState<Source>('game');
  const [stage, setStage] = useState<Stage>(() => ({
    run: newRun(DEFAULT_CONFIG, 'game'),
    twin: null,
    clock: 0,
  }));
  const [playing, setPlaying] = useState(false);
  const [experiment, setExperiment] = useState<Experiment | null>(null);
  const speaker = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const key = useRef<HTMLParagraphElement>(null);

  const { run, twin } = stage;
  const { config, dataset } = run;
  const { source } = dataset;
  const missing = shortage(moves, config.task);
  const over = isOver(stage);
  const active = playing && !over;
  useTicker(active, (ticks) => setStage((now) => advance(now, ticks)), pace(stage).perSecond);

  const steps = run.optimizerState.step;
  /** The exam moves are turned over as soon as it stops to be asked. */
  const exam = !active && steps > 0;
  const said = report(stage, active, moves, person);
  const usual = constantGuess(dataset);

  const begin = (next: TrainingRun, nextTwin: Twin | null) => {
    setStage({
      run: next,
      twin: nextTwin && { ...nextTwin, run: createRun(nextTwin.run.config, next.dataset) },
      clock: 0,
    });
    setPlaying(false);
  };
  /** The twin stays while both see the same examples. */
  const change = (patch: Partial<TrainingConfig>) => {
    const sameData = !('task' in patch || 'noise' in patch || 'seed' in patch);
    begin(newRun({ ...config, ...patch }, wanted), sameData ? twin : null);
    setExperiment(null);
  };
  const changeSource = (next: Source) => {
    setWanted(next);
    // The settings of an experiment belong to its made-up puzzles.
    begin(newRun(experiment ? DEFAULT_CONFIG : config, next), null);
    setExperiment(null);
  };
  /** Whoever starts it should see it learn, and the rookie too if the screen has room for both. */
  const show = () => {
    const { top } = speaker.current!.getBoundingClientRect();
    const { bottom } = key.current!.getBoundingClientRect();
    // On a phone the menu covers the bottom of the screen.
    const room = window.innerHeight - 80;
    if (top >= 0 && bottom <= room) return;
    const first = bottom - top <= room ? speaker : sheet;
    first.current!.scrollIntoView({ block: 'start', behavior: isStill() ? 'auto' : 'smooth' });
  };
  const play = (from: Stage) => {
    setStage(isStill() ? forward(from, Infinity) : from);
    setPlaying(true);
    show();
  };
  const again = (): Stage => ({
    run: createRun(config, dataset),
    twin: twin && { ...twin, run: createRun(twin.run.config, dataset) },
    clock: 0,
  });
  const startExperiment = (next: Experiment) => {
    setExperiment(next);
    // Their claims are tested on generated data; the player's moves may follow no such rule.
    setWanted('synthetic');
    const first = createRun(next.config);
    play({
      run: first,
      twin: { label: next.twinLabel, run: createRun(next.twin, first.dataset) },
      clock: 0,
    });
  };

  const marks = [
    { who: 'It', points: points(run), className: styles.own },
    ...(twin ? [{ who: 'Its twin', points: points(twin.run), className: styles.twins }] : []),
  ];
  const names = useMemo(
    () =>
      config.task === 'classification'
        ? { inputs: ['trickiness', 'speed'], output: 'mistake?' }
        : source === 'game'
          ? { inputs: ['cells left', 'tricky?'], output: 'time' }
          : { inputs: ['difficulty'], output: 'minutes' },
    [config.task, source],
  );
  const always =
    config.task === 'regression'
      ? source === 'game'
        ? `always says ${spell(usual)}`
        : `always says ${Math.round(usual)} minutes`
      : 'only knows how common mistakes are';

  return (
    <>
      <div className={styles.stage}>
        <div ref={speaker} className={styles.speaker}>
          <Rookie
            mood={said.mood}
            health={said.health}
            grown={Math.min(1, completedEpochs(run) / HURRY)}
            {...(active && { look: { x: -0.8, y: 0.3 } })}
          />
          <p className={styles.speech} aria-live={active ? 'off' : 'polite'}>
            {said.text}
          </p>
        </div>
        <button
          type="button"
          className="primary big"
          onClick={() => (active ? setPlaying(false) : play(over ? again() : stage))}
        >
          {active
            ? 'Stop for the exam'
            : over
              ? 'Train it again'
              : steps > 0
                ? 'Go on'
                : 'Train it'}
        </button>

        <div ref={sheet} className={`paper ${styles.sheet}`}>
          {experiment ? (
            <>
              <h2>{experiment.title}</h2>
              <p className={styles.question} aria-live="polite">
                {over ? <b>{experiment.lesson}</b> : experiment.question}
              </p>
            </>
          ) : (
            <fieldset className="choices">
              <legend>
                <h2>What should it guess?</h2>
              </legend>
              {(['regression', 'classification'] as const).map((task) => (
                <label key={task}>
                  <input
                    type="radio"
                    name="task"
                    checked={config.task === task}
                    onChange={() => change({ task })}
                  />
                  <span>{TASKS[task]}</span>
                </label>
              ))}
            </fieldset>
          )}
          <GuessPlot
            run={run}
            twin={twin && config.task === 'regression' ? twin.run : null}
            exam={exam}
            result={
              run.status === 'diverged' ? 'off the paper' : `Exam: ${plural(points(run), 'point')}`
            }
            label={`${config.task === 'regression' ? 'The time it expects for each move' : 'The chance of a mistake it expects for each move'}. ${said.text}`}
          />
          <p ref={key} className="key">
            <span>
              <i className={styles.studiedKey} />
              {config.task === 'regression' ? 'studied' : 'right'}
            </span>
            {config.task === 'classification' && (
              <span>
                <i className={styles.missedKey} />
                mistake
              </span>
            )}
            <span>
              <i className={styles.examKey} />
              kept for the exam
            </span>
            {twin && config.task === 'regression' && (
              <span>
                <i className={styles.twinKey} />
                the twin: {twin.label}
              </span>
            )}
          </p>
          <div className={styles.about}>
            {!experiment && <p>{about(source, config.task, person)}</p>}
            {wanted === 'game' && missing && <p>{missingText(missing)}</p>}
            {wanted === 'synthetic' && (
              <button type="button" onClick={() => changeSource('game')}>
                {missing ? 'Back to my own rookie' : `Back to ${person.their} moves`}
              </button>
            )}
          </div>
        </div>

        <div className={styles.small}>
          <button
            type="button"
            disabled={active || over}
            onClick={() =>
              setStage(forward(stage, Math.min(config.batchSize, dataset.train.length)))
            }
          >
            One step
          </button>
          <button
            type="button"
            disabled={active || over}
            onClick={() => setStage(forward(stage, dataset.train.length))}
          >
            One pass
          </button>
          <button
            type="button"
            disabled={steps === 0}
            onClick={() => begin(createRun(config, dataset), twin)}
          >
            Start over
          </button>
        </div>

        <section className={`paper ${styles.card}`} aria-labelledby="exam">
          <h3 id="exam">Exam</h3>
          {exam && run.status !== 'diverged' ? (
            <>
              <p className={styles.grade}>
                <b>{points(run)}</b> of 100 points
              </p>
              <div className={styles.scale} aria-hidden="true">
                {marks.map(({ who, points: share, className }) => (
                  <span key={who} className={className} style={{ width: `${share}%` }} />
                ))}
              </div>
              {twin && <p>Its twin gets {points(twin.run)}.</p>}
              <p className={styles.rule}>
                Someone who {always} gets 0. Being right every time is 100.
              </p>
            </>
          ) : (
            <p>
              {run.status === 'diverged'
                ? `Nothing to grade: its answers went off the paper.${twin ? ` Its twin gets ${points(twin.run)} of 100 points.` : ''}`
                : `${formatCount(dataset.validation.length)} ${examplesOf(dataset)} lie face down. It gets to see them only in the exam.`}
            </p>
          )}
        </section>
      </div>

      <div className={styles.charts}>
        <section className={`paper ${styles.sheet}`} aria-labelledby="wrong">
          <h2 id="wrong">How wrong is it?</h2>
          <p>
            Its mistakes, pass after pass. If the dotted line turns up while the solid one still
            falls, it is learning by heart.
          </p>
          <LossChart
            history={run.history}
            twin={twin && { label: twin.label, history: twin.run.history }}
          />
        </section>
        <section className={`paper ${styles.sheet}`} aria-labelledby="inside">
          <h2 id="inside">Inside its head</h2>
          <p>
            {plural(run.network.params.length, 'number')} are all it has. Learning means turning
            them a little, step after step.
          </p>
          <NetworkPicture network={run.network} inputs={names.inputs} output={names.output} />
        </section>
      </div>

      <section className={styles.twinsPart} aria-labelledby="twins">
        <h2 id="twins">What makes a good student?</h2>
        <p>
          Five pairs of twins. Both see the same made-up puzzles at the same time and differ in one
          thing.
        </p>
        <ul>
          {EXPERIMENTS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={experiment?.id === item.id}
                onClick={() => startExperiment(item)}
              >
                <b>{item.title}</b>
                <span>{item.question}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <details className={`paper ${styles.build}`}>
        <summary>Build your own</summary>
        <Settings
          config={config}
          source={source}
          missing={missing !== null}
          count={dataset.train.length}
          onChange={change}
          onSource={changeSource}
        />
        <div className={styles.small}>
          <button type="button" onClick={() => change({ seed: config.seed + 1 })}>
            {source === 'game' ? 'Pick other exam moves' : 'Make up other puzzles'}
          </button>
          {twin ? (
            <button
              type="button"
              onClick={() => {
                setStage({ ...stage, twin: null });
                setExperiment(null);
              }}
            >
              Send the twin away
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                const label = `${plural(config.hiddenLayers, 'layer')}, ${config.optimizer.id}, step ${formatNumber(config.optimizer.learningRate)}`;
                begin(createRun(config, dataset), { label, run });
              }}
            >
              Keep these settings as a twin
            </button>
          )}
        </div>
        <h3>The exam in numbers</h3>
        <Numbers run={run} twin={twin} always={always} />
        <WeightHistograms run={run} />
        <MathText task={config.task} source={source} />
      </details>
    </>
  );
}

/** The exam in the units of the task, for those who want to check it. */
function Numbers({ run, twin, always }: { run: TrainingRun; twin: Twin | null; always: string }) {
  const { dataset } = run;
  const isTime = dataset.task === 'regression';
  const show = (value: number) =>
    !Number.isFinite(value)
      ? 'none'
      : !isTime
        ? formatPercent(value)
        : dataset.source === 'game'
          ? spell(value)
          : `${formatNumber(value)} min`;
  const rows = [
    { name: 'This one', points: points(run), value: validationMetric(run) },
    ...(twin
      ? [
          {
            name: `Its twin (${twin.label})`,
            points: points(twin.run),
            value: validationMetric(twin.run),
          },
        ]
      : []),
    { name: `Someone who ${always}`, points: 0, value: guessMetric(dataset) },
  ];
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <td />
            <th scope="col" className="number">
              Points
            </th>
            <th scope="col" className="number">
              {isTime ? 'Off by, on average' : 'Chance given to what happened'}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <th scope="row">{row.name}</th>
              <td className="number">{row.points}</td>
              <td className="number">{show(row.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MathText({ task, source }: { task: Task; source: Source }) {
  return (
    <details>
      <summary>The math</summary>
      <p>
        A fully connected network with gradients from backpropagation, written out in plain code and
        checked against numerical gradients. Inputs are scaled to mean 0 and deviation 1, using the
        studied examples only.
      </p>
      {task === 'regression' ? (
        <p>
          The loss is the mean squared error
          {source === 'game'
            ? ' of the logarithm of the time, because a few long thinks would otherwise outweigh everything else'
            : ''}
          . The points are R² on the exam examples: 1 minus its loss over the loss of the constant
          answer.
        </p>
      ) : (
        <p>
          The output is a logit and the loss is the cross-entropy. The points are McFadden’s
          pseudo-R² on the exam examples: 1 minus its loss over the loss of the constant answer.
          Mistakes are rare, so counting right answers would reward someone who never expects one.
        </p>
      )}
    </details>
  );
}
