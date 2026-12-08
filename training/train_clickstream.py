"""Train the transfer ranker on UCI's CC BY 4.0 public clickstream zip."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import date
import io
import json
import math
from pathlib import Path
from statistics import median
from zipfile import ZipFile

import numpy as np
from xgboost import XGBRanker


def load_clicks(archive):
    sessions = defaultdict(list)
    with ZipFile(archive) as source:
        filename = next(name for name in source.namelist() if name.lower().endswith(".csv"))
        with source.open(filename) as csv_file:
            rows = csv.DictReader(io.TextIOWrapper(csv_file, encoding="utf-8-sig"), delimiter=";")
            for row in rows:
                session = int(row["session ID"])
                day = date(*(int(row[key]) for key in ("year", "month", "day")))
                order = int(row["order"])
                product = row["page 2 (clothing model)"]
                price = float(row["price"])
                sessions[session].append((order, product, price, day))
    return sessions


def snapshots(sessions):
    groups = []
    for clicks in sessions.values():
        clicks.sort()
        first_day = clicks[0][3]
        counts = Counter()
        last_seen = {}
        prices = {}
        for index, (_, product, price, _) in enumerate(clicks):
            # The target appears in the prefix in this return-to-item task.
            # Keep up to 10 candidates and one example per qualifying session.
            candidates = sorted(last_seen, key=last_seen.get, reverse=True)[:10]
            if index >= 3 and len(candidates) >= 2 and product in candidates:
                center = median(prices[item] for item in candidates)
                features = []
                for item in candidates:
                    features.append([
                        min(8, counts[item]),
                        min(12, index - 1 - last_seen[item]),
                        min(1, abs(prices[item] - center) / max(center, 1)),
                        min(12, index),
                    ])
                groups.append((first_day, features, candidates.index(product)))
                break
            counts[product] += 1
            last_seen[product] = index
            prices[product] = price
    return sorted(groups, key=lambda group: group[0])


def metrics(groups, scores):
    ranks = []
    for (_, rows, target), margins in zip(groups, scores, strict=True):
        # Recent candidate order is the fixed tie break for both scorers.
        ranked = sorted(range(len(rows)), key=lambda i: -margins[i])
        ranks.append(ranked.index(target) + 1)
    return {
        "top1": round(sum(rank == 1 for rank in ranks) / len(ranks), 5),
        "ndcg3": round(sum(1 / math.log2(rank + 1) for rank in ranks if rank <= 3) / len(ranks), 5),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    sessions = load_clicks(args.zip)
    groups = snapshots(sessions)
    days = sorted({day for day, _, _ in groups})
    cutoff = days[int(len(days) * 0.8)]
    train = [group for group in groups if group[0] < cutoff]
    test = [group for group in groups if group[0] >= cutoff]
    if not train or not test:
        raise ValueError("Expected two chronological splits")

    features = np.asarray([row for _, rows, _ in train for row in rows], dtype=np.float32)
    labels = np.asarray([position == target for _, rows, target in train for position in range(len(rows))])
    ranker = XGBRanker(objective="rank:ndcg", n_estimators=65, max_depth=3,
                       learning_rate=0.10, tree_method="hist", random_state=42, n_jobs=2)
    ranker.fit(features, labels, group=[len(rows) for _, rows, _ in train])
    predictions = [ranker.predict(np.asarray(rows, dtype=np.float32)) for _, rows, _ in test]
    recency = metrics(test, [[-row[1] for row in rows] for _, rows, _ in test])
    frequency = metrics(test, [[row[0] for row in rows] for _, rows, _ in test])

    booster = json.loads(ranker.get_booster().save_raw(raw_format="json"))["learner"]
    base = booster["learner_model_param"]["base_score"].strip("[]")
    trees = booster["gradient_booster"]["model"]["trees"]
    keys = ("left_children", "right_children", "split_indices", "split_conditions", "default_left")
    model = {
        "baseScore": float(base),
        "trees": [[tree[key] for key in keys] for tree in trees],
        "evaluation": {
            "dataset": "UCI Clickstream Data for Online Shopping",
            "doi": "10.24432/C5QK7X",
            "license": "CC BY 4.0",
            "rows": sum(map(len, sessions.values())),
            "sessions": len(sessions),
            "task": "predict the next revisited product from previously viewed products",
            "training_sessions": len(train),
            "test_sessions": len(test),
            "test_start": str(cutoff),
            "recency_only": recency,
            "frequency_only": frequency,
            "xgboost": metrics(test, predictions),
        },
    }
    args.output.write_text(json.dumps(model, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps(model["evaluation"], indent=2))


if __name__ == "__main__":
    main()
