"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import LinearProgress from "@mui/material/LinearProgress";
import { AlertCircle, CheckCircle2, FolderGit2, Github, Loader2, Upload as UploadIcon } from "lucide-react";
import { MonoBadge, SharpButton, SpectralDivider } from "@/components/ui";
import { BorderBeam, DarkGradientBg, ShineBorder, StatusBarPill } from "@/components/motion";
import { apiClient } from "@/lib/api";
import { getStoredAuthToken } from "@/lib/auth";

interface UploadedFile {
    id: number;
    name: string;
    size: number;
    language?: string;
    status: "uploading" | "success" | "error";
    error?: string;
}

interface Repository {
    id: number;
    name: string;
    description?: string;
}

interface ImportProgress {
    percent: number;
    message: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

const PIPELINE_STAGES = [
    { key: "clone", label: "Clone / Read" },
    { key: "ast", label: "AST Parse" },
    { key: "embed", label: "Embed Vectors" },
    { key: "ready", label: "Sandbox Ready" },
];

export default function UploadPage() {
    const [files, setFiles] = useState<UploadedFile[]>([]);
    const [repositories, setRepositories] = useState<Repository[]>([]);
    const [selectedRepo, setSelectedRepo] = useState<number | null>(null);
    const [newRepoName, setNewRepoName] = useState("");
    const [newRepoDesc, setNewRepoDesc] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [githubUrl, setGithubUrl] = useState("");
    const [isImporting, setIsImporting] = useState(false);
    const [importStatus, setImportStatus] = useState<string | null>(null);
    const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const pollIntervalRef = useRef<number | null>(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (pollIntervalRef.current !== null) {
                window.clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
        };
    }, []);

    const fetchRepositories = useCallback(async () => {
        const token = getStoredAuthToken();
        if (!token) return;

        try {
            const response = await fetch(`${API_BASE}/repo`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (response.ok) {
                const data = await response.json();
                setRepositories(data.repositories || []);
            }
        } catch (error) {
            console.error("Failed to fetch repositories:", error);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const loadRepositories = async () => {
            const token = getStoredAuthToken();
            if (!token) return;

            try {
                const response = await fetch(`${API_BASE}/repo`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!response.ok) return;
                const data = await response.json();
                if (!cancelled) {
                    setRepositories(data.repositories || []);
                }
            } catch (error) {
                if (!cancelled) {
                    console.error("Failed to fetch repositories:", error);
                }
            }
        };

        void loadRepositories();
        return () => {
            cancelled = true;
        };
    }, []);

    const createRepository = async () => {
        const token = getStoredAuthToken();
        if (!token || !newRepoName.trim()) return;

        try {
            const response = await fetch(`${API_BASE}/repo`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    name: newRepoName.trim(),
                    description: newRepoDesc.trim() || null,
                }),
            });

            if (response.ok) {
                const data = await response.json();
                setRepositories((current) => [...current, data]);
                setSelectedRepo(data.id);
                setNewRepoName("");
                setNewRepoDesc("");
            }
        } catch (error) {
            console.error("Failed to create repository:", error);
        }
    };

    const uploadFile = useCallback(
        async (file: File) => {
            const token = getStoredAuthToken();
            if (!token) return;

            const tempId = Date.now() + Math.floor(Math.random() * 1000);
            setFiles((current) => [
                ...current,
                { id: tempId, name: file.name, size: file.size, status: "uploading" },
            ]);

            try {
                const formData = new FormData();
                formData.append("file", file);
                if (selectedRepo) {
                    formData.append("repository_id", String(selectedRepo));
                }

                const response = await fetch(`${API_BASE}/files/upload`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                    body: formData,
                });

                if (response.ok) {
                    const data = await response.json();
                    setFiles((current) =>
                        current.map((entry) =>
                            entry.id === tempId
                                ? {
                                      ...entry,
                                      id: data.file.id,
                                      status: "success",
                                      language: data.file.language,
                                  }
                                : entry,
                        ),
                    );
                } else {
                    const error = await response.json().catch(() => ({}));
                    setFiles((current) =>
                        current.map((entry) =>
                            entry.id === tempId
                                ? {
                                      ...entry,
                                      status: "error",
                                      error: error.detail || "Upload failed",
                                  }
                                : entry,
                        ),
                    );
                }
            } catch {
                setFiles((current) =>
                    current.map((entry) =>
                        entry.id === tempId
                            ? {
                                  ...entry,
                                  status: "error",
                                  error: "Network error",
                              }
                            : entry,
                    ),
                );
            }
        },
        [selectedRepo],
    );

    const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
        Array.from(event.target.files || []).forEach(uploadFile);
    };

    const handleDrop = useCallback(
        (event: React.DragEvent) => {
            event.preventDefault();
            setIsDragging(false);
            Array.from(event.dataTransfer.files).forEach(uploadFile);
        },
        [uploadFile],
    );

    const pollProgress = useCallback(
        async (repoId: number) => {
            const token = getStoredAuthToken();
            if (!token) return;

            if (pollIntervalRef.current !== null) {
                window.clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }

            const interval = window.setInterval(async () => {
                if (!isMountedRef.current) {
                    window.clearInterval(interval);
                    return;
                }
                try {
                    const response = await apiClient.fetchWithAuth(`/repo/import/progress/${repoId}`);
                    if (!isMountedRef.current) return;
                    if (!response.ok) return;
                    const data = await response.json();
                    setImportProgress({ percent: data.percent || 0, message: data.message || "" });

                    if (data.status === "complete" || data.status === "error") {
                        window.clearInterval(interval);
                        if (pollIntervalRef.current === interval) {
                            pollIntervalRef.current = null;
                        }
                        setIsImporting(false);

                        if (data.status === "complete") {
                            setImportStatus("Repository imported successfully.");
                            setGithubUrl("");
                            void fetchRepositories();
                            setSelectedRepo(repoId);
                        } else {
                            setImportStatus(`Error: ${data.message || "Import failed"}`);
                        }
                    }
                } catch (error) {
                    console.error("Progress poll error", error);
                }
            }, 1000);
            pollIntervalRef.current = interval;
        },
        [fetchRepositories],
    );

    const handleGitHubImport = async () => {
        const token = getStoredAuthToken();
        if (!token || !githubUrl.trim()) return;

        setIsImporting(true);
        setImportStatus("Initializing import...");
        setImportProgress({ percent: 0, message: "Starting..." });

        try {
            const response = await apiClient.fetchWithAuth("/repo/import", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ url: githubUrl.trim() }),
            });

            if (response.ok) {
                const data = await response.json();
                void pollProgress(data.id);
            } else {
                const error = await response.json().catch(() => ({}));
                setImportStatus(`Error: ${error.detail || "Import failed"}`);
                setIsImporting(false);
                setImportProgress(null);
            }
        } catch {
            setImportStatus("Error: Failed to import");
            setIsImporting(false);
            setImportProgress(null);
        }
    };

    const formatSize = (bytes: number) => {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    const activeStageIdx = (() => {
        if (!isImporting && !importStatus) {
            return files.some((f) => f.status === "success") ? 3 : 0;
        }
        if (importStatus?.startsWith("Repository imported")) return 3;
        const pct = importProgress?.percent ?? 0;
        if (pct >= 75) return 2;
        if (pct >= 30) return 1;
        return 0;
    })();

    return (
        <DarkGradientBg className="min-h-[calc(100vh-3.5rem)] text-[#EEF1FA]">
            <div className="mx-auto max-w-7xl px-6 pt-8 pb-12">
                {/* Header */}
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <StatusBarPill
                            label="RAG INGESTION"
                            detail="AST + PGVECTOR PIPELINE"
                            status={isImporting ? "busy" : "online"}
                        />
                        <h1 className="mt-3 font-display text-3xl font-medium tracking-tight text-[#EEF1FA] lg:text-4xl">
                            Upload Files &amp; GitHub Import
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm text-[#9BA3BC]">
                            Upload source archives or clone public Git repositories into AST-chunked pgvector context.
                        </p>
                    </div>
                    <SharpButton href="/repository" variant="secondary" size="md" radius="cta">
                        Explore Repositories -&gt;
                    </SharpButton>
                </div>

                <SpectralDivider className="my-6" />

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Left Column (5 cols): Repository Target & Glowing BorderBeam Dropzone */}
                    <div className="flex flex-col gap-6 lg:col-span-5">
                        <ShineBorder borderRadius="12px" innerClassName="p-6">
                            <div className="mb-4 flex items-center justify-between">
                                <h2 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EEF1FA]">
                                    <FolderGit2 className="h-4 w-4 text-[#34D399]" />
                                    Target Repository
                                </h2>
                                <MonoBadge variant="outline">{repositories.length} REPOS</MonoBadge>
                            </div>

                            <label htmlFor="target-repo-select" className="sr-only">
                                Select target repository
                            </label>
                            <select
                                id="target-repo-select"
                                value={selectedRepo || ""}
                                onChange={(event) =>
                                    setSelectedRepo(event.target.value ? Number(event.target.value) : null)
                                }
                                className="mb-5 h-10 w-full rounded-lg border border-slate-400/20 bg-[#05060B] px-3 font-mono text-xs text-[#EEF1FA] focus:border-[#6366F1] focus:outline-none"
                            >
                                <option value="">Standalone (No Repository)</option>
                                {repositories.map((repo) => (
                                    <option key={repo.id} value={repo.id}>
                                        {repo.name}
                                    </option>
                                ))}
                            </select>

                            <div className="border-t border-slate-400/15 pt-4">
                                <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[#666F8D]">
                                    OR CREATE NEW REPOSITORY
                                </div>
                                <div className="space-y-2.5">
                                    <input
                                        type="text"
                                        placeholder="Repository name"
                                        value={newRepoName}
                                        onChange={(event) => setNewRepoName(event.target.value)}
                                        className="h-9 w-full rounded-lg border border-slate-400/20 bg-[#05060B] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Description (optional)"
                                        value={newRepoDesc}
                                        onChange={(event) => setNewRepoDesc(event.target.value)}
                                        className="h-9 w-full rounded-lg border border-slate-400/20 bg-[#05060B] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                    />
                                    <SharpButton
                                        variant="primary"
                                        size="md"
                                        radius="cta"
                                        onClick={() => void createRepository()}
                                        disabled={!newRepoName.trim()}
                                        className="w-full"
                                    >
                                        Create Repository
                                    </SharpButton>
                                </div>
                            </div>
                        </ShineBorder>

                        {/* Dropzone with Animated BorderBeam */}
                        <div className="rounded-xl border border-slate-400/15 bg-[#0E111A]/90 p-6 backdrop-blur-xl">
                            <h2 className="mb-4 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EEF1FA]">
                                <UploadIcon className="h-4 w-4 text-[#22D3EE]" />
                                Upload Code &amp; Documents
                            </h2>

                            <div
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setIsDragging(true);
                                }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={handleDrop}
                                onClick={() => fileInputRef.current?.click()}
                                className={`relative cursor-pointer overflow-hidden rounded-xl border border-dashed p-8 text-center transition-colors ${
                                    isDragging
                                        ? "border-[#22D3EE] bg-[#151A28]"
                                        : "border-slate-400/25 bg-[#05060B]/90 hover:border-[#6366F1]/70 hover:bg-[#111626]"
                                }`}
                            >
                                <BorderBeam
                                    active={isDragging}
                                    durationSec={3}
                                    colorFrom="#22D3EE"
                                    colorTo="#34D399"
                                />
                                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-400/20 bg-[#0E111A]">
                                    <UploadIcon
                                        className={`h-5 w-5 ${
                                            isDragging ? "text-[#34D399]" : "text-[#22D3EE]"
                                        }`}
                                    />
                                </div>
                                <p className="font-display text-sm font-medium text-[#EEF1FA]">
                                    {isDragging ? "Release to upload files" : "Drag & drop files or archives"}
                                </p>
                                <p className="mt-1 font-mono text-xs text-[#9BA3BC]">
                                    or <span className="text-[#34D399]">click to browse</span>
                                </p>
                                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                                    {["PY", "TS", "JS", "GO", "RUST", "PDF", "MD"].map((tag) => (
                                        <span
                                            key={tag}
                                            className="rounded border border-slate-400/15 bg-[#0E111A] px-2 py-0.5 font-mono text-[10px] text-[#9BA3BC]"
                                        >
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                            </div>

                            <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                onChange={handleFileSelect}
                                className="hidden"
                                accept=".py,.js,.ts,.tsx,.jsx,.java,.cpp,.c,.go,.rs,.md,.json,.pdf,.doc,.docx,.png,.jpg,.jpeg,.gif,.webp,.svg,.bmp"
                            />
                        </div>
                    </div>

                    {/* Right Column (7 cols): GitHub Importer + 4-Stage Pipeline + Ledger */}
                    <div className="flex flex-col gap-6 lg:col-span-7">
                        <div className="rounded-xl border border-slate-400/15 bg-[#0E111A]/90 p-6 backdrop-blur-xl">
                            <div className="mb-4 flex items-center justify-between gap-2">
                                <h2 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EEF1FA]">
                                    <Github className="h-4 w-4 text-[#34D399]" />
                                    Repository Ingestion Staging
                                </h2>
                                <MonoBadge variant="emerald">AST CLONE + INDEX</MonoBadge>
                            </div>

                            <p className="mb-4 text-xs text-[#9BA3BC]">
                                Enter a public GitHub HTTPS URL to clone, parse syntax definitions, and generate embeddings.
                            </p>

                            <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                    type="url"
                                    placeholder="https://github.com/owner/repository"
                                    value={githubUrl}
                                    onChange={(event) => setGithubUrl(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") void handleGitHubImport();
                                    }}
                                    className="h-10 flex-1 rounded-lg border border-slate-400/20 bg-[#05060B] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                />
                                <SharpButton
                                    variant="primary"
                                    size="md"
                                    radius="cta"
                                    onClick={() => void handleGitHubImport()}
                                    disabled={!githubUrl.trim() || isImporting}
                                >
                                    {isImporting ? (
                                        <>
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            Importing...
                                        </>
                                    ) : (
                                        "Import Repository"
                                    )}
                                </SharpButton>
                            </div>

                            {/* 4-Stage Pipeline Indicator + Material UI LinearProgress */}
                            <div className="mt-5 rounded-xl border border-slate-400/15 bg-[#05060B]/90 p-4">
                                <div className="mb-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                                    <span>PIPELINE STATUS</span>
                                    <span className="text-[#22D3EE]">
                                        {importProgress ? `${importProgress.percent}% // ACTIVE` : "READY"}
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    {PIPELINE_STAGES.map((stage, idx) => {
                                        const isDone = idx < activeStageIdx || (!isImporting && importStatus?.startsWith("Repository imported"));
                                        const isCurrent = idx === activeStageIdx && isImporting;
                                        return (
                                            <div
                                                key={stage.key}
                                                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 font-mono text-[11px] transition-colors ${
                                                    isCurrent
                                                        ? "border-[#22D3EE]/60 bg-[#151A28] text-[#EEF1FA]"
                                                        : isDone
                                                          ? "border-[#34D399]/40 bg-[#0D1A18] text-[#34D399]"
                                                          : "border-slate-400/10 bg-[#0E111A] text-[#666F8D]"
                                                }`}
                                            >
                                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[10px]">
                                                    {isDone ? "✓" : idx + 1}
                                                </span>
                                                <span className="truncate">{stage.label}</span>
                                            </div>
                                        );
                                    })}
                                </div>

                                {importProgress ? (
                                    <div className="mt-4 space-y-2">
                                        <div className="flex items-center justify-between font-mono text-xs">
                                            <span className="truncate text-[#EEF1FA]">
                                                {importProgress.message || "Indexing repository..."}
                                            </span>
                                            <span className="shrink-0 font-bold text-[#34D399]">
                                                {importProgress.percent}%
                                            </span>
                                        </div>
                                        <LinearProgress
                                            variant="determinate"
                                            value={Math.min(100, Math.max(0, importProgress.percent))}
                                        />
                                    </div>
                                ) : null}
                            </div>

                            {importStatus ? (
                                <div
                                    className={`mt-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 font-mono text-xs ${
                                        importStatus.startsWith("Error:")
                                            ? "border-[#FF5543]/70 bg-[#FF5543]/15 text-[#FFB4A9]"
                                            : "border-[#34D399]/60 bg-[#34D399]/10 text-[#34D399]"
                                    }`}
                                >
                                    <span className="flex items-center gap-2">
                                        {importStatus.startsWith("Error:") ? (
                                            <AlertCircle className="h-4 w-4 shrink-0" />
                                        ) : (
                                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                                        )}
                                        {importStatus}
                                    </span>
                                    {!importStatus.startsWith("Error:") && !isImporting ? (
                                        <Link href="/repository" className="underline hover:text-[#EEF1FA]">
                                            Open Explorer -&gt;
                                        </Link>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        {/* Animated Ingestion Ledger */}
                        <div className="flex-1 rounded-xl border border-slate-400/15 bg-[#0E111A]/90 p-6 backdrop-blur-xl">
                            <div className="mb-4 flex items-center justify-between">
                                <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EEF1FA]">
                                    Ingestion Ledger ({files.length})
                                </span>
                                {files.length > 0 ? (
                                    <button
                                        type="button"
                                        onClick={() => setFiles([])}
                                        className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3BC] hover:text-[#FF5543]"
                                    >
                                        Clear List
                                    </button>
                                ) : null}
                            </div>

                            {files.length === 0 ? (
                                <div className="flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-slate-400/10 bg-[#05060B]/80 p-6 text-center">
                                    <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#666F8D]">
                                        NO UPLOADS IN CURRENT SESSION
                                    </span>
                                    <p className="mt-1.5 text-xs text-[#9BA3BC]">
                                        Files uploaded above appear here with AST chunking status.
                                    </p>
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-400/10 overflow-hidden rounded-xl border border-slate-400/15 bg-[#05060B]/80">
                                    <AnimatePresence initial={false}>
                                        {files.map((file) => (
                                            <motion.div
                                                key={file.id}
                                                initial={{ opacity: 0, y: 8 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0 }}
                                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="truncate font-mono text-xs font-medium text-[#EEF1FA]">
                                                        {file.name}
                                                    </div>
                                                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#666F8D]">
                                                        <span>{formatSize(file.size)}</span>
                                                        {file.language ? (
                                                            <span className="text-[#22D3EE]">· {file.language}</span>
                                                        ) : null}
                                                        {file.error ? (
                                                            <span className="text-[#FFB4A9]">· {file.error}</span>
                                                        ) : null}
                                                    </div>
                                                </div>

                                                <MonoBadge
                                                    variant={
                                                        file.status === "success"
                                                            ? "emerald"
                                                            : file.status === "error"
                                                              ? "vermilion"
                                                              : "indigo"
                                                    }
                                                >
                                                    {file.status === "success"
                                                        ? "INDEXED"
                                                        : file.status === "error"
                                                          ? "ERROR"
                                                          : "UPLOADING"}
                                                </MonoBadge>
                                            </motion.div>
                                        ))}
                                    </AnimatePresence>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </DarkGradientBg>
    );
}
