# Biomimicry elementary poster - field mapping and compatibility

Scope: `biomimicry-elementary` only. Middle-school Biomimicry and other courses retain their existing profile, images, routes, permissions and print geometry.

## Persisted answers

| Existing key | New use |
|---|---|
| poster-project | Product name (40) |
| short-desc | Subtitle (115) |
| problem | Problem (70 for new input; existing value retained verbatim) |
| organism | Dynamic caption beneath image slot one (40) |
| system | System in the organism (30) |
| mechanism | Mechanism in nature (115) |
| function | Function in nature (95) |
| question | Centered, bold research question (75 for new input; existing value retained verbatim) |
| solution | Nature-inspired solution (115); original answer retained verbatim |
| conclusion | What we learned from nature (115) |
| poster-school, poster-class, poster-students, participants | Unchanged group identity |
| prototype, process, test | Retired from poster and question panel; original keys retained in saved values and read-only legacy disclosure in participants tab |

New independent keys: `need` (70), `product` (95), `feedback` (60), `improvement` (60). They start empty for existing posters. No automatic splitting, inference, duplication or truncation. Existing long values remain unchanged when any other field is saved. Users may explicitly edit them to fit the new limit. Legacy content is retained even when the visible content is cleared; the disclosure is not an editable question. Per-poster legacy state is reset on open/close to prevent cross-group leakage.

Images: existing `main`, `one`, `two` slots remain unchanged. The captions are updated without reassigning or deleting the images. All saved designs/background IDs remain untouched. No SQL migration or production data mutation is required: the state is JSON and the additional values use the existing save path.

## Acceptance

The elementary-specific synthetic browser scenario in `app/tests/biomimicry_shared_browser.py` verifies questions, limits, layout, legacy values, new fields, independent image uploads, reload, full-length content, arrow and A4 export. It produces screenshots/PDF in `test-results/biomimicry-elementary/`. Existing shared editor and print tests cover the other public courses. Review actual screenshots and run results before approving deployment.
