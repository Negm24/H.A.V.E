import pytest

from src.evaluation.evaluate_all import (
    evaluate_no_match_group,
    evaluate_not_sure_group,
    format_frontend_input,
    is_not_sure_fallback,
    load_json,
)
from src.ingestion.chunk_medicines import chunk_medicines
from src.retrieval.hybird.hybrid_retriever import HybridRetriever


EXPECTED_AREAS = {
    "headache",
    "sore_throat",
    "muscle_joint",
    "fever",
    "blocked_nose",
    "heartburn",
    "allergy",
    "dry_skin",
}


def test_not_sure_cases_cover_all_eight_categories():
    cases = load_json("expected_medicines.json")["tests"]
    catalog_names = {c["metadata"]["medicine_name"] for c in chunk_medicines()}

    not_sure_cases = [
        case for case in cases
        if is_not_sure_fallback(case["input"])
    ]

    assert len(not_sure_cases) == 8
    assert {case["input"]["answers"]["areas"][0] for case in not_sure_cases} == EXPECTED_AREAS

    for case in not_sure_cases:
        assert case["expected_medicines"], f"{case['id']} must have category-level expected medicines"
        assert set(case["expected_medicines"]) <= catalog_names


def test_not_sure_is_separate_from_true_no_match():
    cases = load_json("expected_medicines.json")["tests"]

    no_match_cases = [case for case in cases if not case["expected_medicines"]]
    assert [case["id"] for case in no_match_cases] == ["headache_pressure"]
    assert not is_not_sure_fallback(no_match_cases[0]["input"])


def test_format_frontend_input_not_sure_fallback_and_partial():
    pure_not_sure = {
        "answers": {
            "areas": ["muscle_joint"],
            "muscle.feel": ["not_sure"],
            "muscle.context": ["not_sure"],
            "duration": ["days"],
            "severity": ["moderate"],
            "age": ["adult"],
            "urgent": ["none"],
            "history": ["none"],
        }
    }
    assert format_frontend_input(pure_not_sure) == "symptom category: muscle joint"

    partial_not_sure = {
        "answers": {
            "areas": ["heartburn"],
            "heartburn.feel": ["burning_sour_taste"],
            "heartburn.context": ["not_sure"],
            "duration": ["days"],
            "severity": ["moderate"],
            "age": ["adult"],
            "urgent": ["none"],
            "history": ["none"],
        }
    }
    assert not is_not_sure_fallback(partial_not_sure)
    assert format_frontend_input(partial_not_sure) == (
        "areas: heartburn. heartburn feel: burning sour taste. "
        "duration: days. severity: moderate"
    )


def test_safety_fields_excluded_from_retrieval_and_not_sure_fallback():
    specific_with_safety = {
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
            "allergies": ["penicillin"],
        }
    }
    assert format_frontend_input(specific_with_safety) == (
        "areas: headache. headache feel: aching. duration: days. severity: moderate"
    )

    not_sure_with_safety = {
        "answers": {
            "areas": ["headache"],
            "headache.feel": ["not_sure"],
            "duration": ["days"],
            "severity": ["moderate"],
            "age": ["adult"],
            "urgent": ["none"],
            "history": ["allergy", "condition"],
            "allergy.medicine": ["antibiotic"],
            "conditions": ["diabetes"],
        }
    }
    assert is_not_sure_fallback(not_sure_with_safety)
    assert format_frontend_input(not_sure_with_safety) == "symptom category: headache"

    allergy_symptom_with_safety = {
        "answers": {
            "areas": ["allergy"],
            "allergy.feel": ["sneezing_itchy_nose"],
            "allergy.medicine": ["penicillin"],
        }
    }
    assert format_frontend_input(allergy_symptom_with_safety) == (
        "areas: allergy. allergy feel: sneezing itchy nose"
    )


def test_not_sure_fallback_retrieves_category_medicines():
    cases = load_json("expected_medicines.json")["tests"]
    not_sure_cases = [
        case for case in cases
        if case["expected_medicines"] and is_not_sure_fallback(case["input"])
    ]

    retriever = HybridRetriever(use_reranker=True)
    (hit_rate, cat_prec, cat_recall, mrr), records = evaluate_not_sure_group(
        retriever,
        not_sure_cases,
    )

    assert len(records) == 8
    assert hit_rate == 1.0
    assert cat_recall == 1.0
    assert mrr == 1.0
    assert cat_prec > 0.75

    for record in records:
        assert record["matched"], f"No category match for {record['case']['id']}"


def test_no_match_group_excludes_not_sure_cases():
    cases = load_json("expected_medicines.json")["tests"]
    retriever = HybridRetriever(use_reranker=False)

    _, records = evaluate_no_match_group(retriever, cases)
    assert [record["case"]["id"] for record in records] == ["headache_pressure"]
