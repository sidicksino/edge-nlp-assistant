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
        use_mmap=False,                    # read weights into RAM so memory is measured honestly (D-21)
        verbose=False,
    )


@dataclass
class Generation:
    text: str
    tokens: int                # number of tokens the model generated
    seconds: float             # total time: reading the prompt + writing the answer
    first_token_seconds: float  # time until the first word appears (mostly prompt reading)

    @property
    def tokens_per_second(self) -> float:
        """PDF definition: generated tokens / total time."""
        return self.tokens / self.seconds if self.seconds > 0 else 0.0

    @property
    def writing_tokens_per_second(self) -> float:
        """Speed of writing only, after the first token (DECISIONS D-19)."""
        writing = self.seconds - self.first_token_seconds
        return (self.tokens - 1) / writing if self.tokens > 1 and writing > 0 else 0.0


def generate(llm: Llama, prompt: str) -> Generation:
    """Send one user message and return the answer with its timing.

    The answer is streamed so we can time the first token separately.
    """
    start = time.perf_counter()
    first_token_at = None
    parts = []
    for event in llm.create_chat_completion(
        messages=[{"role": "user", "content": prompt}],
        temperature=config.TEMPERATURE,
        max_tokens=config.MAX_TOKENS,
        stream=True,
    ):
        piece = event["choices"][0]["delta"].get("content")
        if piece:
            if first_token_at is None:
                first_token_at = time.perf_counter()
            parts.append(piece)
    end = time.perf_counter()

    text = "".join(parts).strip()
    tokens = len(llm.tokenize(text.encode("utf-8"), add_bos=False)) if text else 0
    return Generation(
        text=text,
        tokens=tokens,
        seconds=end - start,
        first_token_seconds=(first_token_at or end) - start,
    )
