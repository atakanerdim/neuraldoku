import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { dailyRequest } from './daily/daily';
import { DailyPage } from './daily/DailyPage';
import { useDaily } from './daily/useDaily';
import { saveBreaks } from './break/breaks';
import { demandsOf, weakestDemand } from './engine/choose';
import type { Puzzle } from './engine/generator';
import { formatGrid } from './engine/grid';
import type { GameRecord } from './game/events';
import { randomSeed } from './engine/random';
import { freshPuzzle, newPuzzle } from './game/newPuzzle';
import { fillStock } from './game/stock';
import { GameSession, isFinished } from './game/session';
import { newRecord } from './game/state';
import type { GameStore } from './game/storage';
import { beginLeagueGame, handIn, isTooLate } from './league/game';
import { hasLeague, leagueInMenu } from './league/server';
import { chancesFor, DECISION_MODEL, loadTarget, saveTarget, untriedFor } from './predict/decision';
import type { GameChoice } from './predict/decision';
import { forecastTime } from './predict/forecast';
import { withGhost } from './predict/ghost';
import { learnPace } from './predict/stuck';
import { ExamplePage, ProfilePage } from './profile/ProfilePage';
import { GameScreen } from './ui/GameScreen';
import { Home } from './ui/Home';
import { Records } from './ui/Records';
import { SOLVER_PAGES } from './solver/SolverTabs';
import logo from './ui/logo.svg';

// Separate chunk: the lab code is downloaded only when its page is opened.
const LabPage = lazy(() => import('./lab/LabPage'));

// Separate chunk: the network's code is downloaded only when its page opens.
const SolverPage = lazy(() => import('./solver/SolverPage'));

const ArenaPage = lazy(() => import('./arena/ArenaPage'));
const BreakPage = lazy(() => import('./break/BreakPage'));

// The condition leaves the page out of a build that has no league.
const LeaguePage = lazy(() =>
  import.meta.env.VITE_LEAGUE_URL
    ? import('./league/LeaguePage')
    : Promise.reject(new Error('This build has no league')),
);

const TITLES: Record<string, string> = {
  '#game': 'Game',
  '#profile': 'Profile',
  '#example': 'Example player',
  '#lab': 'ML lab',
  '#solver': 'Solver',
  '#break': 'Break the AI',
  '#arena': 'Solver arena',
  '#records': 'Records',
  '#daily': 'Daily puzzle',
  '#league': 'League',
};

const subscribeHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

const SOLVER_ROUTES = new Set<string>(SOLVER_PAGES.map((page) => page.route));

/** A puzzle the player made, and the network it broke. */
type OwnPuzzle = { puzzle: Puzzle; broke: string };

type Props = { store: GameStore; games: GameRecord[] };

export function App({ store, games }: Props) {
  const route = useSyncExternalStore(subscribeHash, () => window.location.hash);
  const player = useRef(games.at(-1)?.player);
  const [saveFailed, setSaveFailed] = useState(false);
  const [preparing, setPreparing] = useState(false);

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

  const daily = useDaily(store, games, route);
  const [target, setTarget] = useState(loadTarget);

  /** A puzzle that fits the player, given all of their records. A race never tries a technique. */
  const personalPuzzle = async (wanted: 'personal' | 'race') => {
    const past = await store.all().catch(() => games);
    const chances = chancesFor(past);
    const untried = wanted === 'personal' ? untriedFor(past) : [];
    const puzzle = await freshPuzzle({ chances, target, untried, seed: randomSeed() });
    const demands = demandsOf(puzzle.givens);
    const trying = untried.filter((technique) => demands.has(technique));
    const choice = {
      model: DECISION_MODEL.id,
      target,
      ...weakestDemand(puzzle.givens, chances),
      ...(trying.length > 0 && { trying }),
    };
    return { puzzle, choice };
  };

  const puzzleFor = async (
    wanted: GameChoice | OwnPuzzle,
  ): Promise<{ puzzle: Puzzle; choice?: GameRecord['choice'] }> => {
    if (typeof wanted === 'object') return { puzzle: wanted.puzzle };
    if (wanted === 'personal' || wanted === 'race') return personalPuzzle(wanted);
    if (wanted === 'daily') return { puzzle: await newPuzzle(dailyRequest(daily.day)) };
    return { puzzle: await freshPuzzle({ level: wanted, seed: randomSeed() }) };
  };

  /** The game in progress ends unfinished; in the league it counts as given up. */
  const leave = () => {
    active?.abandon();
    // If this fails, the league's page sends it later.
    if (active?.record.league) handIn(active.record).catch(() => {});
  };

  const play = (game: GameSession, past: readonly GameRecord[]) => {
    // The address first, so that the new game is not paused for being off the game screen.
    window.location.hash = '#game';
    setPace(learnPace(past));
    setSession(game);
  };

  const startLeague = async (slot: number) => {
    player.current ??= crypto.randomUUID();
    const past = await store.all().catch(() => games);
    const record = await beginLeagueGame(slot, past, player.current);
    if (record.id === active?.record.id) {
      window.location.hash = '#game';
      return;
    }
    leave();
    play(new GameSession(record, save), past.filter(isFinished));
  };

  const start = async (wanted: GameChoice | OwnPuzzle) => {
    setPreparing(true);
    const day = wanted === 'daily' ? daily.day : undefined;
    const { puzzle, choice } = await puzzleFor(wanted);
    leave();
    player.current ??= crypto.randomUUID();
    const past = await store.all().catch(() => games);
    const givens = formatGrid(puzzle.givens);
    const record = newRecord(puzzle, {
      id: crypto.randomUUID(),
      player: player.current,
      startedAt: new Date(),
      daily: day,
      broke: typeof wanted === 'object' ? wanted.broke : undefined,
      choice,
      forecast: forecastTime({ givens, level: puzzle.rating.level }, past) ?? undefined,
    });
    const pastPace = learnPace(past);
    const game =
      wanted === 'race'
        ? withGhost(record, { pace: pastPace, chances: chancesFor(past) }, randomSeed())
        : record;
    play(new GameSession(game, save), past);
    setPreparing(false);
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

  let screen;
  if (route === '#game' && session) {
    screen = (
      <GameScreen
        key={session.record.id}
        session={session}
        store={store}
        pace={pace}
        preparing={preparing}
        onNewGame={(wanted) => void start(wanted)}
      />
    );
  } else if (hasLeague() && /^#league(\/|$)/.test(route)) {
    screen = (
      <Suspense fallback={null}>
        <LeaguePage
          page={route.slice('#league/'.length)}
          store={store}
          current={active?.record ?? null}
          onPlay={startLeague}
          onGaveUp={(id) => {
            if (active?.record.id === id) active.abandon();
          }}
        />
      </Suspense>
    );
  } else if (route === '#daily') {
    screen = <DailyPage solved={daily.solved} store={store} />;
  } else if (route === '#solver') {
    screen = (
      <Suspense fallback={null}>
        <SolverPage
          finished={session && isFinished(session.record) ? session.record.puzzle.givens : null}
        />
      </Suspense>
    );
  } else if (route === '#arena') {
    const solved = session?.state.status === 'completed' ? session : null;
    screen = (
      <Suspense fallback={null}>
        <ArenaPage
          played={solved && { givens: solved.record.puzzle.givens, elapsed: solved.state.elapsed }}
        />
      </Suspense>
    );
  } else if (route === '#break') {
    screen = (
      <Suspense fallback={null}>
        <BreakPage inGame={!!active} onPlay={(puzzle, broke) => void start({ puzzle, broke })} />
      </Suspense>
    );
  } else if (route === '#lab') {
    screen = (
      <Suspense fallback={null}>
        <LabPage store={store} />
      </Suspense>
    );
  } else if (route === '#profile') {
    screen = <ProfilePage store={store} target={target} />;
  } else if (route === '#example') {
    screen = <ExamplePage />;
  } else if (route === '#records') {
    screen = (
      <Records
        store={store}
        onCleared={() => {
          player.current = undefined;
          setSession(null);
          saveBreaks([]);
        }}
      />
    );
  } else {
    screen = (
      <Home
        session={active}
        preparing={preparing}
        daily={daily}
        target={target}
        onTarget={(value) => {
          setTarget(value);
          saveTarget(value);
        }}
        onStart={(wanted) => void start(wanted)}
        onContinue={() => {
          active?.resume();
          window.location.hash = '#game';
        }}
      />
    );
  }

  return (
    <>
      <nav aria-label="Main navigation">
        <a href="#">
          <img src={logo} alt="" />
          Neuraldoku
        </a>
        <span className="nav-links">
          <a
            href="#profile"
            aria-current={route === '#profile' ? 'page' : route === '#example' ? 'true' : undefined}
          >
            Profile
          </a>
          <a href="#lab" aria-current={route === '#lab' ? 'page' : undefined}>
            Lab
          </a>
          <a href="#solver" aria-current={SOLVER_ROUTES.has(route) ? 'page' : undefined}>
            Solver
          </a>
          {leagueInMenu() && (
            <a
              href="#league"
              aria-current={
                route === '#league' ? 'page' : route.startsWith('#league/') ? 'true' : undefined
              }
            >
              League
            </a>
          )}
          <a href="#records" aria-current={route === '#records' ? 'page' : undefined}>
            Records
          </a>
        </span>
      </nav>
      {(!store.persistent || saveFailed) && (
        <p className="notice" role="status">
          This browser does not allow saving. You can play, but the game is lost when you close the
          tab.
        </p>
      )}
      {screen}
    </>
  );
}
