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
        <DarkGradientBg className="min-h-screen w-full text-[#F5F5F5]">
            <div className="pointer-events-none absolute inset-0 opacity-45">
                <CloudShaderBg />
            </div>

            <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1600px] flex-col lg:h-screen lg:flex-row lg:overflow-hidden">
                {/* Left Editorial & Telemetry Panel (52%) */}
                <section className="relative flex w-full flex-col justify-between overflow-hidden p-6 lg:w-[52%] lg:p-10">
                    <header className="flex items-center justify-between gap-4">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0E0E0F]/90 px-3 py-1.5 font-mono text-xs tracking-[0.06em] text-[#F5F5F5]/60 backdrop-blur-md transition-colors hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]"
                        >
                            <span>&lt;- Back to Platform</span>
                        </Link>
                        <BrandMark size="sm" label="ICA // OS" />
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
                            <h1 className="max-w-xl font-display text-3xl font-normal tracking-[-0.02em] text-[#F5F5F5] sm:text-4xl lg:text-[42px] lg:leading-[1.05]">
                                One verified session across repo search, chat, and Docker execution.
                            </h1>
                        </div>

                        <div className="max-w-lg rounded-xl border border-white/[0.08] bg-[#0B0B0B]/95 p-5 font-mono text-xs leading-relaxed">
                            <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5 text-[#F5F5F5]/55">
                                <span>SESSION_TELEMETRY // ENCLAVE</span>
                                <span className="inline-flex items-center gap-1.5 text-[#2CE890]">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#2CE890]" />
                                    LIVE
                                </span>
                            </div>
                            <div className="space-y-1.5 text-[#F5F5F5]/60">
                                <div className="flex items-center justify-between gap-4">
                                    <span>&gt; auth.verify_jwt_version()</span>
                                    <span className="font-medium text-[#2CE890]">.. OK</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <span>&gt; rag.pgvector_index()</span>
                                    <span className="text-[#C2EAE0]">...... INDEXED</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <span>&gt; sandbox.seccomp_pool()</span>
                                    <span className="font-medium text-[#2CE890]">.... READY</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <MonoBadge variant="emerald">RS256 ROTATION</MonoBadge>
                            <MonoBadge variant="indigo">ZERO-RETENTION LLM</MonoBadge>
                            <MonoBadge variant="periwinkle">ROOTLESS DOCKER</MonoBadge>
                        </div>
                    </motion.div>

                    <div className="flex items-center justify-between border-t border-white/[0.08] pt-4 font-mono text-[11px] text-[#F5F5F5]/40">
                        <span>AUTH: VERSIONED TOKENS</span>
                        <span>ENCLAVE: VERIFIED</span>
                    </div>
                </section>

                {/* Right Elevated ShineBorder Form Card (48%) */}
                <section className="relative flex w-full items-center justify-center border-t border-white/[0.08] p-6 sm:p-10 lg:w-[48%] lg:border-t-0 lg:border-l lg:p-12">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.97, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ duration: 0.45, delay: 0.08 }}
                        className="w-full max-w-[440px]"
                    >
                        <ShineBorder borderRadius="12px" innerClassName="p-8 sm:p-9 text-[#F5F5F5]">
                            <div className="mb-7 flex items-center border-b border-white/[0.08]" role="tablist">
                                <Link
                                    href="/login"
                                    role="tab"
                                    aria-selected={isSignin}
                                    className={`mr-7 border-b-2 pb-3 font-mono text-xs tracking-[0.12em] transition-colors ${
                                        isSignin
                                            ? "border-[#C2EAE0] font-semibold text-[#F5F5F5]"
                                            : "border-transparent font-medium text-[#F5F5F5]/55 hover:text-[#F5F5F5]"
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
                                            ? "border-[#C2EAE0] font-semibold text-[#F5F5F5]"
                                            : "border-transparent font-medium text-[#F5F5F5]/55 hover:text-[#F5F5F5]"
                                    }`}
                                >
                                    CREATE ACCOUNT
                                </Link>
                            </div>

                            <div className="mb-6">
                                <h2 className="font-display text-2xl font-normal tracking-[-0.015em] text-[#F5F5F5]">
                                    {heading}
                                </h2>
                                <p className="mt-1 font-sans text-sm text-[#F5F5F5]/55">{subheading}</p>
                            </div>

                            {error ? (
                                <div
                                    role="alert"
                                    className="mb-5 rounded-lg border border-[#FF4D55]/60 bg-[#FF4D55]/15 px-3.5 py-2.5 font-mono text-xs text-[#FF8C91]"
                                >
                                    {error}
                                </div>
                            ) : null}

                            {children}

                            <div className="mt-5 flex items-center justify-center gap-2 border-t border-white/[0.08] pt-4 font-mono text-[11px] text-[#F5F5F5]/55">
                                <ShieldCheck className="h-3.5 w-3.5 text-[#C2EAE0]" aria-hidden="true" />
                                <span>Token rotation enabled · RBAC enforced</span>
                            </div>

                            <div className="mt-4 text-center font-sans text-xs text-[#F5F5F5]/55">
                                {isSignin ? (
                                    <>
                                        Need an account?{" "}
                                        <Link href="/register" className="font-medium text-[#C2EAE0] hover:underline">
                                            Register -&gt;
                                        </Link>
                                    </>
                                ) : (
                                    <>
                                        Already have an account?{" "}
                                        <Link href="/login" className="font-medium text-[#C2EAE0] hover:underline">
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
