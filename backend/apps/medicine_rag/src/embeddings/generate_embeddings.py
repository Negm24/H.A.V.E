from sentence_transformers import SentenceTransformer
from src.ingestion.chunk_medicines import chunk_medicines

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

class EmbeddingGenerator:

    def __init__(self):
        self.model = SentenceTransformer(MODEL_NAME)

    def generate(self, texts):
        return self.model.encode(
            texts,
            normalize_embeddings=True,
            show_progress_bar=True,
        )

    def generate_medicine_embeddings(self):
        chunks = chunk_medicines()

        texts = [
            chunk["page_content"]
            for chunk in chunks
        ]

        embeddings = self.generate(texts)

        return chunks, embeddings

if __name__ == "__main__":
    generator = EmbeddingGenerator()

    chunks, embeddings = generator.generate_medicine_embeddings()

    print(f"\nTotal medicines: {len(chunks)}")
    print(f"Embeddings shape: {embeddings.shape}")