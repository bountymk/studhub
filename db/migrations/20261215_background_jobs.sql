-- Durable background jobs. Existing materials/documents are not queued or resent.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.background_job (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    kind text NOT NULL,
    status text NOT NULL DEFAULT 'queued',
    space_id uuid REFERENCES public.space(id) ON DELETE SET NULL,
    material_id uuid REFERENCES public.material(id) ON DELETE SET NULL,
    payload jsonb NOT NULL,
    result jsonb,
    error jsonb,
    run_token uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    heartbeat_at timestamptz,
    finished_at timestamptz,
    expires_at timestamptz NOT NULL,
    CONSTRAINT background_job_kind_check CHECK (kind IN ('summary', 'test', 'summary_pdf', 'material_parse')),
    CONSTRAINT background_job_status_check CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    CONSTRAINT background_job_payload_check CHECK (jsonb_typeof(payload) = 'object'),
    CONSTRAINT background_job_result_check CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
    CONSTRAINT background_job_error_check CHECK (error IS NULL OR jsonb_typeof(error) = 'object')
);

CREATE INDEX IF NOT EXISTS background_job_queue_idx ON public.background_job (status, created_at, id);
CREATE INDEX IF NOT EXISTS background_job_owner_idx ON public.background_job (user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS background_job_active_target_key
    ON public.background_job (user_id, kind, coalesce(space_id, material_id))
    WHERE status IN ('queued', 'running');

COMMIT;
