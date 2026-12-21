"""Local evidence for the health check running in this backend container."""
import time
from pathlib import Path
from urllib.request import urlopen


WINDOW_SECONDS = 10
EVIDENCE = Path("/tmp/autopharm-backend-responsive")


def record_response():
    try:
        EVIDENCE.touch()
    except OSError:
        # A filesystem issue falls back to the dedicated health endpoint.
        pass


def check(*, now=time.time, open_url=urlopen):
    try:
        age = now() - EVIDENCE.stat().st_mtime
        if 0 <= age < WINDOW_SECONDS:
            return
    except OSError:
        pass
    with open_url("http://127.0.0.1:8000/api/v1/health/", timeout=3) as response:
        if response.status != 200:
            raise RuntimeError("Backend health probe did not succeed")
    record_response()


if __name__ == "__main__":
    check()
