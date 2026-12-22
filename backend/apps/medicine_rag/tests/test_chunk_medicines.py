from src.ingestion.chunk_medicines import chunk_medicines

def test_chunk_content():
    chunks = chunk_medicines()
    assert chunks[0]["page_content"]

def test_chunk_metadata():
    chunks = chunk_medicines()

    metadata = chunks[0]["metadata"]

    assert metadata["medicine_name"]
    assert metadata["active_ingredients"]
    assert metadata["primary_use"]
    assert metadata["symptom_categories"]