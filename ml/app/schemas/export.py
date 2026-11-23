"""python -m app.schemas.export [--check]: deterministic JSON Schema artifacts."""

import argparse
import json
from pathlib import Path

from app.schemas.documents import DocumentAnalysis, DocumentAnalysisV2, SpaceSummary
from app.schemas.test_generation import TestDocumentV2
from app.schemas.test_review import ReviewResult
from app.schemas.tests import TestDocument

SCHEMA_DIRECTORY = Path(__file__).resolve().parents[2] / "schemas"


def contracts() -> dict[str, dict]:
    result = {}
    for name, version, model in (
        ("test", 1, TestDocument),
        ("test", 2, TestDocumentV2),
        ("document-analysis", 1, DocumentAnalysis),
        ("document-analysis", 2, DocumentAnalysisV2),
        ("space-summary", 1, SpaceSummary),
        ("test-review", 1, ReviewResult),
    ):
        schema = model.model_json_schema()
        schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
        schema["$id"] = f"urn:studyhub:{name}:{version}.0"
        result[f"{name}.v{version}.schema.json"] = schema
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for filename, schema in contracts().items():
        path = SCHEMA_DIRECTORY / filename
        serialized = json.dumps(schema, ensure_ascii=False, indent=2) + "\n"
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != serialized:
                raise SystemExit(f"Schema artifact differs: {path}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(serialized, encoding="utf-8", newline="\n")
    print("JSON schemas are up to date.")


if __name__ == "__main__":
    main()
