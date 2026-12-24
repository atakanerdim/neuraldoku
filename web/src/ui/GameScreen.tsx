import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { DIGITS } from '../engine/grid';
import { applyStep } from '../engine/techniques';
import { filledIn } from '../game/race';
import type { GameSession, Help } from '../game/session';
import { rivalProgress } from '../predict/rounds';
import { offerIsOpen } from '../predict/stuck';
import type { Pace } from '../predict/stuck';
import { Board } from './Board';
import type { Highlight } from './Board';
import styles from './GameScreen.module.css';
import { HintPanel } from './HintPanel';
import { hintViews } from './hintText';
import { ARROWS, gameName } from './labels';
import { Lanes } from './Lanes';
import { isStill } from './motion';
import { reasonsFor } from './reasons';
import { useHintOffer } from './useHintOffer';
import { Watcher } from './Watcher';

type Props = {
  session: GameSession;
  /** The player's pace, measured in the games before this one. */
  pace: Pace;
  /** The game is over and the board has had its moment. */
  onDone: () => void;
};

function focusLostToBoard(screen: HTMLElement | null) {
  if (document.activeElement === document.body)
    screen?.querySelector<HTMLElement>('.cell.selected')?.focus({ preventScroll: true });
}

export function GameScreen({ session, pace, onDone }: Props) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const [selected, setSelected] = useState(() => Math.max(0, state.values.indexOf(0)));
  const [noteMode, setNoteMode] = useState(false);
  const [help, setHelp] = useState<Help | null>(null);
  const [viewIndex, setViewIndex] = useState(0);
  /** Digits that a hint has shown to be wrong, by cell. They stay marked while they stand there. */
  const [caught, setCaught] = useState<ReadonlyMap<number, number>>(new Map());

  // Doku's side of the round is settled before the first move.
  const [{ record }] = useState(session);
  const rival = useMemo(() => rivalProgress(record), [record]);
  const total = state.givens.filter((digit) => digit === 0).length;
  const filled = filledIn(state);

  const playing = state.status === 'playing';
  const done = state.status === 'completed';
  const full = playing && filled === total;
  const { league } = record;
  const wrong = [...caught].flatMap(([c, digit]) => (state.values[c] === digit ? [c] : []));
  // A hint costs a place in the league, so the game does not tempt the player there.
  useHintOffer(session, pace, playing && !full && !help && !league);

  const views = help?.kind === 'steps' ? hintViews(help.steps) : [];
  const view = views[viewIndex];
  const offered = playing && !full && !help && offerIsOpen(session.record.events);

  const screen = useRef<HTMLElement>(null);
  useFlight(screen, session, filled);
  // The page may have been scrolled down when the game was chosen, and turning a phone gives the
  // game another layout.
  useEffect(() => {
    // Not returned: new browsers give a promise here, which React would call as a cleanup.
    const show = () => void screen.current?.scrollIntoView();
    show();
    const landscape = window.matchMedia('(orientation: landscape)');
    landscape.addEventListener('change', show);
    return () => landscape.removeEventListener('change', show);
  }, []);

  // When the control in use disappears (a level, Go on, a closed hint), focus would fall back to
  // the top of the page. It goes to the board instead, where the keyboard is used.
  const answering = !!help || offered;
  useEffect(() => {
    if (!answering) focusLostToBoard(screen.current);
  }, [answering]);
  useEffect(() => {
    if (playing) focusLostToBoard(screen.current);
  }, [playing]);

  const leave = useRef(onDone);
  useEffect(() => void (leave.current = onDone));
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => leave.current(), isStill() ? 0 : 1100);
    return () => clearTimeout(timer);
  }, [done]);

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
    const next = session.help();
    if (next?.kind === 'wrong')
      setCaught(new Map([...caught, ...next.cells.map((c) => [c, state.values[c]!] as const)]));
    setHelp(next);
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
  const { status } = state;
  useLayoutEffect(() => {
    const onVisibility = () => {
      if (document.hidden) session.pause();
      else if (league && status === 'paused') session.resume();
    };
    // The player may have looked away while the board was being dealt.
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [session, league, status]);

  let highlight: Highlight | null = null;
  if (playing && help?.kind === 'steps' && view) {
    const candidates = help.steps.slice(0, view.step).reduce(applyStep, [...help.candidates]);
    const step = help.steps[view.step]!;
    const { stage } = view;
    highlight = { candidates, step, stage, reasons: reasonsFor(step, stage, state.values) };
  }

  return (
    <main className={styles.game} ref={screen}>
      <h1 className={styles.name}>{gameName(session.record)}</h1>
      <div className={styles.seat}>
        <a href="#" className={styles.icon} aria-label="Back to the start page">
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <path
              d="M14 4l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
        <Watcher
          session={session}
          pace={pace}
          rival={rival}
          filled={filled}
          selected={selected}
          wrong={wrong}
          about={help ? 'hint' : full ? 'full' : null}
          offer={offered && { onAccept: askHelp, onDecline: () => session.decline() }}
        />
        {!league && (
          <button
            type="button"
            className={styles.icon}
            aria-label={playing || done ? 'Pause' : 'Resume'}
            disabled={done}
            onClick={() => (playing ? session.pause() : session.resume())}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              {playing || done ? (
                <path
                  d="M7.5 5v12M14.5 5v12"
                  stroke="currentColor"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M7 4.5l10 6.5-10 6.5z"
                  fill="currentColor"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              )}
            </svg>
          </button>
        )}
      </div>

      <Lanes session={session} rival={rival} filled={filled} total={total} />

      <div className={`paper ${styles.board}`}>
        {state.status === 'paused' ? (
          <div className={styles.paused}>
            <p>Your clock has stopped. The board stays hidden until you are back.</p>
            <button type="button" className="primary" autoFocus onClick={() => session.resume()}>
              Go on
            </button>
          </div>
        ) : (
          <Board
            state={state}
            selected={selected}
            onSelect={setSelected}
            wrong={wrong}
            highlight={highlight}
            solved={done}
          />
        )}
      </div>

      <div className={styles.pad} role="group" aria-label="Digits">
        {DIGITS.map((digit) => {
          const left = Math.max(0, 9 - state.values.filter((d) => d === digit).length);
          return (
            <button
              key={digit}
              type="button"
              disabled={!playing}
              className={left === 0 ? `${styles.digit} ${styles.usedUp}` : styles.digit}
              onClick={() => enter(digit, noteMode)}
            >
              {digit}
              <small>
                <span className="unseen">, </span>
                {left}
                <span className="unseen"> left</span>
              </small>
            </button>
          );
        })}
      </div>
      <div className={styles.tools}>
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
        <button
          type="button"
          className={offered ? `${styles.ask} ${styles.glow}` : styles.ask}
          disabled={!playing}
          onClick={askHelp}
        >
          Hint
        </button>
      </div>
      <div className={styles.help} aria-live="polite">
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
        ) : (
          full && (
            <p className={`paper ${styles.full}`}>
              Every cell has a digit, but not every digit is right. Hint shows the wrong ones.
            </p>
          )
        )}
      </div>
      {/* The offer stands above the board; this tells screen readers that it is there. */}
      <p className="unseen" role="status">
        {offered && 'Doku offers a hint.'}
      </p>
      <p className={styles.keys}>
        Keys: arrows, 1 to 9, N for notes, Backspace to erase, Ctrl+Z to undo.
      </p>
    </main>
  );
}

/** With every new digit a card flies from its cell to Doku, face down: one more guess to check. */
function useFlight(screen: RefObject<HTMLElement | null>, session: GameSession, filled: number) {
  const before = useRef(filled);
  useEffect(() => {
    const grew = filled > before.current;
    before.current = filled;
    const last = session.record.events.findLast((event) => event.type === 'place');
    if (!grew || !last || isStill() || !('animate' in Element.prototype)) return;
    const boxOf = (selector: string) =>
      screen.current?.querySelector(selector)?.getBoundingClientRect();
    const [from, to] = [boxOf(`[data-cell="${last.cell}"]`), boxOf(`.${styles.watcher}`)];
    if (!from || !to) return;

    const card = document.createElement('div');
    card.className = styles.flying!;
    card.style.width = `${from.width * 0.8}px`;
    document.body.append(card);
    const [x0, y0] = [from.left + from.width / 2, from.top + from.height / 2];
    const [x1, y1] = [to.left + to.width / 2, to.top + to.height * 0.75];
    const frames = Array.from({ length: 9 }, (_, i) => {
      const part = i / 8;
      const way = part * part * (3 - 2 * part);
      const arc = Math.sin(Math.PI * part);
      const [x, y] = [x0 + (x1 - x0) * way, y0 + (y1 - y0) * way - 30 * arc];
      return {
        transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${-18 * arc}deg) scale(${1 - 0.45 * way})`,
        opacity: i === 8 ? 0 : 1,
      };
    });
    card.animate(frames, { duration: 420 }).onfinish = () => card.remove();
    return () => card.remove();
  }, [filled, screen, session]);
}
