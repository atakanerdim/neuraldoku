import { producePuzzle } from './choose';
import type { PuzzleRequest } from './choose';

self.onmessage = ({ data }: MessageEvent<PuzzleRequest>) => {
  self.postMessage(producePuzzle(data));
};
