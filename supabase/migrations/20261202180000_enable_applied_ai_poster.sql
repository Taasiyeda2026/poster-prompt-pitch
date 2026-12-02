-- The school_2027 allowlist already maps Gefen 53819 to applied-ai.
update central_poster_private.program_rollout
set cloud_enabled = true,
    modules = '{"poster":true,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
    updated_at = now()
where program = 'applied-ai';
