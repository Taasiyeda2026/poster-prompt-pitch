"""Serve the pilot and the existing root pages on loopback."""
import argparse
import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

MODULE_IDS = {'research', 'prompt', 'presentation', 'pitch'}
PROGRAM_ROOT = re.compile(r'/app/([a-z][a-z0-9-]*)/?$')
PROGRAM_HUB = re.compile(r'/app/([a-z][a-z0-9-]*)/hub/?$')
PROGRAM_MODULE = re.compile(r'/app/([a-z][a-z0-9-]*)/(' + '|'.join(MODULE_IDS) + r')/?$')
REPO_ROOT = Path(__file__).resolve().parents[1]
PROFILE_CACHE = {}


def profile_for_program(program):
    if program in PROFILE_CACHE:
        return PROFILE_CACHE[program]
    registry_path = REPO_ROOT / 'app' / 'programs' / 'registry.json'
    try:
        registry = json.loads(registry_path.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError):
        PROFILE_CACHE[program] = None
        return None
    entry = registry.get(program)
    if not entry or not entry.get('profile'):
        PROFILE_CACHE[program] = None
        return None
    profile_path = REPO_ROOT / 'app' / 'programs' / entry['profile']
    try:
        profile = json.loads(profile_path.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError):
        profile = None
    PROFILE_CACHE[program] = profile
    return profile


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

        path = urlsplit(self.path).path
        hub_match = PROGRAM_HUB.fullmatch(path)
        if hub_match:
            self.path = '/app/hub.html'
        else:
            module_match = PROGRAM_MODULE.fullmatch(path)
            if module_match:
                self.path = '/app/module.html'
            else:
                root_match = PROGRAM_ROOT.fullmatch(path)
                if root_match:
                    program = root_match.group(1)
                    profile = profile_for_program(program)
                    modules = (profile or {}).get('modules') or {}
                    layout = (profile or {}).get('layoutMode') or 'adaptive-two-column'
                    # Fixed-canvas editor is only for SpaceTech/Premium-style layouts.
                    # Free-form / product-flow keep content configs but open the hub until
                    # dedicated renderers ship; legacy course URLs remain the active editor.
                    if modules.get('poster') and layout in {
                        'adaptive-two-column', 'fixed-canvas', 'fixed'
                    }:
                        self.path = '/app/editor.html'
                    else:
                        self.path = '/app/hub.html'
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
    handler = partial(PilotHandler, directory=str(REPO_ROOT), cloud_runtime=payload)
    with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
        server.serve_forever()