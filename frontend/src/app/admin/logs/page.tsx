"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { MonoBadge, MonoBadgeVariant } from "@/components/ui";
import { DarkGradientBg, StatusBarPill } from "@/components/motion";
import { apiClient, AdminLogItem, getErrorMessage } from "@/lib/api";

const ACTION_OPTIONS = [
    "USER_LOGIN",
    "USER_BANNED",
    "USER_ROLE_CHANGED",
    "USER_DELETED",
    "REPO_CREATED",
    "REPO_DELETED",
    "AGENT_RUN",
    "WORKSPACE_CREATED",
    "WORKSPACE_DELETED",
    "ERROR",
];

const ACTION_BADGE: Record<string, MonoBadgeVariant> = {
    USER_LOGIN: "periwinkle",
    USER_BANNED: "amber",
    USER_ROLE_CHANGED: "amber",
    USER_DELETED: "vermilion",
    REPO_CREATED: "emerald",
    REPO_DELETED: "vermilion",
    AGENT_RUN: "indigo",
    WORKSPACE_CREATED: "emerald",
    WORKSPACE_DELETED: "vermilion",
    ERROR: "vermilion",
};

const LIMIT = 50;

export default function AdminLogsPage() {
    const [logs, setLogs] = useState<AdminLogItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [actionFilter, setActionFilter] = useState("");
    const [expandedId, setExpandedId] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await apiClient.getAdminLogs({
                action: actionFilter || undefined,
                page,
                limit: LIMIT,
            });
            setLogs(response.logs);
            setTotal(response.total);
        } catch (errorValue) {
            setError(getErrorMessage(errorValue, "Failed to load logs"));
        } finally {
            setLoading(false);
        }
    }, [actionFilter, page]);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    const totalPages = Math.ceil(total / LIMIT);

    return (
        <div className="text-[#EEF1FA]">
            {/* Top Header */}
            <DarkGradientBg className="border-b border-slate-400/15">
                <header className="flex flex-col justify-between gap-6 px-8 pt-8 pb-6 sm:flex-row sm:items-end">
                    <div>
                        <StatusBarPill
                            label="AUDIT STREAM // IMMUTABLE TELEMETRY"
                            detail={`${total} events`}
                            status="online"
                        />
                        <h1 className="mt-4 font-display text-3xl font-medium leading-[1.1] tracking-[-0.025em] text-[#EEF1FA] lg:text-[36px]">
                            Activity &amp; Audit Logs
                        </h1>
                        <p className="mt-1.5 font-mono text-xs text-[#9BA3BC]">
                            {total} total recorded events · UTC stream
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => void fetchLogs()}
                        disabled={loading}
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-400/20 bg-[#0E111A] px-4 font-mono text-xs text-[#EEF1FA] transition-colors hover:border-[#22D3EE]/50 hover:text-[#22D3EE] disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#6366F1]" : ""}`} />
                        Refresh Stream
                    </button>
                </header>
            </DarkGradientBg>

            {/* Action Filter Bar */}
            <section className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-400/15 bg-[#070910] px-8 py-4">
                <div className="flex flex-wrap items-center gap-3">
                    <select
                        value={actionFilter}
                        onChange={(event) => {
                            setActionFilter(event.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter logs by action"
                        className="h-9 cursor-pointer appearance-none rounded-lg border border-slate-400/20 bg-[#0E111A] px-3 pr-8 font-mono text-xs text-[#EEF1FA] focus:border-[#6366F1] focus:outline-none"
                    >
                        <option value="">All Actions</option>
                        {ACTION_OPTIONS.map((action) => (
                            <option key={action} value={action}>
                                {action}
                            </option>
                        ))}
                    </select>

                    {actionFilter ? (
                        <button
                            type="button"
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-400/20 bg-[#0E111A] px-3 font-mono text-xs text-[#9BA3BC] transition-colors hover:border-[#22D3EE]/50 hover:text-[#EEF1FA]"
                            onClick={() => {
                                setActionFilter("");
                                setPage(1);
                            }}
                        >
                            Clear Filter
                        </button>
                    ) : null}
                </div>

                <MonoBadge variant="outline">LIVE TAIL · PAGE {page}</MonoBadge>
            </section>

            {error ? (
                <div className="mx-8 mt-4 rounded-xl border border-[#FF5543]/70 bg-[#FF5543]/15 px-4 py-3 font-mono text-xs text-[#FFB4A9]">
                    {error}
                </div>
            ) : null}

            {/* Elevated Dark Glass Audit Stream Inset */}
            <section className="m-8 overflow-hidden rounded-2xl border border-slate-400/15 bg-[#0E111A]/90 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-slate-400/15 px-6 py-3.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">
                        RECENT AUDIT LOG STREAM
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#9BA3BC]">
                        CLICK ROW TO INSPECT PAYLOAD
                    </span>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                        <thead>
                            <tr className="border-b border-slate-400/15 bg-[#070910]/80 font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                                <th className="px-6 py-3 font-medium">TIMESTAMP</th>
                                <th className="px-6 py-3 font-medium">ACTOR</th>
                                <th className="px-6 py-3 font-medium">ACTION</th>
                                <th className="px-6 py-3 text-right font-medium">PAYLOAD</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-400/10">
                            {loading ? (
                                <tr>
                                    <td colSpan={4} className="py-16 text-center">
                                        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-slate-400/20 border-t-[#6366F1]" />
                                    </td>
                                </tr>
                            ) : logs.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="py-16 text-center font-mono text-xs text-[#666F8D]">
                                        No audit logs found
                                    </td>
                                </tr>
                            ) : (
                                logs.map((log) => (
                                    <Fragment key={log.id}>
                                        <tr
                                            className="cursor-pointer transition-colors hover:bg-[#151A28]/70"
                                            onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                                        >
                                            <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-[#9BA3BC]">
                                                {new Date(log.created_at).toLocaleString()}
                                            </td>
                                            <td className="px-6 py-3.5 font-mono text-xs text-[#EEF1FA]">
                                                {log.user_email || (log.user_id ? `#${log.user_id}` : "System")}
                                            </td>
                                            <td className="px-6 py-3.5">
                                                <MonoBadge variant={ACTION_BADGE[log.action] || "periwinkle"}>
                                                    {log.action}
                                                </MonoBadge>
                                            </td>
                                            <td className="px-6 py-3.5 text-right font-mono text-[11px] uppercase tracking-wider text-[#22D3EE]">
                                                {Object.keys(log.metadata).length > 0 ? (
                                                    <span>{expandedId === log.id ? "[Hide JSON]" : "[Inspect JSON]"}</span>
                                                ) : (
                                                    <span className="text-[#666F8D]">-</span>
                                                )}
                                            </td>
                                        </tr>
                                        {expandedId === log.id && Object.keys(log.metadata).length > 0 ? (
                                            <tr className="border-b border-slate-400/15 bg-[#070910]">
                                                <td colSpan={4} className="px-6 py-3.5">
                                                    <pre className="overflow-x-auto rounded-xl border border-slate-400/15 bg-[#090B12] p-4 font-mono text-xs text-[#93C5FD]">
                                                        {JSON.stringify(log.metadata, null, 2)}
                                                    </pre>
                                                </td>
                                            </tr>
                                        ) : null}
                                    </Fragment>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {totalPages > 1 ? (
                <div className="mx-8 mb-8 flex items-center justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/80 px-6 py-3.5 font-mono text-xs text-[#9BA3BC]">
                    <span>
                        Page {page} of {totalPages} · {total} events
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            disabled={page === 1}
                            onClick={() => setPage((current) => current - 1)}
                            className="rounded-lg border border-slate-400/20 bg-[#151A28] px-3 py-1.5 text-[#EEF1FA] transition-colors hover:border-[#6366F1] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            disabled={page === totalPages}
                            onClick={() => setPage((current) => current + 1)}
                            className="rounded-lg border border-slate-400/20 bg-[#151A28] px-3 py-1.5 text-[#EEF1FA] transition-colors hover:border-[#6366F1] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Next
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
