"use client";

import Link from "next/link";
import React from "react";
import { motion } from "motion/react";
import { ShieldCheck } from "lucide-react";
import { BrandMark, MonoBadge } from "@/components/ui";
import {
    CloudShaderBg,
    DarkGradientBg,
    ShineBorder,
    StatusBarPill,
} from "@/components/motion";

interface AuthEnclaveShellProps {
    mode: "signin" | "register";
    heading: string;
    subheading: string;
    children: React.ReactNode;
    error?: string | null;
}

/**
 * Shared 52/48 asymmetric dark glass authentication enclave for /login and /register.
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
        <DarkGradientBg className="min-h-screen w-full text-[#EEF1FA]">
            <div className="pointer-events-none absolute inset-0 opacity-60">
                <CloudShaderBg />
            </div>

            <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1600px] flex-col lg:h-screen lg:flex-row lg:overflow-hidden">
                {/* Left Editorial & Telemetry Panel (52%) */}
                <section className="relative flex w-full flex-col justify-between overflow-hidden p-6 lg:w-[52%] lg:p-10">
                    <header className="flex items-center justify-between gap-4">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-400/15 bg-[#0E111A]/80 px-3 py-1.5 font-mono text-xs tracking-[0.06em] text-[#9BA3BC] backdrop-blur-md transition-colors hover:border-[#6366F1]/50 hover:text-[#EEF1FA]"
                        >
                            <span>&lt;- Back to Platform</span>
                        </Link>
                        <BrandMark size="sm" label="ICA // CONTROL" />
                    </header>

                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45 }}
                        className="my-auto flex flex-col gap-7 py-8"
                    >
                        <div className="flex flex-col gap-4">
                            <div>
                                <StatusBarPill
                                    label="ISOLATED ENGINEERING WORKSPACE"
                                    detail="TLS 1.3"
                                    status="online"
                                />
                            </div>
                            <h1 className="max-w-xl font-display text-3xl font-medium tracking-tight text-[#EEF1FA] sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
                                One verified session across repo search, chat, and Docker execution.
                            </h1>
                        </div>

                        <div className="max-w-lg rounded-xl border border-slate-400/15 bg-[#0E111A]/85 p-5 font-mono text-xs leading-relaxed backdrop-blur-xl">
                            <div className="mb-3 flex items-center justify-between border-b border-slate-400/15 pb-2.5 text-[#9BA3BC]">
                                <span>SESSION_TELEMETRY // ENCLAVE</span>
                                <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#34D399] shadow-[0_0_8px_#34D399]" />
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
                                    <span className="text-[#22D3EE]">...... INDEXED</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <span>&gt; sandbox.seccomp_pool()</span>
                                    <span className="font-medium text-[#34D399]">.... READY</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <MonoBadge variant="emerald">RS256 ROTATION</MonoBadge>
                            <MonoBadge variant="indigo">ZERO-RETENTION LLM</MonoBadge>
                            <MonoBadge variant="periwinkle">ROOTLESS DOCKER</MonoBadge>
                        </div>
                    </motion.div>

                    <div className="flex items-center justify-between border-t border-slate-400/10 pt-4 font-mono text-[11px] text-[#666F8D]">
                        <span>AUTH: VERSIONED TOKENS</span>
                        <span>ENCLAVE: VERIFIED</span>
                    </div>
                </section>

                {/* Right Elevated ShineBorder Form Card (48%) */}
                <section className="relative flex w-full items-center justify-center border-t border-slate-400/10 p-6 sm:p-10 lg:w-[48%] lg:border-t-0 lg:border-l lg:p-12">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.97, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ duration: 0.45, delay: 0.08 }}
                        className="w-full max-w-[440px]"
                    >
                        <ShineBorder borderRadius="16px" innerClassName="p-8 sm:p-9 text-[#EEF1FA]">
                            <div className="mb-7 flex items-center border-b border-slate-400/15" role="tablist">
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

                            <div className="mb-6">
                                <h2 className="font-display text-2xl font-medium tracking-tight text-[#EEF1FA]">
                                    {heading}
                                </h2>
                                <p className="mt-1 font-sans text-sm text-[#9BA3BC]">{subheading}</p>
                            </div>

                            {error ? (
                                <div
                                    role="alert"
                                    className="mb-5 rounded-lg border border-[#FF5543]/60 bg-[#FF5543]/15 px-3.5 py-2.5 font-mono text-xs text-[#FFB4A9]"
                                >
                                    {error}
                                </div>
                            ) : null}

                            {children}

                            <div className="mt-5 flex items-center justify-center gap-2 border-t border-slate-400/15 pt-4 font-mono text-[11px] text-[#9BA3BC]">
                                <ShieldCheck className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                                <span>Token rotation enabled · RBAC enforced</span>
                            </div>

                            <div className="mt-4 text-center font-sans text-xs text-[#9BA3BC]">
                                {isSignin ? (
                                    <>
                                        Need an account?{" "}
                                        <Link href="/register" className="font-medium text-[#22D3EE] hover:underline">
                                            Register -&gt;
                                        </Link>
                                    </>
                                ) : (
                                    <>
                                        Already have an account?{" "}
                                        <Link href="/login" className="font-medium text-[#22D3EE] hover:underline">
                                            Sign In -&gt;
                                        </Link>
                                    </>
                                )}
                            </div>
                        </ShineBorder>
                    </motion.div>
                </section>
            </div>
        </DarkGradientBg>
    );
}
