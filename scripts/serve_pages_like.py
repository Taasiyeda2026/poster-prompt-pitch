"""Serve the repo the way GitHub Pages does: /{repo}/app/... from a static tree."""
from __future__ import annotations

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote

REPO = Path(__file__).resolve().parents[1]
DEFAULT_PREFIX = '/poster-prompt-pitch'


class PagesLikeHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, prefix=DEFAULT_PREFIX, **kwargs):
        self.prefix = prefix.rstrip('/') or DEFAULT_PREFIX
        super().__init__(*args, directory=str(REPO), **kwargs)

    def translate_path(self, path):
        parsed = urlsplit(path).path
        decoded = unquote(parsed)
        if decoded == self.prefix or decoded.startswith(self.prefix + '/'):
            rel = decoded[len(self.prefix):] or '/'
            return super().translate_path(rel)
        # Outside the Pages prefix: 404 via empty missing file
        return str(REPO / '__pages_prefix_miss__')

    def log_message(self, format, *args):
        if self.server.quiet:
            return
        super().log_message(format, *args)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8090)
    parser.add_argument('--prefix', default=DEFAULT_PREFIX)
    parser.add_argument('--quiet', action='store_true')
    args = parser.parse_args()
    handler = partial(PagesLikeHandler, prefix=args.prefix)
    with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
        server.quiet = args.quiet
        print(f'Serving Pages-like at http://127.0.0.1:{args.port}{args.prefix}/app/', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
