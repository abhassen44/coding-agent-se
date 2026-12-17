"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, ChevronLeft, ClipboardList, Users } from "lucide-react";
import { BrandMark } from "@/components/ui";
import { StatusBarPill } from "@/components/motion";
import { getJwtPayload, isTokenExpired, useAuthToken } from "@/lib/auth";
import { apiClient } from "@/lib/api";

const NAV_ITEMS = [
    { href: "/admin/users", label: "Users", num: "01", icon: Users },
    { href: "/admin/stats", label: "System Telemetry", num: "02", icon: BarChart3 },
    { href: "/admin/logs", label: "Audit Logs", num: "03", icon: ClipboardList },
];

type AccessState = "loading" | "authorized" | "unauthorized" | "forbidden";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const token = useAuthToken();
    const [verification, setVerification] = useState<{ token: string; state: AccessState } | null>(null);

    const preliminaryState = useMemo<AccessState | "verify">(() => {
        if (!token) return "unauthorized";
        const payload = getJwtPayload(token);
        if (!payload) return "unauthorized";
        if (!isTokenExpired(token) && payload.role !== "admin") return "forbidden";
        return "verify";
    }, [token]);

    const accessState: AccessState = useMemo(() => {
        if (preliminaryState !== "verify") return preliminaryState;
        if (verification && verification.token === token) return verification.state;
        return "loading";
    }, [preliminaryState, token, verification]);

    useEffect(() => {
        if (preliminaryState !== "verify" || !token) return;

        let cancelled = false;
        apiClient
            .getMe()
            .then((me) => {
                if (cancelled) return;
                if (!me.is_active) {
                    setVerification({ token, state: "unauthorized" });
                } else if (me.role !== "admin") {
                    setVerification({ token, state: "forbidden" });
                } else {
                    setVerification({ token, state: "authorized" });
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setVerification({ token, state: "unauthorized" });
                }
            });

        return () => {
            cancelled = true;
        };
    }, [preliminaryState, token]);

    useEffect(() => {
        if (accessState === "unauthorized") {
            router.replace("/login");
        } else if (accessState === "forbidden") {
            router.replace("/dashboard");
        }
    }, [accessState, router]);

    if (accessState !== "authorized") {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#090802]">
                <div className="flex flex-col items-center gap-3">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/[0.12] border-t-[#C2EAE0]" />
                    <span className="font-mono text-xs uppercase tracking-[0.14em] text-[#F5F5F5]/60">
                        VERIFYING ADMIN RBAC...
                    </span>
                </div>
            </div>
        );
    }

    return (
        <div className="flex min-h-screen bg-[#090802] text-[#F5F5F5]">
            <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col justify-between border-r border-white/[0.08] bg-[#0E0E0F]">
                <div>
                    <div className="border-b border-white/[0.08] p-5">
                        <BrandMark label="ICA // ADMIN" />
                        <div className="mt-3 mb-4 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                            ICA ADMIN // CONTROL PANEL
                        </div>
                        <Link
                            href="/dashboard"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#141414] px-2.5 py-1.5 font-mono text-xs text-[#C2EAE0] transition-colors hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]"
                        >
                            <ChevronLeft className="h-3.5 w-3.5" />
                            Back to App
                        </Link>
                    </div>

                    <nav aria-label="Admin Navigation" className="flex flex-col gap-1.5 p-3">
                        {NAV_ITEMS.map((item) => {
                            const Icon = item.icon;
                            const active = pathname.startsWith(item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                                        active
                                            ? "border-[#C2EAE0]/40 bg-[#141414] font-medium text-[#F5F5F5]"
                                            : "border-transparent text-[#F5F5F5]/60 hover:border-white/[0.08] hover:bg-[#141414]/60 hover:text-[#F5F5F5]"
                                    }`}
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Icon
                                            className={`h-4 w-4 ${
                                                active ? "text-[#C2EAE0]" : "text-[#F5F5F5]/45"
                                            }`}
                                        />
                                        <span>{item.label}</span>
                                    </span>
                                    <span
                                        className={`font-mono text-[10px] ${
                                            active ? "text-[#C2EAE0]" : "text-[#F5F5F5]/40"
                                        }`}
                                    >
                                        {item.num}
                                    </span>
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                <div className="border-t border-white/[0.08] bg-[#0B0B0B] p-4">
                    <StatusBarPill
                        label="ADMIN RBAC VERIFIED"
                        status="online"
                        className="w-full justify-center py-1.5"
                    />
                </div>
            </aside>

            <main className="min-w-0 flex-1 overflow-auto bg-[#090802]">
                <div className="mx-auto min-h-screen max-w-[1280px] border-x border-slate-400/10">
                    {children}
                </div>
            </main>
        </div>
    );
}
