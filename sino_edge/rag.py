"""The full question-answering pipeline (PDF Step 13).

question -> search top-3 chunks -> build prompt -> LLM -> answer + sources
"""

from dataclasses import dataclass

from llama_cpp import Llama

from sino_edge import config
from sino_edge.document import Chunk
from sino_edge.llm import Generation, generate
from sino_edge.retrieval import Retriever


@dataclass
class Answer:
    question: str
    text: str
    sources: list[tuple[Chunk, float]]  # (chunk, similarity score), best first
    generation: Generation


def build_prompt(question: str, sources: list[tuple[Chunk, float]]) -> str:
    """Instruction, then the context (the best chunks), then the question."""
    context = "\n\n".join(chunk.text for chunk, _ in sources)
    rules = f"{config.PROMPT_RULES}\n\n" if config.USE_PROMPT_RULES else ""
    return (
        f"{config.INSTRUCTION}\n\n"
        f"{rules}"
        f"Context:\n{context}\n\n"
        f"Question: {question}"
    )


def answer_question(
    llm: Llama, retriever: Retriever, question: str, k: int = config.TOP_K
) -> Answer:
    sources = retriever.search(question, k)
    prompt = build_prompt(question, sources)
    generation = generate(llm, prompt)
    return Answer(question=question, text=generation.text,
                  sources=sources, generation=generation)
