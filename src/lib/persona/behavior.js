import model from "../../data/xgboost-ranker.json" with { type: "json" };
import clickstreamModel from "../../data/clickstream-ranker.json" with { type: "json" };
                                                           

                                                               
const catalogTrees = model.trees          ;
const clickTrees = clickstreamModel.trees          ;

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
  const opens = events.filter(event => event.type === "plan_opened");
  const candidates = recent.filter(entry => entry.opened > 0);
  if (opens.length < 3 || candidates.length < 2) return adjustments;

  const prices = candidates.map(entry => entry.plan.price).sort((a, b) => a - b);
  const middle = Math.floor(prices.length / 2);
  const center = prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;
  const predictions = candidates.map(entry => {
    let last = opens.length - 1;
    while (last >= 0 && opens[last].payload.plan_id !== entry.plan.id) last--;
    const features = [Math.min(8, entry.opened), Math.min(12, opens.length - last - 1),
      Math.min(1, Math.abs(entry.plan.price - center) / Math.max(center, 1)), Math.min(12, opens.length)];
    return { id: entry.plan.id, score: margin(features, clickTrees, clickstreamModel.baseScore) };
  });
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
    if (isDwell && seconds < 1.4) continue;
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
    const score = predictMargin(features) + (clickAdjustments.get(plan.id) ?? 0);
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
