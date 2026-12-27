"""
DocMadeSimple — Lightweight Flask Backend (Handwritten Notes to Text)
---------------------------------------------------------------------
Provides:
  - GET  /health  -> Quick status check
  - POST /ocr     -> Handwriting OCR via Vision API + saves result to SQLite
  - GET  /scans   -> Returns the last 20 saved scans from SQLite

Quick Start (using the existing virtual environment):
  export OCR_API_KEY="your_api_key_here"
  ./venv/bin/python app.py
  # Server runs on [https://docmadesimple.onrender.com](https://docmadesimple.onrender.com)
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import sqlite3
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, request
from flask_cors import CORS
from PIL import Image, ImageOps, UnidentifiedImageError


# ---------------------------------------------------------------------------
# 1. App Configuration & SQLite Database Setup
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "scanner.db"

MAX_UPLOAD_MB = 16
MAX_IMAGE_EDGE = 1800

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024

# Allow requests from local frontend files (file://, Live Server, localhost)
CORS(app)


def get_db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create the scans table if it does not already exist."""
    with get_db_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mode TEXT NOT NULL,
                filename TEXT NOT NULL,
                extracted_text TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def save_scan(mode: str, filename: str, extracted_text: str) -> int:
    """Insert one OCR scan result into SQLite and return its new ID."""
    created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with get_db_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO scans (mode, filename, extracted_text, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (mode, filename, extracted_text, created_at),
        )
        conn.commit()
        return int(cursor.lastrowid)


def fetch_recent_scans(limit: int = 20) -> list[dict]:
    """Return the most recent saved scans ordered newest-first."""
    with get_db_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, mode, filename, extracted_text, created_at
            FROM scans
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


# ---------------------------------------------------------------------------
# 2. Image Utility Helpers
# ---------------------------------------------------------------------------
def load_normalized_image(image_bytes: bytes) -> Image.Image:
    """Decode bytes with Pillow, fix phone EXIF rotation, and cap max size."""
    img = Image.open(io.BytesIO(image_bytes))
    img = ImageOps.exif_transpose(img).convert("RGB")

    w, h = img.size
    longest = max(w, h)
    if longest > MAX_IMAGE_EDGE:
        scale = MAX_IMAGE_EDGE / longest
        img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
    return img


def image_to_jpeg_bytes(img: Image.Image, quality: int = 88) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 3. Handwriting OCR Helper (Configure via OCR_API_KEY / OCR_MODEL)
# ---------------------------------------------------------------------------
_LIST_ITEM_RE = re.compile(r"^\s*(?:[-*•–—]|\d+[.)]|[a-zA-Z][.)])\s+")


def reflow_paragraphs(text: str) -> str:
    """
    Join artificial mid-paragraph line breaks copied from narrow photos so
    text flows cleanly across the full width of the editor, PDF, and JPG.
    Keeps blank lines, headings, colons, and bullet/numbered lists intact.
    """
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        return ""

    blocks = re.split(r"\n\s*\n", text)
    cleaned_blocks = []

    for block in blocks:
        lines = [line.strip() for line in block.split("\n") if line.strip()]
        if len(lines) <= 1:
            cleaned_blocks.append("\n".join(lines))
            continue

        merged = [lines[0]]
        for line in lines[1:]:
            prev = merged[-1]
            is_list = bool(_LIST_ITEM_RE.match(line))
            prev_is_list = bool(_LIST_ITEM_RE.match(prev))
            prev_ends_block = prev.endswith((":", ".", "!", "?"))
            # Preserve short standalone heading lines (no ending punctuation)
            prev_looks_heading = (
                len(prev) <= 40
                and not prev.endswith((",", ";", "-"))
                and prev[0].isupper()
                and line[0].isupper()
                and not prev_is_list
                and prev.count(" ") <= 5
            )

            if is_list or prev_ends_block or prev_looks_heading:
                merged.append(line)
            elif prev.endswith("-") and len(prev) > 1 and prev[-2].isalpha():
                # Rejoin hyphenated word split across two handwritten lines
                merged[-1] = prev[:-1] + line
            else:
                merged[-1] = f"{prev} {line}"

        cleaned_blocks.append("\n".join(merged))

    return "\n\n".join(cleaned_blocks)


def extract_text(image_bytes: bytes) -> str:
    """
    Extract handwritten or printed text from image bytes using the configured
    Vision API (Google Gemini Flash by default).

    Raises:
        UnidentifiedImageError / ValueError: if bytes are not a valid image.
        RuntimeError: if OCR_API_KEY is missing or the upstream API fails.
    """
    api_key = os.getenv("OCR_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "OCR_API_KEY is not set on the backend server. "
            "Set OCR_API_KEY in your terminal before running `python app.py`."
        )

    img = load_normalized_image(image_bytes)
    jpeg_b64 = base64.b64encode(image_to_jpeg_bytes(img, quality=88)).decode("ascii")

    model = os.getenv("OCR_MODEL", "gemini-2.5-flash").strip()
    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )

    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            "Transcribe all handwritten and printed text visible in this image. "
                            "Do NOT preserve the physical line breaks from the photo inside paragraphs—"
                            "reflow each paragraph into a single continuous line so it fills the full page width. "
                            "Only start a new line for headings, bullet/numbered list items, or new paragraphs "
                            "(separated by a blank line). Output only the transcribed text with no extra commentary."
                        )
                    },
                    {
                        "inline_data": {
                            "mime_type": "image/jpeg",
                            "data": jpeg_b64,
                        }
                    },
                ]
            }
        ],
        "generationConfig": {"temperature": 0.1},
    }

    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Vision API error ({err.code}): {detail[:200]}") from err
    except urllib.error.URLError as err:
        raise RuntimeError(f"Could not reach OCR API: {err.reason}") from err

    candidates = data.get("candidates") or []
    if not candidates:
        raise RuntimeError("OCR API returned no text candidates for this image.")

    parts = candidates[0].get("content", {}).get("parts") or []
    extracted = "\n".join(part.get("text", "") for part in parts if part.get("text")).strip()
    extracted = reflow_paragraphs(extracted)
    return extracted or "[No readable text detected in this image.]"


# ---------------------------------------------------------------------------
# 4. HTTP Routes
# ---------------------------------------------------------------------------
@app.get("/health")
def health():
    """Quick health check for frontend/manual testing."""
    return jsonify({"status": "ok"})


@app.post("/ocr")
def ocr_endpoint():
    """Accept an uploaded image, extract text, save to SQLite, and return JSON."""
    file = request.files.get("image")
    if file is None or file.filename == "":
        return jsonify({"error": "Missing multipart form field 'image'."}), 400

    mode = (request.form.get("mode") or "handwriting").strip()
    image_bytes = file.read()
    if not image_bytes:
        return jsonify({"error": "Uploaded image file is empty."}), 400

    try:
        text = extract_text(image_bytes)
    except (UnidentifiedImageError, ValueError):
        return jsonify({"error": "Could not decode image. Upload a valid JPG, PNG, or WebP."}), 400
    except RuntimeError as err:
        status_code = 503 if "OCR_API_KEY is not set" in str(err) else 502
        return jsonify({"error": str(err)}), status_code

    scan_id = save_scan(mode=mode, filename=file.filename, extracted_text=text)
    return jsonify({"id": scan_id, "text": text})


@app.get("/scans")
def list_scans_endpoint():
    """Return the last 20 saved OCR scans as JSON."""
    return jsonify({"scans": fetch_recent_scans(limit=20)})


@app.errorhandler(413)
def handle_large_file(_err):
    return jsonify({"error": f"Image is too large (max {MAX_UPLOAD_MB} MB)."}), 413


# Initialize SQLite database table on startup
init_db()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
