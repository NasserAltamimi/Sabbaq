# Builds Sabbaq-Pitch-EN.pptx (English, LTR, Calibri). Run from the pitch folder:
#   python3 charts_en.py && python3 build_deck_en.py
# PDF:  soffice --headless --convert-to pdf ../Sabbaq-Pitch-EN.pptx --outdir ..
# Every figure has the same source as the Arabic deck; see ../research.md.
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.oxml.ns import qn
from PIL import Image

# Telethon dark theme, same colors as the demo (src/style.css)
BG = RGBColor(0x07, 0x09, 0x08)
PANEL = RGBColor(0x0D, 0x12, 0x11)
HI = RGBColor(0x13, 0x1A, 0x18)      # highlighted card: lighter panel + mint border
EDGE = RGBColor(0x25, 0x2C, 0x2A)
MINT = RGBColor(0x2E, 0xE5, 0x9D)
WHITE = RGBColor(0xF4, 0xF7, 0xF6)
GREY = RGBColor(0xA9, 0xB3, 0xAF)
INK = WHITE
PAPER = WHITE
SOFT = PANEL
LIME = MINT
GREEN = MINT
MUTED = GREY
LINE = EDGE
DARKCARD = HI
FONT = "Calibri"

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
W, H = prs.slide_width, prs.slide_height
BLANK = prs.slide_layouts[6]
M = Inches(0.6)
L, C, R = PP_ALIGN.LEFT, PP_ALIGN.CENTER, PP_ALIGN.RIGHT


def text(slide, x, y, w, h, lines, size=18, color=INK, bold=False, align=L, anchor=MSO_ANCHOR.TOP, spacing=1.05):
    """lines: a string, or a list of strings / (text, size, bold, color) tuples."""
    box = slide.shapes.add_textbox(x, y, w, h)
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    for m in ("margin_left", "margin_right", "margin_top", "margin_bottom"):
        setattr(tf, m, Emu(0))
    items = [lines] if isinstance(lines, str) else lines
    for i, item in enumerate(items):
        t, s, b, c = (item, size, bold, color) if isinstance(item, str) else (list(item) + [size, bold, color][len(item) - 1:])[:4]
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = spacing
        r = p.add_run()
        r.text = t
        f = r.font
        f.size, f.bold, f.color.rgb, f.name = Pt(s), b, c, FONT
    return box


def rect(slide, x, y, w, h, fill, line=None, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.08):
    s = slide.shapes.add_shape(shape, x, y, w, h)
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    if line is None and shape == MSO_SHAPE.ROUNDED_RECTANGLE and fill in (SOFT, HI):
        line = MINT if fill == HI else EDGE
    if line:
        s.line.color.rgb = line
        s.line.width = Pt(1.25 if line == MINT else 0.75)
    else:
        s.line.fill.background()
    st = s._element.find(qn("p:style"))
    if st is not None:
        s._element.remove(st)
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = radius
    return s


def fit_picture(slide, path, x, y, w, h):
    iw, ih = Image.open(path).size
    scale = min(w / iw, h / ih)
    pw, ph = int(iw * scale), int(ih * scale)
    return slide.shapes.add_picture(path, x + (w - pw) // 2, y + (h - ph) // 2, pw, ph)


def arrow(slide, x1, y1, x2, y2, color=GREEN):
    c = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, x1, y1, x2, y2)
    c.line.color.rgb = color
    c.line.width = Pt(2.25)
    ln = c.line._get_or_add_ln()
    ln.append(ln.makeelement(qn("a:tailEnd"), {"type": "triangle", "w": "med", "len": "med"}))


def new_slide(title, number, dark=False, kicker=None):
    s = prs.slides.add_slide(BLANK)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = BG
    if title:
        if kicker:
            text(s, M, Inches(0.42), W - 2 * M, Inches(0.35), kicker.upper(), 13, MINT, True)
            rect(s, M, Inches(0.33), Inches(0.5), Inches(0.05), MINT, shape=MSO_SHAPE.RECTANGLE)
        text(s, M, Inches(0.72), W - 2 * M, Inches(1.2), title, 30, PAPER if dark else INK, True, spacing=0.95)
    text(s, M, H - Inches(0.45), Inches(3), Inches(0.3), "Sabbaq Labs", 10, MUTED)
    text(s, W - M - Inches(1), H - Inches(0.45), Inches(1), Inches(0.3), f"{number} / 13", 10, MUTED, align=R)
    return s


def source(slide, t, dark=False):
    text(slide, M + Inches(1.6), H - Inches(0.47), W - 2 * M - Inches(2.8), Inches(0.35), "Source: " + t, 9, LIME if dark else MUTED)


def notes(slide, t):
    slide.notes_slide.notes_text_frame.text = t


def card(slide, x, y, w, h, paras, fill=SOFT, pad=0.25, anchor=MSO_ANCHOR.TOP, spacing=1.1):
    rect(slide, x, y, w, h, fill)
    text(slide, x + Inches(pad), y + Inches(pad - 0.05), w - Inches(2 * pad), h - Inches(2 * pad), paras, anchor=anchor, spacing=spacing)


def stat(slide, x, y, w, h, big, label, sub="", size=30, fill=SOFT, big_color=INK):
    paras = [(big, size, True, big_color), (label, 15, False, INK)] + ([(sub, 10, False, MUTED)] if sub else [])
    card(slide, x, y, w, h, paras, fill, pad=0.28, anchor=MSO_ANCHOR.MIDDLE, spacing=1.05)


def row(n, gap, y=None):
    """x positions of n equal columns, left to right."""
    w = (W - 2 * M - gap * (n - 1)) / n
    return w, [M + (w + gap) * i for i in range(n)]


A = "assets/"

# 1 — Cover
s = new_slide(None, 1, dark=True)
rect(s, M, Inches(1.7), Inches(0.16), Inches(2.9), LIME, shape=MSO_SHAPE.RECTANGLE)
text(s, M + Inches(0.5), Inches(1.5), Inches(11), Inches(1.4), "Sabbaq", 80, PAPER, True)
text(s, M + Inches(0.5), Inches(2.95), Inches(11), Inches(1.6),
     ["We rank mobile plans by what the customer does while browsing", ("before they buy, with zero usage history", 26, False, LIME)], 30, PAPER, True)
text(s, M + Inches(0.5), Inches(5.5), Inches(11), Inches(0.9),
     ["Telethon 2026 · Track 1 · Challenge 1.1 “Choosing the Right Plan”", ("Sabbaq Labs", 14, False, MUTED)], 16, PAPER)
notes(s, "Hi, we are Sabbaq. One sentence: the store ranks plans by how the customer behaves while browsing, not by price. It happens before purchase and needs no usage history. [10 s]")

# 2 — Big number
s = new_slide("68.2M mobile subscriptions in Saudi Arabia, and most prepaid users pick their plan by guessing", 2, kicker="Situation")
text(s, M, Inches(2.2), Inches(6.2), Inches(2.4), ["68.2M", ("mobile subscriptions in the Kingdom (2024)", 22, False, INK)], 120, GREEN, True, spacing=0.9)
cw, ch, gx = Inches(5.6), Inches(1.55), W - M - Inches(5.6)
stat(s, gx, Inches(2.0), cw, ch, "≈70%", "of mobile lines are prepaid: no contract, easy to leave", "Analyst estimate · Argaam Plus, ≈2023")
stat(s, gx, Inches(3.7), cw, ch, "3.1–6.5% / month", "prepaid churn in emerging markets (37–80% a year)", "Juvo & Strategy Analytics 2019 · not a Saudi figure")
stat(s, gx, Inches(5.4), cw, ch, "55%", "use 20% or less of their data allowance: people buy by guessing", "Ofcom UK 2024 · no published Saudi figure")
source(s, "Communications, Space & Technology Commission (CST), news N2025051201 (2024)")
notes(s, "Saudi Arabia has 68 million mobile subscriptions according to CST, and roughly 70% are prepaid. Prepaid customers have no contract and can switch any time. In comparable markets 3 to 6% of them leave every month. To be clear, that churn figure is not Saudi; operators don't publish it. And in the UK, 55% use a fifth of their data or less. People choose by guessing. [35 s]")

# 3 — Customer journey
s = new_slide("The customer doesn't know their usage, and the store sorts by price", 3, kicker="Problem")
steps = [("Opens the store", "dozens of plans with similar names"), ("Doesn't know their usage", "no history: new customer or newly arrived resident"),
         ("Sorts by price or guesses", "most stores: “cheapest” or “best-selling”"), ("Overpays or runs short", "nobody told them the plan doesn't fit"),
         ("Switches plan or operator", "churn that could have been prevented on day one")]
bw, xs = row(5, Inches(0.22))
for i, ((t, sub), x) in enumerate(zip(steps, xs)):
    last = i == 4
    card(s, x, Inches(2.0), bw, Inches(2.4), [(str(i + 1), 26, True, LIME if last else GREEN), (t, 18, True, PAPER if last else INK), (sub, 13, False, LIME if last else MUTED)], HI if last else SOFT, pad=0.2)
    if i:
        arrow(s, x - Inches(0.2), Inches(3.2), x - Inches(0.02), Inches(3.2), MUTED)
half = (W - 2 * M - Inches(0.4)) / 2
stat(s, M, Inches(4.7), half, Inches(1.85), "30% vs 3%", "bought when shown 6 options vs 24. Too many choices kill the decision", "Iyengar & Lepper 2000 · indicative; replications are mixed", size=28)
stat(s, M + half + Inches(0.4), Inches(4.7), half, Inches(1.85), "70%", "average cart abandonment in e-commerce", "Baymard Institute · 50 studies · general figure, not telecom", size=28)
source(s, "research.md, sections 3 and 4")
notes(s, "This is the journey today. The customer opens the store and sees dozens of plans. They don't know their usage. The store sorts by price, so they guess. They overpay or run short, then switch. Research also shows too many choices reduce buying, which is why Sabbaq shows only the top three. [30 s]")

# 4 — Map
s = new_slide("We start in Riyadh: 8.6M people, 48% of them non-Saudi", 4, kicker="Who struggles most")
fit_picture(s, A + "map-en.png", Inches(5.3), Inches(1.7), Inches(7.4), Inches(5.3))
w0 = Inches(4.5)
stat(s, M, Inches(1.9), w0, Inches(1.5), "13.4M", "non-Saudi residents (41.6% of the population)", "2022 census · KAPSARC")
stat(s, M, Inches(3.55), w0, Inches(1.5), "3.97M", "domestic workers: low price, international calls", "Q3 2024 · Saudi Gazette")
stat(s, M, Inches(5.2), w0, Inches(1.5), "≈1.36M", "university students: heavy social, tight budget", "2023 · Saudipedia (secondary source)")
source(s, "2022 census (KAPSARC, Argaam); Riyadh 48.3% non-Saudi (GLMM) · boundaries: geoBoundaries")
notes(s, "Who struggles most? People with no usage history: newly arrived residents, domestic workers, students. The Kingdom has 13 million non-Saudi residents. Riyadh alone has 8.6 million people, almost half non-Saudi. That's why we propose the first pilot in Riyadh. [25 s]")

# 5 — Opportunity
s = new_slide("≈SAR 112M a year from customers who would otherwise leave (conservative estimate)", 5, kicker="Opportunity · estimate")
fit_picture(s, A + "funnel-en.png", M, Inches(1.85), Inches(8.0), Inches(3.9))
x0, w0 = W - M - Inches(3.9), Inches(3.9)
rect(s, x0, Inches(1.85), w0, Inches(4.75), SOFT)
text(s, x0 + Inches(0.3), Inches(2.05), w0 - Inches(0.6), Inches(0.5), "300K × 6 months × SAR 62", 17, INK, True)
text(s, x0 + Inches(0.3), Inches(2.55), w0 - Inches(0.6), Inches(0.9), "≈SAR 112M", 36, GREEN, True)
text(s, x0 + Inches(0.3), Inches(3.35), w0 - Inches(0.6), Inches(0.4), "per year · base case", 13, MUTED)
rows = [("Conservative", "≈SAR 14M"), ("Base", "≈SAR 112M"), ("Optimistic", "≈SAR 1.18B"), ("Mobily only (base)", "≈SAR 24M")]
for i, (k, v) in enumerate(rows):
    y = Inches(3.9) + Inches(0.48) * i
    text(s, x0 + Inches(0.3), y, Inches(2.0), Inches(0.4), k, 14, INK, i == 1)
    text(s, x0 + Inches(2.0), y, w0 - Inches(2.3), Inches(0.4), v, 14, GREEN if i == 1 else INK, True, align=R)
text(s, x0 + Inches(0.3), Inches(5.85), w0 - Inches(0.6), Inches(0.7), "10%, 20% and 6 months are unpublished assumptions; the pilot measures them", 11, MUTED)
text(s, M, Inches(6.05), Inches(7.9), Inches(0.7), "Retention only: no conversion lift or upsell. SAR 62 is Zain's blended ARPU, so prepaid may be lower.", 12, MUTED)
source(s, "CST 2024 · Argaam Plus (70%) · Juvo 2019 (3.1%) · Zain KSA FY2024 earnings deck (SAR 62) · calculation in research.md §6")
notes(s, "How big is the opportunity? We calculate it openly. 47 million prepaid lines. At the lowest churn rate, 15 million leave each year. We assume 10% of them left because of a plan that didn't fit, and that Sabbaq keeps a fifth of those. That's 300 thousand customers, each staying 6 more months at SAR 62: about SAR 112 million a year. It is an estimate, and those assumptions are exactly what the pilot measures. [40 s]")

# 6 — Solution
s = new_slide("Sabbaq reads browsing, re-ranks plans live, and explains why", 6, kicker="Solution")
cols = [("1", "Read", "4–6 optional questions depending on the branch, and every pause, open or compare is logged as a signal."),
        ("2", "Rank", "XGBoost in the browser blends browsing with answers and budget, and updates the top 3 on every signal. Answers aren't dropped after the first tap."),
        ("3", "Explain & choose", "“Why does this fit me?” in the customer's language, and a one-tap tradeoff: save money or get more data.")]
cw, xs = row(3, Inches(0.25))
for i, ((num, t, d), x) in enumerate(zip(cols, xs)):
    mid = i == 1
    card(s, x, Inches(1.95), cw, Inches(4.0), [(num, 54, True, LIME if mid else GREEN), (t, 28, True, PAPER if mid else INK), (d, 16, False, PAPER if mid else INK)], HI if mid else SOFT, pad=0.35, spacing=1.15)
text(s, M, Inches(6.25), W - 2 * M, Inches(0.5), "85 monthly plans from 7 operators at official prices · no account, no usage history", 17, GREEN, True, align=C)
notes(s, "The solution is three steps. Read: a few optional questions, plus every pause, open and compare. Rank: a model blends these signals with their answers and budget, and updates the top three live. Explain: why this plan fits, and a one-tap choice between saving money and getting more data. The catalog has 85 plans from seven operators at their official prices. [25 s]")

# 7 — Demo
s = new_slide("6 questions, some browsing, and a ranking that respects the need", 7, kicker="Demo")
shots = ["s1-question.png", "s2-list.png", "s4-compare.png"]
caps = ["1 · Calls family abroad weekly, budget SAR 50–89", "2 · Top 3: Flex plans with international minutes", "3 · Opened Red Bull; Sawa Flex 75 stays the best fit"]
pw, ph = Inches(3.35), Inches(4.6)
gap = (W - 2 * M - 3 * pw) / 2
for i, (f, cap) in enumerate(zip(shots, caps)):
    x = M + (pw + gap) * i
    fit_picture(s, A + f, x, Inches(1.7), pw, ph)
    text(s, x - Inches(0.2), Inches(6.35), pw + Inches(0.4), Inches(0.5), cap, 13, INK, True, align=C)
    if i:
        arrow(s, x - gap * 0.85, Inches(4.0), x - gap * 0.15, Inches(4.0))
text(s, M, Inches(6.78), W - 2 * M, Inches(0.3), "The store UI is in Saudi Arabic, for its target customers.", 10, MUTED, align=C)
notes(s, "Let me show you. [Open the demo, or show this slide if the connection is weak.] A resident calls family abroad every week, with a budget of 50 to 89 riyals. After six questions, the top three all include international minutes and fit the budget. Then they open a Red Bull plan with no international minutes. The model notices the interest and lifts it, but doesn't forget what they said: Sawa Flex 75 stays the best fit. Above the comparison, a clear choice: save money, or get 20 GB more for 11.5 riyals. [45 s]")

# 8 — Why it works
s = new_slide("One main model in the browser, plus capped helper models", 8, kicker="Why it works")
pipe = [("Store events", "pauses · opens · compares · saves · tradeoff picks"), ("11 features", "price, GB, pause time, recency, distance from the price range"),
        ("XGBoost", "120 trees · NDCG ranking · runs locally, no server"), ("Helper models", "purchase intent & plan attributes · RetailRocket · Diginetica · Ogbo"), ("Blend with answers", "answers weigh less as browsing grows · budget is a constraint")]
bw, xs = row(5, Inches(0.25))
for i, ((t, d), x) in enumerate(zip(pipe, xs)):
    hi = i == 2
    card(s, x, Inches(1.85), bw, Inches(2.05), [(t, 18, True, LIME if hi else INK), (d, 12, False, PAPER if hi else MUTED)], HI if hi else SOFT, pad=0.18, spacing=1.15)
    if i:
        arrow(s, x - Inches(0.23), Inches(2.9), x - Inches(0.02), Inches(2.9), MUTED)
half = (W - 2 * M - Inches(0.4)) / 2
card(s, M, Inches(4.2), half, Inches(2.4), [("Consistency test on every question path", 16, True, INK), ("625 of 739", 44, True, GREEN),
     ("85%: first plan fits need and budget · price sort: 0", 12, False, MUTED), ("Checks we respect what the customer said, not accuracy with real customers", 12, False, MUTED)], pad=0.3)
rect(s, M + half + Inches(0.4), Inches(4.2), half, Inches(2.4), SOFT)
text(s, M + half + Inches(0.7), Inches(4.4), half - Inches(0.6), Inches(2.1),
     [("Honestly", 16, True, GREEN), "The main model is trained on simulated sessions, not real customers.",
      "Purchase intent: picks the bought item first 61.7% vs 59.2% for “most viewed” (Diginetica, e-commerce).",
      "Plan attributes: 66.5% vs 62.0% for “cheapest” (a survey in Nigeria), so its weight is capped."], 13, INK, spacing=1.15)
source(s, "npx tsx scripts/evaluate.ts → docs/evaluation.md · src/data/*-ranker.json · src/data/diginetica-intent.json")
notes(s, "Why does it work? Events are captured in the browser and turned into 11 features, and an XGBoost model with 120 trees ranks plans locally, with no server. Helper models add purchase intent from real store data and plan-attribute preferences from a plan-choice study; their weight is capped because they come from another domain or market. Then we blend the ranking with the customer's answers. To be upfront: the main model is trained on simulation. Across every question path, the first plan fits the customer and their budget in 85% of paths, versus zero if we sort by price. That's consistency, not accuracy; the pilot proves accuracy. [40 s]")

# 9 — Proof
s = new_slide("The same idea has worked for global operators and platforms", 9, kicker="Proof")
cases = [("Telefónica o2 (Germany)", "+275%", "conversion from AI recommendations in the plan shop", "vendor case study · e-dialog"),
         ("M1 (Singapore)", "3.8% → 7.37%", "conversion with real-time personalization", "vendor case study · Tealium"),
         ("Netflix", "$1B+ / year", "value of recommendations in reducing churn", "Gomez-Uribe & Hunt, ACM 2015"),
         ("Facebook", "Dwell time", "used as an interest signal in feed ranking (2015–2016)", "Fortune, VentureBeat"),
         ("Alibaba · DIN", "Browsing history", "ranks by interest inferred from behavior", "arXiv 1706.06978")]
cw, xs = row(5, Inches(0.2))
for (who, big, what, src), x in zip(cases, xs):
    card(s, x, Inches(1.9), cw, Inches(3.4), [(who, 15, True, INK), (big, 24, True, GREEN), (what, 13, False, INK), (src, 9, False, MUTED)], pad=0.2, spacing=1.15)
rect(s, M, Inches(5.65), W - 2 * M, Inches(0.9), HI)
text(s, M + Inches(0.4), Inches(5.65), W - 2 * M - Inches(0.8), Inches(0.9),
     "GCC: we searched and found no published case of an operator ranking plans by behavior. The first mover takes the lead.", 17, LIME, True, anchor=MSO_ANCHOR.MIDDLE)
notes(s, "Has this been done? Yes. o2 in Germany and M1 in Singapore used smart recommendations in their plan shops; their figures come from vendor case studies, so we treat them as indicative. Netflix estimates recommendations are worth over a billion dollars a year in reduced churn. Facebook uses the same dwell-time signal. In the GCC we found no one who has published this, which is the opening. [30 s]")

# 10 — Before / after
s = new_slide("With Sabbaq, the first plan fits the customer in 85% of paths", 10, kicker="Expected impact")
rows = [("", "Today (sort by price)", "With Sabbaq"),
        ("Plan order", "Same for everyone", "Per customer: browsing + answers"),
        ("First plan fits need & budget*", "0 of 739 paths", "625 of 739 (85%)"),
        ("Knows why this plan", "No", "A reason under every pick"),
        ("Knows it's over budget", "No", "“SAR X over your budget”"),
        ("Needs usage history or account", "—", "No · current session is enough"),
        ("Chooses between saving and data", "Works it out alone", "One tap: save money or more data")]
tw = W - 2 * M
c1, c2 = Inches(4.2), Inches(3.8)
c3 = tw - c1 - c2
for r, (a, b, c) in enumerate(rows):
    y = Inches(1.95) + Inches(0.62) * r
    head = r == 0
    if not head and r % 2:
        rect(s, M, y, tw, Inches(0.62), SOFT, shape=MSO_SHAPE.RECTANGLE)
    if head:
        rect(s, M + c1 + c2, y, c3, Inches(0.62), HI, line=MINT, shape=MSO_SHAPE.RECTANGLE)
    text(s, M + Inches(0.2), y, c1 - Inches(0.4), Inches(0.62), a, 15, INK, True, anchor=MSO_ANCHOR.MIDDLE)
    text(s, M + c1 + Inches(0.2), y, c2 - Inches(0.4), Inches(0.62), b, 15, INK if head else MUTED, head, anchor=MSO_ANCHOR.MIDDLE)
    text(s, M + c1 + c2 + Inches(0.2), y, c3 - Inches(0.4), Inches(0.62), c, 15, LIME if head else GREEN, True, anchor=MSO_ANCHOR.MIDDLE)
text(s, M, Inches(6.4), tw, Inches(0.5), "* Consistency test on 1,472 question paths; 733 have no monthly plan that fits the budget (e.g. heavy data under SAR 50) and are excluded. Impact on conversion and churn is measured in the pilot.", 11, MUTED)
source(s, "docs/evaluation.md")
notes(s, "Before and after. Today every customer sees the same order. With Sabbaq, each customer sees their own ranking, knows why, and picks between saving and data in one tap. The first plan fits them and their budget in 85% of paths, versus zero when sorting by price. The effect on purchases and churn is something we measure in the pilot, not something we guess. [25 s]")

# 11 — Business model & pilot
s = new_slide("We sell to operators, tie our price to results, and start with a 90-day pilot", 11, kicker="Business model")
half = (W - 2 * M - Inches(0.4)) / 2
card(s, M, Inches(1.95), half, Inches(3.9),
     [("B2B for operators", 22, True, INK),
      ("• A script added to the operator's store (web or app) that reads the operator's own catalog", 16),
      ("• Platform fee + a share tied to retention measured in the pilot", 16),
      ("• One operator first, then other operators and MVNOs, then the GCC", 16),
      ("• Data stays with the operator; Sabbaq needs no customer identity", 16)], pad=0.35, spacing=1.3)
card(s, M + half + Inches(0.4), Inches(1.95), half, Inches(3.9),
     [("Pilot · 90 days", 22, True, LIME),
      ("• One operator's prepaid store in Riyadh", 16, False, PAPER),
      ("• 50% see the current ranking, 50% see Sabbaq", 16, False, PAPER),
      ("• We measure: purchase rate, bought from top 3, renewal after 28 days, plan change within 60 days", 16, False, PAPER),
      ("• Then a decision based on numbers: scale or stop", 16, False, PAPER)], HI, pad=0.35, spacing=1.3)
text(s, M, Inches(6.1), W - 2 * M, Inches(0.5), "Sensitivity: for Mobily, every 1% of wrong-plan churners retained ≈ SAR 1.2M a year (estimate, research.md §6)", 14, GREEN, True)
notes(s, "The business model is B2B. We sell operators a script that plugs into their store, and tie part of our price to the retention we measure. We start with a 90-day pilot in Riyadh: half the customers see the current ranking, half see Sabbaq. We measure purchases, renewal after 28 days, and plan changes. The decision after that is based on numbers. [30 s]")

# 12 — Team
s = new_slide("Team: Sabbaq Labs", 12, kicker="Who we are")
cw, xs = row(4, Inches(0.3))
for x in xs:
    rect(s, x, Inches(2.2), cw, Inches(3.2), SOFT)
    rect(s, x + cw / 2 - Inches(0.7), Inches(2.5), Inches(1.4), Inches(1.4), LINE, shape=MSO_SHAPE.OVAL)
    text(s, x + Inches(0.2), Inches(4.2), cw - Inches(0.4), Inches(0.9), "[Name] · Role", 17, INK, True, align=C)
text(s, M, Inches(5.8), W - 2 * M, Inches(0.6), "Fill in before presenting: names and roles", 13, MUTED, align=C)
notes(s, "Introduce the team: name, role, and the most important thing you built in Sabbaq. [15 s]")

# 13 — Ask
s = new_slide("We're asking for one operator and 90 days, and we'll come back with numbers", 13, dark=True, kicker="The ask")
asks = [("Pilot partner", "One operator opens its prepaid store in Riyadh to us"), ("Live catalog", "An official price feed or file that updates automatically, including MVNOs"),
        ("Mentorship", "A prepaid product expert who reviews the pilot metrics with us")]
cw, xs = row(3, Inches(0.25))
for (t, d), x in zip(asks, xs):
    card(s, x, Inches(2.2), cw, Inches(2.6), [(t, 24, True, LIME), (d, 16, False, PAPER)], DARKCARD, pad=0.35, spacing=1.25)
text(s, M, Inches(5.3), W - 2 * M, Inches(1.0), "Sabbaq: the right plan, the first time.", 34, PAPER, True, align=C)
notes(s, "Our ask is clear: one operator, 90 days, and a live price catalog. We'll come back with real numbers instead of estimates. Sabbaq: the right plan, the first time. Thank you. [20 s] — Total about 5:30, under the 6-minute limit.")

prs.save("../Sabbaq-Pitch-EN.pptx")
print("saved")
