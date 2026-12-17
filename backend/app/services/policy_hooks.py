"""Deterministic PreToolUse Guardrails, Permission Matrix & HITL Approval Broker (Phase 4)."""
from __future__ import annotations

import asyncio
import json
import logging
import posixpath
import re
import shlex
import uuid
from contextlib import suppress
from dataclasses import dataclass, field
from typing import Any, Literal, Optional

logger = logging.getLogger(__name__)

Decision = Literal["allow", "ask", "deny"]

READ_TOOLS = frozenset(
    {
        "read_file",
        "list_files",
        "find_files",
        "search_code",
        "semantic_search",
        "get_git_status",
    }
)
EDIT_TOOLS = frozenset({"apply_patch", "write_file", "move_file"})
DELETE_TOOLS = frozenset({"delete_file"})
SHELL_TOOLS = frozenset({"run_command", "run_tests"})

_SAFE_ENV_ALLOWLIST = frozenset(
    {".env.example", ".env.sample", ".env.template", ".env.schema", ".env.dist"}
)
_SECRET_FILENAMES = frozenset(
    {"id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", ".npmrc", ".pypirc", ".netrc", ".htpasswd"}
)
_SENSITIVE_DIR_PREFIXES = (".ssh/", ".aws/", ".gnupg/", ".kube/")
_SYSTEM_PREFIXES = ("etc/", "proc/", "sys/", "root/", "var/run/", "boot/", "dev/")

_PROTECTED_METADATA_MUTATE_RE = re.compile(r"^(?:\.ica(?:/|$)|\.git(?:/|$))")
_ENV_FILE_RE = re.compile(r"(?:^|/)\.env(?:\.[^/]+)?$", re.IGNORECASE)

# Deterministic catastrophic shell patterns that are always denied
_CATASTROPHIC_SHELL_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(r"\brm\s+[^\n]*-[^\n]*[rf][^\n]*\s+(?:/(?:\*|\s|$)|/workspace/?(?:\s|$))"),
        "Destructive recursive deletion of root or entire workspace is blocked.",
    ),
    (
        re.compile(r":\(\)\s*\{[^}]*:\|:&\s*\}\s*;:"),
        "Fork-bomb shell construct detected and blocked.",
    ),
    (
        re.compile(r"\b(?:mkfs(?:\.[a-z0-9]+)?|fdisk|parted|wipefs)\b"),
        "Disk/partition manipulation commands are blocked.",
    ),
    (
        re.compile(r"\bdd\b[^\n]*\bof=/dev/"),
        "Raw device write command is blocked.",
    ),
    (
        re.compile(r"/dev/(?:tcp|udp)/|\bnc(?:at)?\b[^\n]*\s-(?:e|c)\b"),
        "Network reverse-shell pattern detected and blocked.",
    ),
    (
        re.compile(r"(?:curl|wget)[^\n]*\|\s*(?:ba|z)?sh\b"),
        "Piping remote scripts directly into a shell is blocked.",
    ),
    (
        re.compile(r"docker\.sock|--privileged"),
        "Container daemon socket or privileged flags are blocked.",
    ),
    (
        re.compile(r"\.ica/(?:shadow\.git|policy\.json)"),
        "Shell access to internal ICA snapshot/policy metadata is blocked.",
    ),
    (
        re.compile(
            r"(?:^|[\s/'\"])(?:\.env(?:\.(?!example\b|sample\b|template\b|schema\b|dist\b)[a-z0-9_.-]+)?|\.ssh/(?:id_rsa|id_ed25519|id_ecdsa|id_dsa)|\.aws/credentials)(?:$|[\s'\"])",
            re.IGNORECASE,
        ),
        "Shell access to protected secret or credential files is blocked.",
    ),
]

# Shell chaining operators that prevent single-command safe read/test auto-approval
_SHELL_META_RE = re.compile(r"(?:;|&&|\|\||\||`|\$\(|>|>>|\n)")

_SAFE_SHELL_PREFIXES: tuple[tuple[str, ...], ...] = (
    ("pytest",),
    ("python", "-m", "pytest"),
    ("python3", "-m", "pytest"),
    ("python", "-m", "unittest"),
    ("python3", "-m", "unittest"),
    ("python", "-m", "py_compile"),
    ("python3", "-m", "py_compile"),
    ("python", "--version"),
    ("python3", "--version"),
    ("node", "--version"),
    ("node", "-v"),
    ("npm", "test"),
    ("npm", "run", "test"),
    ("npm", "run", "lint"),
    ("npm", "run", "typecheck"),
    ("npm", "run", "check"),
    ("npm", "run", "build"),
    ("npx", "tsc"),
    ("npx", "vitest"),
    ("npx", "eslint"),
    ("vitest",),
    ("ruff", "check"),
    ("flake8",),
    ("mypy",),
    ("eslint",),
    ("git", "status"),
    ("git", "diff"),
    ("git", "log"),
    ("ls",),
    ("pwd",),
)


@dataclass(frozen=True)
class HookVerdict:
    """Result of PreToolUse guardrail & permission policy evaluation."""

    decision: Decision
    category: str
    reason: str
    risk: str = "low"


@dataclass
class WorkspacePolicy:
    """Optional workspace overrides parsed from `/workspace/.ica/policy.json`."""

    tools: dict[str, Decision] = field(default_factory=dict)
    shell_allow_prefixes: list[str] = field(default_factory=list)
    shell_deny_patterns: list[str] = field(default_factory=list)


def normalize_workspace_relpath(raw_path: str) -> Optional[str]:
    """Normalize a workspace-relative path; returns None if empty or escapes workspace."""
    if raw_path is None:
        return None
    cleaned = raw_path.strip().replace("\\", "/")
    if cleaned.startswith("/workspace/"):
        cleaned = cleaned[len("/workspace/") :]
    elif cleaned == "/workspace":
        cleaned = "."
    elif cleaned.startswith("/"):
        cleaned = cleaned.lstrip("/")

    if not cleaned or cleaned == ".":
        return "."

    norm = posixpath.normpath(cleaned)
    if norm == ".." or norm.startswith("../"):
        return None
    if norm.startswith(_SYSTEM_PREFIXES):
        return None
    return norm


def is_protected_secret_path(rel_path: str) -> bool:
    """Return True if the normalized path targets sensitive credentials or private keys."""
    lower = rel_path.lower()
    basename = posixpath.basename(lower)

    if _ENV_FILE_RE.search(lower) and basename not in _SAFE_ENV_ALLOWLIST:
        return True
    if basename in _SECRET_FILENAMES:
        return True
    if any(lower == p.rstrip("/") or lower.startswith(p) for p in _SENSITIVE_DIR_PREFIXES):
        return True
    return False


def _matches_prefix(tokens: list[str], prefix: tuple[str, ...]) -> bool:
    return len(tokens) >= len(prefix) and tuple(tokens[: len(prefix)]) == prefix


def is_safe_readonly_or_test_command(command: str) -> bool:
    """Check whether a shell command is a single clean test/lint/read inspection command."""
    cmd = (command or "").strip()
    if not cmd or _SHELL_META_RE.search(cmd):
        return False
    try:
        tokens = shlex.split(cmd)
    except ValueError:
        return False
    if not tokens:
        return False
    return any(_matches_prefix(tokens, prefix) for prefix in _SAFE_SHELL_PREFIXES)


def parse_workspace_policy(raw_json: str) -> WorkspacePolicy:
    """Parse `/workspace/.ica/policy.json` safely, ignoring malformed fields."""
    if not raw_json or not raw_json.strip():
        return WorkspacePolicy()
    try:
        data = json.loads(raw_json)
    except json.JSONDecodeError:
        return WorkspacePolicy()
    if not isinstance(data, dict):
        return WorkspacePolicy()

    valid_decisions = {"allow", "ask", "deny"}
    raw_tools = data.get("tools") or {}
    tools: dict[str, Decision] = {}
    if isinstance(raw_tools, dict):
        for k, v in raw_tools.items():
            if isinstance(k, str) and v in valid_decisions:
                tools[k] = v

    raw_allow = data.get("shell_allow_prefixes") or []
    shell_allow = [str(p).strip() for p in raw_allow if isinstance(p, str) and p.strip()]

    raw_deny = data.get("shell_deny_patterns") or []
    shell_deny = [str(p) for p in raw_deny if isinstance(p, str) and p]

    return WorkspacePolicy(
        tools=tools,
        shell_allow_prefixes=shell_allow,
        shell_deny_patterns=shell_deny,
    )


async def load_workspace_policy(container_id: str, timeout: float = 1.5) -> WorkspacePolicy:
    """Fetch `/workspace/.ica/policy.json` from the container if present."""
    if not container_id:
        return WorkspacePolicy()
    script = "if [ -f /workspace/.ica/policy.json ]; then head -c 8192 /workspace/.ica/policy.json; fi"
    try:
        proc = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            container_id,
            "/bin/sh",
            "-c",
            script,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout_b, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except (asyncio.TimeoutError, Exception):
        return WorkspacePolicy()

    if getattr(proc, "returncode", 1) != 0 or not stdout_b:
        return WorkspacePolicy()
    return parse_workspace_policy(stdout_b.decode("utf-8", errors="replace"))


def _extract_candidate_paths(tool_name: str, args: dict[str, Any]) -> list[str]:
    paths: list[str] = []
    for key in ("path", "from_path", "to_path"):
        val = args.get(key)
        if isinstance(val, str) and val.strip():
            paths.append(val)
    return paths


def evaluate_pre_tool_use(
    tool_name: str,
    args: Optional[dict[str, Any]] = None,
    *,
    policy: Optional[WorkspacePolicy] = None,
    approval_mode: str = "interactive",
    session_allowed_categories: Optional[set[str]] = None,
) -> HookVerdict:
    """Evaluate deterministic PreToolUse guardrails + workspace permission policy."""
    tool_args = args if isinstance(args, dict) else {}
    pol = policy or WorkspacePolicy()
    session_allowed = session_allowed_categories or set()

    # ── 1. Non-overridable security guardrails (paths & shell) ─────────────
    for raw_path in _extract_candidate_paths(tool_name, tool_args):
        norm = normalize_workspace_relpath(raw_path)
        if norm is None:
            return HookVerdict(
                decision="deny",
                category="security",
                reason=f"Path `{raw_path}` escapes workspace boundary.",
                risk="critical",
            )
        if is_protected_secret_path(norm):
            return HookVerdict(
                decision="deny",
                category="security",
                reason=f"Access to protected secret/credential path `{norm}` is blocked.",
                risk="critical",
            )
        if tool_name in (EDIT_TOOLS | DELETE_TOOLS) and _PROTECTED_METADATA_MUTATE_RE.match(norm):
            return HookVerdict(
                decision="deny",
                category="security",
                reason=f"Mutating protected workspace metadata `{norm}` is blocked.",
                risk="critical",
            )
        if tool_name in DELETE_TOOLS and norm == ".":
            return HookVerdict(
                decision="deny",
                category="security",
                reason="Deleting workspace root `.` is blocked.",
                risk="critical",
            )

    if tool_name in SHELL_TOOLS:
        command = str(tool_args.get("command") or "")
        for pat, err_msg in _CATASTROPHIC_SHELL_PATTERNS:
            if pat.search(command):
                return HookVerdict(
                    decision="deny",
                    category="security",
                    reason=err_msg,
                    risk="critical",
                )
        for user_pat in pol.shell_deny_patterns:
            with suppress(re.error):
                if re.search(user_pat, command):
                    return HookVerdict(
                        decision="deny",
                        category="shell",
                        reason=f"Command blocked by workspace policy rule `{user_pat}`.",
                        risk="high",
                    )

    # ── 2. Category classification & baseline policy ───────────────────────
    if tool_name in READ_TOOLS:
        category = "read"
        baseline: Decision = "allow"
        risk = "low"
        reason = f"Read-only tool `{tool_name}`"
    elif tool_name in EDIT_TOOLS:
        category = "edit"
        baseline = "allow"  # Protected by Shadow Git pre-turn snapshot
        risk = "medium"
        reason = f"Workspace edit `{tool_name}`"
    elif tool_name in DELETE_TOOLS:
        category = "delete"
        baseline = "ask"
        risk = "high"
        reason = f"Delete `{tool_args.get('path', '')}` from workspace"
    elif tool_name in SHELL_TOOLS:
        category = "shell"
        command = str(tool_args.get("command") or "").strip()
        is_allowed_prefix = any(command.startswith(p) for p in pol.shell_allow_prefixes)
        if is_allowed_prefix or is_safe_readonly_or_test_command(command):
            baseline = "allow"
            risk = "low"
            reason = f"Verified read/test command `{command[:80]}`"
        else:
            baseline = "ask"
            risk = "high"
            reason = f"Execute shell command `{command[:120]}`"
    else:
        return HookVerdict(
            decision="deny",
            category="security",
            reason=f"Unknown tool `{tool_name}` is not permitted.",
            risk="high",
        )

    # ── 3. Apply explicit `.ica/policy.json` overrides ─────────────────────
    override = pol.tools.get(tool_name) or pol.tools.get(category)
    decision: Decision = override if override else baseline

    if decision == "deny":
        return HookVerdict(
            decision="deny",
            category=category,
            reason=f"`{tool_name}` is denied by workspace permission policy.",
            risk=risk,
        )

    # ── 4. Apply session Always-Allow or explicit request auto_all mode ─────
    if decision == "ask":
        if approval_mode == "auto_all" or category in session_allowed:
            return HookVerdict(decision="allow", category=category, reason=reason, risk=risk)

    return HookVerdict(decision=decision, category=category, reason=reason, risk=risk)


# ── In-Process HITL Approval Broker ──────────────────────────────────────────


@dataclass
class PendingApproval:
    """Single awaiting interactive permission request scoped to a user & run."""

    run_id: str
    approval_id: str
    user_id: int
    workspace_id: int
    tool_name: str
    category: str
    args: dict[str, Any]
    reason: str
    risk: str
    event: asyncio.Event = field(default_factory=asyncio.Event)
    decision: Optional[Literal["allow_once", "allow_session", "deny"]] = None


class ApprovalBroker:
    """Coordinates live SSE pauses (`approval_required`) with `POST /agent/approve`."""

    def __init__(self) -> None:
        self._pending: dict[tuple[str, str], PendingApproval] = {}

    def create_pending(
        self,
        *,
        run_id: str,
        user_id: int,
        workspace_id: int,
        tool_name: str,
        category: str,
        args: dict[str, Any],
        reason: str,
        risk: str,
    ) -> PendingApproval:
        approval_id = uuid.uuid4().hex[:12]
        entry = PendingApproval(
            run_id=run_id,
            approval_id=approval_id,
            user_id=user_id,
            workspace_id=workspace_id,
            tool_name=tool_name,
            category=category,
            args=args,
            reason=reason,
            risk=risk,
        )
        self._pending[(run_id, approval_id)] = entry
        return entry

    async def wait_for_decision(
        self, run_id: str, approval_id: str, timeout: float = 300.0
    ) -> Literal["allow_once", "allow_session", "deny"]:
        key = (run_id, approval_id)
        entry = self._pending.get(key)
        if not entry:
            return "deny"
        try:
            await asyncio.wait_for(entry.event.wait(), timeout=timeout)
            return entry.decision or "deny"
        except asyncio.TimeoutError:
            return "deny"
        finally:
            self._pending.pop(key, None)

    def resolve(
        self,
        *,
        run_id: str,
        approval_id: str,
        user_id: int,
        decision: Literal["allow_once", "allow_session", "deny"],
    ) -> bool:
        key = (run_id, approval_id)
        entry = self._pending.get(key)
        if not entry:
            return False
        if entry.user_id != user_id:
            raise PermissionError("Cannot resolve approval belonging to another user")
        entry.decision = decision
        entry.event.set()
        return True

    def cancel_run(self, run_id: str) -> None:
        """Unblock and drop any pending approvals for a cancelled or finished run."""
        keys = [k for k in self._pending if k[0] == run_id]
        for key in keys:
            entry = self._pending.pop(key, None)
            if entry:
                entry.decision = "deny"
                entry.event.set()


approval_broker = ApprovalBroker()
