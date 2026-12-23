import { useCallback, useEffect, useRef, useState } from 'react';
import type { Grid } from '../engine/grid';
import type { DownloadMessage, MatchMessage, MatchRequest } from './arena.worker';
import type { Attempt, Contestant } from './contestants';

/** Missing: has not finished yet. Null: could not take part. */
export type Results = Partial<Record<Contestant, Attempt | null>>;

/** Runs the contestants in a worker; the network is not downloaded until the first `start`. */
export function useMatch() {
  /** Null until a match starts. */
  const [results, setResults] = useState<Results | null>(null);
  /** How much of the network has been downloaded; null before the download. */
  const [percent, setPercent] = useState<number | null>(null);
  const worker = useRef<Worker | null>(null);
  const run = useRef(0);

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  const start = useCallback((givens: Grid) => {
    if (!worker.current) {
      const created = new Worker(new URL('./arena.worker.ts', import.meta.url), {
        type: 'module',
      });
      created.onmessage = ({ data }: MessageEvent<MatchMessage | DownloadMessage>) => {
        if ('percent' in data) setPercent(data.percent);
        else if (data.run === run.current)
          setResults((before) => ({ ...before, [data.who]: data.attempt }));
      };
      created.onerror = () => {
        created.terminate();
        worker.current = null;
        setResults((before) => ({ search: null, techniques: null, network: null, ...before }));
      };
      worker.current = created;
    }
    run.current++;
    setResults({});
    worker.current.postMessage({ run: run.current, givens } satisfies MatchRequest);
  }, []);

  /** The puzzle changed: drops the results and ignores the ones still to come. */
  const reset = useCallback(() => {
    run.current++;
    setResults(null);
  }, []);

  return { results, percent, start, reset };
}
