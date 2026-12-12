"""Regression tests for OpenRouter, Groq, and paid-model removal across Chat & Agent."""
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from pydantic import ValidationError

from app.api.chat import get_ai_service
from app.schemas.agent import AgentRequest
from app.services.agent_service import AgentService
from app.services.ollama_service import MODEL_MAPPING as OLLAMA_MODEL_MAPPING
from app.services.openai_compat_service import (
    CLOUD_MODEL_MAPPING,
    OpenAICompatService,
    get_cloud_langchain_model,
    is_cloud_provider,
)


def test_openrouter_and_groq_models_registered():
    assert CLOUD_MODEL_MAPPING["openrouter-free"].model == "openrouter/free"
    assert CLOUD_MODEL_MAPPING["or-nemotron-ultra"].model == "nvidia/nemotron-3-ultra-550b-a55b:free"
    assert CLOUD_MODEL_MAPPING["or-nemotron-lightning"].model == "nvidia/nemotron-3.5-lightning:free"
    assert CLOUD_MODEL_MAPPING["or-muse-ember"].model == "meta/muse-ember-1.1:free"
    assert CLOUD_MODEL_MAPPING["groq-gpt-oss-120b"].model == "openai/gpt-oss-120b"
    assert CLOUD_MODEL_MAPPING["groq-qwen3.8-27b"].model == "qwen/qwen3.8-27b"


def test_paid_models_removed_from_ollama_and_agent_schema():
    assert set(OLLAMA_MODEL_MAPPING.keys()) == {"qwen"}

    removed_paid = (
        "gpt-oss-cloud",
        "minimax-cloud",
        "deepseek-cloud",
        "nemotron-cloud",
        "hf-qwen-7b",
        "hf-qwen-35b",
        "hf-llama-8b",
        "hf-llama-70b",
    )
    for bad in removed_paid:
        with pytest.raises(ValidationError):
            AgentRequest(workspace_id=1, prompt="hello", provider=bad)


def test_agent_schema_and_chat_route_accept_openrouter_and_groq():
    for provider in (
        "openrouter-free",
        "or-nemotron-ultra",
        "or-nemotron-lightning",
        "or-muse-ember",
        "groq-gpt-oss-120b",
        "groq-qwen3.8-27b",
    ):
        req = AgentRequest(workspace_id=1, prompt="hello", provider=provider)
        assert req.provider == provider
        assert is_cloud_provider(provider) is True
        svc = get_ai_service(provider)
        assert isinstance(svc, OpenAICompatService)


def test_cloud_langchain_model_builds_chat_openai_with_expected_endpoint(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "or-test-key")
    monkeypatch.setenv("GROQ_API_KEY", "groq-test-key")

    or_llm = get_cloud_langchain_model("or-nemotron-ultra", context_size=100)
    assert or_llm.model_name == "nvidia/nemotron-3-ultra-550b-a55b:free"
    assert str(or_llm.openai_api_base).rstrip("/") == "https://openrouter.ai/api/v1"

    groq_llm = get_cloud_langchain_model("groq-gpt-oss-120b", context_size=100)
    assert groq_llm.model_name == "openai/gpt-oss-120b"
    assert str(groq_llm.openai_api_base).rstrip("/") == "https://api.groq.com/openai/v1"


def test_agent_service_routes_openrouter_and_groq_without_ollama(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "groq-test-key")
    monkeypatch.setattr(
        AgentService,
        "_ollama_reachable",
        staticmethod(lambda timeout=0.75: pytest.fail("Ollama should not be probed for Groq")),
    )

    service = AgentService(db=MagicMock())
    llm, chosen = service._get_llm("groq-qwen3.8-27b", context_size=250)
    assert chosen == "groq-qwen3.8-27b"
    assert llm.model_name == "qwen/qwen3.8-27b"


@pytest.mark.asyncio
async def test_openai_compat_service_returns_setup_hint_when_key_missing(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setattr(
        "app.services.openai_compat_service.get_settings",
        lambda: MagicMock(openrouter_api_key="", groq_api_key=""),
    )

    svc = OpenAICompatService("openrouter-free")
    msg = await svc.generate_response("hi")
    assert "OPENROUTER_API_KEY" in msg


@pytest.mark.asyncio
async def test_openai_compat_service_streams_sse_chunks(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "groq-test-key")

    sse_lines = [
        f"data: {json.dumps({'choices': [{'delta': {'content': 'Hello '}}]})}",
        f"data: {json.dumps({'choices': [{'delta': {'content': 'Groq'}}]})}",
        "data: [DONE]",
    ]

    class FakeStreamResponse:
        status_code = 200

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def aiter_lines(self):
            for line in sse_lines:
                yield line

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, *args, **kwargs):
            return FakeStreamResponse()

    with patch("app.services.openai_compat_service.httpx.AsyncClient", FakeClient):
        svc = OpenAICompatService("groq-gpt-oss-120b")
        chunks = [c async for c in svc.stream_response("hi")]

    assert chunks == ["Hello ", "Groq"]
