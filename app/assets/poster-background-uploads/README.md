# Shared poster backgrounds

Original printable A4 backgrounds (`bgN.webp`, 2100x2970) shared by the poster courses, with 360px gallery thumbnails in `thumbs/`.

`assignments.json` is the single source of truth for which course gallery offers which background. After changing it run:

```
python3 scripts/sync_shared_backgrounds.py
```

The script only adds gallery entries (id `shared-bgN`, version = git blob id of the file) and thumbnails. It never removes or reorders an entry, so a poster that saved an earlier background keeps resolving it. Courses listed under `retireLegacy` hide their older entries from the gallery (`retired: true`); saved posters still show them as the saved background. Do not replace a published `bgN.webp` in place: add a new file instead.

SpaceTech keeps its own catalog, generated from the spin-off repository and compared in CI, so it is not changed by this script.
