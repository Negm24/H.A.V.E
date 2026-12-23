from src.ingestion.chunk_medicines import chunk_medicines
from src.embeddings.generate_embeddings import EmbeddingGenerator
from src.vector_store.chroma_store import ChromaStore

def ingest_medicines():
    print("Starting medicine ingestion...")

    # Step 1: Load and chunk medicines
    chunks = chunk_medicines()
    print(f"Loaded {len(chunks)} medicine chunks")

    # Step 2: Generate embeddings
    generator = EmbeddingGenerator()
    texts = [chunk["page_content"] for chunk in chunks]
    embeddings = generator.generate(texts)
    print(f"Generated embeddings: {embeddings.shape}")

    # Step 3: Store in ChromaDB
    store = ChromaStore()
    count = store.add_medicines(chunks, embeddings)

    print(f"Stored medicines: {count}")
    print("Ingestion completed successfully!")

if __name__ == "__main__":
    ingest_medicines()