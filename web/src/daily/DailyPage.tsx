import type { GameStore } from '../game/storage';
import { DailyCard } from './DailyCard';
import type { DailyGame } from './summary';

/** Today's puzzle after it is solved, opened again from the home page. */
export function DailyPage({ solved, store }: { solved: DailyGame | null; store: GameStore }) {
  return (
    <main className="home">
      <h1>Daily puzzle</h1>
      {solved ? (
        <>
          <p>You have solved today’s puzzle. The next one comes at midnight.</p>
          <DailyCard record={solved} store={store} />
        </>
      ) : (
        <p>
          You have not solved today’s puzzle yet. <a href="#">Go to the home page</a>
        </p>
      )}
    </main>
  );
}
