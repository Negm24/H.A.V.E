import json
from unittest.mock import MagicMock, patch

from django.test import TestCase
from django.urls import resolve, reverse
from drf_spectacular.generators import SchemaGenerator
from redis.exceptions import RedisError
from rest_framework.test import APIClient

from apps.accounts.security.errors import AuthError
from apps.medicine_rag.api import views as rag_views
from apps.observability import collector

ENDPOINT = "/api/v1/advisor/medicine-recommendations/"
EXPECTED_RESPONSE_KEYS = {
    "status",
    "query_mode",
    "symptom_category",
    "selected_medicines",
    "summary",
    "insufficient_info_note",
    "disclaimer",
}


class MedicineRecommendationApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.rate_limit_patcher = patch("apps.medicine_rag.api.views.enforce_limit")
        self.mock_enforce_limit = self.rate_limit_patcher.start()
        self.addCleanup(self.rate_limit_patcher.stop)
        self.addCleanup(collector.wait_for_idle, 2)

    def _post(self, body):
        return self.client.post(ENDPOINT, body, format="json", HTTP_HOST="localhost")

    def test_url_resolves_to_medicine_recommendation_view(self):
        self.assertEqual(reverse("medicine-recommendations"), ENDPOINT)
        match = resolve(ENDPOINT)
        self.assertEqual(match.view_name, "medicine-recommendations")
        self.assertIs(match.func.view_class, rag_views.MedicineRecommendationView)

    def test_matched_response_returns_selected_medicines_and_omits_excluded_medicines(self):
        fake_retriever = MagicMock()
        fake_retriever.retrieve.return_value = [
            {"medicine_name": "Ibuprofen-EVA Pharma 400 mg"},
            {"medicine_name": "Voltaren Emulgel"},
            {"medicine_name": "Libradiclan Medicated Plaster"},
        ]
        fake_generator = MagicMock()
        fake_generator.generate.return_value = {
            "status": "matched",
            "query_mode": "specific",
            "symptom_category": "muscle_joint",
            "selected_medicines": [
                {
                    "medicine_name": "Ibuprofen-EVA Pharma 400 mg",
                    "relevance_level": "high",
                    "reason": "Matches aching muscles.",
                    "catalog_evidence": ["Primary use: muscle pain"],
                    "active_ingredients": "Ibuprofen",
                    "dosage_form": "Tablet",
                },
                {
                    "medicine_name": "Voltaren Emulgel",
                    "relevance_level": "high",
                    "reason": "Topical relief for strain.",
                    "catalog_evidence": ["Primary use: joint/muscle pain"],
                    "active_ingredients": "Diclofenac",
                    "dosage_form": "Gel",
                },
            ],
            "excluded_medicines": [
                {
                    "medicine_name": "Libradiclan Medicated Plaster",
                    "reason": "Excluded in internal selection.",
                }
            ],
            "summary": "Selected two matching medicines.",
            "insufficient_info_note": None,
            "disclaimer": "Informational catalog retrieval only. Not a diagnosis or prescription.",
        }

        with (
            patch("apps.medicine_rag.api.views.get_retriever", return_value=fake_retriever),
            patch("apps.medicine_rag.api.views.get_generator", return_value=fake_generator),
        ):
            response = self._post(
                {"answers": {"areas": ["muscle_joint"], "muscle.feel": ["aching_muscles"]}}
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("no-cache", response.headers.get("Cache-Control", ""))
        self.assertEqual(set(response.data.keys()), EXPECTED_RESPONSE_KEYS)
        self.assertNotIn("excluded_medicines", response.data)
        self.assertNotIn("Libradiclan", json.dumps(response.data))
        self.assertEqual(
            [item["medicine_name"] for item in response.data["selected_medicines"]],
            ["Ibuprofen-EVA Pharma 400 mg", "Voltaren Emulgel"],
        )
        self.assertEqual(
            set(response.data["selected_medicines"][0].keys()),
            {
                "medicine_name",
                "relevance_level",
                "reason",
                "catalog_evidence",
                "active_ingredients",
                "dosage_form",
            },
        )
        self.mock_enforce_limit.assert_called_once()

    def test_insufficient_information_and_not_sure_fallback_response(self):
        fake_retriever = MagicMock()
        fake_retriever.retrieve.return_value = [{"medicine_name": "Libradiclan Medicated Plaster"}]
        fake_generator = MagicMock()
        fake_generator.generate.return_value = {
            "status": "insufficient_information",
            "query_mode": "not_sure_fallback",
            "symptom_category": "headache",
            "selected_medicines": [],
            "excluded_medicines": [
                {"medicine_name": "Libradiclan Medicated Plaster", "reason": "Unrelated."}
            ],
            "summary": "Not enough specific symptom details.",
            "insufficient_info_note": "Please clarify your symptoms.",
            "disclaimer": "Informational catalog retrieval only. Not a diagnosis or prescription.",
        }

        with (
            patch("apps.medicine_rag.api.views.get_retriever", return_value=fake_retriever),
            patch("apps.medicine_rag.api.views.get_generator", return_value=fake_generator),
        ):
            response = self._post({"answers": {"areas": ["headache"], "headache.feel": ["not_sure"]}})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data.keys()), EXPECTED_RESPONSE_KEYS)
        self.assertNotIn("excluded_medicines", response.data)
        self.assertNotIn("Libradiclan", json.dumps(response.data))
        self.assertEqual(response.data["status"], "insufficient_information")
        self.assertEqual(response.data["query_mode"], "not_sure_fallback")
        self.assertEqual(response.data["selected_medicines"], [])
        self.assertEqual(response.data["insufficient_info_note"], "Please clarify your symptoms.")

    def test_invalid_payloads_and_size_limits_return_400(self):
        cases = [
            ["not", "a", "dict"],
            {},
            {"answers": {}},
            {"answers": {"headache.feel": ["aching"]}},
            {"answers": {"areas": ["not_sure"]}},
            {"answers": {"areas": ["headache"], "headache.feel": "   "}},
            {"answers": {"areas": ["headache"], "headache.feel": []}},
            {"answers": {"areas": ["headache"], "headache.feel": [123]}},
            {"answers": {"areas": ["headache"], **{f"k{i}": ["v"] for i in range(25)}}},
            {"answers": {"areas": ["headache"], "headache.feel": [f"v{i}" for i in range(21)]}},
            {"answers": {"areas": ["headache"], "k" * 201: ["aching"]}},
            {"answers": {"areas": ["headache"], "headache.feel": "a" * 201}},
            {"answers": {"areas": ["headache"], "headache.feel": ["a" * 201]}},
        ]

        for body in cases:
            with self.subTest(body=body):
                response = self._post(body)
                self.assertEqual(response.status_code, 400)
                self.assertIn("error", response.data)

    def test_pipeline_exception_returns_generic_503_without_leaking_internals(self):
        with (
            patch("apps.medicine_rag.api.views.get_retriever", side_effect=RuntimeError("SECRET_DB_TRACE")),
            self.assertLogs("apps.medicine_rag.api.views", level="ERROR") as logs,
        ):
            response = self._post({"answers": {"areas": ["headache"], "headache.feel": ["aching"]}})

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.data,
            {"error": "Medicine recommendation service is temporarily unavailable."},
        )
        self.assertNotIn("SECRET_DB_TRACE", json.dumps(response.data))
        self.assertTrue(any("SECRET_DB_TRACE" in msg for msg in logs.output))

    def test_generator_error_status_returns_generic_503_and_logs_internally(self):
        fake_retriever = MagicMock()
        fake_retriever.retrieve.return_value = []
        fake_generator = MagicMock()
        fake_generator.generate.return_value = {
            "status": "error",
            "error": "SECRET_GROQ_KEY_FAILURE",
        }

        with (
            patch("apps.medicine_rag.api.views.get_retriever", return_value=fake_retriever),
            patch("apps.medicine_rag.api.views.get_generator", return_value=fake_generator),
            self.assertLogs("apps.medicine_rag.api.views", level="ERROR") as logs,
        ):
            response = self._post({"answers": {"areas": ["headache"], "headache.feel": ["aching"]}})

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.data,
            {"error": "Medicine recommendation service failed to generate recommendations."},
        )
        self.assertNotIn("SECRET_GROQ_KEY_FAILURE", json.dumps(response.data))
        self.assertTrue(any("SECRET_GROQ_KEY_FAILURE" in msg for msg in logs.output))

    def test_rate_limit_exceeded_returns_429_with_retry_after(self):
        self.mock_enforce_limit.side_effect = AuthError(
            "Too many attempts. Try again later.",
            status=429,
            retry_after=120,
        )
        response = self._post({"answers": {"areas": ["headache"], "headache.feel": ["aching"]}})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers.get("Retry-After"), "120")
        self.assertEqual(response.data, {"error": "Too many attempts. Try again later."})

    def test_redis_unavailable_returns_503(self):
        self.mock_enforce_limit.side_effect = RedisError("connection refused")
        with self.assertLogs("apps.medicine_rag.api.views", level="ERROR"):
            response = self._post({"answers": {"areas": ["headache"], "headache.feel": ["aching"]}})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.data,
            {"error": "Medicine recommendation service is temporarily unavailable."},
        )

    def test_lazy_initialization_reuses_retriever_and_generator_singletons(self):
        old_retriever, old_generator = rag_views._retriever, rag_views._generator
        rag_views._retriever = None
        rag_views._generator = None
        try:
            with (
                patch("src.retrieval.hybird.hybrid_retriever.HybridRetriever") as mock_ret_cls,
                patch("src.generation.generation.MedicineGenerator") as mock_gen_cls,
            ):
                r1 = rag_views.get_retriever()
                r2 = rag_views.get_retriever()
                g1 = rag_views.get_generator()
                g2 = rag_views.get_generator()

            self.assertIs(r1, r2)
            self.assertIs(g1, g2)
            mock_ret_cls.assert_called_once_with(use_reranker=True)
            mock_gen_cls.assert_called_once_with()
        finally:
            rag_views._retriever = old_retriever
            rag_views._generator = old_generator

    def test_openapi_schema_includes_endpoint_without_excluded_medicines(self):
        schema = SchemaGenerator().get_schema(request=None, public=True)
        self.assertIn(ENDPOINT, schema["paths"])
        post_op = schema["paths"][ENDPOINT]["post"]
        self.assertEqual(post_op["tags"], ["Advisor · Medicine recommendations"])
        self.assertIn("200", post_op["responses"])
        response_schema = schema["components"]["schemas"]["MedicineRecommendationResponse"]
        properties = set(response_schema["properties"].keys())
        self.assertEqual(properties, EXPECTED_RESPONSE_KEYS)
        self.assertNotIn("excluded_medicines", properties)
