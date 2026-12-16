"use client";

import Link from "next/link";
import React from "react";
import { ShieldCheck } from "lucide-react";
import { BrandMark, MonoBadge, SpectralDivider } from "@/components/ui";

interface AuthEnclaveShellProps {
    mode: "signin" | "register";
    heading: string;
    subheading: string;
    children: React.ReactNode;
    error?: string | null;
}

/**
 * Shared 52/48 asymmetric dark authentication enclave shared by /login and /register.
 */
export function AuthEnclaveShell({
    mode,
    heading,
    subheading,
    children,
    error,
}: AuthEnclaveShellProps) {
    const isSignin = mode === "signin";

    return (
        <div className="relative mx-auto flex min-h-screen w-full max-w-[1600px] flex-col border-x border-[#1F2233] bg-[#07080D] text-[#EEF1FA] lg:h-screen lg:flex-row lg:overflow-hidden">
            <SpectralDivider className="pointer-events-none absolute top-0 right-0 left-0 z-30" />

            {/* Left Editorial & Security Telemetry Panel (52%) */}
            <section className="architectural-grid relative flex w-full flex-col justify-between overflow-hidden bg-[#07080D] lg:w-[52%]">
                {/* Header */}
                <header className="relative z-10 flex items-center justify-between gap-4 px-8 pt-8 pb-4 lg:px-12">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-[#9BA3BC] transition-colors hover:text-[#EEF1FA]"
                    >
                        <span>&lt;- Back to Platform</span>
                    </Link>
                    <BrandMark size="sm" label="ICA // CONTROL" />
                </header>

                {/* Centerpiece */}
                <div className="relative z-10 my-auto flex flex-col gap-7 px-8 pt-8 pb-12 lg:px-12">
                    <div className="flex flex-col gap-4">
                        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#93C5FD]">
                            ISOLATED ENGINEERING WORKSPACE
                        </span>
                        <h1 className="max-w-xl font-display text-3xl font-light tracking-[-0.025em] text-[#EEF1FA] sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
                            One verified session across repo search, chat, and Docker execution.
                        </h1>
                    </div>

                    {/* Mini Terminal Status Block */}
                    <div className="max-w-lg border border-[#1F2233] bg-[#0E1019] p-5 font-mono text-xs leading-relaxed">
                        <div className="mb-3 flex items-center justify-between border-b border-[#1F2233] pb-2.5 text-[#9BA3BC]">
                            <span>SESSION_TELEMETRY // TLS 1.3</span>
                            <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                                <span className="h-1.5 w-1.5 bg-[#2EFF7B]" aria-hidden="true" />
                                LIVE
                            </span>
                        </div>
                        <div className="space-y-1.5 text-[#9BA3BC]">
                            <div className="flex items-center justify-between gap-4">
                                <span>&gt; auth.verify_jwt_version()</span>
                                <span className="font-medium text-[#34D399]">.. OK</span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <span>&gt; rag.pgvector_index()</span>
                                <span className="text-[#93C5FD]">...... INDEXED</span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <span>&gt; sandbox.seccomp_pool()</span>
                                <span className="font-medium text-[#34D399]">.... READY</span>
                            </div>
                        </div>
                    </div>

                    {/* Security Capability Badges */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        <MonoBadge variant="emerald">RS256 ROTATION</MonoBadge>
                        <MonoBadge variant="emerald">ZERO-RETENTION LLM</MonoBadge>
                        <MonoBadge variant="emerald">ROOTLESS DOCKER</MonoBadge>
                    </div>
                </div>

                {/* Bottom Rail Footer */}
                <div className="relative z-10 flex items-center justify-between border-t border-[#1F2233] px-8 py-4 font-mono text-[11px] text-[#666F8D] lg:px-12">
                    <span>AUTH: VERSIONED TOKENS</span>
                    <span>ENCLAVE: VERIFIED</span>
                </div>
            </section>

            {/* Right Elevated Indigo & Dusk-Slate Auth Frame (48%) */}
            <section className="indigo-starfield relative flex w-full items-center justify-center border-t border-[#1F2233] p-6 sm:p-10 lg:w-[48%] lg:border-t-0 lg:border-l lg:p-12">
                <div className="w-full max-w-[440px] border border-[#353D6E] border-t-2 border-t-[#6366F1] bg-[#1B1F3A] p-8 text-[#EEF1FA] sm:p-9">
                    {/* Navigation Tab Bar */}
                    <div className="mb-7 flex items-center border-b border-[#323663]" role="tablist">
                        <Link
                            href="/login"
                            role="tab"
                            aria-selected={isSignin}
                            className={`mr-7 border-b-2 pb-3 font-mono text-xs tracking-[0.12em] transition-colors ${
                                isSignin
                                    ? "border-[#6366F1] font-semibold text-[#EEF1FA]"
                                    : "border-transparent font-medium text-[#9BA3BC] hover:text-[#EEF1FA]"
                            }`}
                        >
                            SIGN IN
                        </Link>
                        <Link
                            href="/register"
                            role="tab"
                            aria-selected={!isSignin}
                            className={`border-b-2 pb-3 font-mono text-xs tracking-[0.12em] transition-colors ${
                                !isSignin
                                    ? "border-[#6366F1] font-semibold text-[#EEF1FA]"
                                    : "border-transparent font-medium text-[#9BA3BC] hover:text-[#EEF1FA]"
                            }`}
                        >
                            CREATE ACCOUNT
                        </Link>
                    </div>

                    {/* Heading */}
                    <div className="mb-6">
                        <h2 className="font-display text-2xl font-medium tracking-tight text-[#EEF1FA]">
                            {heading}
                        </h2>
                        <p className="mt-1 font-sans text-sm text-[#9BA3BC]">{subheading}</p>
                    </div>

                    {/* Error Banner */}
                    {error ? (
                        <div
                            role="alert"
                            className="mb-5 border border-[#FF5543]/70 bg-[#FF5543]/15 px-3.5 py-2.5 font-mono text-xs text-[#FFB4A9]"
                        >
                            {error}
                        </div>
                    ) : null}

                    {children}

                    {/* Security Footer Notice */}
                    <div className="mt-5 flex items-center justify-center gap-2 border-t border-[#323663] pt-4 font-mono text-[11px] text-[#9BA3BC]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#6366F1]" aria-hidden="true" />
                        <span>Token rotation enabled · RBAC enforced</span>
                    </div>

                    {/* Bottom Switch Link */}
                    <div className="mt-4 text-center font-sans text-xs text-[#9BA3BC]">
                        {isSignin ? (
                            <>
                                Need an account?{" "}
                                <Link href="/register" className="font-medium text-[#93C5FD] hover:underline">
                                    Register -&gt;
                                </Link>
                            </>
                        ) : (
                            <>
                                Already have an account?{" "}
                                <Link href="/login" className="font-medium text-[#93C5FD] hover:underline">
                                    Sign In -&gt;
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
}
