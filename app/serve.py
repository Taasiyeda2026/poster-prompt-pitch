"""Serve the pilot and the existing root pages on loopback."""
import argparse
import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


class PilotHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, cloud_runtime=None, **kwargs):
        self.cloud_runtime = cloud_runtime
        super().__init__(*args, **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path == '/app/cloud-runtime.json' and self.cloud_runtime is not None:
            payload = self.cloud_runtime
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if re.fullmatch(r'/app/[a-z][a-z0-9-]*/?', urlsplit(self.path).path):
            self.path = '/app/editor.html'
        super().do_GET()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8050)
    parser.add_argument('--cloud-runtime', type=Path)
    args = parser.parse_args()
    payload = None
    if args.cloud_runtime:
        config = json.loads(args.cloud_runtime.read_text())
        fields = {'url', 'dashboardBridge', 'publishableKey'}
        if set(config) != fields or any(not isinstance(config[key], str) or not config[key] for key in fields):
            parser.error('The public cloud runtime must contain only url, dashboardBridge and publishableKey')
        payload = json.dumps(config).encode()
    handler = partial(PilotHandler, directory=str(Path(__file__).resolve().parents[1]), cloud_runtime=payload)
    with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
        server.serve_forever()
