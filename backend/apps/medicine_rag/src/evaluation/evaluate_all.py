import json
from pathlib import Path

from src.generation.generation import SAFETY_FIELDS, SAFETY_PREFIXES
from src.retrieval.dense.dense_retriever import DenseRetriever
from src.retrieval.hybird.hybrid_retriever import HybridRetriever
from src.retrieval.lexical.bm25_retriever import BM25Retriever

BASE_DIR = Path(__file__).resolve().parents[2]
EVALUATION_DIR = BASE_DIR / "data" / "evaluation"

TOP_K = 3
SHOW_ERROR_ANALYSIS = True
SHOW_RETRIEVAL_SCORES = True
METADATA_FIELDS = {"areas", "duration", "severity", "age", "urgent", "history"}


def load_json(filename):
    with open(EVALUATION_DIR / filename, encoding="utf-8") as file:
        return json.load(file)


def _is_safety_field(key):
    lowered = key.lower()
    if lowered == "allergy.feel":
        return False
    return lowered in SAFETY_FIELDS or lowered.startswith(SAFETY_PREFIXES)


def is_not_sure_fallback(payload):
    """Return True when symptom detail fields exist and every detail value is 'not_sure'."""
    answers = payload["answers"]
    detail_keys = [
        key
        for key in answers
        if key not in METADATA_FIELDS and not _is_safety_field(key)
    ]
    if not detail_keys:
        return False

    detail_values = []
    for key in detail_keys:
        value = answers[key]
        values = value if isinstance(value, list) else [value]
        detail_values.extend(str(item).strip().lower() for item in values)

    return bool(detail_values) and all(item == "not_sure" for item in detail_values)


def format_frontend_input(payload):
    """Convert frontend questionnaire answers into a retrieval query string."""
    answers = payload["answers"]

    if is_not_sure_fallback(payload):
        areas = answers.get("areas", [])
        area_values = areas if isinstance(areas, list) else [areas]
        readable_areas = ", ".join(str(item).replace("_", " ") for item in area_values)
        return f"symptom category: {readable_areas}"

    parts = []

    for key, value in answers.items():
        if _is_safety_field(key):
            continue

        values = value if isinstance(value, list) else [value]
        filtered_values = [
            item for item in values if str(item).strip().lower() != "not_sure"
        ]
        if not filtered_values:
            continue

        readable_values = ", ".join(
            str(item).replace("_", " ") for item in filtered_values
        )
        parts.append(f"{key.replace('.', ' ')}: {readable_values}")

    return ". ".join(parts)


def _retrieve(retriever, query):
    results = retriever.retrieve(query, top_k=TOP_K)
    retrieved = [item["medicine_name"] for item in results]
    scores = [
        {"medicine": item["medicine_name"], "score": item.get("rerank_score")}
        for item in results
    ]
    return retrieved, scores


def _mrr(retrieved, expected_set):
    return next(
        (1 / rank for rank, med in enumerate(retrieved, 1) if med in expected_set),
        0.0,
    )


def _mean_metrics(records, keys):
    if not records:
        return tuple(0.0 for _ in keys)
    return tuple(sum(r[k] for r in records) / len(records) for k in keys)


def evaluate_group(retriever, cases):
    records = []
    for case in cases:
        expected = case["expected_medicines"]
        if not expected:
            continue

        query = format_frontend_input(case["input"])
        retrieved, scores = _retrieve(retriever, query)
        expected_set, retrieved_set = set(expected), set(retrieved)
        relevant = len(expected_set & retrieved_set)

        records.append({
            "case": case,
            "query": query,
            "expected": expected,
            "precision": relevant / TOP_K,
            "recall": relevant / len(expected),
            "reciprocal_rank": _mrr(retrieved, expected_set),
            "retrieved": retrieved,
            "retrieved_scores": scores,
            "missing": sorted(expected_set - retrieved_set),
            "unexpected": sorted(retrieved_set - expected_set),
        })

    return _mean_metrics(records, ("precision", "recall", "reciprocal_rank")), records


def evaluate_not_sure_group(retriever, cases):
    records = []
    for case in cases:
        expected = case["expected_medicines"]
        if not expected or not is_not_sure_fallback(case["input"]):
            continue

        query = format_frontend_input(case["input"])
        retrieved, scores = _retrieve(retriever, query)
        expected_set, retrieved_set = set(expected), set(retrieved)
        relevant = len(expected_set & retrieved_set)
        target_k = min(len(expected_set), TOP_K)

        records.append({
            "case": case,
            "query": query,
            "expected": expected,
            "category_hit": float(relevant > 0),
            "category_precision": relevant / TOP_K,
            "category_recall": relevant / target_k if target_k else 0.0,
            "reciprocal_rank": _mrr(retrieved, expected_set),
            "retrieved": retrieved,
            "retrieved_scores": scores,
            "matched": sorted(expected_set & retrieved_set),
            "unexpected": sorted(retrieved_set - expected_set),
            "target_k": target_k,
        })

    metrics = ("category_hit", "category_precision", "category_recall", "reciprocal_rank")
    return _mean_metrics(records, metrics), records


def evaluate_no_match_group(retriever, cases):
    records = []
    for case in cases:
        if case["expected_medicines"]:
            continue

        query = format_frontend_input(case["input"])
        retrieved, scores = _retrieve(retriever, query)
        records.append({
            "case": case,
            "query": query,
            "expected": [],
            "no_match_accuracy": float(len(retrieved) == 0),
            "false_positive_rate": float(len(retrieved) > 0),
            "false_positive_count": len(retrieved),
            "retrieved": retrieved,
            "retrieved_scores": scores,
            "unexpected": sorted(set(retrieved)),
        })

    metrics = ("no_match_accuracy", "false_positive_rate", "false_positive_count")
    return _mean_metrics(records, metrics), records


def _print_error_analysis(heading, retrievers, results, has_issue_fn, detail_fn):
    if not SHOW_ERROR_ANALYSIS or not results:
        return

    print(f"\n{'=' * 78}\n{heading}\n{'=' * 78}")
    case_count = len(next(iter(results.values())))
    error_count = 0

    for idx in range(case_count):
        per_retriever = {name: cases[idx] for name, cases in results.items()}
        if not any(has_issue_fn(rec) for rec in per_retriever.values()):
            continue

        error_count += 1
        first = next(iter(per_retriever.values()))
        print(f"\nCase: {first['case']['id']}\nQuery: {first['query']}\nExpected: {first['expected']}")

        for name, _ in retrievers:
            rec = per_retriever[name]
            print(f"\n  {name}\n  Retrieved: {rec['retrieved']}")
            if SHOW_RETRIEVAL_SCORES:
                print(f"  Scores: {rec['retrieved_scores']}")
            for label, val in detail_fn(rec):
                print(f"  {label}: {val}")

    if not error_count:
        print("No errors found.")
    print(f"\nCases with errors: {error_count}/{case_count} evaluated cases")


def _print_section(title, columns, retrievers, eval_fn, cases, has_issue_fn, detail_fn):
    print(f"\n{'=' * 78}\n{title}\n{'=' * 78}")
    header = f"{'Retriever':<28}" + "".join(f"{col:<16}" for col in columns)
    print(f"{header}\n{'-' * 78}")

    results = {}
    for name, retriever in retrievers:
        averages, records = eval_fn(retriever, cases)
        row = f"{name:<28}" + "".join(f"{val:<16.4f}" for val in averages)
        print(row)
        results[name] = records

    _print_error_analysis(f"ERROR ANALYSIS - {title}", retrievers, results, has_issue_fn, detail_fn)


def evaluate_all():
    cases = load_json("expected_medicines.json")["tests"]

    not_sure_cases = [
        c for c in cases if c["expected_medicines"] and is_not_sure_fallback(c["input"])
    ]
    positive_cases = [
        c for c in cases if c["expected_medicines"] and not is_not_sure_fallback(c["input"])
    ]
    no_match_cases = [c for c in cases if not c["expected_medicines"]]
    multi_select_count = sum(
        any(isinstance(v, list) and len(v) > 1 for v in c["input"]["answers"].values())
        for c in cases
    )

    dense = DenseRetriever()
    bm25 = BM25Retriever()
    retrievers = [
        ("Dense", dense),
        ("BM25", bm25),
        ("Hybrid (RRF)", HybridRetriever(dense_retriever=dense, bm25_retriever=bm25, use_reranker=False)),
        ("Hybrid (RRF + Reranker)", HybridRetriever(dense_retriever=dense, bm25_retriever=bm25, use_reranker=True)),
    ]

    print(
        f"\nMEDICINE RAG EVALUATION\n"
        f"Total test cases: {len(cases)}\n"
        f"Positive (specific) test cases: {len(positive_cases)}\n"
        f"Not Sure fallback test cases: {len(not_sure_cases)}\n"
        f"True No-Match test cases: {len(no_match_cases)}\n"
        f"Multi-select test cases: {multi_select_count}\n"
        f"Top K: {TOP_K}"
    )

    _print_section(
        "POSITIVE CASES EVALUATION (FRONTEND STRUCTURED INPUT)",
        ("Precision@3", "Recall@3", "MRR"),
        retrievers,
        evaluate_group,
        positive_cases,
        lambda r: bool(r["missing"] or r["unexpected"]),
        lambda r: [("Missing", r["missing"]), ("Unexpected", r["unexpected"])],
    )
    _print_section(
        "NOT SURE FALLBACK EVALUATION (CATEGORY-LEVEL RELEVANCE)",
        ("Cat Hit@3", "Cat Prec@3", "Cat Recall@3", "MRR"),
        retrievers,
        evaluate_not_sure_group,
        not_sure_cases,
        lambda r: bool(r["unexpected"] or len(r["matched"]) < r["target_k"]),
        lambda r: [("Matched", r["matched"]), ("Out-of-Category", r["unexpected"])],
    )
    _print_section(
        "NO-MATCH CASES EVALUATION (TRUE NO-MATCH ONLY)",
        ("No-Match Acc", "False Pos Rate", "Avg FP@3"),
        retrievers,
        evaluate_no_match_group,
        no_match_cases,
        lambda r: bool(r["unexpected"]),
        lambda r: [("Unexpected", r["unexpected"])],
    )


if __name__ == "__main__":
    evaluate_all()
