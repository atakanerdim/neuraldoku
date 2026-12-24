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
  questions, the same models predict best in this order: the network, if it has about 40 pupils to
  learn from, then the vote, then Elo alone.
- Over a third of the network's lead over Elo on those pupils comes from their last few answers, and about
  a quarter from the order of the exercises, which says nothing about the pupil. A formula of five
  numbers beats Elo after learning from only ten pupils. On simulated sudoku players it does not help
  the vote, so the game does not use it.
- With simulated players, one game removes almost half of the model's error about them, and the picker
  stays near its target. It rarely gave a player anything new, so every fifth puzzle it picks now
  tries a technique they have not met.
- The difficulty rating has been tested on people, with solving times for 1,533 puzzles. Harder
  ratings do take people longer, but the rating misses most of what makes a puzzle slow.
- A small recursive network solves 54% of unseen puzzles after 25 minutes of training on a CPU. Most
  of that comes from revising its own first answer.
- That network keeps track of the digits that are still possible in each cell, although it was never
  told to. A simple formula reads them from its inner state; from an untrained network it reads
  nothing.
- Long chains, in which one digit has to wait for many others, are hard for the network and slow for
  people. Beyond that the two find different puzzles hard.
- When the network fails on a puzzle, showing it the same puzzle in another version often helps. Eight
  versions solve 94 of 100 Expert puzzles; one solves 26, and thinking eight times as long about that
  one solves 27.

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

Each rating moves by step × (outcome − predicted chance), and the step shrinks as attempts add up.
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

Log loss with 300 players. Bold marks the best model in each column.

| Model | Markov players | BKT players | Elo players |
|---|---|---|---|
| Technique average (baseline) | 0.220 | 0.224 | 0.441 |
| Markov chain | **0.207** | 0.217 | 0.430 |
| Hidden Markov (BKT) | 0.219 | **0.213** | 0.403 |
| Elo | 0.221 | 0.218 | **0.379** |
| DKT (GRU) | 0.210 | 0.217 | 0.379 |
| True probability (unreachable limit) | 0.207 | 0.204 | 0.371 |

The same on the advanced moves alone:

| Model | Markov players | BKT players | Elo players |
|---|---|---|---|
| Technique average (baseline) | 0.551 | 0.531 | 0.642 |
| Markov chain | **0.498** | 0.444 | 0.628 |
| Hidden Markov (BKT) | 0.526 | **0.409** | 0.610 |
| Elo | 0.536 | 0.435 | **0.575** |
| DKT (GRU) | 0.534 | 0.452 | 0.580 |
| True probability (unreachable limit) | 0.497 | 0.285 | 0.543 |

Log loss on all moves with 30 players:

| Model | Markov players | BKT players | Elo players |
|---|---|---|---|
| Technique average (baseline) | 0.211 | 0.221 | 0.424 |
| Markov chain | **0.199** | 0.216 | 0.419 |
| Hidden Markov (BKT) | 0.210 | **0.213** | 0.401 |
| Elo | 0.213 | 0.216 | **0.379** |
| DKT (GRU) | 0.203 | 0.223 | 0.412 |
| True probability (unreachable limit) | 0.199 | 0.203 | 0.371 |

![Log loss saved against the baseline, with 95% intervals, for 300 players](images/model-comparison.png)

What the tables show:

1. **Each classical model beats the other two on the players built from its own rule.** This checks
   the tool and the models: a serious mistake in either would probably break this pattern.
2. **DKT comes second on Markov and BKT players and ties with Elo on Elo players**, although nobody
   told it the rule. That takes 300 players; with 30 it is last of the four on BKT players and far
   behind Elo on Elo players. Without a built-in assumption, a model needs more data.
3. **In real proportions, all gaps are small.** A player gets most hidden singles right, whatever
   the model says, and they are nine in ten moves. On Markov and BKT players the best model saves
   0.014 and 0.011 of about 0.22 on all moves, but 0.054 and 0.122 on the advanced ones.
4. **The Markov chain practically reaches the limit on its own players; BKT does not on its own.** The
   limit for BKT players uses the hidden state, whether the player knows the technique. A
   model that sees only outcomes cannot know it for sure, so part of that gap cannot be closed.
5. **Elo can do harm.** On Markov players it is slightly but clearly worse than the baseline over all
   moves, probably because it takes a passing streak for lasting ability. The game uses Elo to
   pick puzzles, so this is one more reason to measure it on people.

### How many people it takes

In how many of 100 simulated studies the right model won clearly (section 3):

| Players | Games each | Markov players | BKT players | Elo players |
|---|---|---|---|---|
| 5 | 1 | 12 | 1 | 27 |
| 10 | 1 | 14 | 0 | 39 |
| 20 | 1 | 27 | 1 | 74 |
| 40 | 1 | 56 | 2 | 96 |
| 80 | 1 | 92 | 16 | 100 |
| 5 | 3 | 33 | 0 | 55 |
| 10 | 3 | 50 | 0 | 85 |
| 20 | 3 | 87 | 1 | 98 |
| 40 | 3 | 100 | 18 | 100 |
| 80 | 3 | 100 | 66 | 100 |
| 5 | 10 | 74 | 0 | 83 |
| 10 | 10 | 98 | 2 | 100 |
| 20 | 10 | 100 | 17 | 100 |
| 40 | 10 | 100 | 87 | 100 |
| 80 | 10 | 100 | 100 | 100 |

- **Games count about as much as people.** With one game each, even 80 people reveal the BKT rule in
  only 16 of 100 studies. With ten games each, 40 people are usually enough for all three rules.
- **Ten people with ten games each settle two of the three cases.** The Markov and the Elo rule then
  show almost every time. The BKT rule nearly always stays hidden, probably because it matters most
  on advanced moves, which are rare.
- **A clear answer from five people can be wrong.** On BKT players with ten games each, another model
  won clearly in 11 of 100 such studies. With so little to learn from, a simpler model can really
  predict better, and intervals over five people are not reliable. From 20 people on, a wrong model
  won clearly in at most 4 of 100.

### When may the game learn its starting values from players?

The game starts from hand-picked values: how hard each technique is, how fast it is learned, and so on.
A first trial will have about twelve people. Values learned from so few can be worse than the
hand-picked ones, so the report on their records decides by a rule, and “keep the current values” is its
answer unless the records say otherwise:

1. Every learned value is pulled towards the current one, as if ten more people had confirmed the
   current one. It counts how many people met a technique, not how often, because a hundred attempts of
   one person still show one person.
2. The pulled values are adopted only if they predict people they were not learned from better than the
   current values do, by more than chance would explain (95% interval over players).

The rule was tried on simulated trials with 3 to 15 games per person, 100 for each of the four kinds of players
(Markov, BKT, Elo, mixed). In each, the true difficulty of every technique differs from the game's by a
random amount with a standard deviation of 0 (“exactly right”), 0.3 (“slightly off”) or 1 (“far off”) in
log-odds. Then 60 new players of the same kind show who was right. Out of 400 trials per row, with the
mean change in log loss for new players, where negative is better:

| The current values are | People | Learned values are better | Pulled values are better | The rule adopts them | … although they are worse | Change, learned | Change, pulled | Change, by the rule |
|---|---|---|---|---|---|---|---|---|
| exactly right | 12 | 3 | 22 | 5 | 5 | +0.0025 | +0.0009 | +0.0000 |
| exactly right | 6 | 1 | 35 | 13 | 13 | +0.0035 | +0.0007 | +0.0000 |
| slightly off | 12 | 78 | 167 | 58 | 6 | +0.0012 | −0.0001 | −0.0004 |
| slightly off | 6 | 48 | 165 | 65 | 12 | +0.0021 | −0.0000 | −0.0003 |
| far off | 12 | 355 | 374 | 302 | 4 | −0.0090 | −0.0064 | −0.0061 |
| far off | 6 | 311 | 361 | 238 | 2 | −0.0076 | −0.0039 | −0.0036 |

- **Taking over the learned values as they are is a bad bet** unless the current ones are far off. When
  those are slightly off, the learned ones were better in only 78 of 400 trials with twelve people.
- **Pulling helps, but the check on other people is what makes it safe.** By the rule, new players are on
  average never noticeably worse off, whatever the truth is. It adopted worse values in
  at most 3 of 100 trials with twelve people and 7 with six, for any kind of player.
- **The rule is careful.** When the current values are slightly off, it usually keeps them although the
  pulled ones would be a little better. When they are far off, it acts in three of four trials with
  twelve people.

These are simulated players again. Real ones differ from the game's assumptions in more ways than the
difficulty of the techniques, so this shows that the rule is careful, not what it will decide.

### Does it help to let the models vote?

The weighted vote was compared with each of its members and with their plain average, on 300 players of
each kind. Two kinds are new. *Mixed* players each follow one of the three rules, drawn at random.
*Learning* players follow Elo's rule but get a little better with every move, so no model is exactly
right about them. Log loss on all moves:

| Players | Markov chain | Hidden Markov (BKT) | Elo | Plain average | Weighted vote | Vote minus Elo (95% interval) |
|---|---|---|---|---|---|---|
| Markov | 0.207 | 0.219 | 0.221 | 0.211 | 0.210 | −0.0108 (−0.0116 to −0.0099) |
| BKT | 0.217 | 0.213 | 0.218 | 0.214 | 0.215 | −0.0029 (−0.0033 to −0.0025) |
| Elo | 0.430 | 0.403 | 0.379 | 0.391 | 0.379 | +0.0001 (+0.0001 to +0.0002) |
| Mixed | 0.282 | 0.274 | 0.266 | 0.266 | 0.263 | −0.0027 (−0.0034 to −0.0021) |
| Learning | 0.129 | 0.119 | 0.114 | 0.113 | 0.114 | −0.0001 (−0.0002 to +0.0000) |

The same on the advanced moves alone:

| Players | Markov chain | Hidden Markov (BKT) | Elo | Plain average | Weighted vote | Vote minus Elo (95% interval) |
|---|---|---|---|---|---|---|
| Markov | 0.498 | 0.526 | 0.536 | 0.510 | 0.505 | −0.0314 (−0.0361 to −0.0268) |
| BKT | 0.444 | 0.409 | 0.435 | 0.416 | 0.418 | −0.0172 (−0.0213 to −0.0136) |
| Elo | 0.628 | 0.610 | 0.575 | 0.596 | 0.576 | +0.0012 (+0.0006 to +0.0018) |
| Mixed | 0.533 | 0.533 | 0.528 | 0.521 | 0.516 | −0.0117 (−0.0152 to −0.0084) |
| Learning | 0.620 | 0.602 | 0.592 | 0.593 | 0.591 | −0.0013 (−0.0032 to +0.0010) |

- **Where Elo's assumption fails, the vote beats it; where it holds, the vote gives away almost
  nothing.** On Elo players it is 0.0001 behind, and no player of any kind lost more than 0.22
  to Elo over ten games together, the limit from section 2.
- **It has to find out what the right model knows from the start.** On players of a single rule, the
  model built on that rule stays ahead of the vote. After ten games it has a mean weight of 0.86 on
  Markov players and 0.64 on BKT players, up from 0.10, and Elo has 0.97 on Elo players.
- **On mixed players it beats every single model.** That is what it is made for, so this checks the
  method and says nothing about people.
- **The weights are mainly insurance.** On all moves the plain average is as good on learning
  players, 0.0013 better on BKT players and only 0.0005 worse on Markov players. But it keeps
  listening to a model that is wrong: it lost up to 78 to Elo on one player, where the vote cannot
  lose more than 0.22.

The rule for using the vote in the game was fixed before this comparison, on other simulated players:
it had to beat Elo clearly on Markov, BKT and mixed players, stay within 0.001 of it on the other two
kinds, and in the game's own loop (section 6) its picks had to stay within half a point of Elo's. It
passed.

### The same models on real people, in another subject

No records of people playing the game exist yet. But there are public records of people who practice one
skill after another and are right or wrong each time: school pupils who answer maths questions online.
The same models, unchanged, were tested on 2,000 pupils drawn at random from XES3G5M [17], a dataset of
third-graders on a learning platform in China. They gave 580,471 answers, about 290 each, and 79% were
right. A question takes the place of a move, and what it is about takes the place of the technique. As
in the game, only the first answer to a question counts. **Maths is not sudoku**, so this shows how the
models cope with real people, not which one is best for the game.

What a question is about can be said in two ways. *Skills* are the ones the makers of the dataset
attached to it. There are 1,222, and a pupil typically meets one only once. *Areas* are parts of maths,
such as geometry or counting. There are 27, and that is closer to the game, where a few techniques come
up again and again. Log loss on the same answers:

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

How many people does a model need to learn from? Each time, the same 2,000 pupils are predicted, by area:

| Pupils to learn from | Elo | Weighted vote | DKT (GRU) | DKT minus Elo (95% interval) |
|---|---|---|---|---|
| 10 | 0.474 | 0.472 | 0.513 | +0.0391 (+0.0366 to +0.0417) |
| 40 | 0.468 | 0.466 | 0.465 | −0.0030 (−0.0037 to −0.0023) |
| 160 | 0.467 | 0.465 | 0.456 | −0.0107 (−0.0113 to −0.0101) |
| 640 | 0.467 | 0.465 | 0.452 | −0.0153 (−0.0160 to −0.0146) |
| 1,600 | 0.467 | 0.465 | 0.449 | −0.0179 (−0.0187 to −0.0171) |

- **The network predicts real people best, once it has enough of them to learn from.** With ten pupils
  it is far behind Elo, with 40 it is slightly ahead, and at 1,600 its lead is still growing. Elo
  hardly gains from more people. A comparison on nine datasets of learners also found the network best
  on the large ones and simpler models on the smaller ones [18]. In sudoku it may take more people,
  because nine in ten moves are easy: on simulated Elo players, the network was behind Elo with 30.
- **Of the three models in the game, Elo is clearly best on its own.** Probably because it is the only
  one with an overall ability: a pupil who is good at one thing tends to be good at others, and the
  Markov chain and BKT judge each one alone.
- **The vote beats Elo on real people too, by a little.** The difference is 0.0020 per answer by area and
  0.0004 by skill, and both are more than chance. The plain average is worse than Elo alone both times,
  so here the weights are more than insurance.
- **The hand-picked step sizes of the game's Elo hold up.** In the last row of the table, Elo learns only
  the difficulties from the pupils. Learning the step sizes as well gains 0.0014 by area and 0.0036 by skill.
- **A smaller study would usually have picked Elo too.** Among the baseline, the Markov chain, BKT and
  Elo, it won clearly in 53 of 100 random groups of five pupils, in 93 of 100 groups of 20 and in 99 of 100 groups
  of 40. No other model ever did.

### Why does the network predict pupils better?

A network does not say what it knows. So Elo was given one more kind of information at a time, until it
came close to the network. Whatever closes the gap is something the network knew and Elo did not. Each
piece of information is a number with a weight, learned from the training pupils with logistic
regression. The pupils, folds and areas are the same as above, and this is still **maths, not sudoku**.
What to add was chosen on 1,240 other pupils. An earlier study took a hidden Markov model step by step
to the level of a network in the same spirit [19].

| What the model knows | Log loss | Share of the network's lead |
|---|---|---|
| Elo | 0.4668 | 0% |
| Elo's three numbers, each with its own weight | 0.4631 | 20% |
| + the last answer | 0.4581 | 48% |
| + recent form | 0.4568 | 56% |
| + how many right and wrong so far | 0.4566 | 57% |
| + the order of the exercises | 0.4518 | 83% |
| + the network itself | 0.4476 | 107% |

The last answer and recent form are taken twice, over all areas and in the area of the question. Recent
form is a running average in which each answer counts half as much as the one after it. The *order of the
exercises* is what a second network says that saw which areas came up and never whether an answer was
right. Shares depend on the order in which things are added, because they overlap.

- **Elo forgets to look at the last few answers.** Its steps shrink with every answer, so after a hundred
  of them a new one hardly moves it. The last answer, recent form and the counts bring 36% of the
  lead, and nearly all of that comes from the last few answers. That recent answers say more than old
  ones is known from other data too [20].
- **Part of the lead is not about the pupil.** The order of the exercises brings another 27%. Lessons
  follow a plan, so the areas so far give away which exercise probably comes next and how hard it is.
- **Knowing the question itself is worth far more than the whole lead.** Neither model is told which
  question is asked, only its area. With one more number, how many of 16,066 other pupils got that question
  right, Elo comes to 0.4080. The order then adds only 0.0001 instead of 0.0048, so it was mostly a
  detour to the difficulty of the question. The recent answers still add 0.0048 instead of 0.0065, so
  they are mostly not a run of hard questions.
- **Some of it stays unexplained.** The network still improves the best formula by 0.0042, or by 0.0012
  if the question is known.

A short formula keeps most of what is about the pupil: Elo's numbers and recent form, nothing else.

```math
P(\text{success}) = \sigma(-0.10 + 0.76\,\text{ability} + 0.12\,\text{skill}_t - 0.83\,\text{difficulty}_t
+ 0.47\,\text{form} + 0.21\,\text{form}_t)
```

Form is +1 after a long run of right answers and −1 after a long run of wrong ones. One wrong answer
after such a good run takes it from +1 to 0. Where the formula said 90% before, it then says 82%, and
Elo's own numbers fall a little on top of that.

| Pupils to learn from | Elo | Short formula | DKT (GRU) | Short formula minus Elo (95% interval) |
|---|---|---|---|---|
| 10 | 0.474 | 0.462 | 0.513 | −0.0116 (−0.0121 to −0.0111) |
| 40 | 0.468 | 0.458 | 0.465 | −0.0096 (−0.0101 to −0.0092) |
| 160 | 0.467 | 0.457 | 0.456 | −0.0099 (−0.0104 to −0.0094) |
| 640 | 0.467 | 0.457 | 0.452 | −0.0099 (−0.0105 to −0.0094) |
| 1,600 | 0.467 | 0.457 | 0.449 | −0.0100 (−0.0105 to −0.0095) |

- **The formula does not need many people.** It beats Elo with ten pupils to learn from, where the network
  is far behind. With 40 it is still ahead of the network, with 160 the two are about equal, and
  with more the network wins.
- **Early on it helps less.** On the first 50 answers of a pupil, about as many as a game has moves, it
  gains 0.0024 over Elo; on answers 51 to 200 it gains 0.0107.

For sudoku this is a candidate and not a result. A run of mistakes may mean something else there, and
puzzles do not follow a lesson plan. The next part tests it on simulated players.

### Should the short formula join the vote?

The formula was tested on the same simulated players as the vote. *Moody* players are a control: they
follow Elo's rule but have good and bad spells of about ten moves, which is what the formula looks for.
Nobody's games are known yet, so every model had the parameters the game starts from, and the formula
had the weights learned from the pupils. Difference in log loss over ten games, where negative means
that the formula helps:

| Players | Formula minus Elo | In Elo's place minus the vote of today | As a fourth member minus the vote of today |
|---|---|---|---|
| Markov | −0.0031 (−0.0037 to −0.0025) | −0.0001 (−0.0002 to +0.0000) | −0.0001 (−0.0001 to −0.0000) |
| BKT | +0.0037 (+0.0032 to +0.0044) | +0.0004 (+0.0002 to +0.0005) | +0.0000 (−0.0000 to +0.0000) |
| Elo | +0.0131 (+0.0110 to +0.0154) | +0.0130 (+0.0108 to +0.0153) | +0.0001 (+0.0000 to +0.0001) |
| Mixed | +0.0038 (+0.0025 to +0.0052) | +0.0039 (+0.0028 to +0.0051) | +0.0000 (+0.0000 to +0.0001) |
| Learning | +0.0153 (+0.0147 to +0.0159) | +0.0108 (+0.0102 to +0.0114) | +0.0002 (+0.0002 to +0.0002) |
| Moody (control) | −0.0005 (−0.0019 to +0.0009) | −0.0004 (−0.0017 to +0.0010) | −0.0024 (−0.0029 to −0.0019) |

**The formula stays out of the vote.** The rule, written down before the run, asked for a gain of at least
0.001 per move on mixed players and no harm above 0.001 on the others. Neither way passes.

- **The pupils' weights do not carry over.** They fit answers of which 79% are right. In sudoku most
  moves are easy and right, so form is nearly always good, which probably makes it say little.
- **As a fourth member it does almost no harm and almost no good.** Only the moody players gain more than
  0.0001 per move from it.
  Whether people have such spells in sudoku is not known, and real records can show it.
- **Weights learned from the same kind of player help the formula more than the vote.** It then beats Elo
  alone on every kind. But as a fourth member it gains only 0.0002 on mixed players, probably
  because the Markov chain in the vote already remembers the last outcome.

### Does the game keep learning after many games?

Elo's steps shrink with every move and never stop shrinking. That suits a player who stays the same. But
people get better, or come back rusty. So simulated players played 80 games and changed at once in all
techniques after 2,000 moves, about 40 games, by as much as players typically differ from each other.

**The game follows such a change slowly.** The vote was measured with the parameters the game starts from.
When a player gets better, it is 11.5 points off on advanced moves in the next 1,000 moves, up from
7.4 before, and still 7.4 in the 1,000 after that.

Several remedies were tried. Elo's steps can stop shrinking at a *smallest step*. Its count of moves,
which shrinks the steps, can *fade*. The weights of the vote can *recover* toward their start. The short
formula can join as a fourth member. Or Elo *notices* when the surprises of the last 100 or 300 moves
lean one way by more than 3 or 4 standard deviations, and then takes larger steps again. Each was
compared with the vote of today, first by its error in the 1,000 moves after the change:

| Remedy | Round | Error, better players | Error, rusty players | Cost for steady players, log loss (95% interval) | Cheap enough for all |
|---|---|---|---|---|---|
| Smallest step 0.03 | first | −30% | −30% | +0.0010 (+0.0008 to +0.0011) | no |
| Smallest step 0.06 | first | −38% | −35% | +0.0024 (+0.0021 to +0.0026) | no |
| Smallest step 0.12 | first | −44% | −36% | +0.0053 (+0.0048 to +0.0059) | no |
| Fading 0.5% | first | −33% | −32% | +0.0013 (+0.0011 to +0.0015) | no |
| Fading 1% | first | −39% | −35% | +0.0027 (+0.0024 to +0.0030) | no |
| Fading 2% | first | −44% | −36% | +0.0051 (+0.0046 to +0.0057) | no |
| Recovery 0.1% | first | −11% | +2% | +0.0001 (+0.0001 to +0.0001) | yes |
| Recovery 1% | first | −17% | +3% | +0.0008 (+0.0007 to +0.0009) | no |
| Formula | first | −0% | +1% | +0.0000 (+0.0000 to +0.0000) | yes |
| Smallest step 0.06, recovery 0.1% | first | −39% | −34% | +0.0025 (+0.0022 to +0.0028) | no |
| Smallest step 0.02 | second | −24% | −25% | +0.0005 (+0.0004 to +0.0006) | yes |
| Fading 0.2% | second | −21% | −23% | +0.0003 (+0.0002 to +0.0004) | yes |
| Notices at 3, last 100 | second | −18% | −31% | +0.0002 (+0.0001 to +0.0002) | yes |
| Notices at 4, last 100 | second | −5% | −28% | +0.0000 (+0.0000 to +0.0000) | yes |
| Notices at 3, last 300 | second | −23% | −27% | +0.0000 (−0.0000 to +0.0000) | yes |
| Notices at 4, last 300 | second | −13% | −24% | +0.0000 (+0.0000 to +0.0000) | yes |

The rule was written down before the first round. A remedy may cost no kind of player without a
sudden change 0.001 per move, Markov, BKT, mixed and slowly learning players included. The best of those,
measured again on new players, has to cut the error for better players by a third. The second round, with
the same rule, was planned after seeing the first.

- **No remedy passes, so the game stays as it is.** The remedies that cut the error by a third are too
  restless about players who do not change. That is a real trade-off: the same surprise can be a
  change or bad luck.
- **A smallest step of 0.02 comes close, and is the one to look at again.** On new players it cut the
  error by 25% for better players and by 26% for rusty ones. It costs steady players 0.0004 per move,
  and those who learn slowly gain 0.0051. On the answers of the 2,000 pupils it changes
  nothing. The bar of a third was a guess, not a measured need.
- **The weights of the vote are not the problem.** Letting them recover helps better players a little and
  rusty ones not at all.
- How often and how much real players change is not known. Records over some weeks can show it.

### What this does not show

None of this shows which model fits people who play sudoku. The simulated players follow rules that we
chose, and the pupils practiced something else. The command `sudoku_ml.player_report` makes the same
comparison on records downloaded from the game. It also puts the parameters learned from those players
next to the hand-picked ones, says whether the game may adopt them, checks the assumed times and pauses,
and counts how many people come back in their second week. No records have been collected
yet.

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
| 30 | 2.2 (2.0 to 2.3) | 12.4 | 2.7 |

One game removes almost half of the error: it already holds about 50 moves. After ten games the
model is within 4 points on average. The other column hardly moves after the first game: about what
the player has never tried, the model learns little more.

The second table shows how far the picks land from the 85% target: the distance, in points, between
the target and the player's true chance with their weakest technique in the puzzle. It covers games
21 to 30, for all players and for each third by ability.

| What the picker knows | All | Weakest third | Middle third | Strongest third |
|---|---|---|---|---|
| Nothing: everyone is average | 12.4 | 23.4 | 5.6 | 7.8 |
| What the game's model reads from the log | 8.0 | 13.6 | 4.3 | 6.0 |
| The same log, and how players are spread | 7.8 | 13.5 | 4.5 | 5.1 |
| The player's true chances | 6.7 | 13.5 | 3.5 | 2.9 |

- **The picker stays near the target.** Even with the player's true chances it would miss by 6.7
  points: puzzles come in steps, and the weakest players find even the easiest ones too hard.
- **A better model would gain little.** A picker that is also told how the simulated players are
  spread, which no real game can know, comes only 0.2 points closer.
- **It rarely tries anything new.** By game 30 the average player has met 2.7 of the ten techniques,
  and 3% ever get a Hard or Expert puzzle. The strongest third succeed 89% of the time instead of
  85%, and 58% of their puzzles are of an easier level than the best pick. A Medium puzzle
  comes close enough to the target, so the model often does not find out that they can do more.

The turns for new techniques are the answer to the last point. The same players with and without
them:

| Rule | Techniques met before game 30 | Ever get Hard or Expert | Success, all games | Points off target, games 21 to 30 |
|---|---|---|---|---|
| Always the closest | 2.7 | 3.4% | 82.0% | 8.0 |
| With the turns | 5.0 | 52.0% | 80.0% | 8.1 |

About 2.6 of the six turns in 30 games find a puzzle that is not too hard. In those games the player
is right 65% of the time with their weakest technique. That is the price for meeting more
techniques; later picks do not get closer to the target.

The list of rare techniques adds little for the average player: they meet 5.0 techniques instead of 4.8
without it. For the strongest third it is 6.8 instead of 6.2, and for players who improve with every
move, 7.6 instead of 6.8. The latter also pay for it: their picks in games 21 to 30 land 12.2 points
off instead of 9.9.

Two other kinds of players show where all this ends. If players improve with every move, the closest
picks are 8.9 points off in games 21 to 30, 12.2 with the turns for new techniques, and 9.5 without a
model. If a player either knows a technique or does not, no puzzle fits an 85% target, and the model
does not help the picks at all: 10.1, 10.9 and 10.1. All of this is about simulated players; how
real ones are spread is not known.

**What the vote changes.** The same players once more, always with the closest pick: with Elo alone,
and with the vote. The table covers all 30 games, in points. Negative differences favor the vote.

| Players | Error, named technique: Elo | Vote | Difference (95% interval) | Off target: Elo | Vote | Difference (95% interval) |
|---|---|---|---|---|---|---|
| Steady | 3.6 | 3.5 | −0.05 (−0.11 to +0.01) | 8.3 | 8.4 | +0.08 (+0.04 to +0.12) |
| Learning | 7.9 | 7.9 | +0.07 (−0.01 to +0.14) | 9.8 | 10.0 | +0.13 (+0.05 to +0.22) |
| Know it or not | 8.3 | 4.6 | −3.65 (−3.78 to −3.53) | 11.7 | 11.1 | −0.61 (−0.69 to −0.53) |

If a player either knows a technique or does not, the vote is wrong by little more than half as much,
and the picks land 0.6 points closer to the target. The other two kinds are built the way Elo sees
players. There the vote can only lose, and the picks land about 0.1 points further off: small, but more
than chance. Which kind real players resemble decides whether the vote is worth it, and that is not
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
puzzle and the draft, then updates the draft once. After each step the digits of all 81 cells are
read from the draft. The rules of sudoku appear nowhere in the network or its loss; it learns from
generated puzzles and their solutions, drawn from a pool of 300,000.

The version in the app is an early one: 421,760 parameters, trained on a CPU for 25 minutes. It was
stopped after 1,250 updates of 128 boards each, so it saw only part of the pool. A puzzle counts as
solved only if all 81 cells are right. Share of 400 unseen puzzles solved, from the same generator
as the training puzzles:

| Training step | After the first answer | After 16 steps |
|---|---|---|
| 250 | 0.0% | 0.0% |
| 500 | 0.0% | 2.8% |
| 750 | 1.0% | 22.8% |
| 1,000 | 5.5% | 44.8% |
| 1,250 | 12.5% | 53.8% |

The gap between the two columns shows that the network learned to correct its own answer. The app
shows this step by step.

The arena in the app compares the network with two solvers that were given the rules: a search that
tries digits and takes wrong ones back, and the technique engine that explains the game's hints.
Puzzles solved out of 100 in each set:

| Puzzles | Search | Techniques | Network |
|---|---|---|---|
| Easy | 100 | 100 | 100 |
| Easy+ | 100 | 100 | 50 |
| Medium | 100 | 100 | 43 |
| Hard | 100 | 100 | 27 |
| Expert | 100 | 100 | 26 |
| Sudoku-Extreme | 100 | 8 | 9 |

A puzzle counts as solved by the network if its answer is right after any of the 16 steps. The game
keeps only puzzles that the technique engine can solve, so that engine's full marks on the game's
own levels are no surprise.

Sudoku-Extreme is a public benchmark of hard puzzles. The arena uses the first 100 puzzles of the
hard test file in its [small version](https://huggingface.co/datasets/sapientinc/sudoku-extreme-1k),
and the early network solves 9 of 100. From the full test set it solves 16% of 300
([`solver-training-mix.json`](../ml/reports/solver-training-mix.json), step 1,250). On the full test
set the paper reports 87.4%, with a larger network and far longer training. A later paper [7]
measured 79.5% for that network's released weights, and more than 99.9% for its own network of
800,000 parameters.

Few of the training puzzles need several advanced moves, so would harder ones teach more? Two runs
continued the same early network, one with the usual puzzles and one in which half of them were made
harder. At step 5,000 the usual puzzles had taught it to solve 83 of 100 Expert puzzles and the
harder ones 72; on 300 of Sudoku-Extreme both reached 30%. The harder puzzles were not ahead at any
measurement after the start. It was one run each, on a small network
([`solver-training-mix.json`](../ml/reports/solver-training-mix.json)).

Search solves every puzzle, in about a millisecond. The point of the network is that it was never
told the rules. The arena also lists the results of language models in [7], which this project did
not measure.

### Does it keep track of the possible digits?

People who solve sudoku note the digits that are still possible in a cell. The network was trained on
puzzles and solutions only and never saw such notes. Does it keep them anyway?

A linear probe answers this. For every cell, the network carries a list of numbers: its draft and its
scratchpad. The probe multiplies each number by a fixed weight and adds them up, once per digit; a
sum above zero means “possible”. All cells and all steps share the same weights, which were fitted on
800 puzzles. A digit counts as possible in an empty cell if no clue in its row, column or box has it.
The probe sees one cell at a time, and that cell is empty in the puzzle, so whatever it finds there
the network has collected from other cells.

The score is how often a possible digit gets a higher reading than an impossible one (the area under
the ROC curve). Guessing gives 0.5. The right answer is left out of the score, so the probe gains
nothing by knowing the solution. On 500 puzzles that neither the network nor the probe had seen:

| What is read | After step 1 | After step 16 |
|---|---|---|
| Inner state | 0.990 | 0.988 |
| Only the scores of its answer | 0.953 | 0.936 |
| No network: how many clues on the board have the digit | 0.727 | – |
| Inner state of an untrained network | 0.504 | – |
| Untrained, one round only, with a probe for every cell | 0.593 | – |
| Inner state, probe fitted to the lists of other puzzles | 0.506 | – |

What the table shows:

1. **The answer is yes.** After the first step, 95.5% of all digits in empty cells are read correctly;
   calling every digit impossible would give 61.1%. The whole list is right in 66% of the cells.
2. **The probe does not do the work.** The same formula finds nothing in an untrained network. An
   untrained network scrambles its input, so the fifth row gives it an easier task, and it still stays
   below plain counting. A probe fitted to the wrong lists reads nothing either.
3. **The state holds more than the answer.** The answer scores already reveal much, because a digit
   that a clue rules out gets a low score. But they say less as the network makes up its mind, while
   the state hardly changes.
4. **Some of the mistakes may be insight.** When the probe leaves out a digit that the clues allow, it
   is more often one that falls away as soon as the singles on the board are filled in: 14.1% of
   those digits are left out, against 3.9% of the others.

Lists of possible digits have been found before in transformers trained on solutions written out move
by move, in their answer scores [9] and with linear probes [10]. This network never saw a single move.
The control with the wrong lists follows the idea of control tasks [11].

The solver page of the app draws these lists on the board, mistakes included.

### Does it use that list?

A list that can be read from the network need not matter to it. So the next experiment changes the
list on purpose and watches the answer. If the network used it the way people use pencil marks, a
digit that is crossed out would lose its chance to be the answer.

In every empty cell one digit is crossed out: its reading drops by the usual distance between a
possible and an impossible digit. This is done again after every update of the state, so the network
never works on with the list it wrote itself. All other readings stay the same, and so do the scores
of the draft answer. The network's chances for the digit are read after four steps. Two controls
change the state by the same amount in the same cells: one lowers the digit's score in the draft and
leaves the list alone, the other goes in a random direction that touches neither. The table shows the
average chance of the changed digit on 500 new puzzles:

| What is changed | A wrong digit that is possible | The right digit |
|---|---|---|
| Nothing | 9.7% | 74.6% |
| The digit is crossed out on the list | 9.7% | 73.9% |
| Neither the list nor the draft, by the same amount | 10.1% | 73.9% |
| The digit's score in the draft, by the same amount | 3.9% | 50.3% |
| The digit is crossed out, and the draft may move along | 6.9% | 62.4% |

What the table shows:

1. **The answer is no, not this list.** Crossing out a digit does no more than a random change. For
   wrong digits the chance moves by less than 0.3 points either way (95% interval).
2. **The change did arrive.** After it, only 1.0% of the wrong digits still read as possible; before,
   89.5% did. And a change of this size is large enough to matter: made to the draft, it takes more
   than half of the chance from a wrong digit and about a third from the right one.
3. **A quicker experiment would have said yes.** The simplest way to lower a reading also lowers the
   digit's score in the draft, by 0.56 on average (last row). The list ends up the same as in the
   second row, so the difference between the two rows comes from the draft.

Writing an impossible digit into the list changes nothing either: its chance stays at 0.2%. But
raising its score in the draft by the same amount does not help it, so this case cannot tell the two
apart.

A likely reason is that the network sees the clues again at every update and does not need a note of
what they rule out. The experiment does not prove that. It has two more limits: the network may use
the possible digits in a form that this probe does not read, and it may work them out and use them
within a single update, where nothing was changed. The result agrees with a study of a larger network
of a related design, where removing what such probes found changed the answers no more than removing
random directions did [8].

### What is hard for it, and does it know?

Two sets of puzzles answer this: the 1,533 puzzles that people were timed on (section 5), and 1,000 new
ones from the generator that made the training puzzles. The network gets 16 steps for each.

**What is hard.** A single is a cell with one possible digit, or the only place for a digit in a row,
column or box. Suppose all singles on the board are filled in at once, which opens new ones, and so on.
The number of such rounds says how long the chain is in which one digit waits for another:

| Rounds of singles | Timed puzzles | Network solves | Median time of people | New puzzles | Network solves |
|---|---|---|---|---|---|
| Up to 6 | 230 | 90.4% | 274 s | 295 | 95.9% |
| 7 or 8 | 553 | 73.2% | 318 s | 61 | 75.4% |
| 9 or 10 | 381 | 60.9% | 372 s | 91 | 36.3% |
| 11 or more | 231 | 51.1% | 442 s | 188 | 36.2% |
| Singles are not enough | 138 | 44.9% | 654 s | 365 | 28.2% |

Long chains are hard for the network and slow for people. Of two timed puzzles, one that the network
solves and one that it fails, the failed one needs more rounds 68% of the time (guessing gives 50%).
The number of empty cells manages 56%. On the new puzzles that number does as well as the rounds (81%
for both), because about half of them keep extra clues, which makes them easier.

Still, the network and people do not struggle with the same puzzles. It solves 79% of the quarter that
people were quickest on and 55% of the slowest quarter. But of the 508 puzzles it fails, 220 are among
the 508 slowest for people; 168 would be there by chance.

**Does it know?** In every empty cell the network gives each digit a chance. The highest one is its
confidence in its answer. A network that knows itself is right as often as it says:

| Empty cells | Timed: says | Timed: is right | New: says | New: is right |
|---|---|---|---|---|
| After the first step | 70.9% | 71.9% | 71.6% | 70.0% |
| After 16 steps | 90.1% | 90.3% | 87.9% | 82.2% |
| After 16 steps, boards it solves | 93.2% | 100.0% | 94.1% | 100.0% |
| After 16 steps, boards it gets wrong | 83.8% | 70.9% | 81.7% | 64.5% |

1. **It knows which boards are wrong.** Of a wrong and a solved board, the wrong one has the less
   confident weakest cell 99.4% of the time on the timed puzzles and 99.7% on the new ones. No board
   with a confidence above 80% in every cell was wrong, but only 26% and 32% of the boards are that sure.
2. **It knows less well where the mistake is.** On a wrong board, a right cell gets more confidence than
   a wrong one 77% of the time on the timed puzzles and 74% on the new ones.
3. **It is too sure when it is wrong.** The good match in the second row for the timed puzzles is an
   average of two errors: too little confidence on the boards it solves, too much on the others.

The app does not need any of this to catch a mistake. A puzzle has one solution, so a check of the
rules finds every wrong board.

### Is the same hard for people?

The section above asked the network each puzzle once. That says little about one puzzle, because the
network may solve it and fail on the same puzzle with its digits renamed (see “another version” below).
So here it gets each of the 1,533 timed puzzles in eight versions. The share it fails on is how hard
the puzzle is for the network. Four versions and the other four put the puzzles in a similar order,
with a rank correlation of 0.48; so all eight are a usable measure, but a rough one.

**The same puzzles, for one shared reason.** The network's difficulty and the time people need have a
rank correlation of 0.34 (95% interval 0.30 to 0.38). Asked once, the network gives only 0.19. The rounds
of singles explain this link: among puzzles with the same number of rounds, 0.03 is left (−0.02 to
0.09). The network still finds some of those puzzles harder than others, and not by chance, since its two
halves of four versions agree there too (0.31). But they are not the ones that are slow for people.

The next table shows what goes with difficulty for each of them, on the 1,478 puzzles that the engine
can solve. The last two columns compare only puzzles with the same number of rounds:

| What is counted | Network | People | Network, same rounds | People, same rounds |
|---|---|---|---|---|
| Rounds of singles | 0.54 | 0.54 | – | – |
| Few places offer a next digit | 0.42 | 0.61 | 0.06 | 0.39 |
| Line singles | 0.29 | 0.50 | 0.05 | 0.34 |
| Naked singles | 0.20 | 0.37 | −0.01 | 0.15 |
| Advanced moves | 0.18 | 0.25 | 0.03 | 0.03 |
| Empty cells | 0.21 | 0.22 | 0.08 | 0.11 |

People also mind what the network hardly notices: how few places they can go on from, and which kind of
single comes next. A likely reason is that people have to search the board for the next digit, while
the network looks at all cells at once.

**The kind of single.** The estimated time of people comes from section 5. For the network, only singles
that are open on the untouched board count, and only its first answer:

| Kind of single | People, seconds per digit | Network, right after the first step |
|---|---|---|
| Box single | 6 | 99.2% |
| Line single | 24 | 97.5% |
| Naked single | 107 | 99.1% |
| No single yet | – | 66.7% |

What takes people longest is no harder for the network than what they see at a glance.

**Is it really the rounds?** Puzzles with many rounds may differ from others in more than that. So the
number of rounds was changed on purpose. 400 new puzzles with at least nine rounds each got one more
clue, in two ways: one clue saves at least three rounds, the other saves none. Both stand in cells whose
turn comes in the same round, and leave the same number of possible digits on the board, give or take one.
Each board was shown in four versions:

| Clue added | Rounds, on average | Network solves |
|---|---|---|
| None | 12.3 | 36.9% |
| One that saves no round | 12.3 | 44.2% |
| One that saves rounds | 8.2 | 61.5% |

Both clues give away one digit, but the one that shortens the chain helps more, by 17.2 points (95%
interval 14.7 to 20.1). So long chains do not just come along with failure; they cause a part of it.

Three limits. The times of people are averages over 10 to 43 players and have errors of their own, which
makes every correlation with them smaller. The rounds were chosen as a measure after looking at these
timed puzzles; the experiment with the clues used new ones. And nobody has tried the added clues on
people.

### Does it help to show it the same puzzle in another version?

Rename the digits of a sudoku, reorder its rows and columns within the rules, or swap rows with
columns: the puzzle looks different, but its solution is the old one, rewritten the same way. To the
network it is a new puzzle. So a puzzle it fails on can be asked again in another version, and an
answer is kept only if it obeys the rules. That can be checked without knowing the solution, and
since each of these puzzles has only one solution, an answer that passes is the right one.

More attempts also cost more computing, and that alone could help. So three ways to spend 128 steps
are compared. All begin with the usual 16 steps on the original puzzle. Then the network keeps
thinking about it, or starts over on it every 16 steps from a random draft answer, or starts over
every 16 steps on a new random version. Puzzles solved out of 100 in each set of the arena:

| Puzzles | First 16 steps | 128 steps: keeps thinking | 128 steps: new drafts | 128 steps: new versions |
|---|---|---|---|---|
| Easy | 100 | 100 | 100 | 100 |
| Easy+ | 50 | 51 | 59 | 100 |
| Medium | 43 | 43 | 60 | 93 |
| Hard | 27 | 28 | 35 | 94 |
| Expert | 26 | 27 | 43 | 94 |
| Sudoku-Extreme | 9 | 9 | 15 | 30 |

What the table shows:

1. **The versions help, not the extra computing.** They are ahead of both other ways on every set but
   Easy. Their smallest lead, over new drafts on Sudoku-Extreme, is 15 puzzles (95% interval 7 to 24).
2. **The network settles on a wrong answer, and each version has its own.** If the first 16 steps end in
   a wrong answer, the network still gives exactly that answer 81% of the time when it is asked again
   after 16 to 112 more steps. From a new draft it comes back to it 65% of the time, from another
   version 0.0%.
3. **A version is not easier, only another chance.** One version of a Medium puzzle is solved 42% of the
   time. Two versions of the same Medium puzzle end in different answers 79% of the time; on Easy it
   is 4%, on Sudoku-Extreme 96%. Solved in all eight versions: 1 of the 100 Medium puzzles; in
   none: 7.
4. **Agreement is a sign of being right.** Two wrong answers to the same puzzle are the same in only
   0.2% of the pairs. So the rules are not needed to choose: the answer that most versions share is
   right for 80 Medium, 77 Hard, 68 Expert and 20 Sudoku-Extreme puzzles.

The network alone did not do this. Someone who knows sudoku has to say which changes keep a puzzle the
same, and checking the answers uses the rules themselves. In a larger network of a related design,
nine renamed copies and a majority vote raised the share of Sudoku-Extreme solved from 55.0% to 73.2%
[12]. In a network of the kind used here, but larger and trained for much longer, new drafts recovered
most failures on Sudoku-Extreme, and so did thinking on [13]. In this early network they recover few,
so the picture may change with more training. The app still shows the network each puzzle once.

### Does it gain by thinking again and again?

The network repeats itself in two ways. Inside a step it goes over its scratchpad and its draft in
rounds, eight passes through the same small network in all. And it takes up to 16 steps, each starting
from the draft that the last one left. To see what each kind brings, the network of the app was
trained again without the rounds, without the steps, and without both. The number of weights stays the
same; only how often they are used changes.

A network that repeats less learns faster per update. So every design got the same training time, not
the same number of updates: the time that 1,250 updates of the full design take. Measured on the
machines that did the training, the times are equal to within half a percent. Each design was trained
three times, with other starting weights and other training puzzles. Share of 2,000 new puzzles solved,
as the mean of the three with the lowest and the highest:

| Design | Passes per puzzle | Updates | All puzzles | Singles are enough | Singles are not enough |
|---|---|---|---|---|---|
| Steps and rounds, as in the app | 128 | 1,250 | 51.6% (45.4 to 56.4) | 67.5% | 23.3% |
| Steps only | 32 | 3,300 | 60.7% (51.0 to 67.0) | 77.2% | 31.1% |
| Rounds only | 8 | 1,250 | 27.2% (25.1 to 28.5) | 42.2% | 0.3% |
| Neither: a single pass | 2 | 3,300 | 12.5% (11.8 to 12.8) | 19.5% | 0.0% |

What the table shows:

1. **The steps do most of the work.** Without them the network solves about half as many puzzles, and
   almost none of the 716 where filling in singles is not enough.
2. **The rounds inside a step do not pay for their time here.** Per update they help: after 1,250
   updates, the full design solves 52% of the 400 test puzzles and the one with steps only 35%. But
   its updates take 2.6 times as long. In equal time the design without rounds came out ahead from
   each of the three starts, by 6 to 14 points. Three starts are too few to be sure of that lead. Only
   a network that takes a single step clearly gains from the rounds.
3. **Going on does not help by itself.** The networks trained for one step were also asked for 16. The
   single pass fell from 12.5% to 0.0%. With rounds, one of the three networks rose to 41%, and
   another fell to 22%.
4. **The network in the app is an ordinary one.** Three more trainings of its design solve 45%, 58% and
   52% of the 400 test puzzles; the one in the app solves 54%. So a gap of ten points between two
   single trainings says little.

A longer training did not change the second point. In the time of 5,000 updates of the full design, four
times as long, both designs came out about level: with rounds the network solves 83 of 100 Expert
puzzles, without them 78; on 300 puzzles of Sudoku-Extreme it is 30% and 31%. This is one training
each, and the two did not follow the same schedule
([`solver-rounds-longer.json`](../ml/reports/solver-rounds-longer.json)).

These are small networks after a few hours of training at most, and far more training may still change
that point. In the paper [6], more repetition inside a step raised the share of Sudoku-Extreme solved
from 63.2% to 87.4%, in a larger network trained for much longer, and without holding the time equal.
That the steps matter most was also found for a related network on puzzles of another kind [14]. Not
tested: a network that spends as much computing in one pass, with more layers instead of repetition.
The app keeps the full design.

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
  players and from pupils who answered maths questions. Only the difficulty rating has been compared
  with people who solved sudokus.
- The pupils differ from players in more than the subject. Only those with more than 200 answers are in
  the data, and two questions about the same skill can be much further apart than two hidden singles.
- The simulated players always place the easiest next digit, play every level equally often and
  never give up. People choose their levels, and hard moves may be more or less common for them.
- The number of people needed was worked out on players who follow one model exactly. Real people
  will differ less clearly from one model to the next, and then more of them are needed.
- The vote's starting weights were chosen by hand. On other simulated players, starting weights closer
  to equal gained a little more where Elo is wrong and lost a little more where it is right.
- The game is slow to follow a player who changes after many games (section 4). No remedy tried so far
  passed the rule for adopting one.
- “The hardest technique the cell requires” is the engine's view. A player may have found another way.
- A player who gives up without asking for a hint leaves no trace of the cell that stopped them, so
  the models may think too well of them.
- The solver in the app was trained once. How many puzzles its design solves was measured on three more
  trainings (section 7), but what it keeps track of, and whether it uses that, only on that one network, and only on puzzles from the generator it was trained on. What is
  hard for it, how that compares with people, and how much it gains from other versions of a puzzle
  were measured on that network too, the last two with one random draw of versions.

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
cd ../web
npm run measure-loop
```

The twelve trainings with parts removed take about half an hour each on four cores, one after the
other. The first command below does one of them; the last makes
[`solver-ablation.json`](../ml/reports/solver-ablation.json) from all twelve.

```bash
cd ml
uv run python -m sudoku_ml.solver.ablation train "steps only" 1 out/steps-only-1
uv run python -m sudoku_ml.solver.ablation report out
```

The `human_times`, `solver.difficulty`, `solver.versions` and `measure-loop` commands need the web dependencies
(`cd web && npm ci`), because they use the game's own engine. The `solver.probe` command writes
[`solver-probe.json`](../ml/reports/solver-probe.json), `solver.intervene` writes
[`solver-intervention.json`](../ml/reports/solver-intervention.json), `solver.confidence` writes
[`solver-confidence.json`](../ml/reports/solver-confidence.json), `solver.difficulty` writes
[`solver-difficulty.json`](../ml/reports/solver-difficulty.json), and `solver.versions` writes
[`solver-versions.json`](../ml/reports/solver-versions.json). The training log of the solver is
[`solver-early.json`](../ml/reports/solver-early.json); the
[solver's README](../ml/src/sudoku_ml/solver/README.md) explains how to train it. Each comparison
report is stamped with the version of the tool, its settings and a checksum of the source.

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
