import { search } from './search';
import type { SearchedLevel } from './search';

/** Looks for one puzzle per message; the owner asks for the next one. */
self.onmessage = ({ data }: MessageEvent<{ level: SearchedLevel; seed: number }>) => {
  self.postMessage({ ...data, givens: search(data.level, data.seed) });
};
