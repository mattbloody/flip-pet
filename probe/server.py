#!/usr/bin/env python3
"""Sonda do CoverViews: serve a página e guarda os eventos em JSONL.

Uso local:
    python3 server.py --port 8091
    abra http://127.0.0.1:8091/?t=teste

Em produção, rode atrás do proxy HTTPS com TLS. Os eventos ficam um arquivo por
token em --data-dir; cada linha é um JSON com os campos enviados pela página
mais `serverTime` (epoch em ms).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{1,48}$")
MAX_BODY = 4096
INDEX = Path(__file__).with_name("index.html")


class Store:
    """Contadores e log JSONL por token."""

    def __init__(self, root: Path):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._cache: dict[str, dict] = {}

    def _path(self, token: str) -> Path:
        return self.root / f"{token}.jsonl"

    def _load(self, token: str) -> dict:
        summary = self._cache.get(token)
        if summary is not None:
            return summary
        summary = {
            "loads": 0, "beats": 0, "taps": 0, "events": 0,
            "first": None, "last": None,
        }
        path = self._path(token)
        if path.exists():
            with path.open("r", encoding="utf-8") as fh:
                for line in fh:
                    try:
                        event = json.loads(line)
                    except (json.JSONDecodeError, UnicodeDecodeError):
                        continue
                    if not isinstance(event, dict):
                        continue
                    kind = event.get("type")
                    summary["events"] += 1
                    if kind in ("load", "beat", "tap"):
                        summary[kind + "s"] += 1
                    stamp = event.get("serverTime")
                    if isinstance(stamp, (int, float)):
                        if summary["first"] is None:
                            summary["first"] = stamp
                        summary["last"] = stamp
        self._cache[token] = summary
        return summary

    def summary(self, token: str) -> dict:
        with self._lock:
            return dict(self._load(token))

    def add(self, token: str, event: dict) -> dict:
        event = dict(event)
        event["serverTime"] = int(time.time() * 1000)
        line = json.dumps(event, ensure_ascii=False, separators=(",", ":")) + "\n"
        with self._lock:
            summary = self._load(token)
            with self._path(token).open("a", encoding="utf-8") as fh:
                fh.write(line)
            summary["events"] += 1
            kind = event.get("type")
            if kind in ("load", "beat", "tap"):
                summary[kind + "s"] += 1
            if summary["first"] is None:
                summary["first"] = event["serverTime"]
            summary["last"] = event["serverTime"]
            return dict(summary)


def make_handler(store: Store, allowed_tokens: set[str], index_path: Path = INDEX):
    """Devolve a classe do handler ligada ao Store e aos tokens permitidos."""

    class Handler(BaseHTTPRequestHandler):
        server_version = "FlipProbe/1"

        def log_message(self, fmt, *args):  # silencia o log de acesso padrão
            return

        def _json(self, code: int, payload: dict) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def _html(self) -> None:
            try:
                body = index_path.read_bytes()
            except OSError:
                self._json(500, {"ok": False, "error": "index.html não encontrado"})
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def _token_allowed(self, token: str) -> bool:
            return not allowed_tokens or token in allowed_tokens

        def do_GET(self) -> None:
            path = urlparse(self.path).path
            if path in ("/", "/probe", "/probe/", "/probe/index.html", "/index.html"):
                self._html()
                return
            if path == "/favicon.ico":
                self.send_response(204)
                self.end_headers()
                return
            prefix = "/api/probe/"
            if path.startswith(prefix) and path.endswith("/summary"):
                token = unquote(path[len(prefix):-len("/summary")])
                if not TOKEN_RE.match(token):
                    self._json(400, {"ok": False, "error": "token inválido"})
                    return
                if not self._token_allowed(token):
                    self._json(403, {"ok": False, "error": "token não permitido"})
                    return
                summary = store.summary(token)
                summary.update({"ok": True, "token": token, "serverTime": int(time.time() * 1000)})
                self._json(200, summary)
                return
            self._json(404, {"ok": False, "error": "não encontrado"})

        def do_POST(self) -> None:
            path = urlparse(self.path).path
            prefix = "/api/probe/"
            if not path.startswith(prefix):
                self._json(404, {"ok": False, "error": "não encontrado"})
                return
            token = unquote(path[len(prefix):])
            if not TOKEN_RE.match(token):
                self._json(400, {"ok": False, "error": "token inválido"})
                return
            if not self._token_allowed(token):
                self._json(403, {"ok": False, "error": "token não permitido"})
                return
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                self._json(411, {"ok": False, "error": "Content-Length obrigatório"})
                return
            if length < 0 or length > MAX_BODY:
                self._json(413, {"ok": False, "error": "corpo grande demais"})
                return
            raw = self.rfile.read(length)
            try:
                event = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._json(400, {"ok": False, "error": "JSON inválido"})
                return
            if not isinstance(event, dict):
                self._json(400, {"ok": False, "error": "evento precisa ser um objeto"})
                return
            kind = event.get("type")
            if not isinstance(kind, str) or not (1 <= len(kind) <= 32):
                self._json(400, {"ok": False, "error": "type inválido"})
                return
            try:
                summary = store.add(token, event)
            except OSError:
                self._json(500, {"ok": False, "error": "falha ao gravar"})
                return
            summary.update({"ok": True, "serverTime": int(time.time() * 1000)})
            self._json(200, summary)

    return Handler


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8091")))
    parser.add_argument("--data-dir", default=os.environ.get("DATA_DIR", str(Path(__file__).with_name("data"))))
    parser.add_argument("--token", action="append", default=[], help="token permitido (repetível); sem isso aceita qualquer token válido")
    args = parser.parse_args()

    allowed = set(args.token)
    if os.environ.get("PROBE_TOKENS"):
        allowed.update(x.strip() for x in os.environ["PROBE_TOKENS"].split(",") if x.strip())
    invalid = [t for t in allowed if not TOKEN_RE.match(t)]
    if invalid:
        parser.error("token(s) inválido(s): " + ", ".join(invalid))

    store = Store(Path(args.data_dir))
    httpd = ThreadingHTTPServer((args.host, args.port), make_handler(store, allowed))
    print(f"sonda em http://{args.host}:{args.port}/ (dados em {store.root})", flush=True)
    if allowed:
        print("tokens permitidos: " + ", ".join(sorted(allowed)), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
