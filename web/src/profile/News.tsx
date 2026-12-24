import { shiftOf } from '../predict/lesson';
import type { Skill } from '../predict/lesson';
import { formatPercent } from '../ui/labels';
import { MOVES, plural } from '../ui/words';
import styles from './News.module.css';
import { capital, usePerson, YOU } from './text';
import type { Person } from './text';

const shiftIn = ({ before, chance }: Skill) => shiftOf({ from: before, to: chance });

/** What the latest round did to a card: turned it over, changed its number, or nothing to see. */
export function newsOf(skill: Skill): 'turned' | 'changed' | null {
  if (skill.latest === 0) return null;
  if (skill.latest === skill.outcomes.length) return 'turned';
  return shiftIn(skill) === 0 ? null : 'changed';
}

/** What the player did there, and what that did to its opinion. */
function reason(skill: Skill, { they, them, their }: Person): string {
  const { technique, chance, before, outcomes, latest } = skill;
  const { one, many } = MOVES[technique];
  const up = chance > before;
  const right = outcomes.slice(-latest).filter(Boolean).length;
  const count = up ? right : latest - right;
  const now = `now I give ${them} ${formatPercent(chance)}`;
  const then = `not ${formatPercent(before)}`;
  // Every move says a little about the player as a whole, and so about the other kinds too.
  if (count === 0)
    return `${capital(their)} other moves changed my mind about ${many}: ${now}, ${then}.`;
  const share = count < latest ? `${count} of ${latest}` : latest === 2 ? 'both' : `all ${latest}`;
  const what = latest === 1 ? one : `${share} ${many}`;
  return `${capital(they)} ${up ? `got ${what} right` : `missed ${what}`}, so ${now} there, ${then}.`;
}

type Props = {
  skills: readonly Skill[];
  /** The round still goes on, or it was the first one of all. */
  open: boolean;
  first: boolean;
};

/** Above the cards: what the latest round did to them, and the change that says most. */
export function News({ skills, open, first }: Props) {
  const person = usePerson();
  const { they, their } = person;
  const count = (news: 'turned' | 'changed') =>
    skills.filter((skill) => newsOf(skill) === news).length;
  const [turned, changed] = [count('turned'), count('changed')];
  const did = [
    ...(turned > 0 ? [`turned over ${plural(turned, 'card')}`] : []),
    ...(changed > 0 ? [`changed ${turned > 0 ? changed : plural(changed, 'card')}`] : []),
  ];
  const [most] = skills
    .filter((skill) => newsOf(skill) && shiftIn(skill) !== 0)
    .sort((a, b) => Math.abs(shiftIn(b)) - Math.abs(shiftIn(a)));

  return (
    <div className={styles.news}>
      <h2 id="cards">
        {open ? 'This' : `${capital(their)} ${first ? 'first' : 'last'}`} round{' '}
        {did.join(' and ') || 'changed no card'}
      </h2>
      <p>
        {most ? reason(most, person) : `${capital(they)} played as I expected.`}{' '}
        {person === YOU && <a href="#lab">Watch me learn</a>}
      </p>
      <p className={styles.how}>
        The numbers say how often I expect a move to go right. Open a card to see why.
      </p>
    </div>
  );
}
