# XES3G5M: answers of real pupils to maths questions

About 5.5 million answers of 18,066 third-graders on an online maths platform in China. The player
models are tested on them because no records of people playing the game exist yet. **Maths is not
sudoku**, so the results say nothing certain about the game.

The data itself is not in this repository. To fetch it (373 MB; 181 MB stay on disk):

```bash
cd ml
uv run python data/xes3g5m/download.py
```

- Source: https://github.com/ai4ed/XES3G5M, which links to the archive. The script checks its SHA-256
  before it unpacks anything.
- License: MIT, stated in the source repository and in the paper.
- Paper: Z. Liu et al., "XES3G5M: A Knowledge Tracing Benchmark Dataset with Auxiliary Information",
  NeurIPS 2023 Datasets and Benchmarks.

Three files of the archive are used:

| File | What is read from it |
|---|---|
| `train_valid_sequences_quelevel.csv`, `test_quelevel.csv` | One row per pupil and stretch of up to 200 answers: `uid`, `questions`, `concepts` (the skills of each question), `responses` (1 = right). `-1` fills up short rows |
| `questions.json` | `kc_routes`: the place of each question in the tree of skills |

What to know before using it:

- Only pupils with more than 200 answers are in it, so there are no beginners who gave up early.
- The archive also has files with one row per skill of a question. They repeat the same answer for
  each skill, so a model would see the answer before it predicts it. They are not used.
- About 4% of the answers are to a question the pupil had answered before. Only the first counts.
- The pupils are numbers. There are no names, ages or schools.
