import argparse
import time

from src.evaluation.evaluate_all import (
    TOP_K,
    format_frontend_input,
    is_not_sure_fallback,
    load_json,
)
from src.generation.config import GROQ_API_KEY, GROQ_MODEL
from src.generation.generation import MedicineGenerator
from src.retrieval.hybird.hybrid_retriever import HybridRetriever


DATA_PATH = "expected_medicines.json"


def main():
    parser = argparse.ArgumentParser(description="Run Stage 2 Groq evaluation.")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--delay", type=float, default=1.0)
    args = parser.parse_args()

    if not GROQ_API_KEY:
        print("GROQ_API_KEY is missing from .env")
        return

    print("Provider: Groq")
    print(f"Model: {GROQ_MODEL}")

    cases = load_json(DATA_PATH)["tests"]
    if args.limit:
        cases = cases[:args.limit]

    retriever = HybridRetriever(use_reranker=True)
    generator = MedicineGenerator()

    stats = {
        "total": 0,
        "matched": 0,
        "fallback_category_match": 0,
        "no_match": 0,
        "insufficient_information": 0,
        "error": 0,
        "selected": 0,
        "expected_hits": 0,
    }

    for index, case in enumerate(cases, 1):
        case_id = case.get("id", index)
        frontend_input = case["input"]
        query_mode = (
            "not_sure_fallback"
            if is_not_sure_fallback(frontend_input)
            else "specific"
        )

        print(f"\n[{index}/{len(cases)}] Case: {case_id}")
        stats["total"] += 1

        try:
            query = format_frontend_input(frontend_input)
            candidates = retriever.retrieve(query, top_k=TOP_K)
            response = generator.generate(
                symptom_input=frontend_input,
                retrieved_candidates=candidates,
                query_mode=query_mode,
            )

            status = response.get("status", "error")
            selected = response.get("selected_medicines", [])
            selected_names = {m["medicine_name"] for m in selected}
            expected_names = set(case.get("expected_medicines", []))
            hits = selected_names & expected_names

            stats["selected"] += len(selected)
            stats["expected_hits"] += len(hits)
            stats[status if status in stats else "error"] += 1

            if status == "error":
                print("Error:", response.get("error", "Unknown error"))

            print("Mode:", query_mode)
            print("Status:", status)
            print("Selected:", sorted(selected_names))
            print("Expected:", sorted(expected_names))
            print("Correct selections:", sorted(hits))

        except Exception as error:
            stats["error"] += 1
            print("Case failed:", error)

        if index < len(cases):
            time.sleep(args.delay)

    print("\n" + "=" * 40)
    print("STAGE 2 EVALUATION")
    print("=" * 40)
    print("Total cases:", stats["total"])
    print("Matched:", stats["matched"])
    print("Fallback:", stats["fallback_category_match"])
    print("No match:", stats["no_match"])
    print("Insufficient information:", stats["insufficient_information"])
    print("Errors:", stats["error"])
    print("Total selected medicines:", stats["selected"])
    print("Correct expected selections:", stats["expected_hits"])


if __name__ == "__main__":
    main()
