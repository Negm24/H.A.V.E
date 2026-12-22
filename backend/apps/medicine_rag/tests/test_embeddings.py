from src.embeddings.generate_embeddings import EmbeddingGenerator

def test_embedding_dimensions():
    generator = EmbeddingGenerator()

    embeddings = generator.generate([
        "Medicine for headache",
        "Medicine for stomach pain",
    ])

    assert embeddings.shape == (2, 384)