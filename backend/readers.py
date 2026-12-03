"""Read the text of every document type the app accepts.

    pages, unit = read_document("notes.docx")   # list of page texts, "page" or "part"

PDF   -> its real pages (the course reader, sino_edge.document.read_pdf)
Word  -> .docx read with Python's own zip + XML modules, so the installer gains no
         package. Links keep their address ("Portfolio (https://...)").
Text  -> .txt and .md, in any common encoding.

Word and text files have no fixed pages, so their text is cut into "parts" of about
PART_SIZE characters at paragraph ends; answers cite "part 3" instead of "p. 3".
"""

import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from sino_edge.document import clean_text, read_pdf

SUPPORTED = (".pdf", ".docx", ".txt", ".md")
PART_SIZE = 1800  # characters per part, about one printed page

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"


def unit_for(name: str) -> str:
    """How sources of this file are counted: "page" (PDF) or "part"."""
    return "page" if name.lower().endswith(".pdf") else "part"


def check_supported(name: str) -> None:
    low = name.lower()
    if low.endswith(".doc"):
        raise ValueError("Old Word files (.doc) are not supported. In Word, use File > Save As > .docx")
    if not low.endswith(SUPPORTED):
        raise ValueError("Only PDF, Word (.docx) and text (.txt, .md) files can be imported")


def split_parts(paragraphs: list[str], size: int = PART_SIZE) -> list[str]:
    """Group paragraphs into parts of about `size` characters (a long paragraph is cut)."""
    parts, current = [], ""
    for p in (clean_text(x) for x in paragraphs):
        if not p:
            continue
        while len(p) > size:  # one huge paragraph: cut it at a space
            cut = p.rfind(" ", 0, size)
            cut = cut if cut > size // 2 else size
            if current:
                parts.append(current)
                current = ""
            parts.append(p[:cut].strip())
            p = p[cut:].strip()
        if current and len(current) + 1 + len(p) > size:
            parts.append(current)
            current = p
        else:
            current = f"{current} {p}".strip()
    if current:
        parts.append(current)
    return parts


def _docx_paragraphs(path: Path) -> list[str]:
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        if "word/document.xml" not in names:
            raise ValueError("This .docx file looks damaged (no document inside)")
        body = ET.fromstring(z.read("word/document.xml"))
        links = {}
        if "word/_rels/document.xml.rels" in names:
            for rel in ET.fromstring(z.read("word/_rels/document.xml.rels")).iter(f"{REL}Relationship"):
                if rel.get("TargetMode") == "External":
                    links[rel.get("Id")] = rel.get("Target", "")

    def run_text(node) -> str:
        out = []
        for el in node.iter():
            if el.tag == f"{W}t":
                out.append(el.text or "")
            elif el.tag == f"{W}tab":
                out.append(" ")
            elif el.tag in (f"{W}br", f"{W}cr"):
                out.append(" ")
        return "".join(out)

    def paragraph_text(p) -> str:
        out = []
        for child in p:
            if child.tag == f"{W}hyperlink":
                text = run_text(child).strip()
                url = links.get(child.get(f"{R}id"), "")
                url = url[len("mailto:"):] if url.startswith("mailto:") else url
                if url and url.rstrip("/") not in text:
                    out.append(f"{text} ({url})" if text else url)
                else:
                    out.append(text)
            else:
                out.append(run_text(child))
        text = "".join(out)
        # Some links are Word fields instead: HYPERLINK "https://..." in the field code.
        codes = " ".join((el.text or "") for el in p.iter(f"{W}instrText"))
        codes += " ".join(el.get(f"{W}instr", "") for el in p.iter(f"{W}fldSimple"))
        for url in re.findall(r'HYPERLINK\s+"([^"]+)"', codes):
            url = url[len("mailto:"):] if url.startswith("mailto:") else url
            if url.rstrip("/") not in text:
                text += f" ({url})"
        return text

    # Paragraphs in reading order. A table row becomes one line: "French: fluent" for two
    # cells (the small model misread "French | fluent"), "a | b | c" for more.
    in_table = {id(p) for tbl in body.iter(f"{W}tbl") for p in tbl.iter(f"{W}p")}
    ordered = []
    for el in body.iter():
        if el.tag == f"{W}p" and id(el) not in in_table:
            ordered.append(paragraph_text(el))
        elif el.tag == f"{W}tr":
            cells = [" ".join(paragraph_text(p) for p in tc.iter(f"{W}p")).strip() for tc in el.iter(f"{W}tc")]
            cells = [c for c in cells if c]
            ordered.append(f"{cells[0]}: {cells[1]}." if len(cells) == 2 else " | ".join(cells))
    return ordered


def _read_text(path: Path) -> list[str]:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig", "cp1252", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    return re.split(r"\n\s*\n", text.replace("\r\n", "\n"))


def read_document(path: "str | Path") -> tuple[list[str], str]:
    """Return (texts, unit): one text per page (PDF) or per part (Word, text)."""
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return read_pdf(str(path)), "page"
    if suffix == ".docx":
        try:
            return split_parts(_docx_paragraphs(path)), "part"
        except zipfile.BadZipFile:
            raise ValueError("This .docx file looks damaged (it is not a Word file)")
    if suffix in (".txt", ".md"):
        return split_parts(_read_text(path)), "part"
    raise ValueError(f"Unsupported file type: {suffix}")
