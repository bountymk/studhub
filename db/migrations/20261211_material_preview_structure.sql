-- Apply before starting the material structure worker on an existing database.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.material ADD COLUMN IF NOT EXISTS preview_structure jsonb;
CREATE INDEX IF NOT EXISTS material_pending_preview_structure_idx
    ON public.material (created_at DESC, id DESC)
    WHERE preview_structure IS NULL AND file_url IS NOT NULL AND file_type IN ('pdf', 'docx', 'txt');
COMMIT;
