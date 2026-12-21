#!/usr/bin/env python3
"""Teste rápido da sonda: página, API, contadores, persistência e erros."""

import json
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import server


def request(url, data=None):
    body = None
    headers = {}
    if data is not None:
        body = json.dumps(data).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=5) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def main():
    with tempfile.TemporaryDirectory() as tmp:
        store = server.Store(Path(tmp))
        handler = server.make_handler(store, {"teste"})
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        base = f"http://127.0.0.1:{httpd.server_address[1]}"
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            status, body = request(base + "/")
            assert status == 200 and b"ABERTURAS LOCAL" in body

            status, body = request(base + "/api/probe/teste", {"type": "load", "localLoads": 1})
            data = json.loads(body)
            assert status == 200 and data["loads"] == 1

            status, body = request(base + "/api/probe/teste", {"type": "beat"})
            data = json.loads(body)
            assert status == 200 and data["loads"] == 1 and data["beats"] == 1

            status, body = request(base + "/api/probe/teste", {"type": "tap"})
            assert status == 200 and json.loads(body)["taps"] == 1

            status, body = request(base + "/api/probe/teste/summary")
            data = json.loads(body)
            assert status == 200 and data["events"] == 3 and data["loads"] == 1

            status, _ = request(base + "/api/probe/outro", {"type": "load"})
            assert status == 403

            status, _ = request(base + "/api/probe/teste", [])
            assert status == 400

            status, _ = request(base + "/api/probe/teste", {"type": "x" * 40})
            assert status == 400

            status, _ = request(base + "/api/probe/teste", {"type": "load", "lixo": "x" * 5000})
            assert status == 413

            reloaded = server.Store(Path(tmp))
            assert reloaded.summary("teste")["loads"] == 1
            assert reloaded.summary("teste")["beats"] == 1
            assert reloaded.summary("teste")["taps"] == 1
        finally:
            httpd.shutdown()
            httpd.server_close()

    print("testes da sonda: ok")


if __name__ == "__main__":
    main()
