# Question policy dataset

`synthetic_question_sessions.csv` contains 10,000 simulated browsing sessions with a possible tradeoff between a cheaper plan and a plan offering more data. The simulator records opens, reading time, comparisons, revisits, and relative differences in price and data. A simulated user's preferences and the cost of interruption determine the target action: wait, ask about saving, or ask about data. The classifier receives only the simulated browsing and plan features.

The training and test partitions are generated independently with seeds 42 and 43. The reported accuracy measures agreement with the simulator on its held-out partition. Measuring usefulness for actual visitors requires observed answers, skips, and their eventual choices.

Reproduce the dataset and browser model with Python, NumPy, and XGBoost 3.4.1 from the repository root.

```sh
python training/train_question_policy.py --dataset training/data/synthetic_question_sessions.csv --output src/data/question-policy.json
```
