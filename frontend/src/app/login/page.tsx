"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthEnclaveShell } from "@/components/auth/AuthEnclaveShell";
import { formatApiErrorDetail } from "@/lib/api";
import { setStoredAuthTokens } from "@/lib/auth";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export default function LoginPage() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setIsLoading(true);

        try {
            const response = await fetch(`${API_BASE}/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password }),
            });

            if (response.ok) {
                const data = await response.json();
                setStoredAuthTokens({
                    accessToken: data.access_token,
                    refreshToken: data.refresh_token,
                });
                router.push("/chat");
            } else {
                const errorData = await response.json().catch(() => ({}));
                setError(formatApiErrorDetail(errorData.detail, "Login failed"));
            }
        } catch {
            setError("Network error. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthEnclaveShell
            mode="signin"
            heading="Access ICA Workspace"
            subheading="Authenticate with your engineering credentials."
            error={error}
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label
                        htmlFor="email"
                        className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3BC]"
                    >
                        Work Email
                    </label>
                    <input
                        id="email"
                        name="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                        placeholder="engineer@company.dev"
                        className="h-10 w-full rounded-[2px] border border-[#353D6E] bg-[#0E1120] px-3 text-sm text-[#EEF1FA] placeholder:text-[#666F8D] transition-colors focus:border-[#6366F1] focus:outline-none"
                    />
                </div>

                <div>
                    <label
                        htmlFor="password"
                        className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3BC]"
                    >
                        Password
                    </label>
                    <input
                        id="password"
                        name="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        autoComplete="current-password"
                        placeholder="••••••••••••"
                        className="h-10 w-full rounded-[2px] border border-[#353D6E] bg-[#0E1120] px-3 text-sm text-[#EEF1FA] placeholder:text-[#666F8D] transition-colors focus:border-[#6366F1] focus:outline-none"
                    />
                </div>

                <div className="pt-2">
                    <button
                        type="submit"
                        disabled={isLoading}
                        className="relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-lg bg-[#6366F1] font-mono text-xs font-medium uppercase tracking-[0.1em] text-[#FFFFFF] shadow-[0_0_22px_rgba(99,102,241,0.35)] transition-colors hover:bg-[#7C3AED] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {isLoading ? (
                            <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Signing In...</span>
                            </>
                        ) : (
                            <span>Sign In to Workspace -&gt;</span>
                        )}
                    </button>
                </div>
            </form>
        </AuthEnclaveShell>
    );
}
