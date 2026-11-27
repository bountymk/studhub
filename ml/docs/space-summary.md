# Выжимка пространства

`POST /v1/spaces/{space_id}/summary` возвращает одну структурированную выжимку
по полному набору материалов пространства. Backend проверяет доступ и передаёт
файлы напрямую, поскольку ML-сервис работает отдельно от БД проекта.

## Запрос

`space_id` — UUID в URL. Тело запроса в формате `multipart/form-data` содержит:

| Поле | Назначение |
|---|---|
| `files` | Все PDF, DOCX и TXT пространства. Поле повторяется для каждого файла |
| `material_ids` | Уникальные UUID материалов в том же порядке, что и `files` |
| `length` | `short`, `medium` или `detailed`. По умолчанию `detailed`, до 500 слов |
| `max_words` | Необязательный лимит от 10 до 2000 слов |
| `language` | Язык выжимки. По умолчанию русский (`ru`) |

Пример запроса из каталога `ml/`.

~~~powershell
$spaceId = '11111111-1111-4111-8111-111111111111'
curl.exe -fsS "http://localhost:8001/v1/spaces/$spaceId/summary" `
  -F 'files=@tests/fixtures/documents/networks.pdf' `
  -F 'material_ids=22222222-2222-4222-8222-222222222222' `
  -F 'files=@tests/fixtures/documents/sql.txt' `
  -F 'material_ids=33333333-3333-4333-8333-333333333333'
~~~

## Результат

HTTP 200 возвращает `space_id`, UUID результата, общую тему,
`summary.sections`, `summary.key_definitions`, `summary.conclusions` и Markdown
в `summary.content`. Массив `materials` содержит UUID, имя, SHA-256 и метаданные
каждого файла. [JSON-схема](../schemas/space-summary.v1.schema.json)

Файлы читаются по очереди, а их текст поступает в общую обработку map-reduce.
Ограничение размера файла применяется отдельно к каждому материалу. Бюджет
`SUMMARY_MAX_CHUNKS` применяется ко всему пространству. При превышении этого
бюджета запрос возвращает `413 too_many_chunks` до вызова модели.
Если файл нельзя прочитать, ошибка указывает на соответствующий `material_id`.
При несовпадении числа файлов и UUID или повторе UUID возвращается
`422 invalid_material_selection`.
