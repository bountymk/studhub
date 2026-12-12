"""Benchmark study materials locally or with the configured model (--live)."""

import argparse
import json
from io import BytesIO
from pathlib import Path
from statistics import mean
from time import monotonic
from uuid import UUID

import httpx
from openai import OpenAI

from app.core.config import Settings
from app.core.errors import MLServiceError
from app.providers.deepseek import DeepSeekProvider
from app.schemas.documents import SummaryOptions
from app.schemas.test_generation import BatchTestOptions
from app.services.documents import SpaceMaterial, process_space
from app.services.tests import GENERATION_SECONDS, generate_test_from_materials

FIXTURES = Path("tests/fixtures/documents")
FILES = ("docker.txt", "sql.txt", "transactions.docx")


def offline_provider(settings, messages):
    from tests.conftest import StubProvider
    from tests.test_provider import completion, make_provider
    from tests.test_test_generation import StubQuestions

    def respond(request):
        messages.extend(m["content"] for m in json.loads(request.content)["messages"])
        text = messages[-1]
        if text.startswith("{"):
            result = StubQuestions().generate_questions(**json.loads(text), deadline=0)
        else:
            result = (
                StubProvider().summarize_structured(text, max_words=120, language="ru").model_dump()
            )
        return httpx.Response(200, json=completion(json.dumps(result, ensure_ascii=False)))

    return make_provider(settings, respond)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Send fixtures to the configured model")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--tokenizer", type=Path, help="Local tokenizer.json for offline runs")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")
    settings = Settings() if args.live else Settings(_env_file=None)
    tokenizer = None
    if args.tokenizer:
        if args.live:
            parser.error("--tokenizer requires offline mode")
        from tokenizers import Tokenizer

        tokenizer = Tokenizer.from_file(str(args.tokenizer))

    uploads = [((FIXTURES / name).read_bytes(), name) for name in FILES]
    ids = [UUID(int=index) for index in range(1, len(uploads) + 1)]
    options = BatchTestOptions(
        count=5, material_ids=ids, source_urls=[f"https://example.test/{uid}" for uid in ids]
    )
    print("live" if args.live else "offline (mock HTTP, no model inference)")
    for kind in ("summary", "test"):
        samples = []
        messages = []
        usage = []

        def capture_usage(response: httpx.Response):
            if response.is_success:
                response.read()
                usage.append(response.json().get("usage", {}).get("prompt_tokens"))

        # Warm up SDK imports outside the offline timing loop.
        for index in range(args.runs + int(not args.live)):
            messages.clear()
            if args.live:
                key = settings.deepseek_api_key.get_secret_value()
                if not key:
                    parser.error("Set DEEPSEEK_API_KEY for --live")
                client = OpenAI(
                    api_key=key,
                    base_url=settings.deepseek_base_url,
                    timeout=settings.deepseek_timeout_seconds,
                    max_retries=settings.deepseek_max_retries,
                    http_client=httpx.Client(event_hooks={"response": [capture_usage]}),
                )
                provider = DeepSeekProvider(settings, client=client)
            else:
                provider = offline_provider(settings, messages)
            start = monotonic()
            try:
                if kind == "test":
                    generate_test_from_materials(
                        uploads,
                        test_id=UUID(int=4),
                        options=options,
                        settings=settings,
                        deadline=start + GENERATION_SECONDS,
                        provider=provider,
                    )
                else:
                    process_space(
                        UUID(int=4),
                        [
                            SpaceMaterial(uid, name, BytesIO(data))
                            for uid, (data, name) in zip(ids, uploads, strict=True)
                        ],
                        options=SummaryOptions(max_words=150),
                        settings=settings,
                        provider=provider,
                    )
                if args.live or index:
                    samples.append((monotonic() - start) * 1000)
            except MLServiceError as exc:
                raise SystemExit(f"{kind}: {exc.code}, {len(samples)} successful runs") from None
            finally:
                provider.close()
        print(f"{kind}: n={len(samples)}, mean_ms={mean(samples):.3f}")
        if usage:
            print(f"prompt_tokens per call: {usage}")
        if tokenizer:
            counts = [len(tokenizer.encode(m, add_special_tokens=False).ids) for m in messages]
            print(f"last run: system_tokens={sum(counts[::2])}, input_tokens={sum(counts)}")


if __name__ == "__main__":
    main()
