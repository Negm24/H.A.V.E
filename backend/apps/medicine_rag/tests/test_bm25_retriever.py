import pytest
from src.retrieval.lexical.bm25_retriever import BM25Retriever


def test_bm25_retrieval():
    retriever = BM25Retriever()
    queries = [
        "I have a headache, what do you have for it?",
        "My stomach is burning.",
        "I feel bloated and have gas.",
        "I have a cold and a runny nose.",
        "I have stomach cramps.",
    ]

    for query in queries:
        results = retriever.retrieve(query, top_k=3)
        assert len(results) <= 3


def test_empty_query():
    retriever = BM25Retriever()
    with pytest.raises(ValueError):
        retriever.retrieve("")


def test_invalid_top_k():
    retriever = BM25Retriever()
    with pytest.raises(ValueError):
        retriever.retrieve("headache", top_k=0)
