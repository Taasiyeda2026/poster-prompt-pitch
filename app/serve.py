"""Serve the pilot and the existing root pages on loopback."""
import argparse
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


class PilotHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if re.fullmatch(r'/app/[a-z][a-z0-9-]*/?', urlsplit(self.path).path):
            self.path = '/app/editor.html'
        super().do_GET()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8050)
    args = parser.parse_args()
    handler = partial(PilotHandler, directory=str(Path(__file__).resolve().parents[1]))
    with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
        server.serve_forever()
