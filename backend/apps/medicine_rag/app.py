"""Isolated Streamlit Manual Testing UI for the H.A.V.E. Medicine RAG pipeline."""

from __future__ import annotations

import json
import os
from typing import Any

import requests
import streamlit as st

DEFAULT_API_URL = os.getenv(
    "MEDICINE_RAG_API_URL",
    "http://127.0.0.1:8000/api/v1/advisor/medicine-recommendations/",
)
API_TIMEOUT_SECONDS = 90


# ---------------------------------------------------------------------------
# Source-of-Truth Questionnaire Definition (exact wording, order, and modes)
# ---------------------------------------------------------------------------

MAIN_SYMPTOM_QUESTION = "What is bothering you most? [Choose one]"

SYMPTOM_BRANCHES: list[dict[str, Any]] = [
    {
        "label": "Headache",
        "area_id": "headache",
        "feel_key": "headache.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Aching", "aching"),
            ("Throbbing", "throbbing"),
            ("Tight band / pressure around the head", "pressure"),
            ("Headache with fever", "headache_with_fever"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Sore throat",
        "area_id": "sore_throat",
        "feel_key": "throat.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Sore throat", "sore_throat"),
            ("Pain when swallowing", "pain_when_swallowing"),
            ("Sore throat with fever", "sore_throat_with_fever"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Muscle / joint aches",
        "area_id": "muscle_joint",
        "feel_key": "muscle.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Aching muscles", "aching_muscles"),
            ("Pain after activity / strain", "pain_after_activity"),
            ("Aching / stiff joints", "aching_stiff_joints"),
            ("Not sure", "not_sure"),
        ],
        "context_key": "muscle.context",
        "context_question": "Where or how is the pain? [Choose one]",
        "context_options": [
            ("Mainly in the lower back*", "lower_back"),
            ("Sore muscles after activity / strain", "exercise_strain"),
            ("A swollen joint that is not hot", "swollen_joint_not_hot"),
            ("A hot, swollen joint with fever → URGENT STOP", "hot_swollen_joint_with_fever"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Fever",
        "area_id": "fever",
        "feel_key": "fever.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Raised temperature measured with a thermometer", "measured_temperature"),
            ("Fever with body aches", "fever_body_aches"),
            ("Fever with cold symptoms", "fever_cold_symptoms"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Blocked nose",
        "area_id": "blocked_nose",
        "feel_key": "nose.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Blocked nose", "blocked_nose"),
            ("Stuffy nose during a cold", "stuffy_nose_during_cold"),
            ("Runny / blocked nose", "runny_blocked_nose"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Heartburn / acid reflux",
        "area_id": "heartburn",
        "feel_key": "heartburn.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Burning / heartburn", "burning_heartburn"),
            ("Burning with a sour taste", "burning_sour_taste"),
            ("Heartburn after meals / lying down", "after_meals_lying_down"),
            ("Not sure", "not_sure"),
        ],
        "context_key": "heartburn.context",
        "context_question": "How often does it happen? [Choose one]",
        "context_options": [
            ("Occasionally / after certain meals", "occasionally"),
            ("On most days", "most_days"),
            ("Often at night / when lying down", "often_at_night"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Allergy symptoms",
        "area_id": "allergy",
        "feel_key": "allergy.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Sneezing / itchy nose", "sneezing_itchy_nose"),
            ("Itchy, watery eyes", "itchy_watery_eyes"),
            ("Raised, itchy patches*", "raised_itchy_patches"),
            ("Not sure", "not_sure"),
        ],
    },
    {
        "label": "Dry skin",
        "area_id": "dry_skin",
        "feel_key": "skin.feel",
        "feel_question": "What does it feel like? [Select all that apply]",
        "feel_options": [
            ("Dry / flaky", "dry_flaky"),
            ("Rough, dry skin", "rough_dry_skin"),
            ("Mild irritation on dry, intact skin", "mild_irritation_dry_intact_skin"),
            ("Not sure", "not_sure"),
        ],
    },
]

BRANCH_BY_AREA_ID = {branch["area_id"]: branch for branch in SYMPTOM_BRANCHES}
BRANCH_BY_LABEL = {branch["label"]: branch for branch in SYMPTOM_BRANCHES}

DURATION_QUESTION = "How long has it been? [Choose one]"
DURATION_OPTIONS: list[tuple[str, str]] = [
    ("Started today", "today"),
    ("1–3 days", "days"),
    ("4 days or more", "4_days_or_more"),
    ("Not sure", "not_sure"),
]

SEVERITY_QUESTION = "How much is it bothering you? [Choose one]"
SEVERITY_OPTIONS: list[tuple[str, str]] = [
    ("Mild — can carry on", "mild"),
    ("Moderate — gets in the way", "moderate"),
    ("Severe — cannot carry on", "severe"),
    ("Not sure", "not_sure"),
]

AGE_QUESTION = "Who is this for? [Choose one]"
AGE_OPTIONS: list[tuple[str, str]] = [
    ("Child under 12", "child"),
    ("Teen 12–17", "teen"),
    ("Adult 18–64", "adult"),
    ("65 or older", "65_or_older"),
    ("Not sure", "not_sure"),
]

URGENT_QUESTION = "A quick check based on your answers"
URGENT_OPTIONS: list[tuple[str, str]] = [
    ("General warning cards", "warning"),
    ("None of these", "none"),
    ("Not sure", "not_sure"),
]

HISTORY_QUESTION = "Anything we should know? [Select all that apply]"
HISTORY_OPTIONS: list[tuple[str, str]] = [
    ("Medicine allergy / past reaction", "allergy"),
    ("An ongoing medical condition", "condition"),
    ("Taking medicine / tried a treatment", "treatment"),
    ("Pregnant / possibly pregnant", "pregnant"),
    ("Breastfeeding", "breastfeeding"),
    ("None of these", "none"),
    ("I'm not sure", "not_sure"),
]


# ---------------------------------------------------------------------------
# Pure Helper Functions (Payload Building, Safety Gating, Pipeline Tracing)
# ---------------------------------------------------------------------------


def default_selections() -> dict[str, Any]:
    """Return initial questionnaire selections aligned with adult default options."""
    return {
        "area_id": SYMPTOM_BRANCHES[0]["area_id"],
        "feel_values": [],
        "context_value": None,
        "duration": "days",
        "severity": "moderate",
        "age": "adult",
        "urgent": "none",
        "history": ["none"],
        "allergy_medicine_text": "",
        "conditions_text": "",
    }


def _parse_comma_values(raw_text: str) -> list[str]:
    return [part.strip() for part in raw_text.split(",") if part.strip()]


def build_payload(selections: dict[str, Any]) -> dict[str, Any]:
    """Construct the exact frontend JSON payload from user selections."""
    area_id = selections["area_id"]
    branch = BRANCH_BY_AREA_ID[area_id]

    answers: dict[str, Any] = {
        "areas": [area_id],
        branch["feel_key"]: list(selections.get("feel_values") or []),
    }

    if "context_key" in branch:
        context_value = selections.get("context_value")
        if context_value is None:
            context_value = branch["context_options"][0][1]
        answers[branch["context_key"]] = [context_value]

    answers["duration"] = [selections["duration"]]
    answers["severity"] = [selections["severity"]]
    answers["age"] = [selections["age"]]
    answers["urgent"] = [selections["urgent"]]

    history_values = list(selections.get("history") or ["none"])
    answers["history"] = history_values

    if "allergy" in history_values:
        allergy_items = _parse_comma_values(selections.get("allergy_medicine_text", ""))
        if allergy_items:
            answers["allergy.medicine"] = allergy_items

    if "condition" in history_values:
        condition_items = _parse_comma_values(selections.get("conditions_text", ""))
        if condition_items:
            answers["conditions"] = condition_items

    return {
        "answers": answers,
        "demo_consent": True,
    }


def _evaluate_urgent_reasons(
    *,
    area_id: str | None,
    context_value: str | None,
    severity: str | None,
    age: str | None,
    urgent: str | None,
    max_page: int = 3,
) -> list[str]:
    reasons: list[str] = []

    if (
        max_page >= 1
        and area_id == "muscle_joint"
        and context_value == "hot_swollen_joint_with_fever"
    ):
        reasons.append(
            "A hot, swollen joint with fever selected on Page 1 → URGENT STOP."
        )

    if max_page >= 2:
        if severity == "severe":
            reasons.append(
                "Severe — cannot carry on selected on Page 2 → URGENT STOP."
            )
        if age in {"child", "teen", "65_or_older"}:
            reasons.append(
                "Age under 18 or 65 or older selected on Page 2 → URGENT STOP (not sent to AI)."
            )

    if max_page >= 3 and urgent == "warning":
        reasons.append(
            "General warning cards selected in quick safety check on Page 3 → URGENT STOP."
        )

    return reasons


def check_page_urgent_stop(page: int, selections: dict[str, Any]) -> list[str]:
    """Evaluate immediate URGENT STOP conditions up through the given page."""
    return _evaluate_urgent_reasons(
        area_id=selections.get("area_id"),
        context_value=selections.get("context_value"),
        severity=selections.get("severity"),
        age=selections.get("age"),
        urgent=selections.get("urgent"),
        max_page=page,
    )


def check_urgent_stop(payload: dict[str, Any]) -> list[str]:
    """Evaluate frontend URGENT STOP conditions without calling retrieval or LLM."""
    answers = payload["answers"]
    areas = answers.get("areas") or []
    ctx_list = answers.get("muscle.context") or []
    sev_list = answers.get("severity") or []
    age_list = answers.get("age") or []
    urg_list = answers.get("urgent") or []
    return _evaluate_urgent_reasons(
        area_id=areas[0] if areas else None,
        context_value=ctx_list[0] if ctx_list else None,
        severity=sev_list[0] if sev_list else None,
        age=age_list[0] if age_list else None,
        urgent=urg_list[0] if urg_list else None,
        max_page=3,
    )


def summarize_answers_for_display(selections: dict[str, Any], payload: dict[str, Any]) -> list[dict[str, str]]:
    """Build human-readable Q&A summary rows for Step 1."""
    branch = BRANCH_BY_AREA_ID[selections["area_id"]]
    feel_label_map = {val: label for label, val in branch["feel_options"]}
    feel_labels = [
        feel_label_map.get(val, val) for val in (selections.get("feel_values") or [])
    ]

    rows: list[dict[str, str]] = [
        {"Question": MAIN_SYMPTOM_QUESTION, "Selected Answer(s)": branch["label"]},
        {
            "Question": branch["feel_question"],
            "Selected Answer(s)": ", ".join(feel_labels) if feel_labels else "(none)",
        },
    ]

    if "context_key" in branch:
        ctx_map = {val: label for label, val in branch["context_options"]}
        ctx_val = payload["answers"][branch["context_key"]][0]
        rows.append(
            {
                "Question": branch["context_question"],
                "Selected Answer(s)": ctx_map.get(ctx_val, ctx_val),
            }
        )

    dur_map = {val: label for label, val in DURATION_OPTIONS}
    sev_map = {val: label for label, val in SEVERITY_OPTIONS}
    age_map = {val: label for label, val in AGE_OPTIONS}
    urg_map = {val: label for label, val in URGENT_OPTIONS}
    hist_map = {val: label for label, val in HISTORY_OPTIONS}

    rows.extend(
        [
            {
                "Question": DURATION_QUESTION,
                "Selected Answer(s)": dur_map.get(selections["duration"], selections["duration"]),
            },
            {
                "Question": SEVERITY_QUESTION,
                "Selected Answer(s)": sev_map.get(selections["severity"], selections["severity"]),
            },
            {
                "Question": AGE_QUESTION,
                "Selected Answer(s)": age_map.get(selections["age"], selections["age"]),
            },
            {
                "Question": URGENT_QUESTION,
                "Selected Answer(s)": urg_map.get(selections["urgent"], selections["urgent"]),
            },
            {
                "Question": HISTORY_QUESTION,
                "Selected Answer(s)": ", ".join(
                    hist_map.get(val, val) for val in (selections.get("history") or [])
                ),
            },
        ]
    )

    answers = payload["answers"]
    if "allergy.medicine" in answers:
        rows.append(
            {
                "Question": "Medicine allergy details (allergy.medicine)",
                "Selected Answer(s)": ", ".join(answers["allergy.medicine"]),
            }
        )
    if "conditions" in answers:
        rows.append(
            {
                "Question": "Ongoing medical condition details (conditions)",
                "Selected Answer(s)": ", ".join(answers["conditions"]),
            }
        )

    return rows


def run_rag_pipeline(
    selections: dict[str, Any],
    api_url: str = DEFAULT_API_URL,
    timeout: int = API_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Run URGENT STOP check and, if safe, send answers to the Django Medicine RAG API."""
    payload = build_payload(selections)
    answer_summary = summarize_answers_for_display(selections, payload)
    urgent_reasons = check_urgent_stop(payload)
    base_result: dict[str, Any] = {
        "urgent_stop": bool(urgent_reasons),
        "urgent_reasons": urgent_reasons,
        "answer_summary": answer_summary,
        "payload": payload,
        "api_error": None,
        "generation_result": None,
    }

    if urgent_reasons:
        return base_result

    try:
        response = requests.post(
            api_url,
            json={"answers": payload["answers"]},
            timeout=timeout,
        )
    except requests.RequestException as exc:
        return {**base_result, "api_error": f"Could not reach the Medicine RAG API: {exc}"}

    if response.status_code != 200:
        detail = f"API request failed with status {response.status_code}."
        try:
            err_body = response.json()
            if isinstance(err_body, dict):
                detail = err_body.get("error") or err_body.get("detail") or detail
        except ValueError:
            pass
        return {**base_result, "api_error": detail}

    try:
        data = response.json()
    except ValueError:
        return {**base_result, "api_error": "Medicine RAG API returned an invalid JSON response."}

    if not isinstance(data, dict):
        return {**base_result, "api_error": "Medicine RAG API returned an unexpected JSON response."}

    return {**base_result, "generation_result": data}


# ---------------------------------------------------------------------------
# Streamlit Questionnaire & Step-by-Step Debugging UI
# ---------------------------------------------------------------------------


def _init_session_state() -> None:
    if "page" not in st.session_state:
        st.session_state.page = 1
    if "selections" not in st.session_state:
        st.session_state.selections = default_selections()
    if "last_run" not in st.session_state:
        st.session_state.last_run = None


def _reset_questionnaire() -> None:
    for key in list(st.session_state.keys()):
        if key.startswith("ui_"):
            del st.session_state[key]
    st.session_state.page = 1
    st.session_state.selections = default_selections()
    st.session_state.last_run = None


def _render_immediate_urgent_stop(urgent_reasons: list[str]) -> None:
    """Display immediate URGENT STOP banner and clear any prior pipeline run."""
    st.session_state.last_run = None
    st.error(
        "URGENT STOP — Immediate Stop Triggered\n\n"
        + "\n".join(f"- {reason}" for reason in urgent_reasons)
        + "\n\nAdvancing and submitting to the RAG pipeline are blocked. "
        "None of `format_frontend_input()`, `HybridRetriever`, `MedicineGenerator`, "
        "or Groq were called. Seek urgent medical/pharmacist advice, or change the "
        "selection / reset to test another scenario."
    )


def _render_page_1() -> bool:
    """Render Page 1: Symptoms. Returns True when required selection is valid."""
    st.header("Page 1: Symptoms")
    selections = st.session_state.selections

    main_labels = [branch["label"] for branch in SYMPTOM_BRANCHES]
    current_label = BRANCH_BY_AREA_ID[selections["area_id"]]["label"]
    selected_label = st.radio(
        MAIN_SYMPTOM_QUESTION,
        options=main_labels,
        index=main_labels.index(current_label),
        key="ui_main_symptom",
    )
    selected_branch = BRANCH_BY_LABEL[selected_label]

    if selected_branch["area_id"] != selections["area_id"]:
        for key in list(st.session_state.keys()):
            if key.startswith(("ui_feel_", "ui_ctx_")):
                del st.session_state[key]
        selections["area_id"] = selected_branch["area_id"]
        selections["feel_values"] = []
        selections["context_value"] = (
            selected_branch["context_options"][0][1]
            if "context_options" in selected_branch
            else None
        )
        st.session_state.last_run = None

    st.subheader(selected_branch["feel_question"])
    selected_feel_values: list[str] = []
    for opt_label, opt_value in selected_branch["feel_options"]:
        checkbox_key = f"ui_feel_{selected_branch['area_id']}_{opt_value}"
        default_checked = opt_value in selections.get("feel_values", [])
        if checkbox_key not in st.session_state:
            st.session_state[checkbox_key] = default_checked
        if st.checkbox(opt_label, key=checkbox_key):
            selected_feel_values.append(opt_value)
    selections["feel_values"] = selected_feel_values

    if "context_key" in selected_branch:
        ctx_labels = [opt_label for opt_label, _ in selected_branch["context_options"]]
        ctx_values = [opt_val for _, opt_val in selected_branch["context_options"]]
        current_ctx = selections.get("context_value")
        ctx_index = ctx_values.index(current_ctx) if current_ctx in ctx_values else 0
        chosen_ctx_label = st.radio(
            selected_branch["context_question"],
            options=ctx_labels,
            index=ctx_index,
            key=f"ui_ctx_{selected_branch['area_id']}",
        )
        selections["context_value"] = dict(selected_branch["context_options"])[chosen_ctx_label]
    else:
        selections["context_value"] = None

    urgent_reasons = check_page_urgent_stop(1, selections)
    if urgent_reasons:
        _render_immediate_urgent_stop(urgent_reasons)
        return False

    if not selected_feel_values:
        st.info("Select at least one option under 'What does it feel like?' to continue.")
        return False
    return True


def _render_page_2() -> bool:
    """Render Page 2: General Questions. Returns True when safe to continue."""
    st.header("Page 2: General Questions")
    selections = st.session_state.selections

    dur_labels = [label for label, _ in DURATION_OPTIONS]
    dur_values = [val for _, val in DURATION_OPTIONS]
    chosen_dur = st.radio(
        DURATION_QUESTION,
        options=dur_labels,
        index=dur_values.index(selections["duration"]),
        key="ui_duration",
    )
    selections["duration"] = dict(DURATION_OPTIONS)[chosen_dur]

    sev_labels = [label for label, _ in SEVERITY_OPTIONS]
    sev_values = [val for _, val in SEVERITY_OPTIONS]
    chosen_sev = st.radio(
        SEVERITY_QUESTION,
        options=sev_labels,
        index=sev_values.index(selections["severity"]),
        key="ui_severity",
    )
    selections["severity"] = dict(SEVERITY_OPTIONS)[chosen_sev]

    age_labels = [label for label, _ in AGE_OPTIONS]
    age_values = [val for _, val in AGE_OPTIONS]
    chosen_age = st.radio(
        AGE_QUESTION,
        options=age_labels,
        index=age_values.index(selections["age"]),
        key="ui_age",
    )
    selections["age"] = dict(AGE_OPTIONS)[chosen_age]

    urgent_reasons = check_page_urgent_stop(2, selections)
    if urgent_reasons:
        _render_immediate_urgent_stop(urgent_reasons)
        return False
    return True


def _render_page_3() -> bool:
    """Render Page 3: Safety Questions + Pre-Submission JSON Preview."""
    st.header("Page 3: Safety Questions")
    selections = st.session_state.selections

    urg_labels = [label for label, _ in URGENT_OPTIONS]
    urg_values = [val for _, val in URGENT_OPTIONS]
    chosen_urg = st.radio(
        URGENT_QUESTION,
        options=urg_labels,
        index=urg_values.index(selections["urgent"]),
        key="ui_urgent",
    )
    selections["urgent"] = dict(URGENT_OPTIONS)[chosen_urg]

    urgent_reasons = check_page_urgent_stop(3, selections)
    if urgent_reasons:
        _render_immediate_urgent_stop(urgent_reasons)
        return False

    st.subheader(HISTORY_QUESTION)
    selected_history: list[str] = []
    for opt_label, opt_value in HISTORY_OPTIONS:
        checkbox_key = f"ui_history_{opt_value}"
        if checkbox_key not in st.session_state:
            st.session_state[checkbox_key] = opt_value in selections.get("history", ["none"])
        if st.checkbox(opt_label, key=checkbox_key):
            selected_history.append(opt_value)
    selections["history"] = selected_history

    if "allergy" in selected_history:
        selections["allergy_medicine_text"] = st.text_input(
            "Medicine allergy / past reaction details (`allergy.medicine`, comma-separated)",
            value=selections.get("allergy_medicine_text", ""),
            placeholder="e.g., antibiotic",
            key="ui_allergy_medicine",
        )
    else:
        selections["allergy_medicine_text"] = ""

    if "condition" in selected_history:
        selections["conditions_text"] = st.text_input(
            "Ongoing medical condition details (`conditions`, comma-separated)",
            value=selections.get("conditions_text", ""),
            placeholder="e.g., diabetes",
            key="ui_conditions",
        )
    else:
        selections["conditions_text"] = ""

    if not selected_history:
        st.info("Select at least one option under 'Anything we should know?' to submit.")
        return False

    preview_payload = build_payload(selections)
    st.subheader("Pre-Submission JSON Payload Preview")
    st.json(preview_payload)
    return True


def _render_debug_results(run: dict[str, Any]) -> None:
    """Render questionnaire summary and API recommendation response."""
    st.divider()

    if run["urgent_stop"]:
        st.error(
            "URGENT STOP TRIGGERED — Pipeline halted before retrieval and LLM generation.\n\n"
            + "\n".join(f"- {reason}" for reason in run["urgent_reasons"])
        )

    st.subheader("Step 1 — Frontend Answers")
    st.table(run["answer_summary"])

    st.subheader("Step 2 — Generated JSON Payload")
    st.json(run["payload"])
    with st.expander("Raw JSON Payload", expanded=False):
        st.code(json.dumps(run["payload"], indent=2, ensure_ascii=False), language="json")

    if run["urgent_stop"]:
        st.warning("API request was NOT sent because an URGENT STOP condition was triggered.")
        return

    if run.get("api_error"):
        st.error(run["api_error"])
        return

    st.subheader("Recommendation Result (Django API)")
    gen = run["generation_result"] or {}
    st.markdown("### Actual Pipeline Output")

    status = gen.get("status", "error")
    query_mode = gen.get("query_mode", "N/A")
    symptom_category = gen.get("symptom_category", "N/A")
    status_line = (
        f"Final Status: `{status}` | Query Mode: `{query_mode}` | "
        f"Symptom Category: `{symptom_category}`"
    )
    if status == "error":
        st.error(status_line)
    elif status in ("matched", "fallback_category_match"):
        st.success(status_line)
    else:
        st.info(status_line)

    selected = gen.get("selected_medicines", [])
    st.markdown(f"**Selected Medicine(s) ({len(selected)}):**")
    if not selected:
        st.write("No medicines selected.")
    else:
        for med in selected:
            with st.container(border=True):
                st.markdown(
                    f"**{med.get('medicine_name')}** — "
                    f"Relevance: `{med.get('relevance_level', 'N/A')}`"
                )
                st.write(
                    f"Active ingredients: {med.get('active_ingredients') or 'N/A'} | "
                    f"Dosage form: {med.get('dosage_form') or 'N/A'}"
                )
                st.write(f"Reason: {med.get('reason', '')}")
                evidence = med.get("catalog_evidence") or []
                if evidence:
                    st.write("Catalog evidence:")
                    for item in evidence:
                        st.markdown(f"- {item}")

    st.markdown(f"**Summary:** {gen.get('summary', '')}")
    if gen.get("insufficient_info_note"):
        st.info(f"**Insufficient Info Note:** {gen['insufficient_info_note']}")
    st.caption(f"Disclaimer: {gen.get('disclaimer', '')}")

    with st.expander("Raw API JSON Response", expanded=False):
        st.json(gen)


def main() -> None:
    st.set_page_config(
        page_title="H.A.V.E. Medicine RAG — Manual Testing UI",
        layout="wide",
    )
    _init_session_state()

    st.title("H.A.V.E. Medicine RAG — Manual Testing UI")
    st.caption(
        "Isolated debugging interface reproducing the symptom questionnaire and inspecting every stage of the existing RAG pipeline."
    )

    with st.sidebar:
        st.markdown(f"**Current Step:** Page {st.session_state.page} of 3")
        st.progress(st.session_state.page / 3)
        st.markdown("1. Symptoms\n2. General Questions\n3. Safety Questions")
        if st.button("Reset Questionnaire", use_container_width=True):
            _reset_questionnaire()
            st.rerun()

    if st.session_state.page == 1:
        page1_valid = _render_page_1()
        if st.button("Next → Page 2: General Questions", type="primary", disabled=not page1_valid):
            st.session_state.page = 2
            st.rerun()

    elif st.session_state.page == 2:
        page2_valid = _render_page_2()
        col_back, col_next = st.columns(2)
        if col_back.button("← Back to Page 1"):
            st.session_state.page = 1
            st.rerun()
        if col_next.button("Next → Page 3: Safety Questions", type="primary", disabled=not page2_valid):
            st.session_state.page = 3
            st.rerun()

    elif st.session_state.page == 3:
        page3_valid = _render_page_3()
        col_back, col_submit = st.columns(2)
        if col_back.button("← Back to Page 2"):
            st.session_state.page = 2
            st.rerun()
        if col_submit.button("Run RAG Pipeline", type="primary", disabled=not page3_valid):
            with st.spinner("Running H.A.V.E. Medicine RAG pipeline..."):
                st.session_state.last_run = run_rag_pipeline(
                    dict(st.session_state.selections),
                )

    if st.session_state.last_run is not None:
        _render_debug_results(st.session_state.last_run)


if __name__ == "__main__":
    main()