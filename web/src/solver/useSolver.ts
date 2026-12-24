import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Candidates, Grid } from '../engine/grid';
import type { NetworkName } from './network';
import type { SolverMessage, SolverRequest } from './solver.worker';
import type { Thought } from './thought';

/** How a run ended: the answer at the last step, and whether it follows the rules. */
export type SolverEnd = { thought: Thought; steps: number; solved: boolean };

export type SolverState = {
  phase: 'idle' | 'loading' | 'thinking' | 'solved' | 'gave-up' | 'error';
  thoughts: readonly Thought[];
  /** For each thought, the digits the network counted as possible (see mind.ts). */
  minds: readonly Candidates[];
  /** How much of the network has been downloaded. Null if it was there already. */
  percent: number | null;
};

const IDLE: SolverState = { phase: 'idle', thoughts: [], minds: [], percent: null };

function reduce(state: SolverState, action: SolverMessage | { type: 'start' | 'reset' }) {
  switch (action.type) {
    case 'reset':
      return IDLE;
    case 'start':
      return { ...IDLE, phase: 'loading' as const };
    case 'error':
      return { ...IDLE, phase: 'error' as const };
    case 'download':
      return { ...state, percent: action.percent };
    case 'thought': {
      const phase = action.solved ? 'solved' : action.last ? 'gave-up' : 'thinking';
      const thoughts = [...state.thoughts, action.thought];
      return { ...state, phase, thoughts, minds: [...state.minds, action.mind] } as const;
    }
  }
}

/** Runs the network in a worker; it is not downloaded until the first `start`. */
export function useSolver(name: NetworkName = 'trained') {
  const [state, dispatch] = useReducer(reduce, IDLE);
  const worker = useRef<Worker | null>(null);
  const run = useRef(0);
  const steps = useRef(0);
  const ended = useRef<((end: SolverEnd) => void) | undefined>(undefined);

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  /** `draft`: see SolverRequest. `onEnd` is called once, unless the run is cut short by `reset`, a new `start` or an error. */
  const start = useCallback(
    (givens: Grid, onEnd?: (end: SolverEnd) => void, draft?: number) => {
      if (!worker.current) {
        const created = new Worker(new URL('./solver.worker.ts', import.meta.url), {
          type: 'module',
        });
        created.onmessage = ({ data }: MessageEvent<SolverMessage>) => {
          if (data.type === 'thought' && data.run !== run.current) return;
          dispatch(data);
          if (data.type !== 'thought') return;
          steps.current++;
          if (data.last) ended.current?.({ ...data, steps: steps.current });
        };
        created.onerror = () => {
          created.terminate();
          worker.current = null;
          dispatch({ type: 'error' });
        };
        worker.current = created;
      }
      run.current++;
      steps.current = 0;
      ended.current = onEnd;
      dispatch({ type: 'start' });
      const request: SolverRequest = { run: run.current, givens, name };
      if (draft !== undefined) request.draft = draft;
      worker.current.postMessage(request);
    },
    [name],
  );

  /** The puzzle changed: drops old thoughts and ignores the remaining steps of the current run. */
  const reset = useCallback(() => {
    run.current++;
    dispatch({ type: 'reset' });
  }, []);

  return { state, start, reset };
}
