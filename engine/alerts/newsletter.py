"""The newsletter (FR-21): a periodic situation summary for the administrator-chosen diseases,
with an epi curve, counts by country, the trend against the previous period and each
disease's background. A moderator adds their analysis before it goes out (unless the
administrator turned on automatic sending).
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta

import structlog
from django.conf import settings
from django.core.cache import cache
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.html import strip_tags

from analytics import charts, queries
from config.rich_text import render_markdown
from reports.models import DiseaseProfile
from reports.pdf import trend_rows

from .digest import console_url
from .models import Dispatch, Newsletter, NewsletterSettings, Subscription

log = structlog.get_logger(__name__)

CHARTS = ("epicurve", "countries")


def _filters(newsletter: Newsletter) -> queries.EventFilters:
    return queries.EventFilters(diseases=list(newsletter.diseases),
                                date_from=newsletter.period_start,
                                date_to=newsletter.period_end)


def chart_png(newsletter: Newsletter, name: str) -> bytes:
    """A chart image for the newsletter, cached until the newsletter changes."""
    key = f"newsletter-chart:{newsletter.pk}:{name}:{newsletter.updated_at.timestamp()}"
    png = cache.get(key)
    if png is not None:
        return png
    filters = _filters(newsletter)
    if name == "epicurve":
        days = (newsletter.period_end - newsletter.period_start).days
        curve = queries.epi_curve(filters, "day" if days <= 31 else "week")
        png = charts.epi_curve_png(curve, "confirmed", queries.filter_options()["diseases"])
    elif name == "countries":
        rows = [(r["country"], r["events"]) for r in queries.summary(filters)["by_country"]]
        png = charts.bar_png(rows, "Events")
    else:
        raise KeyError(name)
    cache.set(key, png, 24 * 3600)
    return png


def context(newsletter: Newsletter, base_url: str = "") -> dict:
    filters = _filters(newsletter)
    summary = queries.summary(filters)
    trends = trend_rows(filters, newsletter.period_start, newsletter.period_end)
    diseases = [row["disease"] for row in summary["by_disease"]]
    profiles = DiseaseProfile.objects.filter(disease_name__in=diseases)
    top_events = list(
        queries.approved_events(filters)
        .order_by("-confirmed_case_count", "-reference_date")[:10]
    )
    chart_base = f"{base_url}/api/v1/alerts/newsletters/{newsletter.pk}/charts"
    return {
        "newsletter": newsletter,
        "introduction": render_markdown(newsletter.introduction),
        "totals": {name: f"{value:,}" for name, value in summary["totals"].items()},
        "trends": [
            {"disease": row["disease"],
             "now": {k: f"{v:,}" for k, v in row["now"].items() if k != "disease"},
             "before": {k: f"{v:,}" for k, v in row["before"].items() if k != "disease"}}
            for row in trends
        ],
        "by_country": summary["by_country"][:10],
        "profiles": profiles,
        "top_events": top_events,
        "has_events": summary["totals"]["events"] > 0,
        "epicurve_url": f"{chart_base}/epicurve.png?v={int(newsletter.updated_at.timestamp())}",
        "countries_url": f"{chart_base}/countries.png?v={int(newsletter.updated_at.timestamp())}",
        "dashboard_url": f"{base_url or ''}/?date_from={newsletter.period_start}"
                         f"&date_to={newsletter.period_end}",
        "period_days": (newsletter.period_end - newsletter.period_start).days + 1,
    }


def render_web(newsletter: Newsletter) -> str:
    """The newsletter body as an HTML fragment for the console's archive page."""
    return render_to_string("alerts/newsletter_body.html", context(newsletter))


def _message(newsletter: Newsletter, subscription: Subscription) -> EmailMultiAlternatives:
    base = settings.PUBLIC_BASE_URL.rstrip("/")
    ctx = context(newsletter, base_url=base)
    ctx.update({
        "web_url": console_url(f"/newsletters/{newsletter.pk}"),
        "preferences_url": console_url("/account"),
        "unsubscribe_url": console_url(
            f"/unsubscribe?token={subscription.unsubscribe_token}&list=newsletter"
        ),
    })
    html = render_to_string("alerts/newsletter_email.html", ctx)
    text = (
        f"{newsletter.title}\n\n"
        + strip_tags(render_to_string("alerts/newsletter_body.html", ctx)).strip()
        + f"\n\nRead it online: {ctx['web_url']}\nUnsubscribe: {ctx['unsubscribe_url']}\n"
    )
    message = EmailMultiAlternatives(
        subject=f"RZDO-EWS newsletter: {newsletter.title}",
        body=re.sub(r"\n\s*\n+", "\n\n", text),
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[subscription.user.email],
        headers={"List-Unsubscribe": f"<{ctx['unsubscribe_url']}>"},
    )
    message.attach_alternative(html, "text/html")
    return message


def send(newsletter: Newsletter, user=None) -> Newsletter:
    """Send to every active newsletter subscriber. A newsletter is sent once."""
    if newsletter.status == Newsletter.Status.SENT:
        raise ValueError("This newsletter was already sent.")
    subscriptions = (
        Subscription.objects.filter(newsletter_enabled=True, user__is_active=True)
        .exclude(user__email="").select_related("user")
    )
    sent = failed = 0
    for subscription in subscriptions:
        try:
            _message(newsletter, subscription).send()
            sent += 1
        except Exception:
            failed += 1
            log.exception("newsletter.send_failed", user_id=subscription.user_id)
    now = timezone.now()
    newsletter.status = Newsletter.Status.SENT
    newsletter.sent_at = now
    newsletter.sent_by = user if user is not None and user.is_authenticated else None
    newsletter.recipients = sent
    newsletter.save()
    Dispatch.objects.create(
        kind=Dispatch.Kind.NEWSLETTER,
        period_start=datetime.combine(newsletter.period_start, datetime.min.time(),
                                      tzinfo=timezone.get_current_timezone()),
        period_end=datetime.combine(newsletter.period_end, datetime.max.time(),
                                    tzinfo=timezone.get_current_timezone()),
        events=queries.approved_events(_filters(newsletter)).count(),
        recipients=sent, failures=failed,
    )
    log.info("newsletter.sent", newsletter_id=newsletter.pk, recipients=sent, failures=failed)
    return newsletter


def default_title(start, end) -> str:
    return f"Zoonotic disease situation, {start:%d %b} to {end:%d %b %Y}"


def create_draft(*, start, end, diseases, user=None, title: str = "") -> Newsletter:
    return Newsletter.objects.create(
        title=title or default_title(start, end), period_start=start, period_end=end,
        diseases=list(diseases),
        created_by=user if user is not None and user.is_authenticated else None,
    )


def run_scheduled_newsletter(now: datetime | None = None, *, slot=None) -> Newsletter:
    """The scheduled cycle: a draft for the last period, sent at once if auto_send is on."""
    now = now or timezone.now()
    config = NewsletterSettings.load()
    end = now.date() - timedelta(days=1)
    start = end - timedelta(days=config.period_days() - 1)
    newsletter = create_draft(start=start, end=end, diseases=config.diseases)
    if config.auto_send:
        send(newsletter)
    config.last_run_at = slot or now
    config.save(update_fields=["last_run_at"])
    return newsletter
