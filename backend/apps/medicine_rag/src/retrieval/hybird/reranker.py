from sentence_transformers import CrossEncoder

class CrossEncoderReranker:
    def __init__(
        self,
        model_name="cross-encoder/ms-marco-MiniLM-L-6-v2",
    ):
        self.model = CrossEncoder(model_name)

    def rerank(self, query, documents):
        if not documents:
            return []

        pairs = [
            (
                query,
                f"{document['medicine_name']}\n{document['content']}"
            )
            for document in documents
        ]

        scores = self.model.predict(
            pairs,
            show_progress_bar=False,
        )

        reranked_results = []

        for document, score in zip(documents, scores):
            result = document.copy()
            result["rerank_score"] = round(float(score), 6)
            reranked_results.append(result)

        reranked_results.sort(
            key=lambda result: result["rerank_score"],
            reverse=True,
        )

        return reranked_results