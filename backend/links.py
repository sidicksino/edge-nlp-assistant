"""Clickable links inside a PDF.

A CV made in Word or Canva shows the word "Portfolio", but the address lives in a
link annotation, not in the page text, so the model never saw it. This reads those
annotations and finds the words under each one, so the answer can give the address.

    links = read_links("cv.pdf")   # {page: [Link("Portfolio", "https://..."), ...]}
"""

import re
from dataclasses import dataclass

from pypdf import PdfReader

MAX_LINKS_PER_PAGE = 40  # a paper can have hundreds of reference links; a CV has a few


@dataclass(frozen=True)
class Link:
    text: str  # the words the link sits on ("Portfolio"); "" if none were found
    url: str


def _clean_url(url: str) -> str:
    url = url.strip()
    if url.startswith("mailto:"):
        return url[len("mailto:"):].split("?")[0]
    if url.startswith("tel:"):
        return url[len("tel:"):]
    # Chrome and Word add a "/" after a bare domain; drop it so it reads naturally.
    return re.sub(r"^(https?://[^/]+)/$", r"\1", url)


def _words_by_position(page) -> list[tuple[float, float, str]]:
    """(x, y, text) for every piece of text drawn on the page."""
    pieces = []

    def visit(text, cm, tm, _font, _size):
        if text and text.strip():
            # Text position = text matrix moved by the current transformation matrix.
            x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
            y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
            pieces.append((x, y, text))

    page.extract_text(visitor_text=visit)
    return pieces


def _text_in(rect, pieces) -> str:
    x0, y0, x1, y1 = (float(v) for v in rect)
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    pad = 2.0
    inside = [t for x, y, t in pieces if x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad]
    text = re.sub(r"\s+", " ", " ".join(inside)).strip(" ·•|,;:.-–—()[]")
    return text if re.search(r"[^\W\d_]", text) else ""  # no letters (", 2016.") -> unknown


def read_links(path: str) -> dict[int, list[Link]]:
    """Web, email and phone links of every page (1-based page numbers)."""
    out: dict[int, list[Link]] = {}
    for number, page in enumerate(PdfReader(path).pages, start=1):
        annots = page.get("/Annots")
        if not annots:
            continue
        pieces = None
        seen, links = set(), []
        for ref in annots:
            a = ref.get_object()
            action = a.get("/A")
            uri = action.get_object().get("/URI") if action is not None else None
            if not isinstance(uri, str) or not re.match(r"(https?:|mailto:|tel:|www\.)", uri, re.I):
                continue
            url = _clean_url(uri)
            if url in seen:
                continue
            seen.add(url)
            if pieces is None:
                pieces = _words_by_position(page)
            text = _text_in(a.get("/Rect", [0, 0, 0, 0]), pieces)
            if text and _clean_url(text) == url:
                text = ""  # the address itself is written on the page; nothing to add
            links.append(Link(text=text[:80], url=url))
            if len(links) >= MAX_LINKS_PER_PAGE:
                break
        if links:
            out[number] = links
    return out


def links_for(sources_text: list[str], pages: set[int], links: dict[int, list[Link]], limit: int = 8) -> list[Link]:
    """The links worth showing the model for these passages.

    A link counts when its words appear in one of the passages ("Portfolio" in the
    passage that lists the contacts), or when it sits on a passage's page and its
    words are unknown.
    """
    joined = " ".join(sources_text).lower()
    chosen = []
    for page in sorted(pages):
        for link in links.get(page, []):
            if link.url.lower() in joined:
                continue  # already written in the passage
            on_page = links.get(page, [])
            if (link.text and link.text.lower() in joined) or (not link.text and len(on_page) <= 6):
                chosen.append(link)
    return chosen[:limit]
