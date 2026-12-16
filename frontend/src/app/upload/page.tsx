"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FolderGit2, Github, Loader2, Upload as UploadIcon } from "lucide-react";
import { GridRailContainer, MonoBadge, SharpButton, SpectralDivider } from "@/components/ui";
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

    return (
        <div className="min-h-[calc(100vh-3.5rem)] bg-[#07080D] text-[#EEF1FA]">
            {/* Upper Obsidian Header */}
            <GridRailContainer surface="obsidian" innerClassName="px-6 py-8">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#93C5FD]">
                            RAG INGESTION // REPOSITORY PIPELINE
                        </div>
                        <h1 className="mt-2 font-display text-3xl font-light tracking-tight text-[#EEF1FA] lg:text-4xl">
                            Upload Files &amp; GitHub Import
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm text-[#9BA3BC]">
                            Upload source files or clone public Git repositories into AST-chunked pgvector context.
                        </p>
                    </div>
                    <SharpButton href="/repository" variant="secondary" size="md" radius="ctrl">
                        Explore Repositories -&gt;
                    </SharpButton>
                </div>
            </GridRailContainer>

            <SpectralDivider />

            {/* Dual-Column Hairline Split Pipeline */}
            <GridRailContainer surface="band" innerClassName="px-6 py-10">
                <div className="grid grid-cols-1 divide-y divide-[#323663] border border-[#323663] bg-[#0E1019] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                    {/* Left Rail (5 cols): Repository Target & Direct File Drop */}
                    <div className="flex flex-col divide-y divide-[#1F2233] lg:col-span-5">
                        {/* Target Repository Selector & Creator */}
                        <div className="p-6">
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
                                className="mb-5 h-10 w-full rounded-[2px] border border-[#323663] bg-[#090B12] px-3 font-mono text-xs text-[#EEF1FA] focus:border-[#6366F1] focus:outline-none"
                            >
                                <option value="">Standalone (No Repository)</option>
                                {repositories.map((repo) => (
                                    <option key={repo.id} value={repo.id}>
                                        {repo.name}
                                    </option>
                                ))}
                            </select>

                            <div className="border-t border-[#1F2233] pt-4">
                                <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[#666F8D]">
                                    OR CREATE NEW REPOSITORY
                                </div>
                                <div className="space-y-2.5">
                                    <input
                                        type="text"
                                        placeholder="Repository name"
                                        value={newRepoName}
                                        onChange={(event) => setNewRepoName(event.target.value)}
                                        className="h-9 w-full rounded-[2px] border border-[#323663] bg-[#090B12] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Description (optional)"
                                        value={newRepoDesc}
                                        onChange={(event) => setNewRepoDesc(event.target.value)}
                                        className="h-9 w-full rounded-[2px] border border-[#323663] bg-[#090B12] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                    />
                                    <SharpButton
                                        variant="primary"
                                        size="md"
                                        radius="ctrl"
                                        onClick={() => void createRepository()}
                                        disabled={!newRepoName.trim()}
                                        className="w-full"
                                    >
                                        Create Repository
                                    </SharpButton>
                                </div>
                            </div>
                        </div>

                        {/* Drag and Drop File Uploader */}
                        <div className="flex-1 p-6">
                            <h2 className="mb-4 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EEF1FA]">
                                <UploadIcon className="h-4 w-4 text-[#93C5FD]" />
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
                                className={`cursor-pointer border border-dashed p-8 text-center transition-colors ${
                                    isDragging
                                        ? "border-[#6366F1] bg-[#181C32]"
                                        : "border-[#323663] bg-[#090B12] hover:border-[#6366F1] hover:bg-[#141538]/40"
                                }`}
                            >
                                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center border border-[#323663] bg-[#0E1019]">
                                    <UploadIcon
                                        className={`h-5 w-5 ${
                                            isDragging ? "text-[#34D399]" : "text-[#93C5FD]"
                                        }`}
                                    />
                                </div>
                                <p className="font-display text-sm font-medium text-[#EEF1FA]">
                                    {isDragging ? "Release to upload files" : "Drag and drop files here"}
                                </p>
                                <p className="mt-1 font-mono text-xs text-[#9BA3BC]">
                                    or <span className="text-[#34D399]">click to browse</span>
                                </p>
                                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                                    {["PY", "TS", "JS", "GO", "RUST", "PDF", "MD"].map((tag) => (
                                        <span
                                            key={tag}
                                            className="border border-[#1F2233] bg-[#0E1019] px-1.5 py-0.5 font-mono text-[10px] text-[#666F8D]"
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

                    {/* Right Rail (7 cols): GitHub Repository Importer + Upload Ledger */}
                    <div className="flex flex-col divide-y divide-[#1F2233] lg:col-span-7">
                        {/* GitHub URL Import Panel */}
                        <div className="p-6">
                            <div className="mb-4 flex items-center justify-between gap-2">
                                <h2 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EEF1FA]">
                                    <Github className="h-4 w-4 text-[#34D399]" />
                                    GitHub URL Importer
                                </h2>
                                <MonoBadge variant="emerald">AST CLONE + INDEX</MonoBadge>
                            </div>

                            <p className="mb-4 text-xs text-[#9BA3BC]">
                                Enter a public GitHub HTTPS URL to clone, chunk source definitions, and generate embeddings.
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
                                    className="h-10 flex-1 rounded-[2px] border border-[#323663] bg-[#090B12] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                />
                                <SharpButton
                                    variant="primary"
                                    size="md"
                                    radius="ctrl"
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

                            {importProgress ? (
                                <div className="mt-4 border border-[#323663] bg-[#090B12] p-4">
                                    <div className="mb-2 flex items-center justify-between font-mono text-xs">
                                        <span className="truncate text-[#EEF1FA]">
                                            {importProgress.message || "Indexing repository..."}
                                        </span>
                                        <span className="shrink-0 font-bold text-[#34D399]">
                                            {importProgress.percent}%
                                        </span>
                                    </div>
                                    <div className="h-2 w-full bg-[#181C32]">
                                        <div
                                            className="h-full bg-[#34D399] transition-all duration-300"
                                            style={{ width: `${Math.min(100, Math.max(0, importProgress.percent))}%` }}
                                        />
                                    </div>
                                </div>
                            ) : null}

                            {importStatus ? (
                                <div
                                    className={`mt-4 flex items-center justify-between gap-3 border px-4 py-3 font-mono text-xs ${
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

                        {/* Uploaded Files Queue / Ledger */}
                        <div className="flex-1 p-6">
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
                                <div className="flex min-h-[220px] flex-col items-center justify-center border border-[#1F2233] bg-[#090B12] p-6 text-center">
                                    <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#666F8D]">
                                        NO UPLOADS IN CURRENT SESSION
                                    </span>
                                    <p className="mt-1.5 text-xs text-[#9BA3BC]">
                                        Files uploaded above appear here with AST chunking status.
                                    </p>
                                </div>
                            ) : (
                                <div className="divide-y divide-[#1F2233] border border-[#1F2233] bg-[#090B12]">
                                    {files.map((file) => (
                                        <div
                                            key={file.id}
                                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate font-mono text-xs font-medium text-[#EEF1FA]">
                                                    {file.name}
                                                </div>
                                                <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#666F8D]">
                                                    <span>{formatSize(file.size)}</span>
                                                    {file.language ? (
                                                        <span className="text-[#93C5FD]">· {file.language}</span>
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
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </GridRailContainer>
        </div>
    );
}
