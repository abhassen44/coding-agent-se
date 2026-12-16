"""WebSocket terminal endpoint — streams a shell inside a workspace container."""
import asyncio
from datetime import datetime
import hashlib
import logging
import subprocess
import threading
import time
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker, get_db
from app.core.security import create_ws_ticket, decode_ws_ticket
from app.api.deps import get_current_user
from app.models.user import User
from app.models.workspace import Workspace
from app.services.auth_service import AuthService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/terminal", tags=["Terminal"])

# ── Constants ──────────────────────────────────────────────────────────────────
READ_CHUNK = 4096
STDOUT_SEND_TIMEOUT = 5        # seconds
WS_RECEIVE_TIMEOUT = 1.0       # seconds
PROCESS_KILL_TIMEOUT = 2       # seconds
MAX_INPUT_BUFFER = 4096        # chars/bytes — prevent unbounded growth
SESSION_RECHECK_INTERVAL = 10  # seconds
ACTIVITY_TOUCH_INTERVAL = 60   # seconds

# Track consumed single-use WebSocket ticket IDs until they naturally expire.
_USED_WS_TICKETS: dict[str, float] = {}
_USED_WS_TICKETS_LOCK = threading.Lock()


def _consume_ws_ticket(ticket: str, payload: dict) -> bool:
    """Enforce single-use WebSocket tickets; return False if already consumed."""
    now = time.time()
    ticket_key = str(payload.get("jti") or hashlib.sha256(ticket.encode("utf-8")).hexdigest())
    exp = float(payload.get("exp") or (now + 60))
    with _USED_WS_TICKETS_LOCK:
        expired_keys = [k for k, expires_at in _USED_WS_TICKETS.items() if expires_at <= now]
        for k in expired_keys:
            _USED_WS_TICKETS.pop(k, None)
        if ticket_key in _USED_WS_TICKETS:
            return False
        _USED_WS_TICKETS[ticket_key] = exp
        return True


def _write_stdin(process: subprocess.Popen, data: bytes) -> None:
    """Blocking write+flush helper intended to run via asyncio.to_thread."""
    if process.stdin is None or process.poll() is not None:
        return
    process.stdin.write(data)
    process.stdin.flush()


def _detect_pty_mode(container_id: str) -> str:
    """Probe container once for python3 or util-linux script to allocate a real PTY."""
    try:
        res = subprocess.run(
            [
                "docker",
                "exec",
                container_id,
                "/bin/sh",
                "-c",
                "if command -v python3 >/dev/null 2>&1; then echo python3; "
                "elif command -v script >/dev/null 2>&1; then echo script; "
                "else echo plain; fi",
            ],
            capture_output=True,
            text=True,
            timeout=5,
        )
        mode = res.stdout.strip()
        if mode in {"python3", "script"}:
            return mode
    except Exception:
        pass
    return "plain"


async def _check_session_active(workspace_id: int, user_id: int) -> tuple[bool, str]:
    """Verify user is still active and workspace is still running."""
    try:
        async with async_session_maker() as db:
            user = await AuthService(db).get_user_by_id(user_id)
            if not user or not user.is_active:
                return False, "User account inactive"
            ws_res = await db.execute(
                select(Workspace).where(
                    Workspace.id == workspace_id,
                    Workspace.user_id == user_id,
                )
            )
            ws = ws_res.scalar_one_or_none()
            if not ws or ws.status != "running" or not ws.container_id:
                return False, "Workspace stopped or unavailable"
            return True, ""
    except Exception:
        logger.exception("Failed periodic terminal session verification")
        return True, ""


async def _touch_workspace_activity(workspace_id: int) -> None:
    """Refresh Workspace.last_accessed_at so active terminal sessions are not reaped."""
    try:
        async with async_session_maker() as db:
            await db.execute(
                update(Workspace)
                .where(Workspace.id == workspace_id)
                .values(last_accessed_at=datetime.utcnow())
            )
            await db.commit()
    except Exception:
        logger.debug("Could not touch workspace %s activity timestamp", workspace_id)


# ── Auth helper ───────────────────────────────────────────────────────────────
async def _authenticate_ws(ticket: str, workspace_id: int) -> int | None:
    """Validate a short-lived, single-use terminal ticket and return user_id, or None."""
    payload = decode_ws_ticket(ticket)
    if not payload:
        return None
    try:
        ticket_ws_id = int(payload.get("workspace_id", -1))
    except (TypeError, ValueError):
        return None
    if ticket_ws_id != workspace_id:
        return None
    user_id_raw = payload.get("sub")
    try:
        uid = int(user_id_raw) if user_id_raw is not None else None
    except (TypeError, ValueError):
        return None
    if uid is None:
        return None

    try:
        async with async_session_maker() as db:
            auth_service = AuthService(db)
            user = await auth_service.get_user_by_id(uid)
            if not user or not user.is_active:
                return None
            token_tv = payload.get("tv")
            if (token_tv is not None and token_tv != user.token_version) or (
                token_tv is None and user.token_version > 1
            ):
                return None
            if not _consume_ws_ticket(ticket, payload):
                return None
            return user.id
    except Exception:
        logger.exception("DB error during WS authentication")
    return None


# ── Workspace lookup ──────────────────────────────────────────────────────────
async def _get_workspace(workspace_id: int, user_id: int) -> Workspace | None:
    """Return workspace if it belongs to user, else None."""
    async with async_session_maker() as db:
        result = await db.execute(
            select(Workspace).where(
                Workspace.id == workspace_id,
                Workspace.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()


# ── Stdout reader (background thread) ────────────────────────────────────────
def _make_stdout_reader(
    process: subprocess.Popen,
    websocket: WebSocket,
    loop: asyncio.AbstractEventLoop,
    closed: threading.Event,
):
    """Return a thread-target that pipes process stdout to the WebSocket."""

    def _read():
        try:
            while not closed.is_set():
                data = process.stdout.read(READ_CHUNK)
                if not data:
                    break
                text = data.decode("utf-8", errors="replace")
                # Normalise line endings cleanly for xterm.js without double-\r
                text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\n", "\r\n")
                future = asyncio.run_coroutine_threadsafe(
                    websocket.send_text(text), loop
                )
                try:
                    future.result(timeout=STDOUT_SEND_TIMEOUT)
                except Exception as exc:
                    logger.warning(f"stdout send failed: {exc}")
                    break
        except Exception:
            if not closed.is_set():
                logger.exception("Unexpected error in stdout reader thread")
        finally:
            closed.set()

    return _read


# ── Process input handler ─────────────────────────────────────────────────────
async def _handle_input(
    raw: bytes,
    process: subprocess.Popen,
    websocket: WebSocket,
    input_buffer: list[str],
    closed: threading.Event,
    raw_pty: bool = False,
) -> bool:
    """
    Process a chunk of raw bytes from the WebSocket client.
    Returns False if the session should end.
    """
    if closed.is_set() or process.stdin is None or process.poll() is not None:
        return False

    if raw_pty:
        # In real PTY mode the container shell handles echo, escape keys, UTF-8 editing, and signals.
        if raw:
            await asyncio.to_thread(_write_stdin, process, raw[:MAX_INPUT_BUFFER * 4])
        return True

    text = raw.decode("utf-8", errors="replace")

    i = 0
    while i < len(text):
        if closed.is_set() or process.stdin is None or process.poll() is not None:
            return False

        ch = text[i]

        if ch in ("\r", "\n"):
            await websocket.send_text("\r\n")
            line = "".join(input_buffer) + "\n"
            await asyncio.to_thread(_write_stdin, process, line.encode("utf-8"))
            input_buffer.clear()

        elif ch in ("\x7f", "\x08"):  # Backspace / DEL
            if input_buffer:
                input_buffer.pop()
                await websocket.send_text("\b \b")

        elif ch == "\x03":  # Ctrl-C
            await websocket.send_text("^C\r\n")
            input_buffer.clear()
            await asyncio.to_thread(_write_stdin, process, b"\x03\n")

        elif ch == "\x04":  # Ctrl-D (EOF)
            return False

        elif ch == "\t":  # Tab — forward to bash for completion
            await asyncio.to_thread(_write_stdin, process, b"\t")

        elif ch == "\x1b":  # Escape / ANSI sequence (e.g. arrows)
            seq = text[i : i + 6] if i + 1 < len(text) and text[i + 1] == "[" else ch
            await asyncio.to_thread(_write_stdin, process, seq.encode("utf-8"))
            i += len(seq)
            continue

        elif ch.isprintable():
            if len(input_buffer) < MAX_INPUT_BUFFER:
                await websocket.send_text(ch)
                input_buffer.append(ch)

        i += 1

    return True


# ── Main endpoint ─────────────────────────────────────────────────────────────
@router.post("/{workspace_id}/ticket")
async def create_terminal_ticket(
    workspace_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mint a 60-second single-use ticket for the terminal WebSocket."""
    result = await db.execute(
        select(Workspace).where(
            Workspace.id == workspace_id,
            Workspace.user_id == current_user.id,
        )
    )
    workspace = result.scalar_one_or_none()
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")
    if workspace.status != "running" or not workspace.container_id:
        raise HTTPException(status_code=400, detail="Workspace is not running")
    return {
        "ticket": create_ws_ticket(
            current_user.id,
            workspace_id,
            token_version=current_user.token_version,
        ),
        "expires_in": 60,
    }


@router.websocket("/{workspace_id}")
async def terminal_ws(
    websocket: WebSocket,
    workspace_id: int,
    ticket: str = Query(...),
):
    """
    WebSocket terminal endpoint using `docker exec` subprocess.
    Compatible with Docker Desktop (Windows/macOS) and Linux.
    """
    # ── Auth ──
    user_id = await _authenticate_ws(ticket, workspace_id)
    if user_id is None:
        await websocket.close(code=4001, reason="Unauthorized")
        return

    # ── Workspace ownership & readiness ──
    workspace = await _get_workspace(workspace_id, user_id)
    if not workspace:
        await websocket.close(code=4004, reason="Workspace not found")
        return
    if workspace.status != "running":
        await websocket.close(code=4003, reason=f"Workspace is {workspace.status}, not running")
        return
    if not workspace.container_id:
        await websocket.close(code=4003, reason="No container for this workspace")
        return

    await websocket.accept()
    await _touch_workspace_activity(workspace_id)

    pty_mode = await asyncio.to_thread(_detect_pty_mode, workspace.container_id)
    raw_pty = pty_mode in {"python3", "script"}
    if pty_mode == "python3":
        exec_cmd = [
            "/bin/sh",
            "-c",
            "SH=$(command -v bash || command -v sh); exec python3 -c 'import pty,sys; pty.spawn([sys.argv[1]])' \"$SH\"",
        ]
    elif pty_mode == "script":
        exec_cmd = [
            "/bin/sh",
            "-c",
            "SH=$(command -v bash || command -v sh); exec script -qec \"$SH\" /dev/null",
        ]
    else:
        exec_cmd = ["/bin/sh", "-c", "exec $(command -v bash || command -v sh)"]

    # ── Spawn shell inside container ──
    try:
        process = subprocess.Popen(
            [
                "docker", "exec", "-i",
                "-e", "TERM=xterm-256color",
                "-w", "/workspace",
                workspace.container_id,
                *exec_cmd,
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            bufsize=0,
        )
    except FileNotFoundError:
        await websocket.send_text("\r\n\x1b[31m❌ Docker CLI not found in PATH.\x1b[0m\r\n")
        await websocket.close()
        return
    except Exception as exc:
        logger.error(f"Failed to start docker exec: {type(exc).__name__}: {exc}")
        await websocket.send_text(
            f"\r\n\x1b[31m❌ Failed to start shell: {type(exc).__name__}: {exc}\x1b[0m\r\n"
        )
        await websocket.close()
        return

    # Send PS1 init command to set the prompt (bash special sequences like \u \h \w
    # must be interpreted *by bash itself*, not passed via env var)
    init_cmds = (
        r"export PS1='\[\033[01;32m\]\u@\h\[\033[00m\]:\[\033[01;34m\]\w\[\033[00m\]\$ '"
        "\nclear\n"
    )
    await asyncio.to_thread(_write_stdin, process, init_cmds.encode("utf-8"))

    loop = asyncio.get_event_loop()
    closed = threading.Event()
    input_buffer: list[str] = []

    # ── Start stdout reader thread ──
    read_thread = threading.Thread(
        target=_make_stdout_reader(process, websocket, loop, closed),
        daemon=True,
    )
    read_thread.start()

    last_check = time.monotonic()
    last_touch = time.monotonic()
    close_code = 1000
    close_reason = "Session ended"

    # ── WebSocket → stdin pump ──
    try:
        while not closed.is_set():
            now = time.monotonic()
            if now - last_check >= SESSION_RECHECK_INTERVAL:
                last_check = now
                active, reason = await _check_session_active(workspace_id, user_id)
                if not active:
                    close_code = 4003
                    close_reason = reason
                    break

            try:
                raw = await asyncio.wait_for(
                    websocket.receive_bytes(), timeout=WS_RECEIVE_TIMEOUT
                )
            except asyncio.TimeoutError:
                if process.poll() is not None:
                    break
                continue
            except WebSocketDisconnect:
                break

            now = time.monotonic()
            if now - last_touch >= ACTIVITY_TOUCH_INTERVAL:
                last_touch = now
                await _touch_workspace_activity(workspace_id)

            if not await _handle_input(
                raw, process, websocket, input_buffer, closed, raw_pty=raw_pty
            ):
                break

    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception(f"Unexpected error in terminal write loop (workspace {workspace_id})")
    finally:
        closed.set()
        if process.poll() is None:
            try:
                process.kill()
                process.wait(timeout=PROCESS_KILL_TIMEOUT)
            except Exception:
                logger.warning(f"Could not kill docker exec process for workspace {workspace_id}")
        try:
            await websocket.close(code=close_code, reason=close_reason)
        except Exception:
            pass
        read_thread.join(timeout=PROCESS_KILL_TIMEOUT)
        logger.info(f"Terminal session closed for workspace {workspace_id}")