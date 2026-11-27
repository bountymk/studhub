-- Задача tpivt8_26-113: одна актуальная общая выжимка пространства.
-- Выполнить вручную один раз в нужной существующей базе studyhub.
-- Старые выжимки отдельных материалов в public.summary не изменяются.
-- payload содержит проверенный ответ ML: текст, структуру и список источников.

BEGIN;

CREATE TABLE public.space_summary (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    space_id uuid NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT space_summary_pkey PRIMARY KEY (id),
    CONSTRAINT space_summary_space_id_key UNIQUE (space_id),
    CONSTRAINT space_summary_space_id_fkey
        FOREIGN KEY (space_id) REFERENCES public.space(id) ON DELETE CASCADE,
    CONSTRAINT space_summary_payload_object_check
        CHECK (jsonb_typeof(payload) = 'object')
);

COMMIT;
