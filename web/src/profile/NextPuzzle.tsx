import { TECHNIQUES } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { chancesFor, DECISION_MODEL } from '../predict/decision';
import { formatPercent } from '../ui/labels';
import styles from './Profile.module.css';
import { capital, inSentence, usePerson, YOU } from './text';

/**
 * How predictions become a decision. No puzzle is generated here; this only shows the numbers behind
 * the choice. DECISION_MODEL always decides, whichever model is selected on the page.
 */
export function NextPuzzle({ games, target }: { games: readonly GameRecord[]; target: number }) {
  const person = usePerson();
  const { them, their } = person;
  const chances = chancesFor(games);
  const { id, chance } = TECHNIQUES.map((t) => ({ id: t.id, chance: chances[t.id] })).reduce(
    (a, b) => (Math.abs(b.chance - target) < Math.abs(a.chance - target) ? b : a),
  );
  return (
    <section className={styles.next} aria-labelledby="next-title">
      <h2 id="next-title">So {their} next puzzle</h2>
      <p>
        “Pick for me” games are chosen by the {DECISION_MODEL.name.toLowerCase()} of three models.{' '}
        {capital(their)} target is {formatPercent(target)}: {their} expected success on the hardest
        technique for {them} should be close to it.
      </p>
      <p>
        Right now the technique closest to the target is {inSentence(id)}, where the vote gives{' '}
        {them} {formatPercent(chance)}. Among the generated candidates, the puzzle closest to the
        target is chosen.
      </p>
      <a href="#">
        {person === YOU ? 'Play “Pick for me” from the home page' : 'Play a game of your own'}
      </a>
    </section>
  );
}
