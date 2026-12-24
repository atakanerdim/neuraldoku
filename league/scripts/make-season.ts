/**
 * Makes the puzzles of a season, or of several that follow each other:
 * npm run make-season -- <number> <first day, YYYY-MM-DD> [weeks] [seasons]
 * The file holds the solutions, so it goes to private/, which git ignores.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { seasonsSql } from './season';

const [id, day = '', weeks = '4', seasons = '1'] = process.argv.slice(2);
const startsAt = Date.parse(`${day}T00:00:00Z`);
if (!Number(id) || !startsAt || !Number(weeks) || !Number(seasons)) {
  console.error('Usage: npm run make-season -- <number> <first day, YYYY-MM-DD> [weeks] [seasons]');
  process.exit(1);
}
const file = `private/season-${id}.sql`;
const { sql, endsAt } = seasonsSql(Number(id), startsAt, Number(weeks), Number(seasons));
mkdirSync('private', { recursive: true });
// Refuses to replace a season that players may already be playing.
writeFileSync(file, sql, { flag: 'wx' });
const dayOf = (time: number) => new Date(time).toISOString();
console.log(`${file} is ready: from ${dayOf(startsAt)} to ${dayOf(endsAt)}.`);
