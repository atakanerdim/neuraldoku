import { checkPuzzle } from './puzzle';

self.onmessage = ({ data }: MessageEvent<string>) => {
  self.postMessage(checkPuzzle(data));
};
