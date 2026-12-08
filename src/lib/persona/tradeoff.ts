import questionPolicy from "../../data/question-policy.json";
import { behavioralEvents, margin, type Tree } from "./behavior";
import type { Plan, Ranking, TrackedEvent } from "./types";

export type TradeoffPriority = "saving" | "data";
export type Tradeoff = { saving: Plan; data: Plan; question: TradeoffPriority };

type Signal = { opens: number; compared: number; revisits: number; exposures: Map<string, number> };

const models = questionPolicy.models as {
  action: "wait" | TradeoffPriority; trees: Tree[]; baseScore: number;
}[];

function signalsByPlan(events: TrackedEvent[]) {
  const signals = new Map<string, Signal>();
  for (const event of events) {
    if (!behavioralEvents.has(event.type)) continue;
    const id = String(event.payload.plan_id);
    const signal = signals.get(id) ?? { opens: 0, compared: 0, revisits: 0, exposures: new Map() };
    if (event.type === "plan_opened") signal.opens++;
    if (event.type === "compare_added") signal.compared = 1;
    if (event.type === "plan_card_revisited") signal.revisits++;
    if (event.type === "plan_card_dwell" || event.type === "plan_dwell") {
      const exposure = String(event.payload.exposure_id ?? event.seq);
      signal.exposures.set(exposure, Math.max(Number(event.payload.seconds) || 0, signal.exposures.get(exposure) ?? 0));
    }
    signals.set(id, signal);
  }
  return signals;
}

const seconds = (signal: Signal) => Array.from(signal.exposures.values()).reduce((sum, value) => sum + value, 0);

function questionMargins(saving: Signal, data: Signal, cheaper: Plan, larger: Plan) {
  const features = [
    saving.opens, data.opens, seconds(saving), seconds(data),
    saving.compared, data.compared, saving.revisits, data.revisits,
    (larger.price - cheaper.price) / Math.max(1, cheaper.price),
    (larger.gb - cheaper.gb) / Math.max(1, cheaper.gb),
  ];
  return models.map(model => ({ action: model.action, score: margin(features, model.trees, model.baseScore) }));
}

export function findTradeoff(plans: Plan[], events: TrackedEvent[], currentPlanId: string): Tradeoff | undefined {
  const signals = signalsByPlan(events);
  const current = plans.find(plan => plan.id === currentPlanId);
  if (!current || !signals.has(current.id)) return;
  let best: Tradeoff | undefined;
  let bestGain = 0;
  for (const other of plans) {
    if (other.id === current.id || !signals.has(other.id)) continue;
    const [saving, data] = current.price <= other.price ? [current, other] : [other, current];
    if (data.price === saving.price || data.gb <= saving.gb) continue;
    const [wait, ...questions] = questionMargins(signals.get(saving.id)!, signals.get(data.id)!, saving, data);
    for (const question of questions) {
      const gain = question.score - wait.score;
      if (question.action !== "wait" && gain > bestGain) {
        bestGain = gain;
        best = { saving, data, question: question.action };
      }
    }
  }
  return best;
}

export function prioritizeTradeoff(ranking: Ranking[], events: TrackedEvent[]) {
  const decision = [...events].reverse().find(event => event.type === "tradeoff_selected");
  if (!decision) return ranking;
  const index = ranking.findIndex(row => row.planId === decision.payload.plan_id);
  if (index < 0) return ranking;
  const selected = ranking[index];
  const reason = decision.payload.priority === "saving" ? "اخترت توفير السعر" : "اخترت بيانات أكثر";
  return [{ ...selected, reasons: [reason, ...selected.reasons].slice(0, 3) },
    ...ranking.slice(0, index), ...ranking.slice(index + 1)];
}
