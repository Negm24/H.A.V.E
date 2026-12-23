FROM python:3.14-slim

COPY --from=ghcr.io/astral-sh/uv:0.9.5 /uv /usr/local/bin/uv

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    HF_HOME=/var/cache/huggingface \
    PATH="/opt/venv/bin:$PATH"

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
RUN useradd --create-home app \
    && mkdir -p /var/cache/huggingface \
    && chown -R app:app /var/cache/huggingface
COPY --chown=app:app . .
USER app

RUN python -c "from sentence_transformers import CrossEncoder, SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2'); CrossEncoder('cross-encoder/ms-marco-MiniLM-L-6-v2')" \
    && PYTHONPATH=/app/apps/medicine_rag python -m src.ingestion.ingest

EXPOSE 8000
# Local deployment. ASGI serves the private host socket alongside Django HTTP.
CMD ["sh", "-c", "rm -f /tmp/autopharm-backend-responsive && python manage.py migrate --noinput && PYTHONPATH=/app/apps/medicine_rag python -c \"from src.vector_store.chroma_store import ChromaStore; from src.ingestion.ingest import ingest_medicines; ChromaStore().collection.count() or ingest_medicines()\" && exec uvicorn config.asgi:application --host 0.0.0.0 --port 8000 --ws websockets --ws-max-size 131072 --ws-ping-interval 10 --ws-ping-timeout 5"]
