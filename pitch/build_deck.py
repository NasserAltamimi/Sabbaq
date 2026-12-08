# يبني Sabbaq-Pitch.pptx (عربي، RTL، خط Tajawal). التشغيل من مجلد pitch:
#   python3 charts.py && python3 build_deck.py
# ثم PDF:  soffice --headless --convert-to pdf ../Sabbaq-Pitch.pptx --outdir ..
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.oxml.ns import qn
from PIL import Image

# ثيم Telethon الداكن، نفس ألوان الديمو (src/style.css)
BG = RGBColor(0x07, 0x09, 0x08)
PANEL = RGBColor(0x0D, 0x12, 0x11)
HI = RGBColor(0x13, 0x1A, 0x18)      # بطاقة مميّزة: خلفية أفتح شوي + إطار نعناعي
EDGE = RGBColor(0x25, 0x2C, 0x2A)
MINT = RGBColor(0x2E, 0xE5, 0x9D)
WHITE = RGBColor(0xF4, 0xF7, 0xF6)
GREY = RGBColor(0xA9, 0xB3, 0xAF)
INK = WHITE       # لون النص الأساسي
PAPER = WHITE     # نص فوق البطاقات المميّزة
SOFT = PANEL      # بطاقة عادية
LIME = MINT
GREEN = MINT
MUTED = GREY
LINE = EDGE
FONT = "Tajawal"

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
W, H = prs.slide_width, prs.slide_height
BLANK = prs.slide_layouts[6]
M = Inches(0.6)  # الهامش


def style_run(run, size, bold=False, color=INK):
    f = run.font
    f.size, f.bold, f.color.rgb, f.name = Pt(size), bold, color, FONT
    rpr = run._r.get_or_add_rPr()
    rpr.set("lang", "ar-SA")
    for tag in ("a:cs",):
        el = rpr.find(qn(tag))
        if el is None:
            el = rpr.makeelement(qn(tag), {})
            rpr.append(el)
        el.set("typeface", FONT)


import re
_AR = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def tidy(t):
    # Tajawal ما فيه الفاصلة العشرية العربية «٫»، فنكتب الأرقام العشرية بأرقام غربية ونقطة.
    return re.sub(r"[٠-٩]+٫[٠-٩]+", lambda m: m.group(0).translate(_AR).replace("٫", "."), t)


def text(slide, x, y, w, h, lines, size=18, color=INK, bold=False, align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.TOP, spacing=1.1):
    """lines: نص، أو قائمة عناصر؛ كل عنصر نص أو (نص, حجم, عريض, لون)."""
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
        p._p.get_or_add_pPr().set("rtl", "1")
        r = p.add_run()
        r.text = tidy(t)
        style_run(r, s, b, c)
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
    s.shadow.inherit = False
    st = s._element.find(qn("p:style"))
    if st is not None:
        s._element.remove(st)
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = radius
    return s


def picture(slide, path, x, y, w=None, h=None):
    return slide.shapes.add_picture(path, x, y, w, h)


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
    tail = ln.makeelement(qn("a:tailEnd"), {"type": "triangle", "w": "med", "len": "med"})
    ln.append(tail)
    return c


def new_slide(title, number, dark=False, kicker=None):
    s = prs.slides.add_slide(BLANK)
    bg = s.background.fill
    bg.solid()
    bg.fore_color.rgb = BG
    if title:
        if kicker:
            text(s, M, Inches(0.42), W - 2 * M, Inches(0.35), kicker, 13, MINT, True)
        rect(s, W - M - Inches(0.5), Inches(0.33), Inches(0.5), Inches(0.05), MINT, shape=MSO_SHAPE.RECTANGLE)
        text(s, M, Inches(0.72), W - 2 * M, Inches(1.2), title, 30, PAPER if dark else INK, True, spacing=1.0)
    # رقم الشريحة والشعار
    text(s, M, H - Inches(0.45), Inches(3), Inches(0.3), "سبّاق · Sabbaq Labs", 10, MUTED)
    text(s, W - M - Inches(1), H - Inches(0.45), Inches(1), Inches(0.3), f"{number} / 13", 10, MUTED, align=PP_ALIGN.LEFT)
    return s


def source(slide, t, dark=False):
    text(slide, M + Inches(3.2), H - Inches(0.47), W - 2 * M - Inches(4.4), Inches(0.35), "المصدر: " + t, 9, LIME if dark else MUTED)


def notes(slide, t):
    slide.notes_slide.notes_text_frame.text = t


def stat(slide, x, y, w, h, big, label, sub="", fill=SOFT, big_color=INK, size=40):
    rect(slide, x, y, w, h, fill)
    paras = [(big, size, True, big_color), (label, 15, False, INK)] + ([(sub, 10, False, MUTED)] if sub else [])
    text(slide, x + Inches(0.3), y + Inches(0.18), w - Inches(0.6), h - Inches(0.3), paras, anchor=MSO_ANCHOR.MIDDLE, spacing=1.05)


def card(slide, x, y, w, h, paras, fill=SOFT, pad=0.25, anchor=MSO_ANCHOR.TOP, spacing=1.15):
    rect(slide, x, y, w, h, fill)
    text(slide, x + Inches(pad), y + Inches(pad - 0.05), w - Inches(2 * pad), h - Inches(2 * pad), paras, anchor=anchor, spacing=spacing)


A = "assets/"

# 1 — الغلاف
s = new_slide(None, 1, dark=True)
rect(s, W - M - Inches(0.16), Inches(1.7), Inches(0.16), Inches(2.9), LIME, shape=MSO_SHAPE.RECTANGLE)
text(s, M, Inches(1.55), W - 2 * M - Inches(0.5), Inches(1.4), "سبّاق", 80, PAPER, True)
text(s, M, Inches(2.95), W - 2 * M - Inches(0.5), Inches(1.6),
     ["نرتّب باقات الجوال حسب تصرّف العميل وهو يتصفّح", ("قبل الشراء، وبدون أي تاريخ استخدام", 26, False, LIME)], 30, PAPER, True)
text(s, M, Inches(5.5), W - 2 * M - Inches(0.5), Inches(0.9),
     ["تيليثون ٢٠٢٦ · المسار الأول · التحدي ١.١ «اختيار الباقة المناسبة»", ("Sabbaq Labs", 14, False, MUTED)], 16, PAPER)
notes(s, "السلام عليكم. نحن سبّاق. فكرتنا جملة وحدة: المتجر يرتّب الباقات حسب تصرّف العميل وهو يتصفّح، مو حسب السعر. وهذا يصير قبل الشراء، وبدون ما نحتاج أي تاريخ استخدام. [١٠ ثواني]")

# 2 — الرقم الكبير
s = new_slide("٦٨٫٢ مليون اشتراك جوال، وأغلبها مسبق الدفع يختار باقته بالتخمين", 2, kicker="الوضع")
text(s, M, Inches(2.0), Inches(6.4), Inches(2.2), ["68.2", ("مليون اشتراك جوال في المملكة (٢٠٢٤)", 22, False, INK)], 120, GREEN, True, spacing=0.9)
cw, ch, gx = Inches(5.6), Inches(1.55), W - M - Inches(5.6)
stat(s, gx, Inches(1.75), cw, ch, "≈٧٠٪", "من خطوط الجوال مسبقة الدفع: بلا عقد، ويغادر بسهولة", "تقدير محلل · أرقام بلس ≈٢٠٢٣", size=30)
stat(s, gx, Inches(3.45), cw, ch, "٣٫١–٦٫٥٪ شهريًا", "تسرّب مسبق الدفع في الأسواق الناشئة (٣٧–٨٠٪ بالسنة)", "Juvo & Strategy Analytics ٢٠١٩ · ليس رقمًا سعوديًا", size=30)
stat(s, gx, Inches(5.15), cw, ch, "٥٥٪", "يستخدمون ٢٠٪ أو أقل من بيانات باقتهم: الناس تشتري بالتخمين", "Ofcom بريطانيا ٢٠٢٤ · لا يوجد رقم سعودي منشور", size=30)
source(s, "هيئة الاتصالات والفضاء والتقنية، خبر N2025051201 (٢٠٢٤)")
notes(s, "في السعودية ٦٨ مليون اشتراك جوال، حسب هيئة الاتصالات. وتقريبًا ٧٠٪ منها مسبق الدفع. عميل مسبق الدفع ما عنده عقد، ويقدر يغيّر المشغّل متى ما بغى. وفي الأسواق المشابهة يغادر بين ٣ و٦٪ منهم كل شهر. نقولها بصراحة: هذا الرقم ليس سعوديًا، والمشغّلين ما ينشرونه. وفي بريطانيا ٥٥٪ يستخدمون خُمس بياناتهم أو أقل. يعني الناس تختار بالتخمين. [٣٥ ثانية]")

# 3 — رحلة العميل
s = new_slide("العميل يختار وهو ما يعرف استهلاكه، والمتجر يرتّب له بالسعر", 3, kicker="المشكلة")
steps = [("يفتح المتجر", "عشرات الباقات بأسماء متشابهة"), ("ما يعرف كم يستهلك", "ما عنده تاريخ: جديد أو مقيم وصل حديثًا"),
         ("يرتّب بالسعر أو يخمّن", "أغلب المتاجر: «الأقل سعرًا» أو «الأكثر مبيعًا»"), ("يدفع زيادة أو تنقصه", "ما أحد قال له إن الباقة ما تناسبه"),
         ("يغيّر الباقة أو المشغّل", "تسرّب كان ممكن نمنعه من أول يوم")]
n_, gap = len(steps), Inches(0.22)
bw = (W - 2 * M - gap * (n_ - 1)) / n_
for i, (t, sub) in enumerate(steps):
    x = W - M - bw * (i + 1) - gap * i  # من اليمين لليسار
    last = i == n_ - 1
    card(s, x, Inches(2.15), bw, Inches(2.4), [("١٢٣٤٥"[i], 26, True, LIME if last else GREEN), (t, 18, True, PAPER if last else INK), (sub, 13, False, LIME if last else MUTED)], HI if last else SOFT, pad=0.2)
    if i:
        arrow(s, x + bw + gap - Inches(0.02), Inches(3.35), x + bw + Inches(0.02), Inches(3.35), MUTED)
stat(s, W - M - Inches(5.9), Inches(4.8), Inches(5.9), Inches(1.85), "٣٠٪ مقابل ٣٪", "اشتروا لما عُرض عليهم ٦ خيارات، مقابل ٢٤ خيارًا. كثرة الخيارات تقتل القرار", "Iyengar & Lepper ٢٠٠٠ · مؤشر، ونتائج تكرار التجربة متباينة", size=28)
stat(s, M, Inches(4.8), Inches(5.9), Inches(1.85), "٧٠٪", "متوسط التخلي عن سلة الشراء في التجارة الإلكترونية", "Baymard Institute · ٥٠ دراسة · رقم عام وليس للاتصالات", size=28)
source(s, "research.md، القسم ٣ و٤")
notes(s, "هذي رحلة العميل اليوم. يفتح المتجر ويلقى عشرات الباقات. ما يعرف كم يستهلك. المتجر يرتّب له بالسعر، فيختار بالتخمين. النتيجة إنه يدفع زيادة أو تنقصه البيانات، وبعدها يغيّر. والبحث يقول إن كثرة الخيارات تقلل الشراء. لهذا سبّاق يعرض أفضل ثلاث باقات فقط. [٣٠ ثانية]")

# 4 — الخريطة
s = new_slide("نبدأ من الرياض: ٨٫٦ مليون نسمة، ٤٨٪ منهم غير سعوديين", 4, kicker="من يعاني أكثر")
fit_picture(s, A + "map.png", M, Inches(1.75), Inches(7.2), Inches(5.2))
x0, w0 = W - M - Inches(4.9), Inches(4.9)
stat(s, x0, Inches(1.9), w0, Inches(1.5), "١٣٫٤ مليون", "مقيم غير سعودي (٤١٫٦٪ من السكان)", "تعداد ٢٠٢٢ · KAPSARC", size=30)
stat(s, x0, Inches(3.55), w0, Inches(1.5), "٣٫٩٧ مليون", "عمالة منزلية: سعر قليل ومكالمات دولية", "الربع الثالث ٢٠٢٤ · Saudi Gazette", size=30)
stat(s, x0, Inches(5.2), w0, Inches(1.5), "≈١٫٣٦ مليون", "طالب جامعي: سوشل كثير وميزانية محدودة", "٢٠٢٣ · Saudipedia (مصدر ثانوي)", size=30)
source(s, "تعداد ٢٠٢٢ (KAPSARC، Argaam)؛ الرياض ٤٨٫٣٪ غير سعوديين (GLMM) · حدود المناطق: geoBoundaries")
notes(s, "مين أكثر واحد يعاني؟ اللي ما عنده تاريخ استخدام: المقيم الجديد، والعامل المنزلي، والطالب. في المملكة ١٣ مليون مقيم غير سعودي. والرياض وحدها فيها ٨٫٦ مليون، تقريبًا نصفهم غير سعوديين. لهذا نقترح التجربة الأولى في الرياض. [٢٥ ثانية]")

# 5 — الفرصة
s = new_slide("≈١١٢ مليون ريال سنويًا من عملاء كانوا بيغادرون (تقدير متحفظ)", 5, kicker="الفرصة · تقدير")
fit_picture(s, A + "funnel.png", M, Inches(1.85), Inches(8.3), Inches(3.9))
x0, w0 = W - M - Inches(3.9), Inches(3.9)
rect(s, x0, Inches(1.85), w0, Inches(4.75), SOFT)
text(s, x0 + Inches(0.3), Inches(2.05), w0 - Inches(0.6), Inches(0.5), "٣٠٠ ألف × ٦ أشهر × ٦٢ ريال", 17, INK, True)
text(s, x0 + Inches(0.3), Inches(2.55), w0 - Inches(0.6), Inches(0.9), "≈١١٢ مليون ريال", 36, GREEN, True)
text(s, x0 + Inches(0.3), Inches(3.35), w0 - Inches(0.6), Inches(0.4), "بالسنة · السيناريو الأساسي", 13, MUTED)
rows = [("متحفظ", "≈١٤ مليون"), ("أساسي", "≈١١٢ مليون"), ("متفائل", "≈١٫١٨ مليار"), ("موبايلي (أساسي)", "≈٢٤ مليون")]
for i, (k, v) in enumerate(rows):
    y = Inches(3.9) + Inches(0.48) * i
    text(s, x0 + Inches(1.75), y, w0 - Inches(2.05), Inches(0.4), k, 14, INK, i == 1)
    text(s, x0 + Inches(0.3), y, Inches(1.5), Inches(0.4), v, 14, GREEN if i == 1 else INK, True, align=PP_ALIGN.LEFT)
text(s, x0 + Inches(0.3), Inches(5.85), w0 - Inches(0.6), Inches(0.7), "١٠٪ و٢٠٪ و٦ أشهر افتراضات غير منشورة، والتجربة تقيسها", 11, MUTED)
text(s, M, Inches(6.05), Inches(7.9), Inches(0.7), "نحسب الاحتفاظ فقط، بدون رفع التحويل أو الترقية. و٦٢ ريال متوسط مختلط من زين، فقد يكون أقل لمسبق الدفع.", 12, MUTED)
source(s, "CST ٢٠٢٤ · أرقام بلس (٧٠٪) · Juvo ٢٠١٩ (٣٫١٪) · عرض نتائج زين FY2024 (٦٢ ريال) · الحساب في research.md §٦")
notes(s, "كم تسوى الفرصة؟ نحسبها بصراحة. ٤٧ مليون خط مسبق الدفع. لو أخذنا أقل نسبة تسرّب، يغادر ١٥ مليون في السنة. نفترض إن ١٠٪ منهم غادروا بسبب باقة ما تناسبهم، وإن سبّاق يحتفظ بخُمسهم. هذا ٣٠٠ ألف عميل، كل واحد يبقى ٦ أشهر زيادة بـ٦٢ ريال، يعني تقريبًا ١١٢ مليون ريال بالسنة. هذا تقدير، والافتراضات هي بالضبط اللي تقيسها التجربة. [٤٠ ثانية]")

# 6 — الحل
s = new_slide("سبّاق يقرأ التصفّح ويرتّب الباقات لحظيًا، ويقول للعميل ليش", 6, kicker="الحل")
cols = [("١", "يقرأ", "٤–٦ أسئلة اختيارية حسب الفرع، وكل توقف أو فتح أو مقارنة يُسجَّل كإشارة."),
        ("٢", "يرتّب", "XGBoost داخل المتصفح يدمج التصفّح مع الأجوبة والميزانية، ويحدّث أفضل ٣ مع كل إشارة. الأجوبة ما تنرمي بعد أول ضغطة."),
        ("٣", "يشرح ويخيّر", "«ليش تناسبني؟» بلغة العميل، ومفاضلة بضغطة وحدة: «أبي أوفّر» أو «أبي بيانات أكثر».")]
cw = (W - 2 * M - Inches(0.5)) / 3
for i, (num, t, d) in enumerate(cols):
    x = W - M - cw * (i + 1) - Inches(0.25) * i
    card(s, x, Inches(2.0), cw, Inches(4.0), [(num, 54, True, LIME if i == 1 else GREEN), (t, 28, True, PAPER if i == 1 else INK), (d, 16, False, PAPER if i == 1 else INK)], HI if i == 1 else SOFT, pad=0.35, spacing=1.25)
text(s, M, Inches(6.3), W - 2 * M, Inches(0.5), "٨٥ باقة شهرية من ٧ مشغّلين بأسعار رسمية · بدون حساب ولا تاريخ استخدام", 17, GREEN, True, align=PP_ALIGN.CENTER)
notes(s, "الحل ثلاث خطوات. يقرأ: أسئلة قليلة اختيارية، وكل توقف أو فتح أو مقارنة. يرتّب: نموذج يدمج هالإشارات مع أجوبته وميزانيته، ويحدّث أفضل ثلاث باقات لحظيًا. ويشرح: ليش هذي تناسبك، ويخلّيه يختار بضغطة بين التوفير والبيانات. والكتالوج فيه ٨٥ باقة من سبعة مشغّلين بأسعارهم الرسمية. [٢٥ ثانية]")

# 7 — الديمو
s = new_slide("في ٤٥ ثانية: ٦ أسئلة وتصفّح، والترتيب يحترم احتياج العميل", 7, kicker="الديمو")
shots = ["s1-question.png", "s2-list.png", "s4-compare.png"]
caps = ["١ · يتصل بأهله برا كل أسبوع، وميزانيته ٥٠–٨٩", "٢ · أفضل ٣: باقات فليكس فيها دقائق دولية", "٣ · فتح «ريد بُل»، والأنسب بقيت فليكس ٧٥"]
pw, ph = Inches(3.35), Inches(4.75)
gap = (W - 2 * M - 3 * pw) / 2
for i, (f, c) in enumerate(zip(shots, caps)):
    x = W - M - pw * (i + 1) - gap * i
    fit_picture(s, A + f, x, Inches(1.7), pw, ph)
    text(s, x - Inches(0.15), Inches(6.5), pw + Inches(0.3), Inches(0.5), c, 13, INK, True, align=PP_ALIGN.CENTER)
    if i:
        arrow(s, x + pw + gap * 0.85, Inches(4.0), x + pw + gap * 0.15, Inches(4.0))
notes(s, "خلّوني أوريكم. [افتح الديمو، أو اعرض هالشريحة لو الإنترنت ضعيف.] عميل مقيم يتصل بأهله برا كل أسبوع، وميزانيته من ٥٠ إلى ٨٩ ريال. بعد ست أسئلة، أفضل ثلاث باقات كلها فيها دقائق دولية وبحدود ميزانيته. بعدها يفتح باقة ريد بُل اللي ما فيها دولي. النموذج يلاحظ الاهتمام ويرفعها، بس ما ينسى كلامه: الأنسب تبقى سوا فليكس ٧٥. وفوق المقارنة يطلع له خيار واضح: يوفّر، أو ياخذ ٢٠ جيجا زيادة بـ١١ ريال ونص. [٤٥ ثانية]")

# 8 — لماذا ينجح (التقنية)
s = new_slide("نموذج رئيسي في المتصفح، ونماذج مساعدة بوزن محدود", 8, kicker="لماذا ينجح")
pipe = [("أحداث المتجر", "توقف · فتح · مقارنة · حفظ · اختيار في المفاضلة"), ("١١ ميزة", "السعر، الجيجا، مدة التوقف، الحداثة، القرب من نطاق السعر"),
        ("XGBoost", "١٢٠ شجرة · ترتيب NDCG · يشتغل محليًا بلا خادم"), ("نماذج مساعدة", "نية الشراء ومواصفات الباقة · RetailRocket · Diginetica · Ogbo"), ("دمج مع الأجوبة", "وزن الأجوبة يقل كلما زاد التصفّح · الميزانية قيد")]
bw = (W - 2 * M - Inches(0.25) * 4) / 5
for i, (t, d) in enumerate(pipe):
    x = W - M - bw * (i + 1) - Inches(0.25) * i
    card(s, x, Inches(1.85), bw, Inches(2.05), [(t, 18, True, LIME if i == 2 else INK), (d, 12, False, PAPER if i == 2 else MUTED)], HI if i == 2 else SOFT, pad=0.18, spacing=1.2)
    if i:
        arrow(s, x + bw + Inches(0.23), Inches(2.9), x + bw + Inches(0.02), Inches(2.9), MUTED)
rect(s, W - M - Inches(5.9), Inches(4.2), Inches(5.9), Inches(2.4), SOFT)
text(s, W - M - Inches(5.6), Inches(4.35), Inches(5.3), Inches(2.2),
     [("بصراحة", 16, True, GREEN), "النموذج الرئيسي متدرّب على جلسات محاكاة، مو عملاء حقيقيين.",
      "نية الشراء: يصيب المنتج المشترى أولًا ٦١٫٧٪ مقابل ٥٩٫٢٪ لـ«الأكثر مشاهدة» (Diginetica، متجر إلكتروني).",
      "مواصفات الباقة: ٦٦٫٥٪ مقابل ٦٢٫٠٪ لـ«الأرخص» (استبيان في نيجيريا)، فوزنه في الترتيب محدود."], 13, INK, spacing=1.25)
rect(s, M, Inches(4.2), Inches(5.9), Inches(2.4), SOFT)
text(s, M + Inches(0.3), Inches(4.35), Inches(5.3), Inches(0.5), "اختبار اتساق على كل مسارات الأسئلة", 16, INK, True)
text(s, M + Inches(0.3), Inches(4.85), Inches(5.3), Inches(0.9), "٦٢٥ من ٧٣٩", 44, GREEN, True)
text(s, M + Inches(0.3), Inches(5.7), Inches(5.3), Inches(0.8), "٨٥٪: الباقة الأولى تكفي وبالميزانية · الترتيب بالسعر: صفر\nيقيس احترام ما قاله العميل، وليس دقة مع عملاء حقيقيين", 12, MUTED, spacing=1.2)
source(s, "npx tsx scripts/evaluate.ts → docs/evaluation.md · src/data/*-ranker.json · src/data/diginetica-intent.json")
notes(s, "ليش يشتغل؟ الأحداث تتسجّل في المتصفح وتتحوّل إلى ١١ ميزة، ونموذج XGBoost فيه ١٢٠ شجرة يرتّبها محليًا بدون خادم. ومعه نماذج مساعدة: نية الشراء من بيانات متاجر حقيقية، ومواصفات الباقة من دراسة اختيار باقات. وزنها محدود لأنها من مجال أو سوق ثاني. بعدها ندمج الترتيب مع أجوبة العميل. ونقولها بصراحة: النموذج الرئيسي مدرّب على محاكاة. واختبار الاتساق على كل مسارات الأسئلة: الباقة الأولى تكفي العميل وبحدود ميزانيته في ٨٥٪ من المسارات، مقابل صفر لو رتّبنا بالسعر. هذا اتساق، مو دقة. الدقة تثبتها التجربة. [٤٠ ثانية]")

# 9 — الدليل
s = new_slide("نفس الفكرة نجحت عند مشغّلين ومنصات عالمية", 9, kicker="الدليل")
cases = [("Telefónica o2 (ألمانيا)", "+٢٧٥٪", "تحويل من توصيات ذكية في متجر الباقات", "دراسة حالة من المورّد e-dialog"),
         ("M1 (سنغافورة)", "من ٣٫٨٪ إلى ٧٫٣٧٪", "تحويل بالتخصيص اللحظي", "دراسة حالة من المورّد Tealium"),
         ("Netflix", "+١ مليار $/سنة", "قيمة التوصيات في تقليل التسرّب", "Gomez-Uribe & Hunt، ACM ٢٠١٥"),
         ("Facebook", "مدة النظر", "إشارة اهتمام في ترتيب المنشورات (٢٠١٥–٢٠١٦)", "Fortune، VentureBeat"),
         ("Alibaba · DIN", "سجل التصفّح", "يرتّب حسب الاهتمام المستنتج من السلوك", "arXiv 1706.06978")]
cw = (W - 2 * M - Inches(0.2) * 4) / 5
for i, (who, big, what, src) in enumerate(cases):
    x = W - M - cw * (i + 1) - Inches(0.2) * i
    card(s, x, Inches(1.9), cw, Inches(3.4), [(who, 15, True, INK), (big, 24, True, GREEN), (what, 13, False, INK), (src, 9, False, MUTED)], pad=0.2, spacing=1.2)
rect(s, M, Inches(5.7), W - 2 * M, Inches(0.9), HI)
text(s, M + Inches(0.4), Inches(5.7), W - 2 * M - Inches(0.8), Inches(0.9),
     "في الخليج: بحثنا ولم نجد حالة منشورة لمشغّل يرتّب الباقات حسب السلوك. أول من يطبّقها يأخذ السبق.", 17, LIME, True, anchor=MSO_ANCHOR.MIDDLE)
notes(s, "هل الفكرة مجرّبة؟ نعم. o2 في ألمانيا، وM1 في سنغافورة، طبّقوا توصيات ذكية في متجر الباقات. أرقامهم من دراسات حالة الموردين، فنعرضها كمؤشر. Netflix تقدّر قيمة التوصيات بأكثر من مليار دولار بالسنة من تقليل التسرّب. وFacebook تستخدم مدة النظر نفسها. وفي الخليج ما لقينا أحد نشر هذا، وهذي فرصة. [٣٠ ثانية]")

# 10 — قبل وبعد
s = new_slide("مع سبّاق، الباقة الأولى تكفي العميل في ٨٥٪ من المسارات", 10, kicker="الأثر المتوقع")
rows = [("", "اليوم (ترتيب بالسعر)", "مع سبّاق"),
        ("ترتيب الباقات", "نفس الترتيب للكل", "حسب تصفّح كل عميل وأجوبته"),
        ("الباقة الأولى تكفيه وبميزانيته*", "صفر من ٧٣٩ مسار", "٦٢٥ من ٧٣٩ (٨٥٪)"),
        ("يعرف ليش هذي الباقة", "لا", "سبب بلغته تحت كل ترشيح"),
        ("يعرف إنها فوق ميزانيته", "لا", "«أغلى من ميزانيتك بـX ريال»"),
        ("يحتاج تاريخ استخدام أو حساب", "—", "لا · الجلسة الحالية تكفي"),
        ("يختار بين التوفير والبيانات", "يحسبها بنفسه", "بضغطة: «أبي أوفّر» أو «أبي بيانات أكثر»")]
tw = W - 2 * M
c1, c2 = Inches(4.2), Inches(3.8)
c3 = tw - c1 - c2
for r, (a, b, c) in enumerate(rows):
    y = Inches(1.95) + Inches(0.62) * r
    head = r == 0
    if not head and r % 2:
        rect(s, M, y, tw, Inches(0.62), PANEL, shape=MSO_SHAPE.RECTANGLE)
    if head:
        rect(s, M, y, c3, Inches(0.62), HI, line=MINT, shape=MSO_SHAPE.RECTANGLE)
    text(s, W - M - c1 + Inches(0.2), y, c1 - Inches(0.4), Inches(0.62), a, 15, INK, True, anchor=MSO_ANCHOR.MIDDLE)
    text(s, W - M - c1 - c2 + Inches(0.2), y, c2 - Inches(0.4), Inches(0.62), b, 15, MUTED if not head else INK, head, anchor=MSO_ANCHOR.MIDDLE)
    text(s, M + Inches(0.2), y, c3 - Inches(0.4), Inches(0.62), c, 15, LIME if head else GREEN, True, anchor=MSO_ANCHOR.MIDDLE)
text(s, M, Inches(6.4), tw, Inches(0.5), "* اختبار اتساق على ١٤٧٢ مسار أسئلة. ٧٣٣ مسار ما لها أي باقة شهرية تكفي بالميزانية (مثل نت كثير بأقل من ٥٠ ريال)، فاستبعدناها. الأثر على التحويل والتسرّب يُقاس في التجربة.", 11, MUTED)
source(s, "docs/evaluation.md")
notes(s, "قبل وبعد. اليوم كل العملاء يشوفون نفس الترتيب. مع سبّاق، كل عميل يشوف ترتيبه، ويعرف ليش، ويختار بضغطة بين التوفير والبيانات. والباقة الأولى تكفيه وبميزانيته في ٨٥٪ من المسارات، مقابل صفر لو رتّبنا بالسعر. أما أثرها على الشراء والتسرّب فنقيسه في التجربة، وما نخمّنه. [٢٥ ثانية]")

# 11 — نموذج العمل والتجربة
s = new_slide("نبيع للمشغّل، ونربط سعرنا بالنتيجة، ونبدأ بتجربة ٩٠ يومًا", 11, kicker="نموذج العمل")
half = (W - 2 * M - Inches(0.4)) / 2
xr = W - M - half
rect(s, xr, Inches(1.95), half, Inches(3.9), SOFT)
text(s, xr + Inches(0.35), Inches(2.15), half - Inches(0.7), Inches(4.4),
     [("B2B للمشغّلين", 22, True, INK),
      "• سكربت يُضاف لمتجر المشغّل (الموقع أو التطبيق)، ويقرأ الكتالوج من المشغّل نفسه",
      "• رسوم تشغيل + جزء مربوط بالاحتفاظ المقاس في التجربة",
      "• يبدأ بمشغّل واحد، ثم بقية المشغّلين والافتراضيين، ثم الخليج",
      "• البيانات تبقى عند المشغّل، وسبّاق ما يحتاج هوية العميل"], 16, INK, spacing=1.35)
rect(s, M, Inches(1.95), half, Inches(3.9), HI)
text(s, M + Inches(0.35), Inches(2.15), half - Inches(0.7), Inches(4.4),
     [("التجربة الأولى · ٩٠ يومًا", 22, True, LIME),
      "• متجر مسبق الدفع لمشغّل واحد في الرياض",
      "• ٥٠٪ يشوفون الترتيب الحالي، و٥٠٪ يشوفون سبّاق",
      "• نقيس: نسبة الشراء، وهل اشترى من أول ٣ باقات، والتجديد بعد ٢٨ يومًا، وتغيير الباقة خلال ٦٠ يومًا",
      "• بعدها نقرر بالأرقام: نكمل أو نوقف"], 16, PAPER, spacing=1.35)
notes(s, "نموذج العمل B2B. نبيع للمشغّل سكربت يركب على متجره، ونربط جزء من السعر بالاحتفاظ اللي نقيسه. نبدأ بتجربة ٩٠ يومًا في الرياض: نص العملاء يشوفون الترتيب الحالي، والنص الثاني يشوفون سبّاق. ونقيس الشراء، والتجديد بعد ٢٨ يومًا، وتغيير الباقة. والقرار بعدها يكون بالأرقام. [٣٠ ثانية]")

# 12 — الفريق
s = new_slide("الفريق: Sabbaq Labs", 12, kicker="من نحن")
names = ["[الاسم] · الدور", "[الاسم] · الدور", "[الاسم] · الدور", "[الاسم] · الدور"]
cw = (W - 2 * M - Inches(0.3) * 3) / 4
for i, nm in enumerate(names):
    x = W - M - cw * (i + 1) - Inches(0.3) * i
    rect(s, x, Inches(2.2), cw, Inches(3.2), SOFT)
    circ = rect(s, x + cw / 2 - Inches(0.7), Inches(2.5), Inches(1.4), Inches(1.4), LINE, shape=MSO_SHAPE.OVAL)
    text(s, x + Inches(0.2), Inches(4.2), cw - Inches(0.4), Inches(0.9), nm, 17, INK, True, align=PP_ALIGN.CENTER)
text(s, M, Inches(5.8), W - 2 * M, Inches(0.6), "يُعبّأ قبل العرض: الأسماء والأدوار (سؤال مفتوح في questions-for-nawaf.md)", 13, MUTED, align=PP_ALIGN.CENTER)
notes(s, "عرّف الفريق: الاسم، والدور، وأهم شي سويته في سبّاق. [١٥ ثانية]")

# 13 — الطلب
s = new_slide("نطلب مشغّلًا واحدًا و٩٠ يومًا، ونرجع لكم بالأرقام", 13, dark=True, kicker="الطلب")
asks = [("شريك تجربة", "مشغّل واحد يفتح لنا متجر مسبق الدفع في الرياض"), ("كتالوج حي", "واجهة أو ملف أسعار رسمي يتحدّث تلقائيًا، بما فيها الافتراضيين"),
        ("إرشاد", "خبير منتجات مسبق الدفع يراجع مؤشرات التجربة معنا")]
cw = (W - 2 * M - Inches(0.5)) / 3
for i, (t, d) in enumerate(asks):
    x = W - M - cw * (i + 1) - Inches(0.25) * i
    card(s, x, Inches(2.2), cw, Inches(2.6), [(t, 24, True, LIME), (d, 16, False, PAPER)], HI, pad=0.35, spacing=1.3)
text(s, M, Inches(5.3), W - 2 * M, Inches(1.0), "سبّاق: الباقة الصح من أول مرة.", 34, PAPER, True, align=PP_ALIGN.CENTER)
notes(s, "طلبنا واضح: مشغّل واحد، و٩٠ يومًا، وكتالوج أسعار حي. ونرجع لكم بأرقام حقيقية بدل التقديرات. سبّاق: الباقة الصح من أول مرة. شكرًا. [٢٠ ثانية] — المجموع تقريبًا ٥:٣٠ دقائق، أقل من حد الست دقائق.")

prs.save("../Sabbaq-Pitch.pptx")
print("saved")
