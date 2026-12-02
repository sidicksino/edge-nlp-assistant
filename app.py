"""SINO Edge dashboard (PDF Step 17).

Start it from the project root, with the app venv active:
    streamlit run app.py

Sidebar: choose a model file and see its size.
Tab 1 Chat           : upload a PDF, ask a question, see the answer and its sources.
Tab 2 Compare models : bar charts of results.csv (size, memory, speed, accuracy).
Tab 3 Live stats     : response time and speed of every question asked here.
"""

import csv
import hashlib
import io
import time
from datetime import datetime

import altair as alt
import pandas as pd
import streamlit as st

from sino_edge import config
from sino_edge.document import chunk_pages, read_pdf
from sino_edge.llm import load_llm
from sino_edge.rag import answer_question
from sino_edge.retrieval import Retriever, load_embedder

st.set_page_config(page_title="SINO Edge", page_icon="⚡", layout="wide")

# Fixed model order and colors, so a model always has the same color everywhere.
MODEL_ORDER = ["F16", "Q8_0", "Q4_K_M"]
MODEL_COLORS = ["#257de0", "#f47230", "#00b894"]  # blue, orange, aqua (validated set)
MODEL_LABELS = {"F16": "F16 (16-bit)", "Q8_0": "Q8_0 (8-bit)", "Q4_K_M": "Q4_K_M (4-bit)"}


# ---------------------------------------------------------------------------
# Cached resources: loaded once, then reused on every rerun
# ---------------------------------------------------------------------------
@st.cache_resource(show_spinner="Loading the embedding model (MiniLM)…")
def get_embedder():
    return load_embedder()


@st.cache_resource(show_spinner="Loading the language model on the CPU…", max_entries=1)
def get_llm(model_path: str):
    """Only one LLM stays in memory: choosing another model replaces it."""
    start = time.perf_counter()
    llm = load_llm(model_path)
    return llm, time.perf_counter() - start


@st.cache_resource(show_spinner="Reading, chunking and embedding the PDF…", max_entries=3)
def get_document(file_hash: str, _data: bytes):
    """Chunk and embed a PDF once. Cached by the file's hash."""
    pages = read_pdf(io.BytesIO(_data))
    chunks = chunk_pages(pages)
    retriever = Retriever(get_embedder(), chunks) if chunks else None
    return retriever, len(pages), len(chunks)


def text_color() -> str:
    """Chart text in a neutral ink that is readable in light and dark mode."""
    try:
        return "#efefef" if st.context.theme.type == "dark" else "#2b2b2b"
    except AttributeError:
        return "#888888"


def escape_markdown(text: str) -> str:
    """Show PDF text literally (no bold, links or math from stray symbols)."""
    for ch in "\\`*_{}[]<>()#+-!|$~":
        text = text.replace(ch, "\\" + ch)
    return text


def model_name(path) -> str:
    """Short name (F16 / Q8_0 / Q4_K_M) for a model file."""
    for name, known in config.MODEL_FILES.items():
        if path.name == known.name:
            return name
    return path.stem


def save_live_stat(row: dict) -> None:
    """Keep the stat in this session and append it to live_stats.csv (D-16)."""
    st.session_state.live_stats.append(row)
    is_new = not config.LIVE_STATS_FILE.exists()
    with open(config.LIVE_STATS_FILE, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row.keys()))
        if is_new:
            writer.writeheader()
        writer.writerow(row)


st.session_state.setdefault("live_stats", [])
st.session_state.setdefault("last_answer", None)

# ---------------------------------------------------------------------------
# Sidebar: model choice
# ---------------------------------------------------------------------------
with st.sidebar:
    st.title("⚡ SINO Edge")
    st.caption("Offline PDF question answering with a language model "
               "quantized by us (Qwen2.5-1.5B-Instruct, llama.cpp).")

    # F16, Q8_0, Q4_K_M first (in that order), then any other .gguf file.
    model_files = sorted(
        config.MODELS_DIR.glob("*.gguf"),
        key=lambda p: (MODEL_ORDER.index(model_name(p)) if model_name(p) in MODEL_ORDER
                       else len(MODEL_ORDER), p.name),
    )
    if not model_files:
        st.error(f"No .gguf model found in `{config.MODELS_DIR.name}/`.")
        st.stop()

    names = [model_name(p) for p in model_files]
    default = names.index("Q4_K_M") if "Q4_K_M" in names else 0
    current_model = st.selectbox(
        "Language model",
        options=names,
        index=default,
        format_func=lambda n: MODEL_LABELS.get(n, n),
    )
    model_path = model_files[names.index(current_model)]

    st.metric("File size", f"{model_path.stat().st_size / 1e9:.2f} GB")
    llm, load_s = get_llm(str(model_path))
    st.caption(f"`{model_path.name}`  \nLoaded in {load_s:.2f} s · CPU only · "
               f"{config.N_THREADS} threads · context {config.N_CTX}")
    search = ("hybrid (MiniLM + keyword BM25)" if config.SEARCH_MODE == "hybrid"
              else "semantic (MiniLM)")
    st.caption(f"Search: {search} · top {config.TOP_K} chunks")

chat_tab, compare_tab, live_tab = st.tabs(["💬 Chat", "📊 Compare models", "⏱️ Live stats"])

# ---------------------------------------------------------------------------
# Tab 1 — Chat
# ---------------------------------------------------------------------------
with chat_tab:
    st.subheader("Ask a question about your PDF")
    uploaded = st.file_uploader("Upload a PDF (text-based, not scanned)", type="pdf")

    data, doc_name, doc_hash = None, None, None
    if uploaded is not None:
        data, doc_name = uploaded.getvalue(), uploaded.name
    elif config.TEST_PDF.exists():
        if st.checkbox(f"Or use the sample document ({config.TEST_PDF.name})"):
            data, doc_name = config.TEST_PDF.read_bytes(), config.TEST_PDF.name

    if data is None:
        st.info("Upload a PDF to start.")
    else:
        doc_hash = hashlib.sha256(data).hexdigest()
        retriever, n_pages, n_chunks = get_document(doc_hash, data)
        if retriever is None:
            st.error("No text found in this PDF. It is probably a scan (images only).")
        else:
            st.success(f"**{doc_name}**: {n_pages} pages → {n_chunks} chunks "
                       f"({config.CHUNK_SIZE} characters, {config.CHUNK_OVERLAP} overlap)")

            with st.form("ask_form"):
                question = st.text_input("Your question",
                                         placeholder="e.g. How many attention heads does the Transformer use?")
                asked = st.form_submit_button("Ask", type="primary")

            if asked and question.strip():
                with st.spinner(f"Searching the document and asking {current_model}…"):
                    answer = answer_question(llm, retriever, question.strip())
                g = answer.generation
                st.session_state.last_answer = (answer, current_model, doc_name, doc_hash)
                save_live_stat({
                    "n": len(st.session_state.live_stats) + 1,
                    "time": datetime.now().strftime("%H:%M:%S"),
                    "model": current_model,
                    "question": answer.question,
                    "response_s": round(g.seconds, 2),
                    "first_token_s": round(g.first_token_seconds, 2),
                    "tokens": g.tokens,
                    "tokens_per_s": round(g.tokens_per_second, 1),
                    "writing_tokens_per_s": round(g.writing_tokens_per_second, 1),
                })
            elif asked:
                st.warning("Type a question first.")

    # Show the last answer only while the same document is open.
    last = st.session_state.last_answer
    if last and last[3] == doc_hash:
        answer, used_model, used_doc, _ = last
        g = answer.generation
        st.markdown(f"**Q:** {answer.question}")
        st.markdown(f"**Answer** ({used_model}): {answer.text}")
        c1, c2, c3 = st.columns(3)
        c1.metric("Response time", f"{g.seconds:.2f} s")
        c2.metric("Speed (tokens/s)", f"{g.tokens_per_second:.1f}",
                  help="Generated tokens ÷ total time (PDF definition)")
        c3.metric("Time to first word", f"{g.first_token_seconds:.2f} s",
                  help="Mostly the time spent reading the 3 chunks")
        with st.expander("Sources used", expanded=True):
            if config.SEARCH_MODE == "hybrid":
                st.caption("Ranked by meaning (MiniLM) and exact words (BM25) together; "
                           "the number is the MiniLM meaning score alone.")
            for rank, (chunk, score) in enumerate(answer.sources, start=1):
                st.markdown(f"**#{rank} · page {chunk.page}** · MiniLM similarity {score:.3f} "
                            f"(chunk {chunk.id} of {used_doc})")
                st.caption(escape_markdown(chunk.text))

# ---------------------------------------------------------------------------
# Tab 2 — Compare models
# ---------------------------------------------------------------------------
def bar_chart(df: pd.DataFrame, field: str, title: str, fmt: str, domain=None):
    y_scale = alt.Scale(domain=domain) if domain else alt.Scale(zero=True)
    base = alt.Chart(df, title=title).encode(
        x=alt.X("model:N", sort=MODEL_ORDER, title=None, axis=alt.Axis(labelAngle=0)),
        y=alt.Y(f"{field}:Q", title=None, scale=y_scale),
        tooltip=[alt.Tooltip("model:N", title="Model"),
                 alt.Tooltip(f"{field}:Q", title=title, format=fmt)],
    )
    bars = base.mark_bar(size=56, cornerRadiusTopLeft=4, cornerRadiusTopRight=4).encode(
        color=alt.Color("model:N", legend=None,
                        scale=alt.Scale(domain=MODEL_ORDER, range=MODEL_COLORS)))
    labels = base.mark_text(dy=-8, fontSize=13, color=text_color()).encode(text=alt.Text(f"{field}:Q", format=fmt))
    return (bars + labels).properties(height=260)


with compare_tab:
    st.subheader("Original vs 8-bit vs 4-bit")
    if not config.RESULTS_FILE.exists():
        st.info("No `results.csv` yet. Run `python scripts/benchmark.py <model>` first.")
    else:
        results = pd.read_csv(config.RESULTS_FILE)
        results = results.drop_duplicates(subset="model", keep="last")  # latest run per model
        results["order"] = results["model"].map({m: i for i, m in enumerate(MODEL_ORDER)})
        results = results.sort_values("order").drop(columns="order")
        by_model = results.set_index("model")

        if {"F16", "Q4_K_M"} <= set(by_model.index):
            f16, q4 = by_model.loc["F16"], by_model.loc["Q4_K_M"]
            m1, m2, m3, m4 = st.columns(4)
            vs = "4-bit (Q4_K_M) compared with the original 16-bit (F16)"
            m1.metric("Smaller file", f"{f16.file_size_gb / q4.file_size_gb:.1f}×", help=vs)
            m2.metric("Less memory", f"{f16.memory_mb / q4.memory_mb:.1f}×", help=vs)
            m3.metric("Faster writing",
                      f"{q4.writing_tokens_per_s / f16.writing_tokens_per_s:.1f}×", help=vs)
            gap = q4.accuracy_pct - f16.accuracy_pct
            m4.metric("4-bit accuracy", f"{q4.accuracy_pct:.0f}%",
                      delta=f"{gap:+.0f} pts vs F16" if gap else "same as F16",
                      delta_color="normal" if gap else "off",
                      delta_arrow="auto" if gap else "off")

        left, right = st.columns(2)
        left.altair_chart(bar_chart(results, "file_size_gb", "File size (GB)", ".2f"),
                          width="stretch")
        right.altair_chart(bar_chart(results, "memory_mb", "LLM memory (MB)", ",.0f"),
                           width="stretch")
        left.altair_chart(bar_chart(results, "writing_tokens_per_s",
                                    "Writing speed (tokens/s)", ".1f"),
                          width="stretch")
        right.altair_chart(bar_chart(results, "accuracy_pct", "Accuracy (% of 10 questions)",
                                     ".0f", domain=[0, 100]),
                           width="stretch")

        st.markdown("**Full results** (`results.csv`)")
        st.dataframe(
            results[["model", "file_size_gb", "load_time_s", "memory_mb", "tokens_per_s",
                     "writing_tokens_per_s", "avg_response_s", "avg_first_token_s",
                     "accuracy_pct", "retrieval_top3_pct"]].rename(columns={
                "model": "Model", "file_size_gb": "File size (GB)", "load_time_s": "Load (s)",
                "memory_mb": "LLM memory (MB)", "tokens_per_s": "Tokens/s (PDF)",
                "writing_tokens_per_s": "Writing tokens/s", "avg_response_s": "Avg response (s)",
                "avg_first_token_s": "Avg first token (s)", "accuracy_pct": "Accuracy (%)",
                "retrieval_top3_pct": "Retrieval top-3 (%)"}),
            hide_index=True, width="stretch",
        )
        st.caption("Measured on the laptop CPU (no GPU), same 10 questions, same threads. "
                   "Tokens/s (PDF) = generated tokens ÷ total time, which includes reading "
                   "the 3 chunks; writing tokens/s counts only the writing part. "
                   f"Search: {config.SEARCH_MODE} (see docs/DECISIONS.md D-22).")

# ---------------------------------------------------------------------------
# Tab 3 — Live stats
# ---------------------------------------------------------------------------
def line_chart(df: pd.DataFrame, field: str, title: str):
    """One thin line through every question, with a dot per question colored by model."""
    models = [m for m in MODEL_ORDER if m in set(df["model"])] + \
             [m for m in df["model"].unique() if m not in MODEL_ORDER]
    colors = [MODEL_COLORS[MODEL_ORDER.index(m)] if m in MODEL_ORDER else "#888888" for m in models]
    x = alt.X("n:Q", title="Question #", axis=alt.Axis(tickMinStep=1, format="d"))
    y = alt.Y(f"{field}:Q", title=None, scale=alt.Scale(zero=True))
    line = alt.Chart(df).mark_line(strokeWidth=2, color="#888888").encode(x=x, y=y)
    dots = alt.Chart(df).mark_circle(size=90, opacity=1).encode(
        x=x, y=y,
        color=alt.Color("model:N", title="Model", scale=alt.Scale(domain=models, range=colors),
                        legend=alt.Legend(orient="bottom")),
        tooltip=[alt.Tooltip("n:Q", title="Question #"), alt.Tooltip("model:N", title="Model"),
                 alt.Tooltip("question:N", title="Question"),
                 alt.Tooltip(f"{field}:Q", title=title)],
    )
    return (line + dots).properties(title=title)


with live_tab:
    st.subheader("Every question asked in this session")
    stats = st.session_state.live_stats
    if not stats:
        st.info("Ask a question in the Chat tab. Its response time and speed will appear here.")
    else:
        live = pd.DataFrame(stats)
        s1, s2, s3 = st.columns(3)
        s1.metric("Questions", len(live))
        s2.metric("Average response", f"{live.response_s.mean():.2f} s")
        s3.metric("Average speed (tokens/s)", f"{live.tokens_per_s.mean():.1f}")

        left, right = st.columns(2)
        left.altair_chart(line_chart(live, "response_s", "Response time (s)"),
                          width="stretch", height=320)
        right.altair_chart(line_chart(live, "tokens_per_s", "Speed (tokens/s)"),
                           width="stretch", height=320)
        st.dataframe(live, hide_index=True, width="stretch")
        if st.button("Clear live stats"):
            st.session_state.live_stats = []
            st.rerun()
