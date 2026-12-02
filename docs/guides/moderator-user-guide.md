# RZDO-EWS Moderator User Guide

For epidemiologists and public health experts who review the events RZDO-EWS finds. Covers SRS §2.5: event review, data validation, escalation and report generation.

## 1. Your part in the system

Every few minutes the crawler collects articles about the diseases on the disease list. A language model reads each relevant article, translates it if needed, and extracts each disease event: disease, host, place, dates, case and death counts, response, and a 100-word summary. **Nothing reaches the public dashboard, the Daily Digest or the situation reports until a moderator approves it.**

Sign in at the console with your account. If **Moderation** does not appear in the top bar, ask an administrator to give you the Moderator role. The number beside **Moderation** is the count of events waiting; it refreshes by itself every 30 seconds.

## 2. The queue

| Tab | Shows |
|---|---|
| Pending | new events waiting for review |
| Escalated | events sent to an administrator |
| Flagged | pending or escalated events with something to check |
| All | everything, including approved, rejected and merged events |

Filter by disease, flag, country or date; search by place or words in the summary; sort by date, disease, place or cases. The filters stay in the address, so you return to the same view after each event.

### Flags

| Flag | Means | What to do |
|---|---|---|
| Possible duplicate | another event may be the same outbreak | compare under *Possible duplicates* (section 5) |
| Unknown disease | the disease named is not on the disease list | pick the right disease, or reject; ask an administrator to add a missing disease |
| No location | no country, or nothing more precise | fill in the place from the article |
| No date | no event or publication date | fill in the date if the article gives one |
| Large numbers | more than 1,000 cases or deaths | check the figures against the article |
| Article updated | the article was extracted again after you reviewed the event | compare the article with the event |
| Snippet only | only a short EIOS snippet was available | open the original page before deciding |

Flags only draw attention: a flagged event can still be approved.

## 3. Reviewing an event

Open an event from the queue. The page has:

- **Left: the article.** The English translation (tick *Show the original language* for the original), the language model's summary, and a link to the original page. If the event was merged from several articles, switch between them at the top.
- **Right: the event's fields.** Correct anything that does not match the article and press **Save changes**, with a short note if useful. A field you changed shows what the model extracted (*LLM: …*), so nothing is lost.
- **The disease** must be chosen from the disease list. The article's own wording is shown under it.
- **History** (tab at the top): every action on the event, who took it, when and why. It cannot be changed.

If someone else saves the same event while you are working on it, you are told to reload: your changes are not saved over theirs.

### Validation checklist

1. Is it a real occurrence of a zoonotic disease (not prevention advice, research, or an old outbreak)?
2. Is the disease right? Does the host match?
3. Is the place as precise as the article allows (country, division, district, village)?
4. Is the event date the date of the outbreak, not of the article?
5. Do the confirmed and suspected case counts and deaths match the article? Are they for this place only?
6. Is the summary accurate and neutral?

## 4. Deciding

| Button | Effect |
|---|---|
| **Approve and next** | The event is published to the dashboard, digests and reports, and the next event in your queue opens. |
| **Reject** | Asks for a reason (for example: not a disease event, old news, misinformation, duplicate of a published event). The event is kept, hidden from the public. |
| **Escalate** | Asks for a note, and sends the event to an administrator, who approves or rejects it. Use it when you are unsure, the source is doubtful, or the event is sensitive. |

Save or undo your edits before deciding. An administrator can reopen an approved or rejected event; it then returns to Pending.

## 5. Duplicates

The system suggests two events as possible duplicates when they have the same disease and country, are in the same district (or within 25 km), and are dated within 7 days of each other. Events from the same article are never suggested.

Under **Possible duplicates** the two events are side by side, with the differing fields highlighted:

1. Choose which event to keep (**Keep this event** or **Keep event N**).
2. For each differing field, choose which value to keep.
3. Press **Merge**. The other event's articles move to the kept event and count as corroborating sources; the other event is marked merged.

If they are different outbreaks, press **Not a duplicate**. The suggestion is not made again. Nothing is merged without a moderator's decision.

## 6. Situation reports

Open **Reports**. Under *New report*, choose diseases and countries (none means all) and the period, then **Generate PDF**. The report contains key figures, the change against the previous period, the epidemic curve, events by country, the most affected districts, disease background and the event table. It appears in the list, where everyone can download it. Scheduled reports appear there by themselves.

## 7. Newsletter

Open **Write newsletter**. Scheduled newsletters appear as drafts; you can also press **New newsletter**. Set the title, period and diseases, then write your analysis at the top (Markdown: `**bold**`, `- lists`, `[links](https://…)`). Figures, the trend table, charts, the largest events and disease background are added automatically from approved events. **Save and refresh preview**, check the preview on the right, then **Send newsletter** and confirm. A sent newsletter cannot be changed and joins the public archive.

## 8. Getting help

The **?** button at the bottom right of every page lists help for that page. The **Help** centre has all guides and answers.
