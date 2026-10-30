"""python -m app.cli FILE --length short --output-dir artifacts/analyses"""

import argparse
import sys
from pathlib import Path

from app.core.config import get_settings
from app.core.errors import MLServiceError
from app.schemas.documents import SummaryOptions
from app.services.documents import process_document
from app.services.storage import AnalysisStore


def main() -> None:
    parser = argparse.ArgumentParser(description="Получить тему и выжимку учебного документа")
    parser.add_argument("file", type=Path)
    parser.add_argument("--length", choices=["short", "medium", "detailed"], default="short")
    parser.add_argument("--max-words", type=int)
    parser.add_argument("--language", default="ru")
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    try:
        options = SummaryOptions(
            length=args.length, max_words=args.max_words, language=args.language
        )
        settings = get_settings()
        with args.file.open("rb") as stream:
            data = stream.read(settings.max_upload_bytes + 1)
        result = process_document(data, args.file.name, options=options, settings=settings)
        if args.output_dir:
            print(AnalysisStore(args.output_dir).save(result))
        else:
            print(result.model_dump_json(indent=2))
    except MLServiceError as exc:
        print(f"{exc.code}: {exc.message}", file=sys.stderr)
        raise SystemExit(1) from None
    except (OSError, ValueError):
        print("Проверьте входной файл и параметры команды.", file=sys.stderr)
        raise SystemExit(2) from None


if __name__ == "__main__":
    main()
