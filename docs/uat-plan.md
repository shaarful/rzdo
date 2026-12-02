# RZDO-EWS user acceptance testing plan

Roadmap phase 14, SRS milestone M12. The National Epidemiologist, moderators from the participating countries and FAO test the system on the staging server against the SRS, then the system goes live (M13).

## 1. Set-up

| Item | Done |
|---|---|
| Staging server installed from the release branch (`docs/guides/system-administrator-guide.md`) | ☐ |
| Real SMTP configured; test mailboxes for each tester | ☐ |
| Disease keyword list agreed and entered (English and regional languages) | ☐ |
| Sources agreed, test-crawled and scheduled; WHO-EIOS board(s) added | ☐ |
| Gemini on Vertex AI configured, LLM worker running | ☐ |
| Accounts: 1 administrator, 2–3 moderators, 3–5 users (one per country if possible) | ☐ |
| Disease background texts entered (Admin → Disease profiles) | ☐ |
| Digest, newsletter and report schedules set | ☐ |
| At least one week of crawled data before testing starts | ☐ |

Testers record each result in the table of section 3 (Pass / Fail / Note) and report failures with the page address, what they did, what they expected and a screenshot.

## 2. Test scenarios

### Users and access (FR-01, FR-02)

| ID | Steps | Expected |
|---|---|---|
| U1 | Sign up with a new email address | A verification email arrives within 60 seconds; the link activates the account |
| U2 | Sign in, sign out, reset the password | Each works; the reset link expires after use |
| U3 | As a User, open `/moderation` and `/admin/` | Access refused (no data shown) |
| U4 | Administrator gives a user the Moderator group | The user sees Moderation after reloading |
| U5 | Administrator signs in to `/admin/` | Asked to set up, then to enter, an authenticator code |
| U6 | Open `/admin/` from outside the allowed network | Refused |

### Crawler and LLM (FR-03 to FR-10)

| ID | Steps | Expected |
|---|---|---|
| C1 | Add a new source; try to turn on scheduling before running it | Refused with a message to run a test crawl first |
| C2 | Press Run now on the source | Live progress; result reported; scheduling can then be turned on |
| C3 | Add an RSS feed as a News/HTML source and run it | The run fails, saying the URL is a feed |
| C4 | Leave a scheduled source for a day | It is crawled at its interval, not earlier |
| C5 | Find an article in Bengali, Hindi, Nepali or Urdu | Stored in the original language; the event shows an English translation and summary |
| C6 | Compare 20 extracted events with their articles | Fields match the article; missing information is empty, not invented |
| C7 | Check an article that is not about a disease event | No event is created |

### Moderation (FR-16 to FR-19)

| ID | Steps | Expected |
|---|---|---|
| M1 | Open Moderation | Pending, Escalated, Flagged tabs with counts; badge in the top bar; new events appear within a minute |
| M2 | Edit fields of an event and save | Changes saved; the LLM's original value shown beside each changed field |
| M3 | Approve an event | It appears on the public dashboard within a minute and in the next Daily Digest |
| M4 | Reject without a reason | Refused; with a reason, the event leaves the queue and stays off the dashboard |
| M5 | Escalate an event; as administrator approve it | Moderators cannot decide it; the administrator can |
| M6 | Open a possible duplicate; merge, choosing values from both | One event remains, with both sources and the chosen values; corroborating sources = 1 |
| M7 | Mark another pair "Not a duplicate" | The suggestion disappears and is not made again |
| M8 | Two moderators edit the same event at once | The second is told to reload; nothing is overwritten |
| M9 | Open History on an event | Every action with who, when and why; cannot be edited or deleted (also not from Django admin) |

### Dashboard (FR-11 to FR-14)

| ID | Steps | Expected |
|---|---|---|
| D1 | Open the dashboard | Only approved events; figures, epi curve, map, counts by place, event list |
| D2 | Filter by disease, host, country, district, location type, source type and dates | Every part of the page follows, within 2 seconds |
| D3 | Change the epi curve to deaths, by month; hover a bar; show as table | Correct numbers in the tooltip and table |
| D4 | Open the map | Events with coordinates shown within 3 seconds; clicking a marker shows the event |
| D5 | Download CSV and JSON with filters set | Files contain exactly the filtered events with all FR-09 fields; non-English place names readable in Excel |
| D6 | Run `manage.py check_performance` on the staging data | All targets met |

### Reports, alerts, newsletter (FR-15, FR-20, FR-21)

| ID | Steps | Expected |
|---|---|---|
| R1 | Moderator generates a report for one disease and one month | PDF with key figures, trend, epi curve, places, background and event table; listed on Reports for everyone |
| R2 | Wait for a scheduled report | Generated at the set time and listed |
| A1 | User turns on the Daily Digest for two diseases | Next digest lists only newly approved events for those diseases, each with a summary of at most 100 words and source links |
| A2 | Click Unsubscribe in a digest | Unsubscribed without signing in |
| N1 | Moderator edits a scheduled newsletter draft and sends it | Subscribers receive it with charts; it appears in the public archive; it cannot be sent twice |

### Content (§3.7)

| ID | Steps | Expected |
|---|---|---|
| K1 | Administrator publishes a status update with an image | Shown on the dashboard landing page |
| K2 | Edit it twice, restore the first version, archive it | Versions listed; restore works; archived item in the news archive |
| K3 | Search the help centre; press ? on the Moderation page | Relevant articles; the help widget lists moderation help |
| K4 | Administrator adds an FAQ entry | Visible without any deployment |

### Partners

| ID | Steps | Expected |
|---|---|---|
| P1 | User requests partner access; administrator approves | Emails sent; the user can create a key once |
| P2 | Call the JSON API and RSS feed with the key; revoke it | Works before revocation, refused after |

### Operations

| ID | Steps | Expected |
|---|---|---|
| O1 | Stop Redis | `/health/ready/` reports it within a minute; crawled articles wait and are extracted after restart |
| O2 | Run a backup and restore it on a spare machine | All events, audit trail and reports present |
| O3 | Read the logs of each service | JSON lines with service, level, event; errors with stack traces |

## 3. Results

| ID | Tester | Date | Result | Notes / issue |
|---|---|---|---|---|
| | | | | |

## 4. Acceptance

The system is accepted for go-live when every High-priority requirement (FR-01 to FR-14, FR-16 to FR-20) passes, any Medium-priority failures (FR-15, FR-21) have an agreed fix date, and FAO and the National Epidemiologist sign below.

| Role | Name | Signature | Date |
|---|---|---|---|
| National Epidemiologist | | | |
| FAO project lead | | | |
| System administrator | | | |

## 5. Go-live checklist (M13)

1. Security checklist in `docs/security.md` complete.
2. Production `.env` or Kubernetes Secrets set; `ADMIN_REQUIRE_MFA` on; `ADMIN_ALLOWED_NETWORKS` set.
3. Fresh production database migrated; disease list, sources, users, schedules and help content copied or re-entered.
4. Backups scheduled and a restore tested.
5. Monitoring alerts in place (`docs/guides/system-administrator-guide.md` §5).
6. Status update published on the landing page announcing the launch.
