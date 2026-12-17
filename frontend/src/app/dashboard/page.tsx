"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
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
import { MonoBadge, SharpButton, SpectralDivider } from "@/components/ui";
import {
    BorderBeam,
    CometCard,
    DarkGradientBg,
    GlyphMatrix,
    LiquidGlassCard,
    StatusBarPill,
} from "@/components/motion";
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
        spotlight: "rgba(99, 102, 241, 0.25)",
        icon: MessageSquare,
    },
    {
        code: "02 // REPO RAG",
        title: "Repository Explorer",
        description: "Browse AST-parsed source trees, run pgvector chunk queries, and open split IDEs.",
        href: "/repository",
        badge: "PGVECTOR",
        spotlight: "rgba(34, 211, 238, 0.22)",
        icon: FolderGit2,
    },
    {
        code: "03 // INGEST",
        title: "Upload & GitHub Import",
        description: "Index local files or clone remote Git repositories into your searchable vector index.",
        href: "/upload",
        badge: "AST CHUNKER",
        spotlight: "rgba(52, 211, 153, 0.22)",
        icon: Upload,
    },
    {
        code: "04 // SANDBOX",
        title: "Workspace Containers",
        description: "Launch isolated Docker development workspaces with Monaco, terminal, and AI agent.",
        href: "/workspace",
        badge: "DOCKER IDE",
        spotlight: "rgba(99, 102, 241, 0.25)",
        icon: Code2,
    },
    {
        code: "05 // EXECUTE",
        title: "Code Execution Studio",
        description: "Run Python, JS, C++, and Java scripts cleanly with AI failure diagnostics.",
        href: "/execute",
        badge: "SECCOMP",
        spotlight: "rgba(34, 211, 238, 0.22)",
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
            <DarkGradientBg className="min-h-[calc(100vh-3.5rem)] px-6 py-24">
                <div className="flex flex-col items-center justify-center gap-4 text-center">
                    <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#323663] border-t-[#22D3EE]" />
                    <span className="font-mono text-xs uppercase tracking-[0.14em] text-[#9BA3BC]">
                        LOADING COMMAND TELEMETRY...
                    </span>
                </div>
            </DarkGradientBg>
        );
    }

    const kpis = [
        {
            label: "INDEXED REPOSITORIES",
            value: telemetry.repoCount,
            badge: "PGVECTOR",
            accent: "indigo" as const,
            bars: [36, 52, 44, 68, 76, 62, 88, 95],
        },
        {
            label: "ACTIVE DOCKER SANDBOXES",
            value: telemetry.workspaceCount,
            badge: "DOCKER IDE",
            accent: "emerald" as const,
            bars: [28, 48, 64, 52, 82, 74, 90, 86],
        },
        {
            label: "SANDBOX EXECUTIONS",
            value: telemetry.executionCount,
            badge: "SECCOMP",
            accent: "cyan" as const,
            bars: [42, 60, 74, 58, 92, 80, 96, 84],
        },
        {
            label: "ACCOUNT JOINED",
            value: formatDate(user?.created_at),
            badge: user?.role?.toUpperCase() || "USER",
            accent: "indigo" as const,
            bars: [45, 55, 50, 70, 65, 78, 82, 90],
        },
    ];

    return (
        <DarkGradientBg className="min-h-[calc(100vh-3.5rem)] text-[#EEF1FA]">
            <div className="mx-auto max-w-7xl px-6 pt-8 pb-12">
                {/* Header & Primary CTAs */}
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end"
                >
                    <div>
                        <StatusBarPill
                            label="RUNTIME ONLINE"
                            detail="WORKSPACE COMMAND"
                            status="online"
                        />
                        <h1 className="mt-3 font-display text-3xl font-medium tracking-tight text-[#EEF1FA] lg:text-4xl">
                            Kinetic Command Hub
                        </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <SharpButton href="/upload" variant="secondary" size="md" radius="cta">
                            Import Repository
                        </SharpButton>
                        <Link
                            href="/chat"
                            className="relative inline-flex h-9 items-center gap-2 overflow-hidden rounded-lg bg-[#6366F1] px-4 font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#EEF1FA] shadow-[0_0_24px_rgba(99,102,241,0.4)] transition-colors hover:bg-[#7C3AED]"
                        >
                            <BorderBeam durationSec={4.5} colorFrom="#22D3EE" colorTo="#EEF1FA" />
                            <span>+ Launch Chat</span>
                        </Link>
                    </div>
                </motion.div>

                {/* Glass Identity & Session Card */}
                <LiquidGlassCard className="mt-6 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-4">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/50 bg-[#141936] font-mono text-base font-bold text-[#22D3EE] shadow-[0_0_16px_rgba(99,102,241,0.3)]">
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
                                <SharpButton href="/admin/users" variant="secondary" size="sm" radius="cta">
                                    <Shield className="h-3.5 w-3.5 text-[#34D399]" />
                                    Admin Panel
                                </SharpButton>
                            ) : null}
                            <SharpButton
                                variant="danger"
                                size="sm"
                                radius="cta"
                                onClick={() => setShowLogoutConfirm(true)}
                            >
                                <LogOut className="h-3.5 w-3.5" />
                                Sign Out
                            </SharpButton>
                        </div>
                    </div>
                </LiquidGlassCard>

                {/* Top KPI Telemetry Strip with GlyphMatrix Sparklines */}
                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {kpis.map((item, idx) => (
                        <motion.div
                            key={item.label}
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35, delay: idx * 0.05 }}
                            className="flex flex-col justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/90 p-5 backdrop-blur-md"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#666F8D]">
                                    {item.label}
                                </span>
                                <MonoBadge variant={item.accent === "indigo" ? "indigo" : "emerald"}>
                                    {item.badge}
                                </MonoBadge>
                            </div>
                            <div className="mt-4 flex items-end justify-between gap-3">
                                <span className="font-display text-3xl font-medium tracking-tight text-[#EEF1FA]">
                                    {typeof item.value === "number" ? item.value.toLocaleString() : item.value}
                                </span>
                                <GlyphMatrix bars={item.bars} accent={item.accent} />
                            </div>
                        </motion.div>
                    ))}
                </div>

                <SpectralDivider className="my-8" />

                {/* Interactive 3D-Tilt CometCard Launch Matrix */}
                <div>
                    <div className="mb-5 flex items-center justify-between">
                        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#9BA3BC]">
                            01 // PLATFORM LAUNCH MATRIX
                        </span>
                        <span className="font-mono text-[11px] text-[#34D399]">
                            ALL SUBSYSTEMS OPERATIONAL
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {HUB_MODULES.map((item, idx) => {
                            const Icon = item.icon;
                            return (
                                <motion.div
                                    key={item.href}
                                    initial={{ opacity: 0, y: 16 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.35, delay: 0.1 + idx * 0.05 }}
                                >
                                    <Link href={item.href} className="block h-full">
                                        <CometCard spotlightColor={item.spotlight} className="h-full p-6">
                                            <div className="flex h-full flex-col justify-between">
                                                <div>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-mono text-[10px] tracking-[0.14em] text-[#666F8D]">
                                                            {item.code}
                                                        </span>
                                                        <MonoBadge variant="emerald">{item.badge}</MonoBadge>
                                                    </div>
                                                    <div className="mt-4 flex items-center gap-3">
                                                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-400/20 bg-[#151A28] text-[#22D3EE]">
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

                                                <div className="mt-5 flex items-center justify-between border-t border-slate-400/10 pt-3 font-mono text-xs text-[#93C5FD]">
                                                    <span>Launch Module</span>
                                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                                </div>
                                            </div>
                                        </CometCard>
                                    </Link>
                                </motion.div>
                            );
                        })}

                        {user?.role === "admin" ? (
                            <Link href="/admin/users" className="block h-full">
                                <CometCard spotlightColor="rgba(99, 102, 241, 0.28)" className="h-full p-6">
                                    <div className="flex h-full flex-col justify-between">
                                        <div>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-[10px] tracking-[0.14em] text-[#93C5FD]">
                                                    06 // GOVERNANCE
                                                </span>
                                                <MonoBadge variant="indigo">ADMIN RBAC</MonoBadge>
                                            </div>
                                            <div className="mt-4 flex items-center gap-3">
                                                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#6366F1]/50 bg-[#141936] text-[#6366F1]">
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
                                        <div className="mt-5 flex items-center justify-between border-t border-slate-400/10 pt-3 font-mono text-xs text-[#93C5FD]">
                                            <span>Open Control Plane</span>
                                            <ArrowUpRight className="h-3.5 w-3.5" />
                                        </div>
                                    </div>
                                </CometCard>
                            </Link>
                        ) : (
                            <CometCard
                                spotlightColor="rgba(255, 85, 67, 0.2)"
                                onClick={() => setShowLogoutConfirm(true)}
                                className="h-full p-6"
                            >
                                <div className="flex h-full flex-col justify-between">
                                    <div>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-[10px] tracking-[0.14em] text-[#666F8D]">
                                                06 // SESSION
                                            </span>
                                            <MonoBadge variant="vermilion">REVOKE JWT</MonoBadge>
                                        </div>
                                        <div className="mt-4 flex items-center gap-3">
                                            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#FF5543]/50 bg-[#1A1118] text-[#FF5543]">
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
                                    <div className="mt-5 flex items-center justify-between border-t border-slate-400/10 pt-3 font-mono text-xs text-[#FFB4A9]">
                                        <span>Sign Out Now</span>
                                        <ArrowUpRight className="h-3.5 w-3.5" />
                                    </div>
                                </div>
                            </CometCard>
                        )}
                    </div>
                </div>
            </div>

            {/* Dark Material UI Confirmation Dialog */}
            <Dialog
                open={showLogoutConfirm}
                onClose={() => setShowLogoutConfirm(false)}
                aria-labelledby="logout-modal-title"
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle id="logout-modal-title" sx={{ pb: 1 }}>
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#FF5543]/50 bg-[#1A1118] text-[#FF5543]">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#FFB4A9]">
                                SESSION REVOCATION
                            </div>
                            <div className="font-display text-lg font-medium text-[#EEF1FA]">
                                Confirm Sign Out
                            </div>
                        </div>
                    </div>
                </DialogTitle>
                <DialogContent>
                    <p className="text-sm text-[#9BA3BC]">
                        Signing out revokes your active session tokens and clears browser credentials. Continue?
                    </p>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
                    <SharpButton
                        variant="secondary"
                        size="md"
                        radius="cta"
                        onClick={() => setShowLogoutConfirm(false)}
                    >
                        Cancel
                    </SharpButton>
                    <SharpButton
                        variant="vermilion"
                        size="md"
                        radius="cta"
                        onClick={() => void handleLogout()}
                    >
                        Sign Out
                    </SharpButton>
                </DialogActions>
            </Dialog>
        </DarkGradientBg>
    );
}
