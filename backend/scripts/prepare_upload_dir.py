"""Подготовка файлового тома перед запуском API от непривилегированного пользователя."""

import os
from pathlib import Path


def main() -> None:
    upload_dir = Path("/app/uploads")
    upload_dir.mkdir(parents=True, exist_ok=True)
    os.chown(upload_dir, 10001, 10001, follow_symlinks=False)
    # Символические ссылки не обходятся, содержимое и режим доступа файлов сохраняются.
    for directory, subdirectories, filenames in os.walk(upload_dir, followlinks=False):
        for name in subdirectories + filenames:
            os.chown(Path(directory) / name, 10001, 10001, follow_symlinks=False)
    print("Владелец файлового тома подготовлен для API.")


if __name__ == "__main__":
    main()
