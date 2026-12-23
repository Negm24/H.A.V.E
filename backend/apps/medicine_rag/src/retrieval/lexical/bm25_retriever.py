import re
from rank_bm25 import BM25Okapi
from src.ingestion.chunk_medicines import chunk_medicines

class BM25Retriever:
    def __init__(self):
        self.chunks = chunk_medicines()

        self.documents = [
            self._prepare_document(chunk)
            for chunk in self.chunks
        ]

        self.tokenized_documents = [
            self._tokenize(document)
            for document in self.documents
        ]

        self.bm25 = BM25Okapi(self.tokenized_documents)

    def _tokenize(self, text):
        return re.findall(r"\b[a-z0-9]+\b", text.lower())

    def _prepare_document(self, chunk):
        metadata = chunk["metadata"]

        return " ".join([
            metadata.get("medicine_name", ""),
            metadata.get("active_ingredients", ""),
            metadata.get("strength", ""),
            metadata.get("dosage_form", ""),
            metadata.get("category", ""),
            metadata.get("search_keywords", ""),
            chunk["page_content"],
        ])

    def retrieve(self, query, top_k=3):

        if not isinstance(query, str) or not query.strip():
            raise ValueError("Query must be a non-empty string")

        if not isinstance(top_k, int) or isinstance(top_k, bool) or top_k < 1:
            raise ValueError("top_k must be a positive integer")

        tokenized_query = self._tokenize(query)

        if not tokenized_query:
            return []

        scores = self.bm25.get_scores(tokenized_query)

        ranked_indices = sorted(
            range(len(scores)),
            key=lambda i: scores[i],
            reverse=True,
        )

        results = []

        for index in ranked_indices[:top_k]:

            score = scores[index]

            if score <= 0:
                continue

            chunk = self.chunks[index]

            results.append({
                "medicine_name": chunk["metadata"]["medicine_name"],
                "content": chunk["page_content"],
                "metadata": chunk["metadata"],
                "bm25_score": round(float(score), 4),
            })

        return results