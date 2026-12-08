// تقييم حتمي لسبّاق: يمرّ على كل مسارات شجرة الأسئلة، ويقارن أول توصية بأول باقة في ترتيب «الأقل سعرًا».
// التشغيل: npx tsx scripts/evaluate.ts
// معيار «تكفي وبالميزانية» هو نفس قاعدة الملاءمة في src/main.ts (fitFor)، فهذا اختبار اتساق وليس دقة مع عملاء حقيقيين.
import questions from "../src/data/questions.json";
import inventory from "../src/data/catalog.json";
import { scoreSession } from "../src/lib/persona/engine";
import type { Answer, Plan, Question } from "../src/lib/persona/types";

const catalog = inventory as Plan[];
const qs = questions as Question[];
const Q = (id: string) => qs.find((q) => q.id === id)!;

const gbNeed: Record<string, number> = { lt1: 5, h1_2: 10, h3_4: 25, gt4: 50 };
const minutesNeed: Record<string, number> = { none: 0, c1_3: 250, c4_10: 800, gt10: 1500 };
const budgetCap: Record<string, number> = { lt50: 50, b50_89: 89, b90_149: 149 };
const planMinutes = (p: Plan) => (/غير محدودة/.test(p.calls) ? Infinity : /بدون/.test(p.calls) ? 0 : Number(p.calls.match(/\d+/)?.[0] ?? 0));
const hasIntl = (p: Plan) => (p.traits["دولي"] ?? 0) > 0 || /\d+\s*دقيقة دولية/.test(p.international);

function fits(plan: Plan, answers: Answer[]) {
  const a = (...ids: string[]) => answers.find((x) => ids.includes(x.question_id))?.option_id;
  const data = a("q_data", "q_data_other"), calls = a("q_calls", "q_calls_other"), intl = a("q_intl", "q_intl_other"), budget = a("q_budget");
  if (data && plan.gb < gbNeed[data]) return false;
  if (calls && calls !== "none" && planMinutes(plan) < minutesNeed[calls]) return false;
  if (intl && !["no", "apps", "rarely"].includes(intl) && !hasIntl(plan)) return false;
  if (budget && budgetCap[budget] !== undefined && plan.price > budgetCap[budget]) return false;
  return true;
}

// كل المسارات من أول سؤال إلى نهاية الشجرة
function paths(q: Question, acc: Answer[]): Answer[][] {
  return q.options.flatMap((o: any) => {
    const next = [...acc, { question_id: q.id, option_id: o.id }];
    return o.next ? paths(Q(o.next), next) : [next];
  });
}

const all = paths(qs[0], []);
let judged = 0, impossible = 0, sabbaq = 0, cheap = 0, priceS = 0, priceC = 0;
for (const answers of all) {
  const result = scoreSession(answers, [], catalog);
  const excluded = new Set(result.excluded.map((e) => e.planId));
  const eligible = catalog.filter((p) => !excluded.has(p.id));
  if (!eligible.some((p) => fits(p, answers))) { impossible++; continue; }
  judged++;
  const top = catalog.find((p) => p.id === result.ranking[0].planId)!;
  const cheapest = [...eligible].sort((x, y) => x.price - y.price)[0];
  if (fits(top, answers)) sabbaq++;
  if (fits(cheapest, answers)) cheap++;
  priceS += top.price; priceC += cheapest.price;
}
const pct = (x: number) => Math.round((100 * x) / judged);
console.log(`الكتالوج: ${catalog.length} باقة · مسارات الأسئلة: ${all.length}`);
console.log(`مسارات ما فيها أي باقة تكفي وبالميزانية (مستبعدة): ${impossible}`);
console.log(`سبّاق: الأولى تكفي وبالميزانية في ${sabbaq}/${judged} (${pct(sabbaq)}%)`);
console.log(`الأقل سعرًا: الأولى تكفي وبالميزانية في ${cheap}/${judged} (${pct(cheap)}%)`);
console.log(`متوسط سعر التوصية الأولى: سبّاق ${Math.round(priceS / judged)} ريال · الأرخص ${Math.round(priceC / judged)} ريال`);
