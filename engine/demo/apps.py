"""Sample data for demos and the console's end-to-end tests (manage.py seed_demo)."""
from django.apps import AppConfig


class DemoConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "demo"
    verbose_name = "Demo data"
