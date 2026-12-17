'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import {
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
} from '@mui/material';
import {
    AlertCircle,
    ChevronDown,
    Code2,
    FolderGit2,
    FolderOpen,
    Loader2,
    RefreshCw,
    Search,
    Sparkles,
    Trash2,
    Upload,
} from 'lucide-react';
import { MonoBadge, SharpButton, SpectralDivider } from '../../components/ui';
import { FileTree, CodeViewer, ContextPanel } from '../../components/repo';
import type { FileNode, ChunkResult } from '../../components/repo';
import {
    CometCard,
    DarkGradientBg,
    GlyphMatrix,
    StatusBarPill,
} from '../../components/motion';
import { VectorCloud3D } from '../../components/three/VectorCloud3D';
import { apiClient, getErrorMessage, WorkspaceResponse } from '../../lib/api';
import {
    clearRecordedOpenFiles,
    isFileRecordedOpen,
    normalizeWorkspaceFilePath,
} from '../../lib/workspaceTabs';

interface Repository {
    id: number;
    name: string;
    description?: string;
    file_count: number;
    indexed_at?: string;
}

interface FileData {
    id: number;
    name: string;
    path: string;
    size: number;
    language?: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export default function RepositoryPage() {
    const router = useRouter();
    const [repositories, setRepositories] = useState<Repository[]>([]);
    const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);
    const [files, setFiles] = useState<FileNode[]>([]);
    const [selectedFile, setSelectedFile] = useState<FileNode | null>(null);
    const [fileContent, setFileContent] = useState<string>('');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [searchResults, setSearchResults] = useState<ChunkResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showRepoDropdown, setShowRepoDropdown] = useState(false);
    const [showActionsDropdown, setShowActionsDropdown] = useState(false);
    const [highlightLines, setHighlightLines] = useState<number[]>([]);
    const [notice, setNotice] = useState<string | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
    const [openingRepoId, setOpeningRepoId] = useState<number | null>(null);
    const [switchPrompt, setSwitchPrompt] = useState<{
        targetRepo: Repository;
        filePath?: string;
        runningWorkspace: WorkspaceResponse;
    } | null>(null);
    const [switchingWorkspace, setSwitchingWorkspace] = useState(false);

    const getToken = () => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('auth_token');
        }
        return null;
    };

    const fetchRepositories = useCallback(async () => {
        const token = getToken();
        if (!token) return;
        try {
            const response = await fetch(`${API_BASE}/repo`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (response.ok) {
                const data = await response.json();
                setRepositories(data.repositories || []);
            }
        } catch (err) {
            console.error('Failed to fetch repositories:', err);
        }
    }, []);

    const buildFileTree = (fileList: FileData[]): FileNode[] => {
        const root: FileNode[] = [];
        const pathMap = new Map<string, FileNode>();

        fileList.forEach((file) => {
            const parts = file.path.split('/');
            let currentPath = '';
            let currentLevel = root;

            parts.forEach((part, index) => {
                currentPath = currentPath ? `${currentPath}/${part}` : part;
                const isFile = index === parts.length - 1;

                let node = pathMap.get(currentPath);
                if (!node) {
                    node = {
                        name: part,
                        path: currentPath,
                        type: isFile ? 'file' : 'folder',
                        language: isFile ? file.language : undefined,
                        children: isFile ? undefined : [],
                    };
                    pathMap.set(currentPath, node);
                    currentLevel.push(node);
                }
                if (!isFile && node.children) {
                    currentLevel = node.children;
                }
            });
        });
        return root;
    };

    const fetchFiles = useCallback(async (repoId: number) => {
        const token = getToken();
        if (!token) return;
        try {
            const response = await fetch(`${API_BASE}/repo/${repoId}/files`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (response.ok) {
                const data = await response.json();
                const fileTree = buildFileTree(data.files || []);
                setFiles(fileTree);
            }
        } catch {
            setError('Failed to load repository files');
        }
    }, []);

    const handleFileSelect = async (file: FileNode) => {
        if (file.type !== 'file' || !selectedRepo) return;
        setSelectedFile(file);
        setHighlightLines([]);
        const token = getToken();
        if (!token) return;
        try {
            const response = await fetch(
                `${API_BASE}/repo/${selectedRepo.id}/file?file_path=${encodeURIComponent(file.path)}`,
                { headers: { Authorization: `Bearer ${token}` } }
            );
            if (response.ok) {
                const data = await response.json();
                setFileContent(data.content || '');
            }
        } catch {
            setError('Failed to load file');
        }
    };

    const handleSearch = async () => {
        if (!searchQuery.trim() || !selectedRepo) return;
        setIsSearching(true);
        const token = getToken();
        if (!token) return;
        try {
            const response = await fetch(
                `${API_BASE}/repo/${selectedRepo.id}/search`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({ query: searchQuery, top_k: 5 }),
                }
            );
            if (response.ok) {
                const data = await response.json();
                const allChunks: ChunkResult[] = data.chunks || [];
                const seen = new Map<string, ChunkResult>();
                for (const chunk of allChunks) {
                    const key = chunk.file_path || String(chunk.file_id);
                    const existing = seen.get(key);
                    if (!existing || chunk.relevance_score > existing.relevance_score) {
                        seen.set(key, chunk);
                    }
                }
                setSearchResults(Array.from(seen.values()));
            } else {
                setError('Search failed');
            }
        } catch {
            setError('Search failed');
        } finally {
            setIsSearching(false);
        }
    };

    const handleChunkClick = (chunk: ChunkResult) => {
        if (chunk.file_path) {
            const fileNode: FileNode = {
                name: chunk.file_name || 'Unknown',
                path: chunk.file_path,
                type: 'file',
            };
            void handleFileSelect(fileNode);
            if (chunk.start_line && chunk.end_line && chunk.end_line >= chunk.start_line) {
                const lines: number[] = [];
                for (let ln = chunk.start_line; ln <= Math.min(chunk.end_line, chunk.start_line + 120); ln++) {
                    lines.push(ln);
                }
                setHighlightLines(lines);
            }
        }
    };

    const buildWorkspaceRoute = (
        workspaceId: number,
        filePath?: string,
        alreadyOpen?: boolean
    ) => {
        const normalized = filePath ? normalizeWorkspaceFilePath(filePath) : '';
        if (!normalized) return `/workspace/${workspaceId}`;
        const params = new URLSearchParams({ file: normalized });
        if (alreadyOpen) {
            params.set('alreadyOpen', '1');
        }
        return `/workspace/${workspaceId}?${params.toString()}`;
    };

    const handleOpenWorkspace = async (repo: Repository, explicitFilePath?: string) => {
        if (openingRepoId === repo.id) return;
        setShowActionsDropdown(false);
        setError(null);
        setNotice(null);
        setOpeningRepoId(repo.id);

        const targetFile =
            explicitFilePath ??
            (selectedRepo?.id === repo.id ? selectedFile?.path : undefined);

        try {
            const { workspaces } = await apiClient.listWorkspaces(50, 0);
            const existing = workspaces.find(
                (w) =>
                    w.repo_id === repo.id &&
                    w.status !== 'destroyed' &&
                    w.status !== 'error'
            );

            if (existing) {
                if (existing.status === 'stopped') {
                    try {
                        await apiClient.startWorkspace(existing.id);
                        router.push(buildWorkspaceRoute(existing.id, targetFile, false));
                        return;
                    } catch (startErr) {
                        const startMsg = getErrorMessage(startErr, '');
                        if (!startMsg.toLowerCase().includes('no longer exists')) {
                            setError(startMsg || 'Failed to start existing workspace');
                            return;
                        }
                        try {
                            await apiClient.destroyWorkspace(existing.id);
                            clearRecordedOpenFiles(existing.id);
                        } catch {
                            setError(startMsg || 'Failed to start existing workspace');
                            return;
                        }
                    }
                } else {
                    const alreadyOpen = Boolean(
                        targetFile &&
                            existing.status === 'running' &&
                            isFileRecordedOpen(existing.id, targetFile)
                    );
                    if (alreadyOpen && targetFile) {
                        setNotice(
                            `File "${normalizeWorkspaceFilePath(targetFile)}" is already open in workspace "${existing.name}". Redirecting...`
                        );
                    }
                    router.push(buildWorkspaceRoute(existing.id, targetFile, alreadyOpen));
                    return;
                }
            }

            const activeOther = workspaces.find(
                (w) =>
                    w.repo_id !== repo.id &&
                    ['running', 'creating', 'starting'].includes(w.status)
            );

            try {
                const created = await apiClient.createWorkspace({ repo_id: repo.id });
                router.push(buildWorkspaceRoute(created.id, targetFile, false));
            } catch (createErr) {
                const createMsg = getErrorMessage(createErr, 'Failed to create workspace');
                if (createMsg.toLowerCase().includes('limit reached') && activeOther) {
                    setSwitchPrompt({
                        targetRepo: repo,
                        filePath: targetFile,
                        runningWorkspace: activeOther,
                    });
                } else {
                    setError(createMsg);
                }
            }
        } catch (err) {
            setError(getErrorMessage(err, 'Failed to open workspace'));
        } finally {
            setOpeningRepoId(null);
        }
    };

    const handleConfirmStopAndSwitch = async () => {
        if (!switchPrompt || switchingWorkspace) return;
        const { targetRepo, filePath, runningWorkspace } = switchPrompt;
        setSwitchingWorkspace(true);
        setError(null);
        try {
            await apiClient.stopWorkspace(runningWorkspace.id);
            clearRecordedOpenFiles(runningWorkspace.id);
            const created = await apiClient.createWorkspace({ repo_id: targetRepo.id });
            setSwitchPrompt(null);
            router.push(buildWorkspaceRoute(created.id, filePath, false));
        } catch (err) {
            setSwitchPrompt(null);
            setError(getErrorMessage(err, 'Failed to switch workspace'));
        } finally {
            setSwitchingWorkspace(false);
        }
    };

    const handleReindexRepo = async (repo: Repository) => {
        const token = getToken();
        if (!token) return;
        setShowActionsDropdown(false);
        try {
            const res = await fetch(`${API_BASE}/repo/${repo.id}/reindex`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
                setError(null);
                setNotice(`Re-indexing started for "${repo.name}". RAG vectors will update shortly.`);
            } else {
                setError('Failed to start re-indexing');
            }
        } catch {
            setError('Failed to start re-indexing');
        }
    };

    const handleDeleteRepo = async (repo: Repository) => {
        const token = getToken();
        if (!token) return;
        setShowActionsDropdown(false);
        setConfirmDeleteId(null);
        try {
            const res = await fetch(`${API_BASE}/repo/${repo.id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok || res.status === 204) {
                setRepositories((prev) => prev.filter((r) => r.id !== repo.id));
                if (selectedRepo?.id === repo.id) {
                    setSelectedRepo(null);
                    setFiles([]);
                    setSelectedFile(null);
                    setFileContent('');
                    setSearchResults([]);
                    setHighlightLines([]);
                }
                setNotice(`Deleted repository "${repo.name}".`);
            } else {
                setError('Failed to delete repository');
            }
        } catch {
            setError('Failed to delete repository');
        }
    };

    const selectRepository = (repo: Repository) => {
        setSelectedRepo(repo);
        setShowRepoDropdown(false);
        setHighlightLines([]);
    };

    useEffect(() => {
        void fetchRepositories();
    }, [fetchRepositories]);

    useEffect(() => {
        if (selectedRepo) {
            void fetchFiles(selectedRepo.id);
            setSelectedFile(null);
            setFileContent('');
            setSearchResults([]);
        }
    }, [selectedRepo, fetchFiles]);

    const totalFilesCount = repositories.reduce((sum, r) => sum + (r.file_count || 0), 0);

    const kpis = [
        {
            label: 'INDEXED REPOSITORIES',
            value: repositories.length,
            badge: 'AST + VECTOR',
            accent: 'emerald' as const,
            bars: [32, 54, 46, 78, 66, 92, 74, 88],
        },
        {
            label: 'TOTAL TRACKED FILES',
            value: totalFilesCount,
            badge: 'EMBEDDED',
            accent: 'indigo' as const,
            bars: [44, 62, 74, 58, 86, 72, 94, 82],
        },
        {
            label: 'ACTIVE REPO FILES',
            value: selectedRepo ? selectedRepo.file_count : 0,
            badge: selectedRepo ? 'SELECTED' : 'IDLE',
            accent: 'cyan' as const,
            bars: [28, 40, 62, 48, 70, 84, 76, 90],
        },
        {
            label: 'SEMANTIC HITS',
            value: searchResults.length,
            badge: isSearching ? 'QUERYING' : 'READY',
            accent: 'emerald' as const,
            bars: [38, 68, 52, 82, 64, 96, 70, 88],
        },
    ];

    return (
        <DarkGradientBg className="min-h-[calc(100vh-3.5rem)] text-[#F5F5F5]">
            <div className="mx-auto max-w-7xl px-6 pt-7 pb-12">
                {/* Header & Actions */}
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <div>
                        <StatusBarPill
                            label="REPOSITORY INDEX"
                            detail="PGVECTOR RAG BROWSER"
                            status={isSearching ? 'busy' : 'online'}
                        />
                        <h1 className="mt-3 font-display text-3xl font-normal tracking-[-0.02em] text-[#F5F5F5] lg:text-4xl">
                            Indexed Repositories &amp; Code Explorer
                        </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <SharpButton href="/upload" variant="secondary" size="md" radius="cta">
                            <Upload className="h-3.5 w-3.5" />
                            + Upload / Import
                        </SharpButton>
                        <SharpButton href="/chat" variant="primary" size="md" radius="cta">
                            Ask RAG Assistant -&gt;
                        </SharpButton>
                    </div>
                </div>

                {/* Telemetry KPI Cards */}
                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {kpis.map((item) => (
                        <div
                            key={item.label}
                            className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0B0B0B] p-5"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]/45">
                                    {item.label}
                                </span>
                                <MonoBadge variant={item.accent === 'indigo' ? 'indigo' : 'emerald'}>
                                    {item.badge}
                                </MonoBadge>
                            </div>
                            <div className="mt-3 flex items-end justify-between gap-3">
                                <span className="font-display text-3xl font-normal tracking-tight text-[#F5F5F5]">
                                    {item.value.toLocaleString()}
                                </span>
                                <GlyphMatrix bars={item.bars} accent={item.accent} />
                            </div>
                        </div>
                    ))}
                </div>

                <SpectralDivider className="my-7" />

                {/* 01 // Repository Fleet Grid using CometCard */}
                <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                        01 // INDEXED WORKSPACE REPOSITORIES ({repositories.length})
                    </span>
                    <Link
                        href="/upload"
                        className="font-mono text-[11px] text-[#C2EAE0] transition-colors hover:text-[#F5F5F5]"
                    >
                        + Index new repo -&gt;
                    </Link>
                </div>

                {repositories.length === 0 ? (
                    <div className="mb-8 flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0B0B] p-10 text-center">
                        <FolderGit2 className="mb-3 h-8 w-8 text-[#C2EAE0]" />
                        <h2 className="font-display text-lg font-medium text-[#F5F5F5]">
                            No repositories indexed yet
                        </h2>
                        <p className="mt-1 max-w-md text-sm text-[#F5F5F5]/60">
                            Upload local source files or import a GitHub repository to enable AST browsing and semantic chunk search.
                        </p>
                        <SharpButton href="/upload" variant="primary" size="md" radius="cta" className="mt-5">
                            Import Repository -&gt;
                        </SharpButton>
                    </div>
                ) : (
                    <div className="mb-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {repositories.map((repo, idx) => {
                            const isActive = selectedRepo?.id === repo.id;
                            const confirmingDelete = confirmDeleteId === repo.id;
                            return (
                                <motion.div
                                    key={repo.id}
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.3, delay: idx * 0.04 }}
                                >
                                    <CometCard
                                        spotlightColor={
                                            isActive
                                                ? 'rgba(194, 234, 224, 0.16)'
                                                : 'rgba(255, 255, 255, 0.07)'
                                        }
                                        className={`h-full ${
                                            isActive ? 'border-[#C2EAE0]/50' : ''
                                        }`}
                                    >
                                        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141414] px-4 py-3">
                                            <MonoBadge variant="emerald">
                                                RAG READY · {repo.file_count} FILES
                                            </MonoBadge>
                                            <span className="font-mono text-[10px] text-[#F5F5F5]/50">
                                                ID #{repo.id}
                                            </span>
                                        </div>

                                        <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                                            <div>
                                                <h3 className="truncate font-display text-lg font-normal tracking-tight text-[#F5F5F5]">
                                                    {repo.name}
                                                </h3>
                                                <p className="mt-1 line-clamp-2 font-sans text-xs text-[#F5F5F5]/60">
                                                    {repo.description || 'AST-chunked repository stored in pgvector index.'}
                                                </p>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
                                                <button
                                                    type="button"
                                                    onClick={() => selectRepository(repo)}
                                                    className={`h-8 rounded-lg border px-2.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                                                        isActive
                                                            ? 'border-[#C2EAE0] bg-[#C2EAE0]/10 text-[#C2EAE0]'
                                                            : 'border-white/[0.12] bg-transparent text-[#F5F5F5]/65 hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]'
                                                    }`}
                                                >
                                                    {isActive ? 'Browsing' : 'Browse'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleReindexRepo(repo)}
                                                    className="h-8 rounded-lg border border-white/[0.12] bg-transparent px-2.5 font-mono text-[11px] uppercase tracking-wider text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                                                >
                                                    Re-index
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={openingRepoId === repo.id}
                                                    onClick={() => void handleOpenWorkspace(repo)}
                                                    className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#C2EAE0] px-2.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#090802] transition-colors hover:bg-[#D4F2EA] disabled:cursor-wait disabled:opacity-70"
                                                >
                                                    {openingRepoId === repo.id ? (
                                                        <>
                                                            <Loader2 className="h-3 w-3 animate-spin" />
                                                            <span>Opening...</span>
                                                        </>
                                                    ) : (
                                                        <span>Open Workspace -&gt;</span>
                                                    )}
                                                </button>
                                                {confirmingDelete ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleDeleteRepo(repo)}
                                                        className="h-8 rounded-lg border border-[#FF4D55] bg-[#FF4D55] px-2 font-mono text-[10px] font-bold uppercase text-[#FFFFFF]"
                                                    >
                                                        Confirm
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteId(repo.id)}
                                                        title="Delete repository"
                                                        aria-label={`Delete ${repo.name}`}
                                                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.12] text-[#F5F5F5]/45 transition-colors hover:border-[#FF4D55] hover:text-[#FF4D55]"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </CometCard>
                                </motion.div>
                            );
                        })}
                    </div>
                )}

                {/* 02 // Split Semantic Vector Search & Source Explorer */}
                <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0B0B] text-[#F5F5F5]">
                    {/* Query & Repository Toolbar */}
                    <div className="flex flex-col justify-between gap-3 border-b border-white/[0.08] bg-[#141414] px-4 py-3 sm:flex-row sm:items-center">
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setShowRepoDropdown(!showRepoDropdown)}
                                    className="flex h-9 min-w-[200px] items-center justify-between gap-2 rounded-lg border border-white/[0.12] bg-[#090802] px-3 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60"
                                >
                                    <span className="flex items-center gap-2 truncate">
                                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#C2EAE0]" />
                                        <span className="truncate">
                                            {selectedRepo ? `Repo: ${selectedRepo.name}` : 'Select Repository'}
                                        </span>
                                    </span>
                                    <ChevronDown
                                        className={`h-3.5 w-3.5 shrink-0 text-[#F5F5F5]/60 transition-transform ${
                                            showRepoDropdown ? 'rotate-180' : ''
                                        }`}
                                    />
                                </button>

                                {showRepoDropdown ? (
                                    <div className="absolute top-full left-0 z-50 mt-1 w-72 overflow-hidden rounded-xl border border-white/[0.12] bg-[#141414] shadow-2xl">
                                        <div className="border-b border-white/[0.08] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/45">
                                            Repositories
                                        </div>
                                        <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]" data-lenis-prevent>
                                            {repositories.length === 0 ? (
                                                <div className="px-3 py-3 font-mono text-xs text-[#F5F5F5]/45">
                                                    No repositories found
                                                </div>
                                            ) : (
                                                repositories.map((repo) => (
                                                    <button
                                                        key={repo.id}
                                                        type="button"
                                                        onClick={() => selectRepository(repo)}
                                                        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left font-mono text-xs transition-colors hover:bg-[#1E1E1E] ${
                                                            selectedRepo?.id === repo.id
                                                                ? 'border-l-2 border-l-[#C2EAE0] bg-[#1A1A1A] text-[#F5F5F5]'
                                                                : 'text-[#F5F5F5]/60'
                                                        }`}
                                                    >
                                                        <span className="truncate">{repo.name}</span>
                                                        <span className="shrink-0 text-[10px] text-[#2CE890]">
                                                            {repo.file_count} files
                                                        </span>
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                ) : null}
                            </div>

                            {selectedRepo ? (
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setShowActionsDropdown(!showActionsDropdown)}
                                        className="flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#090802] px-3 font-mono text-xs text-[#F5F5F5]/70 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                                    >
                                        <span>Actions</span>
                                        <ChevronDown
                                            className={`h-3.5 w-3.5 transition-transform ${
                                                showActionsDropdown ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>

                                    {showActionsDropdown ? (
                                        <div className="absolute top-full left-0 z-50 mt-1 w-52 overflow-hidden rounded-xl border border-white/[0.12] bg-[#141414] py-1 shadow-2xl">
                                            <button
                                                type="button"
                                                disabled={openingRepoId === selectedRepo.id}
                                                onClick={() =>
                                                    void handleOpenWorkspace(
                                                        selectedRepo,
                                                        selectedFile?.path
                                                    )
                                                }
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#C2EAE0] transition-colors hover:bg-[#1E1E1E] disabled:opacity-60"
                                            >
                                                {openingRepoId === selectedRepo.id ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    <Sparkles className="h-3.5 w-3.5" />
                                                )}
                                                {openingRepoId === selectedRepo.id
                                                    ? 'Opening Workspace...'
                                                    : 'Open Workspace'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleReindexRepo(selectedRepo)}
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#F5F5F5]/65 transition-colors hover:bg-[#1E1E1E] hover:text-[#F5F5F5]"
                                            >
                                                <RefreshCw className="h-3.5 w-3.5" />
                                                Re-index for RAG
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setShowActionsDropdown(false);
                                                    window.location.href = '/upload';
                                                }}
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#F5F5F5]/65 transition-colors hover:bg-[#1E1E1E] hover:text-[#F5F5F5]"
                                            >
                                                <Upload className="h-3.5 w-3.5" />
                                                Upload Files
                                            </button>
                                            <div className="my-1 border-t border-white/[0.08]" />
                                            <button
                                                type="button"
                                                onClick={() => void handleDeleteRepo(selectedRepo)}
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#FF4D55] transition-colors hover:bg-[#FF4D55]/15"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                Delete Repository
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        {selectedRepo ? (
                            <div className="flex flex-1 items-center gap-2 sm:max-w-xl">
                                <div className="relative flex flex-1 items-center">
                                    <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#F5F5F5]/40" />
                                    <input
                                        type="text"
                                        placeholder="Query pgvector semantic chunks (e.g. jwt token verification)..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
                                        className="h-9 w-full rounded-lg border border-white/[0.12] bg-[#090802] pl-8 pr-3 font-mono text-xs text-[#F5F5F5] placeholder:text-[#F5F5F5]/35 focus:border-[#C2EAE0] focus:outline-none"
                                    />
                                </div>
                                <SharpButton
                                    variant="primary"
                                    size="sm"
                                    radius="cta"
                                    onClick={() => void handleSearch()}
                                    disabled={isSearching}
                                    className="h-9 px-4"
                                >
                                    {isSearching ? 'Searching...' : 'Search Chunks'}
                                </SharpButton>
                            </div>
                        ) : null}
                    </div>

                    {/* Split Content Panes + 3D Vector Constellation Sidebar */}
                    {selectedRepo ? (
                        <div className="grid min-h-[540px] grid-cols-1 divide-y divide-white/[0.08] lg:h-[66vh] lg:grid-cols-[250px_minmax(0,1fr)_320px] lg:divide-x lg:divide-y-0">
                            <div className="flex min-h-0 flex-col overflow-hidden bg-[#0E0E0F]" data-lenis-prevent>
                                <div className="border-b border-white/[0.08] p-3">
                                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#F5F5F5]/55">
                                        <span>VECTOR INDEX</span>
                                        <span className="text-[#2CE890]">{selectedRepo.file_count} files</span>
                                    </div>
                                    <VectorCloud3D
                                        pulse={isSearching}
                                        className="mt-2 h-24 w-full rounded-lg border border-white/[0.08] bg-[#090802]"
                                    />
                                </div>
                                <div className="min-h-0 flex-1 overflow-hidden">
                                    <FileTree
                                        files={files}
                                        onFileSelect={handleFileSelect}
                                        selectedPath={selectedFile?.path}
                                    />
                                </div>
                            </div>

                            <div className="flex min-h-0 flex-col bg-[#090802] p-3" data-lenis-prevent>
                                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                                    <span className="truncate font-mono text-[11px] text-[#F5F5F5]/55">
                                        {selectedFile
                                            ? `SOURCE // ${selectedFile.path}`
                                            : 'SELECT A FILE FROM TREE OR HIT'}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={openingRepoId === selectedRepo.id}
                                        onClick={() =>
                                            void handleOpenWorkspace(
                                                selectedRepo,
                                                selectedFile?.path
                                            )
                                        }
                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#C2EAE0] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-[#090802] transition-colors hover:bg-[#D4F2EA] disabled:cursor-wait disabled:opacity-70"
                                    >
                                        {openingRepoId === selectedRepo.id ? (
                                            <>
                                                <Loader2 className="h-3 w-3 animate-spin" />
                                                <span>Opening...</span>
                                            </>
                                        ) : (
                                            <span>Open in Workspace IDE -&gt;</span>
                                        )}
                                    </button>
                                </div>

                                <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-white/[0.08]">
                                    {selectedFile ? (
                                        <CodeViewer
                                            code={fileContent}
                                            language={selectedFile.language}
                                            fileName={selectedFile.name}
                                            filePath={selectedFile.path}
                                            highlightLines={highlightLines}
                                        />
                                    ) : (
                                        <div className="flex h-full flex-col items-center justify-center bg-[#090802] p-8 text-center">
                                            <Code2 className="mb-3 h-10 w-10 text-[#F5F5F5]/20" />
                                            <p className="font-mono text-xs text-[#F5F5F5]/55">
                                                Select a source file on the left or click a semantic chunk hit on the right.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="min-h-0 overflow-hidden" data-lenis-prevent>
                                <ContextPanel
                                    chunks={searchResults}
                                    query={searchQuery || undefined}
                                    isLoading={isSearching}
                                    onChunkClick={handleChunkClick}
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="flex min-h-[320px] flex-col items-center justify-center bg-[#0B0B0B] p-8 text-center">
                            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.12] bg-[#141414] text-[#C2EAE0]">
                                <FolderGit2 className="h-6 w-6" />
                            </div>
                            <h3 className="font-display text-xl font-normal text-[#F5F5F5]">
                                No Repository Selected
                            </h3>
                            <p className="mt-1 font-sans text-sm text-[#F5F5F5]/60">
                                Choose Browse on a repository card above or pick one from the dropdown to inspect files.
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {notice ? (
                <div className="fixed right-4 bottom-20 z-50 flex items-center gap-3 rounded-xl border border-[#2CE890]/50 bg-[#0B0B0B] px-4 py-3 font-mono text-xs text-[#2CE890] shadow-2xl">
                    <span>{notice}</span>
                    <button
                        type="button"
                        onClick={() => setNotice(null)}
                        className="text-[#F5F5F5]/60 hover:text-[#F5F5F5]"
                    >
                        ×
                    </button>
                </div>
            ) : null}

            {error ? (
                <div className="fixed right-4 bottom-20 z-50 flex max-w-md items-center gap-3 rounded-xl border border-[#FF4D55]/60 bg-[#1C1011] px-4 py-3 font-mono text-xs text-[#FF8C91] shadow-2xl">
                    <span className="min-w-0 flex-1">{error}</span>
                    <Link
                        href="/workspace"
                        className="shrink-0 rounded-md border border-white/[0.12] bg-[#141414] px-2 py-1 text-[10px] text-[#C2EAE0] transition-colors hover:text-[#F5F5F5]"
                    >
                        Workspaces -&gt;
                    </Link>
                    <button
                        type="button"
                        onClick={() => setError(null)}
                        className="shrink-0 text-[#FF8C91] hover:text-[#F5F5F5]"
                    >
                        ×
                    </button>
                </div>
            ) : null}

            <Dialog
                open={Boolean(switchPrompt)}
                onClose={() => {
                    if (!switchingWorkspace) setSwitchPrompt(null);
                }}
                maxWidth="xs"
                fullWidth
                slotProps={{
                    paper: {
                        sx: {
                            bgcolor: '#141414',
                            color: '#F5F5F5',
                            border: '1px solid rgba(255, 255, 255, 0.12)',
                            borderTop: '2px solid #C2EAE0',
                            borderRadius: '12px',
                            backgroundImage: 'none',
                        },
                    },
                }}
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C2EAE0]">
                        <AlertCircle className="h-3.5 w-3.5" />
                        ACTIVE SANDBOX LIMIT REACHED
                    </div>
                    <span className="font-display text-lg font-normal text-[#F5F5F5]">
                        Switch Running Workspace?
                    </span>
                </DialogTitle>
                <DialogContent>
                    <p className="text-sm text-[#F5F5F5]/65">
                        Workspace{' '}
                        <strong className="text-[#F5F5F5]">
                            {switchPrompt?.runningWorkspace.name}
                        </strong>{' '}
                        is currently running (concurrent limit: 1). Stop it to launch{' '}
                        <strong className="text-[#F5F5F5]">
                            {switchPrompt?.targetRepo.name}
                        </strong>
                        , or open the running workspace directly.
                    </p>
                </DialogContent>
                <DialogActions
                    sx={{
                        px: 3,
                        pb: 2.5,
                        pt: 1.5,
                        gap: 1,
                        flexWrap: 'wrap',
                        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                    }}
                >
                    <button
                        type="button"
                        disabled={switchingWorkspace}
                        onClick={() => setSwitchPrompt(null)}
                        className="rounded-lg border border-white/[0.12] bg-[#0B0B0B] px-3 py-1.5 font-mono text-xs text-[#F5F5F5]/70 transition-colors hover:text-[#F5F5F5] disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={switchingWorkspace}
                        onClick={() => {
                            if (!switchPrompt) return;
                            const id = switchPrompt.runningWorkspace.id;
                            setSwitchPrompt(null);
                            router.push(`/workspace/${id}`);
                        }}
                        className="rounded-lg border border-[#C2EAE0]/40 bg-[#0B0B0B] px-3 py-1.5 font-mono text-xs text-[#C2EAE0] transition-colors hover:border-[#C2EAE0] disabled:opacity-50"
                    >
                        Open {switchPrompt?.runningWorkspace.name}
                    </button>
                    <button
                        type="button"
                        disabled={switchingWorkspace}
                        onClick={() => void handleConfirmStopAndSwitch()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#C2EAE0] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#090802] transition-colors hover:bg-[#D4F2EA] disabled:opacity-60"
                    >
                        {switchingWorkspace ? (
                            <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Switching...</span>
                            </>
                        ) : (
                            <span>Stop &amp; Open {switchPrompt?.targetRepo.name}</span>
                        )}
                    </button>
                </DialogActions>
            </Dialog>
        </DarkGradientBg>
    );
}
