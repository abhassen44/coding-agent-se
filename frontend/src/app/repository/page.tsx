'use client';

import Link from 'next/link';
import React, { useState, useEffect, useCallback } from 'react';
import {
    ChevronDown,
    Code2,
    FolderGit2,
    FolderOpen,
    RefreshCw,
    Search,
    Sparkles,
    Trash2,
    Upload,
} from 'lucide-react';
import {
    GridRailContainer,
    MetricStrip,
    MonoBadge,
    SharpButton,
    SpectralDivider,
} from '../../components/ui';
import { FileTree, CodeViewer, ContextPanel } from '../../components/repo';
import type { FileNode, ChunkResult } from '../../components/repo';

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
                // Deduplicate: keep only the highest-scored chunk per file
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

    const handleOpenWorkspace = async (repo: Repository) => {
        const token = getToken();
        if (!token) return;
        setShowActionsDropdown(false);
        try {
            const res = await fetch(`${API_BASE}/workspace/create`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ repo_id: repo.id }),
            });
            if (res.ok) {
                const data = await res.json();
                window.location.href = `/workspace/${data.id}`;
            } else {
                const err = await res.json().catch(() => ({}));
                setError(err.detail || 'Failed to create workspace');
            }
        } catch {
            setError('Failed to create workspace');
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
        fetchRepositories();
    }, [fetchRepositories]);

    useEffect(() => {
        if (selectedRepo) {
            fetchFiles(selectedRepo.id);
            setSelectedFile(null);
            setFileContent('');
            setSearchResults([]);
        }
    }, [selectedRepo, fetchFiles]);

    const totalFilesCount = repositories.reduce((sum, r) => sum + (r.file_count || 0), 0);

    return (
        <div className="min-h-[calc(100vh-3.5rem)] bg-[#07080D] text-[#EEF1FA]">
            {/* Top Obsidian Repository Command Header */}
            <GridRailContainer surface="obsidian" innerClassName="px-6 pt-7 pb-6">
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <div>
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#93C5FD]">
                            REPOSITORY INDEX // PGVECTOR RAG BROWSER
                        </div>
                        <h1 className="mt-2 font-display text-3xl font-light tracking-tight text-[#EEF1FA] lg:text-4xl">
                            Indexed Repositories &amp; Code Explorer
                        </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <SharpButton href="/upload" variant="secondary" size="md" radius="ctrl">
                            <Upload className="h-3.5 w-3.5" />
                            + Upload / Import
                        </SharpButton>
                        <SharpButton href="/chat" variant="primary" size="md" radius="ctrl">
                            Ask RAG Assistant -&gt;
                        </SharpButton>
                    </div>
                </div>

                <MetricStrip
                    className="mt-6"
                    items={[
                        {
                            label: 'INDEXED REPOSITORIES',
                            value: repositories.length,
                            badge: 'AST + VECTOR',
                            badgeVariant: 'emerald',
                        },
                        {
                            label: 'TOTAL TRACKED FILES',
                            value: totalFilesCount,
                            badge: 'EMBEDDED',
                            badgeVariant: 'indigo',
                        },
                        {
                            label: 'ACTIVE REPO FILES',
                            value: selectedRepo ? selectedRepo.file_count : 0,
                            badge: selectedRepo ? 'SELECTED' : 'IDLE',
                            badgeVariant: selectedRepo ? 'emerald' : 'periwinkle',
                        },
                        {
                            label: 'SEMANTIC HITS',
                            value: searchResults.length,
                            badge: isSearching ? 'QUERYING' : 'READY',
                            badgeVariant: 'emerald',
                        },
                    ]}
                />
            </GridRailContainer>

            <SpectralDivider />

            {/* Lower Midnight Indigo Repository Grid & Split Explorer */}
            <GridRailContainer surface="band" innerClassName="px-6 py-8">
                {/* 01 // Repository Cards Grid */}
                <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                        01 // INDEXED WORKSPACE REPOSITORIES ({repositories.length})
                    </span>
                    <Link
                        href="/upload"
                        className="font-mono text-[11px] text-[#93C5FD] transition-colors hover:text-[#34D399]"
                    >
                        + Index new repo -&gt;
                    </Link>
                </div>

                {repositories.length === 0 ? (
                    <div className="mb-8 flex flex-col items-center justify-center border border-[#2E2F5E] bg-[#0E1019] p-10 text-center">
                        <FolderGit2 className="mb-3 h-8 w-8 text-[#93C5FD]" />
                        <h2 className="font-display text-lg font-medium text-[#EEF1FA]">
                            No repositories indexed yet
                        </h2>
                        <p className="mt-1 max-w-md text-sm text-[#9BA3BC]">
                            Upload local source files or import a GitHub repository to enable AST browsing and semantic chunk search.
                        </p>
                        <SharpButton href="/upload" variant="primary" size="md" radius="ctrl" className="mt-5">
                            Import Repository -&gt;
                        </SharpButton>
                    </div>
                ) : (
                    <div className="mb-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {repositories.map((repo) => {
                            const isActive = selectedRepo?.id === repo.id;
                            const confirmingDelete = confirmDeleteId === repo.id;
                            return (
                                <article
                                    key={repo.id}
                                    className={`flex flex-col border bg-[#0E1019] transition-colors ${
                                        isActive
                                            ? 'border-[#6366F1]'
                                            : 'border-[#2E2F5E] hover:border-[#6366F1]/70'
                                    }`}
                                >
                                    <div className="flex items-center justify-between border-b border-[#2E2F5E] bg-[#1F2233]/60 px-4 py-3">
                                        <MonoBadge variant="emerald">
                                            RAG READY · {repo.file_count} FILES
                                        </MonoBadge>
                                        <span className="font-mono text-[10px] text-[#9BA3BC]">
                                            ID #{repo.id}
                                        </span>
                                    </div>

                                    <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                                        <div>
                                            <h3 className="truncate font-display text-lg font-medium tracking-tight text-[#EEF1FA]">
                                                {repo.name}
                                            </h3>
                                            <p className="mt-1 line-clamp-2 font-sans text-xs text-[#9BA3BC]">
                                                {repo.description || 'AST-chunked repository stored in pgvector index.'}
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 border-t border-[#1F2233] pt-3">
                                            <button
                                                type="button"
                                                onClick={() => selectRepository(repo)}
                                                className={`h-8 border px-2.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                                                    isActive
                                                        ? 'border-[#34D399] bg-[#34D399]/10 text-[#34D399]'
                                                        : 'border-[#323663] bg-transparent text-[#9BA3BC] hover:border-[#6366F1] hover:text-[#EEF1FA]'
                                                }`}
                                            >
                                                {isActive ? 'Browsing' : 'Browse'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleReindexRepo(repo)}
                                                className="h-8 border border-[#323663] bg-transparent px-2.5 font-mono text-[11px] uppercase tracking-wider text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA]"
                                            >
                                                Re-index
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleOpenWorkspace(repo)}
                                                className="h-8 flex-1 bg-[#6366F1] px-2.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#FFFFFF] transition-colors hover:bg-[#7C3AED]"
                                            >
                                                Open Workspace -&gt;
                                            </button>
                                            {confirmingDelete ? (
                                                <button
                                                    type="button"
                                                    onClick={() => void handleDeleteRepo(repo)}
                                                    className="h-8 border border-[#FF5543] bg-[#FF5543] px-2 font-mono text-[10px] font-bold uppercase text-[#FFFFFF]"
                                                >
                                                    Confirm
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(repo.id)}
                                                    title="Delete repository"
                                                    aria-label={`Delete ${repo.name}`}
                                                    className="flex h-8 w-8 items-center justify-center border border-[#323663] text-[#666F8D] transition-colors hover:border-[#FF5543] hover:text-[#FF5543]"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}

                {/* 02 // Split Semantic Vector Search & Source Code Explorer */}
                <div className="border border-[#323862] bg-[#181C32] text-[#EEF1FA]">
                    {/* Query & Repository Toolbar */}
                    <div className="flex flex-col justify-between gap-3 border-b border-[#323862] bg-[#181C32] px-4 py-3 sm:flex-row sm:items-center">
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {/* Repository Dropdown */}
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setShowRepoDropdown(!showRepoDropdown)}
                                    className="flex h-9 min-w-[200px] items-center justify-between gap-2 border border-[#323862] bg-[#0E1120] px-3 font-mono text-xs text-[#EEF1FA] transition-colors hover:border-[#6366F1]"
                                >
                                    <span className="flex items-center gap-2 truncate">
                                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                                        <span className="truncate">
                                            {selectedRepo ? `Repo: ${selectedRepo.name}` : 'Select Repository'}
                                        </span>
                                    </span>
                                    <ChevronDown
                                        className={`h-3.5 w-3.5 shrink-0 text-[#9BA3BC] transition-transform ${
                                            showRepoDropdown ? 'rotate-180' : ''
                                        }`}
                                    />
                                </button>

                                {showRepoDropdown ? (
                                    <div className="absolute top-full left-0 z-50 mt-1 w-72 border border-[#323862] bg-[#0E1019] shadow-2xl">
                                        <div className="border-b border-[#1F2233] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#666F8D]">
                                            Repositories
                                        </div>
                                        <div className="max-h-64 overflow-y-auto divide-y divide-[#1F2233]">
                                            {repositories.length === 0 ? (
                                                <div className="px-3 py-3 font-mono text-xs text-[#666F8D]">
                                                    No repositories found
                                                </div>
                                            ) : (
                                                repositories.map((repo) => (
                                                    <button
                                                        key={repo.id}
                                                        type="button"
                                                        onClick={() => selectRepository(repo)}
                                                        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left font-mono text-xs transition-colors hover:bg-[#181C32] ${
                                                            selectedRepo?.id === repo.id
                                                                ? 'border-l-2 border-l-[#6366F1] bg-[#212645] text-[#EEF1FA]'
                                                                : 'text-[#9BA3BC]'
                                                        }`}
                                                    >
                                                        <span className="truncate">{repo.name}</span>
                                                        <span className="shrink-0 text-[10px] text-[#34D399]">
                                                            {repo.file_count} files
                                                        </span>
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                ) : null}
                            </div>

                            {/* Actions Dropdown */}
                            {selectedRepo ? (
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setShowActionsDropdown(!showActionsDropdown)}
                                        className="flex h-9 items-center gap-1.5 border border-[#323862] bg-[#0E1120] px-3 font-mono text-xs text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA]"
                                    >
                                        <span>Actions</span>
                                        <ChevronDown
                                            className={`h-3.5 w-3.5 transition-transform ${
                                                showActionsDropdown ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>

                                    {showActionsDropdown ? (
                                        <div className="absolute top-full left-0 z-50 mt-1 w-52 border border-[#323862] bg-[#0E1019] py-1 shadow-2xl">
                                            <button
                                                type="button"
                                                onClick={() => void handleOpenWorkspace(selectedRepo)}
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#34D399] transition-colors hover:bg-[#181C32]"
                                            >
                                                <Sparkles className="h-3.5 w-3.5" />
                                                Open Workspace
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleReindexRepo(selectedRepo)}
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#9BA3BC] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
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
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#9BA3BC] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
                                            >
                                                <Upload className="h-3.5 w-3.5" />
                                                Upload Files
                                            </button>
                                            <div className="my-1 border-t border-[#1F2233]" />
                                            <button
                                                type="button"
                                                onClick={() => void handleDeleteRepo(selectedRepo)}
                                                className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#FF5543] transition-colors hover:bg-[#FF5543]/15"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                Delete Repository
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        {/* Vector Search Bar */}
                        {selectedRepo ? (
                            <div className="flex flex-1 items-center gap-2 sm:max-w-xl">
                                <div className="relative flex flex-1 items-center">
                                    <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#666F8D]" />
                                    <input
                                        type="text"
                                        placeholder="Query pgvector semantic chunks (e.g. jwt token verification)..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
                                        className="h-9 w-full rounded-[2px] border border-[#323862] bg-[#0E1120] pl-8 pr-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                                    />
                                </div>
                                <SharpButton
                                    variant="primary"
                                    size="sm"
                                    radius="ctrl"
                                    onClick={() => void handleSearch()}
                                    disabled={isSearching}
                                    className="h-9 px-4"
                                >
                                    {isSearching ? 'Searching...' : 'Search Chunks'}
                                </SharpButton>
                            </div>
                        ) : null}
                    </div>

                    {/* Split Content Panes */}
                    {selectedRepo ? (
                        <div className="grid min-h-[520px] grid-cols-1 divide-y divide-[#323862] lg:h-[64vh] lg:grid-cols-[240px_minmax(0,1fr)_310px] lg:divide-x lg:divide-y-0">
                            <div className="min-h-0 overflow-hidden">
                                <FileTree
                                    files={files}
                                    onFileSelect={handleFileSelect}
                                    selectedPath={selectedFile?.path}
                                />
                            </div>

                            <div className="flex min-h-0 flex-col bg-[#090B12] p-3">
                                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                                    <span className="truncate font-mono text-[11px] text-[#9BA3BC]">
                                        {selectedFile
                                            ? `SOURCE // ${selectedFile.path}`
                                            : 'SELECT A FILE FROM TREE OR HIT'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => void handleOpenWorkspace(selectedRepo)}
                                        className="shrink-0 bg-[#6366F1] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-[#FFFFFF] transition-colors hover:bg-[#7C3AED]"
                                    >
                                        Open in Workspace IDE -&gt;
                                    </button>
                                </div>

                                <div className="min-h-0 flex-1 overflow-hidden">
                                    {selectedFile ? (
                                        <CodeViewer
                                            code={fileContent}
                                            language={selectedFile.language}
                                            fileName={selectedFile.name}
                                            filePath={selectedFile.path}
                                            highlightLines={highlightLines}
                                        />
                                    ) : (
                                        <div className="flex h-full flex-col items-center justify-center border border-[#1F2233] bg-[#07080D] p-8 text-center">
                                            <Code2 className="mb-3 h-10 w-10 text-[#323663]" />
                                            <p className="font-mono text-xs text-[#9BA3BC]">
                                                Select a source file on the left or click a semantic chunk hit on the right.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="min-h-0 overflow-hidden">
                                <ContextPanel
                                    chunks={searchResults}
                                    query={searchQuery || undefined}
                                    isLoading={isSearching}
                                    onChunkClick={handleChunkClick}
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="flex min-h-[320px] flex-col items-center justify-center bg-[#0E1019] p-8 text-center">
                            <div className="mb-4 flex h-12 w-12 items-center justify-center border border-[#323663] bg-[#181C32] text-[#34D399]">
                                <FolderGit2 className="h-6 w-6" />
                            </div>
                            <h3 className="font-display text-xl font-medium text-[#EEF1FA]">
                                No Repository Selected
                            </h3>
                            <p className="mt-1 font-sans text-sm text-[#9BA3BC]">
                                Choose Browse on a repository card above or pick one from the dropdown to inspect files.
                            </p>
                        </div>
                    )}
                </div>
            </GridRailContainer>

            {/* Status / Error Toasts */}
            {notice ? (
                <div className="fixed right-4 bottom-4 z-50 flex items-center gap-3 border border-[#34D399] bg-[#0E1019] px-4 py-3 font-mono text-xs text-[#34D399] shadow-2xl">
                    <span>{notice}</span>
                    <button
                        type="button"
                        onClick={() => setNotice(null)}
                        className="text-[#9BA3BC] hover:text-[#EEF1FA]"
                    >
                        ×
                    </button>
                </div>
            ) : null}

            {error ? (
                <div className="fixed right-4 bottom-4 z-50 flex items-center gap-3 border border-[#FF5543] bg-[#1E223D] px-4 py-3 font-mono text-xs text-[#FFB4A9] shadow-2xl">
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={() => setError(null)}
                        className="text-[#FFB4A9] hover:text-[#FFFFFF]"
                    >
                        ×
                    </button>
                </div>
            ) : null}
        </div>
    );
}

