import type { Plan, Ranking, TrackedEvent } from "./types";

export type Tradeoff = { saving: Plan; data: Plan };

export function isTradeoffSignal(type: string, payload: TrackedEvent["payload"]) {
  return type === "plan_opened" || type === "compare_added" || type === "plan_card_revisited"
    || (type === "plan_card_dwell" && Number(payload.seconds) >= 4);
}

export function findTradeoff(events: TrackedEvent[], plans: Plan[]): Tradeoff | undefined {
  const latestEvent = events.at(-1);
  if (!latestEvent) return;
  const earliest = Date.parse(latestEvent.ts) - 5 * 60_000;
  const eligible = new Map(plans.map(plan => [plan.id, plan]));
  const examined = new Set<string>();
  const considered = new Map<string, Plan>();
  for (const event of events) {
    if (Date.parse(event.ts) < earliest) continue;
    const id = String(event.payload.plan_id);
    const plan = eligible.get(id);
    if (!plan) continue;
    if (event.type === "compare_removed") {
      if (!examined.has(id)) considered.delete(id);
      continue;
    }
    if (!isTradeoffSignal(event.type, event.payload)) continue;
    if (event.type !== "compare_added") examined.add(id);
    considered.delete(id);
    considered.set(id, plan);
  }

  const options = [...considered.values()].slice(-6).reverse();
  for (const [index, first] of options.entries()) {
    for (const second of options.slice(index + 1)) {
      if (first.days !== second.days || (first.kind ?? "prepaid") !== (second.kind ?? "prepaid")) continue;
      const [saving, data] = first.price <= second.price ? [first, second] : [second, first];
      const difference = data.price - saving.price;
      if (difference >= 1 && difference <= Math.max(40, saving.price * 0.35) && data.gb - saving.gb >= 2) {
        return { saving, data };
      }
    }
  }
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
