from src.retrieval.dense.dense_retriever import DenseRetriever
from src.retrieval.lexical.bm25_retriever import BM25Retriever
from src.retrieval.hybird.reranker import CrossEncoderReranker

class HybridRetriever:
    def __init__(
        self,
        rrf_k=60,
        candidate_k=10,
        reranker=None,
        min_rerank_score=None,
        use_reranker=True,
        dense_retriever=None,
        bm25_retriever=None,
    ):
        self.dense_retriever = dense_retriever or DenseRetriever()
        self.bm25_retriever = bm25_retriever or BM25Retriever()

        self.reranker = (
            reranker or CrossEncoderReranker()
            if use_reranker
            else None
        )

        self.rrf_k = rrf_k
        self.candidate_k = candidate_k
        self.min_rerank_score = min_rerank_score

    def retrieve(self, query, top_k=5):
        if not isinstance(query, str) or not query.strip():
            raise ValueError("Query must be a non-empty string")

        if not isinstance(top_k, int) or isinstance(top_k, bool) or top_k < 1:
            raise ValueError("top_k must be a positive integer")

        if (
            not isinstance(self.candidate_k, int)
            or isinstance(self.candidate_k, bool)
            or self.candidate_k < 1
        ):
            raise ValueError("candidate_k must be a positive integer")

        dense_results = self.dense_retriever.retrieve(
            query, top_k=self.candidate_k
        )
        lexical_results = self.bm25_retriever.retrieve(
            query, top_k=self.candidate_k
        )

        fused_results = {}

        for rank, result in enumerate(dense_results, start=1):
            name = result["medicine_name"]

            fused_results[name] = {
                "medicine_name": name,
                "content": result["content"],
                "metadata": result["metadata"],
                "hybrid_score": 1 / (self.rrf_k + rank),
                "dense_rank": rank,
                "lexical_rank": None,
            }

        for rank, result in enumerate(lexical_results, start=1):
            name = result["medicine_name"]

            if name in fused_results:
                fused_results[name]["hybrid_score"] += (
                    1 / (self.rrf_k + rank)
                )
                fused_results[name]["lexical_rank"] = rank
            else:
                fused_results[name] = {
                    "medicine_name": name,
                    "content": result["content"],
                    "metadata": result["metadata"],
                    "hybrid_score": 1 / (self.rrf_k + rank),
                    "dense_rank": None,
                    "lexical_rank": rank,
                }

        ranked_results = sorted(
            fused_results.values(),
            key=lambda result: result["hybrid_score"],
            reverse=True,
        )

        if self.reranker:
            ranked_results = self.reranker.rerank(
                query, ranked_results
            )

            if self.min_rerank_score is not None:
                ranked_results = [
                    result for result in ranked_results
                    if result["rerank_score"] >= self.min_rerank_score
                ]

        return ranked_results[:top_k]