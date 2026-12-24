# Technical report

This report covers the models behind the game, how they are compared, what came out, and what the
results do not show. The tables come from the files in [`ml/reports`](../ml/reports), and a test
([`test_docs.py`](../ml/tests/test_docs.py)) fails if the two stop matching.

**In short**

- Four models predict whether a player will get their next move right. On simulated players, each
  classical model beats the other two where its own assumption holds. A recurrent network without
  such an assumption comes second or ties for first, if it has 300 players to learn from.
- In the game, three of the models vote, and each player's own moves decide how much each one counts.
  On simulated players the vote beats Elo alone wherever Elo's assumption fails, and gives away almost
  nothing where it holds.
- No player model has been tested on people playing sudoku yet. On 2,000 school pupils answering maths
  questions, the recurrent network predicts best, if it has about 40 pupils to learn from. The vote and
  Elo alone are about equal there.
- Part of that network's lead over Elo on those pupils comes from their last few answers, and part from
  the order of the exercises, which says nothing about the pupil. A formula of five numbers beats Elo
  after learning its weights from only ten pupils; which numbers go into it was chosen on 1,240 other
  pupils. On simulated sudoku players it does not help the vote, so the game does not use it.
- With simulated players, one game removes almost half of the model's error about them, and the picker
  stays near its target. It rarely gave a player anything new, so every fifth puzzle it picks now
  tries a technique they have not met.
- The difficulty rating has been tested on people, with solving times for 1,533 puzzles. Harder
  ratings do take people longer, but the rating misses most of what makes a puzzle slow.
- Two small recursive networks learned sudoku from solved puzzles, without being told the rules. The first,
  after 25 minutes of training on a CPU, solves 54% of unseen puzzles, and most of that comes from
  revising its own first answer. The trained one, larger and trained for 11 hours on one GPU, solves every
  puzzle tried from the game's levels and 84% of 300 from the benchmark Sudoku-Extreme.
- Both networks keep track of the digits that are still possible in each cell, although they were never
  told to. A simple formula reads them from the inner state; from an untrained network it reads nothing.
- The trained network knows when it has failed. On 100 puzzles from Sudoku-Extreme, it was more than
  90% sure of every cell on all the boards it solved and on none of those it got wrong.
- Long chains, in which one digit has to wait for many others, are hard for the first network and slow
  for people. Beyond that the two find different puzzles hard.
- When the first network fails on a puzzle, showing it the same puzzle in another version often helps.
  Eight versions solve about 87 of 100 Expert puzzles; one solves 26, and thinking eight times as long
  about that one solves 27. The trained network solves all 100 at once. On harder puzzles it gains about
  as much from a new random draft as from another version.

## 1. The question

A player faces an empty cell. Will they fill it correctly on the first try, without a hint?

The game's engine knows ten solving techniques, from the hidden single to the swordfish. For every
move it works out the hardest technique needed to fill that cell on the board as it stands. The
event log stores this technique with the digit, the time and whether the digit was right. From the
log, each cell gives at most one attempt per game:

- the first digit is right: success;
- the first digit is wrong, or a hint came first: failure;
- the engine does not know a technique for the cell: skipped.

So a player's history is a list of pairs, (technique, success), and a model turns that list into a
probability for the next one. The technique is what the cell requires. What the player was really
thinking is not observed.

## 2. The player models

All models share one interface: learn from a set of players, then for a new player predict, observe
the outcome, and predict again.

**Baseline.** The average success rate of each technique. It ignores who is playing.

**Markov chain.** The next outcome with a technique depends only on the previous outcome with that
technique. Three rates per technique (first attempt, after a failure, after a success) are found by
counting. Rare cases are pulled toward the overall rate by ten virtual attempts.

**Bayesian knowledge tracing (BKT)** [1]. A hidden Markov model. The player either knows a technique
or does not, and we only see outcomes. With $k$ the chance that they know it, $s$ the chance of a
slip and $g$ the chance of a lucky guess:

```math
P(\text{success}) = k(1-s) + (1-k)g
```

Bayes' rule updates $k$ after each outcome, and then a player who did not know the technique may
have learned it, with chance $l$: $k \leftarrow k + (1-k)l$. The four parameters of each technique are
learned with expectation maximization (Baum–Welch).

**Elo** [2]. As in chess, the player meets a technique, and the outcome moves both ratings:

```math
P(\text{success}) = \sigma(\text{ability} + \text{skill}_t - \text{difficulty}_t)
```

Each rating moves by step × (outcome − predicted chance), and the step shrinks as attempts add up. In
the game a player's steps start at 0.4 and stop shrinking at 0.02 (section 4).
The overall ability is shared by all techniques, so success with one raises the expectation for the
others. BKT and the Markov chain treat every technique on its own.

**Deep knowledge tracing (DKT)** [3]. A recurrent network (GRU, 32 units) reads the attempts one by
one and outputs a chance for every technique. It is told nothing about how players learn. It is
trained with Adam and stopped when the loss on held-out training players no longer falls.

**Weighted vote.** The model that picks the puzzles in the game. The Markov chain, BKT and Elo each
give a chance $p_i$, and the vote is their weighted average. After every outcome, each weight is
multiplied by the chance its model had given to that outcome:

```math
P(\text{success}) = \sum_i w_i\, p_i, \qquad
w_i \leftarrow \frac{w_i\, p_i(\text{outcome})}{\sum_j w_j\, p_j(\text{outcome})}
```

This is Bayes' rule for the question “which of the three is right about this player?”, and every
player gets their own answer. Elo starts with a weight of 0.8 and the other two with 0.1 each,
because only Elo can judge techniques the player has not met. These weights were chosen by hand. They
also set the price of voting: over all of a player's moves together, the vote's log loss is at most
$\ln(1/0.8) = 0.22$ above Elo's, whatever the player is like [15]. A plain average has no such limit.
On data from school pupils it did worse than the best single model, while most combinations with
learned weights did better [16].

## 3. How they are compared

- **Split by player.** In five folds, each player is predicted by a model that learned only from
  other players.
- **Prediction first.** The model sees the outcome of an attempt only after predicting it.
- **Log loss** is the main measure: the average of $-\log$ of the probability given to what
  happened. Lower is better. The reports also hold the Brier score, AUC and calibration error.
- **Intervals** are 95% bootstrap intervals over players, because attempts by the same player are not
  independent.

The tool is tested on inputs with known answers before its numbers are used: scores worked out by
hand, coin flips that no model may beat, and true probabilities that must reach their own entropy.
The models are tested the same way. The Markov chain and BKT recover the parameters that generated
the data, BKT's inference equals a sum over every hidden path, and DKT finds a link between two
techniques that Elo cannot represent.

### Simulated players

There are three kinds of simulated players. Each kind follows the assumption of one model exactly:
a Markov chain, a hidden Markov model (BKT), or Elo. Because we generate the players, we know the
true probability of every outcome, and so the lowest log loss any model could reach on average.

They play whole puzzles of the game, ten each, with every level equally often. The engine gives the
technique of every move for someone who always places the easiest next digit. So the players meet the
techniques in the proportions of real games: 91.8% hidden singles, 2.5% naked singles, and 5.7% moves
that need one of eight harder techniques. The rarest are hidden triples and swordfish, with fewer
than one move in 1,000 each. With each technique a new player is
as good as the game expects a new player to be. Those chances were picked by hand.

Because hidden singles decide most of the log loss, the reports also give it for the advanced moves
alone, the ones that need more than a single. The difficulty of a puzzle depends on those.

### How many people does it take?

Before asking real people to play, we asked how many are needed. The whole comparison, without DKT,
was repeated on 100 groups of simulated players for each kind of player and each size of group. A
study counts as a success if the right model is best and its lead over each of the others is more
than chance would explain (95% intervals). DKT is left out because it has no rule of its own that
players could follow, and training it thousands of times takes too long.

## 4. Results

This section gives short answers. The [details](technical-report-details.md) have the full text: every
table, the rules that were fixed in advance, and more limits.

Log loss with 300 players of each kind. Lower is better, and bold marks the best model in each column.

| Model | Markov players | BKT players | Elo players |
|---|---|---|---|
| Technique average (baseline) | 0.220 | 0.224 | 0.441 |
| Markov chain | **0.207** | 0.217 | 0.430 |
| Hidden Markov (BKT) | 0.219 | **0.213** | 0.403 |
| Elo | 0.221 | 0.218 | **0.379** |
| DKT (GRU) | 0.210 | 0.217 | 0.379 |
| True probability (unreachable limit) | 0.207 | 0.204 | 0.371 |

![Log loss saved against the baseline, with 95% intervals, for 300 players](images/model-comparison.png)

- **Each classical model beats the other two on the players built from its own rule.** That checks the
  tool and the models; it says nothing about people.
- **The network (DKT) comes second or ties for first without being told any rule**, but it needs data.
  With 30 players it is last of the four on BKT players and far behind Elo on Elo players.
- **The gaps are small because most moves are easy.** On the advanced moves alone they are larger: on BKT
  players the best model saves 0.122 there and 0.011 over all moves.
- **Elo can do harm.** On Markov players it is slightly but clearly worse than the baseline.

[Tables for the advanced moves and for 30 players](technical-report-details.md#4-results)

### How many people it takes

**With ten games each, 40 people are usually enough to tell the three rules apart.** In how many of 100
simulated studies the right model won clearly, if everyone plays ten games:

| Players | Games each | Markov players | BKT players | Elo players |
|---|---|---|---|---|
| 5 | 10 | 74 | 0 | 83 |
| 10 | 10 | 98 | 2 | 100 |
| 20 | 10 | 100 | 17 | 100 |
| 40 | 10 | 100 | 87 | 100 |
| 80 | 10 | 100 | 100 | 100 |

Games count about as much as people: with one game each, even 80 people reveal the BKT rule in only 16
of 100 studies. A clear answer from five people can be wrong. Real people will differ less clearly than
these players, so they will take more (section 9).

[Results for one and three games](technical-report-details.md#how-many-people-it-takes)

### When may the game learn its starting values from players?

**Only when values learned from some players predict other people better than the hand-picked ones do, by
more than chance would explain.** Before that test, every learned value is pulled towards the current one,
as if ten more people had confirmed the current one. The rule was tried on simulated trials, 400 per row. With
twelve people, and the change in log loss for new players, where negative is better:

| The current values are | People | Learned values are better | Pulled values are better | The rule adopts them | … although they are worse | Change, learned | Change, pulled | Change, by the rule |
|---|---|---|---|---|---|---|---|---|
| exactly right | 12 | 3 | 22 | 5 | 5 | +0.0025 | +0.0009 | +0.0000 |
| slightly off | 12 | 78 | 167 | 58 | 6 | +0.0012 | −0.0001 | −0.0004 |
| far off | 12 | 355 | 374 | 302 | 4 | −0.0090 | −0.0064 | −0.0061 |

By the rule, new players are on average never noticeably worse off. The price is caution: when the
current values are slightly off, it usually keeps them. This shows that the rule is careful, not what it
will decide about real players, who differ from the game's assumptions in more ways.

[The rule in full, and trials with six people](technical-report-details.md#when-may-the-game-learn-its-starting-values-from-players)

### Does it help to let the models vote?

**Yes, on simulated players: where Elo's assumption fails, the vote beats it, and where it holds, the
vote gives away almost nothing.** *Mixed* players each follow one of the three rules, drawn at random.
*Learning* players follow Elo's rule but get a little better with every move. Log loss on all moves:

| Players | Markov chain | Hidden Markov (BKT) | Elo | Plain average | Weighted vote | Vote minus Elo (95% interval) |
|---|---|---|---|---|---|---|
| Markov | 0.207 | 0.219 | 0.221 | 0.211 | 0.210 | −0.0108 (−0.0116 to −0.0099) |
| BKT | 0.217 | 0.213 | 0.218 | 0.214 | 0.215 | −0.0029 (−0.0033 to −0.0025) |
| Elo | 0.430 | 0.403 | 0.379 | 0.391 | 0.379 | +0.0001 (+0.0001 to +0.0002) |
| Mixed | 0.282 | 0.274 | 0.266 | 0.266 | 0.263 | −0.0027 (−0.0034 to −0.0021) |
| Learning | 0.129 | 0.119 | 0.114 | 0.113 | 0.114 | −0.0001 (−0.0002 to +0.0000) |

On players of a single rule, the model built on that rule stays ahead of the vote. A plain average does
as well or a little better on some kinds of players, but it lost up to 78 to Elo on one player, where the
vote cannot lose more than 0.22. So the weights are mainly insurance. The vote passed a rule fixed before this
comparison, and the game uses it.

[Advanced moves, the weights, and the rule](technical-report-details.md#does-it-help-to-let-the-models-vote)

### The same models on real people, in another subject

**On real people the network predicts best, and the vote and Elo are about equal.** No records of people
playing the game exist yet, so the same models were tested on 2,000 school pupils in China who answered maths
questions online [17], 580,471 answers in all. A question takes the place of a move. What it is about
takes the place of the technique: one of 1,222 *skills*, or one of 27 *areas*, which is closer to the
game. **Maths is not sudoku**, so this does not show which model is best for the game. Log loss on the
same answers:

| Model | By skill | By area |
|---|---|---|
| Technique average (baseline) | 0.493 | 0.512 |
| Markov chain | 0.481 | 0.490 |
| Hidden Markov (BKT) | 0.481 | 0.484 |
| Elo | 0.446 | 0.467 |
| DKT (GRU) | **0.431** | **0.449** |
| Plain average | 0.458 | 0.468 |
| Weighted vote | 0.446 | 0.465 |
| Elo, step sizes of the game | 0.450 | 0.468 |

- **The network needs enough people to learn from.** With ten pupils it is far behind Elo, with 40
  slightly ahead, and at 1,600 its lead is still growing. In sudoku it may take more people, because most
  moves are easy.
- **The vote's lead over Elo is small and depends on how answers are counted.** It is 0.0020 per answer by
  area and 0.0004 by skill. But 71% of the answers have the same recorded start time as a neighbouring one,
  so their order is not known. If all answers with one time are predicted before any of them is seen, the
  lead by area is gone and 0.0003 is left by skill. The network stays clearly first.
- **Of the three models in the game, Elo is clearly best on its own**, probably because only Elo has an
  overall ability.

[Results by number of pupils, and the data](technical-report-details.md#the-same-models-on-real-people-in-another-subject)

### Why does the network predict pupils better?

**Part of its lead comes from the last few answers, and part from the order of the exercises, which says
nothing about the pupil.** To find out, Elo was given one more kind of information
at a time until it came close to the network:

| What the model knows | Log loss | Share of the network's lead |
|---|---|---|
| Elo | 0.4668 | 0% |
| Elo's three numbers, each with its own weight | 0.4631 | 20% |
| + the last answer | 0.4581 | 48% |
| + recent form | 0.4568 | 56% |
| + how many right and wrong so far | 0.4566 | 57% |
| + the order of the exercises | 0.4518 | 83% |
| + the network itself | 0.4476 | 107% |

- **How large the parts are depends on how answers with the same start time are counted.** In the table each
  answer is seen before the next: the last few answers and the counts bring 36% of the lead, the order 27%.
  If all answers with one time are predicted before any of them is seen, it is 18% and 44%, and the lead
  itself shrinks from 0.0179 to 0.0114.
- The shares overlap, so they depend on the order in which things are added. Some of the lead stays
  unexplained: the network still improves the best formula by 0.0042.
- Lessons follow a plan, so the areas so far give away which exercise probably comes next and how hard
  it is.
- **A short formula of Elo's numbers and recent form beats Elo with only ten pupils to learn its
  weights from.** Which numbers go into it was chosen on 1,240 other pupils. With 160 pupils
  the formula and the network are about equal, and with more the network wins. With equal times taken
  together, the formula's lead over Elo is 0.0039 instead of 0.0100.

This is still maths. For sudoku the formula was only a candidate, which the next part tests.

[The formula, and what knowing the question changes](technical-report-details.md#why-does-the-network-predict-pupils-better)

### Should the short formula join the vote?

**No.** The rule, written down before the run, asked for a gain of at least 0.001 per move on mixed
players and no harm above 0.001 on the others. Neither way of adding the formula passes. Difference in log
loss on simulated players, where negative means that the formula helps:

| Players | Formula minus Elo | In Elo's place minus the vote of today | As a fourth member minus the vote of today |
|---|---|---|---|
| Markov | −0.0031 (−0.0037 to −0.0025) | −0.0001 (−0.0002 to +0.0000) | −0.0001 (−0.0001 to −0.0000) |
| BKT | +0.0037 (+0.0032 to +0.0044) | +0.0004 (+0.0002 to +0.0005) | +0.0000 (−0.0000 to +0.0000) |
| Elo | +0.0131 (+0.0110 to +0.0154) | +0.0130 (+0.0108 to +0.0153) | +0.0001 (+0.0000 to +0.0001) |
| Mixed | +0.0038 (+0.0025 to +0.0052) | +0.0039 (+0.0028 to +0.0051) | +0.0000 (+0.0000 to +0.0001) |
| Learning | +0.0153 (+0.0147 to +0.0159) | +0.0108 (+0.0102 to +0.0114) | +0.0002 (+0.0002 to +0.0002) |
| Moody (control) | −0.0005 (−0.0019 to +0.0009) | −0.0004 (−0.0017 to +0.0010) | −0.0024 (−0.0029 to −0.0019) |

The formula had the weights learned from the pupils, and they do not carry over. *Moody* players have good
and bad spells, which is what the formula looks for, and as a fourth member it does help there. Whether
people have such spells in sudoku is not known.

[Weights learned from the same kind of player](technical-report-details.md#should-the-short-formula-join-the-vote)

### Does the game keep learning after many games?

**It follows a sudden change sooner than it did, at the expense of players who improve slowly.** Simulated
players changed at once after about 40 games. When a player got better, the vote was 11.5 points off on
advanced moves in the next 1,000 moves, up from 7.4 before. With a smallest step for Elo, which the game
now has, it is 8.6 points off.

Sixteen remedies were tried in two rounds, the second planned after seeing the first. By the rule,
written down before the first round, a remedy may cost no kind of player without a sudden change 0.001 per
move, and has to cut the error for better players by a third. Three of them show the trade-off; each stops
Elo's steps from shrinking below a smallest size:

| Remedy | Round | Error, better players | Error, rusty players | Cost for steady players, log loss (95% interval) | Cheap enough for all |
|---|---|---|---|---|---|
| Smallest step 0.02 | second | −24% | −25% | +0.0005 (+0.0004 to +0.0006) | yes |
| Smallest step 0.03 | first | −30% | −30% | +0.0010 (+0.0008 to +0.0011) | no |
| Smallest step 0.12 | first | −44% | −36% | +0.0053 (+0.0048 to +0.0059) | no |

**No remedy passed the rule.** Those that cut the error by a third are too restless about players who do
not change. The smallest step of 0.02 came closest: on new players it cut the error by 25% for better
players and by 26% for rusty ones. But in the game's own loop (section 6) it does harm. For players who
improve little by little, the picks in games 21 to 30 land 1.1 points further from the target; half a
point was the most the rule allowed.

The game uses it all the same. That is a choice made with both results known, in favor of noticing a
sudden change, and not a passed test. How often and how much real players change is not known.

[All sixteen remedies](technical-report-details.md#does-the-game-keep-learning-after-many-games)

### What this does not show

None of this shows which model fits people who play sudoku. The simulated players follow rules that we
chose, and the pupils practiced something else. The command `sudoku_ml.player_report` makes the same
comparison on records downloaded from the game, but no records have been collected yet.

[What else that report checks](technical-report-details.md#what-this-does-not-show)

## 5. Does the difficulty rating agree with people?

The game rates a puzzle by its hardest technique and by how often the player runs out of singles.
Both are counted on the easiest way through, where everything that is ready at the same time is
placed at once. So the rating stays the same if the digits are renamed or the grid is turned. An open
dataset, Cloud Sudoku [4], has the mean solving time of 10 to 43 people for each of 1,533 puzzles.
The game's engine rated the same puzzles; it can solve 1,478 of them without guessing, and the first
table covers those.

| Score | Rank correlation with human time (95% interval) |
|---|---|
| How often no single is left | 0.25 (0.21 to 0.29) |
| Level of the hardest technique | 0.41 (0.37 to 0.45) |
| Expected time, from the measured seconds per move | 0.59 (0.55 to 0.63) |
| How few places offer a next digit | 0.61 (0.58 to 0.65) |

The rating points the right way, but only partly. How long the moves should take, and how few places
offer a next digit, order the puzzles much better. The time per move is
estimated from the total times of the same puzzles; estimated on nine tenths of them and tried on
the rest, the expected time also reaches 0.59.

| Kind of move | Seconds per digit (95% interval) |
|---|---|
| Box single | 6 (6 to 7) |
| Line single | 24 (19 to 29) |
| Naked single | 107 (73 to 150) |
| Advanced | 161 (105 to 226) |

A box or line single is a digit with one place left in a box, or only in a row or column. In a
naked single, a cell has one digit left. The game first treated all three as easy and assumed about
the same time for each; people do not. It now uses the measured times for the player's pace, the
opponent in a race and the hint offer. Puzzles that need a naked single now have a level of their own,
Easy+; with one Easy level for all three kinds, the level's correlation with human time was 0.25
instead of 0.41.

The dataset has no single moves, so it cannot test the player models. The full analysis is in
[`human-times.md`](../ml/reports/human-times.md).

## 6. From prediction to decision

**Choosing a puzzle.** For the next round the game compares up to three puzzles of each level. A
puzzle counts as hard as its weakest link: the technique it requires with which the player is least
likely to succeed. The puzzle whose weakest link is closest to the target wins. An average over all moves
would let dozens of easy ones hide the few that matter. Every fifth of these games tries a technique
the player has not met: then only puzzles that need one are compared, unless even the closest gives
the player a chance more than 25 points below the target. Hidden triples, X-wings and swordfish are so
rare that few puzzles in the bank need them. They have a small list of their own, ten puzzles each, and
these games compare one of its puzzles for each of the three that the player has not met.

The weighted vote (section 2) makes this choice. Elo starts with most of the weight, because it can
judge techniques the player has not met yet. The default target
of 85% is borrowed from a theoretical result on learning by gradient descent in classification tasks
[5]. Whether it suits people playing sudoku is untested. Until there are player records, the models
in the game start from parameters chosen by hand.

**Does the game get to know a player?** The whole loop was run with 1,000 simulated players. Each
plays 30 games in a row, all of them picked by the model, and the game's own code writes the log,
updates the model and picks the next puzzle. First without the turns for new techniques. The players
are built the way Elo sees them: an overall ability and a skill per technique, spread at random
around the player the game starts from. They never improve, so the right answer does not move. The
table shows how far the model's chances are from the true ones, in percentage points: for the
technique it names as the player's weakest in the next puzzle, and for techniques the player has not
met yet.

| Before game | Error, named technique (95% interval) | Error, techniques not met | Techniques met |
|---|---|---|---|
| 1 | 11.8 (11.2 to 12.6) | 16.6 | 0.0 |
| 2 | 6.3 (6.0 to 6.7) | 13.3 | 2.0 |
| 5 | 4.4 (4.2 to 4.7) | 12.8 | 2.3 |
| 10 | 3.6 (3.4 to 3.8) | 12.6 | 2.5 |
| 30 | 2.6 (2.5 to 2.8) | 12.3 | 2.7 |

One game removes almost half of the error: it already holds about 50 moves. After ten games the
model is within 4 points on average. The other column hardly moves after the first game: about what
the player has never tried, the model learns little more.

The second table shows how far the picks land from the 85% target: the distance, in points, between
the target and the player's true chance with their weakest technique in the puzzle. It covers games
21 to 30, for all players and for each third by ability.

| What the picker knows | All | Weakest third | Middle third | Strongest third |
|---|---|---|---|---|
| Nothing: everyone is average | 12.4 | 23.4 | 5.6 | 7.8 |
| What the game's model reads from the log | 8.0 | 13.7 | 4.3 | 5.9 |
| The same log, and how players are spread | 7.8 | 13.5 | 4.5 | 5.1 |
| The player's true chances | 6.7 | 13.5 | 3.5 | 2.9 |

- **The picker stays near the target.** Even with the player's true chances it would miss by 6.7
  points: puzzles come in steps, and the weakest players find even the easiest ones too hard.
- **A better model would gain little.** A picker that is also told how the simulated players are
  spread, which no real game can know, comes only 0.2 points closer.
- **It rarely tries anything new.** By game 30 the average player has met 2.7 of the ten techniques,
  and 4% ever get a Hard or Expert puzzle. The strongest third succeed 89% of the time instead of
  85%, and 56% of their puzzles are of an easier level than the best pick. A Medium puzzle
  comes close enough to the target, so the model often does not find out that they can do more.

The turns for new techniques are the answer to the last point. The same players with and without
them:

| Rule | Techniques met before game 30 | Ever get Hard or Expert | Success, all games | Points off target, games 21 to 30 |
|---|---|---|---|---|
| Always the closest | 2.7 | 4.1% | 81.9% | 8.0 |
| With the turns | 5.0 | 53.8% | 79.9% | 8.2 |

About 2.6 of the six turns in 30 games find a puzzle that is not too hard. In those games the player
is right 65% of the time with their weakest technique. That is the price for meeting more
techniques; later picks do not get closer to the target.

What the list of rare techniques adds was measured before Elo had a smallest step (section 4). It is little
for the average player: they met 5.0 techniques instead of 4.8 without it. For the strongest third it was
6.8 instead of 6.2, and for players who improve with every move, 7.6 instead of 6.8. The latter also paid
for it: their picks in games 21 to 30 landed 12.2 points off instead of 9.9.

Two other kinds of players show where all this ends. If players improve with every move, the closest
picks are 10.0 points off in games 21 to 30, 14.1 with the turns for new techniques, and 9.5 without a
model. So for them the model does more harm than good there. Before Elo had a smallest step, the closest
picks were 8.9 points off (section 4). If a player either knows a technique or does not, no puzzle fits an 85% target, and the model
does not help the picks at all: 10.1, 10.9 and 10.1. All of this is about simulated players; how
real ones are spread is not known.

**What the vote changes.** The same players once more, always with the closest pick: with Elo alone,
and with the vote. The table covers all 30 games, in points. Negative differences favor the vote.

| Players | Error, named technique: Elo | Vote | Difference (95% interval) | Off target: Elo | Vote | Difference (95% interval) |
|---|---|---|---|---|---|---|
| Steady | 3.8 | 3.7 | −0.07 (−0.13 to −0.02) | 8.3 | 8.4 | +0.06 (+0.02 to +0.11) |
| Learning | 8.6 | 8.6 | +0.05 (−0.03 to +0.13) | 10.5 | 10.6 | +0.07 (−0.01 to +0.16) |
| Know it or not | 8.5 | 4.7 | −3.87 (−4.00 to −3.73) | 11.9 | 11.2 | −0.72 (−0.80 to −0.63) |

If a player either knows a technique or does not, the vote is wrong by little more than half as much,
and the picks land 0.7 points closer to the target. The other two kinds are built the way Elo sees
players. There the vote can hardly win, and the picks land about 0.1 points further off: small, and for steady
players more than chance. Which kind real players resemble decides whether the vote is worth it, and that is not
known yet.

**Offering a hint.** A second hidden Markov model with two states, making progress and stuck, runs
once per second. It sees a digit, an undo or erase, a note, or silence. Time is measured in the
player's own move length, since a minute of silence means something different before a naked single
than before a box single. No move counts as longer than 30 seconds times the player's pace. A
needless interruption counts as four times as bad as leaving a stuck player alone, which gives a
threshold of 4 / (4 + 1) = 80%.

In data generated by the model itself, the stated chance of being stuck is within 0.05 of the true
rate. The move lengths were measured on people (section 5), but the rates are assumptions, so this
says nothing yet about real players.

**The opponent in a race** runs the models in reverse: from a player's estimated speed and chances it
writes an event log, and the player races against that.

**Forecasting the time.** Before each game the app says how long it will probably take, and at the
end it puts the real time next to that and says whether the forecast held. The forecast multiplies
two numbers: the measured seconds of all moves on the easiest path (section 5), and how many times
longer than that the player's finished games took. On a logarithmic scale these ratios are treated
as normally distributed with unknown mean and spread, which start from a guess about new players and
are updated by Bayes' rule after every game. Games at another level count a quarter. The range shown
should hold in 8 of 10 games.

On the 1,478 puzzles of Cloud Sudoku that the engine solves, the mean human time grows in
proportion to the expected time: the slope between their logarithms is 1.00. For made-up players
who follow the model's assumptions, 80% of the ranges hold, after 0, 1, 5 and 20 games. How often
they hold for real players is not measured; the starting guess was chosen by hand. Only finished
games count, so the forecast is about games that get finished.

## 7. The solver network

The solver is a simplified version of the Tiny Recursive Model [6]. It carries a draft answer and a
scratchpad. In every step a small network updates the scratchpad several times while looking at the
puzzle and the draft, then updates the draft once. The rules of sudoku appear nowhere in the network
or its loss; it learns from generated puzzles and their solutions.

There are two such networks, called the first and the trained network in this report:

- **The first network** has 421,760 parameters and trained on a CPU for 25 minutes. It shows how the
  network learns. Of 400 unseen puzzles from the generator of its training puzzles, it solves 12.5% with
  its first answer and 53.8% after 16 steps, so it learned to correct itself. In the app, visitors can try
  to break it.
- **The trained network** has 1,210,624 parameters and trained for 11 hours on one Tesla T4. The app uses
  it everywhere else.

A puzzle counts as solved only if all 81 cells are right.

The arena in the app compares the trained network with two solvers that were given the rules: a search that
tries digits and takes wrong ones back, and the technique engine that explains the game's hints.
Puzzles solved out of 100 in each set, where a network's answer may be right after any of its 16 steps:

| Puzzles | Search | Techniques | Trained network | First network |
|---|---|---|---|---|
| Easy | 100 | 100 | 100 | 100 |
| Easy+ | 100 | 100 | 100 | 50 |
| Medium | 100 | 100 | 100 | 43 |
| Hard | 100 | 100 | 100 | 27 |
| Expert | 100 | 100 | 100 | 26 |
| Sudoku-Extreme | 100 | 8 | 80 | 9 |

- **The network does not compete with search**, which solves every puzzle in about a millisecond. The
  point is that it was never told the rules.
- **It is close to the network it is modeled on, but not the best of its kind.** On Sudoku-Extreme, a
  public benchmark, the trained network solves 84% of 300 puzzles from the full test set, the first 16%.
  The trained network's first answer is right for 34% of them, so it corrects itself too. The paper
  reports 87.4% for a network four times as large. A later paper [7] measured 79.5% for that network, and
  more than 99.9% for its own. A sample of 300 is too small to rank ours among them.
- **Harder training puzzles did not help the first network.** In one longer run each, they were not ahead
  of the usual ones at any measurement after the start.
- The game keeps only puzzles that the technique engine can solve, so that engine's full marks on the
  game's own levels are no surprise.

[Training step by step, and the benchmark](technical-report-details.md#7-the-solver-network)

In the questions that follow, “the network” is the first one, unless the trained one is named. It fails
often enough to show what is hard for it.

### Does it keep track of the possible digits?

**Yes, although it was never told to.** People who solve sudoku note the digits that are still possible in a
cell. A linear probe, one fixed weighted sum per digit, looks for such notes in the numbers that the
network carries for a cell. The score is how often a possible digit gets a higher reading than an
impossible one; guessing gives 0.5. On 500 puzzles that neither the network nor the probe had seen:

| What is read | After step 1 | After step 16 |
|---|---|---|
| Inner state | 0.990 | 0.988 |
| Only the scores of its answer | 0.953 | 0.936 |
| No network: how many clues on the board have the digit | 0.727 | – |
| Inner state of an untrained network | 0.504 | – |
| Untrained, one round only, with a probe for every cell | 0.593 | – |
| Inner state, probe fitted to the lists of other puzzles | 0.506 | – |

The last three rows are controls. The probe finds nothing in an untrained network, and with an easier task
there it still stays below plain counting. Fitted to the wrong lists, it reads nothing either. The network's
notes are not perfect: after the first step, the whole list is right in 66% of the cells.
The trained network keeps such notes too: its inner state scores 0.991 after step 1 and 0.999 after step 16.
Such lists have been found before in transformers trained on solutions written out move by move [9, 10];
this network never saw a single move.

[How the probe works, and its mistakes](technical-report-details.md#does-it-keep-track-of-the-possible-digits)

### Does it use that list?

**Not this list, as far as the experiment can tell.** In every empty cell one digit was crossed out in the
network's state, again after every update. If the network used the list like pencil marks, that digit would
lose its chance to be the answer. The average chance of the changed digit on 500 new puzzles:

| What is changed | A wrong digit that is possible | The right digit |
|---|---|---|
| Nothing | 9.7% | 74.6% |
| The digit is crossed out on the list | 9.7% | 73.9% |
| Neither the list nor the draft, by the same amount | 10.1% | 73.9% |
| The digit's score in the draft, by the same amount | 3.9% | 50.3% |
| The digit is crossed out, and the draft may move along | 6.9% | 62.4% |

Crossing out a digit does no more than a random change of the same size, while the same change to the
draft matters a lot. The last row is the trap: the simplest experiment also moves the draft, and would have
said yes.

The network may still use the possible digits in a form that this probe does not read, or work them out and
use them within a single update, where nothing was changed.

**The trained network gives the same answer, less firmly.** It is too sure of new puzzles for this
experiment, so it was tested on 100 from Sudoku-Extreme. Crossing out a wrong digit takes its chance from
11.2% to 10.3%, a difference that may be luck; the same change to the draft takes it to 8.8%. With so few
puzzles, an effect of the list as large as that cannot be ruled out.

[The controls, and a likely reason](technical-report-details.md#does-it-use-that-list)

### What is hard for it, and does it know?

**Long chains, in which one digit waits for another, are hard for it.** Fill in all singles on the board at
once, which opens new ones, and so on: the number of such rounds says how long the chain is. The timed
puzzles are the 1,533 of section 5; the new ones come from the generator of the training puzzles.

| Rounds of singles | Timed puzzles | Network solves | Median time of people | New puzzles | Network solves |
|---|---|---|---|---|---|
| Up to 6 | 230 | 90.4% | 274 s | 295 | 95.9% |
| 7 or 8 | 553 | 73.2% | 318 s | 61 | 75.4% |
| 9 or 10 | 381 | 60.9% | 372 s | 91 | 36.3% |
| 11 or more | 231 | 51.1% | 442 s | 188 | 36.2% |
| Singles are not enough | 138 | 44.9% | 654 s | 365 | 28.2% |

On the new puzzles the number of empty cells predicts failure as well as the rounds do, because about half
of them keep extra clues, which makes them easier.

**It knows which boards are wrong, but less well where the mistake is.** Of a wrong and a solved board, the
wrong one has the less confident weakest cell 99.4% of the time on the timed puzzles. On a wrong board, a
right cell gets more confidence than a wrong one only 77% of the time. And it is too sure when it is wrong:
on the timed puzzles it gets wrong, it says 83.8% and is right in 70.9% of the empty cells.

**The trained network solves all of these puzzles, and it knows when it fails on harder ones.** Of 100
puzzles from Sudoku-Extreme it gets 21 wrong. On every board it solves, it is above 90% sure of each cell; on
every board it gets wrong, it is below 50% sure of at least one. Where the mistake is, it knows no better
than the first network does on these puzzles.

[Confidence in full, and the new puzzles](technical-report-details.md#what-is-hard-for-it-and-does-it-know)

### Is the same hard for people?

**Partly, and for one shared reason: the long chains.** Here the network got each timed puzzle in eight
versions, and the share it fails on is the puzzle's difficulty. That difficulty and the time people need
have a rank correlation of 0.34 (95% interval 0.30 to 0.38). Among puzzles with the same number of rounds,
0.03 is left (−0.02 to 0.09). What goes with difficulty for each, as rank correlations:

| What is counted | Network | People | Network, same rounds | People, same rounds |
|---|---|---|---|---|
| Rounds of singles | 0.54 | 0.54 | – | – |
| Few places offer a next digit | 0.42 | 0.61 | 0.06 | 0.39 |
| Line singles | 0.29 | 0.50 | 0.05 | 0.34 |
| Naked singles | 0.20 | 0.37 | −0.01 | 0.15 |
| Advanced moves | 0.18 | 0.25 | 0.03 | 0.03 |
| Empty cells | 0.21 | 0.22 | 0.08 | 0.11 |

- **People also mind what the network hardly notices**: how few places they can go on from, and which
  kind of single comes next. A naked single takes people about 107 seconds, a box single 6; the network
  gets both right about equally often when they are open from the start.
- **Long chains cause a part of the network's failures.** On 400 new puzzles, one extra clue that shortens
  the chain helped more than one that does not, by 17.2 points (95% interval 14.7 to 20.1). Nobody has
  tried this on people.
- The network's difficulty is a rough measure, and the times of people have errors of their own, which
  makes every correlation with them smaller. The rounds were chosen as a measure after looking at these
  timed puzzles.

[The experiment with the clues, and all limits](technical-report-details.md#is-the-same-hard-for-people)

### Does it help to show it the same puzzle in another version?

**Yes, a lot.** Rename the digits of a sudoku or reorder its rows within the rules, and the puzzle looks
different but has the same solution, rewritten. An answer is kept only if it obeys the rules, which can be
checked without knowing the solution. Three ways to spend 128 steps, all after the same first 16; puzzles
solved out of 100:

| Puzzles | First 16 steps | 128 steps: keeps thinking | 128 steps: new drafts | 128 steps: new versions |
|---|---|---|---|---|
| Easy | 100 | 100 | 100 | 100 |
| Easy+ | 50 | 51 | 59 | 100 |
| Medium | 43 | 43 | 60 | 93 |
| Hard | 27 | 28 | 35 | 94 |
| Expert | 26 | 27 | 43 | 94 |
| Sudoku-Extreme | 9 | 9 | 15 | 30 |

The versions are drawn at random, and the 94 on Expert puzzles was a lucky draw. Ten other draws solved
83 to 91 of them, 86.6 on average, and new drafts 43.9. The order of the ways stayed the same.

- **The versions help, not the extra computing.** The network settles on a wrong answer, and each version
  has its own.
- **The network alone did not do this.** Someone who knows sudoku has to say which changes keep a puzzle
  the same, and checking the answers uses the rules.
- **After more training, a new draft is enough.** The trained network solves 79 of the 100 Sudoku-Extreme
  puzzles in its first 16 steps (the arena's 80 comes from another build of the software that runs it).
  Seven new drafts raise that to 94.9 on average over ten draws, seven new
  versions to 95.7. In an earlier study of a larger network, new drafts recovered most failures too [13]. The
  arena gives the network one try; on the solver page a visitor can ask for more.

[Agreement between versions, and related work](technical-report-details.md#does-it-help-to-show-it-the-same-puzzle-in-another-version)

### Does it gain by thinking again and again?

**From its steps, yes; from the rounds inside a step, not in equal training time.** In each of up to 16
steps the network goes over its scratchpad and draft in rounds. It was trained again without the rounds,
without the steps, and without both, three times each and always for the same time. Share of 2,000 new
puzzles solved, as the mean of the three with the lowest and the highest:

| Design | Passes per puzzle | Updates | All puzzles | Singles are enough | Singles are not enough |
|---|---|---|---|---|---|
| Steps and rounds, the full design | 128 | 1,250 | 51.6% (45.4 to 56.4) | 67.5% | 23.3% |
| Steps only | 32 | 3,300 | 60.7% (51.0 to 67.0) | 77.2% | 31.1% |
| Rounds only | 8 | 1,250 | 27.2% (25.1 to 28.5) | 42.2% | 0.3% |
| Neither: a single pass | 2 | 3,300 | 12.5% (11.8 to 12.8) | 19.5% | 0.0% |

- **The lead of “steps only” is not certain.** It was ahead from each of the three starts, but three are
  too few to be sure. Per update the rounds do help, and in one training each of four times the length both
  designs came out about level.
- These networks are small and had a few hours of training at most. In the paper [6], more repetition
  inside a step raised the share of Sudoku-Extreme solved from 63.2% to 87.4%, in a larger network trained
  for much longer, and without holding the time equal.

Both networks in the app have the full design.

[Longer training, single steps, and what was not tested](technical-report-details.md#does-it-gain-by-thinking-again-and-again)

## 8. The lab

The lab trains small networks in the browser with backpropagation and optimizers written for this
project, without a machine learning library. They are checked against outside references: gradients
against numerical derivatives, the optimizers against [optax](https://github.com/google-deepmind/optax),
the linear model against least squares, and the learning rate at which gradient descent diverges
against its theoretical value.

It also opens up the Markov chain, BKT and Elo of section 2. A reader changes learn, slip, guess or
the Elo step, decides whether the next attempt succeeds, and sees the estimate move next to the one
from the game's own settings. This is the code the game runs, not a copy: with the game's settings
both give the same numbers, and a test checks that. The ready-made cases show how the assumptions
differ. After eight successes and one miss, the Markov chain's estimate falls by more than 40
percentage points, Elo's by less than 15 and BKT's by less than one.

## 9. Limits

- There are no records of real players' moves. The results about the player models come from simulated
  players and from pupils who answered maths questions. Only the difficulty rating
  and the first solver network have been compared with people who solved sudokus.
- The pupils differ from players in more than the subject. Only those with more than 200 answers are in
  the data, and two questions about the same skill can be much further apart than two hidden singles.
- The simulated players always place the easiest next digit, play every level equally often and
  never give up. People choose their levels, and hard moves may be more or less common for them.
- The number of people needed was worked out on players who follow one model exactly. Real people
  will differ less clearly from one model to the next, and then more of them are needed.
- The vote's starting weights were chosen by hand. On other simulated players, starting weights closer
  to equal gained a little more where Elo is wrong and lost a little more where it is right.
- The game is slow to follow a player who changes after many games (section 4). The smallest step that
  now helps failed the rule set before the measurement, and makes the picks for players who improve slowly worse.
- “The hardest technique the cell requires” is the engine's view. A player may have found another way.
- A player who gives up without asking for a hint leaves no trace of the cell that stopped them, so
  the models may think too well of them.
- Each solver network was trained once. How many puzzles the first one's design solves was measured on
  three more trainings (section 7). The other findings hold for the network they were measured on. How
  its difficulty compares with people was studied on the first one only, with one random draw of versions.
- How well the lists of possible digits can be read was measured only on puzzles from the generator that
  made the training puzzles.
- Whether the trained network uses its list, and whether it knows when it is wrong, was measured on only
  100 puzzles, because it solves every easier one it was tried on.

## 10. Reproducing the numbers

```bash
cd ml
uv run python -m sudoku_ml.compare --output reports/simulation.json
uv run python -m sudoku_ml.compare --players 30 --output reports/simulation-30-players.json
uv run python -m sudoku_ml.study_size --output reports/study-size.json
uv run python -m sudoku_ml.starting_values --output reports/starting-values.json
uv run python -m sudoku_ml.vote_study --output reports/vote.json
uv run python -m sudoku_ml.formula_study --output reports/formula.json
uv run python -m sudoku_ml.long_run_study --output reports/long-run.json
uv run python data/xes3g5m/download.py
uv run python -m sudoku_ml.real_students --output reports/real-students.json
uv run python -m sudoku_ml.network_lead --output reports/network-lead.json
uv run python -m sudoku_ml.human_times --output reports/human-times.json
uv run python -m sudoku_ml.solver.probe reports/solver-early.json
uv run python -m sudoku_ml.solver.intervene reports/solver-early.json
uv run python -m sudoku_ml.solver.confidence
uv run python -m sudoku_ml.solver.difficulty
uv run python -m sudoku_ml.solver.versions reports/solver-early.json
uv run python -m sudoku_ml.solver.version_draws reports/solver-early.json
cd ../web
npm run measure-loop
npm run measure-arena
```

The commands with `solver` measure the first network. These four measure the trained one:

```bash
cd ml
uv run python -m sudoku_ml.solver.probe reports/solver-trained.json \
  --network ../web/src/solver/trained.onnx --report reports/solver-probe-trained.json \
  --weights ../web/src/solver/probe-trained.json
uv run python -m sudoku_ml.solver.intervene reports/solver-trained.json \
  --network ../web/src/solver/trained.onnx --weights ../web/src/solver/probe-trained.json \
  --puzzles extreme --draws 5 --report reports/solver-intervention-trained.json
uv run python -m sudoku_ml.solver.confidence \
  --network ../web/src/solver/trained.onnx --report reports/solver-confidence-trained.json
uv run python -m sudoku_ml.solver.version_draws reports/solver-trained.json \
  --network ../web/src/solver/trained.onnx --report reports/solver-version-draws-trained.json
```

The twelve trainings with parts removed take about half an hour each on four cores, one after the
other. The first command below does one of them; the last makes
[`solver-ablation.json`](../ml/reports/solver-ablation.json) from all twelve.

```bash
cd ml
uv run python -m sudoku_ml.solver.ablation train "steps only" 1 out/steps-only-1
uv run python -m sudoku_ml.solver.ablation report out
```

The `human_times`, `solver.difficulty`, `solver.versions`, `solver.version_draws`, `measure-loop` and
`measure-arena` commands need the web dependencies (`cd web && npm ci`), because they use the game's own
engine. For the first network, each `solver` command writes the file of its name:
[`solver-probe.json`](../ml/reports/solver-probe.json),
[`solver-intervention.json`](../ml/reports/solver-intervention.json),
[`solver-confidence.json`](../ml/reports/solver-confidence.json),
[`solver-difficulty.json`](../ml/reports/solver-difficulty.json),
[`solver-versions.json`](../ml/reports/solver-versions.json) and
[`solver-version-draws.json`](../ml/reports/solver-version-draws.json). `measure-arena` writes
[`results.json`](../web/src/arena/results.json).

The training logs are [`solver-early.json`](../ml/reports/solver-early.json) for the first network and
[`solver-trained.json`](../ml/reports/solver-trained.json) for the trained one. The
[solver's README](../ml/src/sudoku_ml/solver/README.md) explains how to train a network and how to measure
it on Sudoku-Extreme. Each comparison report is stamped with the version of the tool, its settings and a
checksum of the source.

## References

1. A. T. Corbett and J. R. Anderson, “Knowledge tracing: Modeling the acquisition of procedural
   knowledge”, *User Modeling and User-Adapted Interaction*, 1995.
   [doi:10.1007/BF01099821](https://doi.org/10.1007/BF01099821)
2. R. Pelánek, “Applications of the Elo rating system in adaptive educational systems”,
   *Computers & Education*, 2016.
   [doi:10.1016/j.compedu.2016.03.017](https://doi.org/10.1016/j.compedu.2016.03.017)
3. C. Piech et al., “Deep Knowledge Tracing”, 2015. [arXiv:1506.05908](https://arxiv.org/abs/1506.05908)
4. S.-W. Wang, “A Dataset of Sudoku Puzzles With Difficulty Metrics Experienced by Human Players”,
   *IEEE Access*, 2024.
   [doi:10.1109/ACCESS.2024.3434632](https://doi.org/10.1109/ACCESS.2024.3434632)
5. R. C. Wilson et al., “The Eighty Five Percent Rule for optimal learning”, *Nature
   Communications*, 2019. [doi:10.1038/s41467-019-12552-4](https://doi.org/10.1038/s41467-019-12552-4)
6. A. Jolicoeur-Martineau, “Less is More: Recursive Reasoning with Tiny Networks”, 2025.
   [arXiv:2510.04871](https://arxiv.org/abs/2510.04871)
7. Davis et al., “Lattice Deduction Transformers”, 2026.
   [arXiv:2605.08605](https://arxiv.org/abs/2605.08605)
8. L. R. Rodrigues and J. Kang, “Dissecting Hierarchical Reasoning Models: A Mechanistic Study”, 2026.
   [arXiv:2609.22197](https://arxiv.org/abs/2609.22197)
9. K. Shah et al., “Causal Language Modeling Can Elicit Search and Reasoning Capabilities on Logic
   Puzzles”, 2024. [arXiv:2409.10502](https://arxiv.org/abs/2409.10502)
10. R. Kniazev and N. Fijalkow, “Transformers Linearly Represent Highly Structured World Models”, 2026.
    [arXiv:2605.18847](https://arxiv.org/abs/2605.18847)
11. J. Hewitt and P. Liang, “Designing and Interpreting Probes with Control Tasks”, 2019.
    [arXiv:1909.03368](https://arxiv.org/abs/1909.03368)
12. Z. Ren and Z. Liu, “Are Your Reasoning Models Reasoning or Guessing? A Mechanistic Analysis of
    Hierarchical Reasoning Models”, 2026. [arXiv:2601.10679](https://arxiv.org/abs/2601.10679)
13. M. Illouz, “Resample the Answer: Where to Spend Test-Time Compute in Recursive Reasoning”, 2026.
    [arXiv:2610.16427](https://arxiv.org/abs/2610.16427)
14. ARC Prize Team, “The Hidden Drivers of HRM's Performance on ARC-AGI”, 2025.
    [arcprize.org/blog/hrm-analysis](https://arcprize.org/blog/hrm-analysis)
15. L. Orseau, T. Lattimore and S. Legg, “Soft-Bayes: Prod for Mixtures of Experts with Log-Loss”,
    2019. The limit is its Theorem 1 with a learning rate of 1.
    [arXiv:1901.02230](https://arxiv.org/abs/1901.02230)
16. S. M. Gowda et al., “The Sum is Greater than the Parts: Ensembling Student Knowledge Models in
    ASSISTments”, *Knowledge Discovery in Educational Data* workshop at KDD, 2011.
    [PDF](https://learninganalytics.upenn.edu/ryanbaker/kddined2011_submission_4.pdf)
17. Z. Liu et al., “XES3G5M: A Knowledge Tracing Benchmark Dataset with Auxiliary Information”, *NeurIPS
    Datasets and Benchmarks*, 2023. [Paper](https://proceedings.neurips.cc/paper_files/paper/2023/hash/67fc628f17c2ad53621fb961c6bafcaf-Abstract.html),
    [data](https://github.com/ai4ed/XES3G5M)
18. T. Gervet, K. Koedinger, J. Schneider and T. Mitchell, “When is Deep Learning the Best Approach to
    Knowledge Tracing?”, *Journal of Educational Data Mining*, 2020.
    [doi:10.5281/zenodo.4143614](https://doi.org/10.5281/zenodo.4143614)
19. M. Khajah, R. V. Lindsey and M. C. Mozer, “How deep is knowledge tracing?”, 2016.
    [arXiv:1604.02416](https://arxiv.org/abs/1604.02416)
20. A. Galyardt and I. Goldin, “Move Your Lamp Post: Recent Data Reflects Learner Knowledge Better Than
    Older Data”, *Journal of Educational Data Mining*, 2015.
    [doi:10.5281/zenodo.3554671](https://doi.org/10.5281/zenodo.3554671)
