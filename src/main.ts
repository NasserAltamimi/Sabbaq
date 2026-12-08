import "./style.css";
import tree from "./data/questions.json";
import inventory from "./data/catalog.json";
import { scoreSession } from "./lib/persona/engine";
import { behavioralEvents } from "./lib/persona/behavior";
import { findTradeoff, type Tradeoff } from "./lib/persona/tradeoff";
import { observePlanCards } from "./lib/browse";
import { createSession } from "./lib/session";
import { answerTree, radar, confidenceLine, operatorInterest } from "./lib/charts";
import { readable, type Plan, type Question, type Answer, type Payload, type SessionScore } from "./lib/persona/types";

const questions = tree as Question[];
const catalog = inventory as unknown as Plan[];
const Q = (id: string) => questions.find((q) => q.id === id)!;
const P = (id: string) => catalog.find((p) => p.id === id)!;
const n = (x: number) => x.toLocaleString("ar-SA", { maximumFractionDigits: 1 });
// البيانات غير المحدودة مخزّنة في الكتالوج كـ 1000 جيجا
const UNL = 1000;
const gbt = (p: { gb: number }) => (p.gb >= UNL ? "بيانات غير محدودة" : n(p.gb) + " جيجا");
const ad = (text: string) => text.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
// لوحة المحكّمين تتكلم بصوت النموذج: يصف ما رصده من المستخدم وما تعلّمه، لا يخاطب العميل.
const voice: [RegExp, string][] = [
  [/^أضفتها للمقارنة في هالجلسة$/, "رصدت: المستخدم أضافها للمقارنة"],
  [/^فتحت تفاصيل الباقة$/, "رصدت: المستخدم فتح تفاصيلها"],
  [/^رجعت لبطاقتها وتوقفت عندها$/, "رصدت: المستخدم رجع لها وتوقف عندها"],
  [/^وقفت تقرأها (.+) ثانية$/, "رصدت: المستخدم وقف يقرأها $1 ثانية"],
  [/^سعرها قريب من الباقات اللي تصفّحتها$/, "تعلّمت: سعرها قريب من الباقات اللي تصفّحها المستخدم"],
  [/^ترتيب النموذج حسب مواصفات الباقة وإشارات الجلسة$/, "ما رصدت تفاعلًا معها، فقيّمتها من مواصفاتها وسلوك الجلسة"],
  [/^اخترت توفير السعر$/, "المستخدم اختار التوفير في المفاضلة، فقدّمتها"],
  [/^اخترت بيانات أكثر$/, "المستخدم اختار بيانات أكثر في المفاضلة، فقدّمتها"],
  [/^ترتيب أولي حسب السعر$/, "ما عندي إشارة عنها للحين، فرتّبتها بالسعر"],
  [/قلت «/g, "المستخدم قال «"],
  [/من تصفحك لـ«/g, "من تصفّح المستخدم لـ«"],
  [/لأهلك برا/g, "لأهل المستخدم برا"],
  [/استخدامك/g, "استخدام المستخدم"],
  [/ميزانيتك/g, "ميزانية المستخدم"],
  [/تشتريها له/g, "يشتريها المستخدم لغيره"],
];
const machine = (reason: string) => voice.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), reason);
const el = (id: string) => document.getElementById(id)!;
const btn = (action: string, label: string, value = "", cls = "", extra = "") =>
  `<button class="${cls}" data-action="${action}" data-value="${value}" ${extra}>${label}</button>`;

const operatorColor: Record<string, string> = {
  stc: "#4f008c",
  موبايلي: "#0a6ebd",
  زين: "#1a1a1a",
  سلام: "#00a19a",
  فيرجن: "#e10a0a",
  ليبارا: "#0072bc",
  "ريد بُل": "#db0a40",
};
const sections: Record<string, string> = {
  data: "البيانات",
  calls: "المكالمات",
  international: "الدولي",
  social: "السوشل",
  price: "السعر والشروط",
};
const eventLabel: Record<string, string> = {
  session_start: "بدأت الجلسة",
  question_shown: "ظهر سؤال",
  question_answered: "جاوب",
  question_back: "رجع لسؤال",
  questions_skipped: "تخطّى الأسئلة",
  questions_restarted: "بدأ أسئلة الاختيار",
  plan_list_viewed: "فتح قائمة الباقات",
  plan_impression: "شاف بطاقة",
  plan_card_view_ended: "غابت البطاقة",
  plan_card_dwell: "وقف عند بطاقة",
  plan_card_revisited: "رجع لبطاقة",
  plan_opened: "فتح باقة",
  plan_detail_opened: "فتح قسم",
  plan_dwell: "قرأ الباقة",
  compare_added: "أضاف للمقارنة",
  compare_removed: "شال من المقارنة",
  tradeoff_selected: "حدّد أولويته في المفاضلة",
  plan_search: "بحث عن باقة",
  compare_viewed: "فتح المقارنة",
  plan_saved: "حفظ باقة",
  filter_applied: "صفّى الباقات",
  sort_changed: "غيّر الترتيب",
  scroll_depth: "نزل في القائمة",
  why_opened: "سأل ليش تناسبه",
  checkout_started: "بدأ الشراء",
  purchase_clicked: "اشترى (تجريبي)",
  session_end: "انتهت الجلسة",
  section_closed: "قفل قسم",
  store_back: "رجع للباقات",
  source_opened: "فتح مصدر السعر",
  session_exported: "صدّر الجلسة",
};
// أحداث كثيرة التكرار نخفيها من السجل المعروض، وتبقى في الملف المصدَّر.
const quiet = new Set(["plan_impression", "plan_card_view_ended", "question_shown", "scroll_depth", "session_start"]);

let session = createSession();
let answers: Answer[] = [];
let question = questions[0];
let screen = "questions";
let entered = 0;
let result: SessionScore = scoreSession([], [], catalog);
let previous: string[] = [];
let lastChange = "";
type Impact = { what: string; plan: string; from: number; to: number; entered: number; range?: string };
let impact: Impact | null = null;
let tradeoff: Tradeoff | undefined;
let tradeoffPriority: keyof Tradeoff | undefined;
const seenCards = new Set<string>();
let selected = "";
let position = 0;
let section = "";
let why = false;
let filter = "الكل";
let sort = "match";
let query = "";
let category = "all";
let listScroll = 0;
const compare = new Set<string>();
const saved = new Set<string>();
const comparePositions = new Map<string, number>();
let stopObserving: (() => void) | undefined;
let depths = new Set<number>();
let active = true;

const explainHtml = `
  <section class="exhibit lead">
    <header class="ex-head"><span class="ex-no">المشكلة</span><h2>العميل الجديد يختار باقته بالسعر أو بالعادة، لأن ما عنده سجل استخدام يدلّه</h2></header>
    <p class="prose">التحدي ١٫١ في Telethon يسأل: كيف نفهم احتياج كل عميل ونرشّح له الباقة الأنسب والأوفر <b>قبل الشراء</b>، حتى بدون بيانات استخدام سابقة؟ جواب سبّاق: نتعلّم من سلوكه داخل المتجر نفسه، لحظة بلحظة.</p>
  </section>
  <section class="exhibit">
    <header class="ex-head"><span class="ex-no">الشكل أ</span><h2>أربع خطوات من أول ضغطة إلى التوصية، وتتكرّر مع كل إشارة جديدة</h2></header>
    <ol class="flow">
      <li class="flow-step">
        <div class="flow-node"><span class="flow-ico"><svg viewBox="0 0 24 24"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.5L4.3 15a1.5 1.5 0 0 1 2.4-1.8L9 15.5"/><path d="M5 5l-1.5-1.5M8.5 2.5V1M3 8.5H1.5"/></svg></span><span class="flow-no">١</span></div>
        <h3>نلتقط الإشارات</h3>
        <p>من ٤ إلى ٦ أسئلة اختيارية حسب الفرع، وكل توقف أو فتح أو مقارنة أو حفظ يُسجَّل كحدث.</p>
        <div class="flow-ex"><small>مثال</small>توقف ٤ ثوانٍ عند «سوا فليكس ٦٥»</div>
      </li>
      <li class="flow-step">
        <div class="flow-node"><span class="flow-ico"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg></span><span class="flow-no">٢</span></div>
        <h3>نبني ملف العميل</h3>
        <p>نحوّل الإشارات إلى صفات بالنقاط: سوشل، بيانات، دولي، مكالمات، ميزانية.</p>
        <div class="flow-ex"><small>مثال</small>سوشل ٣ · ميزانية محدودة ٦</div>
      </li>
      <li class="flow-step">
        <div class="flow-node"><span class="flow-ico"><svg viewBox="0 0 24 24"><path d="M4 6h10M4 12h7M4 18h4"/><path d="M18 4v16m0 0-3-3m3 3 3-3"/></svg></span><span class="flow-no">٣</span></div>
        <h3>نرتّب بالنموذج</h3>
        <p>XGBoost يقيّم كل باقة ويعيد ترتيب الكتالوج كله بعد كل إشارة.</p>
        <div class="flow-ex"><small>مثال</small>«سوا فليكس ٦٥» ← المركز ١</div>
      </li>
      <li class="flow-step last">
        <div class="flow-node"><span class="flow-ico"><svg viewBox="0 0 24 24"><path d="M12 2.5 14.6 5l3.5-.2.6 3.4 2.8 2.1-1.6 3.1.9 3.4-3.3 1.2-1.7 3.1-3.2-1.4-3.2 1.4-1.7-3.1-3.3-1.2.9-3.4L3.4 10.3l2.8-2.1.6-3.4L10.4 5z"/><path d="m8.5 12 2.4 2.4 4.6-4.8"/></svg></span><span class="flow-no">٤</span></div>
        <h3>نوصي ونشرح</h3>
        <p>أفضل ٣ باقات، ومع كل وحدة سبب بلغة العميل.</p>
        <div class="flow-ex"><small>مثال</small>«تناسبك: فتحت تفاصيلها وسعرها قريب مما تصفّحت»</div>
      </li>
    </ol>
  </section>
  <section class="exhibit">
    <header class="ex-head"><span class="ex-no">الشكل ب</span><h2>وش يشوف النموذج عن كل باقة</h2></header>
    <div class="feature-grid">
      <div><b>عن الباقة</b><span>السعر</span><span>حجم البيانات</span><span>حصة مشغّلها من تصفّح العميل</span></div>
      <div><b>عن تفاعل العميل معها</b><span>مدة التوقف عندها</span><span>مرات الفتح</span><span>الإضافة للمقارنة</span><span>الوقت منذ آخر تفاعل</span></div>
      <div><b>عن قربها مما يبحث عنه</b><span>بعدها عن السعر المرجّح</span><span>بعدها عن حجم البيانات المرجّح</span><span>عدد الإشارات في الجلسة</span></div>
    </div>
    <p class="source">التفاعلات الأقدم يقلّ وزنها تدريجيًا، فآخر ما تصفّحه العميل يأثّر أكثر.</p>
  </section>
  <section class="exhibit">
    <header class="ex-head"><span class="ex-no">الشكل ج</span><h2>النماذج داخل الديمو وما تعلّمت منه، بصراحة</h2></header>
    <table class="facts">
      <thead><tr><th>النموذج</th><th>تعلّم من</th><th>النتيجة</th></tr></thead>
      <tbody>
        <tr><th>ترتيب الباقات<small>XGBoost · ١٢٠ شجرة</small></th><td>جلسات تصفّح <b>محاكاة</b> على كتالوج الباقات</td><td>يشتغل في المتصفح مباشرة. ما اختبرناه على عملاء حقيقيين للحين.</td></tr>
        <tr><th>نموذج نية الشراء<small>XGBoost · ٦٥ شجرة</small></th><td>RetailRocket: ٢٬٧٥٦٬١٠١ حدث تصفّح وسلة وشراء</td><td>قبل أول إضافة للسلة: يصيب المنتج الصحيح أولًا في ٧٩٫٥٪، <b>مثل</b> قاعدة «آخر منتج شافه». تحسّن بسيط في ترتيب أول ٣ (٠٫٩٠٠ مقابل ٠٫٨٩٤).</td></tr>
        <tr><th>نية الشراء من التصفّح<small>Diginetica · CIKM 2016</small></th><td>١٬٤٧٧ جلسة تدريب و٣٧٣ جلسة اختبار من متجر إلكتروني</td><td>يصيب المنتج المشترى أولًا في ٦١٫٧٪، مقابل ٥٩٫٢٪ لـ«الأكثر مشاهدة» و٥٦٫٦٪ لـ«آخر مشاهدة».</td></tr>
        <tr><th>مفاضلة مواصفات الباقة<small>XGBoost · بيانات Ogbo وزملائه</small></th><td>تجربة اختيار باقات جوال في نيجيريا: ٣٨٨ مشارك، اختبار على ٧٨ مشارك ما شافهم النموذج</td><td>بين باقتين يصيب اختيار الشخص في ٦٦٫٥٪، مقابل ٦٢٫٠٪ لقاعدة «اختر الأرخص». وزنه في الترتيب محدود لأنه من سوق ثاني.</td></tr>
      </tbody>
    </table>
    <p class="source">المصادر: training/retailrocket-metrics.json · src/data/diginetica-intent.json · src/data/telecom-choice-ranker.json. RetailRocket بترخيص CC BY-NC-SA 4.0 (غير تجاري)، وOgbo وزملاؤه بترخيص CC BY 4.0.</p>
  </section>
  <section class="exhibit">
    <header class="ex-head"><span class="ex-no">حدود</span><h2>وش ما نقوله عن سبّاق</h2></header>
    <ul class="limits">
      <li>نموذج ترتيب الباقات متدرّب على بيانات محاكاة، مو على سلوك عملاء حقيقيين.</li>
      <li>بعض الأسعار تقريبية، وعليها شارة «سعر تقريبي» في المتجر.</li>
      <li>بيانات RetailRocket للاستخدام غير التجاري. أي إطلاق تجاري يحتاج بيانات المشغّل نفسه.</li>
      <li>نموذج مفاضلة المواصفات تعلّم من اختيارات معلنة في استبيان بنيجيريا، مو من مشتريات حقيقية في السعودية.</li>
    </ul>
  </section>`;

const mark = '<span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>';
el("app").innerHTML = `
<header>
  <div class="brand">${mark}<b>سبّاق</b><span>مختبر توصية الباقات</span></div>
  <div class="actions">${btn("questions", "أسئلة الاختيار")}${btn("export", "تصدير الجلسة")}${btn("reset", "جلسة جديدة", "", "light")}<a class="judge-jump" href="#judges">لوحة الحكّام</a></div>
</header>
<main>
  <div class="phone-col" dir="rtl"><p class="pane-label"><span>٠١</span>تجربة العميل</p>
  <div class="handset">
    <i class="hw hw-action"></i><i class="hw hw-vol-up"></i><i class="hw hw-vol-down"></i><i class="hw hw-power"></i><i class="hw hw-camera"></i>
    <aside id="store" class="device" dir="rtl" aria-label="متجر الباقات" tabindex="-1">
      <div class="statusbar" dir="ltr" aria-hidden="true"><b id="clock"></b><span class="island"></span><span class="sb-icons"><i class="sig"><i></i><i></i><i></i><i></i></i><i class="wifi"></i><i class="batt"><i></i></i></span></div>
      <div id="phone"></div>
      <div id="tray"></div>
      <span class="home-bar" aria-hidden="true"></span>
    </aside>
  </div></div>
  <article id="judges" dir="rtl" aria-label="لوحة الحكّام" tabindex="-1">
    <a class="judge-jump judge-return" href="#store">الرجوع للمتجر</a>
    <nav class="tabs" role="tablist" aria-label="أقسام اللوحة">
      <button role="tab" data-action="tab" data-value="live" aria-selected="true" class="on"><span>٠٢</span>الخوارزمية مباشرة</button>
      <button role="tab" data-action="tab" data-value="explain" aria-selected="false"><span>٠٣</span>كيف يشتغل سبّاق</button>
    </nav>
    <div id="tab-live" class="tab-body">
    <section id="status" class="status" aria-live="polite"></section>
    <section id="impact" class="impact" aria-live="polite"></section>
    <section class="exhibit">
      <header class="ex-head"><span class="ex-no">الشكل ١ · لوحة الترتيب</span><h2 id="board-title"></h2></header>
      <div id="board" class="board"></div>
      <p class="source" id="board-source"></p>
    </section>
    <div id="profile-row" class="grid g-tree">
      <section class="exhibit">
        <header class="ex-head"><span class="ex-no">الشكل ٢</span><h2>مسار الأسئلة<small>مرّر على أي جواب يطلع لك وش يضيف</small></h2></header>
        <div id="tree"></div>
      </section>
      <section class="exhibit">
        <header class="ex-head"><span class="ex-no">الشكل ٣</span><h2>ملف الاستخدام<small>كيف يشوف النموذج العميل الحين</small></h2></header>
        <div id="radar"></div>
      </section>
    </div>
    <div id="signals-row" class="grid g-two">
      <section class="exhibit">
        <header class="ex-head"><span class="ex-no">الشكل ٤</span><h2>تراكم الإشارات عبر الجلسة<small>مؤشر نشاط من ١٠٠</small></h2></header>
        <div id="line"></div>
      </section>
      <section class="exhibit">
        <header class="ex-head"><span class="ex-no">الشكل ٥</span><h2>اهتمامه بالمشغّلين<small>فتح وحفظ ومقارنة</small></h2></header>
        <div id="ops"></div>
      </section>
    </div>
    <details class="exhibit log">
      <summary class="ex-head"><span class="ex-no">ملحق</span><h2>سجل الأحداث وأثرها <code id="count"></code></h2></summary>
      <ol id="events" class="events"></ol>
    </details>
    </div>
    <div id="tab-explain" class="tab-body" hidden>${explainHtml}</div>
  </article>
</main>
<div id="tip" role="tooltip"></div>`;
const phone = el("phone");
// ساعة شريط الحالة: وقت الجهاز الحقيقي بصيغة ١٢ ساعة مثل الجوال، وتتحدّث كل دقيقة
const clock = el("clock");
function tick() {
  clock.textContent = new Date().toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?[صم]$/, "");
  setTimeout(tick, 60000 - (Date.now() % 60000));
}
tick();
const tip = el("tip");
document.addEventListener("mouseover", (e) => {
  const t = (e.target as Element).closest?.("[data-tip]") as HTMLElement | SVGElement | null;
  if (!t) return (tip.style.opacity = "0"), undefined;
  tip.textContent = t.getAttribute("data-tip");
  tip.style.opacity = "1";
});
document.addEventListener("mousemove", (e) => {
  tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + "px";
  tip.style.top = e.clientY + 16 + "px";
});
let history: { step: number; value: number; label: string }[] = [];

function track(type: string, payload: Payload = {}) {
  const eventScreen = type.startsWith("plan_card_") || type === "plan_impression" ? "list" : screen;
  session.track(type, eventScreen, payload);
  if (type === "plan_impression" || type === "plan_card_view_ended") return;
  const next = scoreSession(answers, session.events, catalog);
  const old = result.ranking.map((r) => r.planId);
  const topChanged = next.ranking.slice(0, 3).some((r, i) => r.planId !== old[i]);
  const rangeChanged = next.priceInterest?.center !== result.priceInterest?.center;
  const planId = String(payload.plan_id ?? "");
  if (type === "tradeoff_selected" || behavioralEvents.has(type) && (topChanged || rangeChanged)) {
    previous = old;
    const before = old.indexOf(planId);
    const after = next.ranking.findIndex(r => r.planId === planId);
    const move = before >= 0 && after >= 0 && before !== after
      ? ` · المركز ${n(before + 1)} ← ${n(after + 1)}` : "";
    lastChange = [eventLabel[type], P(planId)?.name].filter(Boolean).join(" · ") + move;
  } else if (topChanged) {
    previous = old;
  }
  if (topChanged && !quiet.has(type)) {
    const nextIds = next.ranking.map((r) => r.planId);
    // أكبر صعود داخل أفضل ثلاث: هو اللي نحكيه كقصة السبب والنتيجة
    const movers = nextIds.slice(0, 3).map((id, to) => ({ id, to, from: old.indexOf(id) }))
      .sort((x, y) => (y.from - y.to) - (x.from - x.to));
    const star = movers.find((m) => m.id === planId && m.from !== m.to) ?? movers[0];
    const answerLabel = payload.question_id ? Q(String(payload.question_id))?.options.find((o) => o.id === payload.option_id)?.label : undefined;
    const what = ["المستخدم " + (eventLabel[type] ?? type), planId ? "«" + ad(P(planId)?.name ?? "") + "»" : answerLabel ? "«" + answerLabel + "»" : ""].filter(Boolean).join(" ");
    impact = {
      what,
      plan: star.id,
      from: star.from,
      to: star.to,
      entered: nextIds.slice(0, 3).filter((id) => old.indexOf(id) > 2).length,
      range: next.priceInterest ? `${n(next.priceInterest.low)}–${n(next.priceInterest.high)} ر.س` : undefined,
    };
  }
  result = next;
  if (!tradeoffPriority)
    tradeoff = result.rankingSource ? findTradeoff(result.ranking.map(row => P(row.planId))) : undefined;
  if (!quiet.has(type) && type !== "section_closed")
    history.push({ step: history.length, value: result.persona.confidence, label: eventLabel[type] ?? type });
  dashboard();
  renderTradeoff();
}

/* ---------- لوحة الحكّام ---------- */

function dashboard() {
  const p = result.persona;
  const traits = Object.entries(result.traits)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const top = result.ranking[0];
  const topPlan = top ? P(top.planId) : undefined;
  const answered = answers.length;
  const signals = session.events.filter((event) => behavioralEvents.has(event.type)).length;
  const learned = Boolean(result.rankingSource);
  const eligible = catalog.filter((plan) => !result.excluded.some((e) => e.planId === plan.id));
  const byPrice = [...eligible].sort((a, b) => a.price - b.price);
  const cheapest = byPrice[0];

  const price = result.priceInterest;
  const cold = !answered && !signals;
  const mode = learned ? 2 : answered ? 1 : 0;
  const priceRank = new Map(byPrice.map((plan, i) => [plan.id, i]));
  const top3 = result.ranking.slice(0, 3).map((r) => r.planId);
  const notCheapest = top3.filter((id) => (priceRank.get(id) ?? 0) > 2).length;

  const takeaway = cold
    ? "ما عندي أي إشارة عن المستخدم للحين، فأرتّب بالسعر. أول جواب أو أول توقف عند باقة أتعلّم منه."
    : topPlan
      ? `أرشّح للمستخدم «${ad(topPlan.name)}» بـ ${money(topPlan.price)} ر.س · ${gbt(topPlan)}${cheapest && cheapest.id !== topPlan.id ? `، مع إن أرخص باقة ${money(cheapest.price)} ر.س` : "، وهي أرخص باقة مؤهلة"}.`
      : "";
  const modes = ["بالسعر", "بالإجابات", result.rankingSource === "hybrid" ? "الإجابات + السلوك" : "بالسلوك · XGBoost"];
  el("status").innerHTML = `
    <div class="st-head">
      <div>
        <small>جلسة #${session.session_id.slice(0, 6).toUpperCase()}</small>
        <h1>${p.title}</h1>
      </div>
      <div class="mode" role="img" aria-label="المحرّك يرتّب الحين ${modes[mode]}">
        <span class="mode-label">أرتّب الحين</span>
        <div class="mode-track">${modes.map((m, i) => `<span class="${i === mode ? "on" : i < mode ? "past" : ""}">${m}</span>`).join("")}</div>
      </div>
    </div>
    <p class="takeaway">${takeaway}</p>
    ${cold
      ? `<div class="cold-actions">${btn("questions", "ابدأ الأسئلة", "", "cta")}<span>أو افتح أي باقة في الجوال وشوف الترتيب يتحرّك</span></div>`
      : `<div class="st-meta">
          <span><b>${n(answered)}</b> إجابات</span>
          <span><b>${n(signals)}</b> إشارات سلوكية</span>
          ${price ? `<span>نطاق السعر المرجّح <b>${n(price.low)}–${n(price.high)}</b> ر.س</span>` : ""}
          <span class="traits">${traits.slice(0, 4).map(([k, v]) => `<i>${readable(k)} <b>${n(v)}</b></i>`).join("")}</span>
        </div>`}`;

  // آخر إشارة غيّرت الترتيب: سبب ← نتيجة
  if (impact && !cold) {
    const plan = P(impact.plan);
    const moved = impact.from === -1 ? "دخلت أفضل ثلاث" : impact.from > impact.to ? `صعدت من المركز ${n(impact.from + 1)} إلى ${n(impact.to + 1)}` : `صارت في المركز ${n(impact.to + 1)}`;
    el("impact").hidden = false;
    el("impact").innerHTML = `
      <span class="im-label">آخر شي تعلّمته وغيّر الترتيب</span>
      <div class="im-flow">
        <div class="im-cause"><small>رصدت</small><b>${impact.what}</b></div>
        <span class="im-arrow" aria-hidden="true"></span>
        <div class="im-effect"><small>فغيّرت</small><b>«${ad(plan.name)}» ${moved}</b>${impact.entered > 1 ? `<span>و${n(impact.entered - 1)} باقة ثانية دخلت أفضل ثلاث</span>` : ""}${impact.range ? `<span>نطاق السعر المرجّح صار ${impact.range}</span>` : ""}</div>
      </div>`;
  } else {
    el("impact").hidden = true;
  }

  // لوحة الترتيب: ترتيب سبّاق، وجنب كل باقة ترتيبها لو رتّبنا بالسعر
  el("board-title").textContent = cold
    ? "قبل أي إشارة، ترتيب سبّاق هو نفسه الترتيب بالسعر"
    : notCheapest
      ? `${n(notCheapest)} من أفضل ثلاث ما كانت بتظهر لو رتّبنا بالسعر`
      : "أفضل ثلاث هي نفسها الأرخص، بس مرتّبة حسب ما يناسب العميل";
  el("board").innerHTML = `
    <div class="bd-row bd-head"><span>#</span><span>الباقة</span><span>الملاءمة</span><span>بالسعر</span><span>الحركة</span></div>
    ${result.ranking.slice(0, 6).map((r, i) => {
      const plan = P(r.planId);
      const pr = priceRank.get(r.planId) ?? 0;
      const before = previous.indexOf(r.planId);
      const move = !previous.length || before === i ? '<i class="flat">—</i>'
        : before === -1 ? '<i class="up">جديد</i>'
        : before > i ? `<i class="up">▲ ${n(before - i)}</i>` : `<i class="down">▼ ${n(i - before)}</i>`;
      const fit = cold ? "" : `<span class="fit"><span class="fit-bar"><i style="width:${Math.max(3, r.match)}%"></i></span><b>${n(r.match)}</b></span>`;
      return `<div class="bd-row ${i < 3 ? "top" : ""} ${i === 0 ? "first" : ""} ${previous.length && before !== i ? "moved" : ""}" data-plan-id="${r.planId}">
        <span class="bd-pos">${n(i + 1)}</span>
        <span class="bd-plan"><b>${ad(plan.name)}</b><small>${plan.operator} · ${gbt(plan)} · ${money(plan.price)} ر.س</small>
          ${i < 3 && !cold ? `<span class="why">${r.reasons.slice(0, 2).map((x) => `<em>${ad(machine(x))}</em>`).join("")}</span>` : ""}</span>
        <span class="bd-fit">${fit || '<span class="muted">—</span>'}</span>
        <span class="bd-price ${pr > 2 && i < 3 ? "diff" : ""}">${n(pr + 1)}</span>
        <span class="bd-move">${move}</span>
      </div>`;
    }).join("")}`;
  const byReason = result.excluded.reduce<Record<string, number>>((m, e) => ((m[e.reason] = (m[e.reason] ?? 0) + 1), m), {});
  el("board-source").textContent =
    `«بالسعر» = ترتيب الباقة لو رتّبنا من الأرخص. «الملاءمة» = ${learned ? "تقييم نموذج XGBoost من ١٠٠" : "نسبة تطابق الباقة مع صفات العميل"}. ` +
    `الكتالوج: ${n(catalog.length)} باقة من ${n(new Set(catalog.map((plan) => plan.operator)).size)} مشغّلين` +
    (result.excluded.length ? ` · استبعدنا ${Object.entries(byReason).map(([r, c]) => r + " (" + n(c) + ")").join("، ")}.` : ".");

  el("profile-row").hidden = cold;
  el("signals-row").hidden = cold;
  el("tree").innerHTML = answerTree(questions, answers, screen === "questions" ? question.id : null);
  el("radar").innerHTML = radar(result.traits);
  el("line").innerHTML = confidenceLine(history);
  const interest: Record<string, number> = {};
  for (const e of session.events)
    if (["plan_opened", "plan_detail_opened", "plan_saved", "compare_added", "why_opened", "checkout_started"].includes(e.type) && e.payload.plan_id) {
      const op = P(String(e.payload.plan_id)).operator;
      interest[op] = (interest[op] ?? 0) + 1;
    }
  el("ops").innerHTML = operatorInterest(Object.entries(interest).sort((a, b) => b[1] - a[1]));

  const impacts = new Map(result.impacts.map((x) => [x.seq, x.deltas]));
  const shown = session.events.filter((e) => !quiet.has(e.type));
  el("count").textContent = n(session.events.length) + " حدث";
  el("events").innerHTML = shown
    .slice(-14)
    .reverse()
    .map((e) => {
      const d = impacts.get(e.seq);
      const effect = d
        ? Object.entries(d).map(([k, v]) => `<span class="plus">+${n(v)} ${readable(k)}</span>`).join("")
        : behavioralEvents.has(e.type)
          ? '<span class="none">إشارة للنموذج</span>'
          : e.type === "tradeoff_selected"
          ? '<span class="plus">أولوية صريحة</span>'
          : e.type === "question_answered"
          ? answerEffect(String(e.payload.question_id), String(e.payload.option_id))
          : '<span class="none">بدون أثر</span>';
      return `<li><code>${n(e.seq)}</code><div><b>${eventLabel[e.type] ?? e.type}</b><span>${describe(e.payload)}</span></div><div class="effect">${effect}</div></li>`;
    })
    .join("");
}

function answerEffect(qid: string, oid: string) {
  const t = Q(qid)?.options.find((o) => o.id === oid)?.traits ?? {};
  const parts = Object.entries(t).map(([k, v]) => `<span class="plus">+${n(v)} ${readable(k)}</span>`);
  return parts.join("") || '<span class="none">يحدد الفرع</span>';
}

function describe(p: Payload) {
  const out: string[] = [];
  if (p.plan_id) out.push(ad(P(String(p.plan_id))?.name ?? ""));
  if (p.priority) out.push(p.priority === "saving" ? "التوفير" : "بيانات أكثر");
  if (p.section) out.push(sections[String(p.section)] ?? "");
  if (p.question_id) {
    const q = Q(String(p.question_id));
    const o = q?.options.find((x) => x.id === p.option_id);
    out.push(o ? q.text + " ← " + o.label : q?.text ?? "");
  }
  if (p.list_position) out.push("ترتيبها " + n(Number(p.list_position)));
  if (p.seconds !== undefined) out.push(n(Number(p.seconds)) + " ثانية");
  if (p.value) out.push(String(p.value));
  if (p.sort_by) out.push(p.sort_by === "price" ? "الأقل سعرًا" : "الأنسب لك");
  return out.filter(Boolean).join(" · ");
}

/* ---------- «ليش هذي تناسبني؟»: أسباب تقارن الباقة باحتياج العميل، مو بتصرّفه ---------- */

const answerOf = (...ids: string[]) => answers.find((a) => ids.includes(a.question_id));
const labelOf = (a?: Answer) => (a ? Q(a.question_id)?.options.find((o) => o.id === a.option_id)?.label ?? "" : "");
// تقديرات أولية لاحتياج ٢٨ يوم من إجابات الساعات والمكالمات (تحتاج معايرة ببيانات حقيقية)
const gbNeed: Record<string, number> = { lt1: 5, h1_2: 10, h3_4: 25, gt4: 50 };
const minutesNeed: Record<string, number> = { none: 0, c1_3: 250, c4_10: 800, gt10: 1500 };
const budgetCap: Record<string, number> = { lt50: 50, b50_89: 89, b90_149: 149 };
const planMinutes = (plan: Plan) => /غير محدودة/.test(plan.calls) ? Infinity : /بدون/.test(plan.calls) ? 0 : Number(plan.calls.match(/\d+/)?.[0] ?? 0);
const hasIntl = (plan: Plan) => (plan.traits["دولي"] ?? 0) > 0 || /\d+\s*دقيقة دولية/.test(plan.international);

function fitFor(plan: Plan) {
  const good: string[] = [];
  const warn: string[] = [];
  const data = answerOf("q_data", "q_data_other");
  const calls = answerOf("q_calls", "q_calls_other");
  const intl = answerOf("q_intl", "q_intl_other");
  const budget = answerOf("q_budget");
  const who = answerOf("q_for")?.option_id;
  const you = who && who !== "self" ? "استخدامه" : "استخدامك";

  if (data) {
    const need = gbNeed[data.option_id];
    if (plan.gb >= need) good.push(`${gbt(plan)} لـ${n(plan.days)} يوم تغطي ${you} للنت برا الواي فاي (${labelOf(data)} باليوم)`);
    else warn.push(`${gbt(plan)} ممكن ما تكفي ${labelOf(data)} نت باليوم`);
  }
  if (calls && calls.option_id !== "none") {
    const mins = planMinutes(plan);
    if (mins >= minutesNeed[calls.option_id]) good.push(`${ad(plan.calls)}، تكفي ${labelOf(calls)} باليوم`);
    else warn.push(mins ? `${ad(plan.calls)} ممكن ما تكفي ${labelOf(calls)} باليوم` : "ما فيها مكالمات عادية");
  }
  if (intl && !["no", "apps", "rarely"].includes(intl.option_id)) {
    if (hasIntl(plan)) good.push(`فيها دقائق دولية (${ad(plan.calls)})`);
    else warn.push("ما فيها دقائق دولية، والاتصال برا بيكون بتكلفة إضافية");
  }
  if (budget) {
    const cap = budgetCap[budget.option_id];
    if (cap === undefined || plan.price <= cap) good.push(`سعرها ${money(plan.price)} ريال، ضمن ميزانيتك (${labelOf(budget)})`);
    else warn.push(`أغلى من ميزانيتك (${labelOf(budget)}) بـ${money(plan.price - cap)} ريال`);
  }
  if (!answers.length && result.priceInterest) {
    const { low, high } = result.priceInterest;
    if (plan.price >= low && plan.price <= high) good.push(`سعرها في نفس نطاق الباقات اللي تقارن بينها (${n(low)}–${n(high)} ريال)`);
  }
  return { good, warn };
}

function whyHtml(plan: Plan) {
  const { good, warn } = fitFor(plan);
  if (!good.length && !warn.length)
    return `<div class="ans why-ans"><p>عشان نقول لك إذا تناسبك، نحتاج نعرف استخدامك.</p>${btn("questions", "جاوب ٤–٦ أسئلة سريعة", "", "link")}</div>`;
  return `<div class="ans why-ans">${good.length ? `<ul class="why-good">${good.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}${warn.length ? `<ul class="why-warn">${warn.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}</div>`;
}

/* ---------- المتجر داخل الجوال ---------- */

function render(html: string, tray = "") {
  stopObserving?.();
  stopObserving = undefined;
  phone.scrollTop = 0;
  phone.innerHTML = html;
  el("tray").innerHTML = tray;
  renderTradeoff();
}

function renderTradeoff() {
  const slot = document.getElementById("tradeoff");
  if (!slot) return;
  if (!tradeoff) {
    slot.replaceChildren();
    delete slot.dataset.state;
    return;
  }
  const state = [tradeoff.saving.id, tradeoff.data.id, tradeoffPriority].join("/");

  if (slot.dataset.state === state) return;
  slot.dataset.state = state;
  slot.innerHTML = tradeoffCard(tradeoff, "tradeoff-title");
}

function tradeoffCard({ saving, data }: Tradeoff, titleId: string) {
  const card = (plan: Plan, priority: keyof Tradeoff, label: string, benefit: string) => {
    const chosen = tradeoffPriority === priority;
    return `<button class="tradeoff-option" data-action="tradeoff" data-value="${priority}" aria-pressed="${chosen}">
      <span class="tradeoff-option-label">${label}${chosen ? " ✓" : ""}</span>
      <strong>${ad(plan.name)}</strong>
      <span>${money(plan.price)} ريال · ${gbt(plan)} · ${n(plan.days)} يوم${plan.approx ? " · السعر تقريبي" : ""}</span>
      <b>${benefit}</b>
    </button>`;
  };
  return `<section class="tradeoff" aria-labelledby="${titleId}">
    <h2 id="${titleId}">مفاضلة من ترشيحاتك</h2>
    <p>قارن السعر والبيانات حسب مدة كل باقة.${saving.approx || data.approx ? " فرق السعر تقريبي." : ""}</p>
    <div class="tradeoff-options">
      ${card(saving, "saving", "أبي أوفّر", `وفّر ${money(data.price - saving.price)} ريال`)}
      ${card(data, "data", "أبي بيانات أكثر", `${data.gb >= UNL ? "بيانات غير محدودة" : "+" + n(data.gb - saving.gb) + " جيجا"} مقابل ${money(data.price - saving.price)} ريال زيادة`)}
    </div>
    <p class="tradeoff-status" role="status">${tradeoffPriority ? `ترشيحك الأول الحين «${ad((tradeoffPriority === "saving" ? saving : data).name)}» حسب اختيارك.` : ""}</p>
  </section>`;
}

// عدد الأسئلة المتبقية في أطول فرع من هنا، عشان شريط التقدّم يقول الحقيقة
function remaining(q: Question): number {
  return 1 + Math.max(0, ...q.options.map((o) => (o.next ? remaining(Q(o.next)) : 0)));
}

function ask(q: Question) {
  screen = "questions";
  question = q;
  entered = Date.now();
  const step = answers.length + 1;
  const total = answers.length + remaining(q);
  render(`
    <div class="qhead"><small>نساعدك تختار · سؤال ${n(step)} من ${n(total)}</small>
      <div class="dots">${Array.from({ length: total }, (_, k) => k + 1).map((i) => `<i class="${i < step ? "done" : i === step ? "now" : ""}"></i>`).join("")}</div>
      <h2>${q.text}</h2></div>
    <div class="options">${q.options.map((o, i) => btn("answer", `<span class="key">${n(i + 1)}</span><span>${o.label}</span>`, o.id, "option")).join("")}</div>
    <div class="qfoot">${answers.length ? btn("backq", "→ السابق", "", "link") : "<span></span>"}${btn("skip", "تصفّح كل الباقات", "", "link")}</div>`);
  track("question_shown", { question_id: q.id });
}

function planCard(id: string, pos: number) {
  const p = P(id);
  return `<div class="plan" data-value="${id}" data-pos="${pos}" style="--c:${operatorColor[p.operator] ?? "#334b68"}">
    <div class="top"><span class="op">${p.operator}</span><span class="plan-kind">${kindLabel[planType(p)]}</span></div>
    ${btn("open", ad(p.name), id, "plan-title", `data-pos="${pos}"`)}
    <div class="spec"><strong>${p.gb >= UNL ? "∞" : n(p.gb)}<small> ${p.gb >= UNL ? "غير محدود" : "جيجا"}</small></strong><span>${n(p.days)} يوم</span></div>
    <div class="cadence">${ad(p.calls)}</div>
    <div class="plan-footer"><div class="price">${money(p.price)} <small>ر.س</small>${p.approx ? '<em>سعر تقريبي</em>' : ""}</div>
      ${btn("card-compare", compare.has(id) ? "تمت الإضافة" : "+ قارن", id, "compare-toggle",
        `data-pos="${pos}" aria-pressed="${compare.has(id)}" aria-label="مقارنة ${p.name}"`)}
    </div>
  </div>`;
}

const planType = (plan: Plan) => plan.kind ?? "prepaid";
const kindLabel: Record<string, string> = { prepaid: "مسبق الدفع", postpaid: "مفوتر", data: "بيانات فقط" };
const money = (price: number) => price.toLocaleString("ar-SA", { maximumFractionDigits: 2 });
const searchable = (value: string) => value.toLowerCase().normalize("NFKD")
  .replace(/[\u064b-\u065f]/g, "").replace(/[أإآ]/g, "ا")
  .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));

function populatePlans(recordListView: boolean) {
  const excluded = new Set(result.excluded.map((e) => e.planId));
  let order = [...result.ranking.map((r) => r.planId), ...catalog.map((p) => p.id).filter((id) => excluded.has(id))];
  if (filter !== "الكل") order = order.filter((id) => P(id).operator === filter);
  if (category !== "all") order = order.filter((id) => planType(P(id)) === category);
  const terms = searchable(query.trim()).split(/\s+/).filter(Boolean);
  order = order.filter((id) => {
    const plan = P(id);
    const content = searchable(`${plan.name} ${plan.operator} ${plan.operator === "stc" ? "سوا اس تي سي" : ""} ${plan.gb} جيجا`);
    return terms.every(term => content.includes(term));
  });
  if (sort === "price") order.sort((a, b) => P(a).price - P(b).price);
  if (sort === "price-desc") order.sort((a, b) => P(b).price - P(a).price);
  if (sort === "data") order.sort((a, b) => P(b).gb - P(a).gb);
  stopObserving?.();
  el("plan-count").textContent = `${n(order.length)} باقة`;
  el("plans").innerHTML = order.map((id, index) => planCard(id, index + 1)).join("") ||
    '<p class="store-empty">ما لقينا باقات تطابق البحث والتصفية.</p>';
  depths.clear();
  if (recordListView) track("plan_list_viewed", { plan_ids: order });
  stopObserving = observePlanCards(phone, seenCards, track);
}

function list(restoreScroll = false) {
  screen = "list";
  selected = "";
  why = false;
  section = "";
  const operators = ["الكل", ...new Set(catalog.map((p) => p.operator))];
  const types = [["all", "الكل"], ["prepaid", "مسبق الدفع"], ["postpaid", "مفوتر"], ["data", "بيانات فقط"]];
  const sorts = [["match", "الأنسب لك"], ["price", "السعر من الأقل"], ["price-desc", "السعر من الأعلى"], ["data", "الأكثر بيانات"]];
  const option = ([value, label]: string[], current: string) =>
    `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`;
  render(
    `<div class="storehead">
      <h1>باقات الجوال</h1><p>قارن خياراتك حسب السعر والبيانات والصلاحية.</p>
      <label class="searchbox"><span aria-hidden="true">⌕</span><input id="plan-search" type="search" aria-label="ابحث عن باقة" placeholder="اسم الباقة، المشغّل، أو حجم البيانات" autocomplete="off"></label>
    </div>
    <div class="pills" role="group" aria-label="نوع الباقة">${types.map(([value, label]) => btn("category", label, value, category === value ? "pill on" : "pill", `aria-pressed="${category === value}"`)).join("")}</div>
    <div class="store-toolbar"><span id="plan-count" aria-live="polite"></span>
      <label>المشغّل <select id="operator-filter">${operators.map(name => option([name, name], filter)).join("")}</select></label>
      <label>الترتيب <select id="plan-sort">${sorts.map(item => option(item, sort)).join("")}</select></label>
    </div>
    <div id="tradeoff"></div><div id="plans" class="plans"></div>`,
    trayHtml(),
  );
  (el("plan-search") as HTMLInputElement).value = query;
  populatePlans(true);
  if (restoreScroll) phone.scrollTop = listScroll;
}

function trayHtml() {
  return compare.size ? `<div class="traybar"><span>${n(compare.size)} في المقارنة</span>${btn("compare", "قارن الحين", "", "primary small")}</div>` : "";
}

const meta = () => ({ plan_id: selected, list_position: position });

function field(p: Plan, s: string) {
  return { data: gbt(p) + " لمدة " + n(p.days) + " يوم", calls: p.calls, international: p.international, social: p.social, price: money(p.price) + " ريال" + (p.note ? " · " + p.note : "") }[s];
}

function detail() {
  const p = P(selected);
  const r = result.ranking.find((x) => x.planId === selected);
  const out = result.excluded.find((x) => x.planId === selected);
  render(
    `${btn("back", "→ الباقات", "", "link back")}
    <div class="hero" style="--c:${operatorColor[p.operator] ?? "#444"}"><span class="op">${p.operator}</span><h2>${ad(p.name)}</h2>
      <div class="big"><strong>${p.gb >= UNL ? "∞" : n(p.gb)}</strong><small>${p.gb >= UNL ? "غير محدود" : "جيجا"} · ${n(p.days)} يوم</small></div>
      <div class="price">${money(p.price)} ريال${p.approx ? " · سعر تقريبي" : ""}</div></div>
    <div id="tradeoff"></div>
    ${out ? `<p class="warn">ما رشّحناها لك: ${out.reason}</p>` : ""}
    <div class="acc">${Object.keys(sections)
      .map((s) => btn("section", `<span>${sections[s]}</span><span>${section === s ? "−" : "+"}</span>`, s, "row" + (section === s ? " open" : "")) + (section === s ? `<p class="ans">${field(p, s)}</p>` : ""))
      .join("")}
    ${btn("why", `<span>ليش هذي تناسبني؟</span><span>${why ? "−" : "+"}</span>`, "", "row why" + (why ? " open" : ""))}
    ${why ? whyHtml(p) : ""}</div>
    ${p.url ? `<a class="src" href="${p.url}" target="_blank" rel="noopener" data-action="source">مصدر السعر ↗</a>` : ""}`,
    `<div class="traybar">${btn("save", saved.has(p.id) ? "محفوظة ✓" : "احفظ", "", "ghostbtn small")}${btn("add", compare.has(p.id) ? "المقارنة" : "قارن", "", "ghostbtn small")}${btn("checkout", "اشترِ", "", "primary small")}</div>`,
  );
}

function dwell() {
  if (screen === "plan_detail") track("plan_dwell", { ...meta(), seconds: Math.round((Date.now() - entered) / 100) / 10 });
}

function compareView() {
  dwell();
  screen = "compare";
  const ids = [...compare];
  track("compare_viewed", { plan_ids: ids, list_positions: ids.map((id) => String(comparePositions.get(id) ?? 0)) });
  const rows: [string, (p: Plan) => string][] = [
    ["السعر", (p) => money(p.price) + " ريال"],
    ["البيانات", (p) => gbt(p)],
    ["المدة", (p) => n(p.days) + " يوم"],
    ["المكالمات", (p) => ad(p.calls)],
    ["الدولي", (p) => ad(p.international)],
    ["السوشل", (p) => ad(p.social)],
  ];
  // بدل رقم داخلي ما يفهمه العميل: كم شرط من احتياجه تحققه الباقة، وأيها الأنسب
  const fits = new Map(ids.map((id) => [id, fitFor(P(id))]));
  const known = [...fits.values()].some((f) => f.good.length + f.warn.length > 0);
  const best = known
    ? ids.reduce((a, b) => {
        const fa = fits.get(a)!, fb = fits.get(b)!;
        return fb.good.length - fb.warn.length > fa.good.length - fa.warn.length ? b : a;
      })
    : "";
  if (known)
    rows.push(["يناسب احتياجك", (p) => {
      const f = fits.get(p.id)!;
      const total = f.good.length + f.warn.length;
      const short = (w: string) => /^ما فيها دقائق دولية/.test(w) ? "بدون دقائق دولية" : /ميزانيتك/.test(w) ? "فوق ميزانيتك" : /جيجا/.test(w) ? "بيانات أقل من احتياجك" : /^ما فيها مكالمات/.test(w) ? "بدون مكالمات" : "دقائق أقل من احتياجك";
      return `<b class="fitcount">${n(f.good.length)} من ${n(total)}</b>${f.warn.map((w) => `<small class="fitwarn">! ${short(w)}</small>`).join("")}`;
    }]);
  render(
    `${btn("back", "→ الباقات", "", "link back")}<h2 class="ctitle">المقارنة</h2>
    <div id="tradeoff"></div>
    <table class="cmp"><thead><tr><th></th>${ids.map((id) => `<th class="${id === best ? "best" : ""}">${id === best ? '<span class="best-tag">الأنسب لك</span>' : ""}${ad(P(id).name)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([label, f]) => `<tr><th>${label}</th>${ids.map((id) => `<td class="${id === best ? "best" : ""}">${f(P(id))}</td>`).join("")}</tr>`).join("")}</tbody></table>
    ${known ? "" : `<p class="muted cmp-hint">نقدر نقول لك أي وحدة أنسب لك لو ${btn("questions", "جاوبت أسئلة سريعة", "", "link")}.</p>`}`,
  );
}

function start() {
  active = true;
  session.setAnswers(answers);
  track("session_start", { device: matchMedia("(max-width:700px)").matches ? "mobile" : "desktop" });
  list();
}

function end() {
  if (!active) return;
  stopObserving?.();
  stopObserving = undefined;
  dwell();
  session.end(screen);
  active = false;
}

document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!t) return;
  const a = t.dataset.action;
  const v = t.dataset.value ?? "";
  if (a === "tab") {
    document.querySelectorAll<HTMLElement>("[data-action=tab]").forEach((tab) => {
      const on = tab.dataset.value === v;
      tab.classList.toggle("on", on);
      tab.setAttribute("aria-selected", String(on));
    });
    el("tab-live").hidden = v !== "live";
    el("tab-explain").hidden = v !== "explain";
    return;
  }
  if (a === "questions") {
    answers = [];
    session.setAnswers(answers);
    track("questions_restarted");
    ask(questions[0]);
  } else if (a === "answer") {
    const o = question.options.find((x) => x.id === v)!;
    answers = [...answers, { question_id: question.id, option_id: v }];
    session.setAnswers(answers);
    track("question_answered", { question_id: question.id, option_id: v, seconds: Math.round((Date.now() - entered) / 100) / 10 });
    if (o.next) ask(Q(o.next));
    else list();
  } else if (a === "backq") {
    const last = answers.at(-1)!;
    answers = answers.slice(0, -1);
    session.setAnswers(answers);
    track("question_back", { question_id: last.question_id });
    ask(Q(last.question_id));
  } else if (a === "skip") {
    track("questions_skipped", { question_id: question.id });
    list();
  } else if (a === "open") {
    listScroll = phone.scrollTop;
    selected = v;
    seenCards.add(selected);
    position = Number(t.dataset.pos);
    screen = "plan_detail";
    entered = Date.now();
    section = "";
    why = false;
    track("plan_opened", meta());
    detail();
  } else if (a === "tradeoff") {
    if (!tradeoff || (v !== "saving" && v !== "data") || tradeoffPriority === v) return;
    tradeoffPriority = v;
    track("tradeoff_selected", { priority: v, plan_id: tradeoff[v].id, alternative_id: tradeoff[v === "saving" ? "data" : "saving"].id });
    if (screen === "list" && sort === "match") populatePlans(false);
    document.querySelector<HTMLElement>('#tradeoff [aria-pressed="true"]')?.focus({ preventScroll: true });
  } else if (a === "section") {
    section = section === v ? "" : v;
    track(section ? "plan_detail_opened" : "section_closed", { ...meta(), section: v });
    detail();
  } else if (a === "why") {
    why = !why;
    track(why ? "why_opened" : "section_closed", meta());
    detail();
  } else if (a === "source") {
    track("source_opened", meta());
  } else if (a === "save") {
    if (!saved.has(selected)) {
      saved.add(selected);
      track("plan_saved", meta());
    }
    detail();
  } else if (a === "add") {
    if (compare.has(selected)) compareView();
    else {
      compare.add(selected);
      comparePositions.set(selected, position);
      track("compare_added", meta());
      detail();
    }
  } else if (a === "compare") compareView();
  else if (a === "back") {
    dwell();
    track("store_back", selected ? meta() : {});
    list(true);
  } else if (a === "category") {
    category = v;
    track("filter_applied", { filter: "category", value: v });
    phone.querySelectorAll<HTMLElement>("[data-action=category]").forEach(button => {
      const current = button.dataset.value === category;
      button.classList.toggle("on", current);
      button.setAttribute("aria-pressed", String(current));
    });
    populatePlans(true);
  } else if (a === "card-compare") {
    if (compare.delete(v)) {
      comparePositions.delete(v);
      track("compare_removed", { plan_id: v });
    } else {
      compare.add(v);
      comparePositions.set(v, Number(t.dataset.pos));
      track("compare_added", { plan_id: v, list_position: Number(t.dataset.pos) });
    }
    t.setAttribute("aria-pressed", String(compare.has(v)));
    t.textContent = compare.has(v) ? "تمت الإضافة" : "+ قارن";
    el("tray").innerHTML = trayHtml();
  } else if (a === "checkout") {
    dwell();
    screen = "checkout";
    track("checkout_started", meta());
    const p = P(selected);
    render(
      `${btn("back", "→ الباقات", "", "link back")}<h2 class="ctitle">تأكيد الشراء</h2>
      <div class="hero" style="--c:${operatorColor[p.operator] ?? "#444"}"><span class="op">${p.operator}</span><h2>${ad(p.name)}</h2><div class="price">${money(p.price)} ريال</div></div>
      <p class="muted">محاكاة. ما فيه دفع حقيقي.</p>`,
      `<div class="traybar">${btn("buy", "تأكيد الشراء التجريبي", "", "primary")}</div>`,
    );
  } else if (a === "buy") {
    track("purchase_clicked", { ...meta(), price: P(selected).price });
    screen = "complete";
    render(`<div class="complete"><div class="check">✓</div><h2>تمت تجربة الشراء</h2><p>${P(selected).name}</p>${btn("back", "رجوع للباقات", "", "primary")}</div>`);
  } else if (a === "export") {
    track("session_exported");
    session.download();
  } else if (a === "reset") {
    end();
    session = createSession();
    answers = [];
    question = questions[0];
    selected = "";
    filter = "الكل";
    sort = "match";
    category = "all";
    query = "";
    listScroll = 0;
    compare.clear();
    saved.clear();
    comparePositions.clear();
    seenCards.clear();
    previous = [];
    lastChange = "";
    impact = null;
    tradeoff = undefined;
    tradeoffPriority = undefined;
    history = [];
    result = scoreSession([], [], catalog);
    start();
  }
});

phone.addEventListener("input", (event) => {
  const input = event.target as HTMLInputElement;
  if (input.id !== "plan-search" || event instanceof InputEvent && event.isComposing) return;
  query = input.value;
  populatePlans(false);
});

phone.addEventListener("change", (event) => {
  const input = event.target as HTMLSelectElement | HTMLInputElement;
  if (input.id === "operator-filter") {
    filter = input.value;
    track("filter_applied", { filter: "operator", value: filter });
  } else if (input.id === "plan-sort") {
    sort = input.value;
    track("sort_changed", { sort_by: sort });
  } else if (input.id === "plan-search") {
    if (screen === "list") track("plan_search", { results: el("plans").querySelectorAll(".plan").length });
    return;
  } else return;
  populatePlans(true);
});

phone.addEventListener("scroll", () => {
  if (screen !== "list" || phone.scrollHeight <= phone.clientHeight) return;
  const pct = (100 * (phone.scrollTop + 1)) / (phone.scrollHeight - phone.clientHeight);
  for (const d of [25, 50, 75, 100])
    if (pct >= d && !depths.has(d)) {
      depths.add(d);
      track("scroll_depth", { percent: d });
    }
});
window.addEventListener("pagehide", end);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
start();
