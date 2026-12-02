"""Time the dashboard queries against the speed targets (FR-11: map 3 s, FR-12/13: 2 s).

    python manage.py check_performance                 # the current data
    python manage.py check_performance --sample 20000  # add synthetic approved events
                                                       # first, then roll them back

Exits with status 1 when a target is missed, so it can run in CI or before go-live.
"""
from __future__ import annotations

import random
import time
from datetime import date, timedelta

from django.core.management.base import BaseCommand
from django.db import transaction

from analytics import queries
from events.models import Event

TARGETS = {"map": 3.0, "epi curve": 2.0, "summary (filters)": 2.0, "event list": 2.0}


class Rollback(Exception):
    pass


class Command(BaseCommand):
    help = "Time the dashboard queries against the SRS speed targets."

    def add_arguments(self, parser):
        parser.add_argument("--sample", type=int, default=0,
                            help="Synthetic approved events to add (rolled back afterwards).")

    def handle(self, *args, **options):
        try:
            with transaction.atomic():
                if options["sample"]:
                    self._sample(options["sample"])
                failed = self._measure()
                raise Rollback
        except Rollback:
            pass
        if failed:
            raise SystemExit(1)

    def _sample(self, count: int) -> None:
        diseases = ["Anthrax", "Avian influenza", "Rabies", "Nipah", "Brucellosis"]
        places = [("Bangladesh", "Rangpur"), ("Bangladesh", "Dhaka"), ("India", "Kerala"),
                  ("India", "West Bengal"), ("Nepal", "Kathmandu"), ("Pakistan", "Punjab")]
        start = date.today() - timedelta(days=730)
        rows = []
        for _ in range(count):
            country, district = random.choice(places)
            day = start + timedelta(days=random.randrange(730))
            rows.append(Event(
                status=Event.Status.APPROVED, disease=random.choice(diseases),
                country=country, district=district, event_date=day, reference_date=day,
                latitude=random.uniform(6, 35) if random.random() < 0.3 else None,
                longitude=random.uniform(62, 97) if random.random() < 0.3 else None,
                confirmed_case_count=random.randrange(0, 200),
                fatality_count=random.randrange(0, 10), title="sample",
            ))
        Event.objects.bulk_create(rows, batch_size=2000)
        self.stdout.write(f"Added {count:,} synthetic approved events (rolled back afterwards).")

    def _measure(self) -> bool:
        everything = queries.EventFilters()
        one_year = queries.EventFilters(date_from=date.today() - timedelta(days=365),
                                        diseases=["Anthrax", "Rabies"])
        cases = {
            "map": lambda: queries.map_points(everything),
            "epi curve": lambda: queries.epi_curve(one_year, "week"),
            "summary (filters)": lambda: queries.summary(one_year),
            "event list": lambda: list(queries.approved_events(one_year)
                                       .order_by("-reference_date")[:50]),
        }
        total = queries.approved_events().count()
        self.stdout.write(f"{total:,} approved events.")
        failed = False
        for name, run in cases.items():
            started = time.perf_counter()
            run()
            seconds = time.perf_counter() - started
            ok = seconds <= TARGETS[name]
            failed |= not ok
            style = self.style.SUCCESS if ok else self.style.ERROR
            self.stdout.write(style(f"{name:<20} {seconds:6.3f} s  (target {TARGETS[name]} s)"))
        return failed
