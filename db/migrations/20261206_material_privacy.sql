-- Независимая приватность материалов. Старые файлы сохраняют прежнюю видимость.
-- Повторный запуск сохраняет уже выбранные true/false и заполняет только NULL.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.material
    ADD COLUMN IF NOT EXISTS is_public boolean;

UPDATE public.material AS material
SET is_public = space.is_public
FROM public.space AS space
WHERE material.space_id = space.id AND material.is_public IS NULL;

-- Защита для возможных старых записей без исходного пространства.
UPDATE public.material SET is_public = false WHERE is_public IS NULL;

ALTER TABLE public.material
    ALTER COLUMN is_public SET DEFAULT false,
    ALTER COLUMN is_public SET NOT NULL;

COMMIT;
