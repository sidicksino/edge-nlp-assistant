"""PDF Step 8 — Test the quantized language model.

Loads one of our own GGUF files on the CPU and asks it one question.

Run from the project root, with the app venv active:
    python scripts/test_llm.py                    # uses the 4-bit model
    python scripts/test_llm.py models/<file>.gguf # any other model file

Done when: a readable answer is printed.
"""

import sys
import time
from pathlib import Path

# Let this script import the sino_edge package from the project root.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from llama_cpp import Llama  # noqa: E402

from sino_edge import config  # noqa: E402

QUESTION = "Explain quantization in one sentence."


def main() -> None:
    model_path = Path(sys.argv[1]) if len(sys.argv) > 1 else config.DEFAULT_MODEL
    if not model_path.exists():
        sys.exit(f"Model file not found: {model_path}")

    size_gb = model_path.stat().st_size / 1e9
    print(f"Model : {model_path.name} ({size_gb:.2f} GB)")
    print(f"Setup : CPU only, {config.N_THREADS} threads, context {config.N_CTX}")

    # 1. Load the model on the CPU.
    start = time.perf_counter()
    llm = Llama(
        model_path=str(model_path),
        n_ctx=config.N_CTX,
        n_threads=config.N_THREADS,
        n_gpu_layers=config.N_GPU_LAYERS,  # 0 = no layers on the GPU
        offload_kqv=False,                 # keep the attention cache on the CPU too
        op_offload=False,                  # do not send any operation to the GPU
        verbose=False,
    )
    load_s = time.perf_counter() - start
    print(f"Loaded in {load_s:.2f} s\n")

    # 2. Ask one question.
    print(f"Question: {QUESTION}")
    start = time.perf_counter()
    result = llm.create_chat_completion(
        messages=[{"role": "user", "content": QUESTION}],
        temperature=config.TEMPERATURE,
        max_tokens=config.MAX_TOKENS,
    )
    gen_s = time.perf_counter() - start

    answer = result["choices"][0]["message"]["content"].strip()
    tokens = result["usage"]["completion_tokens"]

    # 3. Show the answer and simple speed numbers.
    print(f"Answer  : {answer}\n")
    print(f"Generated {tokens} tokens in {gen_s:.2f} s "
          f"-> {tokens / gen_s:.1f} tokens/s")


if __name__ == "__main__":
    main()
