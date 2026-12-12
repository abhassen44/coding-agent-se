"""Unified service for OpenAI-compatible free cloud LLM providers (OpenRouter & Groq)."""
import json
import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import AsyncGenerator, Optional

import httpx
from dotenv import load_dotenv

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# Ensure .env values are loaded when services are imported directly
_backend_dir = Path(__file__).parent.parent.parent
load_dotenv(dotenv_path=_backend_dir / ".env", override=False)

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"


@dataclass(frozen=True)
class CloudProviderSpec:
    """Configuration for a cloud provider backend."""

    backend: str  # "openrouter" | "groq"
    model: str
    base_url: str
    env_var: str
    setup_url: str
    display_name: str


CLOUD_MODEL_MAPPING: dict[str, CloudProviderSpec] = {
    "openrouter-free": CloudProviderSpec(
        backend="openrouter",
        model="openrouter/free",
        base_url=OPENROUTER_BASE_URL,
        env_var="OPENROUTER_API_KEY",
        setup_url="https://openrouter.ai/keys",
        display_name="OpenRouter Auto (Free)",
    ),
    "or-nemotron-ultra": CloudProviderSpec(
        backend="openrouter",
        model="nvidia/nemotron-3-ultra-550b-a55b:free",
        base_url=OPENROUTER_BASE_URL,
        env_var="OPENROUTER_API_KEY",
        setup_url="https://openrouter.ai/keys",
        display_name="Nemotron 3 Ultra (OpenRouter Free)",
    ),
    "or-nemotron-lightning": CloudProviderSpec(
        backend="openrouter",
        model="nvidia/nemotron-3.5-lightning:free",
        base_url=OPENROUTER_BASE_URL,
        env_var="OPENROUTER_API_KEY",
        setup_url="https://openrouter.ai/keys",
        display_name="Nemotron 3.5 Lightning (OpenRouter Free)",
    ),
    "or-muse-ember": CloudProviderSpec(
        backend="openrouter",
        model="meta/muse-ember-1.1:free",
        base_url=OPENROUTER_BASE_URL,
        env_var="OPENROUTER_API_KEY",
        setup_url="https://openrouter.ai/keys",
        display_name="Muse Ember 1.1 (OpenRouter Free)",
    ),
    "groq-gpt-oss-120b": CloudProviderSpec(
        backend="groq",
        model="openai/gpt-oss-120b",
        base_url=GROQ_BASE_URL,
        env_var="GROQ_API_KEY",
        setup_url="https://console.groq.com/keys",
        display_name="GPT-OSS 120B (Groq Free)",
    ),
    "groq-qwen3.8-27b": CloudProviderSpec(
        backend="groq",
        model="qwen/qwen3.8-27b",
        base_url=GROQ_BASE_URL,
        env_var="GROQ_API_KEY",
        setup_url="https://console.groq.com/keys",
        display_name="Qwen 3.8 27B (Groq Free)",
    ),
}


def is_cloud_provider(provider_key: str) -> bool:
    """Check if the provider key targets an OpenRouter or Groq cloud model."""
    return provider_key in CLOUD_MODEL_MAPPING


def _resolve_api_key(spec: CloudProviderSpec) -> str:
    """Resolve the API key from process env first, then cached settings."""
    env_val = os.getenv(spec.env_var, "").strip()
    if env_val:
        return env_val
    settings = get_settings()
    if spec.backend == "openrouter":
        return (settings.openrouter_api_key or "").strip()
    return (settings.groq_api_key or "").strip()


def _build_headers(spec: CloudProviderSpec, api_key: str) -> dict[str, str]:
    """Build HTTP headers for OpenRouter or Groq OpenAI-compatible endpoints."""
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    if spec.backend == "openrouter":
        headers["HTTP-Referer"] = "http://localhost:3000"
        headers["X-Title"] = "Intelligent Coding Agent"
    return headers


class OpenAICompatService:
    """Chat and code intelligence service for OpenRouter and Groq models."""

    SYSTEM_PROMPT = """You are an expert coding assistant called ICA (Intelligent Coding Agent).
You help developers with:
- Writing clean, efficient, idiomatic code
- Explaining code concepts and logic
- Debugging errors and suggesting fixes
- Best practices and optimization

When generating code:
- Always use proper syntax highlighting with language identifiers
- Include helpful comments
- Follow language-specific conventions
- Handle edge cases appropriately

When explaining code:
- Break down complex logic step by step
- Highlight important patterns and concepts
- Point out potential issues or improvements

Support languages: Python, JavaScript, TypeScript, C++, Java, and more.

Format responses using Markdown with proper code blocks."""

    def __init__(self, provider_key: str):
        if provider_key not in CLOUD_MODEL_MAPPING:
            raise ValueError(f"Unknown cloud provider key: {provider_key}")
        self.provider_key = provider_key
        self.spec = CLOUD_MODEL_MAPPING[provider_key]
        self.model = self.spec.model
        logger.info("OpenAICompatService initialized (provider=%s, model=%s)", provider_key, self.model)

    def _missing_key_message(self) -> str:
        return (
            f"⚠️ **{self.spec.display_name} is not configured**\n\n"
            f"Add `{self.spec.env_var}` to `backend/.env`:\n\n"
            f"```\n{self.spec.env_var}=your-api-key-here\n```\n\n"
            f"Get a free API key at [{self.spec.setup_url}]({self.spec.setup_url})."
        )

    def _build_messages(
        self,
        message: str,
        chat_history: Optional[list[dict]] = None,
        context: Optional[str] = None,
    ) -> list[dict]:
        messages = [{"role": "system", "content": self.SYSTEM_PROMPT}]
        if chat_history:
            for msg in chat_history:
                role = "user" if msg["role"] == "user" else "assistant"
                messages.append({"role": role, "content": msg["content"]})

        if context:
            user_content = (
                "The following code snippets from the repository are relevant to the user's question:\n\n"
                f"{context}\n\n"
                "Use this context to provide accurate, repository-aware answers. "
                "Reference specific file paths and line numbers when helpful.\n\n"
                f"User: {message}"
            )
        else:
            user_content = message

        messages.append({"role": "user", "content": user_content})
        return messages

    def _format_http_error(self, status_code: int, body: str) -> str:
        if status_code == 401:
            return f"⚠️ **Authentication failed for {self.spec.display_name}** — check `{self.spec.env_var}` in `backend/.env`."
        if status_code in (413, 429):
            return (
                f"⚠️ **Rate limit or context cap reached on {self.spec.display_name}** "
                f"(HTTP {status_code}). Try again shortly or switch to Gemini / OpenRouter."
            )
        return f"⚠️ **{self.spec.display_name} error:** HTTP {status_code} - {body[:200]}"

    async def generate_response(
        self,
        message: str,
        chat_history: Optional[list[dict]] = None,
        context: Optional[str] = None,
    ) -> str:
        api_key = _resolve_api_key(self.spec)
        if not api_key:
            return self._missing_key_message()

        messages = self._build_messages(message, chat_history, context)
        url = f"{self.spec.base_url}/chat/completions"
        headers = _build_headers(self.spec, api_key)

        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.post(
                    url,
                    headers=headers,
                    json={
                        "model": self.model,
                        "messages": messages,
                        "temperature": 0.7,
                        "stream": False,
                    },
                )
                if resp.status_code != 200:
                    return self._format_http_error(resp.status_code, resp.text)
                data = resp.json()
                choices = data.get("choices") or []
                if not choices:
                    return "No response received."
                return (choices[0].get("message") or {}).get("content") or "No response received."
        except httpx.TimeoutException:
            return f"⚠️ **Request timed out** — {self.spec.display_name} took too long to respond."
        except Exception as exc:
            return f"⚠️ **{self.spec.display_name} error:** {type(exc).__name__}: {exc}"

    async def stream_response(
        self,
        message: str,
        chat_history: Optional[list[dict]] = None,
        context: Optional[str] = None,
    ) -> AsyncGenerator[str, None]:
        api_key = _resolve_api_key(self.spec)
        if not api_key:
            yield self._missing_key_message()
            return

        messages = self._build_messages(message, chat_history, context)
        url = f"{self.spec.base_url}/chat/completions"
        headers = _build_headers(self.spec, api_key)

        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream(
                    "POST",
                    url,
                    headers=headers,
                    json={
                        "model": self.model,
                        "messages": messages,
                        "temperature": 0.7,
                        "stream": True,
                    },
                ) as resp:
                    if resp.status_code != 200:
                        body = (await resp.aread()).decode("utf-8", errors="replace")
                        yield self._format_http_error(resp.status_code, body)
                        return

                    async for line in resp.aiter_lines():
                        stripped = line.strip()
                        if not stripped or not stripped.startswith("data:"):
                            continue
                        payload = stripped[5:].strip()
                        if payload == "[DONE]":
                            break
                        try:
                            data = json.loads(payload)
                        except json.JSONDecodeError:
                            continue
                        choices = data.get("choices") or []
                        if not choices:
                            continue
                        delta = choices[0].get("delta") or {}
                        content = delta.get("content")
                        if content:
                            yield content
        except httpx.TimeoutException:
            yield f"⚠️ **Request timed out** — {self.spec.display_name} took too long to respond."
        except Exception as exc:
            yield f"⚠️ **{self.spec.display_name} error:** {type(exc).__name__}: {exc}"

    async def generate_code(
        self,
        task: str,
        language: str,
        context: Optional[str] = None,
    ) -> str:
        prompt = f"""Generate {language} code for the following task:

**Task:** {task}

{f'**Context:** {context}' if context else ''}

Provide:
1. Complete, working code
2. Brief explanation of the approach
3. Usage example if applicable"""
        return await self.generate_response(prompt)

    async def explain_code(self, code: str, language: str) -> str:
        prompt = f"""Explain the following {language} code in detail:

```{language}
{code}
```

Provide:
1. Overall purpose and functionality
2. Line-by-line or section-by-section breakdown
3. Key concepts and patterns used
4. Potential improvements or issues"""
        return await self.generate_response(prompt)

    async def debug_code(self, code: str, error: str, language: str) -> str:
        prompt = f"""Debug the following {language} code that produces this error:

**Error:**
```
{error}
```

**Code:**
```{language}
{code}
```

Provide:
1. Root cause of the error
2. Fixed code with the issue resolved
3. Explanation of what was wrong
4. Tips to prevent similar issues"""
        return await self.generate_response(prompt)


_cloud_services: dict[str, OpenAICompatService] = {}


def get_cloud_service(provider_key: str) -> OpenAICompatService:
    """Get or create the cached OpenAICompatService instance for a provider key."""
    if provider_key not in _cloud_services:
        _cloud_services[provider_key] = OpenAICompatService(provider_key)
    return _cloud_services[provider_key]


def get_cloud_langchain_model(provider_key: str, context_size: int = 0):
    """Factory returning a LangChain ChatOpenAI instance for OpenRouter or Groq."""
    from langchain_openai import ChatOpenAI

    if provider_key not in CLOUD_MODEL_MAPPING:
        raise ValueError(f"Unknown cloud provider key: {provider_key}")

    spec = CLOUD_MODEL_MAPPING[provider_key]
    api_key = _resolve_api_key(spec)
    if not api_key:
        raise RuntimeError(
            f"{spec.env_var} is not configured. Add {spec.env_var} to backend/.env (get a free key at {spec.setup_url})."
        )

    default_headers = None
    if spec.backend == "openrouter":
        default_headers = {
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "Intelligent Coding Agent",
        }

    logger.info(
        "Agent using %s (model: %s, backend: %s, context ~%s tokens)",
        provider_key,
        spec.model,
        spec.backend,
        context_size,
    )
    return ChatOpenAI(
        model=spec.model,
        api_key=api_key,
        base_url=spec.base_url,
        temperature=0,
        max_tokens=4096,
        default_headers=default_headers,
    )
