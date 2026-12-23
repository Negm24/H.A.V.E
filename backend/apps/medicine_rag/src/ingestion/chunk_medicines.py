from pathlib import Path
import re

BASE_DIR = Path(__file__).resolve().parents[2]
MEDICINES_FILE = BASE_DIR / "data" / "medicines" / "medicines.md"

def chunk_medicines(file_path=MEDICINES_FILE):
    content = Path(file_path).read_text(encoding="utf-8")

    entries = re.split(r"(?m)^## \d+\.\s+", content)[1:]

    chunks = []

    for entry in entries:
        lines = entry.strip().splitlines()

        medicine_name = lines[0].strip()
        fields = {}

        for line in lines[1:]:
            match = re.match(r"^- \*\*(.+?):\*\*\s*(.*)$", line.strip())

            if match:
                fields[match.group(1)] = match.group(2).strip()

        chunk = {
            "page_content": entry.strip(),
            "metadata": {
                "medicine_name": medicine_name,
                "active_ingredients": fields.get("Active ingredient(s)", ""),
                "strength": fields.get("Strength", ""),
                "dosage_form": fields.get("Dosage form", ""),
                "primary_use": fields.get(
                    "Primary use/category",
                    fields.get("Main use/category", "")
                ),
                "symptom_categories": fields.get("Symptom categories", ""),
                "search_keywords": fields.get("Search keywords", ""),
            },
        }

        chunks.append(chunk)

    return chunks

if __name__ == "__main__":
    chunks = chunk_medicines()

    print(f"Total chunks: {len(chunks)}")

    for chunk in chunks:
        metadata = chunk["metadata"]

        print(f"\n{metadata['medicine_name']}")
        print(f"Primary use: {metadata['primary_use']}")
        print(f"Symptoms: {metadata['symptom_categories']}")