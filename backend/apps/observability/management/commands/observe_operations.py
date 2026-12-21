import logging
import time

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from apps.observability.frontend_maintenance import finish_drains
from apps.observability.metrics import prune_if_due
from apps.observability.reporting import capture_machine_history

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Sample machine presence and finish planned frontend drains."

    def handle(self, *args, **options):
        last_minute = None
        failing = False
        while True:
            close_old_connections()
            try:
                finish_drains()
                minute = timezone.now().replace(second=0, microsecond=0)
                if minute != last_minute:
                    capture_machine_history()
                    prune_if_due()
                    last_minute = minute
                failing = False
            except Exception:
                if not failing:
                    logger.exception("Operations observer failed. Sampling will retry.")
                failing = True
            time.sleep(5)
