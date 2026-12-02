# M5 Moderation: design

SRS v1.13 §3.5, FR-16 to FR-19. Roadmap phases 2 to 4. Status: **built 2 Dec 2026** (roadmap phases 2 to 4). The ❓ questions below were settled with their proposals; see "Moderation decisions" in `docs/architecture-decisions.md`.

## What M5 delivers

- A moderation queue of every disease event the LLM finds (FR-16), with flags and a count badge in the console.
- Approve, reject, edit and escalate for each event (FR-18).
- Duplicate suggestions across articles, merged only when a moderator agrees (FR-17).
- An audit trail that cannot be changed or deleted (FR-19).
- After M5, **approved events** are the only data the dashboard (M7), Daily Digest (M6) and situation reports (M8) read.

## Why moderation needs its own copy of each event

The LLM app stores what Gemini returned as `ArticleExtraction` + `ExtractedEvent`. When an article is extracted again (after a refetch, a prompt change, or the admin's LLM button), `save_extraction` **deletes the article's `ExtractedEvent` rows and creates new ones**. If moderators edited those rows, their work would disappear.

So the LLM's rows stay as the untouched machine output, and moderation works on its own `Event` rows:

| | `llm.ExtractedEvent` | `events.Event` (new) |
|---|---|---|
| Written by | the LLM worker | created from the LLM output, then edited by moderators |
| Replaced on re-extraction | yes | no |
| Used for | audit: what the model said | the queue, the dashboard, alerts, reports |

## Two new apps

| App | Holds | Depends on |
|---|---|---|
| `events` | `Event` (the canonical record and its status), `EventSource` (which articles report it) | `llm`, `raw_content`, `disease_keywords` |
| `moderation` | `DuplicateCandidate`, `AuditEntry`, the moderation API, the actions | `events`, `accounts` |

**Change to the dependency chain:** the architecture record says llm → moderation → events. With the status living on `Event`, it becomes **llm → events → moderation**, and analytics, alerts and reports read `events` only. They never need `moderation`.

**How events get created without `llm` importing `events`:** `llm.services.save_extraction` sends a Django signal, `extraction_saved(extraction)`, after its transaction commits. `events` listens and creates or refreshes the pending events. `llm` stays unaware of `events`, so the one-way rule holds.

## Event (`events` app)

One disease occurrence: a disease, in a place, around a date.

| Group | Fields | Notes |
|---|---|---|
| Status | `status`: pending, approved, rejected, escalated, merged | indexed; the dashboard reads only approved |
| Disease | `disease` (canonical name), `disease_as_extracted`, `host`, `affected_population_size` | `disease` is matched to the `DiseaseKeyword` list; see ❓4 |
| Place | `country`, `division`, `district`, `village`, `latitude`, `longitude`, `location_type` | plain fields; a PostGIS point comes in roadmap phase 10 |
| Dates | `event_date`, `publication_date` | |
| Counts | `confirmed_case_count`, `suspected_case_count`, `fatality_count` | |
| Response | `response_action`, `responding_authority` | |
| Text | `summary` (100 words, editable), `title` (short, generated from disease + place + date) | |
| Moderation | `flags` (list), `reviewed_by`, `reviewed_at`, `review_note`, `merged_into` (Event), `version` | `version` prevents two moderators overwriting each other |
| Origin | `llm_original` (JSON copy of the 20 fields as extracted), `edited_fields` (list) | lets the screen show "changed by moderator" |
| Time | `created_at`, `updated_at` | |

The source fields of FR-09 (source URL, name, type, language, reporter, author affiliation) come from the articles, through `EventSource`. That is what lets one event have several sources once duplicates are merged.

**EventSource:** `event`, `article` (RawArticle), `extracted_event` (ExtractedEvent, set to empty when the LLM replaces it), `is_primary`, `added_at`.

**Corroborating sources count (FR-09):** the number of distinct source names among an event's sources, minus one. The LLM cannot know it, and today it is always null. Merging duplicates is what fills it in.

### Flags (the "flagged" part of FR-16)

Set automatically when an event is created or refreshed. A moderator can still approve a flagged event: flags only draw attention.

| Flag | When |
|---|---|
| `possible_duplicate` | a duplicate candidate is waiting |
| `unknown_disease` | the extracted disease matches nothing in the disease list |
| `no_location` | no country, or no place below country level |
| `no_date` | no event date and no publication date |
| `large_numbers` | case or death counts above a set threshold (default 1,000) |
| `source_updated` | the article was extracted again after a moderator already worked on this event |
| `snippet_only` | the article text is only the EIOS snippet, not the full page |

## Workflow

| From | Action | To | Who | Needs |
|---|---|---|---|---|
| (LLM output) | created | pending | system | |
| pending | approve | approved | Moderator | |
| pending | reject | rejected | Moderator | a reason |
| pending | escalate | escalated | Moderator | a note |
| escalated | approve / reject | approved / rejected | Admin (see ❓2) | reason for reject |
| pending, escalated | merge into another event | merged | Moderator | the target event |
| approved, rejected | reopen | pending | Admin | a note |
| any except merged | edit fields | (unchanged) | Moderator | |

Editing an approved event is allowed and logged. The dashboard shows the change at once.

### When an article is extracted again

- Its events that are still **pending and untouched**: replaced by the new extraction's events.
- Its events that a moderator already **edited, approved, rejected or merged**: kept as they are, and flagged `source_updated` so a moderator can compare.

### Articles the LLM marks as not a disease event

These create no events (FR-08 relevance gate). See ❓5 on whether moderators should be able to review them.

## Duplicates (FR-17)

When a pending event is created, `moderation` looks for other events (pending, escalated or approved) that could be the same occurrence:

- same canonical disease, and
- same country and the same district (or, when both have coordinates, within 25 km, worked out in Python until phase 10), and
- event dates (or publication dates) within 7 days of each other.

Each match becomes a `DuplicateCandidate` (`event`, `candidate`, `score`, `reasons`, `status`: open, merged, dismissed) and flags the event `possible_duplicate`.

**Merging** happens only when a moderator chooses it. The moderator picks which event to keep, and for each field whose values differ, which value to keep (defaulting to the kept event's). The merged event becomes `merged`, points to the kept one with `merged_into`, and its sources move to the kept event. Dismissing marks the candidate `dismissed` so it is not suggested again.

## Audit trail (FR-19)

`AuditEntry`: `event`, `actor` (user, empty for the system), `action` (created, refreshed, edited, approved, rejected, escalated, reopened, merged, duplicate_dismissed), `changes` (field → [old, new]), `note`, `created_at`.

It cannot be changed or deleted, enforced twice:

1. In Django: `save()` refuses to update an existing entry and `delete()` raises an error. The admin shows entries read-only.
2. In PostgreSQL: a trigger rejects every `UPDATE` and `DELETE` on the table, so not even a direct SQL session can alter it.

Every action writes its audit entry in the same transaction as the change itself.

## API (moderators only; others get HTTP 403)

| Method and path | Does |
|---|---|
| `GET /api/v1/moderation/summary/` | counts: pending, escalated, flagged, open duplicates (for the badge) |
| `GET /api/v1/moderation/events/` | the queue: filter by status, flag, disease, country, date; search; sort; paginated |
| `GET /api/v1/moderation/events/{id}/` | one event: fields, LLM original, sources with article text, duplicate candidates |
| `PATCH /api/v1/moderation/events/{id}/` | edit fields (sends `version`; HTTP 409 if someone else saved first) |
| `POST …/{id}/approve/`, `…/reject/`, `…/escalate/`, `…/reopen/` | the actions, with `note` / `reason` |
| `POST …/{id}/merge/` | merge into another event, with the chosen field values |
| `POST /api/v1/moderation/duplicates/{id}/dismiss/` | not a duplicate |
| `GET …/{id}/audit/` | the event's history |

**In-app notification (FR-16):** the console calls `summary/` every 30 seconds and shows the pending count beside "Moderation" in the top bar. No websockets are needed at this scale.

## Console screens

1. **Queue** (`/moderation`): tabs Pending, Escalated, Flagged, All. A table of disease, place, date, counts, source and flags. Filters and search. A badge with the counts.
2. **Review** (`/moderation/events/:id`):
   - **Left:** the article: translated title and body, the original language text, the summary, a link to the source page.
   - **Right:** the editable form of the event fields. Changed fields show the LLM's original value.
   - **Below:** duplicate candidates side by side, with Merge and Not a duplicate.
   - **Bottom bar:** Approve, Reject (asks for a reason), Escalate (asks for a note). Then on to the next item in the queue.
   - **History tab:** the audit trail.
3. **Django admin:** events (admins can fix anything; every change is logged), audit entries (read-only).

## Build order

1. `events` app: models, the signal from `llm`, creating and refreshing pending events, flags. Backfill events for existing extractions with a management command.
2. `moderation` app: audit entries and their trigger, actions, duplicate detection and merging.
3. Moderation API and tests (permissions, every transition, version conflicts, audit immutability, re-extraction rules).
4. Console: queue screen, review screen, badge.
5. Docs: update `docs/architecture-decisions.md`, the README build status, and start the Moderator User Guide the SRS requires.

## Decisions needed ❓

1. ~~**PostGIS now or in M7?**~~ **Decided 2 Dec 2026:** GeoDjango and PostGIS come later, in roadmap phase 10 (`docs/roadmap.md`). Events keep plain latitude/longitude fields and place names until then; phase 10 moves them into a point field.
2. **Who handles escalated events?** Proposal: anyone with the Admin role. Alternative: a "senior moderator" group.
3. **Who can reopen approved or rejected events?** Proposal: Admin only.
4. **Disease names.** Proposal: the event's `disease` must be one of the canonical names in the disease keyword list. It is matched automatically from the LLM's text; if nothing matches, it is flagged `unknown_disease` and the moderator picks from a list. This keeps filters and duplicate detection reliable (no "bird flu" vs "avian influenza").
5. **Articles the LLM rejected as not a disease event:** should moderators see them, to catch the LLM's misses? Proposal: not in M5; revisit after the National Epidemiologist has used the queue for a while.
6. **Duplicate rules:** same disease, same district or within 25 km, dates within 7 days. Are these windows right for your diseases (anthrax, rabies, avian influenza)?
7. **Large-number flag threshold:** 1,000 cases or deaths?
