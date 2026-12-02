"""Load a GGUF model on the CPU and generate text (PDF Steps 8 and 13)."""

import time
from dataclasses import dataclass
from pathlib import Path

from llama_cpp import Llama

from sino_edge import config


def load_llm(model_path: "str | Path" = config.DEFAULT_MODEL) -> Llama:
    """Load one of our GGUF files, CPU only, with the settings from config."""
    model_path = Path(model_path)
    if not model_path.exists():
        raise FileNotFoundError(f"Model file not found: {model_path}")
    return Llama(
        model_path=str(model_path),
        n_ctx=config.N_CTX,
        n_threads=config.N_THREADS,
        n_gpu_layers=config.N_GPU_LAYERS,  # 0 = no layers on the GPU
        offload_kqv=False,                 # keep the attention cache on the CPU
        op_offload=False,                  # do not send any operation to the GPU
        verbose=False,
    )


@dataclass
class Generation:
    text: str
    tokens: int      # number of tokens the model generated
    seconds: float   # time from request to full answer

    @property
    def tokens_per_second(self) -> float:
        return self.tokens / self.seconds if self.seconds > 0 else 0.0


def generate(llm: Llama, prompt: str) -> Generation:
    """Send one user message and return the answer with its timing."""
    start = time.perf_counter()
    result = llm.create_chat_completion(
        messages=[{"role": "user", "content": prompt}],
        temperature=config.TEMPERATURE,
        max_tokens=config.MAX_TOKENS,
    )
    seconds = time.perf_counter() - start
    return Generation(
        text=result["choices"][0]["message"]["content"].strip(),
        tokens=result["usage"]["completion_tokens"],
        seconds=seconds,
    )
