from django.db import migrations, models


def remap_positions(apps, schema_editor):
    database = schema_editor.connection.alias
    terminals = apps.get_model("terminals", "Terminal").objects.using(database)
    slots = apps.get_model("terminals", "TerminalSlot").objects.using(database)
    for terminal in terminals.order_by("pk"):
        positioned = list(slots.filter(terminal=terminal, cabinet_row__isnull=False, cabinet_column__isnull=False))
        if terminal.layout_confirmed:
            actual = {(slot.cabinet_row, slot.cabinet_column) for slot in positioned if slot.is_operational}
            expected = {(row, column) for row in range(1, 5) for column in range(1, 7)}
            if actual != expected or slots.filter(terminal=terminal, is_operational=True).count() != 24:
                raise RuntimeError(f"Confirmed kiosk {terminal.pk} has an unexpected cabinet mapping.")
        moved = []
        for slot in positioned:
            index = (slot.cabinet_row - 1) * 6 + slot.cabinet_column - 1
            row, column = divmod(index, 5)
            position = (row + 1, column + 1)
            if (slot.cabinet_row, slot.cabinet_column) != position:
                slot.cabinet_row, slot.cabinet_column = position
                slot.revision += 1
                moved.append(slot)
        # Release outgoing coordinates before assigning incoming ones so the
        # unique index never sees two operational slots at the same position.
        slots.filter(pk__in=[slot.pk for slot in moved]).update(cabinet_row=None, cabinet_column=None)
        slots.bulk_update(moved, ["cabinet_row", "cabinet_column", "revision"])
    # The old database check accepted a partially null coordinate pair.
    slots.filter(cabinet_row__isnull=True, cabinet_column__isnull=False).update(cabinet_column=None)
    slots.filter(cabinet_column__isnull=True, cabinet_row__isnull=False).update(cabinet_row=None)
    if schema_editor.connection.vendor == "postgresql":
        # Flush deferred FK checks before adding the new bounds in this same transaction.
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")


def add_empty_slots(apps, schema_editor):
    database = schema_editor.connection.alias
    terminals = apps.get_model("terminals", "Terminal").objects.using(database)
    slots = apps.get_model("terminals", "TerminalSlot").objects.using(database)
    for terminal in terminals.filter(layout_confirmed=True).order_by("pk"):
        used_codes = set(slots.filter(terminal=terminal).values_list("slot_code", flat=True))
        code = "E5"
        suffix = 1
        while code in used_codes:
            code = f"CABINET-E5-{suffix}"
            suffix += 1
        slots.create(terminal=terminal, slot_code=code, capacity=20, cabinet_row=5, cabinet_column=5)
    terminals.update(layout_revision=models.F("layout_revision") + 1)


class Migration(migrations.Migration):
    dependencies = [("terminals", "0006_terminalslot_terminal_physical_position_unique_and_more")]

    operations = [
        migrations.RemoveConstraint(model_name="terminalslot", name="terminal_physical_position_bounds"),
        migrations.RunPython(remap_positions),
        migrations.AddConstraint(model_name="terminalslot", constraint=models.CheckConstraint(
            condition=models.Q(cabinet_row__isnull=True, cabinet_column__isnull=True) | models.Q(
                cabinet_row__isnull=False, cabinet_row__gte=1, cabinet_row__lte=5,
                cabinet_column__isnull=False, cabinet_column__gte=1, cabinet_column__lte=5,
            ),
            name="terminal_physical_position_bounds",
        )),
        # E5 can be stocked after deployment, so rollback must be reconciled
        # explicitly instead of deleting an operational slot.
        migrations.RunPython(add_empty_slots),
    ]
