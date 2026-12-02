"""The server's web side: the API the website calls, the reply audio, and the website itself."""

import shutil
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.types import Scope

from .personas import PERSONAS
from .tutor import Tutor, TutorError, persona_view

MAX_UPLOAD_BYTES = 10 * 2**20  # a 30 s WAV at 16 kHz is about 1 MB


class NewSession(BaseModel):
    topic: str | None = None  # None means "surprise me"


class TypedTurn(BaseModel):
    text: str


class SpeakRequest(BaseModel):
    text: str
    topic: str


NOT_BUILT = r"""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VietTime</title>
<body style="font: 17px/1.5 -apple-system, system-ui, sans-serif; padding: 24px; max-width: 34em; margin: auto">
<h1>The server is running, but the website isn't built yet</h1>
<p>On your PC, open a second Command Prompt and run:</p>
<pre style="background: #eee; padding: 12px; border-radius: 8px">cd VietTime\web
npm install
npm run build</pre>
<p>Then reload this page. You only need to do this again after the website's code changes.</p>
</body>"""


class WebsiteFiles(StaticFiles):
    """The built website (web/dist).

    The page itself is always re-checked, so a rebuild shows up on the next reload. The scripts and styles have a
    fingerprint in their names, so the phone can keep those. Until the website is built, every page explains how.
    """

    def __init__(self, directory: Path):
        self.root = Path(directory)
        super().__init__(directory=self.root, html=True, check_dir=False)

    async def check_config(self) -> None:
        pass  # the folder only exists once the website is built; get_response covers the time before

    async def get_response(self, path: str, scope: Scope):
        if not (self.root / "index.html").exists():
            return HTMLResponse(NOT_BUILT, status_code=503, headers={"Cache-Control": "no-store"})
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return response


def create_app(tutor: Tutor, info: dict, web_dir: Path | None = None, ca_cert: Path | None = None) -> FastAPI:
    app = FastAPI(title="VietTime")
    # Only reachable on the home network. Any origin is allowed so the setup page on http:// can check
    # whether the https:// address works yet, and so a future app build can call the same API.
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

    @app.exception_handler(TutorError)
    async def tutor_error(_: Request, e: TutorError):
        return JSONResponse({"detail": e.message}, status_code=e.status)

    @app.get("/api/health")
    def health():
        return {"ok": True, **info}

    @app.get("/api/topics")
    def topics():
        return [persona_view(p) for p in PERSONAS.values()]

    @app.post("/api/sessions")
    def new_session(body: NewSession):
        return tutor.new_session(body.topic)

    @app.get("/api/sessions")
    def sessions():
        return tutor.sessions()

    @app.get("/api/sessions/{session_id}")
    def session(session_id: int):
        return tutor.transcript(session_id)

    @app.post("/api/sessions/{session_id}/open")
    def open_session(session_id: int):
        return tutor.open(session_id)

    @app.post("/api/sessions/{session_id}/turns")
    def spoken_turn(session_id: int, audio: UploadFile = File(...)):
        suffix = Path(audio.filename or "turn.wav").suffix or ".wav"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            shutil.copyfileobj(audio.file, tmp, length=2**16)
            path = Path(tmp.name)
        try:
            if path.stat().st_size > MAX_UPLOAD_BYTES:
                raise HTTPException(413, "That recording is too long.")
            return tutor.hear(session_id, path)
        finally:
            path.unlink(missing_ok=True)  # Austin's voice is never kept

    @app.post("/api/sessions/{session_id}/turns/text")
    def typed_turn(session_id: int, body: TypedTurn):
        return tutor.read(session_id, body.text)

    @app.post("/api/sessions/{session_id}/end")
    def end_session(session_id: int):
        return tutor.end(session_id)

    @app.post("/api/speak")
    def speak(body: SpeakRequest):
        return {"audio_url": tutor.speak(body.text, body.topic)}

    @app.get("/setup/viettime-ca.crt")
    def ca_certificate():
        # The content type makes iPhone Safari offer to install it as a profile.
        if ca_cert is None or not ca_cert.exists():
            raise HTTPException(404, "This server runs without https, so there's no certificate to install.")
        return FileResponse(ca_cert, media_type="application/x-x509-ca-cert", filename="VietTime.crt")

    app.mount("/audio", StaticFiles(directory=tutor.audio_dir), name="audio")

    # The website goes last, so /api and /audio win.
    if web_dir is not None:
        app.mount("/", WebsiteFiles(web_dir), name="website")
    return app
