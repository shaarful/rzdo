"""Moderation backend (roadmap phase 3, FR-16 to FR-19): API, workflow, duplicates, audit."""
import pytest
from django.db import connection, transaction

from events.models import Event, EventSource
from moderation.models import AuditEntry, DuplicateCandidate
from tests import factories as f

pytestmark = pytest.mark.django_db
API = "/api/v1/moderation"


@pytest.fixture(autouse=True)
def _diseases():
    f.diseases()


@pytest.fixture
def moderator(client, django_user_model):
    client.force_login(f.user_with_role(django_user_model, "Moderator"))
    return client


@pytest.fixture
def admin_api(django_user_model):
    from django.test import Client

    admin_client = Client()
    admin_client.force_login(f.user_with_role(django_user_model, "Admin", "boss"))
    return admin_client


def _event(**fields) -> Event:
    f.extract(f.article(), {**f.ANTHRAX, **fields})
    return Event.objects.latest("pk")


def _post(client, path, **data):
    return client.post(f"{API}{path}", data, content_type="application/json")


# --- Access (FR-02) ---------------------------------------------------------------------

@pytest.mark.parametrize("role,status", [(None, 403), ("User", 403), ("Moderator", 200),
                                         ("Admin", 200)])
def test_only_moderators_and_admins_see_the_queue(client, django_user_model, role, status):
    client.force_login(f.user_with_role(django_user_model, role))

    assert client.get(f"{API}/events/").status_code == status
    assert client.get(f"{API}/summary/").status_code == status


def test_visitors_get_403(client):
    assert client.get(f"{API}/events/").status_code == 403


# --- Queue (FR-16) ----------------------------------------------------------------------

def test_queue_tabs_filters_and_summary(moderator):
    plain = _event()
    unknown = _event(disease="mystery fever", district="Bogura")
    Event.objects.filter(pk=plain.pk).update(status=Event.Status.ESCALATED)

    pending = moderator.get(f"{API}/events/").json()
    assert [e["id"] for e in pending["results"]] == [unknown.pk]
    escalated = moderator.get(f"{API}/events/?tab=escalated").json()
    assert [e["id"] for e in escalated["results"]] == [plain.pk]
    flagged = moderator.get(f"{API}/events/?tab=flagged").json()
    assert [e["id"] for e in flagged["results"]] == [unknown.pk]
    by_flag = moderator.get(f"{API}/events/?tab=all&flag=unknown_disease").json()
    assert [e["id"] for e in by_flag["results"]] == [unknown.pk]
    search = moderator.get(f"{API}/events/?tab=all&q=bogura").json()
    assert [e["id"] for e in search["results"]] == [unknown.pk]
    assert moderator.get(f"{API}/events/?tab=all&disease=anthrax").json()["count"] == 1

    summary = moderator.get(f"{API}/summary/").json()
    assert summary == {"pending": 1, "escalated": 1, "flagged": 1, "duplicates": 0}


def test_event_detail_has_article_record_and_llm_original(moderator):
    event = _event()

    data = moderator.get(f"{API}/events/{event.pk}/").json()

    assert data["disease"] == "Anthrax"
    assert data["llm_original"]["disease_name"] == "anthrax"
    assert data["record"]["corroborating_sources_count"] == 0
    assert data["sources"][0]["article"]["summary"] == "Summary of the article."
    assert data["duplicates"] == []


# --- Actions (FR-18) --------------------------------------------------------------------

def test_approve_records_reviewer_and_audit(moderator):
    event = _event()

    response = _post(moderator, f"/events/{event.pk}/approve/", version=event.version,
                     note="Checked")

    assert response.status_code == 200
    event.refresh_from_db()
    assert event.status == Event.Status.APPROVED
    assert event.reviewed_by.username == "moderator"
    entry = event.audit_entries.get(action=AuditEntry.Action.APPROVED)
    assert entry.actor_label == "moderator@example.org"
    assert entry.note == "Checked"
    assert entry.changes == {"status": ["pending", "approved"]}


def test_unknown_disease_must_be_picked_before_approval(moderator):
    event = _event(disease="mystery fever")

    refused = _post(moderator, f"/events/{event.pk}/approve/", version=event.version)
    assert refused.status_code == 400

    edited = moderator.patch(f"{API}/events/{event.pk}/",
                             {"disease": "Anthrax", "version": event.version},
                             content_type="application/json")
    assert edited.status_code == 200
    assert "unknown_disease" not in edited.json()["flags"]
    approved = _post(moderator, f"/events/{event.pk}/approve/", version=edited.json()["version"])
    assert approved.status_code == 200


def test_edit_records_changes_and_keeps_the_llm_original(moderator):
    event = _event()

    response = moderator.patch(
        f"{API}/events/{event.pk}/",
        {"confirmed_case_count": 15, "event_date": "2026-11-21", "version": event.version,
         "note": "Ministry figure"},
        content_type="application/json",
    )

    assert response.status_code == 200
    data = response.json()
    assert data["confirmed_case_count"] == 15
    assert data["edited_fields"] == ["confirmed_case_count", "event_date"]
    assert data["llm_original"]["confirmed_case_count"] == 12
    assert data["title"].endswith("21 Nov 2026")
    entry = AuditEntry.objects.get(event=event, action=AuditEntry.Action.EDITED)
    assert entry.changes == {"confirmed_case_count": [12, 15],
                             "event_date": ["2026-11-20", "2026-11-21"]}


def test_disease_must_come_from_the_list(moderator):
    event = _event()

    response = moderator.patch(f"{API}/events/{event.pk}/",
                               {"disease": "Dengue", "version": event.version},
                               content_type="application/json")

    assert response.status_code == 400


def test_stale_version_gets_409(moderator):
    event = _event()
    _post(moderator, f"/events/{event.pk}/escalate/", version=event.version, note="Check")

    response = moderator.patch(f"{API}/events/{event.pk}/",
                               {"host": "cattle", "version": event.version},
                               content_type="application/json")

    assert response.status_code == 409


def test_reject_needs_a_reason(moderator):
    event = _event()

    assert _post(moderator, f"/events/{event.pk}/reject/", version=event.version,
                 reason="").status_code == 400
    assert _post(moderator, f"/events/{event.pk}/reject/", version=event.version,
                 reason="Old news").status_code == 200
    event.refresh_from_db()
    assert event.status == Event.Status.REJECTED and event.review_note == "Old news"


def test_escalated_events_are_decided_by_admins(moderator, admin_api, django_user_model):
    event = _event()
    _post(moderator, f"/events/{event.pk}/escalate/", version=1, note="Unsure")
    event.refresh_from_db()

    assert _post(moderator, f"/events/{event.pk}/approve/",
                 version=event.version).status_code == 403
    assert _post(admin_api, f"/events/{event.pk}/approve/",
                 version=event.version).status_code == 200


def test_reopen_is_for_admins(moderator, admin_api):
    event = _event()
    _post(moderator, f"/events/{event.pk}/approve/", version=1)
    event.refresh_from_db()

    assert _post(moderator, f"/events/{event.pk}/reopen/", version=event.version,
                 note="Wrong").status_code == 403
    assert _post(admin_api, f"/events/{event.pk}/reopen/", version=event.version,
                 note="Wrong").status_code == 200
    event.refresh_from_db()
    assert event.status == Event.Status.PENDING


def test_approved_events_cannot_be_approved_twice(moderator):
    event = _event()
    _post(moderator, f"/events/{event.pk}/approve/", version=1)

    assert _post(moderator, f"/events/{event.pk}/approve/", version=2).status_code == 400


def test_next_in_queue(moderator):
    first, second = _event(), _event(district="Bogura")

    response = moderator.get(f"{API}/events/{second.pk}/next/?ordering=newest")

    assert response.json() == {"id": first.pk}


# --- Duplicates (FR-17) ----------------------------------------------------------------

def test_duplicates_are_suggested_and_flagged():
    first = _event()
    second = _event(event_date="2026-11-23", village="Pirgacha")

    candidate = DuplicateCandidate.objects.get()
    assert (candidate.event, candidate.candidate) == (second, first)
    assert "same district" in candidate.reasons
    first.refresh_from_db()
    second.refresh_from_db()
    assert "possible_duplicate" in first.flags and "possible_duplicate" in second.flags


@pytest.mark.parametrize("fields", [
    {"disease": "rabies"},
    {"country": "India"},
    {"district": "Dinajpur"},
    {"event_date": "2026-12-15"},
])
def test_different_events_are_not_suggested(fields):
    _event()
    _event(**fields)

    assert not DuplicateCandidate.objects.exists()


def test_coordinates_within_25_km_count_as_the_same_place():
    _event(district="", village="", latitude=25.74, longitude=89.25)
    _event(district="", village="", latitude=25.80, longitude=89.30)

    assert DuplicateCandidate.objects.count() == 1


def test_events_from_one_article_are_never_duplicates():
    f.extract(f.article(), f.ANTHRAX, {**f.ANTHRAX, "village": "Pirgacha"})

    assert not DuplicateCandidate.objects.exists()


def test_dismissing_a_duplicate_clears_the_flag(moderator):
    first, second = _event(), _event()
    candidate = DuplicateCandidate.objects.get()

    response = _post(moderator, f"/duplicates/{candidate.pk}/dismiss/", note="Two outbreaks")

    assert response.status_code == 204
    candidate.refresh_from_db()
    assert candidate.status == DuplicateCandidate.Status.DISMISSED
    first.refresh_from_db()
    assert "possible_duplicate" not in first.flags
    assert AuditEntry.objects.filter(action="duplicate_dismissed").count() == 2


def test_merge_moves_sources_and_counts_corroboration(moderator):
    kept = _event()
    f.extract(f.article(publisher="Other Paper"), {**f.ANTHRAX, "confirmed_case_count": 30,
                                                   "host": "cattle"})
    merged = Event.objects.latest("pk")

    response = _post(moderator, f"/events/{merged.pk}/merge/", version=merged.version,
                     into=kept.pk, take_fields=["confirmed_case_count", "host"])

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == kept.pk
    assert data["confirmed_case_count"] == 30 and data["host"] == "cattle"
    assert data["corroborating_sources_count"] == 1
    assert "possible_duplicate" not in data["flags"]
    assert EventSource.objects.filter(event=kept).count() == 2
    merged.refresh_from_db()
    assert merged.status == Event.Status.MERGED and merged.merged_into == kept
    assert DuplicateCandidate.objects.get().status == DuplicateCandidate.Status.MERGED


def test_merge_into_itself_is_refused(moderator):
    event = _event()

    response = _post(moderator, f"/events/{event.pk}/merge/", version=1, into=event.pk)

    assert response.status_code == 400


# --- Audit trail (FR-19) ----------------------------------------------------------------

def test_audit_trail_endpoint(moderator):
    event = _event()
    _post(moderator, f"/events/{event.pk}/approve/", version=1, note="ok")

    entries = moderator.get(f"{API}/events/{event.pk}/audit/").json()

    assert [e["action"] for e in entries] == ["created", "approved"]
    assert entries[1]["actor"] == "moderator@example.org"


def test_audit_entries_cannot_be_changed_or_deleted_in_django():
    event = _event()
    entry = event.audit_entries.get()

    with pytest.raises(PermissionError):
        entry.note = "changed"
        entry.save()
    with pytest.raises(PermissionError):
        entry.delete()
    with pytest.raises(PermissionError):
        AuditEntry.objects.filter(pk=entry.pk).update(note="changed")
    with pytest.raises(PermissionError):
        AuditEntry.objects.all().delete()


@pytest.mark.skipif(connection.vendor != "postgresql", reason="the trigger is PostgreSQL only")
def test_the_database_refuses_to_change_audit_entries():
    from django.db import DatabaseError

    event = _event()
    entry = event.audit_entries.get()
    for sql in ("UPDATE moderation_auditentry SET note = 'x' WHERE id = %s",
                "DELETE FROM moderation_auditentry WHERE id = %s"):
        with pytest.raises(DatabaseError), transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(sql, [entry.pk])
