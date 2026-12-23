# League server

The one part of Neuraldoku that is not in the browser: a small server for a league with nicknames and a public ranking. It is optional, and **it is not online yet**. Without it the game works as before.

Everyone solves the same three puzzles each week: Easy, Easy+ and Medium. More solved puzzles come first, then fewer hints, then less time.

## How it works

- `src/router.ts` lists all requests. The server is a Cloudflare Worker with a D1 database (`migrations/`).
- **Signing in.** The player signs in on Google's page. The server keeps only a keyed fingerprint of the account's number, not the number, the name or the address (`src/signIn.ts`, `src/google.ts`). The same account finds the same nickname on every device.
- **Playing.** The server hands out the puzzle, starts the clock and plays the submitted moves again on the same engine as the game (`src/games.ts`, `src/board.ts`). Every player sees the puzzle in a version of their own, so a friend's solution does not fit.
- **Copying from a solver** cannot be prevented. A game that looks copied waits until the league's owner has looked at it. Hints that a changed app does not report cannot be seen at all.
- **Consent.** Nobody is admitted without it, and measuring the player models needs a consent of its own (`src/consent.ts`).
- **Deleting.** Players can download and delete their data at any time. The rest is deleted once a day when its time is up (`src/cleanup.ts`): moves 7 days after their week, everything else 30 days after the season.

## Trying it

`npm ci`, then `npm run check`. The tests run the real server in Cloudflare's runtime on this computer, with simulated players and a simulated Google. Nothing is sent anywhere.

## Putting it online

This costs nothing on Cloudflare's free plan. When a limit of the plan is reached, the league stops until midnight UTC and the game goes on.

1. Finish the privacy notice and the consent text, publish them and set `CONSENT_VERSION`.
2. `npx wrangler login`, then `npx wrangler deploy`. This creates the database in the European Union and prints the Worker's address. Nobody can sign in yet.
3. `npx wrangler d1 migrations apply neuraldoku-league --remote`
4. In the Google Cloud console, open Google Auth Platform:
   - Branding: the links to the game and to the privacy notice, and both authorized domains (the site's and the Worker's).
   - Audience: External, then Publish app.
   - Clients: a client of the type Web application with the redirect address `https://<the Worker's address>/sign-in/back`. Download its JSON file at once; Google shows the secret only then.
5. `npm run make-secrets -- <the JSON file>`, then `npx wrangler secret bulk private/secrets.json`. Keep a copy of `FINGERPRINT_KEY` in a password manager and delete both files. If the key is lost or changed, nobody finds their nickname again.
6. `npm run make-season -- 1 <first day>`, then `npx wrangler d1 execute neuraldoku-league --remote --file private/season-1.sql`. The file holds the solutions: keep it out of git.
7. The owner signs in, chooses a nickname and is made owner: `npx wrangler d1 execute neuraldoku-league --remote --command "UPDATE player SET owner = 1 WHERE nick = '<nickname>'"`

## Measuring the player models

Games of players who agreed are copied under a random number, without nickname and dates. The owner saves the answer of `/owner/model-games` as a file; `npm run to-records -- <file>` turns it into records that `ml/` reads. Players who withdraw later are left out when the script runs again on all files.
