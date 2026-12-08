import type { Plan, Ranking, TrackedEvent } from "./types";

export type Tradeoff = { saving: Plan; data: Plan };

export function findTradeoff(plans: Plan[]): Tradeoff | undefined {
  for (const [index, first] of plans.entries()) {
    for (const second of plans.slice(index + 1)) {
      const [saving, data] = first.price <= second.price ? [first, second] : [second, first];
      if (data.price > saving.price && data.gb > saving.gb) return { saving, data };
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
