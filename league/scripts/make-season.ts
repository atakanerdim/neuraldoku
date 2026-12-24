/**
 * Makes the puzzles of a season: npm run make-season -- <number> <first day, YYYY-MM-DD> [weeks]
 * The file holds the solutions, so it goes to private/, which git ignores.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { seasonSql } from './season';

const [id, day = '', weeks = '4'] = process.argv.slice(2);
const startsAt = Date.parse(`${day}T00:00:00Z`);
if (!Number(id) || !startsAt || !Number(weeks)) {
  console.error('Usage: npm run make-season -- <number> <first day, YYYY-MM-DD> [weeks]');
  process.exit(1);
}
const file = `private/season-${id}.sql`;
mkdirSync('private', { recursive: true });
// Refuses to replace a season that players may already be playing.
writeFileSync(file, seasonSql(Number(id), startsAt, Number(weeks)), { flag: 'wx' });
console.log(`${file} is ready. The season starts at ${new Date(startsAt).toISOString()}.`);
