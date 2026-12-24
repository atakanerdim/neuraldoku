# Neuraldoku

**The sudoku that learns how you play, and lets you look inside the AI that does it.**

**[Play it in your browser](https://atakanerdim.github.io/neuraldoku/)**. You can also install it on a phone, and it works offline.

It guesses your chance of getting each move right, picks puzzles from those guesses, and offers a
hint when it thinks you are stuck. You can see what it thinks of you, watch a neural network solve
puzzles step by step, and take the learning itself apart. Everything runs in your browser: no
account, no server, and your games stay on your device.

<p align="center">
  <img src="docs/images/hint.gif" width="800" alt="A hard sudoku. The clock runs on, the game says “You look stuck”, and the hint shows where an X-wing is, why it works, and the digit that follows.">
</p>

<p align="center"><em>The game notices a long silence, offers a hint, and explains the step before it gives the digit away.</em></p>

> **Early stage.** The player models have been compared on simulated players only, and the neural
> solver is a small first version.

## What you can do in it

### See what the model thinks of you

For each technique, the pink band is where the model expects your success rate to be, and the bar is
where it really is. When the model is wrong about you, the page says so. No games yet? Look at an
[example player](https://atakanerdim.github.io/neuraldoku/#example), a made-up one.

<p align="center">
  <img src="docs/images/profile.png" width="800" alt="The profile page: a table of sudoku techniques, each with the model's expected range and the player's actual success rate.">
</p>

<p align="center"><em>A simulated player who is good at everything except hidden pairs.</em></p>

A second model, a hidden Markov model, follows each game second by second and estimates whether you
are stuck. Past 80%, the game offers a hint.

<p align="center">
  <img src="docs/images/stuck.png" width="800" alt="The chance of being stuck during one game. It rises while no digit is placed, crosses the 80% threshold, and drops when play goes on.">
</p>

### Watch a neural network think

Nobody told this network the rules of sudoku. It learned from solved puzzles. It fills in the whole
board at once, then goes over its own answer up to 16 times. You can also try to break it: take
digits away from a puzzle until the network gets it wrong, then play that puzzle yourself. In the
arena it meets two solvers that do know the rules, on the same puzzle. “Its pencil marks” shows the
digits it still counts as possible in each cell, read from the numbers inside it.

<p align="center">
  <img src="docs/images/solver.gif" width="800" alt="The network's answer to an expert puzzle, step by step. The first answer breaks many rules; each step fixes some of them until the board is solved.">
</p>

<p align="center"><em>Red cells break a rule, yellow cells have just changed. The small digits are the ones it is unsure about.</em></p>

### Take the learning apart

The lab trains small models in front of you. Race four optimizers down the same error surface,
change the learning rate, break the training on purpose, and see why it broke. With enough games
played, the lab trains on your own moves. It also opens up the models that guess your chances: change
what they assume, decide whether the next move is right, and see the estimate move.

<p align="center">
  <img src="docs/images/lab.png" width="800" alt="The lab: SGD, momentum, RMSProp and Adam take different paths to the lowest point of the same error surface.">
</p>

### Play puzzles that fit you

“Pick for me” compares new puzzles of every level and gives you one where you should get the
technique you find hardest right about 85% of the time. You can move that target. You can also pick
a level yourself, play the daily puzzle that is the same for everyone, or race a “ghost”: a
simulated player with your speed and your weak spots.

Before every game the app forecasts how long it will take you, with a range that narrows as it gets
to know you. At the end it shows your real time next to it, and says so when it was wrong.

## How the pieces connect

The game and everything that learns from you form one loop. The profile and the lab show what happens
inside it.

```mermaid
flowchart LR
  game["<b>Game</b><br/>you make a move"] --> log["<b>Event log</b><br/>what, when, and<br/>which technique it took"]
  log --> prediction["<b>Prediction</b><br/>your chance with<br/>each technique"]
  prediction --> decision["<b>Decision</b><br/>next puzzle,<br/>hint or no hint"]
  decision --> game
```

| Step | What happens | Where |
|---|---|---|
| Game | Generates puzzles with one solution, rates them with ten solving techniques, explains hints | [`web/src/engine`](web/src/engine), [`web/src/ui`](web/src/ui) |
| Event log | Records every digit, note, undo and hint with its time. All later steps read only this log | [`web/src/game/events.ts`](web/src/game/events.ts) |
| Prediction | Markov chain, Bayesian knowledge tracing and Elo run in the browser. Python trains and compares them, together with a recurrent network (DKT) | [`web/src/predict`](web/src/predict), [`ml/src/sudoku_ml/models`](ml/src/sudoku_ml/models) |
| Decision | A vote of the three models picks the puzzle, and your own moves decide how much each one counts; the hidden Markov model decides when to offer a hint | [`choose.ts`](web/src/engine/choose.ts), [`vote.ts`](web/src/predict/vote.ts), [`stuck.ts`](web/src/predict/stuck.ts) |

The prediction models exist twice, in TypeScript and in Python. A shared set of examples in
[`shared/`](shared) checks that both give the same numbers.

## What the results show so far

<p align="center">
  <img src="docs/images/model-comparison.png" width="900" alt="Log loss saved by four player models on three kinds of simulated players. In each kind, the model built on the players' own rule beats the other two classical models; DKT comes second or ties with it.">
</p>

- **Player models.** Simulated players play the game's own puzzles, so nine in ten of their moves are
  hidden singles, the easiest kind. On 300 of them, each classical model beats the other two on
  players who follow its own rule. That is what a correct implementation should do. DKT, which is
  told no rule, comes second twice and ties for first once; with only 30 players it falls well
  behind in two of the three groups. None of this says which model fits real people. Repeated
  simulated studies suggest how many it takes to find out: 40 people with ten games each, or ten
  people if they follow the Markov or the Elo rule.
- **The vote.** Nobody knows yet which model is right about you, so the game lets three of them vote and
  gives more weight to those that predicted your moves well. On simulated players the vote predicts
  better than Elo alone when Elo's assumption is wrong. When it is right, the vote loses almost
  nothing, and there is a proven limit to how much it can lose.
- **Real people, another subject.** Nobody's games have been collected yet, so the same models were tested
  on 2,000 school pupils answering maths questions. The network predicts them best, once it has about
  40 pupils to learn from. Without it, the vote comes first, just ahead of Elo. Much of
  the network's lead comes from two plain things: a pupil's last few answers, and the order of the
  exercises. Maths is not sudoku, so this is a hint and not proof.
- **Solver.** After 25 minutes of training on an ordinary processor, the network solves 54% of 400
  puzzles it has never seen. Its first answer is right for 12.5% of them; the rest comes from
  going over its own answer. On Sudoku-Extreme, a public benchmark of hard puzzles, it solves 9 of
  100 from the hard test file and 16% of 300 from the full test set. The paper its design comes from
  reports 87.4% on the full set, with a larger network and longer training.
- **The solver's mind.** The network keeps track of the digits that are still possible in each cell,
  although nobody told it to. A simple formula that reads its inner state tells a possible digit from
  an impossible one 99% of the time; from an untrained network it gets 50%, the same as guessing.
  But it does not use this list the way people use pencil marks: crossing a digit out of it changes the
  answer no more than a random change does, while the same push to its draft answer does change it.
- **The solver's limits.** Puzzles in which one digit has to wait for many others are hard for the
  network and slow for people. The network can tell when it has failed: its least certain cell separates
  a wrong board from a solved one 99% of the time. It is worse at pointing to the mistake.
- **Hard for whom?** Long chains are the main trouble that the network and people share. The kind of
  digit that takes people about 107 seconds to find is one the network gets right at once, 99% of the
  time. A clue that shortens the chain helps the network more than one that does not: it then
  solves 62% of long puzzles instead of 44%.
- **Asking again.** When the network fails on a puzzle, thinking longer hardly helps, but the same puzzle
  with its digits renamed and its rows and columns reordered often does. Eight such versions solve 94
  of 100 Expert puzzles; one solves 26. The app shows it each puzzle once.
- **Thinking again.** Going back to its own answer is what makes the network work. Trained for the same
  time without those steps, it solves 27% of new puzzles instead of 52%, and almost none that need more
  than the easiest moves. The extra rounds of thinking inside each step did not pay for their time.
- **Difficulty.** Compared with the solving times of real people on 1,533 puzzles, the game's rating
  points the right way but misses most of what makes a puzzle slow. How few places offer a next digit
  says more than the hardest technique. The measured time per move now sets the ghost's pace and the
  moment of the hint offer.
- **Getting to know a player.** With 1,000 simulated players, one game removes almost half of the
  model's error, and the puzzles it picks land almost as close to the target as they could. It
  rarely tried anything new, so every fifth puzzle now has a technique the player has not met, unless
  that would be far too hard.
- **Not measured yet.** The starting numbers of the player models and the 85% target were chosen by
  hand. They need records of real games.

The [technical report](docs/technical-report.md) has the models, the evaluation, the full tables and
the limits.

## Running it

Running the code yourself needs permission, see [License](#license). The tools are
[Node](https://nodejs.org) 22 and [uv](https://docs.astral.sh/uv/).

```bash
./scripts/setup.sh          # install the dependencies
cd web && npm run dev       # open the app at the address it prints
```

From the repository root, `./scripts/check.sh` runs every check: format, lint, types, tests and
build. To compare the player models again:

```bash
cd ml
uv run python -m sudoku_ml.compare                          # simulated players
uv run python -m sudoku_ml.player_report records/*.json     # recorded games
```

The second command takes the files that players download from the Records page, and writes a report:
which model predicts them best, and what the models learn from them. Each player is tested with a model
that learned from the others, so it needs at least five people.

The pictures on this page come from the app itself. `cd web && npm run readme:images` draws them
again.

## License

All rights reserved. You are welcome to play the game and to read the code here. Running, copying,
changing or distributing the code needs written permission. The full terms are in
[LICENSE.md](LICENSE.md).

The puzzles with human solving times in [`ml/data/cloud-sudoku`](ml/data/cloud-sudoku) come from
another project and stay in the public domain (CC0). The answers of school pupils (XES3G5M, MIT license)
are not in this repository; [a script](ml/data/xes3g5m) fetches them.
