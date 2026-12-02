from django.db import migrations, models


def stamp_crawled_sources(apps, schema_editor):
    """A source that has finished a crawl already passed its test (last_crawled_at is only
    set when a crawl succeeds)."""
    Source = apps.get_model("sources", "Source")
    for source in Source.objects.exclude(last_crawled_at=None):
        source.test_crawl_passed_at = source.last_crawled_at
        source.save(update_fields=["test_crawl_passed_at"])


class Migration(migrations.Migration):

    dependencies = [
        ("sources", "0003_crawl_depth_help"),
    ]

    operations = [
        migrations.AddField(
            model_name="source",
            name="test_crawl_passed_at",
            field=models.DateTimeField(
                blank=True,
                help_text="When a crawl of the current URL and type last finished without error. The source can be put on the schedule only after one has (FR-04).",
                null=True,
            ),
        ),
        migrations.RunPython(stamp_crawled_sources, migrations.RunPython.noop),
    ]
