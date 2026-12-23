import { createContext, useContext } from 'react';
import type { Technique } from '../engine/techniques';
import { TECHNIQUE_NAMES } from '../ui/labels';

/** Technique name inside a sentence: "Naked pair" → "naked pair"; X-wing and XY-wing stay as they are. */
export function inSentence(technique: Technique): string {
  const name = TECHNIQUE_NAMES[technique];
  return name.startsWith('X') ? name : name.toLowerCase();
}

/** Who the page is about, in words. "You" and "they" take the same verb forms. */
export type Person = {
  name: string;
  they: string;
  them: string;
  their: string;
  /** After "to see". */
  self: string;
};

export const YOU: Person = {
  name: 'you',
  they: 'you',
  them: 'you',
  their: 'your',
  self: 'yourself',
};
export const EXAMPLE: Person = {
  name: 'the example player',
  they: 'they',
  them: 'them',
  their: 'their',
  self: 'the player',
};

export const PersonContext = createContext(YOU);
export const usePerson = () => useContext(PersonContext);

export const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
