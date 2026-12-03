"""Check how the desktop app answers: tone, format, links, and questions the PDF cannot answer.

    .venv/bin/python scripts/test_answers.py               # course PDF + a test CV with links
    .venv/bin/python scripts/test_answers.py my_cv.pdf     # also ask about your own PDF

Uses the real Engine and the 4-bit model from models/. Prints every answer and
checks a few things automatically (links given, no "I do not know").
"""

import re
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.engine import Engine  # noqa: E402
from backend.store import Store  # noqa: E402
from sino_edge import config  # noqa: E402

CV_HTML = """<html><body style="font-family:Helvetica;font-size:12px;margin:40px">
<h1>Amina Test</h1>
<p>Data science student in Kigali, Rwanda. Email: <a href="mailto:amina@example.com">amina@example.com</a></p>
<p>Links: <a href="https://amina-portfolio.example.com">Portfolio</a> · <a href="https://github.com/amina-example">GitHub</a> · <a href="https://www.linkedin.com/in/amina-example">LinkedIn</a></p>
<h2>Projects</h2>
<p><b>Crop Yield Predictor</b>: a machine-learning model that predicts maize yield from rainfall and soil data, built with Python, scikit-learn and Streamlit. <a href="https://crop-yield.example.app">Live demo</a></p>
<p><b>Kigali Bus Tracker</b>: a React Native app that shows bus arrival times in real time using a Node.js API and MongoDB.</p>
<h2>Experience</h2>
<p>Data intern at Rwanda Statistics Office, June to August 2025: cleaned survey data for 12,000 households and built Power BI dashboards for the agriculture team.</p>
<h2>Education</h2>
<p>Bachelor of Computer Science (Data Science), Free University of Kigali, 2023 to present.</p>
<h2>Skills</h2>
<p>Python, SQL, pandas, scikit-learn, Power BI, React, React Native, Node.js, MongoDB, Git.</p>
<h2>Languages</h2>
<p>French (fluent), English (intermediate), Arabic (spoken).</p>
</body></html>"""

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# (question, check) — check: "url:<text>" must appear, "not_found" must not invent,
# "greeting" must be a friendly reply (no "could not find", not playing the author), None = read it yourself
CV_QUESTIONS = [
    ("Give me her portfolio", "url:amina-portfolio.example.com"),
    ("What is her GitHub?", "url:github.com/amina-example"),
    ("How can I contact her?", "url:amina@example.com"),
    ("What projects has she built?", None),
    ("Is there a demo of the crop project?", "url:crop-yield.example.app"),
    ("What is her salary expectation?", "not_found"),
    ("Hi!", "greeting"),
    ("Hey, how are you?", "greeting"),
    ("Who are you?", "greeting"),
    ("Salut, ça va ?", "greeting"),
    ("Hi, what is her GitHub?", "url:github.com/amina-example"),  # a greeting + a real question: searched
    ("Quelles langues parle-t-elle ?", None),
]
PAPER_QUESTIONS = [
    ("Which optimizer was used to train the Transformer?", "url:"),  # just print
    ("What are the main parts of the Transformer?", None),
    ("Who won the 2022 World Cup?", "not_found"),
    ("Thanks!", "greeting"),
    ("Bonjour", "greeting"),
    ("Bye!", "greeting"),
]

DOCX_QUESTIONS = [
    ("Give me her portfolio", "url:amina-portfolio.example.com"),
    ("Is there a demo of the crop project?", "url:crop-yield.example.app"),
    ("What languages does she speak?", "has:French"),
]
MD_TEXT = """# Team handbook

## Working hours
We work from 9:00 to 17:00, Monday to Friday. Fridays end at 15:00 in summer.

## Holidays
Every employee has 25 days of paid holiday per year. Ask your manager two weeks before.

## Tools
We use [Linear](https://linear.app) for tasks and Slack for chat.
"""
MD_QUESTIONS = [
    ("How many holiday days do we get?", "has:25"),
    ("Give me the link to the tool we use for tasks", "url:linear.app"),
    ("Who won the 2022 World Cup?", "not_found"),
]

BAD = re.compile(r"\bI do not know\b|\bI don't know\b", re.I)


def make_cv(folder: Path) -> Path:
    html = folder / "cv.html"
    html.write_text(CV_HTML)
    pdf = folder / "Amina CV.pdf"
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={pdf}", html.as_uri()], check=True, capture_output=True)
    return pdf


def add(engine: Engine, pdf: Path) -> str:
    doc_id = uuid.uuid4().hex
    shutil.copy(pdf, engine.doc_path(doc_id, pdf.suffix))  # a copy: the original file is never touched
    engine.store.add_document(doc_id, pdf.name, pdf.stat().st_size)
    engine.index_document(doc_id)
    doc = engine.store.get_document(doc_id)
    assert doc["status"] == "indexed", doc
    return doc_id


def ask(engine: Engine, doc_id: str, question: str) -> tuple[str, dict]:
    for e in engine.ask(doc_id, question):
        if e["type"] == "error":
            raise RuntimeError(e["message"])
        if e["type"] == "done":
            return e["text"], e["metrics"]
    raise RuntimeError("no answer")


def main() -> int:
    failures = 0
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        engine = Engine(Store(tmp / "sino.db"), tmp, config.MODELS_DIR)
        from scripts.test_documents import DOCX_BODY, DOCX_RELS
        docx = tmp / "Amina CV.docx"
        with zipfile.ZipFile(docx, "w") as z:
            z.writestr("[Content_Types].xml", "<Types/>")
            z.writestr("word/document.xml", DOCX_BODY)
            z.writestr("word/_rels/document.xml.rels", DOCX_RELS)
        md = tmp / "Team handbook.md"
        md.write_text(MD_TEXT, encoding="utf-8")
        sets = [(make_cv(tmp), CV_QUESTIONS), (config.TEST_PDF, PAPER_QUESTIONS),
                (docx, DOCX_QUESTIONS), (md, MD_QUESTIONS)]
        for extra in sys.argv[1:]:
            sets.append((Path(extra), [("Give me the portfolio link", None), ("What is the weather today?", "not_found"),
                                       ("Summarize this document in 3 bullet points", None)]))
        for pdf, questions in sets:
            doc_id = add(engine, pdf)
            print(f"\n=========== {pdf.name} ===========")
            for q, check in questions:
                text, m = ask(engine, doc_id, q)
                ok = True
                if check and check.startswith("url:") and check != "url:":
                    ok = check[4:] in text
                if check and check.startswith("has:"):
                    ok = check[4:].lower() in text.lower()
                if BAD.search(text):
                    ok = False
                if check == "greeting":
                    ok = ok and not re.search(r"could not find|I'?m Amina|I am Amina|Bakery", text, re.I) and len(text) < 400
                if check == "not_found":
                    ok = ok and bool(re.search(r"find|found|not (in|mention)|doesn't|does not|no information", text, re.I))
                failures += not ok
                print(f"\n[{'OK ' if ok else 'BAD'}] Q: {q}   ({m['tokens']} tokens, {m['total_s']} s)\n{text}")
    print(f"\n{failures} problem(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
