"""Build a situation report PDF (FR-15): key figures, trend analysis, epi curve, counts by
place, disease background and the event summary table. Approved events only.

Disease maps join the report when GeoDjango arrives (roadmap phase 10).
"""
from __future__ import annotations

import io
from datetime import date, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

import matplotlib
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from analytics import charts, queries

from .models import DiseaseProfile

NAVY = colors.HexColor("#0b3d5c")
MUTED = colors.HexColor("#6b7785")
LINE = colors.HexColor("#d0d7de")
MAX_EVENT_ROWS = 300


def _register_fonts() -> tuple[str, str]:
    """DejaVu Sans (shipped with matplotlib) covers far more scripts than Helvetica."""
    folder = Path(matplotlib.get_data_path()) / "fonts" / "ttf"
    try:
        if "DejaVu" not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont("DejaVu", str(folder / "DejaVuSans.ttf")))
            pdfmetrics.registerFont(TTFont("DejaVu-Bold", str(folder / "DejaVuSans-Bold.ttf")))
        return "DejaVu", "DejaVu-Bold"
    except Exception:  # pragma: no cover - fonts missing from a stripped install
        return "Helvetica", "Helvetica-Bold"


def _styles():
    regular, bold = _register_fonts()
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("title", parent=base["Title"], fontName=bold, fontSize=18,
                                textColor=NAVY, alignment=TA_LEFT, spaceAfter=2 * mm),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], fontName=bold, fontSize=12,
                             textColor=NAVY, spaceBefore=5 * mm, spaceAfter=2 * mm),
        "body": ParagraphStyle("body", parent=base["BodyText"], fontName=regular, fontSize=9,
                               leading=12.5),
        "small": ParagraphStyle("small", parent=base["BodyText"], fontName=regular,
                                fontSize=7.5, leading=9.5, textColor=MUTED),
        "cell": ParagraphStyle("cell", parent=base["BodyText"], fontName=regular, fontSize=7.5,
                               leading=9),
        "regular": regular,
        "bold": bold,
    }


def _table(rows, widths, styles, header=True, numeric_from: int | None = None) -> Table:
    table = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
    commands = [
        ("FONT", (0, 0), (-1, -1), styles["regular"], 8),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.25, LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]
    if header:
        commands += [("FONT", (0, 0), (-1, 0), styles["bold"], 8),
                     ("TEXTCOLOR", (0, 0), (-1, 0), MUTED)]
    if numeric_from is not None:
        commands.append(("ALIGN", (numeric_from, 0), (-1, -1), "RIGHT"))
    table.setStyle(TableStyle(commands))
    return table


def _n(value) -> str:
    return "—" if value is None else f"{value:,}"


def _change(now: int, before: int) -> str:
    if before == 0:
        return "new" if now else "—"
    percent = (now - before) / before * 100
    return f"{percent:+.0f}%"


def _image(png: bytes, width_mm: float) -> Image:
    image = Image(io.BytesIO(png))
    ratio = image.imageHeight / image.imageWidth
    image.drawWidth = width_mm * mm
    image.drawHeight = width_mm * mm * ratio
    return image


def trend_rows(filters: queries.EventFilters, start: date, end: date) -> list[dict]:
    """Per disease: this period against the period of the same length just before it."""
    days = (end - start).days + 1
    previous = queries.EventFilters(**{**filters.__dict__,
                                       "date_from": start - timedelta(days=days),
                                       "date_to": start - timedelta(days=1)})
    now_rows = {r["disease"]: r for r in queries.summary(filters)["by_disease"]}
    before_rows = {r["disease"]: r for r in queries.summary(previous)["by_disease"]}
    out = []
    for disease in sorted(set(now_rows) | set(before_rows)):
        current = now_rows.get(disease, {"events": 0, "confirmed": 0, "deaths": 0})
        before = before_rows.get(disease, {"events": 0, "confirmed": 0, "deaths": 0})
        out.append({"disease": disease, "now": current, "before": before})
    return out


def build_pdf(*, title: str, start: date, end: date, diseases: list[str],
              countries: list[str]) -> bytes:
    styles = _styles()
    filters = queries.EventFilters(diseases=diseases, countries=countries, date_from=start,
                                   date_to=end)
    summary = queries.summary(filters)
    totals = summary["totals"]
    all_diseases = queries.filter_options()["diseases"]
    interval = "day" if (end - start).days <= 31 else "week"
    curve = queries.epi_curve(filters, interval)
    trends = trend_rows(filters, start, end)

    story = [
        Paragraph(escape(title), styles["title"]),
        Paragraph(
            f"Situation report · {start:%d %b %Y} to {end:%d %b %Y} · "
            f"{escape(', '.join(diseases) or 'All diseases')} · "
            f"{escape(', '.join(countries) or 'All countries')}",
            styles["body"],
        ),
        Paragraph(
            f"Generated {timezone.now():%d %b %Y %H:%M} UTC from moderator-approved events in "
            "the Regional Zoonotic Disease Observatory (RZDO-EWS).",
            styles["small"],
        ),
        Spacer(1, 4 * mm),
    ]

    figures = [["Events", "Confirmed cases", "Suspected cases", "Deaths", "Countries"],
               [_n(totals["events"]), _n(totals["confirmed"]), _n(totals["suspected"]),
                _n(totals["deaths"]), _n(totals["countries"])]]
    key = _table(figures, [34 * mm] * 5, styles)
    key.setStyle(TableStyle([("FONT", (0, 1), (-1, 1), styles["bold"], 14),
                             ("TOPPADDING", (0, 1), (-1, 1), 4)]))
    story += [Paragraph("Key figures", styles["h2"]), key]

    story.append(Paragraph("Trend against the previous period", styles["h2"]))
    if trends:
        rows = [["Disease", "Events", "Change", "Confirmed", "Change", "Deaths", "Change"]]
        for row in trends:
            now, before = row["now"], row["before"]
            rows.append([
                Paragraph(escape(row["disease"] or "Unknown"), styles["cell"]),
                _n(now["events"]), _change(now["events"], before["events"]),
                _n(now["confirmed"]), _change(now["confirmed"], before["confirmed"]),
                _n(now["deaths"]), _change(now["deaths"], before["deaths"]),
            ])
        story.append(_table(rows, [46 * mm, 20 * mm, 20 * mm, 22 * mm, 20 * mm, 20 * mm,
                                   20 * mm], styles, numeric_from=1))
        story.append(Paragraph(_trend_text(trends, (end - start).days + 1), styles["body"]))
    else:
        story.append(Paragraph("No approved events in this period or the one before.",
                               styles["body"]))

    story += [
        Paragraph("Epidemic curve", styles["h2"]),
        _image(charts.epi_curve_png(curve, "confirmed", all_diseases), 170),
        Paragraph(f"Confirmed cases per {interval}, by disease. Events without a date are "
                  f"not shown ({summary['undated']}).", styles["small"]),
    ]

    if summary["by_country"]:
        country_rows = [(r["country"], r["events"]) for r in summary["by_country"]]
        block = [Paragraph("Events by country", styles["h2"]),
                 _image(charts.bar_png(country_rows, "Events"), 150)]
        story.append(KeepTogether(block))
    if summary["by_district"]:
        rows = [["District", "Country", "Events", "Confirmed", "Deaths"]]
        rows += [[Paragraph(escape(r["district"]), styles["cell"]),
                  Paragraph(escape(r["country"]), styles["cell"]),
                  _n(r["events"]), _n(r["confirmed"]), _n(r["deaths"])]
                 for r in summary["by_district"][:20]]
        story += [Paragraph("Most affected districts", styles["h2"]),
                  _table(rows, [50 * mm, 45 * mm, 22 * mm, 25 * mm, 22 * mm], styles,
                         numeric_from=2)]

    profiles = DiseaseProfile.objects.filter(
        disease_name__in=[r["disease"] for r in summary["by_disease"]],
    )
    if profiles:
        story.append(Paragraph("Background", styles["h2"]))
        for profile in profiles:
            story.append(Paragraph(f"<b>{escape(profile.disease_name)}</b>", styles["body"]))
            for paragraph in profile.background.split("\n\n"):
                story.append(Paragraph(escape(paragraph.strip()).replace("\n", "<br/>"),
                                       styles["body"]))

    story.append(Paragraph("Event summary", styles["h2"]))
    events = list(
        queries.approved_events(filters).prefetch_related("sources__article__source")
        .order_by("-reference_date", "disease")[:MAX_EVENT_ROWS]
    )
    if events:
        rows = [["Date", "Disease", "Place", "Cases", "Deaths", "Source"]]
        for event in events:
            primary = event.primary_source()
            source = ""
            if primary:
                source = primary.article.source_name or primary.article.source.name
            rows.append([
                event.reference_date.strftime("%d %b %Y") if event.reference_date else "—",
                Paragraph(escape(event.disease or event.disease_as_extracted), styles["cell"]),
                Paragraph(escape(event.place or "—"), styles["cell"]),
                _n(event.confirmed_case_count), _n(event.fatality_count),
                Paragraph(escape(source), styles["cell"]),
            ])
        story.append(_table(rows, [20 * mm, 30 * mm, 50 * mm, 16 * mm, 16 * mm, 38 * mm],
                            styles))
        if totals["events"] > MAX_EVENT_ROWS:
            story.append(Paragraph(
                f"The newest {MAX_EVENT_ROWS} of {totals['events']:,} events are listed. "
                "Download the full list as CSV from the dashboard.", styles["small"]))
    else:
        story.append(Paragraph("No approved events match.", styles["body"]))

    buffer = io.BytesIO()
    document = SimpleDocTemplate(buffer, pagesize=A4, title=title, author="RZDO-EWS",
                                 leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                                 bottomMargin=16 * mm)

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont(styles["regular"], 7)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 9 * mm, f"RZDO-EWS · {title}")
        canvas.drawRightString(A4[0] - 18 * mm, 9 * mm, f"Page {doc.page}")
        canvas.restoreState()

    document.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


def _trend_text(trends: list[dict], days: int) -> str:
    """One sentence per disease that changed, in plain words."""
    parts = []
    for row in trends:
        now, before = row["now"]["events"], row["before"]["events"]
        name = escape(row["disease"] or "Unknown disease")
        if before == 0 and now:
            parts.append(f"{name}: {now} event{'s' if now != 1 else ''}, none in the "
                         f"previous {days} days.")
        elif now == 0 and before:
            parts.append(f"{name}: no events, against {before} in the previous {days} days.")
        elif now > before:
            parts.append(f"{name}: up from {before} to {now} events.")
        elif now < before:
            parts.append(f"{name}: down from {before} to {now} events.")
        elif now:
            parts.append(f"{name}: unchanged at {now} events.")
    return " ".join(parts)
