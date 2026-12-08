"""Train the mobile-plan ranker on the Ogbo et al. choice experiment."""

import argparse
from collections import defaultdict
import csv
import json
from pathlib import Path
import random

import numpy as np
from xgboost import XGBRanker


DATA_TIERS = {
    "None": 0,
    "FastLowOTT": 1,
    "SlowLowAll": 1,
    "ModModOTT": 2,
    "SlowModAll": 2,
    "ModHighAll": 3,
    "SlowHighAll": 3,
}
CALL_TIERS = {"0": 0, "300": 1, "500": 2, "unlimited": 3}
FEATURE_NAMES = ["priceRatio", "dataTier", "callTier", "optOut"]
UNAVAILABLE = [0, 0, 0, 1]
SEED = 42


def load_choices(path):
    groups = defaultdict(list)
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            groups[row["id"], int(row["task"])].append(row)

    choices = []
    fixed_tasks = 0
    for (person, task), rows in sorted(groups.items()):
        rows.sort(key=lambda row: row["profile"])
        if [row["profile"] for row in rows] != ["1", "2"]:
            raise ValueError(f"Expected two distinct profiles in task {task}")
        versions = {int(row["trial_version"]) for row in rows}
        if len(versions) != 1:
            raise ValueError(f"Inconsistent design version in task {task}")
        labels = [int(row["choice"]) for row in rows]
        if any(label not in (0, 1) for label in labels) or sum(labels) > 1:
            raise ValueError(f"Invalid choice labels in task {task}")
        if versions == {0}:
            fixed_tasks += 1
            continue
        features = [
            [float(row["attr_price_code"]) / 12.7,
             DATA_TIERS[row["attr_internet_code"]], CALL_TIERS[row["attr_calls_code"]], 0]
            for row in rows
        ]
        choices.append((person, [*features, UNAVAILABLE], [*labels, 1 - sum(labels)]))
    return choices, len(groups), fixed_tasks


def evaluate(scores, targets):
    # Average across tied orderings so presentation order cannot improve the score.
    chosen = scores[np.arange(len(scores)), targets][:, None]
    ahead = (scores > chosen).sum(axis=1)
    tied = (scores == chosen).sum(axis=1)
    discounts = 1 / np.log2(np.arange(2, scores.shape[1] + 2))
    ndcg = [
        discounts[start:start + length].mean()
        for start, length in zip(ahead, tied, strict=True)
    ]
    return {
        "top1": round(float(np.mean((ahead == 0) / tied)), 5),
        "ndcg": round(float(np.mean(ndcg)), 5),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--native-model", type=Path)
    args = parser.parse_args()
    choices, source_tasks, fixed_tasks = load_choices(args.csv)

    people = sorted({person for person, _, _ in choices})
    random.Random(SEED).shuffle(people)
    held_out = set(people[:round(len(people) * 0.2)])
    train = [choice for choice in choices if choice[0] not in held_out]
    test = [choice for choice in choices if choice[0] in held_out]
    if not train or not test:
        raise ValueError("Expected nonempty train and test splits")
    train_x = np.asarray([row for _, group, _ in train for row in group], dtype=np.float32)
    train_y = np.asarray([label for _, _, labels in train for label in labels])
    ranker = XGBRanker(
        objective="rank:ndcg", n_estimators=48, max_depth=3, learning_rate=0.08,
        min_child_weight=5, reg_lambda=4, tree_method="hist", random_state=SEED, n_jobs=2,
    )
    ranker.fit(train_x, train_y, group=np.full(len(train), 3))

    test_x = np.asarray([group for _, group, _ in test], dtype=np.float32)
    targets = np.argmax([labels for _, _, labels in test], axis=1)
    scores = ranker.predict(test_x.reshape(-1, len(FEATURE_NAMES))).reshape(-1, 3)
    cheapest = -test_x[:, :, 0].copy()
    cheapest[:, 2] = -np.inf
    subscribers = targets != 2
    evaluation = {
        "dataset": "Ogbo et al., Nigerian mobile plan choice experiment (IRW export)",
        "doi": "10.17632/z83t75xm22.1",
        "license": "CC BY 4.0",
        "sourceTasks": source_tasks,
        "sourcePlanRows": 2 * source_tasks,
        "respondents": len(people),
        "excludedFixedAttentionTasks": fixed_tasks,
        "trainingRespondents": len(people) - len(held_out),
        "testRespondents": len(held_out),
        "trainingTasks": len(train),
        "testTasks": len(test),
        "testTasksWithPlanChosen": int(subscribers.sum()),
        "threeOptions": {
            "xgboost": evaluate(scores, targets),
            "cheapestPlan": evaluate(cheapest, targets),
        },
        "betweenPlans": {
            "xgboost": evaluate(scores[subscribers, :2], targets[subscribers]),
            "cheapestPlan": evaluate(cheapest[subscribers, :2], targets[subscribers]),
        },
    }
    native = ranker.get_booster()
    learner = json.loads(native.save_raw(raw_format="json"))["learner"]
    keys = ("left_children", "right_children", "split_indices", "split_conditions", "default_left")
    model = {
        "featureNames": FEATURE_NAMES,
        "baseScore": float(learner["learner_model_param"]["base_score"].strip("[]")),
        "trees": [[tree[key] for key in keys] for tree in learner["gradient_booster"]["model"]["trees"]],
        "evaluation": evaluation,
    }
    args.output.write_text(json.dumps(model, separators=(",", ":")) + "\n", encoding="utf-8")
    if args.native_model:
        native.save_model(args.native_model)
    print(json.dumps(evaluation, indent=2))


if __name__ == "__main__":
    main()
