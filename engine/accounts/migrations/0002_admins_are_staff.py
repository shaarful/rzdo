"""Members of the Admin group who joined before accounts/signals.py kept is_staff in step."""
from django.db import migrations


def admins_are_staff(apps, schema_editor):
    User = apps.get_model("auth", "User")
    User.objects.filter(groups__name="Admin", is_staff=False).update(is_staff=True)


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_role_groups")]

    operations = [migrations.RunPython(admins_are_staff, migrations.RunPython.noop)]
