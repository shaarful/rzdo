from django.db import migrations

from cms.help_content import ARTICLES


def seed(apps, schema_editor):
    HelpArticle = apps.get_model("cms", "HelpArticle")
    for article in ARTICLES:
        HelpArticle.objects.get_or_create(slug=article["slug"], defaults=article)


class Migration(migrations.Migration):

    dependencies = [
        ("cms", "0001_initial"),
    ]

    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
