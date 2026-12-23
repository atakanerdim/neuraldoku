/**
 * Turns the games from /owner/model-games into a records file that ml/ can read:
 * npm run to-records -- <games.json> [<earlier games.json> ...]
 * Players who have withdrawn since are left out of the earlier files too; the server lists them
 * until 30 days after the season. Delete the earlier files afterwards.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { toRecords } from './records';
import type { ModelGames } from './records';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: npm run to-records -- <games.json> [<earlier games.json> ...]');
  process.exit(1);
}
const all = files.map((file) => JSON.parse(readFileSync(file, 'utf8')) as ModelGames);
const games = new Map(
  all.flatMap((part) => part.games.map((game) => [`${game.model_number} ${game.number}`, game])),
);
const records = toRecords(
  { games: [...games.values()], withdrawn: all.flatMap((part) => part.withdrawn) },
  new Date(),
);
mkdirSync('private', { recursive: true });
writeFileSync('private/league-records.json', JSON.stringify(records));
const players = new Set(records.games.map((game) => game.player)).size;
console.log(`private/league-records.json: ${records.games.length} games by ${players} players.`);
