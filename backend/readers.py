"""Read the text of every document type the app accepts.

    pages, unit = read_document("notes.docx")   # list of page texts, "page" or "part"

PDF   -> its real pages (the course reader, sino_edge.document.read_pdf)
Word  -> .docx read with Python's own zip + XML modules, so the installer gains no
         package. Links keep their address ("Portfolio (https://...)").
PowerPoint -> .pptx, one text per slide in show order (titles, text boxes, tables and
         the speaker notes), read with zip + XML too. Answers cite "slide 3".
Text  -> .txt and .md, in any common encoding.

Word and text files have no fixed pages, so their text is cut into "parts" of about
PART_SIZE characters at paragraph ends; answers cite "part 3" instead of "p. 3".
"""

import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from sino_edge.document import clean_text, read_pdf

SUPPORTED = (".pdf", ".docx", ".pptx", ".txt", ".md")
PART_SIZE = 1800  # characters per part, about one printed page

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
CH = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"


def unit_for(name: str) -> str:
    """How sources of this file are counted: "page" (PDF), "slide" (PowerPoint) or "part"."""
    low = name.lower()
    return "page" if low.endswith(".pdf") else "slide" if low.endswith(".pptx") else "part"


def check_supported(name: str) -> None:
    low = name.lower()
    if low.endswith(".doc"):
        raise ValueError("Old Word files (.doc) are not supported. In Word, use File > Save As > .docx")
    if low.endswith(".ppt"):
        raise ValueError("Old PowerPoint files (.ppt) are not supported. In PowerPoint, use File > Save As > .pptx")
    if not low.endswith(SUPPORTED):
        raise ValueError("Only PDF, Word (.docx), PowerPoint (.pptx) and text (.txt, .md) files can be imported")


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


def _rels(z: zipfile.ZipFile, part: str) -> dict[str, tuple[str, str]]:
    """Relationships of one package part: id -> (type, target path inside the zip)."""
    folder, name = part.rsplit("/", 1)
    rels_name = f"{folder}/_rels/{name}.rels"
    if rels_name not in z.namelist():
        return {}
    out = {}
    for rel in ET.fromstring(z.read(rels_name)).iter(f"{REL}Relationship"):
        target = rel.get("Target", "")
        if rel.get("TargetMode") != "External":  # "../notesSlides/x.xml" -> "ppt/notesSlides/x.xml"
            parts = (target.lstrip("/") if target.startswith("/") else f"{folder}/{target}").split("/")
            clean = []
            for piece in parts:
                if piece == "..":
                    clean and clean.pop()
                elif piece not in ("", "."):
                    clean.append(piece)
            target = "/".join(clean)
        out[rel.get("Id")] = (rel.get("Type", "").rsplit("/", 1)[-1], target)
    return out


def _drawing_text(root) -> list[str]:
    """Text of every paragraph in a slide or notes page; a table row becomes "a | b | c"."""
    in_table = {id(p) for tbl in root.iter(f"{A}tbl") for p in tbl.iter(f"{A}p")}
    lines = []
    for el in root.iter():
        if el.tag == f"{A}p" and id(el) not in in_table:
            text = "".join((t.text or "") if t.tag == f"{A}t" else " " for t in el.iter() if t.tag in (f"{A}t", f"{A}br"))
            lines.append(text)
        elif el.tag == f"{A}tr":
            cells = [" ".join("".join(t.text or "" for t in p.iter(f"{A}t")) for p in tc.iter(f"{A}p")).strip()
                     for tc in el.iter(f"{A}tc")]
            lines.append(" | ".join(c for c in cells if c))
    return [clean_text(x) for x in lines if x.strip()]


def _chart_text(root) -> str:
    """A chart as words: "Chart: Model file size (GB). F16: 3.09, Q8_0: 1.65." (one line per series)."""
    title = " ".join((t.text or "") for t in root.iterfind(f".//{CH}title//{A}t")).strip()
    lines = [f"Chart: {title}." if title else "Chart:"]
    for ser in root.iter(f"{CH}ser"):
        name = " ".join((v.text or "") for v in ser.iterfind(f"{CH}tx//{CH}v")).strip()
        cats = [(v.text or "") for v in ser.iterfind(f"{CH}cat//{CH}pt/{CH}v")]
        vals = [(v.text or "") for v in ser.iterfind(f"{CH}val//{CH}pt/{CH}v")]
        pairs = ", ".join(f"{c}: {v}" for c, v in zip(cats, vals)) or ", ".join(vals)
        if pairs:
            lines.append(f"{name}: {pairs}." if name and name != title else f"{pairs}.")
    return clean_text(" ".join(lines)) if len(lines) > 1 else ""


def _pptx_slides(path: Path) -> list[str]:
    """One text per slide, in show order (hidden slides skipped), speaker notes included."""
    with zipfile.ZipFile(path) as z:
        if "ppt/presentation.xml" not in z.namelist():
            raise ValueError("This .pptx file looks damaged (no presentation inside)")
        rels = _rels(z, "ppt/presentation.xml")
        pres = ET.fromstring(z.read("ppt/presentation.xml"))
        slides = []
        for sid in pres.iter(f"{P}sldId"):
            kind, part = rels.get(sid.get(f"{R}id"), ("", ""))
            if kind != "slide" or part not in z.namelist():
                continue
            root = ET.fromstring(z.read(part))
            if root.get("show") == "0":
                continue
            lines = _drawing_text(root)
            for nkind, npart in _rels(z, part).values():
                if nkind == "chart" and npart in z.namelist():
                    chart = _chart_text(ET.fromstring(z.read(npart)))
                    if chart:
                        lines.append(chart)
                if nkind == "notesSlide" and npart in z.namelist():
                    notes_root = ET.fromstring(z.read(npart))
                    # Only the notes text box, not the slide picture or the slide number.
                    notes = []
                    for sp in notes_root.iter(f"{P}sp"):
                        ph = sp.find(f".//{P}ph")
                        if ph is not None and ph.get("type") == "body":
                            notes += _drawing_text(sp)
                    if notes:
                        lines.append("Notes: " + " ".join(notes))
            slides.append(" ".join(lines))
    return slides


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
    """Return (texts, unit): one text per page (PDF), per slide (PowerPoint) or per part (Word, text)."""
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return read_pdf(str(path)), "page"
    if suffix == ".docx":
        try:
            return split_parts(_docx_paragraphs(path)), "part"
        except zipfile.BadZipFile:
            raise ValueError("This .docx file looks damaged (it is not a Word file)")
    if suffix == ".pptx":
        try:
            return _pptx_slides(path), "slide"
        except zipfile.BadZipFile:
            raise ValueError("This .pptx file looks damaged (it is not a PowerPoint file)")
    if suffix in (".txt", ".md"):
        return split_parts(_read_text(path)), "part"
    raise ValueError(f"Unsupported file type: {suffix}")
