import { useEffect, useState } from 'react';
import type { Puzzle } from '../engine/generator';
import { newPuzzle } from '../game/newPuzzle';
import { dailyRequest } from './daily';

let made: { day: string; puzzle: Promise<Puzzle> } | null = null;

/** The puzzle of that day. It is made once, whoever asks for it first. */
export function puzzleOf(day: string): Promise<Puzzle> {
  if (made?.day !== day) made = { day, puzzle: newPuzzle(dailyRequest(day)) };
  return made.puzzle;
}

/** The same for a page to show; null while it is being made. */
export function usePuzzleOf(day: string): Puzzle | null {
  const [ready, setReady] = useState<{ day: string; puzzle: Puzzle } | null>(null);
  useEffect(() => {
    let current = true;
    void puzzleOf(day).then((puzzle) => current && setReady({ day, puzzle }));
    return () => void (current = false);
  }, [day]);
  return ready?.day === day ? ready.puzzle : null;
}
