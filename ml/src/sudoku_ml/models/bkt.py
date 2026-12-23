"""BKT (Bayesian Knowledge Tracing): a hidden Markov model with two hidden states.

The player either knows a technique or does not; we cannot see which, only the outcomes.
Each technique has four parameters:
    known  : chance of knowing the technique from the start
    learn  : chance that someone who does not know it learns it after one attempt
    slip   : chance that someone who knows it still gets it wrong
    guess  : chance that someone who does not know it still gets it right
A known technique is never forgotten (the standard BKT assumption).
"""

import math
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass

from sudoku_ml.data import Attempt, History, Question

SMALLEST = 0.001
# If slip and guess exceed 0.5, the "knows" and "does not know" states swap meaning.
LARGEST_ERROR = 0.5


@dataclass(frozen=True)
class SkillParameters:
    known: float = 0.4
    learn: float = 0.1
    slip: float = 0.1
    guess: float = 0.3

    def success_probability(self, known: float) -> float:
        """Chance of success for a player who knows the technique with probability `known`."""
        return known * (1 - self.slip) + (1 - known) * self.guess

    def after_outcome(self, known: float, success: bool) -> float:
        """Bayes' rule: chance that they knew the technique in this attempt, given the outcome."""
        if success:
            knew, did_not = known * (1 - self.slip), (1 - known) * self.guess
        else:
            knew, did_not = known * self.slip, (1 - known) * (1 - self.guess)
        # Dividing by the sum itself keeps the result from rounding to more than 1. With
        # 1 - success_probability(known) it could, and every further failure would add to that.
        return knew / (knew + did_not)

    def after_practice(self, known: float) -> float:
        """After the attempt, a player who did not know it may have learned it (`learn`)."""
        return known + (1 - known) * self.learn


class BayesianKnowledgeTracing:
    name = "Hidden Markov (BKT)"

    def __init__(self, max_iterations: int = 100, tolerance: float = 1e-5) -> None:
        self.max_iterations = max_iterations
        # Learning stops when the log-likelihood per attempt improves by less than this.
        self.tolerance = tolerance
        self.overall = SkillParameters()
        self.skills: dict[str, SkillParameters] = {}

    def fit(self, histories: Sequence[History]) -> None:
        by_technique: defaultdict[str, list[list[bool]]] = defaultdict(list)
        for history in histories:
            of_player: defaultdict[str, list[bool]] = defaultdict(list)
            for attempt in history.attempts:
                of_player[attempt.question.technique].append(attempt.success)
            for technique, outcomes in of_player.items():
                by_technique[technique].append(outcomes)

        everything = [outcomes for group in by_technique.values() for outcomes in group]
        self.overall = self.fit_skill(everything)
        self.skills = {t: self.fit_skill(group) for t, group in by_technique.items()}

    def fit_skill(self, sequences: Sequence[Sequence[bool]]) -> SkillParameters:
        """Finds the parameters with EM (Baum-Welch): estimate the hidden state, count, repeat."""
        parameters = SkillParameters()
        attempts = sum(len(outcomes) for outcomes in sequences)
        if attempts == 0:
            return parameters
        previous_score = -math.inf
        for _ in range(self.max_iterations):
            improved, score = em_step(parameters, sequences)
            if (score - previous_score) / attempts < self.tolerance:
                break
            parameters, previous_score = improved, score
        return parameters

    def start_player(self) -> "KnowledgeTracker":
        return KnowledgeTracker(self)


class KnowledgeTracker:
    def __init__(self, model: BayesianKnowledgeTracing) -> None:
        self.model = model
        self.known: dict[str, float] = {}

    def predict(self, question: Question) -> float:
        skill = self.model.skills.get(question.technique, self.model.overall)
        return skill.success_probability(self.known.get(question.technique, skill.known))

    def observe(self, attempt: Attempt) -> None:
        technique = attempt.question.technique
        skill = self.model.skills.get(technique, self.model.overall)
        known = skill.after_outcome(self.known.get(technique, skill.known), attempt.success)
        self.known[technique] = skill.after_practice(known)


def em_step(
    skill: SkillParameters, sequences: Sequence[Sequence[bool]]
) -> tuple[SkillParameters, float]:
    """One EM step. Returns the new parameters and the log-likelihood of the OLD ones."""
    score = 0.0
    players = known_at_start = 0.0
    could_learn = learned = 0.0
    known_attempts = slips = 0.0
    unknown_attempts = guesses = 0.0

    for outcomes in sequences:
        # E step: chance of knowing the technique at each attempt, given the whole sequence.
        known_now, learned_now, sequence_score = smooth(skill, outcomes)
        score += sequence_score
        if known_now:
            players += 1
            known_at_start += known_now[0]
        for known, success in zip(known_now, outcomes, strict=True):
            known_attempts += known
            unknown_attempts += 1 - known
            slips += known * (not success)
            guesses += (1 - known) * success
        # No data can show whether they learned it after the last attempt.
        could_learn += sum(1 - known for known in known_now[:-1])
        learned += sum(learned_now)

    # M step: ratios of expected counts. Clipping gives the exact optimum under the limits.
    return (
        SkillParameters(
            known=ratio(known_at_start, players, skill.known, 1 - SMALLEST),
            learn=ratio(learned, could_learn, skill.learn, 1 - SMALLEST),
            slip=ratio(slips, known_attempts, skill.slip, LARGEST_ERROR),
            guess=ratio(guesses, unknown_attempts, skill.guess, LARGEST_ERROR),
        ),
        score,
    )


def smooth(
    skill: SkillParameters, outcomes: Sequence[bool]
) -> tuple[list[float], list[float], float]:
    """The forward-backward algorithm.

    Returns the chance of knowing the technique at each attempt, the chance of having learned
    it right after each attempt (except the last), and the log-likelihood of the sequence.
    """
    # Forward pass: only the outcomes so far.
    filtered: list[float] = []
    score = 0.0
    known = skill.known
    for success in outcomes:
        chance = skill.success_probability(known)
        score += math.log(chance if success else 1 - chance)
        filtered.append(skill.after_outcome(known, success))
        known = skill.after_practice(filtered[-1])

    # Backward pass: carry what later attempts tell back in time.
    smoothed = filtered[-1:]
    learned: list[float] = []
    for now in reversed(filtered[:-1]):
        known_next = smoothed[-1]
        # If they know it at the next attempt: did they know it now, or learn it in between?
        just_learned = known_next * (1 - now) * skill.learn / skill.after_practice(now)
        learned.append(just_learned)
        smoothed.append(known_next - just_learned)
    return smoothed[::-1], learned[::-1], score


def ratio(part: float, whole: float, fallback: float, largest: float) -> float:
    if whole <= 0:
        return fallback
    return min(max(part / whole, SMALLEST), largest)
