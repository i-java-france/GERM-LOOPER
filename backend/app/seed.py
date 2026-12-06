import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import SessionLocal
from .models import VocabularyWord


DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "vocabulary.json"


def seed_vocabulary(db: Session) -> int:
    if not DATA_PATH.is_file():
        raise FileNotFoundError(f"Vocabulary export not found: {DATA_PATH}")
    entries = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or len(entries) < 200:
        raise ValueError("Vocabulary export must contain at least 200 entries")

    existing_ids = set(db.scalars(select(VocabularyWord.id)).all())
    added = 0
    for entry in entries:
        word = VocabularyWord(
            id=entry["id"],
            level=entry["level"],
            topic=entry["topic"],
            german=entry["german"],
            english=entry["english"],
            example=entry["example"],
        )
        if word.id not in existing_ids:
            added += 1
        db.merge(word)
    db.commit()
    return added


if __name__ == "__main__":
    with SessionLocal() as session:
        inserted = seed_vocabulary(session)
    print(f"Seeded vocabulary catalog; inserted {inserted} new entries.")
