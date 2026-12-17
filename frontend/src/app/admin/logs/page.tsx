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
        <div className="text-[#F5F5F5]">
            {/* Top Header */}
            <DarkGradientBg className="border-b border-white/[0.08]">
                <header className="flex flex-col justify-between gap-6 px-8 pt-8 pb-6 sm:flex-row sm:items-end">
                    <div>
                        <StatusBarPill
                            label="AUDIT STREAM // IMMUTABLE TELEMETRY"
                            detail={`${total} events`}
                            status="online"
                        />
                        <h1 className="mt-4 font-display text-3xl font-normal leading-[1.1] tracking-[-0.025em] text-[#F5F5F5] lg:text-[36px]">
                            Activity &amp; Audit Logs
                        </h1>
                        <p className="mt-1.5 font-mono text-xs text-[#F5F5F5]/55">
                            {total} total recorded events · UTC stream
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => void fetchLogs()}
                        disabled={loading}
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0B0B0B] px-4 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/50 hover:text-[#C2EAE0] disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#C2EAE0]" : ""}`} />
                        Refresh Stream
                    </button>
                </header>
            </DarkGradientBg>

            {/* Action Filter Bar */}
            <section className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0B0B0B] px-8 py-4">
                <div className="flex flex-wrap items-center gap-3">
                    <select
                        value={actionFilter}
                        onChange={(event) => {
                            setActionFilter(event.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter logs by action"
                        className="h-9 cursor-pointer appearance-none rounded-lg border border-white/[0.12] bg-[#090802] px-3 pr-8 font-mono text-xs text-[#F5F5F5] focus:border-[#C2EAE0] focus:outline-none"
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
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-white/[0.12] bg-[#141414] px-3 font-mono text-xs text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]"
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
                <div className="mx-8 mt-4 rounded-xl border border-[#FF4D55]/60 bg-[#FF4D55]/15 px-4 py-3 font-mono text-xs text-[#FF8C91]">
                    {error}
                </div>
            ) : null}

            {/* Elevated Dark Audit Stream Inset */}
            <section className="m-8 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0B0B]">
                <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-3.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C2EAE0]">
                        RECENT AUDIT LOG STREAM
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#F5F5F5]/55">
                        CLICK ROW TO INSPECT PAYLOAD
                    </span>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                        <thead>
                            <tr className="border-b border-white/[0.08] bg-[#141414] font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                                <th className="px-6 py-3 font-medium">TIMESTAMP</th>
                                <th className="px-6 py-3 font-medium">ACTOR</th>
                                <th className="px-6 py-3 font-medium">ACTION</th>
                                <th className="px-6 py-3 text-right font-medium">PAYLOAD</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                            {loading ? (
                                <tr>
                                    <td colSpan={4} className="py-16 text-center">
                                        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-white/[0.12] border-t-[#C2EAE0]" />
                                    </td>
                                </tr>
                            ) : logs.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="py-16 text-center font-mono text-xs text-[#F5F5F5]/45">
                                        No audit logs found
                                    </td>
                                </tr>
                            ) : (
                                logs.map((log) => (
                                    <Fragment key={log.id}>
                                        <tr
                                            className="cursor-pointer transition-colors hover:bg-[#141414]"
                                            onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                                        >
                                            <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-[#F5F5F5]/60">
                                                {new Date(log.created_at).toLocaleString()}
                                            </td>
                                            <td className="px-6 py-3.5 font-mono text-xs text-[#F5F5F5]">
                                                {log.user_email || (log.user_id ? `#${log.user_id}` : "System")}
                                            </td>
                                            <td className="px-6 py-3.5">
                                                <MonoBadge variant={ACTION_BADGE[log.action] || "periwinkle"}>
                                                    {log.action}
                                                </MonoBadge>
                                            </td>
                                            <td className="px-6 py-3.5 text-right font-mono text-[11px] uppercase tracking-wider text-[#C2EAE0]">
                                                {Object.keys(log.metadata).length > 0 ? (
                                                    <span>{expandedId === log.id ? "[Hide JSON]" : "[Inspect JSON]"}</span>
                                                ) : (
                                                    <span className="text-[#F5F5F5]/35">-</span>
                                                )}
                                            </td>
                                        </tr>
                                        {expandedId === log.id && Object.keys(log.metadata).length > 0 ? (
                                            <tr className="border-b border-white/[0.08] bg-[#090802]">
                                                <td colSpan={4} className="px-6 py-3.5">
                                                    <pre className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#141414] p-4 font-mono text-xs text-[#C2EAE0]">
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
                <div className="mx-8 mb-8 flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0B0B0B] px-6 py-3.5 font-mono text-xs text-[#F5F5F5]/60">
                    <span>
                        Page {page} of {totalPages} · {total} events
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            disabled={page === 1}
                            onClick={() => setPage((current) => current - 1)}
                            className="rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-1.5 text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            disabled={page === totalPages}
                            onClick={() => setPage((current) => current + 1)}
                            className="rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-1.5 text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Next
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
