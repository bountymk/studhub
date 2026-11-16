-- Дополнительные метаданные материалов. Повторный запуск допустим.
ALTER TABLE public.material
    ADD COLUMN IF NOT EXISTS authors text,
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS page_count integer
        CONSTRAINT material_page_count_check CHECK (page_count >= 0),
    ADD COLUMN IF NOT EXISTS file_size_bytes bigint
        CONSTRAINT material_file_size_bytes_check CHECK (file_size_bytes >= 0);
