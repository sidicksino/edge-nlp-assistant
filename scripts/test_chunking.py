"""PDF Step 11 — Read the PDF and cut it into chunks.

Run from the project root, with the app venv active:
    python scripts/test_chunking.py                 # uses my_document.pdf
    python scripts/test_chunking.py other_file.pdf

Done when: it prints a number of chunks (dozens to a few hundred for a
10-page PDF) and the sample chunks look like normal text.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sino_edge import config  # noqa: E402
from sino_edge.document import chunk_pages, read_pdf  # noqa: E402


def main() -> None:
    pdf_path = Path(sys.argv[1]) if len(sys.argv) > 1 else config.TEST_PDF
    if not pdf_path.exists():
        sys.exit(f"PDF not found: {pdf_path}")

    # 1. Read every page.
    pages = read_pdf(str(pdf_path))
    total_chars = sum(len(p) for p in pages)
    empty_pages = sum(1 for p in pages if not p)
    print(f"PDF   : {pdf_path.name}")
    print(f"Pages : {len(pages)} ({empty_pages} without text)")
    print(f"Text  : {total_chars:,} characters after cleaning")
    if total_chars == 0:
        sys.exit("No text found. The PDF is probably a scan (images only).")

    # 2. Cut into overlapping chunks.
    chunks = chunk_pages(pages)
    print(f"Chunks: {len(chunks)} "
          f"({config.CHUNK_SIZE} characters, {config.CHUNK_OVERLAP} overlap)\n")

    # 3. Show the first two and the last chunk.
    for chunk in (chunks[0], chunks[1], chunks[-1]):
        print(f"--- Chunk {chunk.id} (page {chunk.page}, {len(chunk.text)} chars) ---")
        print(chunk.text)
        print()

    # 4. Prove the overlap: chunk 1 starts with the last 100 chars of chunk 0.
    overlap_ok = chunks[1].text[:config.CHUNK_OVERLAP] == chunks[0].text[-config.CHUNK_OVERLAP:]
    print(f"Overlap check: {'PASS' if overlap_ok else 'FAIL'} "
          f"(chunk 1 begins with the last {config.CHUNK_OVERLAP} characters of chunk 0)")


if __name__ == "__main__":
    main()
