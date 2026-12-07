// رسوم لوحة الحكّام: SVG خام بدون مكتبات، وكل عنصر له data-tip للتلميح عند التمرير.
                                                        

const ar = (x        ) => x.toLocaleString("ar-SA", { maximumFractionDigits: 1 });
const esc = (s        ) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/* ---------- شجرة الأجوبة ---------- */

export function answerTree(questions            , answers          , currentId               )         {
  const Q = (id        ) => questions.find((q) => q.id === id) ;
  const W = 640;
  const rowH = 132;
  const levels                                     = [];
  let q                       = questions[0];
  while (q) {
    const a = answers.find((x) => x.question_id === q .id);
    levels.push({ q, chosen: a?.option_id });
    if (!a) break;
    const next                            = q.options.find((o) => o.id === a.option_id)?.next;
    q = next ? Q(next) : undefined;
  }
  const H = levels.length * rowH + 20;
  let links = "";
  let nodes = "";
  levels.forEach((lv, d) => {
    const qy = 22 + d * rowH;
    const qx = W / 2;
    const isCurrent = lv.q.id === currentId;
    const opts = lv.q.options;
    const span = Math.min(W - 150, opts.length * 180);
    const step = opts.length > 1 ? span / (opts.length - 1) : 0;
    const start = W / 2 + span / 2;
    opts.forEach((o, i) => {
      const ox = opts.length > 1 ? start - i * step : W / 2;
      const oy = qy + 64;
      const lit = lv.chosen === o.id;
      const dim = lv.chosen && !lit;
      links += `<path class="link ${lit ? "lit" : dim ? "dim" : ""}" d="M${qx},${qy + 16} C${qx},${qy + 42} ${ox},${oy - 30} ${ox},${oy - 14}"/>`;
      if (lit && o.next) links += `<path class="link lit" d="M${ox},${oy + 14} C${ox},${oy + 44} ${W / 2},${qy + rowH - 36} ${W / 2},${qy + rowH - 16}"/>`;
      const tip = o.next ? "يودّي إلى: " + Q(o.next).text : "آخر سؤال في هذا الفرع";
      const traits = Object.entries(o.traits).map(([k, v]) => "+" + ar(v) + " " + k.replaceAll("_", " ")).join("، ");
      const w = Math.max(70, o.label.length * 8 + 26);
      nodes += `<g class="opt ${lit ? "lit" : dim ? "dim" : "open"}" data-tip="${esc(o.label + " — " + tip + (traits ? " · " + traits : ""))}">
        <rect x="${ox - w / 2}" y="${oy - 14}" width="${w}" height="28" rx="14"/>
        <text x="${ox}" y="${oy + 5}" text-anchor="middle">${esc(o.label)}</text></g>`;
    });
    const qw = Math.max(130, lv.q.text.length * 9 + 34);
    nodes += `<g class="q ${isCurrent ? "current" : "done"}"><rect x="${qx - qw / 2}" y="${qy - 16}" width="${qw}" height="32" rx="10"/>
      <text x="${qx}" y="${qy + 5}" text-anchor="middle">${esc(lv.q.text)}</text></g>`;
  });
  return `<svg class="treesvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="شجرة أجوبة العميل">${links}${nodes}</svg>`;
}

/* ---------- رادار ملف الاستخدام ---------- */

export const radarAxes                                      = [
  { label: "سوشل", keys: ["سوشل"] },
  { label: "بيانات", keys: ["بيانات_عالية", "بيانات_متوسطة"] },
  { label: "دولي", keys: ["دولي"] },
  { label: "مكالمات", keys: ["مكالمات_محلية"] },
  { label: "توفير", keys: ["ميزانية_محدودة"] },
  { label: "لغيره", keys: ["يشتري_لغيره", "رقابة_أبوية"] },
];

export function radar(traits                        )         {
  const S = 300;
  const c = S / 2;
  const R = 104;
  const vals = radarAxes.map((a) => a.keys.reduce((s, k) => s + Math.max(0, traits[k] ?? 0), 0));
  const max = Math.max(6, ...vals);
  const pt = (i        , r        ) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / radarAxes.length;
    return [c + r * Math.cos(ang), c + r * Math.sin(ang)];
  };
  let grid = "";
  for (const f of [0.25, 0.5, 0.75, 1])
    grid += `<polygon class="ring" points="${radarAxes.map((_, i) => pt(i, R * f).join(",")).join(" ")}"/>`;
  radarAxes.forEach((_, i) => {
    const [x, y] = pt(i, R);
    grid += `<line class="spoke" x1="${c}" y1="${c}" x2="${x}" y2="${y}"/>`;
  });
  const shape = vals.map((v, i) => pt(i, (R * v) / max).join(",")).join(" ");
  const dots = vals
    .map((v, i) => {
      const [x, y] = pt(i, (R * v) / max);
      return `<circle class="rdot" cx="${x}" cy="${y}" r="4.5" data-tip="${esc(radarAxes[i].label + ": " + ar(v) + " نقطة")}"/><circle class="hit" cx="${x}" cy="${y}" r="14" data-tip="${esc(radarAxes[i].label + ": " + ar(v) + " نقطة")}"/>`;
    })
    .join("");
  const labels = radarAxes
    .map((a, i) => {
      const [x, y] = pt(i, R + 22);
      return `<text class="axis" x="${x}" y="${y + 4}" text-anchor="middle">${a.label}</text>`;
    })
    .join("");
  return `<svg class="radar" viewBox="0 0 ${S} ${S}" role="img" aria-label="ملف استخدام العميل">${grid}<polygon class="shape" points="${shape}"/>${dots}${labels}</svg>`;
}

/* ---------- أعمدة نسبة التطابق ---------- */

export function matchBars(rows                                                     )         {
  if (!rows.length) return '<p class="empty">ما فيه باقات مؤهلة.</p>';
  return `<div class="hbars">${rows
    .map(
      (r, i) => `<div class="hbar ${i < 3 ? "top" : ""}" data-tip="${esc(r.name + " (" + r.operator + "): " + ar(r.match) + "٪ تطابق")}">
        <span class="lbl">${esc(r.name)}</span>
        <span class="track"><i style="width:${Math.max(2, r.match)}%"></i></span>
        <span class="val">${i < 3 ? ar(r.match) + "٪" : ""}</span></div>`,
    )
    .join("")}</div>`;
}

/* ---------- خط وضوح الصورة عبر الجلسة ---------- */

export function confidenceLine(points                                                  )         {
  const W = 360;
  const H = 150;
  const pad = { l: 30, r: 10, t: 12, b: 22 };
  if (points.length < 2) return '<p class="empty">يتكوّن الخط مع أول جوابين.</p>';
  const xs = (i        ) => pad.l + (i * (W - pad.l - pad.r)) / (points.length - 1);
  const ys = (v        ) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  const d = points.map((p, i) => (i ? "L" : "M") + xs(i) + "," + ys(p.value)).join(" ");
  const area = d + ` L${xs(points.length - 1)},${ys(0)} L${xs(0)},${ys(0)} Z`;
  let grid = "";
  for (const v of [0, 50, 100])
    grid += `<line class="gl" x1="${pad.l}" x2="${W - pad.r}" y1="${ys(v)}" y2="${ys(v)}"/><text class="tick" x="${pad.l - 6}" y="${ys(v) + 4}" text-anchor="end">${ar(v)}</text>`;
  const colW = (W - pad.l - pad.r) / Math.max(1, points.length - 1);
  const hits = points
    .map(
      (p, i) =>
        `<g class="col" data-tip="${esc("خطوة " + ar(i + 1) + ": " + p.label + " — وضوح " + ar(p.value) + "٪")}"><rect x="${xs(i) - colW / 2}" y="${pad.t}" width="${colW}" height="${H - pad.t - pad.b}"/><line x1="${xs(i)}" x2="${xs(i)}" y1="${pad.t}" y2="${H - pad.b}"/><circle cx="${xs(i)}" cy="${ys(p.value)}" r="4"/></g>`,
    )
    .join("");
  const last = points.at(-1) ;
  return `<svg class="linechart" viewBox="0 0 ${W} ${H}" role="img" aria-label="وضوح الصورة عبر الجلسة">${grid}<path class="area" d="${area}"/><path class="ln" d="${d}"/><circle class="end" cx="${xs(points.length - 1)}" cy="${ys(last.value)}" r="4.5"/>${hits}</svg>`;
}

/* ---------- اهتمام العميل بكل مشغّل ---------- */

export function operatorInterest(counts                    )         {
  if (!counts.length) return '<p class="empty">يظهر لما يفتح العميل باقات.</p>';
  const max = Math.max(...counts.map((c) => c[1]));
  return `<div class="vbars">${counts
    .map(
      ([op, c]) => `<div class="vbar" data-tip="${esc(op + ": " + ar(c) + " تفاعل")}"><span class="v">${ar(c)}</span><span class="col"><i style="height:${(100 * c) / max}%"></i></span><span class="lbl">${esc(op)}</span></div>`,
    )
    .join("")}</div>`;
}
