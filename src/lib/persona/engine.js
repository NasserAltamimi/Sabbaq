import questionData from "../../data/questions.json" with { type: "json" };
import eventData from "../../data/event-weights.json" with { type: "json" };
import { rankBehavior } from "./behavior.js";
import { prioritizeTradeoff } from "./tradeoff.js";
import {
  readable,
              
                
              
               
            
                
                    
                    
} from "./types.js";

const questions = questionData              ;
                                                                                 
const weights                       = eventData;

const usageTraits = new Set(["سوشل", "بيانات_عالية", "بيانات_متوسطة", "دولي", "مكالمات_محلية"]);

// سبب كل صفة بلغة العميل، يطلع جنب الترشيح.
const traitReason                         = {
  سوشل: "سوشل بلا حدود أو بيانات تكفي التواصل",
  بيانات_عالية: "بيانات كثيرة للبث والألعاب",
  بيانات_متوسطة: "بيانات تكفي استخدامك اليومي",
  دولي: "دقائق دولية لأهلك برا",
  مكالمات_محلية: "دقائق محلية كافية",
  ميزانية_محدودة: "سعرها ضمن ميزانية محدودة",
  ميزانية_متوسطة: "سعرها في حدود ميزانيتك",
  ميزانية_مرنة: "مزايا أعلى تناسب ميزانية مرنة",
  طالب: "عرض موجّه للطلاب",
  رقابة_أبوية: "فيها تحكم أبوي",
  يشتري_لغيره: "مناسبة لشخص تشتريها له",
};

function personaOf(traits                        , answers          , signals        )          {
  const t = (k        ) => traits[k] ?? 0;
  const confidence = Math.min(100, answers.length * 18 + signals * 4);
  const pick = (title        , description        )          => ({ title, description, confidence });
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

export function scoreSession(answers          , events                , catalog        )               {
  const traits                         = {};
  const source                         = {};
  const explanations           = [];
  const impacts           = [];
  const add = (key        , value        , deltas                         ) => {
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
  const seen = new Set        ();
  let signals = 0;
  for (const e of events) {
    const rule = weights[e.type];
    const plan = catalog.find((p) => p.id === e.payload.plan_id);
    if (!rule || !plan) continue;
    const section = String(e.payload.section ?? "");
    const key = [e.type, plan.id, section].join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    const deltas                         = {};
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

  const excluded             = [];
  const eligible = catalog.filter((p) => {
    if (p.audience === "visitor") {
      excluded.push({ planId: p.id, reason: "باقات الزوار" });
      return false;
    }
    return true;
  });

  const total = Object.values(traits).reduce((s, v) => s + Math.max(0, v), 0);
  const ranking = eligible
    .map((p) => {
      const parts = Object.entries(p.traits)
        .map(([k, affinity]) => ({ k, v: affinity * Math.max(0, traits[k] ?? 0) }))
        .filter((x) => x.v > 0)
        .sort((a, b) => b.v - a.v);
      const score = parts.reduce((s, x) => s + x.v, 0);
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
        catalog.find((p) => p.id === a.planId) .price - catalog.find((p) => p.id === b.planId) .price,
    );

  const learned = rankBehavior(events, catalog, eligible);
  const persona = personaOf(traits, answers, signals + (learned?.evidence ?? 0));
  return {
    traits, ranking: prioritizeTradeoff(learned?.ranking ?? ranking, events), excluded, impacts, explanations,
    persona: learned && !answers.length
      ? { ...persona, title: "اهتمام يتشكّل من تصفّحك", description: "ترتيب الباقات يتحدّث مع الإشارات الجديدة في هالجلسة." }
      : persona,
    ...(learned ? { priceInterest: learned.priceInterest, rankingSource: "xgboost"          } : {}),
  };
}
