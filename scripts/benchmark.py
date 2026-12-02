"""PDF Step 15 — Benchmark ONE model version and add one row to results.csv.

Run from the project root, with the app venv active. Run each model in a
separate command so the memory measurement stays fair (PDF Step 16):

    python scripts/benchmark.py Q4_K_M
    python scripts/benchmark.py Q8_0
    python scripts/benchmark.py F16
    python scripts/benchmark.py models/<file>.gguf [path/to/document.pdf]

Options (for the answer-quality experiments, docs/DECISIONS.md D-22):
    --tests tests_holdout.csv   use another question file
    --out experiments.csv       write the summary row (and <name>_details.csv) elsewhere
    --label hybrid+rules        free text stored in the "setup" column
    --search semantic|hybrid    override config.SEARCH_MODE
    --rules on|off              override config.USE_PROMPT_RULES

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


def load_tests(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def contains(text: str, keyword: str) -> bool:
    """Case-insensitive keyword check that ignores thousands commas (32,000 = 32000)."""
    return keyword.lower().replace(",", "") in text.lower().replace(",", "")


def pop_option(args: list[str], name: str, default: str | None = None) -> str | None:
    """Remove "--name value" from args and return value."""
    if name in args:
        i = args.index(name)
        value = args[i + 1]
        del args[i:i + 2]
        return value
    return default


def append_csv(path: Path, rows: list[dict]) -> None:
    """Add rows to a CSV file, writing the header if the file is new."""
    is_new = not path.exists()
    with open(path, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        if is_new:
            writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    args = sys.argv[1:]
    tests_file = Path(pop_option(args, "--tests", str(config.TESTS_FILE)))
    out_file = Path(pop_option(args, "--out", str(config.RESULTS_FILE)))
    label = pop_option(args, "--label", "")
    search_mode = pop_option(args, "--search", config.SEARCH_MODE)
    rules = pop_option(args, "--rules", "on" if config.USE_PROMPT_RULES else "off")
    config.USE_PROMPT_RULES = rules == "on"
    details_file = (config.DETAILS_FILE if out_file == config.RESULTS_FILE
                    else out_file.with_name(out_file.stem + "_details.csv"))
    if not args:
        sys.exit(__doc__)
    name, model_path = resolve_model(args[0])
    pdf_path = Path(args[1]) if len(args) > 1 else config.TEST_PDF
    for p in (model_path, pdf_path, tests_file):
        if not p.exists():
            sys.exit(f"File not found: {p}")

    tests = load_tests(tests_file)
    file_size_gb = model_path.stat().st_size / 1e9
    print(f"Benchmark: {name} ({model_path.name}, {file_size_gb:.2f} GB)")
    print(f"Document : {pdf_path.name} | {tests_file.name}: {len(tests)} questions | "
          f"CPU only, {config.N_THREADS} threads")
    print(f"Search   : {search_mode} | prompt rules: {rules}\n")

    # 1. Chunks and embeddings (Steps 11-12). Same for every model.
    chunks = chunk_pages(read_pdf(str(pdf_path)))
    retriever = Retriever(load_embedder(), chunks, mode=search_mode)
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
        correct = contains(answer.text, keyword)
        retrieved = any(contains(c.text, keyword) for c, _ in answer.sources)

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
        "setup": label,
        "tests": tests_file.name,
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

    if out_file == config.RESULTS_FILE:
        # results.csv keeps its original columns (the dashboard reads it).
        row.pop("setup")
        row.pop("tests")
    else:
        for d in details:
            d["setup"] = label
    append_csv(out_file, [row])
    append_csv(details_file, details)

    print(f"\nResult row added to {out_file.name}:")
    for key, value in row.items():
        print(f"  {key:22} {value}")


if __name__ == "__main__":
    main()
