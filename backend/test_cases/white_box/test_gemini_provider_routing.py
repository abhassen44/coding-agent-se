"""Regression tests for Gemini free-tier model routing and content extraction."""
from unittest.mock import MagicMock

import pytest

from app.api.chat import get_ai_service
from app.schemas.agent import AgentRequest
from app.services.agent_service import (
    AgentService,
    _clean_think_tags,
    _extract_text_content,
)
from app.services.gemini_service import (
    GEMINI_MODEL_MAPPING,
    GeminiService,
    is_gemini_provider,
    resolve_gemini_model,
)
from app.services.ollama_service import OllamaService, is_ollama_provider


def test_gemini_model_mapping_uses_free_tier_models(monkeypatch):
    monkeypatch.delenv("GEMINI_CHAT_MODEL", raising=False)

    assert resolve_gemini_model("gemini") == GEMINI_MODEL_MAPPING["gemini"]
    assert resolve_gemini_model("gemini-hydrogen") == "gemini-4-hydrogen"
    assert resolve_gemini_model("gemini-3.6-flash") == "gemini-3.6-flash"
    assert resolve_gemini_model("gemini-flash-lite") == "gemini-3.5-flash-lite"
    assert resolve_gemini_model("gemma4") == "gemma-4-31b-it"
    assert resolve_gemini_model("gemma4-26b") == "gemma-4-26b-a4b-it"


def test_gemini_default_respects_env_override_and_ignores_blank(monkeypatch):
    monkeypatch.setenv("GEMINI_CHAT_MODEL", "")
    assert resolve_gemini_model("gemini") == GEMINI_MODEL_MAPPING["gemini"]

    monkeypatch.setenv("GEMINI_CHAT_MODEL", "gemini-3.6-flash")
    assert resolve_gemini_model("gemini") == "gemini-3.6-flash"


def test_gemma4_routes_to_gemini_not_ollama():
    assert is_gemini_provider("gemma4") is True
    assert is_gemini_provider("gemma4-26b") is True
    assert is_ollama_provider("gemma4") is False


def test_chat_get_ai_service_routes_gemini_variants_and_ollama():
    svc_hydrogen = get_ai_service("gemini-hydrogen")
    assert isinstance(svc_hydrogen, GeminiService)
    assert svc_hydrogen.model == "gemini-4-hydrogen"

    svc_gemma = get_ai_service("gemma4")
    assert isinstance(svc_gemma, GeminiService)
    assert svc_gemma.model == "gemma-4-31b-it"

    svc_qwen = get_ai_service("qwen")
    assert isinstance(svc_qwen, OllamaService)


def test_agent_request_accepts_new_gemini_providers():
    for provider in (
        "gemini",
        "gemini-hydrogen",
        "gemini-3.6-flash",
        "gemini-flash-lite",
        "gemma4",
        "gemma4-26b",
    ):
        req = AgentRequest(workspace_id=1, prompt="hello", provider=provider)
        assert req.provider == provider


def test_agent_service_routes_gemini_variants_without_ollama(monkeypatch):
    captured = {}

    def fake_factory(provider_key="gemini", context_size=0):
        captured["provider_key"] = provider_key
        captured["context_size"] = context_size
        return MagicMock(), provider_key

    monkeypatch.setattr(
        "app.services.gemini_service.get_gemini_langchain_model",
        lambda provider_key="gemini", context_size=0: fake_factory(provider_key, context_size)[0],
    )
    monkeypatch.setattr(
        AgentService,
        "_ollama_reachable",
        staticmethod(lambda timeout=0.75: pytest.fail("Ollama should not be probed for Gemini providers")),
    )

    service = AgentService(db=MagicMock())
    _, chosen = service._get_llm("gemini-hydrogen", context_size=5000)

    assert chosen == "gemini-hydrogen"
    assert captured == {"provider_key": "gemini-hydrogen", "context_size": 5000}


def test_extract_text_content_and_clean_think_tags_handle_genai_blocks():
    gemini_blocks = [
        {"type": "text", "text": "Hi!", "extras": {"signature": "sig123"}},
    ]
    assert _extract_text_content(gemini_blocks) == "Hi!"
    assert _clean_think_tags(gemini_blocks) == "Hi!"

    gemma_blocks = [
        {"type": "thinking", "thinking": "Internal reasoning"},
        {"type": "text", "text": "Final answer"},
    ]
    assert _extract_text_content(gemma_blocks) == "Final answer"
    assert _clean_think_tags(gemma_blocks) == "Final answer"

    assert _clean_think_tags("<think>hidden</think>Visible") == "Visible"
    assert _clean_think_tags([]) == ""
