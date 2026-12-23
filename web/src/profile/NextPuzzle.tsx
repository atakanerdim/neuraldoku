import { TECHNIQUES } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { chancesFor, DECISION_MODEL } from '../predict/decision';
import { formatPercent } from '../ui/labels';
import styles from './Profile.module.css';
import { inSentence } from './text';

/**
 * How predictions become a decision. No puzzle is generated here; this only shows the numbers behind
 * the choice. DECISION_MODEL always decides, whichever model is selected on the page.
 */
export function NextPuzzle({ games, target }: { games: readonly GameRecord[]; target: number }) {
  const chances = chancesFor(games);
  const { id, chance } = TECHNIQUES.map((t) => ({ id: t.id, chance: chances[t.id] })).reduce(
    (a, b) => (Math.abs(b.chance - target) < Math.abs(a.chance - target) ? b : a),
  );
  return (
    <section className={styles.next} aria-labelledby="next-title">
      <h2 id="next-title">So your next puzzle</h2>
      <p>
        “Pick for me” games are chosen by the {DECISION_MODEL.name} model. Your target is{' '}
        {formatPercent(target)}: your expected success on the hardest technique for you should be
        close to it.
      </p>
      <p>
        Right now the technique closest to the target is {inSentence(id)}, where the model gives you{' '}
        {formatPercent(chance)}. Among the generated candidates, the puzzle closest to the target is
        chosen.
      </p>
      <a href="#">Play “Pick for me” from the home page</a>
    </section>
  );
}
