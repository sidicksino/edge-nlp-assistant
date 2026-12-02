"""Read a PDF and cut its text into overlapping chunks (PDF Step 11).

    pages = read_pdf("my_document.pdf")    # text of every page
    chunks = chunk_pages(pages)            # list of Chunk objects

`read_pdf` accepts a file path or an open file (e.g. a Streamlit upload).
"""

import re
from dataclasses import dataclass
from typing import BinaryIO

from pypdf import PdfReader

from sino_edge import config


@dataclass
class Chunk:
    id: int      # position of the chunk in the document (0, 1, 2, ...)
    page: int    # page where the chunk starts (1-based, for "Sources used")
    text: str


def clean_text(text: str) -> str:
    """Replace runs of spaces and line breaks with a single space."""
    return re.sub(r"\s+", " ", text).strip()


def read_pdf(source: "str | BinaryIO") -> list[str]:
    """Return the cleaned text of every page. Empty pages give ''."""
    reader = PdfReader(source)
    return [clean_text(page.extract_text() or "") for page in reader.pages]


def chunk_text(
    text: str,
    size: int = config.CHUNK_SIZE,
    overlap: int = config.CHUNK_OVERLAP,
) -> list[tuple[int, str]]:
    """Cut text into pieces of `size` characters.

    Each piece repeats the last `overlap` characters of the previous one, so no
    idea is cut in half. Returns (start_position, chunk_text) pairs.
    """
    if not 0 <= overlap < size:
        raise ValueError("overlap must be >= 0 and smaller than size")

    step = size - overlap  # 500 - 100 = move forward 400 characters each time
    pieces = []
    start = 0
    while start < len(text):
        pieces.append((start, text[start:start + size]))
        if start + size >= len(text):  # this chunk already reaches the end
            break
        start += step
    return pieces


def chunk_pages(
    pages: list[str],
    size: int = config.CHUNK_SIZE,
    overlap: int = config.CHUNK_OVERLAP,
) -> list[Chunk]:
    """Join all pages into one text, chunk it, and remember each chunk's page."""
    full_text = ""
    page_starts = []  # character position where each page begins
    for page_text in pages:
        if full_text and page_text:
            full_text += " "
        page_starts.append(len(full_text))
        full_text += page_text

    chunks = []
    for chunk_id, (start, text) in enumerate(chunk_text(full_text, size, overlap)):
        # The chunk's page is the last page that starts at or before `start`.
        page = sum(1 for p in page_starts if p <= start)
        chunks.append(Chunk(id=chunk_id, page=page, text=text))
    return chunks
