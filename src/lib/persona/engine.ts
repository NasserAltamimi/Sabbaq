import questionData from "../../data/questions.json";
import eventData from "../../data/event-weights.json";
import { rankBehavior } from "./behavior";
import { prioritizeTradeoff } from "./tradeoff";
import {
  readable,
  type Answer,
  type Ranking,
  type Excluded,
  type Impact,
  type Persona,
  type Plan,
  type Question,
  type SessionScore,
  type TrackedEvent,
} from "./types";

const questions = questionData as Question[];
type Rule = { plan?: number; sections?: Record<string, Record<string, number>> };
const weights: Record<string, Rule> = eventData;

const usageTraits = new Set(["سوشل", "بيانات_عالية", "بيانات_متوسطة", "دولي", "مكالمات_محلية"]);

// سبب كل صفة بلغة العميل، يطلع جنب الترشيح.
const traitReason: Record<string, string> = {
  سوشل: "سوشل بلا حدود أو بيانات تكفي التواصل",
  بيانات_عالية: "بيانات كثيرة للبث والألعاب",
  بيانات_متوسطة: "بيانات تكفي استخدامك اليومي",
  دولي: "دقائق دولية لأهلك برا",
  مكالمات_محلية: "دقائق محلية كافية",
  ميزانية_محدودة: "سعرها ضمن ميزانية محدودة",
  فوق_الميزانية: "أغلى من الميزانية اللي حددتها",
  ميزانية_متوسطة: "سعرها في حدود ميزانيتك",
  ميزانية_مرنة: "مزايا أعلى تناسب ميزانية مرنة",
  طالب: "عرض موجّه للطلاب",
  رقابة_أبوية: "فيها تحكم أبوي",
  يشتري_لغيره: "مناسبة لشخص تشتريها له",
};

function personaOf(traits: Record<string, number>, answers: Answer[], signals: number): Persona {
  const t = (k: string) => traits[k] ?? 0;
  const confidence = Math.min(100, answers.length * 18 + signals * 4);
  const pick = (title: string, description: string): Persona => ({ title, description, confidence });
  if (!answers.length && !signals)
    return pick("زائر جديد", "ما نعرف عنه شي للحين. كل جواب أو ضغطة توضّح الصورة.");
  if (t("رقابة_أبوية") > 0)
    return pick("ولي أمر حريص", "يشتري لولده أو بنته، ويبي يتحكم في الاستخدام والمصروف.");
  if (t("يشتري_لغيره") >= 3 && t("دولي") > 0)
    return pick("يشتري لعامل منزلي", "يحتاج سعر قليل ومكالمات لبلد العامل.");
  if (t("يشتري_لغيره") >= 3)
    return pick("يشتري لأحد من أهله", "القرار عنده، والاستخدام لشخص ثاني.");
  if (t("طالب") > 0 && t("سوشل") > 0)
    return pick("طالب اجتماعي", "ميزانيته محدودة، وأغلب يومه سوشل ميديا.");
  if (t("طالب") > 0) return pick("طالب", "ميزانية محدودة، ويهمه السعر قبل كل شي.");
  if (t("دولي") >= Math.max(t("بيانات_عالية"), t("سوشل"), 3))
    return pick("متواصل مع أهله برا", "المكالمات الدولية من رقمه أهم شي عنده.");
  if (t("بيانات_عالية") >= 3) return pick("مستهلك بيانات ثقيل", "بث وألعاب، ويحتاج بيانات كثيرة.");
  if (t("ميزانية_محدودة") >= 3) return pick("يدوّر الأرخص", "السعر أول معيار عنده.");
  return pick("مستخدم يومي", "استخدام متوازن بين المكالمات والنت.");
}

export function scoreSession(answers: Answer[], events: TrackedEvent[], catalog: Plan[]): SessionScore {
  const traits: Record<string, number> = {};
  const source: Record<string, string> = {};
  const explanations: string[] = [];
  const impacts: Impact[] = [];
  const add = (key: string, value: number, deltas?: Record<string, number>) => {
    traits[key] = Math.round(((traits[key] ?? 0) + value) * 100) / 100;
    if (deltas) deltas[key] = Math.round(((deltas[key] ?? 0) + value) * 100) / 100;
  };

  for (const a of answers) {
    const option = questions.find((q) => q.id === a.question_id)?.options.find((o) => o.id === a.option_id);
    if (!option) continue;
    for (const [k, v] of Object.entries(option.traits)) {
      add(k, v);
      source[k] ??= "قلت «" + option.label + "»";
    }
    if (Object.keys(option.traits).length)
      explanations.push("«" + option.label + "» أضاف " + Object.keys(option.traits).map(readable).join(" و"));
  }

  // الضغطات: كل فعل يُحسب مرة وحدة لكل باقة وقسم، عشان التكرار ما يضخّم الوزن.
  const seen = new Set<string>();
  let signals = 0;
  for (const e of events) {
    const rule = weights[e.type];
    const plan = catalog.find((p) => p.id === e.payload.plan_id);
    if (!rule || !plan) continue;
    const section = String(e.payload.section ?? "");
    const key = [e.type, plan.id, section].join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    const deltas: Record<string, number> = {};
    // الضغطة تكشف اهتمام بالاستخدام، مو هوية العميل: فتح باقة أطفال ما يعني إنه أب.
    if (rule.plan)
      for (const [k, v] of Object.entries(plan.traits))
        if (v >= 0.5 && usageTraits.has(k)) add(k, Math.round(v * rule.plan * 0.5 * 100) / 100, deltas);
    for (const [k, v] of Object.entries(rule.sections?.[section] ?? {})) add(k, v, deltas);
    if (Object.keys(deltas).length) {
      signals++;
      impacts.push({ seq: e.seq, deltas });
      for (const k of Object.keys(deltas)) source[k] ??= "من تصفحك لـ«" + plan.name + "»";
    }
  }

  const excluded: Excluded[] = [];
  const eligible = catalog.filter((p) => {
    if (p.audience === "visitor") {
      excluded.push({ planId: p.id, reason: "باقات الزوار" });
      return false;
    }
    return true;
  });

  const total = Object.values(traits).reduce((s, v) => s + Math.max(0, v), 0);
  // الميزانية اللي قالها العميل حدّ يحترمه الترتيب، مو مجرد صفة تنجمع مع غيرها:
  // الباقة اللي تتعدّى السقف بأكثر من ١٥٪ ينقص وزنها إلى ٣٠٪.
  const budgetAnswer = answers.find((a) => a.question_id === "q_budget")?.option_id;
  const ceiling = ({ lt50: 50, b50_89: 89, b90_149: 149 } as Record<string, number>)[budgetAnswer ?? ""];
  const ranking = eligible
    .map((p) => {
      const parts = Object.entries(p.traits)
        .map(([k, affinity]) => ({ k, v: affinity * Math.max(0, traits[k] ?? 0) }))
        .filter((x) => x.v > 0)
        .sort((a, b) => b.v - a.v);
      const over = ceiling !== undefined && p.price > ceiling * 1.15;
      const score = parts.reduce((s, x) => s + x.v, 0) * (over ? 0.3 : 1);
      if (over) parts.unshift({ k: "فوق_الميزانية", v: 0 });
      return {
        planId: p.id,
        score: Math.round(score * 100) / 100,
        match: total ? Math.round((100 * score) / total) : 0,
        reasons: parts.length
          ? parts.slice(0, 2).map((x) => (traitReason[x.k] ?? readable(x.k)) + (source[x.k] ? " — " + source[x.k] : ""))
          : ["ترتيب أولي حسب السعر"],
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        catalog.find((p) => p.id === a.planId)!.price - catalog.find((p) => p.id === b.planId)!.price,
    );

  const learned = rankBehavior(events, catalog, eligible);
  const persona = personaOf(traits, answers, signals + (learned?.evidence ?? 0));
  // بعد أول تصفّح ما نرمي الأجوبة: ندمجها مع ترتيب النموذج (انظر blend تحت)
  const blended = learned && answers.length ? blend(ranking, learned.ranking, answers.length, learned.evidence) : null;
  return {
    traits, ranking: prioritizeTradeoff(blended ?? learned?.ranking ?? ranking, events), excluded, impacts, explanations,
    persona: learned && !answers.length
      ? { ...persona, title: "اهتمام يتشكّل من تصفّحك", description: "ترتيب الباقات يتحدّث مع الإشارات الجديدة في هالجلسة." }
      : persona,
    ...(learned ? { priceInterest: learned.priceInterest, rankingSource: blended ? "hybrid" as const : "xgboost" as const } : {}),
  };
}

// دمج الأجوبة مع ترتيب النموذج. قاعدة تصميم بسيطة (مو مدرّبة):
// كل جواب وزنه ١، وكل إشارة سلوك وزنها ٠٫٥ (بحد ٨ إشارات)، فكلما زاد التصفّح زاد وزن النموذج،
// وتبقى الأجوبة مؤثرة وما تنهمل بعد أول ضغطة. قيد الميزانية موجود أصلًا في درجة الأجوبة (×٠٫٣ فوق السقف).
export function blend(stated: Ranking[], learned: Ranking[], answerCount: number, evidence: number): Ranking[] {
  const alpha = answerCount / (answerCount + Math.min(evidence, 8) * 0.5);
  const maxStated = Math.max(...stated.map((r) => r.score), 1e-9);
  const margins = learned.map((r) => r.score);
  const lo = Math.min(...margins);
  const span = Math.max(...margins) - lo || 1;
  return learned
    .map((b) => {
      const q = stated.find((r) => r.planId === b.planId);
      const qs = (q?.score ?? 0) / maxStated;
      const bs = (b.score - lo) / span;
      const score = alpha * qs + (1 - alpha) * bs;
      const reasons = [...new Set([...(q && q.score > 0 ? q.reasons.slice(0, 1) : []), ...b.reasons])].slice(0, 3);
      return { planId: b.planId, score: Math.round(score * 1000) / 1000, match: Math.round(100 * score), reasons };
    })
    .sort((a, b) => b.score - a.score || a.planId.localeCompare(b.planId, "en"));
}
