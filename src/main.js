import tree from "./data/questions.json" with { type: "json" };
import inventory from "./data/catalog.json" with { type: "json" };
import { scoreSession } from "./lib/persona/engine.js";
import { behavioralEvents } from "./lib/persona/behavior.js";
import { findTradeoff, isTradeoffSignal,               } from "./lib/persona/tradeoff.js";
import { observePlanCards } from "./lib/browse.js";
import { createSession } from "./lib/session.js";
import { answerTree, radar, matchBars, confidenceLine, operatorInterest } from "./lib/charts.js";
import { readable,                                                                        } from "./lib/persona/types.js";

const questions = tree              ;
const catalog = inventory                     ;
const Q = (id        ) => questions.find((q) => q.id === id) ;
const P = (id        ) => catalog.find((p) => p.id === id) ;
const n = (x        ) => x.toLocaleString("ar-SA", { maximumFractionDigits: 1 });
const el = (id        ) => document.getElementById(id) ;
const btn = (action        , label        , value = "", cls = "", extra = "") =>
  `<button class="${cls}" data-action="${action}" data-value="${value}" ${extra}>${label}</button>`;

const operatorColor                         = {
  stc: "#4f008c",
  موبايلي: "#0a6ebd",
  زين: "#1a1a1a",
  سلام: "#00a19a",
  فيرجن: "#e10a0a",
  ليبارا: "#0072bc",
  "ريد بُل": "#db0a40",
};
const sections                         = {
  data: "البيانات",
  calls: "المكالمات",
  international: "الدولي",
  social: "السوشل",
  price: "السعر والشروط",
};
const eventLabel                         = {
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
let answers           = [];
let question = questions[0];
let screen = "questions";
let entered = 0;
let result               = scoreSession([], [], catalog);
let previous           = [];
let lastChange = "";
let tradeoff                      ;
let tradeoffPriority                            ;
const seenCards = new Set        ();
let selected = "";
let position = 0;
let section = "";
let why = false;
let filter = "الكل";
let sort = "match";
let query = "";
let category = "all";
let listScroll = 0;
const compare = new Set        ();
const saved = new Set        ();
const comparePositions = new Map                ();
let stopObserving                          ;
let depths = new Set        ();
let active = true;

const mark = '<span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>';
el("app").innerHTML = `
<header>
  <div class="brand">${mark}<b>سبّاق</b><span>مختبر التوصيات</span></div>
  <div class="actions">${btn("questions", "أسئلة الاختيار")}${btn("export", "تصدير الجلسة")}${btn("reset", "جلسة جديدة", "", "light")}<a class="judge-jump" href="#judges">لوحة الحكّام</a></div>
</header>
<main>
  <aside id="store" class="device" dir="rtl" aria-label="متجر الباقات" tabindex="-1">
    <div id="phone"></div>
    <div id="tray"></div>
  </aside>
  <article id="judges" dir="rtl" aria-label="لوحة الحكّام" tabindex="-1">
    <a class="judge-jump judge-return" href="#store">الرجوع للمتجر</a>
    <section id="live-summary" class="card live-summary" aria-live="polite"></section>
    <section class="card"><h2>أفضل ثلاث باقات</h2><div id="ranking"></div><p id="excluded" class="muted"></p></section>
    <section id="persona" class="persona"></section>
    <div id="kpis" class="kpis"></div>
    <section class="card"><h2>مؤشر الترتيب لكل باقة</h2><div id="bars"></div></section>
    <div class="grid g-tree">
      <section class="card"><h2>شجرة الأجوبة<small>مرّر على أي جواب يطلع لك وش يضيف</small></h2><div id="tree"></div></section>
      <section class="card"><h2>ملف الاستخدام<small>نقاط كل محور</small></h2><div id="radar"></div></section>
    </div>
    <div class="grid g-two">
      <section class="card"><h2>تراكم الإشارات عبر الجلسة<small>مؤشر نشاط</small></h2><div id="line"></div></section>
      <section class="card"><h2>اهتمامه بالمشغّلين<small>فتح وحفظ ومقارنة</small></h2><div id="ops"></div></section>
    </div>
    <section class="card"><h2>الأحداث وأثرها <code id="count"></code></h2><ol id="events" class="events"></ol></section>
  </article>
</main>
<dialog id="tradeoff-dialog" dir="rtl" aria-labelledby="tradeoff-dialog-title">
  <div id="tradeoff-prompt"></div>
  ${btn("tradeoff-dismiss", "كمّل تصفّح", "", "link", "autofocus")}
</dialog>
<div id="tip" role="tooltip"></div>`;
const phone = el("phone");
const tradeoffDialog = el("tradeoff-dialog")                     ;
const tip = el("tip");
document.addEventListener("mouseover", (e) => {
  const t = (e.target           ).closest?.("[data-tip]")                                   ;
  if (!t) return (tip.style.opacity = "0"), undefined;
  tip.textContent = t.getAttribute("data-tip");
  tip.style.opacity = "1";
});
document.addEventListener("mousemove", (e) => {
  tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + "px";
  tip.style.top = e.clientY + 16 + "px";
});
let history                                                   = [];

function track(type        , payload          = {}) {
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
  result = next;
  const shouldCheckTradeoff = !tradeoff && isTradeoffSignal(type, payload);
  if (shouldCheckTradeoff) {
    const eligible = new Set(result.ranking.map(row => row.planId));
    tradeoff = findTradeoff(session.events, catalog.filter(plan => eligible.has(plan.id)));
  }
  if (!quiet.has(type) && type !== "section_closed")
    history.push({ step: history.length, value: result.persona.confidence, label: eventLabel[type] ?? type });
  dashboard();
  renderTradeoff();
  if (shouldCheckTradeoff && tradeoff) {
    el("tradeoff-prompt").innerHTML = tradeoffCard(tradeoff, "tradeoff-dialog-title");
    tradeoffDialog.showModal();
  }
}

/* ---------- لوحة الحكّام ---------- */

function dashboard() {
  const p = result.persona;
  const traits = Object.entries(result.traits)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  el("persona").innerHTML = `
    <div class="who"><small>الشخصية الحالية · جلسة #${session.session_id.slice(0, 6).toUpperCase()}</small>
      <h1>${p.title}</h1><p>${p.description}</p></div>
    <div class="chips">${traits.map(([k, v]) => `<span class="chip">${readable(k)} <b>${n(v)}</b></span>`).join("") || '<span class="muted">الصفات تطلع مع أول جواب.</span>'}</div>`;

  const top = result.ranking[0];
  const kpi = (label        , value        , extra = "") => `<div class="kpi"><small>${label}</small><b>${value}</b>${extra}</div>`;
  el("kpis").innerHTML =
    kpi("مؤشر النشاط", n(p.confidence) + " من ١٠٠", `<div class="bar"><i style="width:${p.confidence}%"></i></div>`) +
    kpi("التوصية الأولى", top && (result.rankingSource || tradeoffPriority) ? P(top.planId).name : "—") +
    kpi("أحداث مسجّلة", n(session.events.length), `<span>${n(session.events.filter(event => behavioralEvents.has(event.type)).length)} أحداث سلوكية</span>`) +
    kpi("باقات مستبعدة", n(result.excluded.length), `<span>من ${n(catalog.length)} باقة</span>`);

  el("tree").innerHTML = answerTree(questions, answers, screen === "questions" ? question.id : null);
  el("radar").innerHTML = radar(result.traits);
  el("bars").innerHTML = matchBars(result.ranking.map((r) => ({ name: P(r.planId).name, operator: P(r.planId).operator, match: r.match })));
  el("line").innerHTML = confidenceLine(history);
  const price = result.priceInterest;
  el("live-summary").innerHTML = price
    ? `<div><small>نطاق السعر المرجّح</small><strong>${n(price.low)}–${n(price.high)} ريال</strong></div>
       <div><small>آخر حدث غيّر الترتيب أو النطاق</small><b>${lastChange || "—"}</b></div>
       <span class="model-label">XGBoost · محاكاة باقات + Retailrocket</span>`
    : '<div><small>نطاق السعر المرجّح</small><strong>بانتظار تفاعل</strong></div><span>قف عند باقة أو افتح تفاصيلها لبدء الترشيح.</span>';
  const interest                         = {};
  for (const e of session.events)
    if (["plan_opened", "plan_detail_opened", "plan_saved", "compare_added", "why_opened", "checkout_started"].includes(e.type) && e.payload.plan_id) {
      const op = P(String(e.payload.plan_id)).operator;
      interest[op] = (interest[op] ?? 0) + 1;
    }
  el("ops").innerHTML = operatorInterest(Object.entries(interest).sort((a, b) => b[1] - a[1]));

  el("ranking").innerHTML = result.ranking
    .slice(0, 3)
    .map((r, i) => {
      const plan = P(r.planId);
      const before = previous.indexOf(r.planId);
      const move = !previous.length ? "" : before === -1 ? '<em class="up">جديد</em>' : before > i ? `<em class="up">↑${n(before - i)}</em>` : before < i ? `<em class="down">↓${n(i - before)}</em>` : "";
        return `<div class="rank ${move ? "moved" : ""}" data-plan-id="${r.planId}" data-model-score="${r.score}">
        <span class="pos">${n(i + 1)}</span>
        <div class="body"><div class="title"><b>${plan.name}</b><small style="--c:${operatorColor[plan.operator] ?? "#444"}">${plan.operator}</small>${move}</div>
          <div class="match"><div class="bar"><i style="width:${r.match}%"></i></div><span>${tradeoffPriority && tradeoff?.[tradeoffPriority].id === r.planId ? "اختيارك" : result.rankingSource ? n(r.match) + " مؤشر" : n(r.match) + " تطابق أولي"}</span></div>
          <ul>${r.reasons.map((x) => `<li>${x}</li>`).join("")}</ul></div></div>`;
    })
    .join("");
  const byReason = result.excluded.reduce                        ((m, e) => ((m[e.reason] = (m[e.reason] ?? 0) + 1), m), {});
  el("excluded").textContent = result.excluded.length
    ? "استبعدنا: " + Object.entries(byReason).map(([r, c]) => r + " (" + n(c) + ")").join("، ")
    : "";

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

function answerEffect(qid        , oid        ) {
  const t = Q(qid)?.options.find((o) => o.id === oid)?.traits ?? {};
  const parts = Object.entries(t).map(([k, v]) => `<span class="plus">+${n(v)} ${readable(k)}</span>`);
  return parts.join("") || '<span class="none">يحدد الفرع</span>';
}

function describe(p         ) {
  const out           = [];
  if (p.plan_id) out.push(P(String(p.plan_id))?.name ?? "");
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

/* ---------- المتجر داخل الجوال ---------- */

function render(html        , tray = "") {
  stopObserving?.();
  stopObserving = undefined;
  phone.scrollTop = 0;
  phone.innerHTML = html;
  el("tray").innerHTML = tray;
  renderTradeoff();
}

function renderTradeoff() {
  const slot = document.getElementById("tradeoff");
  if (!slot || !tradeoff) return;
  const state = tradeoffPriority ?? "ask";
  if (slot.dataset.state === state) return;
  slot.dataset.state = state;
  slot.innerHTML = tradeoffCard(tradeoff, "tradeoff-title");
}

function tradeoffCard({ saving, data }          , titleId        ) {
  const card = (plan      , priority                , label        , benefit        ) => {
    const chosen = tradeoffPriority === priority;
    return `<button class="tradeoff-option" data-action="tradeoff" data-value="${priority}" aria-pressed="${chosen}">
      <span class="tradeoff-option-label">${label}${chosen ? " ✓" : ""}</span>
      <strong>${plan.name}</strong>
      <span>${money(plan.price)} ريال · ${n(plan.gb)} جيجا${plan.approx ? " · السعر تقريبي" : ""}</span>
      <b>${benefit}</b>
    </button>`;
  };
  return `<section class="tradeoff" aria-labelledby="${titleId}">
    <h2 id="${titleId}">وش الأهم لك؟</h2>
    <p>مدة كل باقة ${n(saving.days)} يوم.${saving.approx || data.approx ? " فرق السعر تقريبي." : ""} اختر بين التوفير والبيانات الإضافية.</p>
    <div class="tradeoff-options">
      ${card(saving, "saving", "أبي أوفّر", `وفّر ${money(data.price - saving.price)} ريال`)}
      ${card(data, "data", "أبي بيانات أكثر", `+${n(data.gb - saving.gb)} جيجا مقابل ${money(data.price - saving.price)} ريال زيادة`)}
    </div>
    <p class="tradeoff-status" role="status">${tradeoffPriority ? `ترشيحك الأول الحين ${(tradeoffPriority === "saving" ? saving : data).name} حسب اختيارك.` : ""}</p>
  </section>`;
}

function ask(q          ) {
  screen = "questions";
  question = q;
  entered = Date.now();
  const step = answers.length + 1;
  render(`
    <div class="qhead"><small>نساعدك تختار · سؤال ${n(step)} من ٤</small>
      <div class="dots">${[1, 2, 3, 4].map((i) => `<i class="${i < step ? "done" : i === step ? "now" : ""}"></i>`).join("")}</div>
      <h2>${q.text}</h2></div>
    <div class="options">${q.options.map((o, i) => btn("answer", `<span class="key">${n(i + 1)}</span><span>${o.label}</span>`, o.id, "option")).join("")}</div>
    <div class="qfoot">${answers.length ? btn("backq", "→ السابق", "", "link") : "<span></span>"}${btn("skip", "تصفّح كل الباقات", "", "link")}</div>`);
  track("question_shown", { question_id: q.id });
}

function planCard(id        , pos        ) {
  const p = P(id);
  return `<div class="plan" data-value="${id}" data-pos="${pos}" style="--c:${operatorColor[p.operator] ?? "#334b68"}">
    <div class="top"><span class="op">${p.operator}</span><span class="plan-kind">${planType(p) === "data" ? "بيانات فقط" : "مسبق الدفع"}</span></div>
    ${btn("open", p.name, id, "plan-title", `data-pos="${pos}"`)}
    <div class="spec"><strong>${n(p.gb)}<small> جيجا</small></strong><span>${n(p.days)} يوم</span></div>
    <div class="cadence">${p.calls}</div>
    <div class="plan-footer"><div class="price">${money(p.price)} <small>ر.س</small>${p.approx ? '<em>سعر تقريبي</em>' : ""}</div>
      ${btn("card-compare", compare.has(id) ? "تمت الإضافة" : "+ قارن", id, "compare-toggle",
        `data-pos="${pos}" aria-pressed="${compare.has(id)}" aria-label="مقارنة ${p.name}"`)}
    </div>
  </div>`;
}

const planType = (plan      ) => plan.kind ?? "prepaid";
const money = (price        ) => price.toLocaleString("ar-SA", { maximumFractionDigits: 2 });
const searchable = (value        ) => value.toLowerCase().normalize("NFKD")
  .replace(/[\u064b-\u065f]/g, "").replace(/[أإآ]/g, "ا")
  .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));

function populatePlans(recordListView         ) {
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
  const types = [["all", "الكل"], ["prepaid", "مسبق الدفع"], ["data", "بيانات فقط"]];
  const sorts = [["match", "الأنسب لك"], ["price", "السعر من الأقل"], ["price-desc", "السعر من الأعلى"], ["data", "الأكثر بيانات"]];
  const option = ([value, label]          , current        ) =>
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
  (el("plan-search")                    ).value = query;
  populatePlans(true);
  if (restoreScroll) phone.scrollTop = listScroll;
}

function trayHtml() {
  return compare.size ? `<div class="traybar"><span>${n(compare.size)} في المقارنة</span>${btn("compare", "قارن الحين", "", "primary small")}</div>` : "";
}

const meta = () => ({ plan_id: selected, list_position: position });

function field(p      , s        ) {
  return { data: n(p.gb) + " جيجابايت لمدة " + n(p.days) + " يوم", calls: p.calls, international: p.international, social: p.social, price: money(p.price) + " ريال" + (p.note ? " · " + p.note : "") }[s];
}

function detail() {
  const p = P(selected);
  const r = result.ranking.find((x) => x.planId === selected);
  const out = result.excluded.find((x) => x.planId === selected);
  render(
    `${btn("back", "→ الباقات", "", "link back")}
    <div class="hero" style="--c:${operatorColor[p.operator] ?? "#444"}"><span class="op">${p.operator}</span><h2>${p.name}</h2>
      <div class="big"><strong>${n(p.gb)}</strong><small>جيجا · ${n(p.days)} يوم</small></div>
      <div class="price">${money(p.price)} ريال${p.approx ? " · سعر تقريبي" : ""}</div></div>
    <div id="tradeoff"></div>
    ${out ? `<p class="warn">ما رشّحناها لك: ${out.reason}</p>` : ""}
    <div class="acc">${Object.keys(sections)
      .map((s) => btn("section", `<span>${sections[s]}</span><span>${section === s ? "−" : "+"}</span>`, s, "row" + (section === s ? " open" : "")) + (section === s ? `<p class="ans">${field(p, s)}</p>` : ""))
      .join("")}
    ${btn("why", `<span>ليش هذي تناسبني؟</span><span>${why ? "−" : "+"}</span>`, "", "row why" + (why ? " open" : ""))}
    ${why ? `<ul class="ans">${(r?.reasons ?? ["مستبعدة من الترشيح"]).map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}</div>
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
  const rows                                  = [
    ["السعر", (p) => money(p.price) + " ريال"],
    ["البيانات", (p) => n(p.gb) + " جيجا"],
    ["المدة", (p) => n(p.days) + " يوم"],
    ["المكالمات", (p) => p.calls],
    ["الدولي", (p) => p.international],
    ["السوشل", (p) => p.social],
    ["مؤشر الترتيب", (p) => n(result.ranking.find((r) => r.planId === p.id)?.match ?? 0)],
  ];
  render(
    `${btn("back", "→ الباقات", "", "link back")}<h2 class="ctitle">المقارنة</h2>
    <div id="tradeoff"></div>
    <table class="cmp"><thead><tr><th></th>${ids.map((id) => `<th>${P(id).name}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([label, f]) => `<tr><th>${label}</th>${ids.map((id) => `<td>${f(P(id))}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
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
  const t = (e.target               ).closest             ("[data-action]");
  if (!t) return;
  const a = t.dataset.action;
  const v = t.dataset.value ?? "";
  if (a === "questions") {
    answers = [];
    session.setAnswers(answers);
    track("questions_restarted");
    ask(questions[0]);
  } else if (a === "answer") {
    const o = question.options.find((x) => x.id === v) ;
    answers = [...answers, { question_id: question.id, option_id: v }];
    session.setAnswers(answers);
    track("question_answered", { question_id: question.id, option_id: v, seconds: Math.round((Date.now() - entered) / 100) / 10 });
    if (o.next) ask(Q(o.next));
    else list();
  } else if (a === "backq") {
    const last = answers.at(-1) ;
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
  } else if (a === "tradeoff-dismiss") {
    tradeoffDialog.close();
  } else if (a === "tradeoff") {
    if (!tradeoff || (v !== "saving" && v !== "data") || tradeoffPriority === v) return;
    tradeoffPriority = v;
    if (tradeoffDialog.open) tradeoffDialog.close();
    track("tradeoff_selected", { priority: v, plan_id: tradeoff[v].id, alternative_id: tradeoff[v === "saving" ? "data" : "saving"].id });
    if (screen === "list" && sort === "match") populatePlans(false);
    document.querySelector             ('#tradeoff [aria-pressed="true"]')?.focus({ preventScroll: true });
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
    phone.querySelectorAll             ("[data-action=category]").forEach(button => {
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
      <div class="hero" style="--c:${operatorColor[p.operator] ?? "#444"}"><span class="op">${p.operator}</span><h2>${p.name}</h2><div class="price">${money(p.price)} ريال</div></div>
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
    tradeoff = undefined;
    tradeoffPriority = undefined;
    history = [];
    result = scoreSession([], [], catalog);
    start();
  }
});

phone.addEventListener("input", (event) => {
  const input = event.target                    ;
  if (input.id !== "plan-search" || event instanceof InputEvent && event.isComposing) return;
  query = input.value;
  populatePlans(false);
});

phone.addEventListener("change", (event) => {
  const input = event.target                                        ;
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
