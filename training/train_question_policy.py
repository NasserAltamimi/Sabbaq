"""Fit the optional question policy using reproducible simulated browsing sessions."""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from xgboost import XGBClassifier


FEATURES = (
    "saving_opens", "data_opens", "saving_seconds", "data_seconds",
    "saving_revisits", "data_revisits",
    "price_increase_ratio", "data_increase_ratio",
)
ACTIONS = ("wait", "saving", "data")


def simulate(size, seed):
    rng = np.random.default_rng(seed)
    budget_relevance = rng.uniform(0, 1, size)
    data_relevance = rng.uniform(0, 1, size)
    engaged = rng.beta(1.4, 1.5, size)
    price_gap = rng.uniform(0.03, 1.8, size)
    data_gap = rng.uniform(0.08, 3.5, size)
    saving_interest = engaged * (0.25 + 0.75 * budget_relevance)
    data_interest = engaged * (0.25 + 0.75 * data_relevance)
    saving_opens = rng.poisson(0.55 + 2.8 * saving_interest)
    data_opens = rng.poisson(0.55 + 2.8 * data_interest)
    # Sample each plan at a different stage so a short look at one option
    # can coexist with a long detail read on the other.
    saving_depth = rng.beta(0.65 + saving_interest, 1.15, size)
    data_depth = rng.beta(0.65 + data_interest, 1.15, size)
    saving_seconds = rng.gamma(0.6 + 7 * saving_depth, 4)
    data_seconds = rng.gamma(0.6 + 7 * data_depth, 4)
    saving_revisits = rng.poisson(saving_interest)
    data_revisits = rng.poisson(data_interest)

    # Counterfactual utilities are properties of the simulated user. They
    # represent the value of clarifying a preference minus interruption cost.
    # The classifier only receives the observed browsing and catalog features.
    saving_utility = 1.3 * saving_interest + 1.8 * saving_depth + 0.6 * np.log1p(price_gap) - 1.4
    data_utility = 1.3 * data_interest + 1.8 * data_depth + 0.6 * np.log1p(data_gap) - 1.55
    utility = np.stack((np.zeros(size), saving_utility, data_utility), axis=1)
    labels = (utility + rng.normal(0, 0.2, utility.shape)).argmax(axis=1)
    features = np.stack((
        saving_opens, data_opens, saving_seconds, data_seconds,
        saving_revisits, data_revisits,
        price_gap, data_gap,
    ), axis=1).astype(np.float32)
    return features, labels


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--dataset", type=Path, required=True)
    args = parser.parse_args()
    train_x, train_y = simulate(8000, 42)
    test_x, test_y = simulate(2000, 43)
    model = XGBClassifier(
        objective="multi:softprob", n_estimators=36, max_depth=3,
        learning_rate=0.15, min_child_weight=5, n_jobs=2, random_state=42,
    )
    model.fit(train_x, train_y)
    predictions = model.predict(test_x)
    confusion = np.zeros((len(ACTIONS), len(ACTIONS)), dtype=int)
    np.add.at(confusion, (test_y, predictions), 1)

    with args.dataset.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow((*FEATURES, "action", "split"))
        for split, features, labels in (("train", train_x, train_y), ("test", test_x, test_y)):
            writer.writerows((*(format(value, ".9g") for value in row), ACTIONS[label], split)
                             for row, label in zip(features, labels, strict=True))

    learner = json.loads(model.get_booster().save_raw(raw_format="json"))["learner"]
    booster = learner["gradient_booster"]["model"]
    keys = ("left_children", "right_children", "split_indices", "split_conditions", "default_left")
    base = learner["learner_model_param"]["base_score"]
    base_scores = json.loads(base) if base.startswith("[") else [float(base)] * len(ACTIONS)
    questions = [{
        "action": action,
        "baseScore": base_scores[index],
        "trees": [[tree[key] for key in keys]
                  for cls, tree in zip(booster["tree_info"], booster["trees"], strict=True) if cls == index],
    } for index, action in enumerate(ACTIONS)]
    exported = {
        "features": FEATURES, "models": questions,
        "evaluation": {
            "source": "synthetic",
            "trainingSessions": len(train_y),
            "testSessions": len(test_y),
            "accuracy": float(np.mean(predictions == test_y)),
            "confusionMatrix": confusion.tolist(),
        },
    }
    args.output.write_text(json.dumps(exported, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps(exported["evaluation"], indent=2))


if __name__ == "__main__":
    main()
