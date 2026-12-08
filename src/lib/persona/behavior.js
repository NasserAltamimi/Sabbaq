import { intentScores } from "./intent.js";
import model from "../../data/xgboost-ranker.json" with { type: "json" };
import purchaseModel from "../../data/retailrocket-ranker.json" with { type: "json" };
                                                           

                                                               
const catalogTrees = model.trees          ;
const purchaseTrees = purchaseModel.trees          ;

// rank:ndcg uses the untransformed margin. XGBoost's numeric splits and
// accumulation are float32, including each leaf contribution.
export function predictMargin(features          ) {
  return margin(features, catalogTrees, model.baseScore);
}

function margin(features          , trees        , baseScore        ) {
  let score = Math.fround(baseScore);
  for (const [left, right, feature, value, missingLeft] of trees) {
    let node = 0;
    while (left[node] !== -1) {
      const input = Math.fround(features[feature[node]]);
      const goLeft = Number.isNaN(input) ? Boolean(missingLeft[node]) : input < Math.fround(value[node]);
      node = goLeft ? left[node] : right[node];
    }
    score = Math.fround(score + Math.fround(value[node]));
  }
  return score;
}

function clickstreamAdjustment(events                , recent              ) {
  const adjustments = new Map                ();
  const candidates = recent.filter(entry => entry.opened > 0);
  if (candidates.length < 2) return adjustments;

  const history = new Map                                                                          ();
  let total = 0;
  let latest = 0;
  for (const event of events) {
    if (event.type !== "plan_opened") continue;
    const time = Date.parse(event.ts) / 1000;
    if (!Number.isFinite(time)) continue;
    if (time - latest > 1800) {
      history.clear();
      total = 0;
    }
    const id = String(event.payload.plan_id);
    const previous = history.get(id);
    history.set(id, { count: (previous?.count ?? 0) + 1, first: previous?.first ?? time, last: time, position: total });
    total++;
    latest = time;
  }
  const predictions = candidates.flatMap(({ plan }) => {
    const view = history.get(plan.id);
    if (!view) return [];
    const features = [
      Math.min(8, view.count),
      Math.min(12, total - 1 - view.position),
      Math.min(12, total),
      Math.log1p(Math.min(1800, latest - view.last)),
      Math.log1p(Math.min(1800, view.last - view.first)),
    ];
    return [{ id: plan.id, score: margin(features, purchaseTrees, purchaseModel.baseScore) }];
  });
  if (predictions.length < 2) return adjustments;
  const mean = predictions.reduce((sum, prediction) => sum + prediction.score, 0) / predictions.length;
  // Cross-domain clicks are supporting evidence. Keep the contribution bounded
  // so the catalog ranker retains control over dwell, comparison and data fit.
  for (const prediction of predictions)
    adjustments.set(prediction.id, 0.22 * Math.tanh(prediction.score - mean));
  return adjustments;
}

export const behavioralEvents = new Set([
  "plan_card_dwell", "plan_card_revisited", "plan_opened", "plan_dwell", "compare_added",
]);

                   
             
                             
                 
                   
                   
                  
               
  

                                                                                         

function weightedMedian(values                                     ) {
  const half = values.reduce((sum, point) => sum + point.weight, 0) / 2;
  let weight = 0;
  return values.sort((a, b) => a.value - b.value).find(point => (weight += point.weight) >= half) .value;
}

const number = new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 1 });

export function rankBehavior(events                , catalog        , eligible        ) {
  const plans = new Map(catalog.map(plan => [plan.id, plan]));
  const byPlan = new Map                    ();
  let count = 0;
  for (const event of events) {
    if (!behavioralEvents.has(event.type)) continue;
    const id = String(event.payload.plan_id);
    const plan = plans.get(id);
    if (!plan || !eligible.includes(plan)) continue;
    const seconds = Math.min(30, Number(event.payload.seconds) || 0);
    const isDwell = event.type === "plan_card_dwell" || event.type === "plan_dwell";
    const entry = byPlan.get(id) ?? {
      plan, opened: 0, compared: 0, returned: 0, dwell: new Map                (), lastSeq: 0, time: 0,
    };
    if (isDwell) {
      const exposure = String(event.payload.exposure_id ?? event.seq);
      if (!entry.dwell.has(exposure)) count++;
      entry.dwell.set(exposure, Math.max(seconds, entry.dwell.get(exposure) ?? 0));
    } else {
      if (event.type === "plan_opened") entry.opened++;
      if (event.type === "compare_added") entry.compared++;
      if (event.type === "plan_card_revisited") entry.returned++;
      count++;
    }
    entry.lastSeq = event.seq;
    entry.time = Date.parse(event.ts) / 1000;
    byPlan.set(id, entry);
  }
  if (!byPlan.size) return null;

  const ordered = [...byPlan.values()].sort((a, b) => b.lastSeq - a.lastSeq);
  const now = ordered[0].time;
  const recent = ordered.filter(entry => now - entry.time <= 90).slice(0, 6);
  const clickAdjustments = clickstreamAdjustment(events, recent);
  const learnedIntent = intentScores(events, new Set(eligible.map(plan => plan.id)));
  const margins = [...learnedIntent.values()];
  const meanIntent = margins.length ? margins.reduce((sum, value) => sum + value, 0) / margins.length : 0;
  const weights = recent.map((entry, age) => ({
    entry,
    weight: (1 + Math.min(entry.opened, 2) * 0.3 + Math.min(entry.compared, 1) * 0.45) * 0.54 ** age,
    decay: 0.64 ** age,
  }));
  const center = weightedMedian(weights.map(({ entry, weight }) => ({ value: entry.plan.price, weight })));
  const dataCenter = weightedMedian(weights.map(({ entry, weight }) => ({ value: Math.log1p(entry.plan.gb), weight })));
  const band = Math.max(10, center * 0.14);
  const priceInterest = { center, low: Math.max(0, Math.round(center - band)), high: Math.round(center + band), plans: recent.length };
  const totalWeight = weights.reduce((sum, point) => sum + point.weight, 0);
  const ranking            = eligible.map(plan => {
    const point = weights.find(({ entry }) => entry.plan.id === plan.id);
    const entry = point?.entry;
    const decay = point?.decay ?? 0;
    const dwell = entry ? [...entry.dwell.values()].reduce((sum, seconds) => sum + seconds, 0) : 0;
    const operatorShare = weights.filter(point => point.entry.plan.operator === plan.operator)
      .reduce((sum, point) => sum + point.weight, 0) / totalWeight;
    const distance = Math.abs(plan.price - center);
    const features = [
      plan.price, Math.log1p(plan.gb), 0, Math.min(30, dwell) * decay,
      Math.min(3, entry?.opened ?? 0) * decay,
      Math.min(3, entry?.compared ?? 0) * decay,
      entry ? Math.min(300, Math.max(now - entry.time, (1 - decay) * 45)) : 300,
      operatorShare, distance, Math.abs(Math.log1p(plan.gb) - dataCenter), Math.min(12, count),
    ];
    const intent = learnedIntent.get(plan.id);
    const learnedAdjustment = intent === undefined ? 0 : 0.65 * Math.tanh(intent - meanIntent);
    const score = predictMargin(features) + (clickAdjustments.get(plan.id) ?? 0) + learnedAdjustment;
    const reasons           = [];
    if (entry?.compared) reasons.push("أضفتها للمقارنة في هالجلسة");
    if (entry?.opened) reasons.push("فتحت تفاصيل الباقة");
    if (entry?.returned) reasons.push("رجعت لبطاقتها وتوقفت عندها");
    if (dwell >= 1.4) reasons.push("وقفت تقرأها " + number.format(dwell) + " ثانية");
    if (distance <= band) reasons.push("سعرها قريب من الباقات اللي تصفّحتها");
    if (!reasons.length) reasons.push("ترتيب النموذج حسب مواصفات الباقة وإشارات الجلسة");
    return { planId: plan.id, score, match: Math.round(100 / (1 + Math.exp(-score))), reasons: reasons.slice(0, 3) };
  }).sort((a, b) => b.score - a.score || a.planId.localeCompare(b.planId, "en"));
  return { ranking, priceInterest, evidence: count };
}
