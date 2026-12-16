"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";
import {
    AlertTriangle,
    ArrowUpRight,
    Code2,
    FolderGit2,
    LogOut,
    MessageSquare,
    Shield,
    TerminalSquare,
    Upload,
} from "lucide-react";
import {
    GridRailContainer,
    MetricStrip,
    MonoBadge,
    SharpButton,
    SpectralDivider,
} from "@/components/ui";
import { apiClient } from "@/lib/api";
import { getStoredAuthToken, isTokenExpired, useAuthToken } from "@/lib/auth";

interface UserData {
    id: number;
    email: string;
    full_name: string | null;
    role: string;
    is_active: boolean;
    created_at: string;
}

interface HubTelemetry {
    repoCount: number;
    workspaceCount: number;
    executionCount: number;
}

const HUB_MODULES = [
    {
        code: "01 // CHAT",
        title: "AI Code Assistant",
        description: "Multi-provider streaming synthesis grounded in repository context and file uploads.",
        href: "/chat",
        badge: "STREAMING SSE",
        icon: MessageSquare,
    },
    {
        code: "02 // REPO RAG",
        title: "Repository Explorer",
        description: "Browse AST-parsed source trees, run pgvector chunk queries, and open split IDEs.",
        href: "/repository",
        badge: "PGVECTOR",
        icon: FolderGit2,
    },
    {
        code: "03 // INGEST",
        title: "Upload & GitHub Import",
        description: "Index local files or clone remote Git repositories into your searchable vector index.",
        href: "/upload",
        badge: "AST CHUNKER",
        icon: Upload,
    },
    {
        code: "04 // SANDBOX",
        title: "Workspace Containers",
        description: "Launch isolated Docker development workspaces with Monaco, terminal, and AI agent.",
        href: "/workspace",
        badge: "DOCKER IDE",
        icon: Code2,
    },
    {
        code: "05 // EXECUTE",
        title: "Code Execution Studio",
        description: "Run Python, JS, C++, and Java scripts cleanly with AI failure diagnostics.",
        href: "/execute",
        badge: "SECCOMP",
        icon: TerminalSquare,
    },
];

export default function DashboardPage() {
    const router = useRouter();
    const token = useAuthToken();

    const [user, setUser] = useState<UserData | null>(null);
    const [telemetry, setTelemetry] = useState<HubTelemetry>({
        repoCount: 0,
        workspaceCount: 0,
        executionCount: 0,
    });
    const [isLoading, setIsLoading] = useState(true);
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

    const handleLogout = useCallback(async () => {
        await apiClient.logout();
        router.push("/login");
    }, [router]);

    useEffect(() => {
        const stored = getStoredAuthToken();
        if (!stored || isTokenExpired(stored)) {
            router.push("/login");
            return;
        }

        let isMounted = true;
        const loadDashboard = async () => {
            try {
                const me = await apiClient.getMe();
                if (!isMounted) return;
                setUser(me);

                const [reposRes, wsRes, execRes] = await Promise.allSettled([
                    apiClient.listRepositories(),
                    apiClient.listWorkspaces(50, 0),
                    apiClient.getExecutionHistory(50, 0),
                ]);

                if (!isMounted) return;
                setTelemetry({
                    repoCount: reposRes.status === "fulfilled" ? reposRes.value.total : 0,
                    workspaceCount: wsRes.status === "fulfilled" ? wsRes.value.total : 0,
                    executionCount: execRes.status === "fulfilled" ? execRes.value.total : 0,
                });
            } catch {
                if (!getStoredAuthToken()) {
                    router.push("/login");
                }
            } finally {
                if (isMounted) setIsLoading(false);
            }
        };

        void loadDashboard();
        return () => {
            isMounted = false;
        };
    }, [router, token]);

    const formatDate = (dateString?: string) => {
        if (!dateString) return "N/A";
        return new Date(dateString).toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
        });
    };

    const userInitial =
        user?.full_name?.trim()?.[0]?.toUpperCase() ||
        user?.email?.[0]?.toUpperCase() ||
        "U";

    if (isLoading) {
        return (
            <GridRailContainer surface="obsidian" innerClassName="px-6 py-24">
                <div className="flex flex-col items-center justify-center gap-4 text-center">
                    <div className="h-8 w-8 animate-spin border-2 border-[#323663] border-t-[#6366F1]" />
                    <span className="font-mono text-xs uppercase tracking-[0.14em] text-[#9BA3BC]">
                        LOADING COMMAND TELEMETRY...
                    </span>
                </div>
            </GridRailContainer>
        );
    }

    return (
        <div className="min-h-[calc(100vh-3.5rem)] bg-[#07080D] text-[#EEF1FA]">
            {/* Top Obsidian Telemetry Band */}
            <GridRailContainer surface="obsidian" innerClassName="px-6 pt-8 pb-6">
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <div>
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#93C5FD]">
                            SYSTEM TELEMETRY // WORKSPACE COMMAND
                        </div>
                        <h1 className="mt-2 font-display text-3xl font-light tracking-tight text-[#EEF1FA] lg:text-4xl">
                            Account &amp; Command Overview
                        </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <SharpButton href="/upload" variant="secondary" size="md" radius="ctrl">
                            Import Repository
                        </SharpButton>
                        <SharpButton href="/chat" variant="primary" size="md" radius="ctrl">
                            + Launch Chat
                        </SharpButton>
                    </div>
                </div>

                {/* Compact Profile & Security Strip */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[#1F2233] bg-[#0E1019] px-5 py-3.5">
                    <div className="flex items-center gap-4 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#6366F1] bg-[#141538] font-mono text-base font-bold text-[#34D399]">
                            {userInitial}
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <span className="truncate font-display text-base font-medium text-[#EEF1FA]">
                                    {user?.full_name || "ICA Engineer"}
                                </span>
                                <MonoBadge variant={user?.role === "admin" ? "indigo" : "outline"}>
                                    {user?.role?.toUpperCase() || "USER"}
                                </MonoBadge>
                                {user?.is_active ? (
                                    <MonoBadge variant="emerald" pulseDot>
                                        ACTIVE SESSION
                                    </MonoBadge>
                                ) : null}
                            </div>
                            <p className="mt-0.5 truncate font-mono text-xs text-[#9BA3BC]">
                                {user?.email || "Authenticated session"} · MEMBER SINCE{" "}
                                <span className="text-[#EEF1FA]">{formatDate(user?.created_at)}</span>
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        {user?.role === "admin" ? (
                            <SharpButton href="/admin/users" variant="secondary" size="sm" radius="sharp">
                                <Shield className="h-3.5 w-3.5 text-[#34D399]" />
                                Admin Panel
                            </SharpButton>
                        ) : null}
                        <SharpButton
                            variant="danger"
                            size="sm"
                            radius="sharp"
                            onClick={() => setShowLogoutConfirm(true)}
                        >
                            <LogOut className="h-3.5 w-3.5" />
                            Sign Out
                        </SharpButton>
                    </div>
                </div>

                {/* Flush 4-Cell KPI Telemetry Strip */}
                <MetricStrip
                    className="mt-6"
                    items={[
                        {
                            label: "INDEXED REPOSITORIES",
                            value: telemetry.repoCount,
                            badge: "PGVECTOR",
                            badgeVariant: "emerald",
                        },
                        {
                            label: "PROVISIONED WORKSPACES",
                            value: telemetry.workspaceCount,
                            badge: "DOCKER IDE",
                            badgeVariant: "indigo",
                        },
                        {
                            label: "SANDBOX EXECUTIONS",
                            value: telemetry.executionCount,
                            badge: "SECCOMP",
                            badgeVariant: "emerald",
                        },
                        {
                            label: "ACCOUNT JOINED",
                            value: formatDate(user?.created_at),
                            badge: user?.role?.toUpperCase() || "USER",
                            badgeVariant: user?.role === "admin" ? "indigo" : "periwinkle",
                        },
                    ]}
                />
            </GridRailContainer>

            <SpectralDivider />

            {/* Lower Midnight Indigo Quick-Launch Matrix */}
            <GridRailContainer surface="band" innerClassName="px-6 py-10">
                <div className="mb-5 flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                        01 // PLATFORM LAUNCH MATRIX
                    </span>
                    <span className="font-mono text-[11px] text-[#34D399]">
                        ALL SUBSYSTEMS OPERATIONAL
                    </span>
                </div>

                <div className="grid grid-cols-1 border border-[#2E2F5E] bg-[#0E1019] md:grid-cols-2 lg:grid-cols-3">
                    {HUB_MODULES.map((item) => {
                        const Icon = item.icon;
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className="group flex flex-col justify-between border-b border-r border-[#2E2F5E] bg-[#0E1019] p-6 transition-colors hover:bg-[#181C32]"
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[10px] tracking-[0.14em] text-[#666F8D]">
                                            {item.code}
                                        </span>
                                        <MonoBadge variant="emerald">{item.badge}</MonoBadge>
                                    </div>
                                    <div className="mt-4 flex items-center gap-3">
                                        <div className="flex h-9 w-9 items-center justify-center border border-[#323663] bg-[#090B12] text-[#93C5FD] group-hover:border-[#6366F1] group-hover:text-[#34D399]">
                                            <Icon className="h-4 w-4" />
                                        </div>
                                        <h2 className="font-display text-lg font-medium text-[#EEF1FA]">
                                            {item.title}
                                        </h2>
                                    </div>
                                    <p className="mt-3 text-sm leading-relaxed text-[#9BA3BC]">
                                        {item.description}
                                    </p>
                                </div>

                                <div className="mt-5 flex items-center justify-between border-t border-[#1F2233] pt-3 font-mono text-xs text-[#93C5FD] group-hover:text-[#34D399]">
                                    <span>Launch Module</span>
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                </div>
                            </Link>
                        );
                    })}

                    {/* Admin Console Card or Sign Out Card */}
                    {user?.role === "admin" ? (
                        <Link
                            href="/admin/users"
                            className="group flex flex-col justify-between border-b border-r border-[#2E2F5E] bg-[#141538]/70 p-6 transition-colors hover:bg-[#1E223D]"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-[10px] tracking-[0.14em] text-[#93C5FD]">
                                        06 // GOVERNANCE
                                    </span>
                                    <MonoBadge variant="indigo">ADMIN RBAC</MonoBadge>
                                </div>
                                <div className="mt-4 flex items-center gap-3">
                                    <div className="flex h-9 w-9 items-center justify-center border border-[#6366F1] bg-[#090B12] text-[#6366F1]">
                                        <Shield className="h-4 w-4" />
                                    </div>
                                    <h2 className="font-display text-lg font-medium text-[#EEF1FA]">
                                        Admin Console
                                    </h2>
                                </div>
                                <p className="mt-3 text-sm leading-relaxed text-[#9BA3BC]">
                                    Manage user roles, audit activity logs, active containers, and platform quotas.
                                </p>
                            </div>
                            <div className="mt-5 flex items-center justify-between border-t border-[#323663] pt-3 font-mono text-xs text-[#93C5FD] group-hover:text-[#34D399]">
                                <span>Open Control Plane</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                            </div>
                        </Link>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setShowLogoutConfirm(true)}
                            className="group flex flex-col justify-between border-b border-r border-[#2E2F5E] bg-[#0E1019] p-6 text-left transition-colors hover:bg-[#181C32]"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-[10px] tracking-[0.14em] text-[#666F8D]">
                                        06 // SESSION
                                    </span>
                                    <MonoBadge variant="vermilion">REVOKE JWT</MonoBadge>
                                </div>
                                <div className="mt-4 flex items-center gap-3">
                                    <div className="flex h-9 w-9 items-center justify-center border border-[#FF5543]/50 bg-[#090B12] text-[#FF5543]">
                                        <LogOut className="h-4 w-4" />
                                    </div>
                                    <h2 className="font-display text-lg font-medium text-[#EEF1FA]">
                                        Terminate Session
                                    </h2>
                                </div>
                                <p className="mt-3 text-sm leading-relaxed text-[#9BA3BC]">
                                    Rotate token version server-side and clear all stored browser credentials.
                                </p>
                            </div>
                            <div className="mt-5 flex items-center justify-between border-t border-[#1F2233] pt-3 font-mono text-xs text-[#FFB4A9]">
                                <span>Sign Out Now</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                            </div>
                        </button>
                    )}
                </div>
            </GridRailContainer>

            {/* Zero-White Sharp Sign Out Confirmation Modal */}
            {showLogoutConfirm ? (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="logout-modal-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080D]/80 p-4 backdrop-blur-sm"
                >
                    <div className="w-full max-w-sm border border-[#323663] border-t-2 border-t-[#FF5543] bg-[#1E223D] p-6 text-[#EEF1FA]">
                        <div className="mb-4 flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center border border-[#FF5543]/50 bg-[#090B12] text-[#FF5543]">
                                <AlertTriangle className="h-5 w-5" />
                            </div>
                            <div>
                                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#FFB4A9]">
                                    SESSION REVOCATION
                                </div>
                                <h3 id="logout-modal-title" className="font-display text-lg font-medium">
                                    Confirm Sign Out
                                </h3>
                            </div>
                        </div>

                        <p className="mb-6 text-sm text-[#9BA3BC]">
                            Signing out revokes your active session tokens and clears browser credentials. Continue?
                        </p>

                        <div className="flex items-center justify-end gap-3 border-t border-[#323663] pt-4">
                            <SharpButton
                                variant="secondary"
                                size="md"
                                radius="sharp"
                                onClick={() => setShowLogoutConfirm(false)}
                            >
                                Cancel
                            </SharpButton>
                            <SharpButton
                                variant="vermilion"
                                size="md"
                                radius="ctrl"
                                onClick={() => void handleLogout()}
                            >
                                Sign Out
                            </SharpButton>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
