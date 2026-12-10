-- Run manually on each existing database before deploying this backend.
-- Does not remove data. Detached originals survive their source space.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.material ALTER COLUMN space_id DROP NOT NULL;
ALTER TABLE public.material DROP CONSTRAINT material_space_id_fkey;
ALTER TABLE public.material
    ADD CONSTRAINT material_space_id_fkey FOREIGN KEY (space_id)
    REFERENCES public.space(id) ON DELETE SET NULL;
COMMIT;
