"""Compare search setups WITHOUT the LLM (fast, D-22).

For each question: is the chunk with the answer keyword in the top k, and at
which rank does the first such chunk appear?

    python scripts/eval_retrieval.py tests.csv
    python scripts/eval_retrieval.py tests_holdout.csv
"""

import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sino_edge import config  # noqa: E402
from sino_edge.document import chunk_pages, read_pdf  # noqa: E402
from sino_edge.retrieval import Retriever, load_embedder  # noqa: E402


def contains(text: str, keyword: str) -> bool:
    return keyword.lower().replace(",", "") in text.lower().replace(",", "")


def main() -> None:
    tests_file = Path(sys.argv[1]) if len(sys.argv) > 1 else config.TESTS_FILE
    with open(tests_file, newline="", encoding="utf-8") as f:
        tests = list(csv.DictReader(f))
    chunks = chunk_pages(read_pdf(config.TEST_PDF))
    embedder = load_embedder()
    retrievers = {mode: Retriever(embedder, chunks, mode=mode)
                  for mode in ("semantic", "hybrid")}

    print(f"{tests_file.name}: {len(tests)} questions, {len(chunks)} chunks\n")
    print(f"{'question':58} {'semantic':>9} {'hybrid':>7}   (rank of answer chunk, 1 = best)")
    first_rank = {mode: [] for mode in retrievers}
    for t in tests:
        row = []
        for mode, r in retrievers.items():
            ranked = r.search(t["question"], k=len(chunks))
            rank = next((i + 1 for i, (c, _) in enumerate(ranked)
                         if contains(c.text, t["keyword"])), None)
            first_rank[mode].append(rank or 999)
            row.append(rank)
        print(f"{t['question'][:58]:58} {row[0]:>9} {row[1]:>7}")

    print(f"\n{'top-k hit rate':58} {'semantic':>9} {'hybrid':>7}")
    for k in (3, 4, 5):
        cells = [f"{100 * sum(x <= k for x in first_rank[m]) / len(tests):.0f}%"
                 for m in retrievers]
        print(f"{'k = ' + str(k):58} {cells[0]:>9} {cells[1]:>7}")


if __name__ == "__main__":
    main()
