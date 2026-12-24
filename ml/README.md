# sudoku-ml: player prediction models

The question: will the player fill the cell in front of them correctly on the first try, without a hint, using the technique that cell needs?

Reading order (all under `src/sudoku_ml/`; the models use no external library, except PyTorch for DKT):

1. `data.py`: attempts and player history.
2. `event_log.py`: from the game's record file to attempts, and the counting rules.
3. `models/base.py`: the interface shared by all models.
4. `models/baseline.py`, `markov.py`, `bkt.py`, `elo.py`, `dkt.py`: the models, from simple to complex. `vote.py`: three of them vote; this one picks the puzzles in the game.
5. `evaluation.py`: metrics, and cross-validation split by player.
6. `parameters.py`: the models with the parameters of the game, in the browser's format.
7. `simulation.py`, `compare.py`: simulated players and the comparison command.
8. `study_size.py`: how many people it takes to tell the models apart. `vote_study.py`: is a vote better than one model?
9. `real_students.py`: the same models on real people, who answer maths questions. `network_lead.py` with `models/elo_plus.py`: why the network beats Elo there.
10. `pace.py`, `player_report.py`: from the record files of real players to a report.
11. `coming_back.py`, `starting_values.py`: two parts of that report. Do people come back, and may the
    game start from values learned from them? `rehearsal.py` tries the report on made-up testers.
12. `human_times.py`: the difficulty rating against solving times of real people.

```bash
uv run python -m sudoku_ml.compare                          # simulated players
uv run python -m sudoku_ml.study_size                       # how many players are needed
uv run python -m sudoku_ml.vote_study                       # a vote against each model alone
uv run python -m sudoku_ml.formula_study                    # should the short formula join the vote
uv run python -m sudoku_ml.long_run_study                   # does the game keep learning; about 10 minutes
uv run python -m sudoku_ml.starting_values                  # may learned values replace the hand-picked ones?
uv run python -m sudoku_ml.rehearsal                        # the report on twelve made-up testers

# records downloaded from the game, one folder per person
uv run python -m sudoku_ml.player_report records/people/*/*.json --by-folder --invited 12

uv run python data/xes3g5m/download.py                      # 373 MB, needed once
uv run python -m sudoku_ml.real_students                    # school pupils; about 25 minutes
uv run python -m sudoku_ml.network_lead                     # what the network knows; about 45 minutes
```

## Records of real players

Put the files that players download from the page "Your games" into `ml/records/people/`, in one
folder per person, and run the last command above. A second phone, or the app on an iPhone's Home
Screen next to the same site in Safari, has a player id of its own; `--by-folder` keeps them one
person. Files sent twice do no harm: each game counts once, as it was in the latest file.
`--invited` is the number of people asked to play, also those who never sent anything, and `--start
2026-01-31` leaves out what they played before the trial.

The report goes to `ml/records/report/`: how many people still play in their second week, which games
are given up at which level and in which version of the app, which model predicts these players best,
whether the game may start from the values learned from them, their times and pauses, and whether the
game's own predictions held. It names no player. The part on the models needs at least five players,
and `npm ci` in `web/`, because the game's own code reads the times.

Records of real people must not enter this repository. Git ignores `ml/records/`.

## Results

Human data: [reports/human-times.md](reports/human-times.md) compares the difficulty rating with real solving times.
It does not test the player models.

The model comparisons in `reports/` are simulated data (`simulation.json` 300 players, `simulation-30-players.json` 30).
Markov, BKT and Elo each win in the world generated from their own assumption. This shows that the tool and
the models work correctly; it does not show which one is good on real players. DKT is given no assumption:
with 300 players it comes second on Markov and BKT players and ties with Elo on Elo players, with 30 it falls further
behind the model that generated the data. `study-size.json` counts how often a study of a given size gives a clear answer.
`starting-values.json` counts how often values learned from six or twelve people would be better than the hand-picked ones.
`vote.json` compares the vote with its members and their plain average, on five kinds of simulated players.

`real-students.json` is about real people, but in school maths: 2,000 pupils from
[XES3G5M](data/xes3g5m/README.md). DKT is best there if it learns from 40 pupils or more, then the vote, then Elo.
`network-lead.json` adds one kind of information at a time to Elo, to see where the network's lead comes from. `formula.json` tests the short formula that came out of it on simulated players: it does not help the vote.
`long-run.json` asks whether the game still follows a player who changes after many games: slowly, and no remedy passed the rule. The game uses the one that came closest, a smallest step for Elo, all the same.
