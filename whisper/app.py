"""Til AI — локальный сервис расшифровки речи (faster-whisper, CPU).

POST /transcribe  (multipart: file, language)  ->  {"text": "..."}
Аудио обрабатывается в памяти контейнера и не сохраняется.
"""
import os
import tempfile

from fastapi import FastAPI, File, Form, UploadFile
from faster_whisper import WhisperModel

MODEL_NAME = os.environ.get("WHISPER_MODEL", "small.en")
model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8", download_root="/models")
app = FastAPI()


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_NAME}


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...), language: str = Form("en")):
    suffix = os.path.splitext(file.filename or "")[1] or ".webm"
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        segments, _ = model.transcribe(tmp.name, language=language, vad_filter=True, beam_size=1)
        text = " ".join(s.text.strip() for s in segments)
    return {"text": text}
