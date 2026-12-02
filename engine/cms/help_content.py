"""Starting content for the help centre, loaded by migration 0002. Administrators edit it in
Django admin afterwards; the migration never overwrites their changes."""

EVERYONE, MODERATOR, ADMIN = "everyone", "moderator", "admin"

ARTICLES = [
    # --- Frequently asked questions ---
    {
        "slug": "what-is-rzdo-ews", "category": "faq", "audience": EVERYONE, "order": 10,
        "pages": ["/"],
        "title": "What is RZDO-EWS?",
        "body": (
            "The Regional Zoonotic Disease Observatory and Early Warning System collects "
            "reports of zoonotic disease events in South Asia from news sites, official "
            "bulletins and the WHO EIOS feed. A language model reads each article, extracts "
            "the disease, place, dates and case counts, and writes a short summary. "
            "Epidemiologists then check every event before it is published here."
        ),
    },
    {
        "slug": "where-does-the-data-come-from", "category": "faq", "audience": EVERYONE,
        "order": 20, "pages": ["/"],
        "title": "Where does the data come from, and is it confirmed?",
        "body": (
            "Events come from publicly available sources and authenticated feeds such as "
            "WHO EIOS. Each event links to the article it came from. An event on the "
            "dashboard has been reviewed by a moderator, but it reflects what the source "
            "reported: it is a signal for follow-up, not an official case count."
        ),
    },
    {
        "slug": "why-is-an-event-missing-from-the-map", "category": "faq", "audience": EVERYONE,
        "order": 30, "pages": ["/"],
        "title": "Why is an event missing from the map?",
        "body": (
            "The map shows events whose article gave map coordinates. Most articles name a "
            "place instead, so those events appear in the counts by country and district and "
            "in the event list, but not as markers."
        ),
    },
    {
        "slug": "how-do-i-download-the-data", "category": "faq", "audience": EVERYONE,
        "order": 40, "pages": ["/", "/reports"],
        "title": "How do I download the data?",
        "body": (
            "Set the filters on the dashboard, then press **Download CSV** (or **JSON**). "
            "The file contains every approved event that matches, with all extracted fields "
            "and the source link. Situation reports are PDFs on the **Reports** page."
        ),
    },
    {
        "slug": "how-do-i-get-email-alerts", "category": "faq", "audience": EVERYONE,
        "order": 50, "pages": ["/account", "/newsletters"],
        "title": "How do I get email alerts?",
        "body": (
            "Create an account (Sign in, then Sign up), confirm your email address, and open "
            "**Email alerts** in the top bar. Turn on the **Daily Digest** for newly approved "
            "events, choose the diseases and countries you care about, and turn on the "
            "**Newsletter** for the periodic situation summary. Every email has an "
            "unsubscribe link."
        ),
    },
    {
        "slug": "what-do-the-epi-curve-numbers-mean", "category": "faq", "audience": EVERYONE,
        "order": 60, "pages": ["/"],
        "title": "What does the epidemic curve show?",
        "body": (
            "Each bar is one day, week or month. Its height is the number of events, "
            "confirmed cases, suspected cases or deaths reported for that period, split by "
            "disease. An event is placed on its event date, or on its publication date when "
            "the article gives no event date. Hover over a bar for the numbers, or choose "
            "**Show as table**."
        ),
    },
    {
        "slug": "which-languages-are-covered", "category": "faq", "audience": EVERYONE,
        "order": 70, "pages": ["/"],
        "title": "Which languages are covered?",
        "body": (
            "Articles in English and common South Asian languages are collected and "
            "translated into English before extraction. Moderators can read both the "
            "translation and the original text."
        ),
    },
    # --- Guides ---
    {
        "slug": "using-the-dashboard", "category": "guide", "audience": EVERYONE, "order": 10,
        "pages": ["/"],
        "title": "Using the dashboard",
        "body": (
            "## Filters\n\nThe row of filters at the top applies to everything on the page: "
            "the figures, the epidemic curve, the map, the counts by place and the event "
            "list. Choose one or more diseases, hosts, countries, districts, location types "
            "or source types, and a date range. The address in your browser keeps the "
            "filters, so you can bookmark or share a view.\n\n"
            "## Epidemic curve\n\nChoose what to count (events, confirmed or suspected cases, "
            "deaths) and the period (day, week, month).\n\n"
            "## Map\n\nClick a marker to see the event.\n\n"
            "## Event list\n\nClick an event for its summary, response and source. The source "
            "name links to the original article.\n\n"
            "## Export\n\n**Download CSV** and **JSON** export the filtered events."
        ),
    },
    {
        "slug": "reviewing-events", "category": "guide", "audience": MODERATOR, "order": 20,
        "pages": ["/moderation"],
        "title": "Reviewing events (moderators)",
        "body": (
            "## The queue\n\n**Pending** holds new events from the language model. "
            "**Flagged** holds events with something to check, such as an unknown disease, a "
            "missing place or date, very large numbers, or a possible duplicate. The number "
            "beside *Moderation* in the top bar is how many events are waiting.\n\n"
            "## Reviewing\n\nOpen an event. The article is on the left (switch to the "
            "original language if needed), the extracted fields on the right. Correct any "
            "field and press **Save changes**; a field you changed shows what the model "
            "originally extracted. The disease must be picked from the disease list.\n\n"
            "## Deciding\n\n- **Approve and next** publishes the event and opens the next one.\n"
            "- **Reject** needs a reason (for example *not a disease event* or *old news*).\n"
            "- **Escalate** sends it to an administrator with your note.\n\n"
            "## Duplicates\n\nWhen two events may be the same outbreak, both are flagged and "
            "shown side by side under *Possible duplicates*. Choose which event to keep and, "
            "for each differing field, which value to keep, then **Merge**. Or press **Not a "
            "duplicate**. Nothing is merged without your decision.\n\n"
            "## History\n\nThe *History* tab lists every action on the event, who took it and "
            "why. It cannot be changed."
        ),
    },
    {
        "slug": "writing-the-newsletter", "category": "guide", "audience": MODERATOR,
        "order": 30, "pages": ["/moderation/newsletters"],
        "title": "Writing the newsletter (moderators)",
        "body": (
            "Scheduled newsletters appear under **Write newsletter** as drafts. The key "
            "figures, trend table, charts, largest events and disease background are added "
            "automatically from approved events. Write your analysis at the top (Markdown), "
            "save to refresh the preview, then press **Send newsletter**. You can also start "
            "a newsletter yourself with **New newsletter**."
        ),
    },
    {
        "slug": "situation-reports", "category": "guide", "audience": EVERYONE, "order": 40,
        "pages": ["/reports"],
        "title": "Situation reports",
        "body": (
            "Situation reports are PDFs with key figures, the trend against the previous "
            "period, the epidemic curve, the most affected places, background on each disease "
            "and a table of events. Some are produced on a schedule; moderators can generate "
            "one for any diseases, countries and period on the Reports page."
        ),
    },
    {
        "slug": "administering-the-system", "category": "guide", "audience": ADMIN, "order": 50,
        "pages": ["/"],
        "title": "Administering the system",
        "body": (
            "Open **Admin** in the top bar. There you manage users and their roles (the Admin, "
            "Moderator and User groups), crawler sources and disease keywords, the Daily "
            "Digest schedule, newsletter settings, report schedules, disease background "
            "texts, news and this help centre. The crawl and LLM dashboards are at /crawl/ "
            "and /llm/. The System Administrator Guide covers installation and backups."
        ),
    },
]
