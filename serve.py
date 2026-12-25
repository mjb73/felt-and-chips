#!/usr/bin/env python3
"""Static file server for Felt & Chips.

Binds 0.0.0.0 (the launcher and the tablet reach this host over the tailnet)
and disables caching, so an edit to a module is picked up on a normal reload
instead of being served from the browser's heuristic cache.

POST /api/secret starts the hidden Strip Hold'em server (port 7889) if it is
not already running and returns its URL.
"""

import json
import os
import socket
import subprocess
import sys
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
SECRET_DIR = os.path.join(os.path.dirname(ROOT), "strip-holdem")
SECRET_PORT = 7889
SECRET_LOG = "/tmp/launcher-strip-holdem.log"


def port_open(port):
    with socket.socket() as s:
        s.settimeout(0.25)
        return s.connect_ex(("127.0.0.1", port)) == 0


def ensure_secret():
    """Start Strip Hold'em if needed; return True when its port is listening."""
    if port_open(SECRET_PORT):
        return True
    serve = os.path.join(SECRET_DIR, "serve.py")
    venv_py = os.path.join(SECRET_DIR, "venv", "bin", "python3")
    py = venv_py if os.path.exists(venv_py) else "/usr/bin/python3"
    if not os.path.exists(serve):
        return False
    env = {k: v for k, v in os.environ.items()
           if k not in ("PYTHONPATH", "LD_LIBRARY_PATH")}
    env["PORT"] = str(SECRET_PORT)
    log = open(SECRET_LOG, "ab")
    subprocess.Popen([py, serve], cwd=SECRET_DIR, env=env,
                     stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                     start_new_session=True)
    deadline = time.time() + 8
    while time.time() < deadline:
        if port_open(SECRET_PORT):
            return True
        time.sleep(0.1)
    return False


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def do_POST(self):  # noqa: N802
        if self.path != "/api/secret":
            self.send_error(404)
            return
        ok = ensure_secret()
        host = (self.headers.get("Host") or "").split(":")[0] or "localhost"
        body = json.dumps({"url": f"http://{host}:{SECRET_PORT}/"} if ok else {}).encode()
        self.send_response(200 if ok else 503)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    port = int(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PORT", 7874))
    handler = partial(Handler, directory=ROOT)
    httpd = ThreadingHTTPServer(("0.0.0.0", port), handler)
    print(f"Felt & Chips — http://0.0.0.0:{port}/ (root {ROOT})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
