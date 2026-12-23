import json
import pytest

from src.generation.generation import DISCLAIMER, SYSTEM_PROMPT, MedicineGenerator


def _sample_candidates():
    return [
        {
            "medicine_name": "Panadol Advance 500 mg",
            "content": "Panadol Advance 500 mg\n- **Active ingredient(s):** Paracetamol\nPrimary Related Symptoms: Fever, general aching headache.",
            "metadata": {
                "medicine_name": "Panadol Advance 500 mg",
                "active_ingredients": "Paracetamol",
                "dosage_form": "Tablet",
            },
        },
        {
            "medicine_name": "Paragesic 500 mg",
            "content": "Paragesic 500 mg\n- **Active ingredient(s):** Paracetamol\nPrimary Related Symptoms: Fever.",
            "metadata": {
                "medicine_name": "Paragesic 500 mg",
                "active_ingredients": "Paracetamol",
                "dosage_form": "Tablet",
            },
        },
        {
            "medicine_name": "Panadol Migraine",
            "content": "Panadol Migraine\n- **Active ingredient(s):** Paracetamol, Aspirin, Caffeine\nPrimary Related Symptoms: Migraine, throbbing headache.",
            "metadata": {
                "medicine_name": "Panadol Migraine",
                "active_ingredients": "Paracetamol, Aspirin, Caffeine",
                "dosage_form": "Tablet",
            },
        },
    ]


def _sample_input():
    return {
        "answers": {
            "areas": ["headache"],
            "headache.feel": ["aching"],
            "duration": ["days"],
            "severity": ["moderate"],
            "age": ["adult"],
            "urgent": ["none"],
            "history": ["allergy", "condition"],
            "allergy.medicine": ["antibiotic"],
            "conditions": ["diabetes"],
            "medications": ["aspirin"],
            "pregnancy": ["no"],
            "breastfeeding": ["no"],
        },
        "demo_consent": True,
    }


def test_system_prompt_excludes_diversity_and_combination_review():
    for forbidden in (
        "FINAL MEDICINE DIVERSITY AND COMBINATION REVIEW",
        "Preserve All Distinct and Relevant Recommendations",
        "Duplicate active ingredients",
        "Therapeutic overlap",
        "Combination safety",
        "Return fewer medicines",
    ):
        assert forbidden not in SYSTEM_PROMPT

    for required in (
        "Never invent medicines",
        "Never diagnose or prescribe",
        "Every candidate must appear exactly once",
        "not_sure_fallback",
    ):
        assert required in SYSTEM_PROMPT


def test_generate_success_enriches_metadata_strips_safety_and_supports_trace(monkeypatch):
    captured = {}
    llm_payload = json.dumps(
        {
            "status": "matched",
            "selected_medicines": [
                {
                    "medicine_name": "Panadol Advance 500 mg",
                    "relevance_level": "high",
                    "reason": "Matches aching headache.",
                    "catalog_evidence": ["General aching headache."],
                }
            ],
            "excluded_medicines": [
                {"medicine_name": "Paragesic 500 mg", "reason": "Duplicate Paracetamol candidate."},
                {"medicine_name": "Panadol Migraine", "reason": "Migraine-specific."},
            ],
            "summary": "Selected one paracetamol tablet.",
            "insufficient_info_note": None,
        }
    )

    def fake_llm(system_prompt, user_prompt):
        captured["system_prompt"] = system_prompt
        captured["user_prompt"] = user_prompt
        return llm_payload

    monkeypatch.setattr("src.generation.generation.llm_generate", fake_llm)
    generator = MedicineGenerator()

    result = generator.generate(_sample_input(), _sample_candidates())
    assert isinstance(result, dict)
    assert result["status"] == "matched"
    assert result["query_mode"] == "specific"
    assert result["disclaimer"] == DISCLAIMER
    assert result["selected_medicines"][0]["active_ingredients"] == "Paracetamol"
    assert result["selected_medicines"][0]["dosage_form"] == "Tablet"

    sent = json.loads(captured["user_prompt"])
    assert set(sent["symptom_input"]) == {"areas", "headache.feel", "duration", "severity"}

    traced_result, trace = generator.generate(_sample_input(), _sample_candidates(), return_trace=True)
    assert traced_result["status"] == "matched"
    assert set(trace) == {
        "system_prompt",
        "user_prompt",
        "raw_response",
        "validation_passed",
        "validation_error",
    }
    assert trace["system_prompt"] == SYSTEM_PROMPT
    assert trace["raw_response"] == llm_payload
    assert trace["validation_passed"] is True
    assert trace["validation_error"] is None


def test_generate_empty_candidates_skips_llm(monkeypatch):
    def fail_llm(*_):
        raise AssertionError("llm_generate should not be called when candidates are empty")

    monkeypatch.setattr("src.generation.generation.llm_generate", fail_llm)
    generator = MedicineGenerator()

    result, trace = generator.generate(_sample_input(), [], return_trace=True)
    assert result == {
        "status": "no_match",
        "selected_medicines": [],
        "excluded_medicines": [],
        "summary": "No candidates retrieved.",
        "disclaimer": DISCLAIMER,
    }
    assert trace["validation_passed"] is True
    assert trace["user_prompt"] is None


def test_generate_invalid_json_returns_safe_error(monkeypatch):
    monkeypatch.setattr("src.generation.generation.llm_generate", lambda *_: "{not valid json")
    result, trace = MedicineGenerator().generate(_sample_input(), _sample_candidates(), return_trace=True)

    assert result["status"] == "error"
    assert result["selected_medicines"] == []
    assert [m["medicine_name"] for m in result["excluded_medicines"]] == [
        "Panadol Advance 500 mg",
        "Paragesic 500 mg",
        "Panadol Migraine",
    ]
    assert trace["raw_response"] == "{not valid json"
    assert trace["validation_passed"] is False
    assert trace["validation_error"]


@pytest.mark.parametrize(
    ("selected", "excluded"),
    [
        (["Fake Medicine 999 mg"], ["Panadol Advance 500 mg", "Paragesic 500 mg", "Panadol Migraine"]),
        (["Panadol Advance 500 mg", "Panadol Advance 500 mg"], ["Paragesic 500 mg", "Panadol Migraine"]),
        (["Panadol Advance 500 mg"], ["Panadol Advance 500 mg", "Paragesic 500 mg", "Panadol Migraine"]),
        (["Panadol Advance 500 mg"], ["Paragesic 500 mg"]),
    ],
)
def test_generate_candidate_partition_validation(monkeypatch, selected, excluded):
    bad_response = json.dumps(
        {
            "status": "matched",
            "selected_medicines": [
                {"medicine_name": name, "relevance_level": "high", "reason": "r", "catalog_evidence": []}
                for name in selected
            ],
            "excluded_medicines": [{"medicine_name": name, "reason": "r"} for name in excluded],
            "summary": "Bad partition.",
            "insufficient_info_note": None,
        }
    )
    monkeypatch.setattr("src.generation.generation.llm_generate", lambda *_: bad_response)

    result, trace = MedicineGenerator().generate(_sample_input(), _sample_candidates(), return_trace=True)
    assert result["status"] == "error"
    assert result["error"] == "Invalid candidate selection."
    assert result["selected_medicines"] == []
    assert trace["validation_passed"] is False


def test_generate_multiple_same_ingredient_and_no_match(monkeypatch):
    # Selecting multiple relevant candidates sharing an active ingredient is valid.
    multi_same_ingredient = json.dumps(
        {
            "status": "matched",
            "selected_medicines": [
                {
                    "medicine_name": "Panadol Advance 500 mg",
                    "relevance_level": "high",
                    "reason": "Matches fever.",
                    "catalog_evidence": ["Fever"],
                },
                {
                    "medicine_name": "Paragesic 500 mg",
                    "relevance_level": "high",
                    "reason": "Also matches fever.",
                    "catalog_evidence": ["Fever"],
                },
            ],
            "excluded_medicines": [
                {"medicine_name": "Panadol Migraine", "reason": "Migraine only."},
            ],
            "summary": "Selected all relevant fever candidates.",
            "insufficient_info_note": None,
        }
    )
    monkeypatch.setattr("src.generation.generation.llm_generate", lambda *_: multi_same_ingredient)
    res_multi = MedicineGenerator().generate(_sample_input(), _sample_candidates())
    assert res_multi["status"] == "matched"
    assert [m["medicine_name"] for m in res_multi["selected_medicines"]] == [
        "Panadol Advance 500 mg",
        "Paragesic 500 mg",
    ]

    # Zero selected candidates (all excluded) is also valid.
    zero_selected = json.dumps(
        {
            "status": "no_match",
            "selected_medicines": [],
            "excluded_medicines": [
                {"medicine_name": c["medicine_name"], "reason": "No match."}
                for c in _sample_candidates()
            ],
            "summary": "No matching medicine.",
            "insufficient_info_note": None,
        }
    )
    monkeypatch.setattr("src.generation.generation.llm_generate", lambda *_: zero_selected)
    res_zero = MedicineGenerator().generate(_sample_input(), _sample_candidates())
    assert res_zero["status"] == "no_match"
    assert res_zero["selected_medicines"] == []
    assert len(res_zero["excluded_medicines"]) == 3


def test_generate_api_failure_returns_error(monkeypatch):
    def failing_llm(*_):
        raise RuntimeError("Groq Rate Limit: 429")

    monkeypatch.setattr("src.generation.generation.llm_generate", failing_llm)
    result, trace = MedicineGenerator().generate(_sample_input(), _sample_candidates(), return_trace=True)

    assert result["status"] == "error"
    assert "429" in result["error"]
    assert len(result["excluded_medicines"]) == 3
    assert trace["validation_passed"] is False


def test_generate_not_sure_fallback_sets_category_fallback(monkeypatch):
    fallback_payload = json.dumps(
        {
            "status": "fallback_category_match",
            "selected_medicines": [
                {
                    "medicine_name": "Panadol Advance 500 mg",
                    "relevance_level": "high",
                    "reason": "Headache category entry.",
                    "catalog_evidence": ["General aching headache."],
                }
            ],
            "excluded_medicines": [
                {"medicine_name": "Paragesic 500 mg", "reason": "Fever only."},
                {"medicine_name": "Panadol Migraine", "reason": "Redundant Paracetamol combination."},
            ],
            "summary": "Category fallback match.",
            "insufficient_info_note": "No specific details provided.",
        }
    )
    monkeypatch.setattr("src.generation.generation.llm_generate", lambda *_: fallback_payload)

    result = MedicineGenerator().generate(
        {"answers": {"areas": ["headache"], "headache.feel": ["not_sure"]}},
        _sample_candidates(),
        query_mode="not_sure_fallback",
    )
    assert result["query_mode"] == "not_sure_fallback"
    assert result["selected_medicines"][0]["relevance_level"] == "category_fallback"


def test_generate_preserves_allergy_feel_while_stripping_allergy_medicine(monkeypatch):
    captured = {}
    llm_payload = json.dumps(
        {
            "status": "matched",
            "selected_medicines": [
                {
                    "medicine_name": "Panadol Advance 500 mg",
                    "relevance_level": "high",
                    "reason": "Matched.",
                    "catalog_evidence": ["Evidence."],
                }
            ],
            "excluded_medicines": [
                {"medicine_name": "Paragesic 500 mg", "reason": "No match."},
                {"medicine_name": "Panadol Migraine", "reason": "No match."},
            ],
            "summary": "Selected one medicine.",
            "insufficient_info_note": None,
        }
    )

    def fake_llm(system_prompt, user_prompt):
        captured["user_prompt"] = user_prompt
        return llm_payload

    monkeypatch.setattr("src.generation.generation.llm_generate", fake_llm)

    symptom_input = {
        "answers": {
            "areas": ["allergy"],
            "allergy.feel": ["sneezing_itchy_nose"],
            "duration": ["days"],
            "severity": ["moderate"],
            "age": ["adult"],
            "urgent": ["none"],
            "history": ["allergy", "condition"],
            "allergy.medicine": ["penicillin"],
            "conditions": ["asthma"],
        }
    }
    MedicineGenerator().generate(symptom_input, _sample_candidates())

    sent = json.loads(captured["user_prompt"])
    assert sent["symptom_input"] == {
        "areas": ["allergy"],
        "allergy.feel": ["sneezing_itchy_nose"],
        "duration": ["days"],
        "severity": ["moderate"],
    }
