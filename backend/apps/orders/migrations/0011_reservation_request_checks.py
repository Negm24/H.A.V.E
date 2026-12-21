from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("orders", "0010_reservation_requests")]
    operations = [
        migrations.AddField(model_name="reservationrequest", name="next_check_at",
                            field=models.DateTimeField(null=True)),
        migrations.AddIndex(model_name="reservationrequest", index=models.Index(
            fields=["next_check_at"], condition=models.Q(status="PENDING"), name="reservation_request_check")),
    ]
