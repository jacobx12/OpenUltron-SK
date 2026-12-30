"""Diag 1.4.3 fallback server — production wiring for the Ultron routes only.

Mirrors src/ultron/server/app.py (create_app) for the parts under test:
- ultron_router is always included,
- AuthMiddleware is added only when an API key is configured
  (env DIAG_API_KEY here; `ultron serve` uses OPENJARVIS_API_KEY / config),
- CORSMiddleware is added last (outermost) with the default origins
  copied from app.py.

The phone_link guard middleware from create_app is omitted on purpose:
it only restricts non-local requests, and every diag request is loopback.

Run:  DIAG_API_KEY=<optional> python scripts/diag_143_harness.py
Port: DIAG_PORT (default 8000).
"""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ultron.server.ultron_brain import ultron_router

# Default origins, copied from src/ultron/server/app.py (create_app).
_DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
]

app = FastAPI(title="diag-1.4.3 harness")
app.include_router(ultron_router)

_key = os.environ.get("DIAG_API_KEY", "")
if _key:
    from ultron.server.auth_middleware import AuthMiddleware

    app.add_middleware(AuthMiddleware, api_key=_key)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_DEFAULT_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("DIAG_PORT", "8000")))
