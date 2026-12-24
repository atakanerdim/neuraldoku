# Technical report: the details of sections 4 and 7

The [technical report](technical-report.md) answers each question of these two sections briefly. This is
the full text, under the same headings. Other sections, and the sources in square brackets, are in the
report. The tables come from the files in [`ml/reports`](../ml/reports), and the same test
([`test_docs.py`](../ml/tests/test_docs.py)) checks them.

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
  at most 3 of 100 trials with twelve people and 7 with six, for any kind of player. The limit set before
  the run was 5 of 100. After the run, the limit for six people was raised to 10.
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
- **The vote's lead over Elo is small and depends on how answers are counted.** It is 0.0020 per answer by
  area and 0.0004 by skill, both more than chance. But 71% of the answers have the same recorded start time
  as a neighbouring one, so nobody knows their order, or whether the pupil saw a result in between. If all
  answers with one time are predicted before any of them is seen, the lead by area is gone, +0.0001
  (−0.0001 to +0.0002), and by skill 0.0003 is left. There the models were also trained that way. If only
  the predictions change, 0.0006 is left by area and nothing by skill. The network stays clearly first. The
  results with equal times taken together are in [`equal-times.json`](../ml/reports/equal-times.json);
  the code that made them is not in the repository. In sudoku this doubt does not arise, because every
  move is seen before the next one. The plain average is worse than Elo alone both times,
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
  they are mostly not a run of hard questions. (With equal times taken together, as in the next point,
  it is 0.0017 instead of 0.0021.)
- **How large the parts are depends on how answers with the same start time are counted.** In the table
  each answer is seen before the next. If all answers with one time are predicted before any of them is
  seen, the last few answers and the counts bring 18% of the lead instead of 36%, and the order of the
  exercises 44% instead of 27%. The lead itself shrinks from 0.0179 to 0.0114.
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
- **How much ten pupils give depends on who they are.** The intervals in the table cover the pupils who
  are predicted, not the choice of the ten. With 20 other draws of ten, tried on 400 pupils, the gain was
  between 0.0026 and 0.0123.
- **With equal times taken together the formula gains less**: 0.0039 instead of 0.0100 with all pupils to
  learn from. With ten, it then beat Elo in 16 of the 20 draws.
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

Elo's steps shrink with every move, and at the time of this study they never stopped shrinking. That suits a player who stays the same. But
people get better, or come back rusty. So simulated players played 80 games and changed at once in all
techniques after 2,000 moves, about 40 games, by as much as players typically differ from each other.

**The game followed such a change slowly.** The vote was measured with the parameters the game starts from.
When a player got better, it was 11.5 points off on advanced moves in the next 1,000 moves, up from
7.4 before, and still 7.4 in the 1,000 after that. With the smallest step that the game now has, it is 8.6 points off
in the first 1,000.

Several remedies were tried. Elo's steps can stop shrinking at a *smallest step*. Its count of moves,
which shrinks the steps, can *fade*. The weights of the vote can *recover* toward their start. The short
formula can join as a fourth member. Or Elo *notices* when the surprises of the last 100 or 300 moves
lean one way by more than 3 or 4 standard deviations, and then takes larger steps again. Each was
compared with the vote the game had then, first by its error in the 1,000 moves after the change:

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

- **No remedy passes.** The remedies that cut the error by a third are too
  restless about players who do not change. That is a real trade-off: the same surprise can be a
  change or bad luck.
- **A smallest step of 0.02 comes close.** On new players it cut the error by 25% for better players and
  by 26% for rusty ones. It costs steady players 0.0004 per move,
  and those who learn slowly gain 0.0051. On the answers of the 2,000 pupils it changes
  nothing. The bar of a third was a guess, not a measured need.
- **In the game's own loop the same step does harm.** The last part of the rule: for no kind of player may
  the picks land clearly further from the target, by more than half a point. For players who improve little
  by little they land 1.1 points further. The change in games 21 to 30, in points:

  | Players | Off target, change (95% interval) | Error, named technique, change (95% interval) |
  |---|---|---|
  | Steady | +0.01 (−0.05 to +0.07) | +0.39 (+0.31 to +0.47) |
  | Learning | +1.08 (+0.84 to +1.32) | +1.29 (+1.07 to +1.50) |
  | Know it or not | +0.04 (−0.01 to +0.09) | +0.04 (−0.04 to +0.12) |

  Players who learn get better only at what they practice, and that is mostly easy moves. Every
  success there also raises the ability that all techniques share. With steps that stop shrinking, it
  goes on rising, and the model expects too much of them with rare techniques. After a change in all
  techniques at once, the same effect is what helps. So the remedy suits one kind of change and not the other.
- **The game uses the smallest step of 0.02 all the same**, since December 2026. That is a choice made with
  both results known, in favor of noticing a sudden change, and not a passed test.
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

## 7. The solver network

The solver is a simplified version of the Tiny Recursive Model [6]. It carries a draft answer and a
scratchpad. In every step a small network updates the scratchpad several times while looking at the
puzzle and the draft, then updates the draft once. After each step the digits of all 81 cells are
read from the draft. The rules of sudoku appear nowhere in the network or its loss; it learns from
generated puzzles and their solutions, drawn from a pool of 300,000 for the first network and
1,000,000 for the trained one.

The first network has 421,760 parameters and trained on a CPU for 25 minutes. It was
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

The trained network has 1,210,624 parameters. It carries twice as many numbers per cell and takes more
rounds inside a step (3 × 6 instead of 2 × 3). It trained for 11 hours on one Tesla T4, with 768 boards per
update, and was stopped after 27,652 of 60,000 planned updates, while its learning rate was still high.
Share of 2,000 unseen puzzles solved, from the same generator ([`solver-trained.json`](../ml/reports/solver-trained.json)):

| Training step | After the first answer | After 16 steps |
|---|---|---|
| 2,000 | 38.9% | 65.0% |
| 4,000 | 83.5% | 99.1% |
| 6,000 | 87.6% | 100.0% |
| 10,000 | 91.3% | 100.0% |
| 14,000 | 92.4% | 100.0% |
| 20,000 | 93.2% | 100.0% |
| 27,652 | 91.5% | 100.0% |

From step 6,000 to 12,000 one puzzle was still wrong, and from 14,000 on none, so only harder puzzles can
tell whether more training helps.

The arena in the app compares the trained network with two solvers that were given the rules: a search that
tries digits and takes wrong ones back, and the technique engine that explains the game's hints.
Puzzles solved out of 100 in each set:

| Puzzles | Search | Techniques | Trained network | First network |
|---|---|---|---|---|
| Easy | 100 | 100 | 100 | 100 |
| Easy+ | 100 | 100 | 100 | 50 |
| Medium | 100 | 100 | 100 | 43 |
| Hard | 100 | 100 | 100 | 27 |
| Expert | 100 | 100 | 100 | 26 |
| Sudoku-Extreme | 100 | 8 | 80 | 9 |

A puzzle counts as solved by a network if its answer is right after any of the 16 steps. The game
keeps only puzzles that the technique engine can solve, so that engine's full marks on the game's
own levels are no surprise.

Sudoku-Extreme is a public benchmark of hard puzzles. The arena uses the first 100 puzzles of the hard
test file in its [small version](https://huggingface.co/datasets/sapientinc/sudoku-extreme-1k), and the
trained network solves 80 of 100, the first 9. From the full test set the trained network solves 84% of
300 ([`solver-trained-extreme.json`](../ml/reports/solver-trained-extreme.json)) and the first 16%
([`solver-training-mix.json`](../ml/reports/solver-training-mix.json), step 1,250). The trained network's
first answer is right for 34% of the 300; the rest comes from the later steps. On the hardest puzzles
tiny rounding differences matter: of the arena's 100, PyTorch solves 82 with the same weights and ONNX
Runtime outside the browser 79, and those two disagree on 13 puzzles. So read the 80 as “about 80”. On
the full test set the paper reports 87.4%, with a larger network and far longer training. A later paper
[7] measured 79.5% for that network's released weights, and more than 99.9% for its own network of
800,000 parameters.

Few of the training puzzles need several advanced moves, so would harder ones teach more? Two runs
continued the first network, one with the usual puzzles and one in which half of them were made
harder. At step 5,000 the usual puzzles had taught it to solve 83 of 100 Expert puzzles and the
harder ones 72; on 300 of Sudoku-Extreme both reached 30%. The harder puzzles were not ahead at any
measurement after the start. It was one run each, on a small network
([`solver-training-mix.json`](../ml/reports/solver-training-mix.json)).

Search solves every puzzle, in about a millisecond. The point of the network is that it was never
told the rules. The arena also lists the results of language models in [7], which this project did
not measure.

In the questions that follow, “the network” is the first one, unless the trained one is named.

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
5. **The trained network keeps better notes.** Measured in the same way, its inner state scores 0.991
   after step 1 and 0.999 after step 16
   ([`solver-probe-trained.json`](../ml/reports/solver-probe-trained.json)).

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
   wrong digits the chance moves by less than 0.3 points either way (95% interval). In a second run on 500
   other puzzles, with separate code that is not in the repository, it rose by 0.4 points (0.2 to 0.6), so
   there, too, crossing out did not lower it.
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

**The trained network.** On new puzzles this experiment says little about it: after four steps it is
almost always 100% sure, so there is hardly any chance left to move. So it was tested on the 100 puzzles
from Sudoku-Extreme that the arena uses, 51% of which it solves within four steps. To get more out of so
few puzzles, the experiment ran five times, each time with other digits crossed out:

| What is changed in the trained network | A wrong digit that is possible | The right digit |
|---|---|---|
| Nothing | 11.2% | 69.5% |
| The digit is crossed out on the list | 10.3% | 68.0% |
| Neither the list nor the draft, by the same amount | 11.4% | 69.0% |
| The digit's score in the draft, by the same amount | 8.8% | 58.9% |
| The digit is crossed out, and the draft may move along | 8.0% | 57.5% |

The pattern is the same: only the changes that reach the draft have a clear effect. But the answer is less
firm. Crossing out a wrong digit moves its chance by −0.8 points, with a 95% interval from −2.4 to +0.7. That
includes no effect, and also one as large as the draft's (−2.4 points).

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

**The trained network** solves all 1,533 timed puzzles and all 1,000 new ones, so they no longer show what is
hard for it. The 100 puzzles from Sudoku-Extreme that the arena uses do:

| Sudoku-Extreme, after 16 steps | First network | Trained network |
|---|---|---|
| Boards solved | 9 of 100 | 79 of 100 |
| All empty cells: says | 79.4% | 90.2% |
| All empty cells: is right | 47.7% | 86.8% |
| Boards it gets wrong: says | 78.1% | 54.0% |
| Boards it gets wrong: is right | 42.7% | 38.4% |
| The less confident weakest cell is on the wrong board | 95.5% | 100.0% |
| A right cell gets more confidence than a wrong one on the same board | 65.2% | 64.7% |

1. **It knows when it has failed.** On each of the 79 boards it solves, every cell is above 90%. On each of
   the 21 it gets wrong, at least one cell is below 50%. With only 21 such boards, up to 13% of its
   failures could still look sure without one showing up here (95% bound).
2. **It is much less sure of its wrong boards than the first network**, but still surer than it should be.
3. **Where the mistake is, it knows no better.** A larger network and more training did not help with
   that.
4. **What makes a puzzle hard for it is less clear.** For 95 of the 100 puzzles singles are not enough, so
   the length of the chain cannot tell them apart. The more digits are possible per empty cell, the harder:
   of a failed and a solved puzzle, the failed one has more of them 77% of the time (95% interval 65% to 88%).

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

The versions and the new drafts are drawn at random, and this table shows a single draw. So both were drawn
ten more times, for the same puzzles and with the same number of steps:

| Puzzles | New drafts, mean | Lowest to highest | New versions, mean | Lowest to highest |
|---|---|---|---|---|
| Easy | 100.0 | 100 | 100.0 | 100 |
| Easy+ | 60.5 | 59 to 63 | 97.5 | 96 to 99 |
| Medium | 60.1 | 57 to 63 | 95.2 | 93 to 99 |
| Hard | 37.2 | 35 to 39 | 93.4 | 91 to 96 |
| Expert | 43.9 | 42 to 47 | 86.6 | 83 to 91 |
| Sudoku-Extreme | 15.4 | 14 to 16 | 29.4 | 27 to 34 |

On Expert puzzles the 94 of the first table was a lucky draw: ten others solved 83 to 91, 86.6 on
average. The points below are about the first table unless they say otherwise.

What the tables show:

1. **The versions help, not the extra computing.** They are ahead of both other ways on every set but
   Easy. Their smallest lead, over new drafts on Sudoku-Extreme, is 15 puzzles (95% interval 7 to 24).
   In the ten other draws, too, the worst draw of versions beat the best draw of new drafts on each of
   those sets.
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
most failures on Sudoku-Extreme, and so did thinking on [13]. In the first network they recover few.

**With more training that changes.** The trained network was measured in the same way, with ten draws. It
solves every puzzle of the game's levels in its first 16 steps, so only Sudoku-Extreme is left to
improve. There it solves 79 of 100 at first (the arena counts 80, see above). With up to seven new drafts
it solves 94.9 on average (94 to 96), with up to seven new versions 95.7 (94 to 98). A wrong answer is
then mostly bad luck with the draft that it started from, and nobody has to say which changes keep a
puzzle the same; the rules are still used to check the answers. Thinking on was not measured for this
network ([`solver-version-draws-trained.json`](../ml/reports/solver-version-draws-trained.json)). The
arena gives the network one try per puzzle; on the solver page a visitor can ask for more, each from a
new draft.

### Does it gain by thinking again and again?

The network repeats itself in two ways. Inside a step it goes over its scratchpad and its draft in
rounds, eight passes through the same small network in all. And it takes up to 16 steps, each starting
from the draft that the last one left. To see what each kind brings, the first network was
trained again without the rounds, without the steps, and without both. The number of weights stays the
same; only how often they are used changes.

A network that repeats less learns faster per update. So every design got the same training time, not
the same number of updates: the time that 1,250 updates of the full design take. Measured on the
machines that did the training, the times are equal to within half a percent. Each design was trained
three times, with other starting weights and other training puzzles. Share of 2,000 new puzzles solved,
as the mean of the three with the lowest and the highest:

| Design | Passes per puzzle | Updates | All puzzles | Singles are enough | Singles are not enough |
|---|---|---|---|---|---|
| Steps and rounds, the full design | 128 | 1,250 | 51.6% (45.4 to 56.4) | 67.5% | 23.3% |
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
4. **The first network is an ordinary one.** Three more trainings of its design solve 45%, 58% and
   52% of the 400 test puzzles; the first network solves 54%. So a gap of ten points between two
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
Both networks in the app have the full design.
