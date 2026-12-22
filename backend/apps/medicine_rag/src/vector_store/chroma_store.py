
import chromadb
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[2]
CHROMA_PATH = BASE_DIR / "chroma_db"

COLLECTION_NAME = "medicines"


class ChromaStore:

    def __init__(self):
        self.client = chromadb.PersistentClient(
            path=str(CHROMA_PATH)
        )

        self.collection = self.client.get_or_create_collection(
            name=COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )

    def add_medicines(self, chunks, embeddings):
        ids = [
            f"medicine_{i + 1:03d}"
            for i in range(len(chunks))
        ]

        self.collection.upsert(
            ids=ids,
            documents=[
                chunk["page_content"]
                for chunk in chunks
            ],
            metadatas=[
                chunk["metadata"]
                for chunk in chunks
            ],
            embeddings=embeddings.tolist(),
        )

        return self.collection.count()