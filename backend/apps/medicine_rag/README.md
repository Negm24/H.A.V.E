# H.A.V.E. Medicine RAG Engine

An independent Retrieval-Augmented Generation (RAG) engine developed for the H.A.V.E. project.

## Project Overview

This project implements a medicine retrieval and recommendation-support pipeline over a structured knowledge base containing 25 medicine records.

It combines semantic search and lexical retrieval to identify relevant medicine records, then uses an LLM to select relevant candidates based on the user's reported symptoms.

The system uses:

- Dense Retrieval for semantic similarity.
- BM25 for lexical retrieval.
- Reciprocal Rank Fusion (RRF) for hybrid search.
- Cross-Encoder Reranking to improve candidate ranking.
- LLM-based generation to evaluate retrieved candidates and produce structured results.

The LLM is restricted to the retrieved candidates and cannot introduce medicines outside the provided results.

The project also includes a Streamlit interface for manually testing the complete pipeline.

It is developed independently and is intended for future integration with the main H.A.V.E. backend.

## Tech Stack

- Python
- Sentence Transformers
- all-MiniLM-L6-v2
- ChromaDB
- BM25 (rank-bm25)
- Reciprocal Rank Fusion (RRF)
- Cross-Encoder Reranking
- Groq API
- GPT-OSS-120B
- Streamlit
- Pytest

## System Pipeline

1. **Knowledge Base:** Structured medicine records stored in Markdown.
2. **Chunking:** Splits the knowledge base into medicine-level documents with metadata.
3. **Embeddings:** Generates dense vector representations using Sentence Transformers.
4. **Vector Storage:** Stores documents, embeddings, and metadata in ChromaDB.
5. **Dense Retrieval:** Retrieves semantically relevant medicine records.
6. **Lexical Retrieval:** Uses BM25 to retrieve records based on keyword relevance.
7. **Hybrid Retrieval:** Combines Dense and BM25 results using Reciprocal Rank Fusion.
8. **Reranking:** Uses a Cross-Encoder to improve the ranking of retrieved candidates.
9. **Candidate Selection:** Uses an LLM to evaluate retrieved candidates against the user's symptoms and select relevant medicines.
10. **Output Validation:** Validates the generated JSON response and ensures selected and excluded medicines correctly account for the retrieved candidates.

## Medicine Selection Behavior

- Selects relevant medicines from the retrieved candidates only.
- Returns up to three selected medicines.
- Does not automatically exclude a relevant medicine because another selected medicine has the same active ingredient or a similar therapeutic purpose.
- Supports returning fewer than three medicines when fewer candidates are relevant.
- Enriches selected results with available medicine metadata, including active ingredients and dosage forms.
- Includes a disclaimer in generated responses.

**Important:** LLM-generated results are informational and do not establish clinical suitability or guarantee that combining medicines is safe. They must not replace professional medical judgment.

## Project Structure

```text
HAVE-Medicine-RAG/
├── app.py
├── data/
│   ├── medicines/
│   └── evaluation/
├── src/
│   ├── ingestion/
│   ├── embeddings/
│   ├── vector_store/
│   ├── retrieval/
│   ├── generation/
│   └── evaluation/
├── tests/
├── .env
└── README.md
```

## Current Progress

- [x] Medicine knowledge base (25 medicines)
- [x] Data loading and chunking
- [x] Embeddings generation
- [x] ChromaDB vector storage
- [x] Ingestion pipeline
- [x] Dense semantic retrieval
- [x] BM25 lexical retrieval
- [x] Hybrid search using RRF
- [x] Cross-Encoder reranking
- [x] Retrieval evaluation
- [x] LLM-based medicine selection
- [x] Structured JSON output validation
- [x] Metadata enrichment
- [x] Streamlit testing interface
- [x] Unit tests for implemented components
- [ ] Dedicated API endpoint
- [ ] Main H.A.V.E. backend integration

## Installation

Clone the repository:

```bash
git clone <YOUR_REPOSITORY_URL>
cd HAVE-Medicine-RAG
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate it:

**Windows PowerShell:**

```powershell
.venv\Scripts\Activate.ps1
```

Install dependencies from the main `backend/` project (`backend/pyproject.toml` + `backend/uv.lock`):

```bash
cd backend
uv sync --locked
```

For the standalone Streamlit manual testing UI (`app.py`), also install `streamlit` and `requests` in your local environment.

## Environment Configuration

Create a `.env` file in the project root:

```env
GROQ_API_KEY=your_groq_api_key
LLM_MODEL=openai/gpt-oss-120b
```

The generation module uses these settings to communicate with the Groq API.

## Run Ingestion

```bash
python -m src.ingestion.ingest
```

This process:

1. Loads medicine records from Markdown.
2. Splits them into medicine-level chunks.
3. Generates embeddings using Sentence Transformers.
4. Stores documents, metadata, and embeddings in ChromaDB.

## Run the Streamlit Testing Interface

```bash
streamlit run app.py
```

The interface allows manual testing of the medicine retrieval and generation pipeline, including intermediate pipeline results and generated output.

## Run Tests

```bash
python -m pytest tests/ -v
```

## Run Retrieval Evaluation

```bash
python -m src.evaluation.evaluate_all
```

This evaluates the implemented retrieval approaches against the evaluation datasets.

## Run Generation Evaluation

```bash
python -m src.evaluation.evaluate_stage2
```

This evaluates the LLM-based medicine selection stage against the expected evaluation results.

## Important Notes

- The knowledge base currently contains 25 medicine records.
- ChromaDB data is generated locally and is not committed to Git.
- The system uses a hybrid retrieval pipeline with optional Cross-Encoder reranking.
- LLM generation uses the Groq API; the model is not hosted locally by this project.
- The LLM can only select from the candidates provided by the retrieval pipeline.
- The system is not an autonomous diagnostic or prescribing system.
- Retrieved medicines and generated selections do not establish clinical suitability or sale eligibility.
- Live stock, prices, contraindications, interactions, and final medicine eligibility remain the responsibility of the main H.A.V.E. backend.
- A dedicated API endpoint and integration with the main backend are planned for a future stage.