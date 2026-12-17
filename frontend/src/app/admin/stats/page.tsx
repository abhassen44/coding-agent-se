"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { LinearProgress } from "@mui/material";
import { MonoBadge } from "@/components/ui";
import { DarkGradientBg, GlyphMatrix, StatusBarPill } from "@/components/motion";
import { apiClient, AdminStatsResponse, getErrorMessage } from "@/lib/api";

export default function AdminStatsPage() {
    const [stats, setStats] = useState<AdminStatsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchStats = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await apiClient.getAdminStats();
            setStats(response);
        } catch (errorValue) {
            setError(getErrorMessage(errorValue, "Failed to load stats"));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchStats();
        const interval = setInterval(fetchStats, 30000);
        return () => clearInterval(interval);
    }, [fetchStats]);

    const activePct =
        stats && stats.total_users > 0
            ? Math.round((stats.active_users / stats.total_users) * 100)
            : 0;

    return (
        <div className="text-[#F5F5F5]">
            <DarkGradientBg className="border-b border-white/[0.08]">
                <header className="flex flex-col justify-between gap-6 px-8 pt-8 pb-6 sm:flex-row sm:items-end">
                    <div>
                        <StatusBarPill
                            label="SYSTEM TELEMETRY // CLUSTER HEALTH"
                            detail="UTC live stream"
                            status={stats && stats.active_containers > 0 ? "online" : "idle"}
                        />
                        <h1 className="mt-4 font-display text-3xl font-normal leading-[1.1] tracking-[-0.025em] text-[#F5F5F5] lg:text-[36px]">
                            Platform Stats
                        </h1>
                        <p className="mt-1.5 font-mono text-xs text-[#F5F5F5]/55">
                            Auto-refreshes every 30 seconds · UTC stream
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => void fetchStats()}
                        disabled={loading}
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0B0B0B] px-4 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/50 hover:text-[#C2EAE0] disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#C2EAE0]" : ""}`} />
                        {loading ? "Refreshing..." : "Refresh Metrics"}
                    </button>
                </header>
            </DarkGradientBg>

            {error ? (
                <div className="mx-8 mt-6 rounded-xl border border-[#FF4D55]/60 bg-[#FF4D55]/15 px-4 py-3 font-mono text-xs text-[#FF8C91]">
                    {error}
                </div>
            ) : null}

            {loading && !stats ? (
                <div className="flex items-center justify-center py-32">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/[0.12] border-t-[#C2EAE0]" />
                </div>
            ) : (
                <div className="space-y-8 p-8">
                    {stats ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="flex items-end justify-between rounded-2xl border border-white/[0.08] bg-[#0B0B0B] p-5">
                                <div>
                                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                                        TOTAL USERS
                                    </div>
                                    <div className="mt-2 font-mono text-3xl font-semibold text-[#F5F5F5]">
                                        {stats.total_users}
                                    </div>
                                    <MonoBadge variant="emerald" className="mt-3">
                                        {stats.active_users} ACTIVE
                                    </MonoBadge>
                                </div>
                                <GlyphMatrix accent="emerald" bars={[42, 68, 56, 82, 74, 92, 78]} />
                            </div>

                            <div className="flex items-end justify-between rounded-2xl border border-white/[0.08] bg-[#0B0B0B] p-5">
                                <div>
                                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                                        INDEXED REPOS
                                    </div>
                                    <div className="mt-2 font-mono text-3xl font-semibold text-[#F5F5F5]">
                                        {stats.total_repos}
                                    </div>
                                    <MonoBadge variant="indigo" className="mt-3">
                                        PGVECTOR
                                    </MonoBadge>
                                </div>
                                <GlyphMatrix accent="indigo" bars={[36, 54, 72, 60, 86, 68, 90]} />
                            </div>

                            <div className="flex items-end justify-between rounded-2xl border border-white/[0.08] bg-[#0B0B0B] p-5">
                                <div>
                                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                                        WORKSPACES
                                    </div>
                                    <div className="mt-2 font-mono text-3xl font-semibold text-[#C2EAE0]">
                                        {stats.total_workspaces}
                                    </div>
                                    <MonoBadge variant="periwinkle" className="mt-3">
                                        PROVISIONED
                                    </MonoBadge>
                                </div>
                                <GlyphMatrix accent="cyan" bars={[30, 50, 44, 70, 58, 76, 62]} />
                            </div>

                            <div className="flex items-end justify-between rounded-2xl border border-white/[0.08] bg-[#0B0B0B] p-5">
                                <div>
                                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                                        ACTIVE CONTAINERS
                                    </div>
                                    <div className="mt-2 font-mono text-3xl font-semibold text-[#2CE890]">
                                        {stats.active_containers}
                                    </div>
                                    <MonoBadge variant="emerald" pulseDot={stats.active_containers > 0} className="mt-3">
                                        RUNNING NOW
                                    </MonoBadge>
                                </div>
                                <GlyphMatrix accent="emerald" bars={[48, 78, 66, 94, 82, 96, 80]} />
                            </div>
                        </div>
                    ) : null}

                    {stats ? (
                        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0B0B] p-6">
                            <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                                <div>
                                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C2EAE0]">
                                        IDENTITY RATIO
                                    </div>
                                    <h2 className="mt-1 font-display text-lg font-medium text-[#F5F5F5]">
                                        Active User Utilization
                                    </h2>
                                </div>
                                <MonoBadge variant="emerald">{activePct}% ACTIVE</MonoBadge>
                            </div>

                            <div className="mb-3 flex items-center justify-between font-mono text-xs">
                                <span className="text-[#F5F5F5]/60">Active vs. Total Registered Accounts</span>
                                <span className="text-[#F5F5F5]">
                                    {stats.active_users} / {stats.total_users}
                                </span>
                            </div>

                            <LinearProgress
                                variant="determinate"
                                value={activePct}
                                sx={{
                                    height: 8,
                                    borderRadius: 999,
                                    bgcolor: "rgba(255, 255, 255, 0.08)",
                                    "& .MuiLinearProgress-bar": {
                                        borderRadius: 999,
                                        background: "linear-gradient(90deg, #C2EAE0, #2CE890)",
                                    },
                                }}
                            />
                        </section>
                    ) : null}
                </div>
            )}
        </div>
    );
}
