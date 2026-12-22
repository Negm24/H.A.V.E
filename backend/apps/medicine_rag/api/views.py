import logging
import sys
import threading
from pathlib import Path

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import MedicineRecommendationRequestSerializer

MEDICINE_RAG_ROOT = Path(__file__).resolve().parents[1]
if str(MEDICINE_RAG_ROOT) not in sys.path:
    sys.path.insert(0, str(MEDICINE_RAG_ROOT))

from src.evaluation.evaluate_all import (  # noqa: E402
    TOP_K,
    format_frontend_input,
    is_not_sure_fallback,
)
from src.generation.generation import MedicineGenerator  # noqa: E402
from src.retrieval.hybird.hybrid_retriever import HybridRetriever  # noqa: E402

logger = logging.getLogger(__name__)

_pipeline_lock = threading.Lock()
_retriever: HybridRetriever | None = None
_generator: MedicineGenerator | None = None


def get_retriever() -> HybridRetriever:
    """Lazily construct and cache the HybridRetriever singleton."""
    global _retriever
    if _retriever is None:
        with _pipeline_lock:
            if _retriever is None:
                _retriever = HybridRetriever(use_reranker=True)
    return _retriever


def get_generator() -> MedicineGenerator:
    """Lazily construct and cache the MedicineGenerator singleton."""
    global _generator
    if _generator is None:
        with _pipeline_lock:
            if _generator is None:
                _generator = MedicineGenerator()
    return _generator


class MedicineRecommendationView(APIView):
    """Run the existing Medicine RAG pipeline for validated questionnaire answers."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(request=MedicineRecommendationRequestSerializer)
    def post(self, request):
        serializer = MedicineRecommendationRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        payload = {
            "answers": serializer.validated_data["answers"],
            "demo_consent": serializer.validated_data.get("demo_consent", True),
        }

        try:
            not_sure_flag = is_not_sure_fallback(payload)
            query_mode = "not_sure_fallback" if not_sure_flag else "specific"
            formatted_query = format_frontend_input(payload)

            if not formatted_query or not formatted_query.strip():
                return Response(
                    {"answers": ["Questionnaire answers did not produce a valid symptom query."]},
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
            logger.error("MedicineGenerator returned an error status.")
            return Response(
                {"error": "Medicine recommendation service failed to generate recommendations."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        safe_candidates = [
            {
                "medicine_name": c.get("medicine_name", ""),
                "rerank_score": c.get("rerank_score"),
                "hybrid_score": c.get("hybrid_score"),
                "dense_rank": c.get("dense_rank"),
                "lexical_rank": c.get("lexical_rank"),
                "metadata": c.get("metadata", {}),
                "content": c.get("content", ""),
            }
            for c in retrieved_candidates
        ]

        response_body = {
            "status": generation_result.get("status", "no_match"),
            "query_mode": generation_result.get("query_mode", query_mode),
            "not_sure_fallback": not_sure_flag,
            "symptom_category": generation_result.get(
                "symptom_category",
                ", ".join(map(str, payload["answers"].get("areas", []))) or "unknown",
            ),
            "formatted_query": formatted_query,
            "retrieved_candidates": safe_candidates,
            "selected_medicines": generation_result.get("selected_medicines", []),
            "excluded_medicines": generation_result.get("excluded_medicines", []),
            "summary": generation_result.get("summary", ""),
            "insufficient_info_note": generation_result.get("insufficient_info_note"),
            "disclaimer": generation_result.get("disclaimer", ""),
        }
        return Response(response_body, status=status.HTTP_200_OK)
