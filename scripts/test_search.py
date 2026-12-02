"""PDF Step 12 — Embed the chunks and search.

Run from the project root, with the app venv active:
    python scripts/test_search.py
    python scripts/test_search.py "Your own question about the PDF"

Done when: the 3 chunks printed contain the answer to a question you know.
"""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sino_edge import config  # noqa: E402
from sino_edge.document import chunk_pages, read_pdf  # noqa: E402
from sino_edge.retrieval import Retriever, load_embedder  # noqa: E402

# Known answer in the paper: "we employ h = 8 parallel attention layers, or heads"
DEFAULT_QUESTION = "How many attention heads does the Transformer use?"


def main() -> None:
    question = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_QUESTION

    chunks = chunk_pages(read_pdf(str(config.TEST_PDF)))
    print(f"Document: {config.TEST_PDF.name} -> {len(chunks)} chunks")

    # 1. Embed every chunk once.
    start = time.perf_counter()
    retriever = Retriever(load_embedder(), chunks)
    print(f"Embedded {len(chunks)} chunks in {time.perf_counter() - start:.2f} s "
          f"(matrix {retriever.matrix.shape[0]} x {retriever.matrix.shape[1]})\n")

    # 2. Embed the question and keep the top 3 by cosine similarity.
    print(f"Question: {question}\n")
    for rank, (chunk, score) in enumerate(retriever.search(question), start=1):
        print(f"#{rank}  score {score:.3f}  (chunk {chunk.id}, page {chunk.page})")
        print(f"    {chunk.text}\n")


if __name__ == "__main__":
    main()
