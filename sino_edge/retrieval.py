"""Embed chunks and find the ones that best match a question (PDF Step 12).

    embedder = load_embedder()
    retriever = Retriever(embedder, chunks)   # embeds all chunks once
    results = retriever.search("How many attention heads?")
    for chunk, score in results: ...

Two ways to search (docs/DECISIONS.md D-22):
  "semantic" — MiniLM cosine similarity only (the PDF's method)
  "hybrid"   — MiniLM + BM25 keyword search, merged with reciprocal rank fusion
               (keyword rank weighted x2).
               BM25 catches exact words ("optimizer", "corpus", "sine") that
               MiniLM sometimes ranks low.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import TYPE_CHECKING

import numpy as np

from sino_edge import config
from sino_edge.document import Chunk

if TYPE_CHECKING:  # only for type hints: the desktop app runs without PyTorch (D-23)
    from sentence_transformers import SentenceTransformer

# Very common words carry no meaning for keyword search.
STOPWORDS = set("""
a an and are as at be by for from has have how in is it its of on or that the
their this to was were what when where which who why with used use using does did
do can our we they
""".split())


def load_embedder(name: str = config.EMBEDDING_MODEL) -> SentenceTransformer:
    """Load the embedding model (MiniLM) on the CPU."""
    from sentence_transformers import SentenceTransformer  # imported here: it loads PyTorch

    return SentenceTransformer(name, device="cpu")


def tokenize(text: str) -> list[str]:
    """Lowercase words, without stopwords: "The Adam optimizer" -> ["adam", "optimizer"]."""
    return [w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOPWORDS]


class BM25:
    """Classic BM25 keyword scoring (k1=1.5, b=0.75), written with plain Python."""

    def __init__(self, texts: list[str], k1: float = 1.5, b: float = 0.75):
        self.k1, self.b = k1, b
        self.docs = [Counter(tokenize(t)) for t in texts]
        self.lengths = np.array([sum(d.values()) for d in self.docs], dtype=float)
        self.avg_len = self.lengths.mean() or 1.0
        n = len(self.docs)
        df = Counter(word for d in self.docs for word in d)
        # Rare words get a high weight, words in every chunk get almost none.
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}

    def scores(self, query: str) -> np.ndarray:
        out = np.zeros(len(self.docs))
        norm = self.k1 * (1 - self.b + self.b * self.lengths / self.avg_len)
        for word in set(tokenize(query)):
            if word not in self.idf:
                continue
            tf = np.array([d.get(word, 0) for d in self.docs], dtype=float)
            out += self.idf[word] * tf * (self.k1 + 1) / (tf + norm)
        return out


def ranks(scores: np.ndarray) -> np.ndarray:
    """Rank of each chunk: 0 = best score."""
    order = np.argsort(-scores, kind="stable")
    r = np.empty(len(scores), dtype=int)
    r[order] = np.arange(len(scores))
    return r


class Retriever:
    """Search over one document: MiniLM (semantic) or MiniLM + BM25 (hybrid)."""

    def __init__(self, embedder: SentenceTransformer, chunks: list[Chunk],
                 mode: str | None = None):
        mode = mode or config.SEARCH_MODE
        if not chunks:
            raise ValueError("No chunks to search. Is the PDF empty?")
        if mode not in ("semantic", "hybrid"):
            raise ValueError(f"Unknown search mode: {mode}")
        self.embedder = embedder
        self.chunks = chunks
        self.mode = mode
        # One row of 384 numbers per chunk, each row normalized to length 1.
        self.matrix = embedder.encode(
            [c.text for c in chunks], normalize_embeddings=True
        )
        self.bm25 = BM25([c.text for c in chunks])

    def semantic_scores(self, question: str) -> np.ndarray:
        # The question must go through the SAME embedding model as the chunks.
        q = self.embedder.encode([question], normalize_embeddings=True)[0]
        # Normalized vectors: cosine similarity = dot product, for all chunks at once.
        return self.matrix @ q

    def search(self, question: str, k: int = config.TOP_K) -> list[tuple[Chunk, float]]:
        """Return the k best chunks with their MiniLM similarity, best first."""
        similarity = self.semantic_scores(question)
        if self.mode == "semantic":
            combined = similarity
        else:
            # Reciprocal rank fusion: a chunk ranked high by EITHER method rises.
            # Uses ranks, not raw scores, so the two scales don't need matching.
            c = config.RRF_K
            combined = (1 / (c + ranks(similarity))
                        + config.BM25_WEIGHT / (c + ranks(self.bm25.scores(question))))
        best = np.argsort(-combined, kind="stable")[:k]
        return [(self.chunks[i], float(similarity[i])) for i in best]
