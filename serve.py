#!/usr/bin/env python3
"""Static file server for Felt & Chips.

Binds 0.0.0.0 (the launcher and the tablet reach this host over the tailnet)
and disables caching, so an edit to a module is picked up on a normal reload
instead of being served from the browser's heuristic cache.
"""

import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()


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
