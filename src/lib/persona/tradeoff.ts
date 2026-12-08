import { behavioralEvents } from "./behavior";
import type { Plan, Ranking, TrackedEvent } from "./types";

export type Tradeoff = { saving: Plan; data: Plan };

export function findTradeoff(plans: Plan[], events: TrackedEvent[], currentPlanId: string): Tradeoff | undefined {
  const explored = new Set(events
    .filter(event => behavioralEvents.has(event.type)
      && (event.type !== "plan_dwell" || Number(event.payload.seconds) > 0))
    .map(event => String(event.payload.plan_id)));
  const current = plans.find(plan => plan.id === currentPlanId && explored.has(plan.id));
  if (!current) return;
  for (const other of plans) {
    if (other.id === current.id || !explored.has(other.id)) continue;
    const [saving, data] = current.price <= other.price ? [current, other] : [other, current];
    if (data.price > saving.price && data.gb > saving.gb) return { saving, data };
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
