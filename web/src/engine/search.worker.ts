import type { Level } from './difficulty';
import { search } from './search';

/** Looks for one puzzle per message; the owner asks for the next one. */
self.onmessage = ({ data }: MessageEvent<{ level: Level; seed: number }>) => {
  self.postMessage({ ...data, givens: search(data.level, data.seed) });
};
