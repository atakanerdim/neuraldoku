/**
 * Turns the file from the owner's page into records that ml/ can read:
 * npm run to-records -- <file>
 * The file holds all games of players who agree at that moment, so earlier files are not needed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { toRecords } from './records';
import type { ModelGames } from './records';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run to-records -- <the file from the owner page>');
  process.exit(1);
}
const { games, deleteBy } = JSON.parse(readFileSync(file, 'utf8')) as ModelGames;
if (Date.now() > deleteBy) {
  console.error('This copy should be deleted by now. Delete it and download a new one.');
  process.exit(1);
}
const records = toRecords(games, new Date());
mkdirSync('private', { recursive: true });
writeFileSync('private/league-records.json', JSON.stringify(records));
const players = new Set(records.games.map((game) => game.player)).size;
const day = new Date(deleteBy).toISOString().slice(0, 10);
console.log(`private/league-records.json: ${records.games.length} games by ${players} players.`);
console.log(`Delete it and ${file} by ${day}: the privacy notice promises it.`);
