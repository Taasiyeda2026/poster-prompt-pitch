"""Assert every program map exposes only תשפ״ז / school_2027."""
from __future__ import annotations

import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
ACTIVE = "school_2027"


def main():
    programs = sorted((REPO / "app/programs").glob("*.json"))
    checked = 0
    for path in programs:
        if path.name == "registry.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        mapping = data.get("activityMappingExample") or {}
        season = mapping.get("season") or {}
        assert season.get("values") == [ACTIVE], path.name
        by_gefen = season.get("byGefen") or {}
        for gefen, values in by_gefen.items():
            assert values == [ACTIVE], f"{path.name}:{gefen}"
        checked += 1
    premium = json.loads((REPO / "app/programs/premium.json").read_text(encoding="utf-8"))
    theme = premium["theme"]
    assert theme["border-color"] == "#b0c4d8"
    assert theme["logo-frame-stroke"] == "#b0c4d8"
    assert theme["logo-frame-color"] == "#f3f6fa"
    assert checked >= 8
    print("PASS season map locked to school_2027 / תשפ״ז 2027 for all programs")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("FAIL", exc)
        sys.exit(1)
