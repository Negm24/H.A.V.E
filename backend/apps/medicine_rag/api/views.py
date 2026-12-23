import logging
import sys
import threading
from pathlib import Path

from django.conf import settings
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from drf_spectacular.utils import extend_schema
from redis.exceptions import RedisError
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.api.views.shared_views import source
from apps.accounts.security.challenges import enforce_limit
from apps.accounts.security.errors import AuthError
from config import openapi

from .serializers import (
    MedicineRecommendationErrorSerializer,
    MedicineRecommendationRequestSerializer,
    MedicineRecommendationResponseSerializer,
)

MEDICINE_RAG_ROOT = Path(__file__).resolve().parents[1]
if str(MEDICINE_RAG_ROOT) not in sys.path:
    sys.path.insert(0, str(MEDICINE_RAG_ROOT))

MAX_ANSWER_KEYS = 25
MAX_ANSWER_ITEMS = 20
MAX_ANSWER_TEXT_LENGTH = 200

logger = logging.getLogger(__name__)

_pipeline_lock = threading.Lock()
_retriever = None
_generator = None


def get_retriever():
    """Lazily initialize and cache the HybridRetriever singleton."""
    global _retriever
    if _retriever is None:
        with _pipeline_lock:
            if _retriever is None:
                from src.retrieval.hybird.hybrid_retriever import HybridRetriever

                _retriever = HybridRetriever(use_reranker=True)
    return _retriever


def get_generator():
    """Lazily initialize and cache the MedicineGenerator singleton."""
    global _generator
    if _generator is None:
        with _pipeline_lock:
            if _generator is None:
                from src.generation.generation import MedicineGenerator

                _generator = MedicineGenerator()
    return _generator


def _validate_answers(raw_answers) -> tuple[dict[str, list[str]] | None, str | None]:
    if not isinstance(raw_answers, dict) or not raw_answers:
        return None, "'answers' must be a non-empty JSON object."

    if len(raw_answers) > MAX_ANSWER_KEYS:
        return None, f"'answers' must contain at most {MAX_ANSWER_KEYS} keys."

    normalized: dict[str, list[str]] = {}
    for key, value in raw_answers.items():
        if not isinstance(key, str) or not key.strip():
            return None, "Each answer key must be a non-empty string."
        if len(key) > MAX_ANSWER_TEXT_LENGTH:
            return None, f"Answer key exceeds maximum length of {MAX_ANSWER_TEXT_LENGTH} characters."

        if not isinstance(value, (str, list)):
            return None, f"Answer '{key}' must be a string or a list of strings."

        raw_items = [value] if isinstance(value, str) else value
        if not raw_items:
            return None, f"Answer '{key}' must be a non-empty list of strings."
        if len(raw_items) > MAX_ANSWER_ITEMS:
            return None, f"Answer '{key}' must contain at most {MAX_ANSWER_ITEMS} items."

        items: list[str] = []
        for item in raw_items:
            if not isinstance(item, str) or not item.strip():
                return None, f"Each item in answer '{key}' must be a non-empty string."
            cleaned_item = item.strip()
            if len(cleaned_item) > MAX_ANSWER_TEXT_LENGTH:
                return None, f"Items in answer '{key}' must be at most {MAX_ANSWER_TEXT_LENGTH} characters."
            items.append(cleaned_item)

        normalized[key] = items

    areas = [area for area in normalized.get("areas", []) if area.lower() != "not_sure"]
    if not areas:
        return None, "'answers.areas' must contain at least one valid symptom area."

    return normalized, None


@method_decorator(never_cache, name="dispatch")
class MedicineRecommendationView(APIView):
    """Run the existing Medicine RAG pipeline for validated questionnaire answers."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        tags=[openapi.ADVISOR_MEDICINE_RECOMMENDATIONS],
        summary="Recommend medicine candidates from symptom answers",
        description=(
            "Runs the Medicine RAG retrieval and selection pipeline on symptom "
            "questionnaire answers and returns only selected candidates. "
            "Informational only — not a diagnosis or prescription."
        ),
        request=MedicineRecommendationRequestSerializer,
        responses={
            200: MedicineRecommendationResponseSerializer,
            400: MedicineRecommendationErrorSerializer,
            429: MedicineRecommendationErrorSerializer,
            503: MedicineRecommendationErrorSerializer,
        },
    )
    def post(self, request):
        try:
            enforce_limit(
                "medicine-rag-recommend",
                source(request),
                getattr(settings, "MEDICINE_RAG_RATE_LIMIT", 20),
                getattr(settings, "MEDICINE_RAG_RATE_WINDOW_SECONDS", 300),
            )
        except AuthError as exc:
            headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after is not None else None
            return Response({"error": exc.detail}, status=exc.status, headers=headers)
        except RedisError:
            logger.exception("Medicine RAG rate-limit backend unavailable.")
            return Response(
                {"error": "Medicine recommendation service is temporarily unavailable."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if not isinstance(request.data, dict):
            return Response(
                {"error": "Request body must be a JSON object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        normalized_answers, error = _validate_answers(request.data.get("answers"))
        if error:
            return Response({"error": error}, status=status.HTTP_400_BAD_REQUEST)

        payload = {"answers": normalized_answers}

        try:
            from src.evaluation.evaluate_all import (
                TOP_K,
                format_frontend_input,
                is_not_sure_fallback,
            )

            not_sure_flag = is_not_sure_fallback(payload)
            query_mode = "not_sure_fallback" if not_sure_flag else "specific"
            formatted_query = format_frontend_input(payload)

            if not formatted_query or not formatted_query.strip():
                return Response(
                    {"error": "Questionnaire answers did not produce a valid symptom query."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            retrieved_candidates = get_retriever().retrieve(formatted_query, top_k=TOP_K)
            generation_result = get_generator().generate(
                symptom_input=payload,
                retrieved_candidates=retrieved_candidates,
                query_mode=query_mode,
                return_trace=False,
            )
        except Exception:
            logger.exception("Medicine RAG pipeline execution failed.")
            return Response(
                {"error": "Medicine recommendation service is temporarily unavailable."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if not isinstance(generation_result, dict) or generation_result.get("status") == "error":
            logger.error(
                "MedicineGenerator returned an error status: %s",
                generation_result.get("error")
                if isinstance(generation_result, dict)
                else type(generation_result).__name__,
            )
            return Response(
                {"error": "Medicine recommendation service failed to generate recommendations."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        default_category = ", ".join(normalized_answers["areas"])

        return Response(
            {
                "status": generation_result.get("status", "no_match"),
                "query_mode": generation_result.get("query_mode", query_mode),
                "symptom_category": generation_result.get("symptom_category", default_category),
                "selected_medicines": generation_result.get("selected_medicines", []),
                "summary": generation_result.get("summary", ""),
                "insufficient_info_note": generation_result.get("insufficient_info_note"),
                "disclaimer": generation_result.get("disclaimer", ""),
            },
            status=status.HTTP_200_OK,
        )