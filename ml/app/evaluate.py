"""Corpus evaluation. Parse mode is offline; live mode sends files to DeepSeek."""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

from app.core.config import get_settings
from app.core.errors import MLServiceError
from app.parsers.documents import parse_document
from app.schemas.documents import DocumentAnalysisV2, SummaryOptions
from app.services.documents import process_document


def lexical_metrics(result: DocumentAnalysisV2, case: dict) -> dict:
    """Cheap diagnostic heuristics, not semantic quality or factuality scores."""
    topic = result.topic.casefold()
    summary = result.summary.content.casefold()
    terms = case["key_terms"]
    return {
        "topic_keyword_match": any(term.casefold() in topic for term in case["topic_terms"]),
        "summary_keyword_coverage": sum(term.casefold() in summary for term in terms) / len(terms),
        "word_limit_pass": result.summary.word_count <= result.summary.max_words,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=Path("tests/fixtures/evaluation.json"))
    parser.add_argument("--mode", choices=["parse", "live"], default="parse")
    parser.add_argument("--output", type=Path, default=Path("artifacts/evaluation.json"))
    args = parser.parse_args()
    settings = get_settings()
    if args.mode == "live" and not settings.deepseek_api_key.get_secret_value():
        parser.error("Для live-оценки задайте DEEPSEEK_API_KEY в .env.")
    cases = json.loads(args.dataset.read_text(encoding="utf-8"))
    report = {
        "mode": args.mode,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "quality_status": "pending_human_review" if args.mode == "live" else "not_evaluated",
        "cases": [],
    }
    for case in cases:
        started = perf_counter()
        path = args.dataset.parent / case["file"]
        row = {"id": case["id"], "file": case["file"]}
        try:
            with path.open("rb") as stream:
                data = stream.read(settings.max_upload_bytes + 1)
            if args.mode == "parse":
                parsed, source = parse_document(data, path.name, settings)
                row.update(status="ok", format=source.format, text_characters=len(parsed.text))
            else:
                result = process_document(
                    data, path.name, options=SummaryOptions(length="short"), settings=settings
                )
                row.update(
                    status="ok",
                    result=result.model_dump(mode="json"),
                    diagnostics=lexical_metrics(result, case),
                    human_review={
                        "topic_correct": None,
                        "fact_errors": None,
                        "key_point_recall": None,
                        "readability_1_to_5": None,
                    },
                )
        except MLServiceError as exc:
            row.update(status="error", error_code=exc.code)
        row["latency_seconds"] = round(perf_counter() - started, 3)
        report["cases"].append(row)
    report["passed"] = sum(row["status"] == "ok" for row in report["cases"])
    report["total"] = len(cases)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"{args.mode}: {report['passed']}/{report['total']}; {args.output}")
    if report["passed"] != report["total"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
