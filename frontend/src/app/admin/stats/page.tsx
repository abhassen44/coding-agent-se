"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { MetricStrip, MonoBadge, SharpButton, SpectralDivider } from "@/components/ui";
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
        <div className="text-[#EEF1FA]">
            <header className="flex flex-col justify-between gap-6 border-b border-[#1F2233] px-8 pt-8 pb-6 sm:flex-row sm:items-end">
                <div>
                    <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                        SYSTEM TELEMETRY // CLUSTER HEALTH
                    </div>
                    <h1 className="font-display text-3xl font-light leading-[1.1] tracking-[-0.025em] text-[#EEF1FA] lg:text-[36px]">
                        Platform Stats
                    </h1>
                    <p className="mt-1.5 font-mono text-xs text-[#666F8D]">
                        Auto-refreshes every 30 seconds · UTC stream
                    </p>
                </div>

                <SharpButton
                    variant="secondary"
                    size="md"
                    radius="ctrl"
                    onClick={() => void fetchStats()}
                    disabled={loading}
                >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#6366F1]" : ""}`} />
                    {loading ? "Refreshing..." : "Refresh Metrics"}
                </SharpButton>
            </header>

            <SpectralDivider />

            {error ? (
                <div className="mx-8 mt-6 border border-[#FF5543]/70 bg-[#FF5543]/15 px-4 py-3 font-mono text-xs text-[#FFB4A9]">
                    {error}
                </div>
            ) : null}

            {loading && !stats ? (
                <div className="flex items-center justify-center py-32">
                    <div className="h-8 w-8 animate-spin border-2 border-[#323663] border-t-[#6366F1]" />
                </div>
            ) : (
                <div className="space-y-8 p-8">
                    {stats ? (
                        <MetricStrip
                            items={[
                                {
                                    label: "TOTAL USERS",
                                    value: stats.total_users,
                                    badge: `${stats.active_users} ACTIVE`,
                                    badgeVariant: "emerald",
                                },
                                {
                                    label: "INDEXED REPOS",
                                    value: stats.total_repos,
                                    badge: "PGVECTOR",
                                    badgeVariant: "indigo",
                                },
                                {
                                    label: "WORKSPACES",
                                    value: stats.total_workspaces,
                                    badge: "PROVISIONED",
                                    badgeVariant: "periwinkle",
                                },
                                {
                                    label: "ACTIVE CONTAINERS",
                                    value: stats.active_containers,
                                    badge: "RUNNING NOW",
                                    badgeVariant: "emerald",
                                },
                            ]}
                        />
                    ) : null}

                    {stats ? (
                        <section className="border border-[#323663] bg-[#0E1019] p-6">
                            <div className="mb-4 flex items-center justify-between border-b border-[#1F2233] pb-3">
                                <div>
                                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#93C5FD]">
                                        IDENTITY RATIO
                                    </div>
                                    <h2 className="mt-1 font-display text-lg font-medium text-[#EEF1FA]">
                                        Active User Utilization
                                    </h2>
                                </div>
                                <MonoBadge variant="emerald">{activePct}% ACTIVE</MonoBadge>
                            </div>

                            <div className="mb-3 flex items-center justify-between font-mono text-xs">
                                <span className="text-[#9BA3BC]">Active vs. Total Registered Accounts</span>
                                <span className="text-[#EEF1FA]">
                                    {stats.active_users} / {stats.total_users}
                                </span>
                            </div>

                            <div className="h-2.5 w-full bg-[#181C32]">
                                <div
                                    className="h-full bg-[#34D399] transition-all duration-300"
                                    style={{
                                        width: `${activePct}%`,
                                    }}
                                />
                            </div>
                        </section>
                    ) : null}
                </div>
            )}
        </div>
    );
}
