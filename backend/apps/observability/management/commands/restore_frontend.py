from django.core.management.base import BaseCommand, CommandError

from apps.accounts.security.errors import AuthError
from apps.observability.frontend_maintenance import App, change_mode


class Command(BaseCommand):
    help = "Restore a healthy frontend from the local host, including Admin."

    def add_arguments(self, parser):
        parser.add_argument("app", choices=App.values)

    def handle(self, *args, **options):
        try:
            result = change_mode(options["app"], False, local=True)
        except AuthError as error:
            raise CommandError(error.detail) from error
        self.stdout.write(self.style.SUCCESS(f"{result['app']} is live."))
