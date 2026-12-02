"""The Daily Digest (FR-20): newly approved events, per subscriber's preferences, by email."""
from __future__ import annotations

from datetime import datetime, timedelta

import structlog
from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db.models import Prefetch, Q, QuerySet
from django.template.loader import render_to_string
from django.utils import timezone

from events.models import Event, EventSource

from .models import DigestSchedule, Dispatch, Subscription

log = structlog.get_logger(__name__)

SUMMARY_WORDS = 100


def console_url(path: str = "/") -> str:
    """An absolute link into the console, for emails."""
    return settings.PUBLIC_BASE_URL.rstrip("/") + path


def short_summary(text: str, words: int = SUMMARY_WORDS) -> str:
    """The AI summary, cut to at most `words` words (FR-20: up to 100 words per event)."""
    parts = (text or "").split()
    if len(parts) <= words:
        return " ".join(parts)
    return " ".join(parts[:words]) + " …"


def _any(field: str, values: list[str]) -> Q:
    query = Q()
    for value in values:
        query |= Q(**{f"{field}__iexact": value})
    return query


def newly_approved(start: datetime, end: datetime) -> QuerySet[Event]:
    """Events approved (or edited after approval) in the window, with their sources."""
    return (
        Event.objects.filter(status=Event.Status.APPROVED, reviewed_at__gte=start,
                             reviewed_at__lt=end)
        .prefetch_related(Prefetch(
            "sources", queryset=EventSource.objects.select_related("article__source"),
        ))
        .order_by("disease", "-reference_date")
    )


def events_for(subscription: Subscription, events: QuerySet[Event]) -> list[Event]:
    if subscription.diseases:
        events = events.filter(_any("disease", subscription.diseases))
    if subscription.countries:
        events = events.filter(_any("country", subscription.countries))
    return list(events)


def _event_context(event: Event) -> dict:
    links = []
    for source in event.sources.all():
        article = source.article
        links.append({
            "name": article.source_name or article.source.name,
            "url": article.final_url or article.url,
        })
    return {
        "event": event,
        "summary": short_summary(event.summary),
        "sources": links,
    }


def build_message(subscription: Subscription, events: list[Event], day) -> EmailMultiAlternatives:
    context = {
        "day": day,
        "events": [_event_context(event) for event in events],
        "count": len(events),
        "dashboard_url": console_url("/"),
        "preferences_url": console_url("/account"),
        "unsubscribe_url": console_url(
            f"/unsubscribe?token={subscription.unsubscribe_token}&list=digest"
        ),
    }
    subject = (
        f"RZDO-EWS Daily Digest, {day:%d %b %Y}: "
        f"{len(events)} new event{'s' if len(events) != 1 else ''}"
    )
    message = EmailMultiAlternatives(
        subject=subject,
        body=render_to_string("alerts/digest.txt", context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[subscription.user.email],
        headers={"List-Unsubscribe": f"<{context['unsubscribe_url']}>"},
    )
    message.attach_alternative(render_to_string("alerts/digest.html", context), "text/html")
    return message


def send_daily_digest(now: datetime | None = None, *, slot: datetime | None = None) -> Dispatch:
    """Send the digest to every active subscriber with something to read."""
    now = now or timezone.now()
    schedule = DigestSchedule.load()
    start = schedule.last_sent_at or now - timedelta(days=1)
    events = newly_approved(start, now)

    subscriptions = (
        Subscription.objects.filter(digest_enabled=True, user__is_active=True)
        .exclude(user__email="")
        .select_related("user")
    )
    sent = failed = 0
    send_empty = getattr(settings, "ALERTS_SEND_EMPTY_DIGEST", False)
    for subscription in subscriptions:
        chosen = events_for(subscription, events)
        if not chosen and not send_empty:
            continue
        try:
            build_message(subscription, chosen, now.date()).send()
            sent += 1
        except Exception:
            failed += 1
            log.exception("digest.send_failed", user_id=subscription.user_id)

    schedule.last_sent_at = slot or now
    schedule.save(update_fields=["last_sent_at"])
    dispatch = Dispatch.objects.create(
        kind=Dispatch.Kind.DIGEST, period_start=start, period_end=now,
        events=events.count(), recipients=sent, failures=failed,
    )
    log.info("digest.sent", recipients=sent, failures=failed, events=dispatch.events)
    return dispatch
