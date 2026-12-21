import django.utils.timezone
from django.db import migrations, models


def seed_apps(apps, schema_editor):
    maintenance = apps.get_model("observability", "FrontendMaintenance")
    maintenance.objects.using(schema_editor.connection.alias).bulk_create([
        maintenance(app=app) for app in ("admin", "advisor", "hub", "kiosk")
    ])


class Migration(migrations.Migration):
    dependencies = [("observability", "0003_observation")]
    operations = [
        migrations.CreateModel(
            name="FrontendMaintenance",
            fields=[
                ("app", models.CharField(choices=[("hub", "Hub"), ("kiosk", "Terminal"), ("advisor", "Advisor"), ("admin", "Admin")], max_length=8, primary_key=True, serialize=False)),
                ("mode", models.CharField(choices=[("live", "Live"), ("draining", "Finishing active sessions"), ("maintenance", "In maintenance")], default="live", max_length=12)),
                ("requested_at", models.DateTimeField(null=True)),
                ("updated_at", models.DateTimeField(default=django.utils.timezone.now)),
            ],
            options={"db_table": "observability_frontend_maintenance"},
        ),
        migrations.RunPython(seed_apps, migrations.RunPython.noop),
    ]
