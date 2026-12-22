from src.ingestion.chunk_medicines import chunk_medicines

def test_medicine_count():
    chunks = chunk_medicines()
    assert len(chunks) == 25

def test_medicine_names_exist():
    chunks = chunk_medicines()

    names = [
        chunk["metadata"]["medicine_name"]
        for chunk in chunks
    ]

    assert "Panadol Advance 500 mg" in names
    assert "Omez 20 mg" in names