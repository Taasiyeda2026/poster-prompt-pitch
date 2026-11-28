# Program content status (phase 4)

Generated from audited source repos. No invented pedagogical text.

## Sourced profiles

| Program | Gefen | Poster | Research | Prompt | Presentation | Pitch | Profile |
|---------|-------|--------|----------|--------|--------------|-------|---------|
| spacetech | 57651 | yes | yes | yes | yes | no (disabled in source menu) | `app/programs/spacetech.json` |
| premium | 960, 52279 | yes | yes* | yes* | yes* | yes* | `app/programs/premium.json` |
| rokhim-olam | 46091 | yes (free-form DEFS) | — | — | yes | yes | `app/programs/rokhim-olam.json` |
| portzot-derech | 67861 | yes (product-flow) | — | yes | — | yes | `app/programs/portzot-derech.json` |

\*Premium module JSON extracted from #77 paths; `approvalNeeded: true` on research/prompt/presentation/pitch content files.

## Awaiting source content

| Program | Gefen | Gap summary |
|---------|-------|-------------|
| biomimicry-elementary | 6089 | No dedicated editor; only cloud DEFAULT_DEFS variant |
| biomimicry-middle | 53828 | No audited question source |
| artificial-intelligence | 9545 | No poster/module repo |
| applied-ai | 53819 | No poster/module repo |

## Module content files

- `app/modules/content/spacetech/{research,prompt,presentation}.json` — spin-off @ db846f8a
- `app/modules/content/premium/{research,prompt,presentation,pitch}.json` — Premium #77 / main pitch
- `app/modules/content/rokhim-olam/{pitch,presentation}.json` — poster-prompt-pitch @ fa763892
- `app/modules/content/portzot-derech/{pitch,prompt}.json` — portzot-derech @ be1eac27

## Known gaps (runtime overrides)

- **portzot-derech:** `poster_schools.questions_config` and `pitch_questions` may override static copy.
- **rokhim-olam:** `poster_supabase.html` cloud structure differs from root `poster.html` DEFS.
- **premium:** local Premium clone lacks #77 poster subtree; research/prompt/presentation use pedagogy commits and spin-off structural parity where noted in JSON.
