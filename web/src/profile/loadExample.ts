import type { GameRecord } from '../game/events';

/** Plays the example games in a worker so the screen does not freeze; if it cannot start, here. */
export async function loadExample(): Promise<GameRecord[]> {
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL('./example.worker.ts', import.meta.url), { type: 'module' });
    const started = worker;
    return await new Promise<GameRecord[]>((resolve, reject) => {
      started.onmessage = ({ data }: MessageEvent<GameRecord[]>) => resolve(data);
      started.onerror = () => reject(new Error('Could not start the example player'));
    });
  } catch {
    return (await import('./examplePlayer')).exampleGames();
  } finally {
    worker?.terminate();
  }
}
