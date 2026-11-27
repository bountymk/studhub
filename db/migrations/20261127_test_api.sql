-- Предлагаемая схема для tpivt8_26-114.
-- Выполнить вручную целиком как SQL-скрипт (в DBeaver: Alt+X).
-- Допускает повторный запуск после частичного выполнения.
-- Таблицы не пересоздаются, существующие записи не удаляются.
-- Новые поля nullable, чтобы сохранить старые тесты и результаты.

BEGIN;

ALTER TABLE public.test
    ADD COLUMN IF NOT EXISTS payload jsonb,
    ADD COLUMN IF NOT EXISTS source_test_id uuid,
    ALTER COLUMN material_id DROP NOT NULL;

DO $constraints$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.test'::regclass AND conname = 'test_payload_object_check') THEN
        ALTER TABLE public.test ADD CONSTRAINT test_payload_object_check
            CHECK (payload IS NULL OR jsonb_typeof(payload) = 'object');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.test'::regclass AND conname = 'test_source_test_id_fkey') THEN
        ALTER TABLE public.test ADD CONSTRAINT test_source_test_id_fkey
            FOREIGN KEY (source_test_id) REFERENCES public.test(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.test'::regclass AND conname = 'test_source_not_self_check') THEN
        ALTER TABLE public.test ADD CONSTRAINT test_source_not_self_check
            CHECK (source_test_id IS NULL OR source_test_id <> id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.test'::regclass AND conname = 'test_space_id_source_test_id_key') THEN
        ALTER TABLE public.test ADD CONSTRAINT test_space_id_source_test_id_key UNIQUE (space_id, source_test_id);
    END IF;
END;
$constraints$;

-- Для нескольких материалов material_id будет NULL, источники хранятся ниже.
-- Удаление исходного материала не должно каскадно удалять чужую копию теста.
ALTER TABLE public.test DROP CONSTRAINT IF EXISTS test_material_id_fkey;
ALTER TABLE public.test
    ADD CONSTRAINT test_material_id_fkey
        FOREIGN KEY (material_id) REFERENCES public.material(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS test_space_created_idx ON public.test (space_id, created_at DESC, id);

CREATE TABLE IF NOT EXISTS public.test_material (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    test_id uuid NOT NULL,
    material_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT test_material_pkey PRIMARY KEY (id),
    CONSTRAINT test_material_test_id_material_id_key UNIQUE (test_id, material_id),
    CONSTRAINT test_material_test_id_fkey
        FOREIGN KEY (test_id) REFERENCES public.test(id) ON DELETE CASCADE,
    CONSTRAINT test_material_material_id_fkey
        FOREIGN KEY (material_id) REFERENCES public.material(id) ON DELETE SET NULL
);

-- NULL сохраняет факт потери источника: такой тест нельзя раскрывать как публичный.
CREATE INDEX IF NOT EXISTS test_material_material_id_idx ON public.test_material (material_id);

ALTER TABLE public.test_attempt
    ADD COLUMN IF NOT EXISTS answers jsonb,
    ADD COLUMN IF NOT EXISTS result jsonb;

DO $constraints$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.test_attempt'::regclass AND conname = 'test_attempt_answers_array_check') THEN
        ALTER TABLE public.test_attempt ADD CONSTRAINT test_attempt_answers_array_check
            CHECK (answers IS NULL OR jsonb_typeof(answers) = 'array');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.test_attempt'::regclass AND conname = 'test_attempt_result_object_check') THEN
        ALTER TABLE public.test_attempt ADD CONSTRAINT test_attempt_result_object_check
            CHECK (result IS NULL OR jsonb_typeof(result) = 'object');
    END IF;
END;
$constraints$;

CREATE INDEX IF NOT EXISTS test_attempt_test_user_completed_idx
    ON public.test_attempt (test_id, user_id, completed_at DESC, id);

COMMIT;
