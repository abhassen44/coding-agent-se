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
 * Architectural tool-call inspection row for Workspace Copilot.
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
        <div className="border border-[#1F2233] bg-[#090B12] text-[11px] overflow-hidden rounded-none">
            <button
                type="button"
                onClick={() => setExpanded((p) => !p)}
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors hover:bg-[#181C32]"
            >
                {tool.status === "running" ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#F59E0B]" />
                ) : tool.status === "done" ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                ) : (
                    <X className="h-3.5 w-3.5 shrink-0 text-[#FF5543]" />
                )}

                <Wrench className="h-3 w-3 shrink-0 text-[#9BA3BC]" />
                <span className="font-mono font-semibold text-[#EEF1FA] shrink-0">{tool.name}</span>

                {fileArg ? (
                    <span className="truncate font-mono text-[10px] text-[#93C5FD] flex-1">{fileArg}</span>
                ) : (
                    <span className="truncate font-mono text-[10px] text-[#666F8D] flex-1">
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
                        <ChevronUp className="h-3 w-3 shrink-0 text-[#666F8D]" />
                    ) : (
                        <ChevronDown className="h-3 w-3 shrink-0 text-[#666F8D]" />
                    )
                ) : null}
            </button>

            {expanded && tool.output ? (
                <div className="max-h-36 overflow-y-auto border-t border-[#1F2233] bg-[#07080D] px-3 py-2">
                    <pre className="whitespace-pre-wrap break-words font-mono text-[10px] text-[#9BA3BC]">
                        {tool.output}
                    </pre>
                </div>
            ) : null}
        </div>
    );
}
