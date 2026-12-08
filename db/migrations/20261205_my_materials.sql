-- Индекс для фильтра по автору и курсорной пагинации личных материалов.
-- Только оптимизация: API работает и до применения индекса.
-- Выполняется вручную в существующей БД; данные и ограничения не меняются.
BEGIN;

CREATE INDEX IF NOT EXISTS material_user_created_id_idx
    ON public.material (user_id, created_at DESC, id DESC);

COMMIT;
