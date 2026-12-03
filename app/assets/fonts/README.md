# Poster fonts

Single source of font files for every poster editor. The catalog that exposes
them (names, scripts, weights, lazy loading) is `core/design/fonts.js`; no editor
declares its own `@font-face` rules for catalog families except the Arabic
default (Tajawal) in `core/editor.css` and `spacetech/index.html`, which the
browser downloads only when Arabic text is rendered.

| Family | Files | Scripts | Category | License file |
| --- | --- | --- | --- | --- |
| Heebo | `heebo.css` + `heebo-*.woff2` (variable 100-900) | Hebrew, Latin | print | `licenses/Heebo-OFL.txt` |
| Alef | `Alef-regular.ttf`, `Alef-bold.ttf` | Hebrew, Latin | print | `licenses/Alef-OFL.txt` |
| Arimo | `Arimo-VariableFont_wght.ttf` | Hebrew, Latin | print | `licenses/Arimo-OFL.txt` |
| Rubik | `Rubik-VariableFont_wght.ttf` | Hebrew, Arabic, Latin | print | `licenses/Rubik-OFL.txt` |
| IBM Plex Sans Hebrew | `IBMPlexSansHebrew-*.ttf` (7 weights) | Hebrew, Latin | print | `licenses/IBMPlexSansHebrew-OFL.txt` |
| Cairo | `Cairo-VariableFont_slnt,wght.ttf` | Arabic, Latin | print | `licenses/Cairo-OFL.txt` |
| Tajawal | `Tajawal-*.ttf` (7 weights) | Arabic, Latin | print | `licenses/Tajawal-OFL.txt` |
| Gveret Levin | `GveretLevin-Regular.ttf` | Hebrew, Latin | handwriting | `licenses/GveretLevin-OFL.txt` |
| Playpen Sans Hebrew | `PlaypenSansHebrew-VariableFont_wght.ttf` | Hebrew, Latin | handwriting | `licenses/PlaypenSansHebrew-OFL.txt` |
| Lora | `Lora-VariableFont_wght.ttf` | Latin only | print | `licenses/Lora-OFL.txt` |
| Alice | `Alice-Regular.ttf` | Latin only | print | `licenses/Alice-OFL.txt` |

Lora and Alice have no Hebrew or Arabic glyphs, so they are bundled but never
offered in a Hebrew or Arabic poster picker.

## Restricted fonts: not distributed

Two fonts that were briefly added are **not** licensed for redistribution from a
public repository and were removed from the tree:

* **Choco** (kokostd / harisanggar) - free version is personal use only.
* **פיל כחול / FtPilKahol2** (Hafonton) - no redistribution.

They are not in the catalog, not in the picker, and must not be committed again:
`app/tests/font_license_guard.py` fails CI if a `Choco*` or `FtPilKahol*` file
exists anywhere in the tree. Their usage notes remain in `licenses/` as the
record of why. Do not enable them until the license holders grant written
permission that covers a public website and generated PDFs.

The binary files remain reachable in git history (first introduced before the
removal). Removing them from history needs a repository-owner action
(`git filter-repo --path-glob 'app/assets/fonts/*Choco*' --path-glob
'app/assets/fonts/*FtPilKahol*' --invert-paths`, a force-push, and a GitHub
Support request to purge cached views of the old commits).

## Adding a font

1. Confirm the license permits redistribution and web/PDF embedding (OFL, Apache 2.0).
2. Copy the files here with their original names and the license into `licenses/`.
3. Add one entry to `FONTS` in `core/design/fonts.js` (scripts it really covers,
   friendly names, the weights that exist).
4. Add the new files to `app/sw.js` only if they should be available offline.
