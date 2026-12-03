#!/usr/bin/env python3
"""Generate thumbnails for the shared poster backgrounds and add the assigned ones to each course profile.

Idempotent. It never removes or reorders a gallery entry. Courses listed under "retireLegacy" only hide their
older entries from the gallery (retired: true); every saved poster still resolves its stored background id and
version, and shows it as "the saved background". SpaceTech's own catalog (generated from the spin-off
repository) is not touched; its shared entries live in app/spacetech/poster-backgrounds/shared-catalog.js.
"""
import copy, hashlib, json
from pathlib import Path
from PIL import Image

APP = Path(__file__).resolve().parents[1] / "app"
UPLOADS = APP / "assets/poster-background-uploads"
THUMBS = UPLOADS / "thumbs"
THUMB_WIDTH = 360
def blob_sha(path):
    data = path.read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def make_thumb(number):
    source, target = UPLOADS / f"bg{number}.webp", THUMBS / f"bg{number}.webp"
    if target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
        return
    with Image.open(source) as image:
        height = round(image.height * THUMB_WIDTH / image.width)
        image.convert("RGB").resize((THUMB_WIDTH, height), Image.LANCZOS).save(target, "WEBP", quality=78, method=6)


def entry(number, prefix="assets/poster-background-uploads"):
    version = blob_sha(UPLOADS / f"bg{number}.webp")
    image, thumb = f"{prefix}/bg{number}.webp", f"{prefix}/thumbs/bg{number}.webp"
    return {"id": f"shared-bg{number}", "version": version, "legacyVersion": version, "image": image, "thumb": thumb,
            "retired": False, "versions": [{"version": version, "image": image, "thumb": thumb}]}


def main():
    config = json.loads((UPLOADS / "assignments.json").read_text())
    THUMBS.mkdir(exist_ok=True)
    for number in sorted({n for numbers in config["courses"].values() for n in numbers}):
        make_thumb(number)
    for course, numbers in config["courses"].items():
        if course == "spacetech":
            catalog = [entry(n, "../assets/poster-background-uploads") for n in numbers]
            retire = "window.posterBackgroundCatalog.forEach(function (item) { item.retired = true; });\n" \
                if course in config.get("retireLegacy", []) else ""
            (APP / "spacetech/poster-backgrounds/shared-catalog.js").write_text(
                "window.posterBackgroundCatalog = window.posterBackgroundCatalog || [];\n" + retire
                + "window.posterBackgroundCatalog = window.posterBackgroundCatalog.concat("
                + json.dumps(catalog, separators=(",", ":")) + ");\n")
        path = APP / f"programs/{course}.json"
        profile = json.loads(path.read_text())
        gallery = profile.setdefault("backgrounds", [])
        source = config.get("seedFrom", {}).get(course)
        if source:
            # An independent gallery starts from the course it used to inherit, so nothing a poster saved disappears.
            inherited = json.loads((APP / f"programs/{source}.json").read_text())["backgrounds"]
            known = {item["id"] for item in gallery}
            gallery[:0] = [copy.deepcopy(item) for item in inherited
                           if not item["id"].startswith("shared-") and item["id"] not in known]
        for number in numbers:
            current = next((item for item in gallery if item["id"] == f"shared-bg{number}"), None)
            fresh = entry(number)
            if current is None:
                gallery.append(fresh)
            elif current["version"] == fresh["version"]:
                current["thumb"] = fresh["thumb"]
                current["versions"][0]["thumb"] = fresh["thumb"]
        if course in config.get("retireLegacy", []):
            for item in gallery:
                if not item["id"].startswith("shared-"):
                    item["retired"] = True
        path.write_text(json.dumps(profile, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
