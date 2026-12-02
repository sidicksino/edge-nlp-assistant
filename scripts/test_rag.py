"""PDF Step 13 — Let the language model write the answer.

Asks one question that IS in the PDF and one that is NOT.

Run from the project root, with the app venv active:
    python scripts/test_rag.py
    python scripts/test_rag.py "Your own question about the PDF"

Done when: the in-PDF answer is correct and the model says "I do not know"
for the out-of-PDF question.
"""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sino_edge import config  # noqa: E402
from sino_edge.document import chunk_pages, read_pdf  # noqa: E402
from sino_edge.llm import load_llm  # noqa: E402
from sino_edge.rag import answer_question  # noqa: E402
from sino_edge.retrieval import Retriever, load_embedder  # noqa: E402

IN_PDF = "How many attention heads does the Transformer use?"         # answer: 8
NOT_IN_PDF = "Which country won the 2018 FIFA World Cup?"            # not in the paper


def show(answer) -> None:
    g = answer.generation
    print(f"Question: {answer.question}")
    print(f"Answer  : {answer.text}")
    print("Sources used:")
    for chunk, score in answer.sources:
        print(f"  - score {score:.3f}, page {chunk.page}: {chunk.text[:90]}...")
    print(f"Stats   : {g.tokens} tokens in {g.seconds:.2f} s "
          f"-> {g.tokens_per_second:.1f} tokens/s\n")


def main() -> None:
    questions = [sys.argv[1]] if len(sys.argv) > 1 else [IN_PDF, NOT_IN_PDF]

    chunks = chunk_pages(read_pdf(str(config.TEST_PDF)))
    retriever = Retriever(load_embedder(), chunks)

    start = time.perf_counter()
    llm = load_llm(config.DEFAULT_MODEL)
    print(f"Model: {config.DEFAULT_MODEL.name} (CPU, loaded in "
          f"{time.perf_counter() - start:.2f} s) | {len(chunks)} chunks\n")

    for question in questions:
        show(answer_question(llm, retriever, question))


if __name__ == "__main__":
    main()
