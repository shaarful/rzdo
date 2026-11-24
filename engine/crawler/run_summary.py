"""The table behind each number on the crawl run page: articles by type of site.

The database does the counting, so the cost of a table depends on how many articles the run
has only inside the database. The result has one row per type of site, however many sites.
The sites of one type are listed separately, a page at a time, when that row is opened.
"""
from __future__ import annotations

from collections import Counter, defaultdict

from django.db.models import BooleanField, Case, Count, Max, Q, Value, When
from django.db.models.fields.json import KT

from crawler.site_types import GPHIN, GPHIN_SOURCE_IDS, site_type
from raw_content.models import RawArticle
from sources.models import Source

FULL_TEXT_SOURCES = ("original_link", "eios_fulltext")

# Tiles whose articles are stored, so they can be read back from the database.
_STORED_ARTICLES = {
    "processed": Q(),
    "full_text": Q(metadata__body_source__in=FULL_TEXT_SOURCES),
    "new": Q(is_duplicate=False),
    "matched": Q(is_keyword_matched=True),
    "published": Q(processing_status=RawArticle.ProcessingStatus.PUBLISHED),
    "duplicates": Q(is_duplicate=True),
}
TILES = frozenset({*_STORED_ARTICLES, "skipped", "errors"})
# Only stored articles say which site they came from.
SITE_TILES = frozenset(_STORED_ARTICLES)
SITES_PAGE_SIZE = 20

_DUPLICATE_REASONS = dict(RawArticle.SuppressionReason.choices)


def run_articles(run):
    """The articles a run stored. They share its `fetched_at`."""
    if not run.fetched_at:
        return RawArticle.objects.none()
    return RawArticle.objects.filter(
        source_id=run.source_id,
        created_at__gte=run.started_at,
        fetched_at=run.fetched_at,
    )


def _reason_list(reasons: Counter) -> list[dict]:
    return [
        {"reason": reason, "count": count}
        for reason, count in sorted(reasons.items(), key=lambda item: (-item[1], item[0]))
    ]


def _tile_articles(run, tile: str):
    return run_articles(run).filter(_STORED_ARTICLES[tile]).annotate(is_gphin=Case(
        When(metadata__eios__source__id__in=GPHIN_SOURCE_IDS, then=Value(True)),
        default=Value(False),
        output_field=BooleanField(),
    ))


def _stored_rows(run, tile: str) -> list[dict]:
    rows: dict[str, dict] = defaultdict(lambda: {
        "articles": 0, "our_crawl": 0, "eios_text": 0, "snippet": 0, "reasons": Counter(),
    })
    groups = (
        _tile_articles(run, tile)
        .order_by()
        .values(
            "source_type", "is_gphin", "metadata__body_source", "metadata__link_error",
            "suppression_reason",
        )
        .annotate(articles=Count("id"))
    )
    for group in groups:
        count = group["articles"]
        body_source = group["metadata__body_source"]
        row = rows[site_type(group["source_type"], group["is_gphin"])]
        row["articles"] += count
        if body_source == "original_link":
            row["our_crawl"] += count
        elif body_source == "eios_fulltext":
            row["eios_text"] += count
        elif body_source == "eios_snippet":
            row["snippet"] += count
        if tile == "duplicates":
            reason = group["suppression_reason"]
            row["reasons"][_DUPLICATE_REASONS.get(reason, reason)] += count
        elif body_source == "eios_snippet" and group["metadata__link_error"]:
            row["reasons"][group["metadata__link_error"]] += count
    return [
        {**row, "site_type": name, "reasons": _reason_list(row["reasons"])}
        for name, row in rows.items()
    ]


def _recorded_rows(run, tile: str) -> list[dict]:
    if tile == "skipped":
        return [
            {"site_type": name, "articles": count, "reasons": []}
            for name, count in run.skipped_by_type.items()
        ]
    return [
        {
            "site_type": name,
            "articles": sum(reasons.values()),
            "reasons": _reason_list(Counter(reasons)),
        }
        for name, reasons in run.errors_by_type.items()
    ]


def summarize(run, tile: str) -> dict:
    """The table for one tile, with what could not be crawled first. `tile` must be in TILES."""
    if tile in _STORED_ARTICLES:
        rows = _stored_rows(run, tile)
        recorded = True
        reason_label = "Why duplicate" if tile == "duplicates" else "Why not crawled"
        show_text_sources = run.source.content_type == Source.ContentType.EIOS
    else:
        rows = _recorded_rows(run, tile)
        # Runs from before these were recorded have a count on the tile but no types.
        recorded = bool(rows) or not getattr(run, tile)
        reason_label = "Errors"
        show_text_sources = False
    rows.sort(key=lambda row: (-row.get("snippet", 0), -row["articles"], row["site_type"]))
    return {
        "rows": rows,
        "total": sum(row["articles"] for row in rows),
        "tile_count": getattr(run, tile),
        "is_running": run.is_running,
        "recorded": recorded,
        "reason_label": reason_label,
        "show_text_sources": show_text_sources,
        "has_sites": tile in SITE_TILES,
    }


def _of_site_type(articles, name: str):
    """The articles shown in the row called `name`.

    The row name is worked out in Python, so the stored types that give that name are
    looked up first, from the few distinct types in the run.
    """
    types = articles.order_by().values_list("source_type", "is_gphin").distinct()
    matching = [
        source_type for source_type, is_gphin in types if site_type(source_type, is_gphin) == name
    ]
    if name == GPHIN:
        return articles.filter(is_gphin=True)
    return articles.filter(is_gphin=False, source_type__in=matching)


def sites(run, tile: str, name: str, page: int) -> dict:
    """One page of the sites in the row `name` of the table for `tile`, busiest first.

    EIOS articles name their site. Articles from any other source come from that source.
    `tile` must be in SITE_TILES.
    """
    groups = (
        _of_site_type(_tile_articles(run, tile), name)
        .order_by()
        .values(site_url=KT("metadata__eios__source__url"))
        .annotate(
            site_name=Max(KT("metadata__eios__source__name")),
            articles=Count("id"),
            our_crawl=Count("id", filter=Q(metadata__body_source="original_link")),
            eios_text=Count("id", filter=Q(metadata__body_source="eios_fulltext")),
            snippet=Count("id", filter=Q(metadata__body_source="eios_snippet")),
        )
        .order_by("-articles", "site_url")
    )
    start = (page - 1) * SITES_PAGE_SIZE
    found = list(groups[start:start + SITES_PAGE_SIZE + 1])  # one extra says if there is more
    is_eios = run.source.content_type == Source.ContentType.EIOS
    for site in found:
        if not site["site_url"] and not is_eios:
            site["site_url"], site["site_name"] = run.source.url, run.source.name
    return {
        "sites": found[:SITES_PAGE_SIZE],
        "page": page,
        "has_more": len(found) > SITES_PAGE_SIZE,
        "total_sites": groups.count() if page == 1 else None,
    }
