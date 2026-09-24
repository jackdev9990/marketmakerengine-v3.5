#!/usr/bin/env python3
# Kokoro-82M TTS for the squawk: the voice that sounds like a person.
# Same HTTP contract as piper.http_server (GET /info, POST /synthesize {text, voice,
# length_scale}) so the app client (src/news/piper.ts) speaks to either engine unchanged.
# Loopback only, like Piper - never proxied. length_scale (piper: higher = slower) maps to
# Kokoro speed (higher = faster), so the desk speed slider keeps its meaning.
# A voice name this engine does not know (a Piper model name from a saved config, say)
# falls back to the default below rather than 500-ing: an engine swap must never silence
# a desk that has not picked a Kokoro voice yet.
import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

MODEL = "/opt/kokoro/kokoro-v1.0.int8.onnx"
VOICES = "/opt/kokoro/voices.bin"
DEFAULT_VOICE = "am_michael"

_tts = Kokoro(MODEL, VOICES)
_lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("content-type", ctype)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/info":
            self._send(200, b'{"ok":true,"engine":"kokoro"}')
        else:
            self._send(404, b"{}")

    def do_POST(self):
        if self.path != "/synthesize":
            return self._send(404, b"{}")
        n = int(self.headers.get("content-length") or 0)
        try:
            req = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return self._send(400, b"{}")
        text = (req.get("text") or "").strip()
        if not text:
            return self._send(400, b"{}")
        voice = req.get("voice") or DEFAULT_VOICE
        if not voice.startswith(("af_", "am_", "bf_", "bm_")):
            voice = DEFAULT_VOICE
        speed = 1.0 / max(0.7, min(1.3, float(req.get("length_scale") or 1)))
        with _lock:
            samples, rate = _tts.create(text, voice=voice, speed=speed, lang="en-us")
        buf = io.BytesIO()
        sf.write(buf, np.asarray(samples), rate, format="WAV")
        self._send(200, buf.getvalue(), "audio/wav")


ThreadingHTTPServer(("127.0.0.1", 5001), Handler).serve_forever()
