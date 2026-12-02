"""FR-19: on PostgreSQL, the database itself refuses to change or delete audit entries.

Not even a direct SQL session can alter the trail. (TRUNCATE is left to the table owner,
which the test runner needs to empty tables between tests.) On SQLite, used only for local
work, AuditEntry's own save() and delete() refuse instead.
"""
from django.db import migrations

CREATE = """
CREATE OR REPLACE FUNCTION moderation_audit_entry_immutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'moderation audit entries cannot be changed or deleted (FR-19)';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER moderation_auditentry_immutable
    BEFORE UPDATE OR DELETE ON moderation_auditentry
    FOR EACH ROW EXECUTE FUNCTION moderation_audit_entry_immutable();
"""

DROP = """
DROP TRIGGER IF EXISTS moderation_auditentry_immutable ON moderation_auditentry;
DROP FUNCTION IF EXISTS moderation_audit_entry_immutable();
"""


def create(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(CREATE)


def drop(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(DROP)


class Migration(migrations.Migration):

    dependencies = [
        ("moderation", "0001_initial"),
    ]

    operations = [migrations.RunPython(create, drop)]
