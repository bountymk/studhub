import json
from pathlib import Path

import pytest

from app import cli, evaluate
from app.services.documents import process_document


def test_cli_analyzes_and_saves_result(settings, provider, tmp_path, monkeypatch, capsys):
    source = tmp_path / "lecture.txt"
    source.write_text("Учебный материал", encoding="utf-8")
    output = tmp_path / "results"
    monkeypatch.setattr("app.cli.get_settings", lambda: settings)
    monkeypatch.setattr(
        "app.cli.process_document", lambda *a, **k: process_document(*a, **k, provider=provider)
    )
    monkeypatch.setattr("sys.argv", ["app.cli", str(source), "--output-dir", str(output)])
    cli.main()
    saved = list(output.glob("*.json"))
    assert len(saved) == 1
    assert str(saved[0]) in capsys.readouterr().out
    assert json.loads(saved[0].read_text(encoding="utf-8"))["topic"] == "Учебная тема"


def test_cli_empty_input_fails_without_model_call(
    settings, provider, tmp_path, monkeypatch, capsys
):
    source = tmp_path / "empty.txt"
    source.write_bytes(b"")
    monkeypatch.setattr("app.cli.get_settings", lambda: settings)
    monkeypatch.setattr("sys.argv", ["app.cli", str(source)])
    with pytest.raises(SystemExit) as caught:
        cli.main()
    assert caught.value.code == 1
    assert "empty_document" in capsys.readouterr().err


def test_offline_evaluation_covers_all_formats(settings, tmp_path, monkeypatch):
    output = tmp_path / "report.json"
    dataset = Path(__file__).parent / "fixtures/evaluation.json"
    monkeypatch.setattr("app.evaluate.get_settings", lambda: settings)
    monkeypatch.setattr(
        "sys.argv", ["app.evaluate", "--dataset", str(dataset), "--output", str(output)]
    )
    evaluate.main()
    report = json.loads(output.read_text(encoding="utf-8"))
    assert report["mode"] == "parse"
    assert report["passed"] == report["total"] == 6
    assert {row["format"] for row in report["cases"]} == {"pdf", "docx", "txt"}
    assert report["quality_status"] == "not_evaluated"
    assert all("diagnostics" not in row for row in report["cases"])


def test_live_evaluation_requires_key(settings, monkeypatch):
    monkeypatch.setattr("app.evaluate.get_settings", lambda: settings)
    monkeypatch.setattr("sys.argv", ["app.evaluate", "--mode", "live"])
    with pytest.raises(SystemExit) as caught:
        evaluate.main()
    assert caught.value.code == 2
