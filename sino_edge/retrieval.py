"""Embed chunks and find the ones closest to a question (PDF Step 12).

    embedder = load_embedder()
    retriever = Retriever(embedder, chunks)   # embeds all chunks once
    results = retriever.search("How many attention heads?")
    for chunk, score in results: ...
"""

import numpy as np
from sentence_transformers import SentenceTransformer

from sino_edge import config
from sino_edge.document import Chunk


def load_embedder(name: str = config.EMBEDDING_MODEL) -> SentenceTransformer:
    """Load the embedding model (MiniLM) on the CPU."""
    return SentenceTransformer(name, device="cpu")


class Retriever:
    """Plain cosine-similarity search over one document, with NumPy."""

    def __init__(self, embedder: SentenceTransformer, chunks: list[Chunk]):
        if not chunks:
            raise ValueError("No chunks to search. Is the PDF empty?")
        self.embedder = embedder
        self.chunks = chunks
        # One row of 384 numbers per chunk, each row normalized to length 1.
        self.matrix = embedder.encode(
            [c.text for c in chunks], normalize_embeddings=True
        )

    def search(self, question: str, k: int = config.TOP_K) -> list[tuple[Chunk, float]]:
        """Return the k chunks most similar to the question, best first."""
        # The question must go through the SAME embedding model as the chunks.
        q = self.embedder.encode([question], normalize_embeddings=True)[0]
        # Normalized vectors: cosine similarity = dot product, for all chunks at once.
        scores = self.matrix @ q
        best = np.argsort(scores)[::-1][:k]
        return [(self.chunks[i], float(scores[i])) for i in best]
