"""Check that Word (.docx), PowerPoint (.pptx) and text (.txt, .md) files are read correctly.

    .venv/bin/python scripts/test_documents.py

Builds small test files the way Word and editors save them (links, a table,
accents, a Word field link, a long text) and checks what the reader gets.
No model needed: runs in a second.
"""

import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.readers import PART_SIZE, check_supported, read_document, unit_for  # noqa: E402

DOCX_BODY = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>
  <w:p><w:r><w:t>Amina Test</w:t></w:r></w:p>
  <w:p><w:r><w:t xml:space="preserve">Email: </w:t></w:r>
       <w:hyperlink r:id="rId8"><w:r><w:t>amina@example.com</w:t></w:r></w:hyperlink></w:p>
  <w:p><w:r><w:t xml:space="preserve">Links: </w:t></w:r>
       <w:hyperlink r:id="rId9"><w:r><w:t>Portfolio</w:t></w:r></w:hyperlink>
       <w:r><w:t xml:space="preserve"> and </w:t></w:r>
       <w:hyperlink r:id="rId10"><w:r><w:t>Git</w:t></w:r><w:r><w:t>Hub</w:t></w:r></w:hyperlink></w:p>
  <w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "https://crop-yield.example.app" </w:instrText></w:r>
       <w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Live demo</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>
  <w:tbl>
    <w:tr><w:tc><w:p><w:r><w:t>French</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>fluent</w:t></w:r></w:p></w:tc></w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>English</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>intermediate</w:t></w:r></w:p></w:tc></w:tr>
  </w:tbl>
  <w:p><w:r><w:t>Ça marche avec des accents : é, è, à, ç.</w:t><w:tab/><w:t>After a tab.</w:t></w:r></w:p>
</w:body></w:document>"""

DOCX_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="mailto:amina@example.com" TargetMode="External"/>
  <Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://amina-portfolio.example.com/" TargetMode="External"/>
  <Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://github.com/amina-example" TargetMode="External"/>
</Relationships>"""

failures = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global failures
    failures += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""))


NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')
RELS = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{}</Relationships>'
TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"


def rel(rid: str, kind: str, target: str) -> str:
    return f'<Relationship Id="{rid}" Type="{TYPE}{kind}" Target="{target}"/>'


def shape(*paragraphs: str, ph: str = "") -> str:
    ps = "".join(f"<a:p><a:r><a:t>{t}</a:t></a:r></a:p>" for t in paragraphs)
    php = f'<p:nvSpPr><p:nvPr><p:ph type="{ph}"/></p:nvPr></p:nvSpPr>' if ph else ""
    return f"<p:sp>{php}<p:txBody>{ps}</p:txBody></p:sp>"


def slide(body: str, hidden: bool = False) -> str:
    return f'<p:sld {NS}{" show=\"0\"" if hidden else ""}><p:cSld><p:spTree>{body}</p:spTree></p:cSld></p:sld>'


def make_pptx(path: Path) -> None:
    """Three slides in the file, shown in the order 3, 1 (slide 2 hidden): text, table, chart, notes."""
    table = ("<p:graphicFrame><a:graphic><a:graphicData><a:tbl>"
             "<a:tr><a:tc><a:txBody><a:p><a:r><a:t>Model</a:t></a:r></a:p></a:txBody></a:tc>"
             "<a:tc><a:txBody><a:p><a:r><a:t>Size</a:t></a:r></a:p></a:txBody></a:tc></a:tr>"
             "<a:tr><a:tc><a:txBody><a:p><a:r><a:t>Q4_K_M</a:t></a:r></a:p></a:txBody></a:tc>"
             "<a:tc><a:txBody><a:p><a:r><a:t>0.99 GB</a:t></a:r></a:p></a:txBody></a:tc></a:tr>"
             "</a:tbl></a:graphicData></a:graphic></p:graphicFrame>")
    chart = ('<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
             'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart>'
             "<c:title><c:tx><c:rich><a:p><a:r><a:t>Writing speed</a:t></a:r></a:p></c:rich></c:tx></c:title>"
             "<c:plotArea><c:barChart><c:ser><c:tx><c:strRef><c:strCache><c:pt idx=\"0\"><c:v>tokens/s</c:v></c:pt></c:strCache></c:strRef></c:tx>"
             "<c:cat><c:strRef><c:strCache><c:pt idx=\"0\"><c:v>F16</c:v></c:pt><c:pt idx=\"1\"><c:v>Q4_K_M</c:v></c:pt></c:strCache></c:strRef></c:cat>"
             "<c:val><c:numRef><c:numCache><c:pt idx=\"0\"><c:v>31.2</c:v></c:pt><c:pt idx=\"1\"><c:v>69.6</c:v></c:pt></c:numCache></c:numRef></c:val>"
             "</c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>")
    notes = f'<p:notes {NS}><p:cSld><p:spTree>{shape("Slide picture", ph="sldImg")}{shape("Say: it runs offline.", ph="body")}{shape("3", ph="sldNum")}</p:spTree></p:cSld></p:notes>'
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("ppt/presentation.xml", f'<p:presentation {NS}><p:sldIdLst><p:sldId id="256" r:id="rId3"/>'
                   f'<p:sldId id="257" r:id="rId1"/><p:sldId id="258" r:id="rId2"/></p:sldIdLst></p:presentation>')
        z.writestr("ppt/_rels/presentation.xml.rels", RELS.format(
            rel("rId1", "slide", "slides/slide1.xml") + rel("rId2", "slide", "slides/slide2.xml") + rel("rId3", "slide", "slides/slide3.xml")))
        z.writestr("ppt/slides/slide1.xml", slide(shape("Results", "4-bit is 2.2× faster")))
        z.writestr("ppt/slides/_rels/slide1.xml.rels", RELS.format(rel("rId1", "chart", "../charts/chart1.xml")))
        z.writestr("ppt/slides/slide2.xml", slide(shape("Secret hidden slide"), hidden=True))
        z.writestr("ppt/slides/slide3.xml", slide(shape("SINO Edge", "Ça marche hors ligne") + table))
        z.writestr("ppt/slides/_rels/slide3.xml.rels", RELS.format(rel("rId1", "notesSlide", "../notesSlides/notesSlide1.xml")))
        z.writestr("ppt/charts/chart1.xml", chart)
        z.writestr("ppt/notesSlides/notesSlide1.xml", notes)


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)

        docx = tmp / "Amina CV.docx"
        with zipfile.ZipFile(docx, "w") as z:
            z.writestr("[Content_Types].xml", "<Types/>")
            z.writestr("word/document.xml", DOCX_BODY)
            z.writestr("word/_rels/document.xml.rels", DOCX_RELS)
        parts, unit = read_document(docx)
        text = " ".join(parts)
        check("docx: read as parts", unit == "part" and len(parts) == 1, f"{unit}, {len(parts)} part(s)")
        check("docx: link address after its words", "Portfolio (https://amina-portfolio.example.com/)" in text)
        check("docx: link split over two runs", "GitHub (https://github.com/amina-example)" in text)
        check("docx: email written once", text.count("amina@example.com") == 1)
        check("docx: Word field link", "Live demo (https://crop-yield.example.app)" in text)
        check("docx: table rows as 'cell: cell'", "French: fluent." in text and "English: intermediate." in text)
        check("docx: accents kept", "Ça marche avec des accents : é, è, à, ç." in text)
        check("docx: tab becomes a space", "ç. After a tab." in text)

        bad = tmp / "broken.docx"
        bad.write_text("not a zip")
        try:
            read_document(bad)
            check("docx: damaged file refused", False)
        except ValueError as e:
            check("docx: damaged file refused", "damaged" in str(e), str(e))

        pptx = tmp / "Talk.pptx"
        make_pptx(pptx)
        slides, unit = read_document(pptx)
        check("pptx: one text per shown slide, in show order", unit == "slide" and len(slides) == 2
              and slides[0].startswith("SINO Edge") and slides[1].startswith("Results"), repr(slides))
        check("pptx: hidden slide skipped", "Secret" not in " ".join(slides))
        check("pptx: accents kept", "Ça marche hors ligne" in slides[0])
        check("pptx: table row as 'a | b'", "Q4_K_M | 0.99 GB" in slides[0], slides[0])
        check("pptx: speaker notes, without slide picture or number", slides[0].endswith("Notes: Say: it runs offline.")
              and "Slide picture" not in slides[0], slides[0])
        check("pptx: chart numbers as words", "Chart: Writing speed. tokens/s: F16: 31.2, Q4_K_M: 69.6." in slides[1], slides[1])
        badp = tmp / "broken.pptx"
        badp.write_text("not a zip")
        try:
            read_document(badp)
            check("pptx: damaged file refused", False)
        except ValueError as e:
            check("pptx: damaged file refused", "damaged" in str(e), str(e))

        txt = tmp / "notes.txt"
        txt.write_text("Première ligne.\n\nSecond paragraph about BM25 search.\n", encoding="utf-8")
        parts, unit = read_document(txt)
        check("txt: UTF-8 with accents", parts == ["Première ligne. Second paragraph about BM25 search."] and unit == "part", repr(parts))

        win = tmp / "windows.txt"
        win.write_bytes("Résumé from Windows Notepad.\r\n\r\nLine two.".encode("cp1252"))
        parts, _ = read_document(win)
        check("txt: Windows encoding (cp1252)", parts == ["Résumé from Windows Notepad. Line two."], repr(parts))

        long = tmp / "long.md"
        paragraphs = [f"## Section {i}\n\nThis is paragraph {i}. " + "Words go here. " * 40 for i in range(12)]
        long.write_text("\n\n".join(paragraphs), encoding="utf-8")
        parts, _ = read_document(long)
        sizes = [len(p) for p in parts]
        check("md: long text cut into parts", len(parts) > 3 and max(sizes) <= PART_SIZE, f"{len(parts)} parts, longest {max(sizes)}")
        check("md: nothing lost", sum(" ".join(parts).count(f"paragraph {i}.") for i in range(12)) == 12)

        empty = tmp / "empty.txt"
        empty.write_text("   \n\n  ")
        check("txt: empty file gives no parts", read_document(empty)[0] == [])

    for name, ok in [("a.PDF", True), ("b.docx", True), ("c.md", True), ("d.txt", True), ("g.pptx", True), ("e.doc", False), ("h.ppt", False), ("f.png", False)]:
        try:
            check_supported(name)
            check(f"accepts {name}" if ok else f"refuses {name}", ok)
        except ValueError as e:
            check(f"accepts {name}" if ok else f"refuses {name}", not ok, str(e))
    check("sources of a PDF are pages, of a PowerPoint slides, others parts",
          unit_for("x.pdf") == "page" and unit_for("x.PPTX") == "slide" and unit_for("x.docx") == "part")

    print(f"\n{'All checks passed.' if not failures else f'{failures} check(s) failed.'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
