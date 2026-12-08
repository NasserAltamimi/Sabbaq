"""Benchmark purchase ranking on Retailrocket's CC BY-NC-SA event log."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timezone
import io
import json
import math
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from xgboost import XGBRanker

from train_clickstream import metrics

VIEW, CART, PURCHASE = range(3)
EVENT_TYPES = {"view": VIEW, "addtocart": CART, "transaction": PURCHASE}
INACTIVITY_MS = 30 * 60 * 1000


def read_events(archive):
    with ZipFile(archive) as source, source.open("events.csv") as member:
        rows = csv.DictReader(io.TextIOWrapper(member, encoding="utf-8-sig"))
        for row in rows:
            yield int(row["visitorid"]), int(row["timestamp"]), EVENT_TYPES[row["event"]], int(row["itemid"])


def purchase_histories(archive):
    buyers, totals = set(), Counter()
    for visitor, _, kind, _ in read_events(archive):
        totals[kind] += 1
        if kind == PURCHASE:
            buyers.add(visitor)
    histories = defaultdict(list)
    for visitor, timestamp, kind, item in read_events(archive):
        if visitor in buyers:
            histories[visitor].append((timestamp, kind, item))
    return histories, {name: totals[kind] for name, kind in EVENT_TYPES.items()}


def first_purchase_session(history):
    prefix = []
    for timestamp, kind, item in sorted(history):
        if prefix and timestamp - prefix[-1][0] > INACTIVITY_MS:
            prefix.clear()
        if kind == PURCHASE:
            return timestamp, item, prefix
        prefix.append((timestamp, kind, item))
    raise ValueError("Expected a buying visitor")


def snapshot(prefix, time, target, include_cart):
    strict_prefix = [(at, kind, item) for at, kind, item in prefix if at < time]
    views = [(at, item) for at, kind, item in strict_prefix if kind == VIEW]
    if not views:
        return None
    item_views = defaultdict(list)
    for order, (timestamp, item) in enumerate(views):
        item_views[item].append((order, timestamp))
    candidates = sorted(item_views, key=lambda item: item_views[item][-1], reverse=True)[:10]
    if target not in candidates or len(candidates) < 2:
        return None
    carts = Counter(item for _, kind, item in strict_prefix if kind == CART)
    latest_view = views[-1][0]
    rows = []
    for item in candidates:
        occurrences = item_views[item]
        last_index, last_at = occurrences[-1]
        rows.append([
            min(8, len(occurrences)),
            min(12, len(views) - 1 - last_index),
            min(12, len(views)),
            math.log1p(min(1800, (latest_view - last_at) / 1000)),
            math.log1p(min(1800, (last_at - occurrences[0][1]) / 1000)),
            *([min(3, carts[item])] if include_cart else []),
        ])
    return time, rows, candidates.index(target)


def make_groups(histories):
    pre_cart, pre_purchase = [], []
    for events in histories.values():
        purchase_at, target, prefix = first_purchase_session(events)
        cart_at = next((at for at, kind, _ in prefix if kind == CART), purchase_at)
        early = snapshot(prefix, cart_at, target, include_cart=False)
        late = snapshot(prefix, purchase_at, target, include_cart=True)
        if early:
            pre_cart.append((early, purchase_at))
        if late:
            pre_purchase.append((late, purchase_at))
    return sorted(pre_cart), sorted(pre_purchase)


def previous_margin(model, features):
    score = np.float32(model["baseScore"])
    for left, right, feature, values, missing_left in model["trees"]:
        node = 0
        while left[node] != -1:
            value = np.float32(features[feature[node]])
            go_left = bool(missing_left[node]) if math.isnan(value) else value < np.float32(values[node])
            node = left[node] if go_left else right[node]
        score += np.float32(values[node])
    return score


def train(groups, split_at, uci_model, include_cart):
    train_groups = [entry for entry, purchase_at in groups if purchase_at < split_at]
    test_groups = [entry for entry, _ in groups if entry[0] >= split_at]
    x = np.asarray([row for _, rows, _ in train_groups for row in rows], dtype=np.float32)
    y = np.asarray([i == target for _, rows, target in train_groups for i in range(len(rows))])
    ranker = XGBRanker(objective="rank:ndcg", n_estimators=65, max_depth=3,
                       learning_rate=0.1, tree_method="hist", random_state=42, n_jobs=2)
    ranker.fit(x, y, group=[len(rows) for _, rows, _ in train_groups])
    lengths = [len(rows) for _, rows, _ in test_groups]
    prediction = ranker.predict(np.asarray([row for _, rows, _ in test_groups for row in rows], dtype=np.float32))
    results = {
        "train_sessions": len(train_groups),
        "test_sessions": len(test_groups),
        "last_viewed": metrics(test_groups, [[-row[1] for row in rows] for _, rows, _ in test_groups]),
        "most_viewed": metrics(test_groups, [[row[0] for row in rows] for _, rows, _ in test_groups]),
        "uci_ranker_no_price": metrics(test_groups, [
            [previous_margin(uci_model, (row[0], row[1], math.nan, row[2])) for row in rows]
            for _, rows, _ in test_groups
        ]),
        "retailrocket_xgboost": metrics(test_groups, np.split(prediction, np.cumsum(lengths)[:-1])),
    }
    if include_cart:
        results["cart_then_recency"] = metrics(test_groups, [
            [int(row[-1] > 0) * 20 - row[1] for row in rows] for _, rows, _ in test_groups
        ])
    return ranker, results


def export_browse_model(ranker, evaluation, path):
    learner = json.loads(ranker.get_booster().save_raw(raw_format="json"))["learner"]
    keys = ("left_children", "right_children", "split_indices", "split_conditions", "default_left")
    trees = learner["gradient_booster"]["model"]["trees"]
    model = {
        "baseScore": float(learner["learner_model_param"]["base_score"].strip("[]")),
        "trees": [[tree[key] for key in keys] for tree in trees],
        "source": evaluation["dataset"],
        "license": evaluation["license"],
        "trainingSessions": evaluation["before_first_cart_or_purchase"]["train_sessions"],
    }
    path.write_text(json.dumps(model, separators=(",", ":")) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--uci-model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--browser-model", type=Path)
    args = parser.parse_args()
    histories, totals = purchase_histories(args.archive)
    pre_cart, pre_purchase = make_groups(histories)
    split_at = pre_cart[int(len(pre_cart) * 0.8)][0][0]
    uci_model = json.loads(args.uci_model.read_text(encoding="utf-8"))
    model, early = train(pre_cart, split_at, uci_model, include_cart=False)
    cart_model, late = train(pre_purchase, split_at, uci_model, include_cart=True)
    evaluation = {
        "dataset": "https://www.kaggle.com/datasets/retailrocket/ecommerce-dataset",
        "license": "CC BY-NC-SA 4.0",
        "event_counts": totals,
        "buying_visitors": len(histories),
        "test_start_utc": datetime.fromtimestamp(split_at / 1000, timezone.utc).isoformat(),
        "before_first_cart_or_purchase": early,
        "before_purchase_including_cart": late,
    }
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "metrics.json").write_text(json.dumps(evaluation, indent=2) + "\n", encoding="utf-8")
    model.save_model(args.output / "before-cart.ubj")
    cart_model.save_model(args.output / "with-cart.ubj")
    if args.browser_model:
        export_browse_model(model, evaluation, args.browser_model)
    print(json.dumps(evaluation, indent=2))


if __name__ == "__main__":
    main()
