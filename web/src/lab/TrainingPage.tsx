import type { GameStore } from '../game/storage';
import { Rooms } from './Rooms';

export default function TrainingPage({ store }: { store: GameStore }) {
  void store;
  return (
    <main className="page">
      <Rooms current="#training" />
    </main>
  );
}
