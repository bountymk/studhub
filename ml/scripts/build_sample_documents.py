"""Rebuild the small synthetic, non-sensitive evaluation corpus (dev dependency)."""

import json
from pathlib import Path

from tests.conftest import make_docx, make_pdf

DIRECTORY = Path(__file__).resolve().parents[1] / "tests/fixtures"
CASES = [
    {
        "id": "docker-txt-ru",
        "file": "docker.txt",
        "topic_terms": ["docker", "контейнер"],
        "key_terms": ["volume", "localhost", "compose"],
        "text": (
            "Docker запускает приложения в изолированных контейнерах. Образ содержит программу "
            "и её зависимости. Контейнер создаётся из образа. Внутри контейнера localhost "
            "указывает на сам контейнер. Для обращения к базе данных из backend в общей сети "
            "Docker Compose используется имя сервиса базы данных. Volume хранит данные отдельно "
            "от контейнера и сохраняет их при его пересоздании. Удаление volume удаляет "
            "сохранённые в нём данные. Compose описывает сервисы, сети и тома приложения."
        ),
    },
    {
        "id": "sql-txt-ru",
        "file": "sql.txt",
        "topic_terms": ["sql", "индекс", "баз"],
        "key_terms": ["индекс", "select", "insert"],
        "text": (
            "SQL используется для работы с реляционными базами данных. SELECT читает строки, "
            "а INSERT добавляет новые записи. Индекс — отдельная структура данных для поиска "
            "строк без полного просмотра таблицы. Индексы могут ускорять фильтрацию и сортировку, "
            "но занимают место. При INSERT, UPDATE и DELETE индекс нужно обновлять, поэтому "
            "лишние индексы увеличивают стоимость записи. Планировщик выбирает индексный "
            "или последовательный доступ в зависимости от условий запроса и статистики таблицы."
        ),
    },
    {
        "id": "transactions-docx-ru",
        "file": "transactions.docx",
        "topic_terms": ["транзакц", "acid"],
        "key_terms": ["acid", "атомар", "изоляц"],
        "text": (
            "Транзакция объединяет операции базы данных в одну логическую единицу. "
            "Свойства ACID включают атомарность, согласованность, изоляцию и долговечность. "
            "Атомарность означает выполнение всех операций или откат всех изменений. "
            "Согласованность сохраняет заданные ограничения базы данных. Изоляция определяет "
            "взаимное влияние одновременно выполняемых транзакций. Долговечность означает, "
            "что подтверждённые изменения переживают сбой. Уровни изоляции задают компромисс "
            "между конкурентностью и допустимыми аномалиями чтения."
        ),
    },
    {
        "id": "testing-docx-ru",
        "file": "testing.docx",
        "topic_terms": ["тест", "провер"],
        "key_terms": ["unit", "интеграц", "регрес"],
        "text": (
            "Unit-тест проверяет небольшую часть программы в изоляции. Интеграционный тест "
            "проверяет взаимодействие нескольких компонентов, например сервиса и базы данных. "
            "Регрессионные тесты обнаруживают повторное появление исправленных ошибок. "
            "Тест должен иметь понятные входные данные и проверяемый ожидаемый результат. "
            "Для внешнего API в unit-тестах используют подмену ответа, чтобы не зависеть от сети. "
            "Успешные unit-тесты подтверждают выбранные сценарии, но не доказывают отсутствие "
            "всех возможных ошибок в программе."
        ),
    },
    {
        "id": "networks-pdf-en",
        "file": "networks.pdf",
        "topic_terms": ["tcp", "udp", "протокол", "сет"],
        "key_terms": ["tcp", "udp", "достав"],
        "text": (
            "TCP and UDP are transport protocols. TCP establishes a connection and provides "
            "ordered, reliable delivery of bytes using acknowledgements and retransmissions. "
            "UDP sends independent datagrams without guaranteeing their delivery or ordering. "
            "UDP has less protocol overhead, but an application must add reliability if needed. "
            "Protocol choice depends on application requirements. Interactive media may prefer "
            "low latency, while file transfer generally requires all bytes to arrive correctly."
        ),
    },
    {
        "id": "search-pdf-en",
        "file": "search.pdf",
        "topic_terms": ["поиск", "search", "алгоритм"],
        "key_terms": ["бинар", "отсорт", "логариф"],
        "text": (
            "Binary search finds a target in a sorted array by repeatedly halving the search "
            "interval. It compares the middle element with the target and discards the half "
            "that cannot contain it. Its time complexity is logarithmic in the array length. "
            "An unsorted array does not meet the algorithm's precondition. Linear search "
            "checks elements one by one and works without sorting, but may need to inspect "
            "every element. Random access is assumed for efficient binary search on an array."
        ),
    },
]


def main():
    documents = DIRECTORY / "documents"
    documents.mkdir(parents=True, exist_ok=True)
    manifest = []
    for case in CASES:
        path = documents / case["file"]
        if path.suffix == ".txt":
            path.write_text(case["text"], encoding="utf-8")
        elif path.suffix == ".docx":
            path.write_bytes(make_docx(case["text"]))
        else:
            path.write_bytes(make_pdf(case["text"]))
        manifest.append(
            {
                "id": case["id"],
                "file": f"documents/{path.name}",
                "topic_terms": case["topic_terms"],
                "key_terms": case["key_terms"],
            }
        )
    (DIRECTORY / "evaluation.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Created {len(manifest)} synthetic documents.")


if __name__ == "__main__":
    main()
