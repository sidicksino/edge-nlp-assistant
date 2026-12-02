"""PDF Step 15 — Benchmark ONE model version and add one row to results.csv.

Run from the project root, with the app venv active. Run each model in a
separate command so the memory measurement stays fair (PDF Step 16):

    python scripts/benchmark.py Q4_K_M
    python scripts/benchmark.py Q8_0
    python scripts/benchmark.py F16
    python scripts/benchmark.py models/<file>.gguf [path/to/document.pdf]

Done when: one run adds one row to results.csv.

What is measured (PDF Choice 9 + DECISIONS D-15, D-19, D-20):
  file size, load time, memory, speed (tokens/s), accuracy (% keyword hits),
  plus time-to-first-token, writing speed, and the MiniLM top-3 retrieval check.
"""

import csv
import platform
import resource
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psutil  # noqa: E402

from sino_edge import config  # noqa: E402
from sino_edge.document import chunk_pages, read_pdf  # noqa: E402
from sino_edge.llm import load_llm  # noqa: E402
from sino_edge.rag import answer_question  # noqa: E402
from sino_edge.retrieval import Retriever, load_embedder  # noqa: E402

MB = 1024 * 1024


def resolve_model(arg: str) -> tuple[str, Path]:
    """Accept a short name (Q4_K_M, Q8_0, F16) or a path to a .gguf file."""
    if arg.upper() in config.MODEL_FILES:
        return arg.upper(), config.MODEL_FILES[arg.upper()]
    path = Path(arg)
    for name, known in config.MODEL_FILES.items():
        if path.resolve() == known.resolve():
            return name, known
    return path.stem, path


def rss_mb() -> float:
    """Memory the process is using right now (resident set size)."""
    return psutil.Process().memory_info().rss / MB


def peak_rss_mb() -> float:
    """Highest memory the process has used so far."""
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    # macOS reports bytes, Linux reports kilobytes.
    return peak / MB if platform.system() == "Darwin" else peak / 1024


def load_tests() -> list[dict]:
    with open(config.TESTS_FILE, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def append_csv(path: Path, rows: list[dict]) -> None:
    """Add rows to a CSV file, writing the header if the file is new."""
    is_new = not path.exists()
    with open(path, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        if is_new:
            writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    name, model_path = resolve_model(sys.argv[1])
    pdf_path = Path(sys.argv[2]) if len(sys.argv) > 2 else config.TEST_PDF
    for p in (model_path, pdf_path, config.TESTS_FILE):
        if not p.exists():
            sys.exit(f"File not found: {p}")

    tests = load_tests()
    file_size_gb = model_path.stat().st_size / 1e9
    print(f"Benchmark: {name} ({model_path.name}, {file_size_gb:.2f} GB)")
    print(f"Document : {pdf_path.name} | {len(tests)} questions | "
          f"CPU only, {config.N_THREADS} threads\n")

    # 1. Chunks and embeddings (Steps 11-12). Same for every model.
    chunks = chunk_pages(read_pdf(str(pdf_path)))
    retriever = Retriever(load_embedder(), chunks)
    rss_before_llm = rss_mb()

    # 2. Load the LLM on the CPU and time it.
    start = time.perf_counter()
    llm = load_llm(model_path)
    load_s = time.perf_counter() - start
    print(f"Loaded in {load_s:.2f} s\n")

    # 3. Run the full Q&A for each question.
    details = []
    for i, test in enumerate(tests, start=1):
        keyword = test["keyword"].strip()
        answer = answer_question(llm, retriever, test["question"])
        g = answer.generation
        correct = keyword.lower() in answer.text.lower()
        retrieved = any(keyword.lower() in c.text.lower() for c, _ in answer.sources)

        print(f"[{i:2}/{len(tests)}] {'OK  ' if correct else 'MISS'} "
              f"{g.seconds:5.2f} s  {g.tokens:3} tok  "
              f"(chunk found: {'yes' if retrieved else 'no '})  {test['question']}")
        print(f"         -> {answer.text[:150]}")

        details.append({
            "model": name,
            "question": test["question"],
            "keyword": keyword,
            "answer": answer.text,
            "correct": correct,
            "keyword_in_top3_chunks": retrieved,
            "response_s": round(g.seconds, 3),
            "first_token_s": round(g.first_token_seconds, 3),
            "tokens": g.tokens,
        })

    # 4. Memory, measured after the model has worked (PDF Step 15).
    rss_after = rss_mb()

    # 5. Summary numbers.
    n = len(details)
    total_tokens = sum(d["tokens"] for d in details)
    total_time = sum(d["response_s"] for d in details)
    total_first = sum(d["first_token_s"] for d in details)
    writing_tokens = sum(max(d["tokens"] - 1, 0) for d in details)

    row = {
        "model": name,
        "file": model_path.name,
        "file_size_gb": round(file_size_gb, 3),
        "load_time_s": round(load_s, 2),
        "memory_mb": round(rss_after - rss_before_llm),   # memory added by the LLM
        "process_memory_mb": round(rss_after),            # whole app incl. MiniLM
        "peak_memory_mb": round(peak_rss_mb()),
        "tokens_per_s": round(total_tokens / total_time, 2),          # PDF definition
        "writing_tokens_per_s": round(writing_tokens / (total_time - total_first), 2)
        if total_time > total_first else 0,
        "avg_response_s": round(total_time / n, 2),
        "avg_first_token_s": round(total_first / n, 2),
        "accuracy_pct": round(100 * sum(d["correct"] for d in details) / n, 1),
        "retrieval_top3_pct": round(100 * sum(d["keyword_in_top3_chunks"] for d in details) / n, 1),
        "questions": n,
        "threads": config.N_THREADS,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
    }

    append_csv(config.RESULTS_FILE, [row])
    append_csv(config.DETAILS_FILE, details)

    print("\nResult row added to results.csv:")
    for key, value in row.items():
        print(f"  {key:22} {value}")


if __name__ == "__main__":
    main()
