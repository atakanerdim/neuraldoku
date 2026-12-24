# League

The one part of Neuraldoku that is not in the browser: a small server for a league with nicknames and a public ranking. It is optional: a build of the site without the league's address leaves its pages out, and the game works as before.

Everyone solves the same three puzzles each week: Easy, Easy+ and Medium. More solved puzzles come first, then fewer hints, then less time. A season lasts four weeks, and the next one begins at the moment it ends.

## How it works

- **The pages** are in `web/src/league/`. What they and the server both go by is in one file, `web/src/league/rules.ts`; next to it are the terms (`terms.ts`), the privacy notice (`notice.ts`) and the boxes (`joining.ts`).
- `src/router.ts` lists all requests. The server is a Cloudflare Worker with a D1 database (`migrations/`).
- **Signing in.** The player signs in on Google's page. The server keeps only a keyed fingerprint of the account's number, not the number, the name or the address (`src/signIn.ts`, `src/google.ts`). The same account finds the same nickname on every device. A sign-in lasts as long as the player's data, so that they can always see it and delete it.
- **Seasons.** They follow each other by themselves, because they are loaded years ahead, puzzles included (`scripts/season.ts`). For each one, players accept the terms again; those who do not are deleted 30 days after their last season. The ranking of the season before stays on the page for as long as its data. The owner's account stays without playing, so that the league always has one.
- **Playing.** The server hands out the puzzle, starts the clock and plays the submitted moves again on the same engine as the game (`src/games.ts`, `src/board.ts`). Every player sees the puzzle in a version of their own, so a friend's solution does not fit.
- **Copying from a solver** cannot be prevented. A game that looks as if someone typed off a solution waits until the league's owner has looked at it. A program can get around that check, and hints that a changed app does not report cannot be seen at all. The owner's page (`#league/owner`) therefore also lists the games of those who are ahead, and any solved game can be turned down or taken back. Players see which of their games were turned down, also after the week, and can object.
- **Terms, notice, consent.** The league rests on the terms that players accept; the privacy notice is only read; explicit consent is asked for by itself, and only for measuring the player models. Nobody is admitted without the first two boxes; the third may stay empty (`src/consent.ts`). When `CONSENT_VERSION` goes up, everyone is asked again before their next game.
- **Deleting.** Players can download and delete their data at any time. The rest is deleted once a day when its time is up (`src/cleanup.ts`): moves 7 days after their week, everything else 30 days after the season. The moves of a game that is being checked or was turned down, and those of a player who was removed, stay until then too, so that there is something to look at when the player objects.
- **Removing a player.** The owner can take a player who breaks the rules or is under 18 out of the season. The results are no longer shown and the account cannot play, but the data stays, so that the owner can take it back when the player objects. After that the owner can also delete the data for good; the account then stays out until the season ends.

The browser keeps the sign-in in `localStorage`. All pages with the same origin can read it, and on GitHub Pages every project of one account has the same origin. Publish only pages there that you trust, and sign out as the owner when you are done.

## Trying it

`npm ci`, then `npm run check`. The tests run the real server in Cloudflare's runtime on this computer, with simulated players and a simulated Google. Nothing is sent anywhere.

`npm run test:e2e` tries the pages in Chromium with that server behind them: joining, playing, coming back on another device, downloading and deleting. It also looks at every state of every page, from the width of a small phone to that of a large screen. It needs `npm ci` in `web/` too. The workflow "Other browsers" does the same in the engines of Firefox and Safari.

## Putting it online

This costs nothing on Cloudflare's free plan. When a limit of the plan is reached, the league stops until midnight UTC and the game goes on. The first limit is what the database may read in a day (5 million rows). Working out the rankings reads about 3,500 rows a day for each player who solves everything, so a season has room for about 1,400 of them.

1. Finish the texts (`terms.ts`, `notice.ts` and `joining.ts` in `web/src/league/`) and set `CONSENT_VERSION` (`rules.ts`).
2. `npx wrangler login`, then make the database: `npx wrangler d1 create neuraldoku-league --jurisdiction eu`. Its place cannot be changed later, so check that `npx wrangler d1 info neuraldoku-league --json` names the jurisdiction `eu`. Then `npx wrangler deploy`, which finds the database by its name and prints the Worker's address. Nobody can sign in yet.
3. `npx wrangler d1 migrations apply neuraldoku-league --remote`, also after each change in `migrations/`.
4. In the settings of the GitHub repository, under Secrets and variables > Actions > Variables, set:
   - `LEAGUE_URL`: the Worker's address, starting with `https://` and without a slash at the end
   - `LEAGUE_CONTROLLER` and `LEAGUE_CONTACT`: who runs the league and is responsible for the data, and an e-mail address. Both appear in the terms and in the privacy notice. A Google Group works as the address if everyone may post and only the owner can see the conversations and members.

   Then run the CI workflow on `main` again. The league is now at `#league` on the site, but no menu leads there. The texts are at `terms.html` and `privacy.html`.

5. In the Google Cloud console, open Google Auth Platform:
   - Branding: the links to the game, to the privacy notice and to the terms, and both authorized domains (the site's and the Worker's).
   - Audience: External, then Publish app. Until then, Google calls the app a test, but this keeps nobody out: whoever has a Google Account can sign in to an app that asks for no more than `openid` and `email`.
   - Clients: a client of the type Web application with the redirect address `https://<the Worker's address>/sign-in/back`. Download its JSON file at once; Google shows the secret only then.
6. `npm run make-secrets -- <the JSON file>`, then `npx wrangler secret bulk private/secrets.json`. Keep a copy of `FINGERPRINT_KEY` in a password manager and delete both files. Cloudflare does not show the key again, and if it is lost or changed, nobody finds their nickname again.
7. Try it yourself for a week: `npm run make-season -- 1 <today> 1`, then `npx wrangler d1 execute neuraldoku-league --remote --file private/season-1.sql`. The file holds the solutions: keep it out of git. Three things only show here, because the tests simulate them: signing in with a real Google Account, also from the home screen of an iPhone; the clean-up, which runs once a day; and the limit on requests. For the limit, ask for `<the Worker's address>/ranking?week=1` forty times within a minute: the last answers should have the status 429.
8. The owner signs in at `#league`, chooses a nickname and is made owner: `npx wrangler d1 execute neuraldoku-league --remote --command "UPDATE player SET owner = 1 WHERE nick = '<nickname>'"`
9. When everything works, load the seasons: `npm run make-season -- 2 <first day> 4 130` makes ten years of them, and `private/season-2.sql` goes to the server as in step 7. Then run `scripts/end-trial.sql` in the same way: it deletes the trial and keeps the owner. Delete `private/season-2.sql`. A season starts at midnight UTC.
10. Check what the privacy notice says about data abroad: it names the state of the law on the day it was written, among other things that the authority in Türkiye has not declared any country adequate.
11. Set the variable `LEAGUE_IN_MENU` to `1` and run the workflow again. Now everyone sees the league, and until the first day when it starts.

To take the league off the site, delete the variable `LEAGUE_URL` and run the workflow again. To take it out of the menu only, so that players still reach their data, delete `LEAGUE_IN_MENU` instead.

## While it runs

Seasons, puzzles, rankings and deleting go on by themselves. What is left for a person:

- Look at `#league/owner` at least once a week. Games that look copied wait there until a person decides.
- Answer messages to the contact address within 30 days, and delete them within a year.
- Players can object to a decision until 14 days after the season, or within 14 days of a later decision. Look at the game again, and let it count if the doubt was wrong. The data goes 30 days after the season, so the server takes no decision against a player later than 16 days after it. When the next season has begun by then, a player can be removed from it once they have joined it. Look at the contact address once more on the day before the data goes.
- Ask a player before you remove them because of a message from someone else. The message may be wrong, or about someone who had the nickname before.
- If it is certain that a player is under 18, remove them and then delete the data.

## Measuring the player models

Games of players who agreed are copied under a random number, without nickname and dates, when their moves are deleted. Games that are being checked or were turned down are left out, and so are players who were removed. The copies stay on the server as long as the season's data. The owner downloads them at `#league/owner`; `npm run to-records -- <file>` turns the file into records that `ml/` reads.

- Every download holds all games of the players who agree at that moment. Use a new one each time, so that those who have withdrawn are left out.
- The privacy notice promises that downloaded copies are deleted within 30 days, and never later than on the server. The day is in the file's name. It also holds for the records made from it.
- Never publish the games: their times add up to those in the public ranking, so players can be recognised.
