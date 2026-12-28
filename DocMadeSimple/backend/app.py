def extract_text(image_bytes: bytes, line_mode: str = "reflow") -> str:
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

        if line_mode == "preserve":
        prompt_text = (
            "You are transcribing a photo of handwritten or printed Java/program code from a lab record. "
            "Output ONLY the code inside a single ```text code fence. "
            "Put every statement, '{', '}', ';', 'case ...:', and 'break;' on its own line with 2-space indentation "
            "matching the braces. Do not write two statements on the same line.Whatever you do,dont you dare give the text on a single line lengthy"
        )

    else:
        prompt_text = (
            "Transcribe all handwritten and printed text visible in this image. "
            "Do NOT preserve the physical line breaks from the photo inside paragraphs—"
            "reflow each paragraph into a single continuous line so it fills the full page width. "
            "Only start a new line for headings, bullet/numbered list items, or new paragraphs "
            "(separated by a blank line). Output only the transcribed text with no extra commentary."
        )

    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt_text},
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
    if line_mode != "preserve":
        extracted = reflow_paragraphs(extracted)
    return extracted or "[No readable text detected in this image.]"
