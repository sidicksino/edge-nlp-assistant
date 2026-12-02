"""PDF Step 9 — Test the embedding model.

Turns three sentences into vectors with all-MiniLM-L6-v2 and compares them
with cosine similarity (the dot product of two normalized vectors).

Run from the project root, with the app venv active:
    python scripts/test_embeddings.py

Done when: 'car' vs 'automobile' scores clearly higher than 'car' vs 'bananas'.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import numpy as np  # noqa: E402
from sentence_transformers import SentenceTransformer  # noqa: E402

from sino_edge import config  # noqa: E402

SENTENCES = [
    "The car is fast",
    "The automobile is quick",
    "I like bananas",
]


def main() -> None:
    print(f"Embedding model: {config.EMBEDDING_MODEL}")
    model = SentenceTransformer(config.EMBEDDING_MODEL, device="cpu")

    # Each sentence becomes one vector of 384 numbers, normalized to length 1.
    vectors = model.encode(SENTENCES, normalize_embeddings=True)
    print(f"Vector size: {vectors.shape[1]} numbers per sentence\n")

    # With normalized vectors, cosine similarity is just the dot product.
    car_auto = float(np.dot(vectors[0], vectors[1]))
    car_banana = float(np.dot(vectors[0], vectors[2]))

    print(f"'{SENTENCES[0]}' vs '{SENTENCES[1]}': {car_auto:.3f}")
    print(f"'{SENTENCES[0]}' vs '{SENTENCES[2]}': {car_banana:.3f}\n")

    if car_auto > car_banana:
        print("PASS: similar meanings get a higher score.")
    else:
        print("FAIL: the embedding model did not separate the meanings.")
        sys.exit(1)


if __name__ == "__main__":
    main()
