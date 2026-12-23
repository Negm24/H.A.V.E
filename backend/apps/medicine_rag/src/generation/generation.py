import json
from src.generation.config import generate as llm_generate

SYSTEM_PROMPT = """
You are the H.A.V.E. medicine candidate selector.

Your task is to select relevant medicines from the provided candidates only.

Rules:
1. Never invent medicines.
2. Use only the provided medicine content.
3. Never diagnose or prescribe.
4. Select zero to three medicines.
5. Every candidate must appear exactly once in selected or excluded.
6. Do not select based on keyword similarity alone.
7. Respect all catalog exclusions.
8. Select all relevant candidates (up to 3); do not exclude a relevant candidate because another selected candidate has the same active ingredient or a similar therapeutic purpose.

For specific mode:
Select only medicines matching the specific symptoms.
If none match, return no_match.

For not_sure_fallback mode:
Select medicines relevant to the main symptom category.
Use relevance_level = category_fallback.
If none match, return insufficient_information.

Return JSON only:

{
  "status": "matched",
  "selected_medicines": [
    {
      "medicine_name": "Exact candidate name",
      "relevance_level": "high",
      "reason": "Short explanation",
      "catalog_evidence": ["Evidence"]
    }
  ],
  "excluded_medicines": [
    {
      "medicine_name": "Exact candidate name",
      "reason": "Reason"
    }
  ],
  "summary": "Short summary",
  "insufficient_info_note": null
}
"""

DISCLAIMER = "Informational catalog retrieval only. Not a diagnosis or prescription."

SAFETY_FIELDS = {
    "urgent",
    "history",
    "conditions",
    "medications",
    "pregnancy",
    "breastfeeding",
    "age",
    "allergies",
}
SAFETY_PREFIXES = ("allergy", "condition", "history")


class MedicineGenerator:

    def generate(self, symptom_input, retrieved_candidates, query_mode="specific", return_trace=False):

        candidates = retrieved_candidates

        trace = {
            "system_prompt": SYSTEM_PROMPT,
            "user_prompt": None,
            "raw_response": None,
            "validation_passed": False,
            "validation_error": None
        }

        if not candidates:
            result = {
                "status": "no_match",
                "selected_medicines": [],
                "excluded_medicines": [],
                "summary": "No candidates retrieved.",
                "disclaimer": DISCLAIMER
            }
            trace["validation_passed"] = True
            return (result, trace) if return_trace else result

        answers = (
            symptom_input.get("answers", symptom_input)
            if isinstance(symptom_input, dict)
            else {}
        )

        safe_answers = {
            key: value
            for key, value in answers.items()
            if key.lower() == "allergy.feel"
            or (
                key.lower() not in SAFETY_FIELDS
                and not key.lower().startswith(SAFETY_PREFIXES)
            )
        } if isinstance(answers, dict) else {}

        areas = answers.get("areas", []) if isinstance(answers, dict) else []

        if not isinstance(areas, list):
            areas = [areas]

        category = ", ".join(map(str, areas)) or "unknown"

        prompt = {
            "symptom_input": safe_answers,
            "symptom_category": category,
            "query_mode": query_mode,
            "candidates": [
                {
                    "medicine_name": c["medicine_name"],
                    "content": c.get("content", ""),
                    "metadata": c.get("metadata", {})
                }
                for c in candidates
            ]
        }

        user_prompt = json.dumps(prompt, ensure_ascii=False)
        trace["user_prompt"] = user_prompt

        try:
            raw = llm_generate(SYSTEM_PROMPT, user_prompt)
            trace["raw_response"] = raw

            result = json.loads(raw)

            selected = result.get("selected_medicines", [])
            excluded = result.get("excluded_medicines", [])

            candidate_names = [c["medicine_name"] for c in candidates]
            selected_names = [m["medicine_name"] for m in selected]
            excluded_names = [m["medicine_name"] for m in excluded]

            if (
                len(selected_names) != len(set(selected_names))
                or len(excluded_names) != len(set(excluded_names))
                or set(selected_names) & set(excluded_names)
                or set(selected_names + excluded_names) != set(candidate_names)
            ):
                raise ValueError("Invalid candidate selection.")

            lookup = {c["medicine_name"]: c for c in candidates}

            for medicine in selected:
                metadata = lookup[medicine["medicine_name"]].get("metadata", {})

                medicine["active_ingredients"] = metadata.get("active_ingredients", "")
                medicine["dosage_form"] = metadata.get("dosage_form", "")

                if query_mode == "not_sure_fallback":
                    medicine["relevance_level"] = "category_fallback"

            result["query_mode"] = query_mode
            result["symptom_category"] = category
            result["disclaimer"] = DISCLAIMER

            trace["validation_passed"] = True
            return (result, trace) if return_trace else result

        except Exception as error:
            trace["validation_error"] = str(error)

            result = {
                "status": "error",
                "query_mode": query_mode,
                "symptom_category": category,
                "selected_medicines": [],
                "excluded_medicines": [
                    {
                        "medicine_name": c["medicine_name"],
                        "reason": "Selection failed."
                    }
                    for c in candidates
                ],
                "summary": "Generation failed.",
                "error": str(error),
                "disclaimer": DISCLAIMER
            }

            return (result, trace) if return_trace else result