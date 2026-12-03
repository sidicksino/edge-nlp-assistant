"""SQLite storage: documents, their chunks, and settings.

The embeddings of each document are kept next to it as one .npy file
(index/<doc_id>.npy), so loading a document for search is one fast read.
"""

import json
import sqlite3
import uuid
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    pages INTEGER NOT NULL DEFAULT 0,
    chunks INTEGER NOT NULL DEFAULT 0,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    added REAL NOT NULL,
    status TEXT NOT NULL,          -- indexing | indexed | failed
    progress INTEGER NOT NULL DEFAULT 0,
    error TEXT
);
CREATE TABLE IF NOT EXISTS chunks (
    doc_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    page INTEGER NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (doc_id, idx)
);
CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    created REAL NOT NULL,
    updated REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL,
    role TEXT NOT NULL,            -- user | assistant
    text TEXT NOT NULL,
    sources TEXT,                  -- JSON list (assistant only)
    metrics TEXT,                  -- JSON object (assistant only)
    created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

DOC_FIELDS = ("id", "name", "pages", "chunks", "size_bytes", "added", "status", "progress", "error")


class Store:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.lock = threading.Lock()  # one writer at a time; indexing runs in a thread
        with self._connect() as db:
            db.executescript(SCHEMA)
            # The app was closed while indexing: that work is lost, say so clearly.
            db.execute("UPDATE documents SET status='failed', error='Indexing was interrupted. Import the PDF again.' "
                       "WHERE status='indexing'")

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db_path, timeout=10)

    # --- documents ---------------------------------------------------------
    def add_document(self, doc_id: str, name: str, size_bytes: int) -> dict:
        with self.lock, self._connect() as db:
            db.execute("INSERT INTO documents (id, name, size_bytes, added, status) VALUES (?, ?, ?, ?, 'indexing')",
                       (doc_id, name, size_bytes, time.time()))
        return self.get_document(doc_id)

    def update_document(self, doc_id: str, **fields) -> None:
        cols = ", ".join(f"{k}=?" for k in fields)
        with self.lock, self._connect() as db:
            db.execute(f"UPDATE documents SET {cols} WHERE id=?", (*fields.values(), doc_id))

    def get_document(self, doc_id: str) -> dict | None:
        with self._connect() as db:
            row = db.execute(f"SELECT {', '.join(DOC_FIELDS)} FROM documents WHERE id=?", (doc_id,)).fetchone()
        return dict(zip(DOC_FIELDS, row)) if row else None

    def list_documents(self) -> list[dict]:
        with self._connect() as db:
            rows = db.execute(f"SELECT {', '.join(DOC_FIELDS)} FROM documents ORDER BY added DESC").fetchall()
        return [dict(zip(DOC_FIELDS, r)) for r in rows]

    def delete_document(self, doc_id: str) -> int:
        """Delete a document with its chunks and its chats. Returns the number of chats deleted."""
        with self.lock, self._connect() as db:
            chat_ids = [r[0] for r in db.execute("SELECT id FROM chats WHERE doc_id=?", (doc_id,))]
            db.executemany("DELETE FROM messages WHERE chat_id=?", [(c,) for c in chat_ids])
            db.execute("DELETE FROM chats WHERE doc_id=?", (doc_id,))
            db.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            db.execute("DELETE FROM documents WHERE id=?", (doc_id,))
        return len(chat_ids)

    # --- chunks ------------------------------------------------------------
    def save_chunks(self, doc_id: str, chunks: list[tuple[int, int, str]]) -> None:
        """chunks = [(idx, page, text), ...]"""
        with self.lock, self._connect() as db:
            db.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            db.executemany("INSERT INTO chunks (doc_id, idx, page, text) VALUES (?, ?, ?, ?)",
                           [(doc_id, i, p, t) for i, p, t in chunks])

    def load_chunks(self, doc_id: str) -> list[tuple[int, int, str]]:
        with self._connect() as db:
            return db.execute("SELECT idx, page, text FROM chunks WHERE doc_id=? ORDER BY idx", (doc_id,)).fetchall()

    # --- chats --------------------------------------------------------------
    def create_chat(self, doc_id: str, title: str) -> str:
        chat_id, now = uuid.uuid4().hex, time.time()
        with self.lock, self._connect() as db:
            db.execute("INSERT INTO chats (id, title, doc_id, created, updated) VALUES (?, ?, ?, ?, ?)",
                       (chat_id, title, doc_id, now, now))
        return chat_id

    def add_message(self, chat_id: str, role: str, text: str,
                    sources: list | None = None, metrics: dict | None = None, created: float | None = None) -> str:
        msg_id, now = uuid.uuid4().hex, created or time.time()
        with self.lock, self._connect() as db:
            db.execute("INSERT INTO messages (id, chat_id, role, text, sources, metrics, created) "
                       "VALUES (?, ?, ?, ?, ?, ?, ?)",
                       (msg_id, chat_id, role, text, json.dumps(sources) if sources is not None else None,
                        json.dumps(metrics) if metrics is not None else None, now))
            db.execute("UPDATE chats SET updated=? WHERE id=?", (now, chat_id))
        return msg_id

    def list_chats(self) -> list[dict]:
        """Newest first, with the document name and the last answer as a preview."""
        with self._connect() as db:
            rows = db.execute("""
                SELECT c.id, c.title, c.doc_id, d.name, c.updated,
                       (SELECT text FROM messages m WHERE m.chat_id=c.id AND m.role='assistant'
                        ORDER BY m.created DESC LIMIT 1)
                FROM chats c LEFT JOIN documents d ON d.id=c.doc_id
                ORDER BY c.updated DESC""").fetchall()
        return [dict(zip(("id", "title", "doc_id", "doc_name", "updated", "preview"), r)) for r in rows]

    def get_chat(self, chat_id: str) -> dict | None:
        with self._connect() as db:
            row = db.execute("SELECT id, title, doc_id, updated FROM chats WHERE id=?", (chat_id,)).fetchone()
            if row is None:
                return None
            msgs = db.execute("SELECT id, role, text, sources, metrics, created FROM messages "
                              "WHERE chat_id=? ORDER BY created", (chat_id,)).fetchall()
        chat = dict(zip(("id", "title", "doc_id", "updated"), row))
        chat["messages"] = [{"id": m[0], "role": m[1], "text": m[2],
                             "sources": json.loads(m[3]) if m[3] else None,
                             "metrics": json.loads(m[4]) if m[4] else None, "created": m[5]} for m in msgs]
        return chat

    def delete_chat(self, chat_id: str) -> bool:
        with self.lock, self._connect() as db:
            db.execute("DELETE FROM messages WHERE chat_id=?", (chat_id,))
            return db.execute("DELETE FROM chats WHERE id=?", (chat_id,)).rowcount > 0

    def recent_answers(self, limit: int = 20) -> list[dict]:
        """Last answers with their question and timings (Performance screen)."""
        with self._connect() as db:
            rows = db.execute("""
                SELECT a.created, a.metrics,
                       (SELECT q.text FROM messages q WHERE q.chat_id=a.chat_id AND q.role='user'
                        AND q.created<=a.created ORDER BY q.created DESC LIMIT 1)
                FROM messages a WHERE a.role='assistant' AND a.metrics IS NOT NULL
                ORDER BY a.created DESC LIMIT ?""", (limit,)).fetchall()
        return [{"created": r[0], "question": r[2], **json.loads(r[1])} for r in rows]

    # --- settings ----------------------------------------------------------
    def get_setting(self, key: str, default: str | None = None) -> str | None:
        with self._connect() as db:
            row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row[0] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self.lock, self._connect() as db:
            db.execute("INSERT INTO settings (key, value) VALUES (?, ?) "
                       "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))
