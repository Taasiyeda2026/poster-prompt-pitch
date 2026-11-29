# SpaceTech completion results · 2026-11-29

Scope: SpaceTech only (gefen 57651). No production migration / cutover.

## Module status

| Module | Status | Notes |
|---|---|---|
| שאלות חקר | working | Approved research.json he/ar; choice chips; local + cloud via shared group state |
| פוסטר חקר | working | Approved layout preserved; side panel CSS fixes; cloud autosave/conflict |
| פרומפט | working | Wizard ported from spin-off prompt-v2 (approved content) |
| פיץ׳ | working | Enabled; sections mapped from approved poster fields; presenter roles; cloud save |

## URLs (GitHub Pages after merge/deploy)

- Instructor: `https://taasiyeda2026.github.io/poster-prompt-pitch/app/spacetech/?mode=cloud&view=management`
- Dashboard entry (instructors): sidebar **SpaceTech** → same URL (SSO via central-poster-bridge)
- Students hub: `https://taasiyeda2026.github.io/poster-prompt-pitch/app/spacetech/hub/?mode=cloud`
- Course bridge: `https://taasiyeda2026.github.io/spin-off/central-bridge/`
- Legacy SpaceTech site remains at `https://taasiyeda2026.github.io/spin-off/`

## Automated checks run

| Check | Result |
|---|---|
| season_map_check | PASS |
| smoke_http (SW v11) | PASS |
| security_permissions | PASS |
| modules_acceptance (11 checks) | PASS |
| dashboard poster-navigation tests | PASS |

## Not applied (by design)

- `central_poster_*` migrations not applied to production Dashboard Supabase
- `program_rollout.cloud_enabled` remains false until cutover approval
- Live data stays on `poster_private` / spin-off until approved cutover
- Full live SSO + two-group cloud E2E requires staging stack with Auth (Docker not available here)

## Service workers

- Engine: `taasiyeda-poster-pilot-static-v11`
- Dashboard: `CACHE_VERSION` 2173; `central-poster-bridge.html` blocked from cache
