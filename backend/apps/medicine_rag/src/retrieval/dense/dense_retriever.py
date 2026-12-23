from src.embeddings.generate_embeddings import EmbeddingGenerator
from src.vector_store.chroma_store import ChromaStore

class DenseRetriever:
    def __init__(self):
        self.embedding_generator = EmbeddingGenerator()
        self.store = ChromaStore()

    def retrieve(self, query, top_k=3):

        if not isinstance(query, str) or not query.strip():
            raise ValueError("Query must be a non-empty string")

        if not isinstance(top_k, int) or isinstance(top_k, bool) or top_k < 1:
            raise ValueError("top_k must be a positive integer")

        total_medicines = self.store.collection.count()

        if total_medicines == 0:
            return []

        top_k = min(top_k, total_medicines)

        query_embedding = self.embedding_generator.generate([query])

        results = self.store.collection.query(
            query_embeddings=query_embedding.tolist(),
            n_results=top_k,
            include=["documents", "metadatas", "distances"],
        )

        retrieved_medicines = []

        for i in range(len(results["ids"][0])):

            distance = results["distances"][0][i]
            relevance_score = max(0.0, min(1.0, 1.0 - distance))

            retrieved_medicines.append({
                "medicine_name": results["metadatas"][0][i]["medicine_name"],
                "content": results["documents"][0][i],
                "metadata": results["metadatas"][0][i],
                "relevance_score": round(relevance_score, 4),
            })

        return retrieved_medicines