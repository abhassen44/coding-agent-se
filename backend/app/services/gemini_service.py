"""Service for interacting with Google Gemini AI."""
import logging
import os
import asyncio
from typing import AsyncGenerator, Optional
from dotenv import load_dotenv
from pathlib import Path
from google import genai
from google.genai import types

logger = logging.getLogger(__name__)

# Load variables from .env file into environment
# Explicitly load from backend directory
backend_dir = Path(__file__).parent.parent.parent
env_path = backend_dir / ".env"
load_dotenv(dotenv_path=env_path, override=True)

# Fetch key from environment
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_CHAT_MODEL = (os.getenv("GEMINI_CHAT_MODEL") or "gemini-3.8-flash").strip()

# Map frontend provider keys to Google AI Studio Free Tier model IDs
GEMINI_MODEL_MAPPING = {
    "gemini": GEMINI_CHAT_MODEL,
    "gemini-hydrogen": "gemini-4-hydrogen",
    "gemini-3.6-flash": "gemini-3.6-flash",
    "gemini-flash-lite": "gemini-3.5-flash-lite",
    "gemma4": "gemma-4-31b-it",
    "gemma4-26b": "gemma-4-26b-a4b-it",
}

# We no longer configure globally, but instantiate the client.
_api_configured = False
if GEMINI_API_KEY and GEMINI_API_KEY != "your-gemini-api-key":
    _api_configured = True
    print("Gemini API configured successfully")
else:
    print("Gemini API NOT configured - key missing or placeholder")


def resolve_gemini_model(provider_key: str = "gemini") -> str:
    """Resolve a frontend provider key to a Google Gemini/Gemma model ID."""
    if provider_key == "gemini":
        return (os.getenv("GEMINI_CHAT_MODEL") or GEMINI_CHAT_MODEL).strip()
    return GEMINI_MODEL_MAPPING.get(provider_key, GEMINI_CHAT_MODEL)


def is_gemini_provider(provider_key: str) -> bool:
    """Check if the provider key targets a Google Gemini API model."""
    return provider_key in GEMINI_MODEL_MAPPING


class GeminiService:
    """Service for interacting with Google Gemini AI."""
    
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

    def __init__(self, provider_key: str = "gemini"):
        self.provider_key = provider_key
        self.model = resolve_gemini_model(provider_key)
        if _api_configured:
            try:
                self.client = genai.Client(api_key=GEMINI_API_KEY)
                print(f"Gemini client initialized successfully (model: {self.model})")
            except Exception as e:
                print(f"Failed to initialize Gemini client: {e}")
                self.client = None
        else:
            self.client = None
            print("Gemini client not initialized - API not configured")

    @staticmethod
    def _build_prompt_and_history(
        message: str,
        chat_history: Optional[list[dict]] = None,
        context: Optional[str] = None,
    ) -> tuple[str, list[types.Content]]:
        """Build the contextual user prompt and Gemini history list."""
        if context:
            full_message = f"""The following code snippets from the repository are relevant to the user's question:

{context}

Use this context to provide accurate, repository-aware answers. Reference specific file paths and line numbers when helpful.

User: {message}"""
        else:
            full_message = message

        history: list[types.Content] = []
        if chat_history:
            for msg in chat_history:
                role = "user" if msg["role"] == "user" else "model"
                history.append(types.Content(role=role, parts=[types.Part.from_text(text=msg["content"])]))

        return full_message, history
    
    async def generate_response(
        self,
        message: str,
        chat_history: Optional[list[dict]] = None,
        context: Optional[str] = None,
    ) -> str:
        """Generate a response from the AI model with optional RAG context."""
        if self.client is None:
            return "⚠️ **Gemini API not configured or failed to initialize**\n\nTo enable AI responses, please add your valid Gemini API key to the `.env` file:\n\n```\nGEMINI_API_KEY=your-actual-api-key-here\n```\n\nYou can get an API key from [Google AI Studio](https://aistudio.google.com/)."
        
        try:
            full_message, history = self._build_prompt_and_history(message, chat_history, context)
            
            # Create chat session using async client
            chat = self.client.aio.chats.create(
                model=self.model,
                config=types.GenerateContentConfig(
                    system_instruction=self.SYSTEM_PROMPT,
                    max_output_tokens=8192,
                ),
                history=history if history else None
            )
            
            # Generate response
            response = await chat.send_message(full_message)
            return response.text or ""
        except Exception as e:
            return f"I apologize, but I encountered an error: {repr(e)}\n\nPlease check if the Gemini API key is configured correctly and has valid permissions."
    
    async def stream_response(
        self,
        message: str,
        chat_history: Optional[list[dict]] = None,
        context: Optional[str] = None,
    ) -> AsyncGenerator[str, None]:
        """Stream a response from the AI model with optional RAG context."""
        if self.client is None:
            yield "⚠️ **Gemini API not configured or failed to initialize**\n\nTo enable AI responses, please add your Gemini API key to the `.env` file.\n\nGet your key from [Google AI Studio](https://aistudio.google.com/)."
            return
        
        try:
            full_message, history = self._build_prompt_and_history(message, chat_history, context)
            
            # Create chat session using async client
            chat = self.client.aio.chats.create(
                model=self.model,
                config=types.GenerateContentConfig(
                    system_instruction=self.SYSTEM_PROMPT,
                    max_output_tokens=8192,
                ),
                history=history if history else None
            )
            
            # Generate streaming response
            response_stream = await chat.send_message_stream(full_message)
            
            async for chunk in response_stream:
                if chunk.text:
                    yield chunk.text
        except Exception as e:
            yield f"Error: {str(e)}"
    
    async def generate_code(
        self,
        task: str,
        language: str,
        context: Optional[str] = None,
    ) -> str:
        """Generate code for a specific task."""
        prompt = f"""Generate {language} code for the following task:

**Task:** {task}

{f'**Context:** {context}' if context else ''}

Provide:
1. Complete, working code
2. Brief explanation of the approach
3. Usage example if applicable"""
        
        return await self.generate_response(prompt)
    
    async def explain_code(self, code: str, language: str) -> str:
        """Explain a piece of code."""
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
    
    async def debug_code(
        self,
        code: str,
        error: str,
        language: str,
    ) -> str:
        """Debug code and suggest fixes."""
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

    async def diagnose_execution_error(
        self,
        code: str,
        language: str,
        stderr: str,
        exit_code: Optional[int] = None,
    ) -> str:
        """Diagnose a code execution error using AI."""
        prompt = f"""Analyze this failed code execution and provide a diagnostic:

**Language:** {language}
**Exit Code:** {exit_code}

**Code:**
```{language}
{code}
```

**Error Output (stderr):**
```
{stderr}
```

Provide:
1. **Root Cause** — What caused the error
2. **Fix** — Corrected code with the issue resolved
3. **Explanation** — Why the fix works
4. **Prevention** — Tips to avoid similar errors"""

        return await self.generate_response(prompt)


# Singleton storage per provider key
_gemini_services: dict[str, GeminiService] = {}


def get_gemini_service(provider_key: str = "gemini") -> GeminiService:
    """Get or create the Gemini service instance for the requested provider key."""
    if provider_key not in _gemini_services:
        _gemini_services[provider_key] = GeminiService(provider_key)
    return _gemini_services[provider_key]


def get_gemini_langchain_model(provider_key: str = "gemini", context_size: int = 0):
    """Factory to get LangChain's ChatGoogleGenerativeAI model for Agent usage."""
    from langchain_google_genai import ChatGoogleGenerativeAI

    model_name = resolve_gemini_model(provider_key)
    api_key = os.getenv("GEMINI_API_KEY") or GEMINI_API_KEY
    logger.info(
        "Agent using %s (model: %s) via Gemini API (context ~%s tokens)",
        provider_key,
        model_name,
        context_size,
    )
    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=api_key,
        temperature=0,
        max_output_tokens=8192,
    )
