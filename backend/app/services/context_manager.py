"""
Context Manager — Token-aware history injection & staged compaction for LLM calls.

Loads history from Redis (hot) → Postgres (cold), scales budgets by model,
compacts older turns into structured summaries instead of blind tail-drops,
and preserves tool errors/file mutations across turns.
"""
import logging
from typing import Any, Optional

from langchain_core.messages import AIMessage, HumanMessage

from app.services.conversation_service import ConversationService
from app.services.harness_context import DEFAULT_HISTORY_TOKEN_BUDGET, get_model_context_budget
from app.services.redis_memory import RedisMemory

logger = logging.getLogger(__name__)


class ContextManager:
    """Prepares conversation history for injection into LLM context."""

    MAX_HISTORY_TOKENS = DEFAULT_HISTORY_TOKEN_BUDGET
    MAX_TOOL_SUMMARY_CHARS = 600
    DB_FETCH_LIMIT = 100

    def __init__(
        self,
        redis_memory: RedisMemory,
        conv_service: ConversationService,
    ):
        self.redis = redis_memory
        self.conv = conv_service

    # ── Main entry point ─────────────────────────────────────────

    async def get_context_messages(
        self,
        conversation_id: int,
        token_budget: Optional[int] = None,
        provider: Optional[str] = None,
    ) -> list[dict]:
        """
        Load history for LLM injection.
        Strategy: Redis first (fast), Postgres fallback (cold start).
        Returns list of {"role": str, "content": str, "metadata": dict}.
        """
        budget = token_budget or (
            get_model_context_budget(provider) if provider else self.MAX_HISTORY_TOKENS
        )

        # Hot path — Redis
        messages = await self.redis.get_messages(conversation_id)
        if messages:
            logger.debug(f"Redis hit: {len(messages)} messages for conv {conversation_id}")
            return self._compact_to_budget(messages, budget)

        # Cold start — Postgres
        db_msgs = await self.conv.get_history(conversation_id, limit=self.DB_FETCH_LIMIT)
        if not db_msgs:
            return []

        messages = [
            {
                "role": m.role,
                "content": m.content,
                "metadata": m.metadata_json or {},
            }
            for m in db_msgs
        ]
        logger.debug(f"Postgres loaded: {len(messages)} messages for conv {conversation_id}")

        # Warm the Redis cache for next call
        for msg in messages:
            await self.redis.push_message(
                conversation_id, msg["role"], msg["content"], msg.get("metadata")
            )

        return self._compact_to_budget(messages, budget)

    # ── LangChain conversion ─────────────────────────────────────

    def to_langchain_messages(self, messages: list[dict]) -> list:
        """Convert DB/Redis messages to LangChain message objects for the agent."""
        lc_messages = []
        for msg in messages:
            role = msg["role"]
            content = msg["content"]

            if role == "user":
                lc_messages.append(HumanMessage(content=content))
            elif role in ("assistant", "agent", "compaction_summary"):
                lc_messages.append(AIMessage(content=content))
            elif role == "tool_summary":
                lc_messages.append(AIMessage(content=f"[Previous action: {content}]"))

        return lc_messages

    def to_chat_history_dicts(self, messages: list[dict]) -> list[dict]:
        """Convert to simple {role, content} dicts for the RAG chat service."""
        result = []
        for msg in messages:
            role = msg["role"]
            if role == "tool_summary":
                continue  # Skip raw tool summaries for RAG chat
            result.append({
                "role": "user" if role == "user" else "assistant",
                "content": msg["content"],
            })
        return result

    # ── Staged Compaction ────────────────────────────────────────

    def _compact_to_budget(
        self,
        messages: list[dict],
        budget: Optional[int] = None,
    ) -> list[dict]:
        """
        Keep recent messages within token budget, compacting evicted older turns into a
        structured checkpoint rather than dropping them silently.
        """
        max_tokens = budget or self.MAX_HISTORY_TOKENS
        total_tokens = 0
        kept: list[dict] = []

        # Walk backwards (newest first), reserving ~25% (min 80 tokens) for a compaction summary
        reserve_for_summary = min(250, max(80, max_tokens // 4))
        effective_budget = max(60, max_tokens - reserve_for_summary)

        for msg in reversed(messages):
            tokens = self._estimate_tokens(msg["content"])
            if kept and total_tokens + tokens > effective_budget:
                break
            kept.insert(0, msg)
            total_tokens += tokens

        if len(kept) == len(messages):
            return kept

        evicted = messages[: len(messages) - len(kept)]
        summary_msg = self._build_evicted_summary(evicted)
        logger.debug(
            "Compacted history: %s -> 1 summary + %s recent messages (%s tokens)",
            len(messages),
            len(kept),
            total_tokens,
        )
        return [summary_msg, *kept] if summary_msg else kept

    def _build_evicted_summary(self, evicted: list[dict]) -> Optional[dict]:
        """Synthesize a compact checkpoint of evicted older turns without losing errors."""
        if not evicted:
            return None
        user_topics: list[str] = []
        tool_actions: list[str] = []
        errors: list[str] = []

        for msg in evicted:
            role = msg.get("role", "")
            content = (msg.get("content") or "").strip()
            if not content:
                continue
            if role == "user":
                user_topics.append(content[:140].replace("\n", " "))
            elif role == "tool_summary":
                first_part = content[:120]
                if "[Error" in content or "[Exit code:" in content or "Traceback" in content:
                    errors.append(content[:180])
                else:
                    tool_actions.append(first_part)
            elif role in ("assistant", "compaction_summary"):
                if "[Prior session checkpoint]" in content:
                    tool_actions.append(content[:200])

        lines = ["[Prior session checkpoint]"]
        if user_topics:
            lines.append("Earlier user requests: " + " | ".join(user_topics[-3:]))
        if tool_actions:
            lines.append("Earlier actions: " + "; ".join(tool_actions[-6:]))
        if errors:
            lines.append("Earlier errors seen: " + "; ".join(errors[-3:]))

        if len(lines) == 1:
            return None
        return {
            "role": "compaction_summary",
            "content": "\n".join(lines),
            "metadata": {"compacted_count": len(evicted)},
        }

    # Preserve method alias in case any caller invokes _truncate_to_budget directly
    def _truncate_to_budget(self, messages: list[dict]) -> list[dict]:
        return self._compact_to_budget(messages, self.MAX_HISTORY_TOKENS)

    # ── Tool output summarization & structured metadata ──────────

    @staticmethod
    def build_tool_metadata(tool_name: str, args: dict[str, Any], output: str) -> dict[str, Any]:
        """Extract rich structured metadata for debugging and follow-up state reconstruction."""
        meta: dict[str, Any] = {
            "tool_name": tool_name,
            "full_output": (output or "")[:4000],
        }
        if isinstance(args, dict):
            path = args.get("path") or args.get("to_path") or args.get("from_path")
            if path:
                meta["path"] = str(path)
            if "command" in args:
                meta["command"] = str(args["command"])[:200]
        return meta

    @staticmethod
    def summarize_tool_output(
        tool_name: str,
        args: dict,
        output: str,
    ) -> str:
        """
        Condense a tool result for storage as a tool_summary message while retaining
        key path/command context and trailing error/exit status lines.
        """
        target = ""
        if isinstance(args, dict):
            target = (
                args.get("path")
                or args.get("to_path")
                or args.get("command")
                or args.get("query")
                or args.get("pattern")
                or ""
            )
        if isinstance(target, str) and len(target) > 80:
            target = target[:77] + "..."

        max_chars = ContextManager.MAX_TOOL_SUMMARY_CHARS
        cleaned = (output or "").strip()
        if len(cleaned) > max_chars:
            head_len = max_chars // 3
            tail_len = max_chars - head_len - 10
            short_output = f"{cleaned[:head_len]} ... {cleaned[-tail_len:]}"
        else:
            short_output = cleaned
        short_output = short_output.replace("\n", " ").strip()

        return f"{tool_name}({target}) → {short_output}"

    # ── Helpers ──────────────────────────────────────────────────

    @staticmethod
    def _estimate_tokens(text: str) -> int:
        """Rough token estimate: ~4 chars per token."""
        return len(text) // 4

