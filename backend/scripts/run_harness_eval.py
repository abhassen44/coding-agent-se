"""CLI runner for the ICA Harness² coding benchmark suite (Phase 7 Lightweight).

Usage (from repo root or backend/ using .venv):
    python backend/scripts/run_harness_eval.py
    python backend/scripts/run_harness_eval.py --mode deterministic --min-pass-rate 1.0
    python backend/scripts/run_harness_eval.py --mode live --provider gemini --task cors-port-fix
    python backend/scripts/run_harness_eval.py --json-out eval_report.json --md-out eval_report.md
"""
from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
import sys

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from dotenv import load_dotenv

load_dotenv(dotenv_path=_BACKEND_DIR / ".env", override=True)

from app.services.harness_eval_service import HarnessEvalReport, run_harness_eval
from app.services.harness_eval_tasks import DEFAULT_EVAL_TASKS


async def main_async(args: argparse.Namespace) -> int:
    tasks = list(DEFAULT_EVAL_TASKS)
    if args.task:
        needle = args.task.strip().lower()
        tasks = [t for t in tasks if needle in t.task_id.lower() or needle in t.category.lower()]
        if not tasks:
            print(f"No benchmark tasks matched filter `{args.task}`.")
            return 2

    report: HarnessEvalReport = await run_harness_eval(
        tasks,
        mode=args.mode,
        provider=args.provider,
    )

    md = report.to_markdown()
    print(md)

    if args.json_out:
        out_p = Path(args.json_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(report.to_dict(), indent=2), encoding="utf-8")
        print(f"\nSaved JSON report -> {out_p}")

    if args.md_out:
        md_p = Path(args.md_out)
        md_p.parent.mkdir(parents=True, exist_ok=True)
        md_p.write_text(md + "\n", encoding="utf-8")
        print(f"Saved Markdown report -> {md_p}")

    if report.pass_at_1 < args.min_pass_rate:
        print(
            f"\nFAIL: pass@1 ({report.pass_at_1:.2%}) below --min-pass-rate ({args.min_pass_rate:.2%})"
        )
        return 1
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run ICA Harness² coding benchmark suite.")
    parser.add_argument(
        "--mode",
        choices=("deterministic", "live"),
        default="deterministic",
        help="Evaluation mode: scripted offline harness gate or live LLM run.",
    )
    parser.add_argument(
        "--provider",
        default="auto",
        help="Provider key for live mode (e.g., auto, gemini, groq-gpt-oss-120b, qwen).",
    )
    parser.add_argument(
        "--task",
        default="",
        help="Optional substring filter on task_id or category.",
    )
    parser.add_argument("--json-out", default="", help="Optional path to save JSON report.")
    parser.add_argument("--md-out", default="", help="Optional path to save Markdown report.")
    parser.add_argument(
        "--min-pass-rate",
        type=float,
        default=0.8,
        help="Exit non-zero if pass@1 falls below threshold (default: 0.8).",
    )
    return parser.parse_args()


def main() -> int:
    return asyncio.run(main_async(parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
