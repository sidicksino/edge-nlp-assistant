"""The desktop app's prompt.

The course benchmark keeps its one-line prompt (sino_edge.rag.build_prompt), so
results.csv stays comparable. The app uses this one instead: a system message
that sets the tone and the format, then the passages, any links in them, and the
question.
"""

import re

from sino_edge.document import Chunk

from backend.links import Link

# Answers can now have lists, so they need more room than the benchmark's 200 tokens.
APP_MAX_TOKENS = 512

SYSTEM = """You are SINO Edge, a friendly assistant that answers questions about the user's document "{doc}", using only the passages sent with each question.
- Never invent facts, numbers, names or links. Do not use general knowledge.
- Begin with the direct answer in a full sentence. Use Markdown: **bold** key terms, "- " lists for several items.
- If a link, email or phone number answers the question, write it out in full.
- If the passages do not answer the question, say you could not find it in "{doc}", say what this part of the document is about, and suggest a question about that part of the document (never repeat the user's question).
- Say "the document", never "the passages" or "the context".
- You are not the author of the document. When the document says "I", it means its author: answer about them in the third person.
- Reply in the language of the question."""

# Three short example turns. A 1.5B model copies examples much better than it
# follows a long list of rules (tested in scripts/test_answers.py).
_EXAMPLE_DOC = "Bakery handbook"
_EXAMPLES = [
    ("Passages from \"Bakery handbook\":\n\n[page 2] Opening hours: Monday to Friday 7:00-18:00, Saturday 8:00-14:00. "
     "Closed on Sunday. Products: sourdough bread, croissants and fruit tarts.\n\n"
     "Links in these passages:\n- Order online: https://bakery.example.com/order\n\nQuestion: What do they sell and can I order online?",
     "They sell three products:\n- **Sourdough bread**\n- **Croissants**\n- **Fruit tarts**\n\n"
     "Yes, you can order online at https://bakery.example.com/order."),
    ("Passages from \"Bakery handbook\":\n\n[page 2] Opening hours: Monday to Friday 7:00-18:00, Saturday 8:00-14:00. "
     "Closed on Sunday.\n\nQuestion: Who is the president of France?",
     "I could not find that in \"Bakery handbook\". This part of the document is about the **opening hours** of the bakery. "
     "You could ask, for example: *When is the bakery open on Saturday?*"),
    ("Passages from \"Bakery handbook\":\n\n[page 1] Welcome to the bakery team.\n\nQuestion: Thanks!",
     "You're welcome! Ask me anything else about \"Bakery handbook\"."),
]


def doc_title(doc_name: str) -> str:
    """ "Amina CV.docx" -> "Amina CV" """
    return re.sub(r"\.(pdf|docx|pptx|txt|md)$", "", doc_name, flags=re.I)


def build_messages(question: str, doc_name: str, sources: list[tuple[Chunk, float]],
                   links: list[Link], unit: str = "page") -> list[dict]:
    doc = doc_title(doc_name)
    passages = "\n\n".join(f"[{unit} {chunk.page}] {chunk.text}" for chunk, _ in sources)
    user = f"Passages from \"{doc}\":\n\n{passages}\n\n"
    if links:
        lines = "\n".join(f"- {l.text}: {l.url}" if l.text else f"- {l.url}" for l in links)
        user += f"Links in these passages:\n{lines}\n\n"
    user += f"Question: {question}"
    messages = [{"role": "system", "content": SYSTEM.format(doc=doc)}]
    for q, a in _EXAMPLES:
        messages += [{"role": "user", "content": q}, {"role": "assistant", "content": a}]
    messages.append({"role": "user", "content": user})
    return messages


def _plain(text: str) -> str:
    return re.sub(r"[\W_]+", " ", text).strip().lower()


# Words that exist only in the prompt's examples (the bakery). If one shows up in an
# answer while the document never mentions it, the model copied the example.
_EXAMPLE_WORDS = ("bakery", "croissant", "sourdough", "fruit tart")


def tidy_answer(text: str, question: str, context: str = "") -> str:
    """Final clean-up of an answer (the app shows this once the answer is complete).

    Drops a sentence when the small model
    - suggests the user's own question back ("You could ask: Who won the 2022 World Cup?"),
    - or borrows the prompt's example ("You could ask: When does the bakery close?").
    """
    q = _plain(question)
    seen = f"{context} {question}".lower()
    copied = [w for w in _EXAMPLE_WORDS if w not in seen]
    sentences = re.split(r"(?<=[.!?*])\s+", text)

    def drop(s: str) -> bool:
        echo = len(q) >= 4 and re.search(r"\bcould ask|\bpourriez demander|\bpeux demander", s, re.I) and q in _plain(s)
        return bool(echo) or any(w in s.lower() for w in copied)

    kept = [s for s in sentences if not drop(s)]
    if len(kept) == len(sentences) or not kept:
        return text
    return " ".join(kept).strip()


# --- Greetings and small talk (the examples use the real document's name) ---------------------------------------------------
# "Hello, how are you?" is not a question about the PDF. Searching the PDF for it
# made the model play the CV's author ("I'm Amina...") or say it found nothing,
# so such messages get their own short prompt, with no passages.

_SMALL_TALK = [
    r"h(i|ey|ello|ellow|owdy)( there)?", r"yo", r"greetings", r"good (morning|afternoon|evening|night|day)",
    r"how are (you|u)( doing)?( today)?", r"how is it going", r"how's it going", r"what'?s up", r"sup",
    r"how do you do", r"nice to meet you", r"who are (you|u)", r"what are you", r"what is your name", r"what'?s your name",
    r"what can (you|u) do", r"how can (you|u) help( me)?", r"help",
    r"thanks?( you)?( so much| a lot| very much)?", r"thx", r"ty", r"great", r"cool", r"ok(ay)?", r"perfect", r"nice",
    r"(good)?bye", r"see (you|ya)( later| soon)?", r"have a (nice|good) day",
    r"bonjour", r"bonsoir", r"salut", r"coucou", r"(ça|ca|tu) vas?", r"comment (ça|ca) va", r"comment vas[- ]tu", r"comment allez[- ]vous",
    r"qui es[- ]tu", r"qui êtes[- ]vous", r"tu es qui", r"que (peux|sais)[- ]tu faire", r"merci( beaucoup| bien)?", r"au revoir", r"à (plus|bientôt)",
    r"bonne (journée|soirée|nuit)", r"d'accord", r"super", r"parfait",
]
_SMALL_TALK_RE = re.compile(r"\b(" + "|".join(_SMALL_TALK) + r")\b", re.I)
_FILLER_RE = re.compile(r"\b(sino( edge)?|bot|assistant|friend|mate|bro|please|svp|stp|et toi|and you|you|toi|là|la|moi|me|again|today|aujourd'hui)\b", re.I)


def is_small_talk(message: str) -> bool:
    """True when the message is only a greeting, thanks, goodbye or "who are you"."""
    text = message.strip().lower()
    if not text or len(text) > 60:
        return False
    rest = _SMALL_TALK_RE.sub(" ", text)
    if rest == text:
        return False  # no greeting words at all
    rest = _FILLER_RE.sub(" ", rest)
    return not re.sub(r"[\W_]+", "", rest)  # nothing left but punctuation


SMALL_TALK_SYSTEM = """You are SINO Edge, a friendly assistant that answers questions about the user's document "{doc}". Everything runs offline on the user's computer.
The user is only chatting (a greeting, thanks, goodbye, or a question about you). Reply warmly in one or two short sentences, in the same language as the user's message.
You are not the author of the document. If asked what you can do, say you can summarize "{doc}", explain parts of it, and find names, numbers, dates and links in it. When it fits, invite the user to ask about "{doc}"."""

_SMALL_TALK_EXAMPLES = [
    ("Hey, how are you?", "I'm doing great, thanks for asking! What would you like to know about \"{doc}\"?"),
    ("Salut, ça va ?", "Ça va très bien, merci ! Que voulez-vous savoir sur « {doc} » ?"),
    ("Who are you?", "I'm **SINO Edge**, an assistant that reads \"{doc}\" with you, offline on your computer. "
     "I can summarize it, explain parts of it, or find names, numbers, dates and links in it."),
]


def small_talk_messages(message: str, doc_name: str) -> list[dict]:
    doc = doc_title(doc_name)
    messages = [{"role": "system", "content": SMALL_TALK_SYSTEM.format(doc=doc)}]
    for q, a in _SMALL_TALK_EXAMPLES:
        messages += [{"role": "user", "content": q}, {"role": "assistant", "content": a.format(doc=doc)}]
    messages.append({"role": "user", "content": message.strip()})
    return messages
