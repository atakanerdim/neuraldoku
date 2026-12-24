import { Suspense, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { saveBreaks } from './break/breaks';
import { DailyPage } from './daily/DailyPage';
import { useDaily } from './daily/useDaily';
import { puzzleOf } from './daily/useToday';
import type { Puzzle } from './engine/generator';
import { formatGrid } from './engine/grid';
import { randomSeed } from './engine/random';
import type { GameRecord } from './game/events';
import { freshPuzzle, takeFromStock } from './game/newPuzzle';
import { finishTime } from './game/race';
import { GameSession, isFinished } from './game/session';
import { hasMovedOn, newRecord } from './game/state';
import { fillStockSoon } from './game/stock';
import type { GameStore } from './game/storage';
import { beginLeagueGame, handIn, handInLeft, isTooLate } from './league/game';
import type { LeagueProps } from './league/LeaguePage';
import { hasLeague } from './league/server';
import { chancesFor, loadTarget, saveTarget } from './predict/decision';
import type { GameChoice } from './predict/decision';
import { forecastTime } from './predict/forecast';
import type { Forecast } from './predict/forecast';
import { withGhost } from './predict/ghost';
import { learnPace } from './predict/stuck';
import type { Pace } from './predict/stuck';
import { ExamplePage, ProfilePage } from './profile/ProfilePage';
import { lazyPage } from './shell/lazyPage';
import { Shell } from './shell/Shell';
import { swap } from './shell/swap';
import { usePlace } from './shell/usePlace';
import { useRoute } from './shell/useRoute';
import { End } from './ui/End';
import { GameScreen } from './ui/GameScreen';
import { Home } from './ui/Home';
import { Records } from './ui/Records';
import { NextSlip } from './ui/Slip';
import { pickRound, useNextRound } from './ui/useNextRound';
import type { Offer } from './ui/useNextRound';

// Separate chunks: the code of these pages is downloaded only when one of them is opened.
const LabPage = lazyPage(() => import('./lab/LabPage'));
const ModelsPage = lazyPage(() => import('./lab/ModelsPage'));
const TrainingPage = lazyPage(() => import('./lab/TrainingPage'));
const SolverPage = lazyPage(() => import('./solver/SolverPage'));
const ArenaPage = lazyPage(() => import('./arena/ArenaPage'));
const BreakPage = lazyPage(() => import('./break/BreakPage'));
const LearnPage = lazyPage(() => import('./learn/LearnPage'));

// The condition leaves the page out of a build that has no league.
const LeaguePage = lazyPage<LeagueProps>(() =>
  import.meta.env.VITE_LEAGUE_URL
    ? import('./league/LeaguePage')
    : Promise.reject(new Error('This build has no league')),
);

const LAZY = {
  '#lab': LabPage,
  '#pick': LabPage,
  '#models': ModelsPage,
  '#training': TrainingPage,
  '#solver': SolverPage,
  '#arena': ArenaPage,
  '#break': BreakPage,
  '#learn': LearnPage,
  ...(hasLeague() && { '#league': LeaguePage }),
};

const TITLES: Record<string, string> = {
  '#game': 'Game',
  '#daily': 'Daily puzzle',
  '#learn': 'Sudoku in a minute',
  '#install': 'Put it on your phone',
  '#profile': 'You',
  '#example': 'Example player',
  '#records': 'Your games',
  '#lab': 'Inside Doku’s head',
  '#pick': 'How Doku picks your next round',
  '#models': 'Four opinions',
  '#training': 'Train your own',
  '#solver': 'Watch it solve',
  '#break': 'Break the AI',
  '#arena': 'Arena',
  '#league': 'League',
};

/** Filled in when the app is built (vite.config.ts). */
declare const APP_VERSION: string;

/** A puzzle the player made, and the network it broke. */
type OwnPuzzle = { puzzle: Puzzle; broke: string };

type Props = { store: GameStore; games: GameRecord[] };

/** A puzzle to play, with what the models said about the player and it before the game. */
type Deal = { puzzle: Puzzle; choice?: GameRecord['choice']; forecast?: Forecast | null };

/** A game only ever gets longer. The same list again would have the next round picked again. */
const isSame = (a: readonly GameRecord[], b: readonly GameRecord[]) =>
  a.length === b.length &&
  a.every(({ id, events }, i) => id === b[i]!.id && events.length === b[i]!.events.length);

const never = () => () => undefined;

export function App({ store, games }: Props) {
  const [route, go] = useRoute(LAZY);
  const player = useRef(games.at(-1)?.player);
  const [saveFailed, setSaveFailed] = useState(false);
  const [starting, setStarting] = useState(false);

  /** Are there games that could not be read? */
  const [unread, setUnread] = useState(false);

  function open(game: GameRecord): GameSession {
    const opened = new GameSession(game, (record) => {
      store.save(record).then(
        (kept) => {
          setSaveFailed(false);
          follow(opened, kept);
        },
        () => setSaveFailed(true),
      );
    });
    return opened;
  }
  /** If the game went on in another window, it goes on from there in this one too. */
  function follow(opened: GameSession, kept: GameRecord) {
    if (hasMovedOn(kept, opened.record))
      setSession((current) => (current === opened ? open(kept) : current));
  }
  const [session, setSession] = useState(() => {
    const unfinished = games.findLast((g) => !isFinished(g));
    if (!unfinished) return null;
    const session = open(unfinished);
    if (isTooLate(unfinished)) session.abandon();
    // Leaving the page paused it. With nothing played yet, it does not wait behind that pause.
    const untouched = unfinished.events.every(({ type }) => type === 'pause' || type === 'resume');
    if (route === '#game' && untouched) session.resume();
    return session;
  });
  const [pace, setPace] = useState(() => learnPace(games.filter(isFinished)));
  const active = session && !isFinished(session.record) ? session : null;

  // The status alone: a move must not draw the whole app again.
  const status = useSyncExternalStore(session?.subscribe ?? never, () =>
    session && isFinished(session.record) ? session.state.status : null,
  );
  const solved = status === 'completed';
  /** The id of the game whose board has had its moment, so that its end can be shown. */
  const [ended, setEnded] = useState<string | null>(null);
  useEffect(() => {
    // At once: the server's clock runs until the moves arrive. The end screen says what came of it.
    if (solved && session?.record.league) handIn(session.record).catch(() => {});
  }, [solved, session]);
  const atEnd = route === '#game' && solved && ended === session?.record.id;

  /**
   * All of the player's records, read again whenever a game was left or has ended, and when the
   * player comes back to this window: they may have played in another one.
   */
  const [past, setPast] = useState(games);
  const inGame = route === '#game' && !!active;
  const show = useEffectEvent((all: GameRecord[]) => {
    setPast((old) => (isSame(old, all) ? old : all));
    const kept = all.find((game) => game.id === session?.record.id);
    if (session && kept) follow(session, kept);
  });
  useEffect(() => {
    let current = true;
    const read = () => {
      store.all().then(
        (all) => {
          if (!current) return;
          setUnread(false);
          show(all);
        },
        () => current && setUnread(true),
      );
    };
    const onShow = () => {
      if (!document.hidden) read();
    };
    if (!inGame) read();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, [store, inGame, route]);

  const daily = useDaily(past);
  const [target, setTarget] = useState(loadTarget);
  // Not before the records hold the game that has just ended: it changes the pick.
  const recorded = past.some((g) => g.id === session?.record.id && isFinished(g));
  const next = useNextRound(past, target, atEnd ? recorded : route !== '#game' && !active);

  /** Uses the round shown on the slip, if there is one. */
  const deal = async (wanted: GameChoice | OwnPuzzle, records: GameRecord[]): Promise<Deal> => {
    if (typeof wanted === 'object') return { puzzle: wanted.puzzle };
    if (wanted === 'daily') return { puzzle: await puzzleOf(daily.day) };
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
    if (active?.record.league) handInLeft(store, active.record).catch(() => {});
  };

  const play = (game: GameRecord, newPace: Pace) => {
    setPace(newPace);
    setSession(open(game));
  };

  const startLeague = async (slot: number) => {
    player.current ??= crypto.randomUUID();
    const records = await store.all().catch(() => past);
    const record = await beginLeagueGame(slot, records, player.current);
    if (record.id === active?.record.id) {
      go('#game');
      return;
    }
    go('#game', () => {
      leave();
      play(record, learnPace(records.filter(isFinished)));
    });
  };

  const start = async (wanted: GameChoice | OwnPuzzle) => {
    setStarting(true);
    const records = await store.all().catch(() => past);
    const { puzzle, choice, forecast } = await deal(wanted, records);
    player.current ??= records.at(-1)?.player ?? crypto.randomUUID();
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
    go('#game', () => {
      leave();
      play(game, newPace);
      setStarting(false);
    });
  };

  useEffect(fillStockSoon, []);

  // The end of a game takes the place of its board, at the same address.
  usePlace(atEnd ? `#end-${ended}` : route);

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

  const notice =
    !store.persistent || saveFailed ? (
      <p className="notice" role="status">
        This browser does not allow saving. You can play, but the game is lost when you close the
        tab.
      </p>
    ) : (
      unread && (
        <p className="notice" role="status">
          Your games could not be read. Reload the page and try again.
        </p>
      )
    );

  if (route === '#game' && session && !atEnd && status !== 'abandoned') {
    return (
      <>
        {notice}
        <GameScreen
          key={session.key}
          session={session}
          pace={pace}
          onDone={() => swap(() => setEnded(session.record.id))}
        />
      </>
    );
  }

  const goOn = () => {
    active?.resume();
    go('#game');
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

  const offer: Offer = {
    round: next.round,
    target,
    onTarget: changeTarget,
    starting,
    onPlay: () => void start('personal'),
  };
  const slip = <NextSlip past={past} {...offer} />;
  const last = solved ? session!.record : past.findLast((g) => finishTime(g.events) !== null);
  /** The puzzle the player solved last. In the lab, Doku and other programs try it, too. */
  const played = last ? { givens: last.puzzle.givens, elapsed: finishTime(last.events)! } : null;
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
        // Without a game to show, null leads to the start page.
        return atEnd ? (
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
        ) : null;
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
        return <ProfilePage store={store} target={target} round={next.round} />;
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
      case '#pick':
        return <LabPage store={store} offer={offer} onBack={active && goOn} />;
      case '#models':
        return <ModelsPage store={store} />;
      case '#training':
        return <TrainingPage store={store} />;
      case '#solver':
        return <SolverPage finished={played?.givens ?? null} />;
      case '#arena':
        return <ArenaPage played={played} />;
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
