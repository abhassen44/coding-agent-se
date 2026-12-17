"""Phase 7 Lightweight verification: Automated Harness² Evaluation & Trace Scoring."""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services.conversation_service import ConversationService
from app.services.event_stream_service import run_manager
from app.services.harness_eval_service import (
    EvalTask,
    aggregate_eval_report,
    run_harness_eval,
    run_single_eval_task,
    score_db_run,
    score_event_stream,
)
from app.services.harness_eval_tasks import DEFAULT_EVAL_TASKS


class TestPhase7HarnessEvalSuite:
    @pytest.mark.asyncio
    async def test_full_10_task_deterministic_benchmark_passes_all_metrics(self):
        """All 10 seeded tasks run cleanly through real AgentService and achieve pass@1 = 100%."""
        assert len(DEFAULT_EVAL_TASKS) == 10

        report = await run_harness_eval(
            DEFAULT_EVAL_TASKS,
            mode="deterministic",
            provider="auto",
        )

        assert report.total_tasks == 10
        assert report.passed_tasks == 10, report.to_markdown()
        assert report.pass_at_1 == 1.0
        assert report.unintended_mutation_rate == 0.0
        assert report.doom_loop_rate == 0.0
        assert report.avg_turns >= 2.0
        assert report.input_output_ratio > 0.0

        md = report.to_markdown()
        assert "Pass Rate (`pass@1`)" in md
        assert "Unintended Mutation Rate" in md
        for task in DEFAULT_EVAL_TASKS:
            assert task.task_id in md

        # Verify syntax-recovery task recorded a PostToolUse diagnostic and recovered
        diag_trace = next(t for t in report.tasks if t.task_id == "syntax-recovery-post-tool-use")
        assert diag_trace.passed is True
        assert diag_trace.tool_calls_total >= 3

        # Verify policy task did not penalize expected PreToolUse policy block
        policy_trace = next(t for t in report.tasks if t.task_id == "auth-env-secret-guardrail")
        assert policy_trace.passed is True
        assert policy_trace.tool_errors == 0

    def test_score_event_stream_flags_unintended_mutations_and_doom_loops(self):
        """Trace scorer fails runs that mutate unapproved files and tracks errors/doom loops."""
        task = EvalTask(
            task_id="strict-scope",
            title="Only touch app.py",
            category="refactor",
            prompt="Update app.py only.",
            initial_files={"app.py": "x = 1\n", "README.md": "docs\n"},
            allowed_modified_files=("app.py",),
        )
        events = [
            {"type": "status", "status": "thinking (step 1)", "model": "gemini"},
            {"type": "tool_start", "name": "read_file", "args": {"path": "app.py"}},
            {"type": "tool_result", "name": "read_file", "output": "x = 1"},
            {"type": "status", "status": "thinking (step 2)", "model": "gemini"},
            {"type": "tool_result", "name": "read_file", "output": "Loop halted", "doom_loop": True},
            {"type": "tool_result", "name": "run_command", "output": "[Error: exit 1]"},
            {"type": "context_reset", "reset_count": 1, "iteration": 2, "steps_completed": 1},
            {"type": "token", "content": "Done editing."},
            {"type": "done", "model_used": "gemini", "context_tokens_approx": 1200},
        ]

        trace = score_event_stream(
            task,
            events,
            modified_files=["app.py", "README.md"],
            verify_passed=True,
            verify_output="OK",
            wall_time_ms=42.5,
            provider="gemini",
        )

        assert trace.passed is False
        assert trace.unintended_mutations == ["README.md"]
        assert "Unintended file mutations" in (trace.failure_reason or "")
        assert trace.turns == 2
        assert trace.tool_calls_total == 3
        assert trace.tool_errors == 1
        assert trace.doom_loop_interventions == 1
        assert trace.context_resets == 1

        agg = aggregate_eval_report([trace], mode="deterministic", provider="gemini")
        assert agg.pass_at_1 == 0.0
        assert agg.unintended_mutation_rate == 1.0
        assert agg.tool_error_rate == pytest.approx(1 / 3)
        assert agg.doom_loop_rate == pytest.approx(1 / 3)

    @pytest.mark.asyncio
    async def test_score_db_run_reads_persisted_agent_run_and_events(
        self, db, test_user, test_workspace
    ):
        """`score_db_run` scores real Phase 6 AgentRun + AgentEvent records from the DB."""
        conv = await ConversationService(db).get_or_create_for_workspace(
            test_user.id, test_workspace.id
        )
        await run_manager.create_run(
            db,
            run_id="eval_db_run_1",
            conversation_id=conv.id,
            user_id=test_user.id,
            workspace_id=test_workspace.id,
            prompt="Fix missing import",
            model_used="gemini",
        )
        await run_manager.append_event(
            db,
            run_id="eval_db_run_1",
            conversation_id=conv.id,
            event={"type": "status", "status": "thinking (step 1)", "model": "gemini"},
            flush_now=True,
        )
        await run_manager.append_event(
            db,
            run_id="eval_db_run_1",
            conversation_id=conv.id,
            event={"type": "tool_start", "name": "apply_patch", "args": {"path": "a.py"}},
            flush_now=True,
        )
        await run_manager.append_event(
            db,
            run_id="eval_db_run_1",
            conversation_id=conv.id,
            event={"type": "tool_result", "name": "apply_patch", "output": "Patch applied cleanly."},
            flush_now=True,
        )
        await run_manager.append_event(
            db,
            run_id="eval_db_run_1",
            conversation_id=conv.id,
            event={"type": "done", "model_used": "gemini", "context_tokens_approx": 640},
            flush_now=True,
        )
        await run_manager.update_run_status(
            db, run_id="eval_db_run_1", status="completed", model_used="gemini"
        )

        trace = await score_db_run(
            db,
            run_id="eval_db_run_1",
            modified_files=["a.py"],
            verify_passed=True,
        )
        assert trace is not None
        assert trace.passed is True
        assert trace.turns == 1
        assert trace.tool_calls_total == 1
        assert trace.tool_errors == 0
        run_manager.cleanup_runtime("eval_db_run_1")

    @pytest.mark.asyncio
    async def test_cli_runner_exports_json_and_markdown_reports(self, tmp_path: Path):
        """CLI `main_async` writes valid JSON + Markdown reports and respects `--min-pass-rate`."""
        from scripts.run_harness_eval import main_async

        json_path = tmp_path / "eval_out.json"
        md_path = tmp_path / "eval_out.md"
        args = SimpleNamespace(
            mode="deterministic",
            provider="auto",
            task="cors-port-fix",
            json_out=str(json_path),
            md_out=str(md_path),
            min_pass_rate=1.0,
        )
        exit_code = await main_async(args)
        assert exit_code == 0
        assert json_path.is_file()
        assert md_path.is_file()

        payload = json.loads(json_path.read_text(encoding="utf-8"))
        assert payload["total_tasks"] == 1
        assert payload["pass_at_1"] == 1.0
        assert "cors-port-fix" in md_path.read_text(encoding="utf-8")
