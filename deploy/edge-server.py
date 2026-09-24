#!/usr/bin/env python3
# Edge TTS for the squawk: the Microsoft neural voices, the same ones the Edge browser reads
# pages with. Not an official API - the endpoint can change or start refusing datacenter
# addresses one day - which is exactly why it is NOT the only engine: Kokoro holds the offline
# fallback on :5001 and Piper on :5000, and the app client (src/news/piper.ts) fails over by
# URL. Same HTTP contract as piper.http_server (GET /info, POST /synthesize {text, voice,
# length_scale}) so the client speaks to all three engines unchanged.
# The desk's saved voice keys (norman, ryan, ...) map to real neural voices here; a native
# en-US-/en-GB- name passes through; anything unknown falls back to the default anchor.
# Output is MP3 - the desk decodes with decodeAudioData, which plays it without caring.
import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import edge_tts

DEFAULT_VOICE = "en-US-GuyNeural"
LOCK = asyncio.Lock()

# The desk's voice keys -> neural voices. norman keeps his saved config, upgraded in place.
VOICE_MAP = {
    "norman": "en-US-GuyNeural",
    "ryan": "en-US-AndrewNeural",
    "guy": "en-US-GuyNeural",
    "andrew": "en-US-AndrewNeural",
    "ava": "en-US-AvaNeural",
    "emma": "en-US-EmmaNeural",
    "brian": "en-US-BrianNeural",
    "sonia": "en-GB-SoniaNeural",
    "ryan-gb": "en-GB-RyanNeural",
}


def resolve(voice):
    if not voice:
        return DEFAULT_VOICE
    if voice.startswith(("en-US-", "en-GB-", "en-AU-", "en-IN-")):
        return voice
    return VOICE_MAP.get(voice, DEFAULT_VOICE)


async def synth(text, voice, rate):
    async with LOCK:
        comms = edge_tts.Communicate(text, voice, rate=rate)
        buf = bytearray()
        async for chunk in comms.stream():
            if chunk["type"] == "audio":
                buf += chunk["data"]
        return bytes(buf)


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
            self._send(200, b'{"ok":true,"engine":"edge"}')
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
        # length_scale is Piper's slower-is-bigger knob; rate here is percent, faster-is-bigger.
        ls = max(0.7, min(1.3, float(req.get("length_scale") or 1)))
        rate = f"{int(round((1 - ls) * 100)):+d}%"
        try:
            audio = asyncio.run(synth(text, resolve(req.get("voice")), rate))
        except Exception:
            self._send(502, b'{"error":"upstream"}')
            return
        if not audio:
            self._send(502, b'{"error":"empty"}')
            return
        self._send(200, audio, "audio/mpeg")


ThreadingHTTPServer(("127.0.0.1", 5002), Handler).serve_forever()
