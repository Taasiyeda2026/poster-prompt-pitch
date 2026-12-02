-- Gefen 9545 is already in the school_2027 allowlist.
update central_poster_private.program_rollout
set cloud_enabled = true,
    modules = '{"poster":true,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
    updated_at = now()
where program = 'artificial-intelligence';
