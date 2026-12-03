"""Check that Word (.docx) and text (.txt, .md) files are read correctly.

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

    for name, ok in [("a.PDF", True), ("b.docx", True), ("c.md", True), ("d.txt", True), ("e.doc", False), ("f.png", False)]:
        try:
            check_supported(name)
            check(f"accepts {name}" if ok else f"refuses {name}", ok)
        except ValueError as e:
            check(f"accepts {name}" if ok else f"refuses {name}", not ok, str(e))
    check("sources of a PDF are pages, others parts", unit_for("x.pdf") == "page" and unit_for("x.docx") == "part")

    print(f"\n{'All checks passed.' if not failures else f'{failures} check(s) failed.'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
