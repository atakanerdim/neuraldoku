import type { Checked } from './puzzle';

/** A puzzle built to resist search could otherwise keep the check busy for hours. */
const PATIENCE_MS = 10_000;

export function checkInWorker(text: string): Promise<Checked> {
  const worker = new Worker(new URL('./check.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Checked>((resolve) => {
    const timer = setTimeout(
      () => resolve({ problem: 'Checking this puzzle takes too long. Try another one.' }),
      PATIENCE_MS,
    );
    worker.onmessage = ({ data }: MessageEvent<Checked>) => {
      clearTimeout(timer);
      resolve(data);
    };
    worker.onerror = () => {
      clearTimeout(timer);
      resolve({ problem: 'The check could not start. Reload the page and try again.' });
    };
    worker.postMessage(text);
  }).finally(() => worker.terminate());
}
