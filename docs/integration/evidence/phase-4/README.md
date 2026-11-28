# Phase 4 module evidence

`app/tests/modules_acceptance.py` was added for the central module runtime.

Run (with Playwright installed):

```bash
python app/serve.py --port 8050
python app/tests/modules_acceptance.py --port 8050
```

On this workstation Playwright is not installed; no automated log was captured here. Install with `pip install playwright` and `playwright install chromium` before running.