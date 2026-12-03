"""SQLite storage: documents, their chunks, and settings.

The embeddings of each document are kept next to it as one .npy file
(index/<doc_id>.npy), so loading a document for search is one fast read.
"""

import sqlite3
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

    def delete_document(self, doc_id: str) -> None:
        with self.lock, self._connect() as db:
            db.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            db.execute("DELETE FROM documents WHERE id=?", (doc_id,))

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

    # --- settings ----------------------------------------------------------
    def get_setting(self, key: str, default: str | None = None) -> str | None:
        with self._connect() as db:
            row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row[0] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self.lock, self._connect() as db:
            db.execute("INSERT INTO settings (key, value) VALUES (?, ?) "
                       "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))
