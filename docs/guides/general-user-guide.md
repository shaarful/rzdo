# RZDO-EWS General User Guide

For public and animal health authorities, health experts, researchers, journalists and the public. Covers SRS §2.5: dashboard navigation, the map, browsing and filtering events, alert subscriptions, situation reports and data export.

## 1. What you see

RZDO-EWS publishes zoonotic disease events in South Asia found in news sites, official bulletins and the WHO EIOS feed. Every event has been checked by an epidemiologist before it appears. Each one links to the article it came from. An event is a signal for follow-up as reported by its source: it is not an official case count.

No account is needed to browse and download. An account is needed for email alerts.

## 2. The dashboard

### Filters

The row at the top filters the whole page:

| Filter | Chooses |
|---|---|
| Diseases | one or more diseases |
| Hosts | humans, cattle, poultry, bats… as reported |
| Countries, Districts | places (districts follow the countries you chose) |
| Location types | community, farm, market, slaughterhouse, wildlife habitat |
| Source types | news sites, feeds, EIOS publisher types |
| From, To | the event date range |

**Clear filters** resets them. The browser address keeps your filters, so you can bookmark a view or send it to a colleague.

### Figures

Events, confirmed cases, suspected cases, deaths and countries for the filtered events.

### Epidemic curve

Bars per day, week or month, split by disease, for the count you choose (events, confirmed or suspected cases, deaths). Each disease keeps its colour. Hover over or tab to a bar for its numbers; **Show as table** gives the same numbers as a table. Events are placed on their event date, or on their publication date when the article gives none.

### Map

Markers show events whose article gave map coordinates. Click a marker for the event. Zoom with the mouse wheel or the + and − buttons. Most articles name a place instead of giving coordinates; those events are counted under **By place**.

### By place

Events, cases and deaths per country and per district. Click a name to filter the whole dashboard to it.

### Event list

The filtered events, newest first (or by most cases, most deaths, recently updated). Click an event for its summary, the response reported, and details of the source. The source name opens the original article.

## 3. Downloading data

- **Download CSV** gives the filtered events as a spreadsheet file, with every extracted field: disease, host, affected population, country, division, district, village, coordinates, location type, event and publication dates, confirmed and suspected cases, deaths, source address, name, type and language, reporter, affiliation, corroborating sources, response and responding authority, and the summary.
- **JSON** gives the same data for programs.
- **Reports** has the situation reports as PDFs (**Open** to read, **Download PDF** to save).

Organisations that want to load the data into their own systems automatically can ask for partner access (section 5).

## 4. Email alerts

1. **Sign in**, then **Sign up** if you have no account. Confirm your email address from the message you receive.
2. Open **Email alerts** (your name in the top bar).
3. Turn on **Daily Digest** for newly approved events, each with a short summary and the source link. Choose diseases and countries, or leave them empty for everything. The digest is sent once a day when there is something new for you.
4. Turn on **Newsletter** for the periodic situation summary with charts and analysis.
5. **Save preferences.**

Every email has an **Unsubscribe** link that works without signing in. Past newsletters are under **Newsletters**.

## 5. Partner data access

On **Email alerts**, under *Partner data access*, give your organisation and the purpose and press **Request access**. When an administrator approves it, you are emailed; return to the page and press **Create a key**. Copy the key at once: it is shown only once. Then:

- JSON: `GET /api/v1/partners/events/` with the header `Authorization: Api-Key <key>`. It takes the dashboard filters (`disease`, `country`, `date_from`…) and `updated_since=<date-time>` to fetch only changes.
- RSS: `/api/v1/partners/events.rss?key=<key>`.

**Replace the key** if it may have leaked; the old one stops working.

## 6. Your account

Change your password, email addresses and two-factor sign-in from the links at the top of **Email alerts**. Two-factor sign-in is optional for users and required for administrators.

## 7. Help

The **?** button at the bottom right of every page shows help for that page. **Help** in the top bar has all answers and guides, with search. **News** has announcements and system status updates.
