"""Fill an EMPTY database with a fixed set of sample events, users and content.

Used by the console's end-to-end tests (console/e2e/) and for demos:

    DATABASE_URL=sqlite:///demo.sqlite3 python manage.py migrate
    DATABASE_URL=sqlite:///demo.sqlite3 python manage.py seed_demo

It refuses to touch a database that already has articles or events, so it cannot mix sample
data into real data. Every user's password is DEMO_PASSWORD.

What it creates (the e2e tests rely on it):
- users moderator@example.org (Moderator), admin@example.org (Admin), user@example.org (User)
- 12 approved events across four countries, some with coordinates
- pending events: one to edit and approve, one to reject, one to escalate, an unknown disease,
  and two duplicate pairs (one to merge, one to dismiss)
- one escalated event and one approved event for an administrator to decide or reopen
- a published status update, a disease background text
"""
from __future__ import annotations

from datetime import UTC, datetime

from allauth.account.models import EmailAddress
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from cms.models import NewsArticle
from disease_keywords.models import DiseaseKeyword
from events.models import Event
from llm.gemini import Event as LLMEvent
from llm.gemini import Extraction, ExtractionResult
from llm.services import save_extraction
from moderation import services
from raw_content.models import RawArticle
from reports.models import DiseaseProfile
from sources.models import Source

DEMO_PASSWORD = "demo-pass-123"

KEYWORDS = [("Anthrax", "anthrax"), ("Avian influenza", "avian influenza"),
            ("Avian influenza", "bird flu"), ("Rabies", "rabies"), ("Nipah", "nipah")]

# (disease, country, district, day in Nov 2026, cases, deaths, host, latitude, longitude)
APPROVED = [
    ("anthrax", "Bangladesh", "Sirajganj", 2, 14, 1, "cattle", 24.45, 89.70),
    ("anthrax", "Bangladesh", "Sirajganj", 18, 9, 0, "human", None, None),
    ("anthrax", "India", "Koraput", 6, 22, 2, "human", 18.81, 82.71),
    ("bird flu", "Bangladesh", "Dhaka", 4, 3000, 0, "poultry", 23.81, 90.41),
    ("bird flu", "Nepal", "Chitwan", 11, 1200, 0, "poultry", 27.53, 84.35),
    ("bird flu", "India", "Alappuzha", 20, 800, 0, "duck", None, None),
    ("rabies", "India", "Pune", 3, 4, 3, "human", 18.52, 73.86),
    ("rabies", "Pakistan", "Karachi", 9, 6, 5, "human", None, None),
    ("rabies", "Bangladesh", "Sylhet", 15, 2, 2, "human", 24.90, 91.87),
    ("rabies", "Nepal", "Kailali", 24, 3, 1, "human", None, None),
    ("nipah", "India", "Malappuram", 13, 2, 1, "human", 11.07, 76.07),
    ("nipah", "Bangladesh", "Faridpur", 27, 3, 2, "human", None, None),
]


class Command(BaseCommand):
    help = "Fill an empty database with fixed sample data for demos and end-to-end tests."

    def handle(self, *args, **options):
        if RawArticle.objects.exists() or Event.objects.exists():
            raise CommandError("This database already has articles or events. seed_demo only "
                               "fills an empty database (migrate a new one first).")
        # No surrounding transaction: each stored extraction must create its event at once,
        # as the LLM worker's does (the events app listens for it after commit).
        self._seed()
        self.stdout.write(self.style.SUCCESS(
            f"Seeded {Event.objects.count()} events. Users: moderator@example.org, "
            f"admin@example.org, user@example.org; password {DEMO_PASSWORD}"
        ))

    def _seed(self) -> None:
        for name, keyword in KEYWORDS:
            DiseaseKeyword.objects.get_or_create(keyword=keyword, language="",
                                                 defaults={"disease_name": name})
        self.users = {role: self._user(email, role) for email, role in (
            ("moderator@example.org", "Moderator"), ("admin@example.org", "Admin"),
            ("user@example.org", "User"))}
        self.sources = {name: Source.objects.create(
            name=name, url=f"https://{name.lower().replace(' ', '')}.example/",
            content_type=Source.ContentType.HTML,
        ) for name in ("Daily Star", "The Hindu", "Kathmandu Post", "Dawn", "Prothom Alo")}
        self.number = 0

        publishers = list(self.sources)
        for index, (disease, country, district, day, cases, deaths, host, lat, lon) in enumerate(
            APPROVED,
        ):
            event = self._event(publishers[index % len(publishers)], disease=disease,
                                country=country, district=district, day=day, cases=cases,
                                deaths=deaths, host=host, latitude=lat, longitude=lon)
            services.approve(event.pk, self.users["Moderator"], version=None,
                             note="Checked against the source.")

        self._event("Daily Star", disease="anthrax", country="Bangladesh", district="Rangpur",
                    day=25, cases=12, deaths=1, host="cattle", tag="to-approve")
        self._event("The Hindu", disease="rabies", country="India", district="Kolkata",
                    day=26, cases=1, deaths=1, host="human", tag="to-reject")
        self._event("The Hindu", disease="nipah", country="India", district="Kozhikode",
                    day=28, cases=2, deaths=0, host="human", tag="to-escalate")
        self._event("Dawn", disease="mystery fever", country="Pakistan", district="Lahore",
                    day=21, cases=40, deaths=0, host="human", tag="unknown")
        # A duplicate pair to merge (same district, two days apart, different publishers).
        self._event("Daily Star", disease="anthrax", country="Bangladesh", district="Gaibandha",
                    day=19, cases=7, deaths=0, host="cattle", tag="merge-a")
        self._event("Prothom Alo", disease="anthrax", country="Bangladesh",
                    district="Gaibandha", day=21, cases=11, deaths=1, host="cattle",
                    tag="merge-b")
        # A duplicate pair a moderator will keep apart.
        self._event("Kathmandu Post", disease="rabies", country="Nepal", district="Morang",
                    day=10, cases=1, deaths=1, host="human", tag="dismiss-a")
        self._event("Kathmandu Post", disease="rabies", country="Nepal", district="Morang",
                    day=14, cases=2, deaths=2, host="human", tag="dismiss-b")

        escalated = self._event("Dawn", disease="bird flu", country="Pakistan",
                                district="Rawalpindi", day=23, cases=5000, deaths=0,
                                host="poultry", tag="escalated")
        services.escalate(escalated.pk, self.users["Moderator"], version=None,
                          note="Very large numbers; please confirm with the ministry.")
        reopen = self._event("Prothom Alo", disease="anthrax", country="Bangladesh",
                             district="Bogura", day=8, cases=5, deaths=0, host="goat",
                             tag="to-reopen")
        services.approve(reopen.pk, self.users["Moderator"], version=None)

        DiseaseProfile.objects.create(
            disease_name="Anthrax",
            background="Anthrax is caused by Bacillus anthracis spores in soil. Outbreaks in "
                       "livestock recur in northern Bangladesh in the monsoon, and people "
                       "are infected when they slaughter or handle sick animals.",
        )
        NewsArticle(title="RZDO-EWS enters user acceptance testing", slug="uat",
                    kind=NewsArticle.Kind.STATUS, status=NewsArticle.Status.PUBLISHED,
                    summary="The observatory is open for testing by the national teams.",
                    body="Testing runs until **15 December 2026**.").save_version()

    def _user(self, email: str, role: str):
        user = get_user_model().objects.create_user(
            email.split("@")[0], email=email, password=DEMO_PASSWORD,
        )
        user.groups.add(Group.objects.get(name=role))
        EmailAddress.objects.create(user=user, email=email, verified=True, primary=True)
        return user

    def _event(self, publisher: str, *, disease, country, district, day, cases, deaths, host,
               latitude=None, longitude=None, tag="") -> Event:
        self.number += 1
        published = datetime(2026, 11, day, 8, tzinfo=UTC)
        article = RawArticle.objects.create(
            source=self.sources[publisher],
            url=f"https://{publisher.lower().replace(' ', '')}.example/news/{self.number}",
            http_status=200, fetched_at=timezone.now(), published_at=published,
            title=f"{disease.capitalize()} cases reported in {district}",
            body=(f"Health officials in {district}, {country} confirmed {cases} cases of "
                  f"{disease} among {host}s this week. {deaths} deaths were reported. "
                  "Veterinary and health teams have been sent to the area. ") * 3,
            language="en", url_fingerprint=f"demo-{self.number}",
            content_hash=f"demo-{self.number}", is_keyword_matched=True,
            processing_status=RawArticle.ProcessingStatus.PUBLISHED,
            source_name=publisher, source_type="html",
            metadata={"demo": tag} if tag else None,
        )
        result = ExtractionResult(
            extraction=Extraction(
                is_disease_event=True,
                events=[LLMEvent(disease=disease, country=country, district=district,
                                 event_date=f"2026-11-{day:02d}", confirmed_case_count=cases,
                                 fatality_count=deaths, host=host, latitude=latitude,
                                 longitude=longitude)],
                summary=(f"Health officials in {district}, {country} reported {cases} "
                         f"confirmed {disease} cases among {host}s, with {deaths} deaths. "
                         "Response teams were deployed."),
            ),
            prompt_tokens=0, response_tokens=0, input_truncated=False, raw_response="{}",
        )
        save_extraction(article.pk, message_id=f"{self.number}-0", input_hash="demo",
                        model="demo", result=result)
        return Event.objects.get(sources__article=article)
