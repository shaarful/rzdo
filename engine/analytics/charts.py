"""Chart images for situation reports and newsletters (matplotlib, rendered on the server).

Colours match the console: a fixed categorical order checked for colour-blind readers,
keyed by the disease's place in the full disease list so a disease keeps its colour.
Maps come with GeoDjango in roadmap phase 10.
"""
from __future__ import annotations

import io
from datetime import date, timedelta

import matplotlib

matplotlib.use("Agg")  # no display on servers

import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402

SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
OTHER = "#9aa5b1"
TEXT = "#1f2933"
MUTED = "#6b7785"
GRID = "#eef1f4"

MEASURE_LABELS = {
    "events": "Events",
    "confirmed": "Confirmed cases",
    "suspected": "Suspected cases",
    "deaths": "Deaths",
}


def color_for(all_diseases: list[str], disease: str) -> str:
    try:
        index = all_diseases.index(disease)
    except ValueError:
        return OTHER
    return SERIES[index] if index < len(SERIES) else OTHER


def _style(ax) -> None:
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color("#9aa5b1")
    ax.tick_params(colors=MUTED, labelsize=8, length=0)
    ax.yaxis.grid(True, color=GRID, linewidth=1)
    ax.set_axisbelow(True)


def _png(fig) -> bytes:
    buffer = io.BytesIO()
    fig.savefig(buffer, format="png", dpi=160, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    return buffer.getvalue()


def epi_curve_png(curve: dict, measure: str = "confirmed", all_diseases: list[str] | None = None,
                  width: float = 7.0, height: float = 2.8) -> bytes:
    """Stacked bars per period and disease, from analytics.queries.epi_curve()."""
    periods: list[date] = curve["periods"]
    diseases: list[str] = curve["diseases"]
    all_diseases = all_diseases or diseases
    values = {(p["period"], p["disease"]): p[measure] for p in curve["points"]}

    fig, ax = plt.subplots(figsize=(width, height))
    _style(ax)
    if not periods:
        ax.text(0.5, 0.5, "No dated events in this period", ha="center", va="center",
                color=MUTED, transform=ax.transAxes)
        ax.set_xticks([])
        ax.set_yticks([])
        return _png(fig)

    days = {"day": 0.8, "week": 5.5, "month": 24}.get(curve["interval"], 5.5)
    bottoms = [0.0] * len(periods)
    for disease in diseases:
        heights = [values.get((period, disease), 0) or 0 for period in periods]
        ax.bar(periods, heights, width=days, bottom=bottoms, label=disease or "Unknown",
               color=color_for(all_diseases, disease), edgecolor="white", linewidth=0.8,
               align="edge" if curve["interval"] != "day" else "center")
        bottoms = [b + h for b, h in zip(bottoms, heights, strict=True)]

    ax.set_ylabel(MEASURE_LABELS.get(measure, measure), color=MUTED, fontsize=8)
    # Only the reported periods: no extra tick (and overlapping label) past the last bar.
    ax.set_xlim(periods[0] - timedelta(days=days / 2), periods[-1] + timedelta(days=days * 1.2))
    ax.xaxis.set_major_locator(mdates.AutoDateLocator(maxticks=8))
    ax.xaxis.set_major_formatter(
        mdates.DateFormatter("%b %Y" if curve["interval"] == "month" else "%d %b"),
    )
    if len(diseases) > 1:
        ax.legend(frameon=False, fontsize=8, ncols=min(4, len(diseases)), loc="upper left",
                  bbox_to_anchor=(0, 1.18))
    return _png(fig)


def bar_png(rows: list[tuple[str, float]], label: str, width: float = 7.0) -> bytes:
    """Horizontal bars, largest first (counts by country or district)."""
    rows = rows[:12]
    height = max(1.2, 0.32 * len(rows) + 0.5)
    fig, ax = plt.subplots(figsize=(width, height))
    _style(ax)
    ax.yaxis.grid(False)
    ax.xaxis.grid(True, color=GRID)
    names = [name for name, _ in rows][::-1]
    counts = [count for _, count in rows][::-1]
    bars = ax.barh(names, counts, color=SERIES[0], height=0.6)
    for bar, count in zip(bars, counts, strict=True):
        ax.text(bar.get_width(), bar.get_y() + bar.get_height() / 2, f" {count:,.0f}",
                va="center", fontsize=8, color=TEXT)
    ax.set_xlabel(label, color=MUTED, fontsize=8)
    ax.tick_params(axis="y", labelsize=8, colors=TEXT)
    return _png(fig)
