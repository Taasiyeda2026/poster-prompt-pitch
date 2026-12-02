"""Fail when a font that may not be redistributed from this public repository is present."""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
FORBIDDEN = ("choco", "ftpilkahol", "pilkahol")
FONT_SUFFIXES = {".ttf", ".otf", ".woff", ".woff2", ".eot", ".ttc"}

offenders = [
    str(path.relative_to(ROOT))
    for path in ROOT.rglob("*")
    if ".git" not in path.parts and path.suffix.lower() in FONT_SUFFIXES
    and any(token in path.name.lower() for token in FORBIDDEN)
]
catalog = (ROOT / "app/core/design/fonts.js").read_text(encoding="utf-8").lower()
offenders += [f"fonts.js mentions {token}" for token in FORBIDDEN if f"id: '{token}" in catalog]
if offenders:
    sys.exit("Restricted fonts must not be committed or listed:\n" + "\n".join(offenders))
print("font license guard ok")
