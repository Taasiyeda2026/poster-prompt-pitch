# Phase 4 — Central module runtime

## Enablement

Each program profile (`app/programs/<slug>.json`) declares boolean flags under `modules`:

```json
"modules": {
  "poster": true,
  "research": true,
  "prompt": true,
  "presentation": true,
  "pitch": false
}
```

Global implementation registry: `app/modules/registry.json` (`available` vs `reserved`).

## Content

Optional per-module JSON paths via `moduleContent`:

```json
"moduleContent": {
  "research": "modules/content/spacetech/research.json"
}
```

If the file is missing, the module still mounts with scaffold UI and does not invent pedagogy.

## Routes (`app/serve.py`)

| URL | Behavior |
|-----|----------|
| `/app/<program>/` | Poster editor when `modules.poster`, else hub |
| `/app/<program>/hub/` | Module picker |
| `/app/<program>/<module>/` | Module host (`module.html`) for research, prompt, presentation, pitch |

## Contract

Each module exports: `validate`, `mount`, `serialize`, `restore`, `renderPrint`.

Shared shell: `app/modules/shell.js` + `shell.css`.

Context passed to `mount`: `{ program, profile, language, drafts, navigate, content }`.

## Drafts

Module answers are stored in IndexedDB via `posterDrafts` with keys `module:<program>:<moduleId>`.

Poster draft key remains `<program>:synthetic`; prompt/pitch/research may import mapped fields.

## Security

The prompt module only builds local text and copy-to-clipboard. It never sends student names, school, class, or access codes to external services.

## Legacy pages

Root `poster.html`, `pitch.html`, and `presentation.html` are unchanged.