# Neuraldoku

**A sudoku rival that studies you, and lets you look inside its head.**

**[Play it in your browser](https://atakanerdim.github.io/neuraldoku/)**. You can also [put it on your phone’s Home Screen](https://atakanerdim.github.io/neuraldoku/#install), and it works offline.

Your rival is an AI called Doku. Before every round it says how long you will take, and it has a
guess about every move you are going to make. You play. Then its cards are turned over, and it learns
from each guess it got wrong.

Doku has two halves. One studies you: three small models, each with an opinion of its own, vote on
what you will do next. The other solves sudoku: a neural network that learned from solved puzzles and
was never told the rules. Both run in your browser. You need no account, and your games stay on your
device, unless you join the league.

<p align="center">
  <img src="docs/images/round.gif" width="800" alt="One round. Doku says 20 minutes. While digits go in, two bars show who is ahead. The player is done after less than 19 minutes, and the board turns into cards: most are orange, two green ones are moves that Doku had not expected. Next to it stands what it wrote down about the player.">
</p>

<p align="center"><em>It guesses, you play, it learns. The green cards are the moves that surprised it.</em></p>

> **Early stage.** The models that predict your moves have not been tested on people playing sudoku yet.

## What you can do in it

### See what it thinks of you

There is a card for every kind of move, with how often Doku expects you to get it right. Open one to
see the moves its opinion comes from. When it is wrong about you, the page says so. No games yet?
Look at an [example player](https://atakanerdim.github.io/neuraldoku/#example), a made-up one.

<p align="center">
  <img src="docs/images/profile.png" width="800" alt="The page about a player: Doku, what it was most wrong about, what the last round taught it, and ten cards. Nine have a small drawing of a kind of move and a percentage, from 96% for the easiest to 32% for twin digits, and five of these also show the percentage from before that round. The tenth lies face down: not met yet.">
</p>

<p align="center"><em>A made-up player who is good at everything except twin digits, which sudoku players call hidden pairs.</em></p>

### Get a hint before you give up

A hidden Markov model follows each game second by second and estimates whether you are stuck. Past
80%, Doku offers a hint. It says where to look first, then shows on the board why the step works, and
gives the digit last.

<p align="center">
  <img src="docs/images/hint.gif" width="800" alt="A hard sudoku. The clock runs on, Doku asks whether you want a hint, and the hint shows where an X-wing is, why it works, and the digit that follows.">
</p>

<p align="center">
  <img src="docs/images/stuck.png" width="800" alt="The chance of being stuck during one game, drawn as hills. They grow while no digit is placed and drop when play goes on. Where a hill reaches the line at 80%, a hint was offered.">
</p>

### Walk around in its head

The lab shows what happens in Doku while you play, and it is made from your own games. On its map
every spot is a player someone could be. The deeper the spot, the better that player explains your
moves, and Doku feels its way down, one step after every move. Is there a faster way? Let four
optimizers race on the same map.

<p align="center">
  <img src="docs/images/lab.gif" width="800" alt="A map of paper layers, seen from above. Four small walkers start at the edge: SGD, momentum, RMSProp and Adam. They leave different tracks on their way to the lowest spot, where a flag stands.">
</p>

In the next room you meet the three advisers who vote on you: Scout, Detective and Goldfish. Change
what they assume, and see whom Doku has learned to trust. You can also raise a small network on your
own moves, let it take an exam, break its training on purpose and see why it broke.

### Watch it solve

The half of Doku that solves sudoku fills in the whole board at once, then goes over its own answer up
to 16 times. If it still fails, you can let it try again from a fresh start. Its notes show the digits
it still counts as possible in each cell, read from the numbers inside it. You can also try to break its
first version, which had far less training: take digits away from a puzzle until it fails, then play that
puzzle yourself. In the arena, Doku meets two solvers that do know the rules, and you.

<p align="center">
  <img src="docs/images/solver.gif" width="800" alt="The network's answer to a puzzle from Sudoku-Extreme, step by step. The first answer breaks many rules; each step fixes some of them until the board is solved.">
</p>

<p align="center"><em>Red cells break a rule. Where it is not sure, a cell shows several digits, and the largest is its favorite.</em></p>

### Play puzzles that fit you

For the next round Doku compares new puzzles of every level and picks one where you should get the
trickiest kind of move right about 85% of the time. You decide whether it should be kind, fair or mean
to you. You can also pick a level yourself, play the daily puzzle that is the same for everyone, or
race: then Doku plays the same puzzle with your speed and your weak spots. Never played sudoku? The
rules take a minute, in four small tasks.

### Play against other people

In the [league](https://atakanerdim.github.io/neuraldoku/#league) everyone gets the same three puzzles
each week, and the ranking is public. A season lasts four weeks, then the next one begins; the first
starts on January 4, 2027. You sign in with Google and pick a nickname. This is the only part of the game
that has a server; how it works and what it keeps is in [its README](league/README.md).

## How the pieces connect

The game and everything that learns from you form one loop. The page about you and the lab show what
happens inside it.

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

- **A network learned sudoku by correcting itself.** Nobody told it the rules. After 11 hours of training
  on one graphics card it solves all of 100 puzzles at every level of the game, and 84% of 300 from
  Sudoku-Extreme, a benchmark of much harder ones. Its first answer is right for only 34% of those; the
  rest comes from looking again.
- **It takes notes that nobody asked for, and knows when it has failed.** A simple formula that reads the network's inner state tells a
  digit that is still possible in a cell from an impossible one 99% of the time; before the training it
  gets 50%, the same as guessing. And on 100 puzzles from Sudoku-Extreme, it was more than 90% sure of every
  cell on all the boards it solved and on none of those it got wrong.
- **No model of a player is right about everyone, so three of them vote.** On simulated players, each beats
  the other two where its own assumption about people holds, as the chart shows. The vote beats Elo, one
  of the three, where Elo's assumption is wrong, and loses almost nothing where it is right.

**Not proven on people yet:** nobody's sudoku games have been collected. On 2,000 school pupils answering
maths questions, the vote and Elo are about equal, and a recurrent network that the game does not use
predicts better than both, once it has about 40 pupils to learn from.

The [technical report](docs/technical-report.md) begins with a one-page summary and has the full tables and
the limits. It also asks whether the network [uses its notes](docs/technical-report.md#does-it-use-that-list),
whether [the same puzzles are hard for people](docs/technical-report.md#is-the-same-hard-for-people), what
it gains from [another version of a puzzle](docs/technical-report.md#does-it-help-to-show-it-the-same-puzzle-in-another-version),
why [a network predicts pupils better than Elo](docs/technical-report.md#why-does-the-network-predict-pupils-better),
and whether [the difficulty rating agrees with people](docs/technical-report.md#5-does-the-difficulty-rating-agree-with-people).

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

The second command takes the files that players download from the page “Your games”, and writes a report:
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
