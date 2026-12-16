"use client";

import React from "react";
import { FileSearch, Search } from "lucide-react";
import { MonoBadge } from "@/components/ui";

interface ChunkResult {
    id: number;
    file_id: number;
    content: string;
    start_line: number;
    end_line: number;
    file_path?: string;
    file_name?: string;
    relevance_score: number;
}

interface ContextPanelProps {
    chunks: ChunkResult[];
    query?: string;
    isLoading?: boolean;
    onChunkClick?: (chunk: ChunkResult) => void;
}

function getScoreBadgeVariant(score: number): "emerald" | "amber" | "periwinkle" {
    const percentage = Math.round(score * 100);
    if (percentage >= 80) return "emerald";
    if (percentage >= 60) return "amber";
    return "periwinkle";
}

function ChunkCard({ chunk, onClick }: { chunk: ChunkResult; onClick?: () => void }) {
    const scoreVariant = getScoreBadgeVariant(chunk.relevance_score);

    return (
        <button
            type="button"
            onClick={onClick}
            className="w-full border border-[#323663] border-l-2 border-l-[#6366F1] bg-[#181C32] p-3.5 text-left transition-colors hover:bg-[#212645]"
        >
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <span
                    className="truncate font-mono text-xs font-semibold text-[#EEF1FA]"
                    title={chunk.file_path || chunk.file_name}
                >
                    {chunk.file_name || chunk.file_path || `File #${chunk.file_id}`}
                </span>
                <MonoBadge variant={scoreVariant}>
                    score: {chunk.relevance_score.toFixed(2)}
                </MonoBadge>
            </div>

            <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#93C5FD]">
                LINES {chunk.start_line}–{chunk.end_line}
            </div>

            <pre className="max-h-24 overflow-hidden border border-[#1F2233] bg-[#090B12] p-2.5 font-mono text-[11px] leading-relaxed text-[#9BA3BC] whitespace-pre-wrap break-words">
                {chunk.content}
            </pre>
        </button>
    );
}

export default function ContextPanel({
    chunks,
    query,
    isLoading = false,
    onChunkClick,
}: ContextPanelProps) {
    return (
        <div className="flex h-full flex-col bg-[#131629] text-[#EEF1FA]">
            <div className="flex items-center justify-between border-b border-[#323663] bg-[#0E1019] px-4 py-3">
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#EEF1FA]">
                    <Search className="h-3.5 w-3.5 text-[#34D399]" />
                    RELATED CHUNKS
                </span>
                {chunks.length > 0 ? (
                    <MonoBadge variant="indigo">{chunks.length} HITS</MonoBadge>
                ) : null}
            </div>

            {query ? (
                <div className="border-b border-[#323663] bg-[#181C32] px-4 py-2 font-mono text-[11px] text-[#9BA3BC]">
                    QUERY: <span className="text-[#93C5FD]">&ldquo;{query}&rdquo;</span>
                </div>
            ) : null}

            <div className="flex-1 overflow-y-auto p-3">
                {isLoading ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 py-12">
                        <div className="h-6 w-6 animate-spin border-2 border-[#323663] border-t-[#6366F1]" />
                        <span className="font-mono text-xs uppercase tracking-wider text-[#9BA3BC]">
                            SEARCHING PGVECTOR...
                        </span>
                    </div>
                ) : chunks.length > 0 ? (
                    <div className="space-y-3">
                        {chunks.map((chunk) => (
                            <ChunkCard
                                key={chunk.id}
                                chunk={chunk}
                                onClick={() => onChunkClick?.(chunk)}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                        <div className="flex h-10 w-10 items-center justify-center border border-[#323663] bg-[#090B12] text-[#666F8D]">
                            <FileSearch className="h-5 w-5" />
                        </div>
                        <span className="font-mono text-xs text-[#9BA3BC]">
                            {query
                                ? "No matching code chunks found."
                                : "Run a semantic query to retrieve vector chunks."}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}

export type { ChunkResult, ContextPanelProps };
