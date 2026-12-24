import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { saveBreaks } from './break/breaks';
import { dailyRequest } from './daily/daily';
import { DailyPage } from './daily/DailyPage';
import { useDaily } from './daily/useDaily';
import type { Puzzle } from './engine/generator';
import { formatGrid } from './engine/grid';
import { randomSeed } from './engine/random';
import type { GameRecord } from './game/events';
import { freshPuzzle, newPuzzle, takeFromStock } from './game/newPuzzle';
import { GameSession, isFinished } from './game/session';
import { newRecord } from './game/state';
import { fillStock } from './game/stock';
import type { GameStore } from './game/storage';
import { beginLeagueGame, handIn, isTooLate } from './league/game';
import { hasLeague } from './league/server';
import { chancesFor, loadTarget, saveTarget } from './predict/decision';
import type { GameChoice } from './predict/decision';
import { forecastTime } from './predict/forecast';
import type { Forecast } from './predict/forecast';
import { withGhost } from './predict/ghost';
import { learnPace } from './predict/stuck';
import type { Pace } from './predict/stuck';
import { ExamplePage, ProfilePage } from './profile/ProfilePage';
import { Shell } from './shell/Shell';
import { End } from './ui/End';
import { GameScreen } from './ui/GameScreen';
import { Home } from './ui/Home';
import { Records } from './ui/Records';
import { NextSlip } from './ui/Slip';
import { pickRound, useNextRound } from './ui/useNextRound';

// Separate chunks: the code of these pages is downloaded only when one of them is opened.
const LabPage = lazy(() => import('./lab/LabPage'));
const ModelsPage = lazy(() => import('./lab/ModelsPage'));
const TrainingPage = lazy(() => import('./lab/TrainingPage'));
const SolverPage = lazy(() => import('./solver/SolverPage'));
const ArenaPage = lazy(() => import('./arena/ArenaPage'));
const BreakPage = lazy(() => import('./break/BreakPage'));
const LearnPage = lazy(() => import('./learn/LearnPage'));

// The condition leaves the page out of a build that has no league.
const LeaguePage = lazy(() =>
  import.meta.env.VITE_LEAGUE_URL
    ? import('./league/LeaguePage')
    : Promise.reject(new Error('This build has no league')),
);

const TITLES: Record<string, string> = {
  '#game': 'Game',
  '#daily': 'Daily puzzle',
  '#learn': 'Sudoku in a minute',
  '#profile': 'You',
  '#example': 'Example player',
  '#records': 'Your games',
  '#lab': 'Inside Doku’s head',
  '#models': 'Four opinions',
  '#training': 'Train your own',
  '#solver': 'Watch it solve',
  '#break': 'Break the AI',
  '#arena': 'Arena',
  '#league': 'League',
};

const subscribeHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

/** Filled in when the app is built (vite.config.ts). */
declare const APP_VERSION: string;

/** A puzzle the player made, and the network it broke. */
type OwnPuzzle = { puzzle: Puzzle; broke: string };

type Props = { store: GameStore; games: GameRecord[] };

/** A puzzle to play, with what the models said about the player and it before the game. */
type Deal = { puzzle: Puzzle; choice?: GameRecord['choice']; forecast?: Forecast | null };

const never = () => () => undefined;

export function App({ store, games }: Props) {
  const route = useSyncExternalStore(subscribeHash, () => window.location.hash);
  const player = useRef(games.at(-1)?.player);
  const [saveFailed, setSaveFailed] = useState(false);
  const [starting, setStarting] = useState(false);

  const save = (record: GameRecord) => {
    store.save(record).catch(() => setSaveFailed(true));
  };
  const [session, setSession] = useState(() => {
    const unfinished = games.findLast((g) => !isFinished(g));
    if (!unfinished) return null;
    const session = new GameSession(unfinished, save);
    if (isTooLate(unfinished)) session.abandon();
    return session;
  });
  const [pace, setPace] = useState(() => learnPace(games.filter(isFinished)));
  const active = session && !isFinished(session.record) ? session : null;

  // The status alone: a move must not draw the whole app again.
  const solved =
    useSyncExternalStore(session?.subscribe ?? never, () => session?.state.status) === 'completed';
  /** The id of the game whose board has had its moment, so that its end can be shown. */
  const [ended, setEnded] = useState<string | null>(null);
  useEffect(() => {
    // At once: the server's clock runs until the moves arrive. The end screen says what came of it.
    if (solved && session?.record.league) handIn(session.record).catch(() => {});
  }, [solved, session]);
  const atEnd = route === '#game' && solved && ended === session?.record.id;

  /** All of the player's records, read again whenever a game was left or has ended. */
  const [past, setPast] = useState(games);
  const inGame = route === '#game' && !!active;
  useEffect(() => {
    if (inGame) return;
    let current = true;
    store.all().then(
      (all) => current && setPast(all),
      () => undefined,
    );
    return () => void (current = false);
  }, [store, inGame, route]);

  const daily = useDaily(past);
  const [target, setTarget] = useState(loadTarget);
  // Not before the records hold the game that has just ended: it changes the pick.
  const recorded = past.some((g) => g.id === session?.record.id && isFinished(g));
  const next = useNextRound(past, target, atEnd ? recorded : route !== '#game' && !active);

  /** Uses the round shown on the slip, if there is one. */
  const deal = async (wanted: GameChoice | OwnPuzzle, records: GameRecord[]): Promise<Deal> => {
    if (typeof wanted === 'object') return { puzzle: wanted.puzzle };
    if (wanted === 'daily') return { puzzle: await newPuzzle(dailyRequest(daily.day)) };
    if (wanted !== 'personal' && wanted !== 'race')
      return { puzzle: await freshPuzzle({ level: wanted, seed: randomSeed() }) };
    const round = await (wanted === 'race' ? pickRound(records, target, true) : next.pick());
    takeFromStock(round.puzzle);
    return round;
  };

  /** The game in progress ends unfinished; in the league it counts as given up. */
  const leave = () => {
    active?.abandon();
    // If this fails, the league's page sends it later.
    if (active?.record.league) handIn(active.record).catch(() => {});
  };

  const play = (game: GameRecord, newPace: Pace) => {
    // The address first, so that the new game is not paused for being off the game screen.
    window.location.hash = '#game';
    setPace(newPace);
    setSession(new GameSession(game, save));
  };

  const startLeague = async (slot: number) => {
    player.current ??= crypto.randomUUID();
    const records = await store.all().catch(() => past);
    const record = await beginLeagueGame(slot, records, player.current);
    if (record.id === active?.record.id) {
      window.location.hash = '#game';
      return;
    }
    leave();
    play(record, learnPace(records.filter(isFinished)));
  };

  const start = async (wanted: GameChoice | OwnPuzzle) => {
    setStarting(true);
    const records = await store.all().catch(() => past);
    const { puzzle, choice, forecast } = await deal(wanted, records);
    leave();
    player.current ??= crypto.randomUUID();
    const givens = formatGrid(puzzle.givens);
    const record = newRecord(puzzle, {
      id: crypto.randomUUID(),
      player: player.current,
      startedAt: new Date(),
      version: APP_VERSION,
      daily: wanted === 'daily' ? daily.day : undefined,
      broke: typeof wanted === 'object' ? wanted.broke : undefined,
      choice,
      forecast:
        forecast ?? forecastTime({ givens, level: puzzle.rating.level }, records) ?? undefined,
    });
    const newPace = learnPace(records);
    const game =
      wanted === 'race'
        ? withGhost(record, { pace: newPace, chances: chancesFor(records) }, randomSeed())
        : record;
    play(game, newPace);
    setStarting(false);
  };

  useEffect(fillStock, []);

  // A new screen opens at its top. One reached with the Back button has been marked before, and the
  // browser returns it to where it was.
  useLayoutEffect(() => {
    if (window.history.state) return;
    window.history.replaceState({ seen: true }, '');
    window.scrollTo(0, 0);
  }, [route]);

  useEffect(() => {
    const page = TITLES[route.split('/')[0]!];
    document.title = page ? `${page} – Neuraldoku` : 'Neuraldoku';
  }, [route]);

  useEffect(() => {
    if (route !== '#game') session?.pause();
  }, [route, session]);

  const changeTarget = (value: number) => {
    setTarget(value);
    saveTarget(value);
  };

  const notice = (!store.persistent || saveFailed) && (
    <p className="notice" role="status">
      This browser does not allow saving. You can play, but the game is lost when you close the tab.
    </p>
  );

  if (route === '#game' && session && !atEnd) {
    return (
      <>
        {notice}
        <GameScreen
          key={session.record.id}
          session={session}
          pace={pace}
          onDone={() => setEnded(session.record.id)}
        />
      </>
    );
  }

  const goOn = () => {
    active?.resume();
    window.location.hash = '#game';
  };

  if (route === '#learn') {
    return (
      <Suspense fallback={null}>
        <LearnPage
          waiting={!!active}
          starting={starting}
          onPlay={() => (active ? goOn() : void start('easy'))}
        />
      </Suspense>
    );
  }

  const slip = (
    <NextSlip
      past={past}
      round={next.round}
      starting={starting}
      target={target}
      onTarget={changeTarget}
      onPlay={() => void start('personal')}
    />
  );
  const page = () => {
    if (hasLeague() && /^#league(\/|$)/.test(route)) {
      return (
        <LeaguePage
          page={route.slice('#league/'.length)}
          store={store}
          current={active?.record ?? null}
          onPlay={startLeague}
          onGaveUp={(id) => {
            if (active?.record.id === id) active.abandon();
          }}
        />
      );
    }
    switch (route) {
      case '#game':
        return (
          session && (
            <End
              key={session.record.id}
              record={session.record}
              state={session.state}
              past={past}
              store={store}
            >
              {session.record.league ? (
                <a href="#league" className="button primary big">
                  Back to the league
                </a>
              ) : (
                slip
              )}
            </End>
          )
        );
      case '#daily':
        return (
          <DailyPage
            {...daily}
            games={past}
            store={store}
            inGame={!!active}
            starting={starting}
            onPlay={() => void start('daily')}
          />
        );
      case '#profile':
        return <ProfilePage store={store} target={target} />;
      case '#example':
        return <ExamplePage />;
      case '#records':
        return (
          <Records
            store={store}
            onCleared={() => {
              player.current = undefined;
              setSession(null);
              setPast([]);
              saveBreaks([]);
            }}
          />
        );
      case '#lab':
        return <LabPage store={store} />;
      case '#models':
        return <ModelsPage store={store} />;
      case '#training':
        return <TrainingPage store={store} />;
      case '#solver':
        return (
          <SolverPage
            finished={session && isFinished(session.record) ? session.record.puzzle.givens : null}
          />
        );
      case '#arena':
        return (
          <ArenaPage
            played={
              session && solved
                ? { givens: session.record.puzzle.givens, elapsed: session.state.elapsed }
                : null
            }
          />
        );
      case '#break':
        return (
          <BreakPage inGame={!!active} onPlay={(puzzle, broke) => void start({ puzzle, broke })} />
        );
      default:
        return null;
    }
  };

  return (
    <Shell route={route}>
      {notice}
      <Suspense fallback={null}>
        {page() ?? (
          <Home
            past={past}
            session={active}
            slip={slip}
            thinking={!next.round}
            starting={starting}
            daily={daily}
            onStart={(wanted) => void start(wanted)}
            onContinue={goOn}
          />
        )}
      </Suspense>
    </Shell>
  );
}
