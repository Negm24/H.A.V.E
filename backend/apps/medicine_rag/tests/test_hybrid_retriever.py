import pytest
from src.retrieval.hybird.hybrid_retriever import HybridRetriever


@pytest.fixture(scope="module")
def retriever():
    return HybridRetriever(candidate_k=10)


def test_hybrid_retrieval(retriever):
    queries = [
        "I have a headache, what do you have for it?",
        "My stomach is burning.",
        "I feel bloated and have gas.",
        "I have a cold and a runny nose.",
        "I have stomach cramps.",
    ]

    for query in queries:
        results = retriever.retrieve(query, top_k=5)
        assert len(results) <= 5
        names = [result["medicine_name"] for result in results]
        assert len(names) == len(set(names))
        scores = [result["rerank_score"] for result in results]
        assert scores == sorted(scores, reverse=True)


def test_empty_query(retriever):
    with pytest.raises(ValueError):
        retriever.retrieve("")


def test_invalid_top_k(retriever):
    with pytest.raises(ValueError):
        retriever.retrieve("headache", top_k=0)
