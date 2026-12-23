/**
 * Makes the file of secrets for the server: npm run make-secrets -- <file downloaded from Google>
 * It goes to private/, which git ignores. Prints no secret.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { secretsFrom } from './secrets';
import type { Secrets } from './secrets';

const [download] = process.argv.slice(2);
if (!download) {
  console.error('Usage: npm run make-secrets -- <client_secret_….json>');
  process.exit(1);
}
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as unknown;
const file = 'private/secrets.json';
const { secrets, back } = secretsFrom(
  read(download),
  existsSync(file) ? (read(file) as Partial<Secrets>) : {},
  () => randomBytes(32).toString('base64'),
);
mkdirSync('private', { recursive: true });
writeFileSync(file, JSON.stringify(secrets, null, 2), { mode: 0o600 });
console.log(`${file} is ready. Google sends players back to ${back}`);
