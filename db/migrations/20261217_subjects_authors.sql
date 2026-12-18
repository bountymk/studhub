BEGIN;
UPDATE public.subject SET name = 'Программирование / ИТ' WHERE name = 'Программирование'
    AND NOT EXISTS (SELECT 1 FROM public.subject WHERE name = 'Программирование / ИТ');
UPDATE public.subject SET name = 'Программирование / ИТ' WHERE name = 'Компьютерные науки'
    AND NOT EXISTS (SELECT 1 FROM public.subject WHERE name = 'Программирование / ИТ');
UPDATE public.subject SET name = 'Иностранные языки' WHERE name = 'Английский язык'
    AND NOT EXISTS (SELECT 1 FROM public.subject WHERE name = 'Иностранные языки');
INSERT INTO public.subject (name) VALUES
    ('Математика'),
    ('Программирование / ИТ'),
    ('Физика'),
    ('Биология'),
    ('Иностранные языки'),
    ('Химия'),
    ('Инженерия и электроника'),
    ('Экономика и финансы'),
    ('Менеджмент и бизнес'),
    ('Право и юриспруденция'),
    ('История и политология'),
    ('Философия и социология'),
    ('Психология и педагогика'),
    ('Медицина и анатомия'),
    ('Другое')
ON CONFLICT (name) DO NOTHING;
UPDATE public.material SET authors = 'Не указан' WHERE authors IS NULL OR btrim(authors) = '';
COMMIT;
