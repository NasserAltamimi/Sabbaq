import model from "../../data/diginetica-intent.json";
import type { TrackedEvent } from "./types";
type Observation = { count: number; first: number; last: number; position: number; dwell: number };
export function intentScores(events: TrackedEvent[], eligible: Set<string>) {
  const records = new Map<string, Observation>();
  const exposures = new Map<string, number>();
  let total = 0;
  let latest = 0;

  for (const event of events) {
    const id = String(event.payload.plan_id ?? "");
    if (!eligible.has(id)) continue;
    const dwell = event.type === "plan_card_dwell" || event.type === "plan_dwell";
    if (!dwell && !["plan_opened", "plan_card_revisited", "compare_added"].includes(event.type)) continue;
    const time = Date.parse(event.ts) / 1000;
    if (!Number.isFinite(time)) continue;
    const duration = dwell ? Math.max(0, Math.min(120, Number(event.payload.seconds) || 0)) : 0;
    const key = typeof event.payload.exposure_id === "string" && event.payload.exposure_id
      ? event.payload.exposure_id : undefined;
    const prior = records.get(id);
    const previousExposure = key ? exposures.get(key) : undefined;
    const start = Math.max(0, time - duration);
    const record = prior ?? { count: 0, first: start, last: start, position: 0, dwell: 0 };
    if ((!dwell || event.type !== "plan_dwell" || !prior) && previousExposure === undefined) {
      record.count++;
      record.position = total++;
      record.last = start;
      latest = Math.max(latest, start);
      if (key) exposures.set(key, start);
    }
    record.dwell = Math.max(record.dwell, duration);
    records.set(id, record);
  }

  const scores = new Map<string, number>();
  for (const [id, record] of records) {
    const features = [
      Math.log1p(record.count),
      Math.log1p(total - record.position - 1),
      Math.log1p(Math.max(0, latest - record.last)),
      Math.log1p(Math.max(0, record.last - record.first)),
      Math.log1p(record.dwell),
    ];
    scores.set(id, features.reduce((score, feature, index) => score + feature * model.weights[index], 0));
  }
  return scores;
}
