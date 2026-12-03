"""Fail when a font that may not be redistributed from this public repository is present."""
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
FORBIDDEN = ("choco", "ftpilkahol", "pilkahol")
FONT_SUFFIXES = {".ttf", ".otf", ".woff", ".woff2", ".eot", ".ttc"}

tracked = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode().split("\0")
offenders = [
    name for name in tracked
    if name and pathlib.PurePath(name).suffix.lower() in FONT_SUFFIXES
    and any(token in pathlib.PurePath(name).name.lower() for token in FORBIDDEN)
]
catalog = (ROOT / "app/core/design/fonts.js").read_text(encoding="utf-8").lower()
offenders += [f"fonts.js mentions {token}" for token in FORBIDDEN if f"id: '{token}" in catalog]
if offenders:
    sys.exit("Restricted fonts must not be committed or listed:\n" + "\n".join(offenders))
print("font license guard ok")
