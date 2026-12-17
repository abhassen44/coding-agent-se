"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp, Loader2, Wrench, X } from "lucide-react";
import { MonoBadge } from "./MonoBadge";

export interface ToolCallCardData {
    name: string;
    args: Record<string, unknown>;
    status: "running" | "done" | "error";
    output?: string;
}

/**
 * Monochrome tool-call inspection row for Workspace Copilot.
 * Preserves `button` + `.animate-spin` selectors asserted by WorkspaceState.test.tsx.
 */
export function ToolExecutionCard({ tool }: { tool: ToolCallCardData }) {
    const [expanded, setExpanded] = useState(false);

    const fileArg =
        typeof tool.args.path === "string"
            ? tool.args.path
            : typeof tool.args.file_path === "string"
              ? tool.args.file_path
              : null;

    const argSummary = Object.entries(tool.args)
        .map(([k, v]) => {
            const val = typeof v === "string" ? v : JSON.stringify(v);
            return `${k}=${val.length > 26 ? `${val.slice(0, 26)}…` : val}`;
        })
        .join(", ");

    return (
        <div className="overflow-hidden rounded-[6px] border border-white/[0.08] bg-[#141414] text-[11px]">
            <button
                type="button"
                onClick={() => setExpanded((p) => !p)}
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors hover:bg-white/[0.04]"
            >
                {tool.status === "running" ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#E8CB2C]" />
                ) : tool.status === "done" ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#2CE890]" />
                ) : (
                    <X className="h-3.5 w-3.5 shrink-0 text-[#FF4D55]" />
                )}

                <Wrench className="h-3 w-3 shrink-0 text-[#F5F5F5]/50" />
                <span className="shrink-0 font-mono font-semibold text-[#F5F5F5]">{tool.name}</span>

                {fileArg ? (
                    <span className="flex-1 truncate font-mono text-[10px] text-[#C2EAE0]">{fileArg}</span>
                ) : (
                    <span className="flex-1 truncate font-mono text-[10px] text-[#F5F5F5]/40">
                        {argSummary ? `(${argSummary})` : ""}
                    </span>
                )}

                {tool.status === "done" ? (
                    <MonoBadge variant="emerald" className="px-1.5 py-0 text-[9px]">
                        PASSED
                    </MonoBadge>
                ) : tool.status === "error" ? (
                    <MonoBadge variant="vermilion" className="px-1.5 py-0 text-[9px]">
                        FAILED
                    </MonoBadge>
                ) : null}

                {tool.output ? (
                    expanded ? (
                        <ChevronUp className="h-3 w-3 shrink-0 text-[#F5F5F5]/40" />
                    ) : (
                        <ChevronDown className="h-3 w-3 shrink-0 text-[#F5F5F5]/40" />
                    )
                ) : null}
            </button>

            {expanded && tool.output ? (
                <div className="max-h-36 overflow-y-auto border-t border-white/[0.08] bg-[#090802] px-3 py-2">
                    <pre className="whitespace-pre-wrap break-words font-mono text-[10px] text-[#F5F5F5]/65">
                        {tool.output}
                    </pre>
                </div>
            ) : null}
        </div>
    );
}
