import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DIGITS } from '../engine/grid';
import { applyStep } from '../engine/techniques';
import type { GameSession, Help } from '../game/session';
import type { GameStore } from '../game/storage';
import { clockOf } from '../league/game';
import { offerIsOpen } from '../predict/stuck';
import type { Pace } from '../predict/stuck';
import type { GameChoice } from '../predict/decision';
import { Board } from './Board';
import type { Highlight } from './Board';
import { ForecastNote } from './Forecast';
import { HintOffer } from './HintOffer';
import { HintPanel } from './HintPanel';
import { hintViews } from './hintText';
import { ARROWS, formatTime, gameName, namesOf } from './labels';
import { RaceStrip } from './RaceStrip';
import { Result } from './Result';
import { useHintOffer } from './useHintOffer';

type Props = {
  session: GameSession;
  store: GameStore;
  /** The player's pace, measured in the games before this one. */
  pace: Pace;
  preparing: boolean;
  onNewGame: (choice: GameChoice) => void;
};

function Clock({ session }: { session: GameSession }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="clock" role="timer" aria-label="Time">
      {formatTime(clockOf(session))}
    </span>
  );
}

function focusLostToBoard(screen: HTMLElement | null) {
  if (document.activeElement === document.body)
    screen?.querySelector<HTMLElement>('.cell.selected')?.focus({ preventScroll: true });
}

export function GameScreen({ session, store, pace, preparing, onNewGame }: Props) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const [selected, setSelected] = useState(() => Math.max(0, state.values.indexOf(0)));
  const [noteMode, setNoteMode] = useState(false);
  const [help, setHelp] = useState<Help | null>(null);
  const [viewIndex, setViewIndex] = useState(0);

  const playing = state.status === 'playing';
  const full = !state.values.includes(0);
  const { league } = session.record;
  // A hint costs a place in the league, so the game does not tempt the player there.
  useHintOffer(session, pace, playing && !full && !help && !league);

  const views = help?.kind === 'steps' ? hintViews(help.steps) : [];
  const view = views[viewIndex];
  const offered = playing && !full && !help && offerIsOpen(session.record.events);

  const screen = useRef<HTMLElement>(null);
  // The level list may have been scrolled down when the game was chosen, and turning a phone gives
  // the game another layout.
  useEffect(() => {
    // Not returned: new browsers give a promise here, which React would call as a cleanup.
    const show = () => void screen.current?.scrollIntoView();
    show();
    const landscape = window.matchMedia('(orientation: landscape)');
    landscape.addEventListener('change', show);
    return () => landscape.removeEventListener('change', show);
  }, []);

  // When the control in use disappears (a level, Resume, a closed hint), focus would fall back to
  // the top of the page. It goes to the board instead, where the keyboard is used.
  const answering = !!help || offered;
  useEffect(() => {
    if (!answering) focusLostToBoard(screen.current);
  }, [answering]);
  useEffect(() => {
    if (playing) focusLostToBoard(screen.current);
  }, [playing]);

  const act: GameSession['act'] = (action) => {
    // Notes help the player try the first stage alone; later stages draw over them.
    if (action.type !== 'note' || view?.stage !== 'where') setHelp(null);
    session.act(action);
  };
  const enter = (digit: number, asNote: boolean) =>
    act({ type: asNote ? 'note' : 'digit', cell: selected, digit });
  const showView = (index: number) => {
    const next = views[index];
    if (!next) return;
    session.reveal(index, next.step, next.stage);
    setViewIndex(index);
  };
  const askHelp = () => {
    if (view) {
      // Asking again reveals more of the open hint instead of logging a new one.
      showView(viewIndex + 1);
      return;
    }
    setHelp(session.help());
    setViewIndex(0);
  };

  const onKey = (event: KeyboardEvent) => {
    if (!playing) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      act({ type: 'undo' });
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const arrow = ARROWS[event.key];
    // Shift + digit writes a note; reads the key's position, so it works on any keyboard layout.
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
    if (arrow) {
      event.preventDefault();
      const row = (Math.floor(selected / 9) + arrow[0] + 9) % 9;
      const column = ((selected % 9) + arrow[1] + 9) % 9;
      setSelected(row * 9 + column);
    } else if (digit) {
      event.preventDefault();
      // The same digit again erases it, so a key held down must count only once.
      if (!event.repeat) enter(Number(digit), noteMode !== event.shiftKey);
    } else if (key === 'backspace' || key === 'delete') {
      act({ type: 'erase', cell: selected });
    } else if (key === 'n' && !event.repeat) {
      setNoteMode((on) => !on);
    }
  };
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // A league game goes on by itself, because its clock has never stopped.
  useLayoutEffect(() => {
    const onVisibility = () => {
      if (document.hidden) session.pause();
      else if (league) session.resume();
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [session, league]);

  let highlight: Highlight | null = null;
  if (help?.kind === 'steps' && view) {
    const before = help.steps.slice(0, view.step).reduce(applyStep, [...help.candidates]);
    highlight = { candidates: before, step: help.steps[view.step]!, stage: view.stage };
  }

  return (
    <main className="game" ref={screen}>
      <div className="game-bar">
        <h1>{gameName(session.record)}</h1>
        {state.status !== 'completed' && (
          <>
            <Clock session={session} />
            {!league && (
              <button type="button" onClick={() => (playing ? session.pause() : session.resume())}>
                {playing ? 'Pause' : 'Resume'}
              </button>
            )}
            {session.record.forecast && (
              <ForecastNote
                forecast={session.record.forecast}
                level={session.record.puzzle.level}
              />
            )}
            {session.record.choice?.trying && (
              <p className="new-technique">
                New to you in this puzzle: <strong>{namesOf(session.record.choice.trying)}</strong>.
              </p>
            )}
          </>
        )}
      </div>
      {session.record.race && state.status !== 'completed' && <RaceStrip session={session} />}

      <div className="board-area">
        {state.status === 'paused' ? (
          <div className="paused">
            <p>Game paused. The board stays hidden until you are back.</p>
            <button type="button" className="primary" autoFocus onClick={() => session.resume()}>
              Resume
            </button>
          </div>
        ) : (
          <Board
            state={state}
            selected={selected}
            onSelect={setSelected}
            wrong={help?.kind === 'wrong' ? help.cells : []}
            highlight={highlight}
          />
        )}
      </div>

      {state.status === 'completed' ? (
        <Result
          record={session.record}
          state={state}
          store={store}
          preparing={preparing}
          onNewGame={onNewGame}
        />
      ) : (
        <div className="controls">
          <div className="pad" role="group" aria-label="Digits">
            {DIGITS.map((digit) => {
              const left = 9 - state.values.filter((d) => d === digit).length;
              return (
                <button
                  key={digit}
                  type="button"
                  disabled={!playing}
                  className={left <= 0 ? 'digit used-up' : 'digit'}
                  aria-label={`${digit}, ${Math.max(0, left)} left`}
                  onClick={() => enter(digit, noteMode)}
                >
                  {digit}
                  <small>{Math.max(0, left)}</small>
                </button>
              );
            })}
          </div>
          <div className="tools">
            <button
              type="button"
              disabled={!playing}
              aria-pressed={noteMode}
              onClick={() => setNoteMode(!noteMode)}
            >
              Notes
            </button>
            <button
              type="button"
              disabled={!playing || state.history.length === 0}
              onClick={() => act({ type: 'undo' })}
            >
              Undo
            </button>
            <button
              type="button"
              disabled={!playing}
              onClick={() => act({ type: 'erase', cell: selected })}
            >
              Erase
            </button>
            <button type="button" disabled={!playing} onClick={askHelp}>
              Hint
            </button>
          </div>
          <div aria-live="polite">
            {help && playing ? (
              <HintPanel
                help={help}
                views={views}
                index={viewIndex}
                highlight={highlight}
                onIndex={showView}
                onPlace={({ cell, digit }) => {
                  setSelected(cell);
                  act({ type: 'digit', cell, digit });
                }}
                onClose={() => setHelp(null)}
              />
            ) : full ? (
              <p>The board is full but not right. Hint shows the wrong digits.</p>
            ) : (
              offered && <HintOffer onAccept={askHelp} onDecline={() => session.decline()} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
