import type { Technique } from '../engine/techniques';
import { TECHNIQUE_NAMES } from '../ui/labels';

/** Technique name inside a sentence: "Naked pair" → "naked pair"; X-wing and XY-wing stay as they are. */
export function inSentence(technique: Technique): string {
  const name = TECHNIQUE_NAMES[technique];
  return name.startsWith('X') ? name : name.toLowerCase();
}
