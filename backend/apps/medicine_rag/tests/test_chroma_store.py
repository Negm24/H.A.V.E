import chromadb

def test_chroma_collection():
    client = chromadb.PersistentClient(
        path="./chroma_db"
    )

    collection = client.get_collection(
        name="medicines"
    )

    assert collection.count() == 25

def test_saved_medicine_exists():
    client = chromadb.PersistentClient(
        path="./chroma_db"
    )

    collection = client.get_collection(
        name="medicines"
    )

    result = collection.get(
        ids=["medicine_001"]
    )

    assert len(result["ids"]) == 1
    assert result["documents"][0]
    assert result["metadatas"][0]["medicine_name"]