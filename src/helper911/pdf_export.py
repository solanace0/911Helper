import os
from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer

FONT = "H911"


def _register_font() -> None:
    if FONT in pdfmetrics.getRegisteredFontNames():
        return
    win = os.environ.get("WINDIR", r"C:\Windows")
    for p in (Path(win) / "Fonts" / "arial.ttf", Path(win) / "Fonts" / "segoeui.ttf",
              Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")):
        if p.exists():
            pdfmetrics.registerFont(TTFont(FONT, str(p)))
            return
    raise RuntimeError("Не найден шрифт с кириллицей для PDF.")


def export_pdf(headers, rows, out_dir) -> Path:
    _register_font()
    now = datetime.now()
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"911Helper_таблица_{now:%Y-%m-%d_%H-%M}.pdf"
    cell = ParagraphStyle("c", fontName=FONT, fontSize=7.5, leading=9)
    head = ParagraphStyle("h", fontName=FONT, fontSize=8, leading=10, textColor=colors.white)
    title = ParagraphStyle("t", fontName=FONT, fontSize=12, leading=15)
    data = [[Paragraph(str(h), head) for h in headers]]
    data += [[Paragraph(str(c).replace("&", "&amp;").replace("<", "&lt;"), cell) for c in r] for r in rows]
    t = Table(data, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#2f4f6f")),
        ("GRID", (0, 0), (-1, -1), 0.3, colors.grey),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f0f3f6")]),
    ]))
    doc = SimpleDocTemplate(str(path), pagesize=landscape(A4), leftMargin=18, rightMargin=18,
                            topMargin=18, bottomMargin=18, title="911Helper")
    doc.build([Paragraph(f"911Helper — таблица. Обновлено: {now:%d.%m.%Y %H:%M}", title), Spacer(1, 8), t])
    return path
