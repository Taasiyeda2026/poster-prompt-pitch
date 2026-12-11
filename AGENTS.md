# Agent work and testing policy

Keep changes scoped to the requested functionality. Group related edits before pushing; do not repeat successful tests unless relevant inputs have changed.

- Copy, images and CSS: validate the affected screen, language and viewport. If the edit changes poster rendering, preserve A4 and professional PDF output and verify the relevant print path. Do not run unrelated DB or browser suites locally.
- Functional changes: validate the affected module and direct consumers, including group persistence, permissions, language and navigation as relevant.
- Shared editor/runtime, Supabase, RLS, authentication, migrations, printing and storage changes require relevant integration coverage. Never skip required checks or weaken security contracts.
- The visual-only SQL fast path is limited to modifications of existing explicitly allowlisted CSS/documentation files. New/deleted/renamed files, code, config, mixed changes and unknown merge ancestry keep SQL coverage. Security and PDF gateway checks remain active.
- Browser CI runs independent suites concurrently; the existing chromium aggregate check must pass only when every suite passes. Preserve evidence for every shard.
- Keep CI checks and branch protections intact. Cancel obsolete PR runs, not intentional manual verification. Do not run full CI locally merely to duplicate final CI. Report actual validation, unverified scope and observed timings separately from targets.
