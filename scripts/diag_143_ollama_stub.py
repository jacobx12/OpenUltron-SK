"""Diag 1.4.3 — minimal Ollama stub so `ultron serve` finds an engine.

Stdlib only. Answers just enough of the Ollama API for engine discovery
(GET /api/tags == health, model listing) and trivial completions.
It is a test double for CI, not a model: every answer is the same stub text.

Run: python scripts/diag_143_ollama_stub.py [port=11434]
"""

from __future__ import annotations

import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL = "qwen3.5:9b"
TAGS = {
    "models": [
        {
            "name": MODEL,
            "model": MODEL,
            "modified_at": "2026-01-01T00:00:00Z",
            "size": 1,
            "digest": "diag143",
            "details": {"family": "qwen", "parameter_size": "9B", "quantization_level": "Q4"},
        }
    ]
}


class Handler(BaseHTTPRequestHandler):
    def _json(self, obj, status=200):  # noqa: ANN001
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):  # noqa: N802
        if self.path.startswith("/api/tags"):
            self._json(TAGS)
        elif self.path.startswith("/api/version"):
            self._json({"version": "0.0.0-diag143"})
        elif self.path.startswith("/v1/models"):
            self._json({"object": "list", "data": [{"id": MODEL, "object": "model"}]})
        else:
            self._json({"error": "diag stub: not found"}, 404)

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        if self.path.startswith("/api/chat"):
            self._json({
                "model": MODEL, "created_at": "2026-01-01T00:00:00Z",
                "message": {"role": "assistant", "content": "diag stub"},
                "done": True, "done_reason": "stop",
            })
        elif self.path.startswith("/api/generate"):
            self._json({
                "model": MODEL, "created_at": "2026-01-01T00:00:00Z",
                "response": "diag stub", "done": True, "done_reason": "stop",
            })
        elif self.path.startswith("/v1/chat/completions"):
            self._json({
                "id": "diag143", "object": "chat.completion", "created": 0, "model": MODEL,
                "choices": [{
                    "index": 0, "finish_reason": "stop",
                    "message": {"role": "assistant", "content": "diag stub"},
                }],
                "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
            })
        else:
            self._json({"error": "diag stub: not found"}, 404)

    def log_message(self, *args):  # keep CI logs readable
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 11434
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
