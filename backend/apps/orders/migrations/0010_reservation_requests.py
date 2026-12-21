import django.db.models.deletion
from django.db import migrations, models
from django.db.models import OuterRef, Subquery


def populate_stock(apps, schema_editor):
    line = apps.get_model("orders", "OrderProduct")
    reservation = apps.get_model("orders", "StockReservation")
    database = schema_editor.connection.alias
    reservation.objects.using(database).update(stock_id=Subquery(
        line.objects.using(database).filter(pk=OuterRef("order_product_id")).values("terminal_stock_id")[:1]))


class Migration(migrations.Migration):
    dependencies = [("orders", "0009_collection_policy")]
    operations = [
        migrations.AddField(
            model_name="order", name="collection_reservation_seconds",
            field=models.PositiveIntegerField(null=True, blank=True),
        ),
        migrations.AddField(
            model_name="stockreservation", name="stock",
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to="terminals.terminalstock"),
        ),
        migrations.RunPython(populate_stock),
        migrations.AlterField(
            model_name="stockreservation", name="stock",
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="terminals.terminalstock"),
        ),
        migrations.RemoveConstraint(model_name="stockreservation", name="stock_reservations_one_active_line"),
        migrations.AddConstraint(
            model_name="stockreservation",
            constraint=models.UniqueConstraint(
                fields=["order_product", "stock"], condition=models.Q(status="ACTIVE"), name="stock_reservations_active_batch"),
        ),
        migrations.CreateModel(
            name="ReservationRequest",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("submission_id", models.UUIDField()),
                ("reason", models.CharField(blank=True, max_length=500)),
                ("requested_quantities", models.JSONField()),
                ("approved_quantities", models.JSONField(default=dict)),
                ("status", models.CharField(max_length=11, default="PENDING", choices=[
                    ("PENDING", "Awaiting approval"), ("APPROVED", "Approved"), ("REFUSED", "Refused"),
                    ("UNAVAILABLE", "Stock unavailable"), ("CLOSED", "Collection closed"),
                ])),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("decided_at", models.DateTimeField(null=True)),
                ("approved_until", models.DateTimeField(null=True)),
                ("email_sent_at", models.DateTimeField(null=True)),
                ("next_email_at", models.DateTimeField(null=True)),
                ("email_lease_until", models.DateTimeField(null=True)),
                ("email_attempts", models.PositiveIntegerField(default=0)),
                ("order", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT,
                                            related_name="reservation_requests", to="orders.order")),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(fields=["order", "submission_id"], name="reservation_request_submission"),
                    models.UniqueConstraint(fields=["order"], condition=models.Q(status="PENDING"), name="reservation_request_pending"),
                ],
                "indexes": [
                    models.Index(fields=["status", "created_at"], name="reservation_request_queue"),
                    models.Index(fields=["next_email_at"], condition=models.Q(email_sent_at__isnull=True), name="reservation_request_email"),
                ],
            },
        ),
    ]
