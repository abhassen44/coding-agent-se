'use client';

import React, { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { apiClient, WorkspaceResponse, FileNode, getErrorMessage } from '@/lib/api';
import {
    clearRecordedOpenFiles,
    getRecordedOpenFiles,
    normalizeWorkspaceFilePath,
    setRecordedOpenFiles,
} from '@/lib/workspaceTabs';
import { FileExplorer } from '@/components/workspace/FileExplorer';
import { EditorTabs, EditorTab } from '@/components/workspace/EditorTabs';
import { CodeEditor } from '@/components/workspace/CodeEditor';
import { WorkspaceTerminal } from '@/components/workspace/Terminal';
import { WorkspaceChat } from '@/components/workspace/WorkspaceChat';
import { LivePreview } from '@/components/workspace/LivePreview';
import {
    Play,
    Square,
    Trash2,
    Loader2,
    AlertCircle,
    ArrowLeft,
    Terminal as TerminalIcon,
    PanelBottomClose,
    PanelBottomOpen,
    PanelLeftClose,
    PanelLeftOpen,
    Check,
    RefreshCw,
    Sparkles,
    PanelRightClose,
    PanelRightOpen,
    ExternalLink,
    X
} from 'lucide-react';
import { BrandMark, MonoBadge, MonoBadgeVariant, SpectralDivider } from '@/components/ui';
import { MotionSwitch } from '@/components/motion';
import { RuntimeOrb3D } from '@/components/three/RuntimeOrb3D';

type ResizeTarget = 'explorer' | 'preview' | 'ai' | 'terminal';

const DEFAULT_EXPLORER_WIDTH = 224;
const DEFAULT_PREVIEW_WIDTH = 450;
const DEFAULT_AI_WIDTH = 340;
const DEFAULT_TERMINAL_HEIGHT = 240;
const MIN_EDITOR_WIDTH = 240;
const MIN_EDITOR_HEIGHT = 160;

function ResizeHandle({
    orientation,
    active,
    onMouseDown,
    onDoubleClick,
    label,
    className = '',
}: {
    orientation: 'vertical' | 'horizontal';
    active: boolean;
    onMouseDown: (e: React.MouseEvent) => void;
    onDoubleClick: () => void;
    label: string;
    className?: string;
}) {
    if (orientation === 'vertical') {
        return (
            <div
                role="separator"
                aria-orientation="vertical"
                aria-label={label}
                title="Drag to resize · Double-click to reset"
                onMouseDown={onMouseDown}
                onDoubleClick={onDoubleClick}
                className={`group relative z-20 -mx-1 hidden h-full w-2 shrink-0 cursor-ew-resize select-none items-center justify-center sm:flex ${className}`}
            >
                <span
                    className={`pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 transition-colors ${active ? 'bg-[#C2EAE0]' : 'bg-transparent group-hover:bg-[#C2EAE0]/70'
                        }`}
                />
                <span
                    className={`pointer-events-none relative h-8 w-[3px] transition-colors ${active ? 'bg-[#C2EAE0]' : 'bg-white/[0.15] group-hover:bg-[#C2EAE0]'
                        }`}
                />
            </div>
        );
    }

    return (
        <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={label}
            title="Drag to resize · Double-click to reset"
            onMouseDown={onMouseDown}
            onDoubleClick={onDoubleClick}
            className={`group relative z-20 -my-1 flex h-2 w-full shrink-0 cursor-ns-resize select-none items-center justify-center ${className}`}
        >
            <span
                className={`pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 transition-colors ${active ? 'bg-[#C2EAE0]' : 'bg-transparent group-hover:bg-[#C2EAE0]/70'
                    }`}
            />
            <span
                className={`pointer-events-none relative h-[3px] w-10 transition-colors ${active ? 'bg-[#C2EAE0]' : 'bg-white/[0.15] group-hover:bg-[#C2EAE0]'
                    }`}
            />
        </div>
    );
}

interface OpenFile {
    path: string;
    content: string;
    originalContent: string;
    language?: string;
}

interface FileChangeOptions {
    refreshOpenEditors?: boolean;
}

function WorkspacePageContent() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const id = parseInt(params.id as string);
    const requestedFileParam = searchParams.get('file');
    const alreadyOpenParam = searchParams.get('alreadyOpen') === '1';

    // Workspace state
    const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
    const [status, setStatus] = useState<string>('loading');
    const [error, setError] = useState<string | null>(null);

    // File system state
    const [fileTree, setFileTree] = useState<FileNode[]>([]);
    const [isLoadingFiles, setIsLoadingFiles] = useState(false);
    const [explorerRefreshKey, setExplorerRefreshKey] = useState(0);

    // Editor state
    const [openFiles, setOpenFiles] = useState<Record<string, OpenFile>>({});
    const [activePath, setActivePath] = useState<string | null>(null);
    const openFilesRef = useRef(openFiles);
    openFilesRef.current = openFiles;

    // Panel visibility & layout sizing state
    const [showExplorer, setShowExplorer] = useState(true);
    const [explorerWidth, setExplorerWidth] = useState(DEFAULT_EXPLORER_WIDTH);
    const [showTerminal, setShowTerminal] = useState(false);
    const [showAI, setShowAI] = useState(false);
    const [showPreview, setShowPreview] = useState(false);
    const [previewWidth, setPreviewWidth] = useState(DEFAULT_PREVIEW_WIDTH);
    const [terminalHeight, setTerminalHeight] = useState(DEFAULT_TERMINAL_HEIGHT);
    const [aiPanelWidth, setAiPanelWidth] = useState(DEFAULT_AI_WIDTH);
    const [activeResize, setActiveResize] = useState<ResizeTarget | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [fileNotice, setFileNotice] = useState<string | null>(null);

    // Save toast state
    const [showSaveToast, setShowSaveToast] = useState(false);

    // Layout measurement refs for iframe-safe & viewport-bounded resizing
    const ideBodyRef = useRef<HTMLDivElement>(null);
    const ideRowRef = useRef<HTMLDivElement>(null);
    const dragCleanupRef = useRef<(() => void) | null>(null);
    const fileNoticeTimerRef = useRef<NodeJS.Timeout | null>(null);
    const tabsInitializedRef = useRef<number | null>(null);
    const handledQueryKeyRef = useRef<string | null>(null);

    const showFileNotice = useCallback((message: string) => {
        setFileNotice(message);
        if (fileNoticeTimerRef.current) clearTimeout(fileNoticeTimerRef.current);
        fileNoticeTimerRef.current = setTimeout(() => setFileNotice(null), 5000);
    }, []);
    const panelSizesRef = useRef({
        explorerWidth,
        previewWidth,
        aiPanelWidth,
        terminalHeight,
        showExplorer,
        showPreview,
        showAI,
        showTerminal,
    });
    panelSizesRef.current = {
        explorerWidth,
        previewWidth,
        aiPanelWidth,
        terminalHeight,
        showExplorer,
        showPreview,
        showAI,
        showTerminal,
    };

    // Keep panel widths/heights bounded inside container when resizing window or toggling panes
    const clampPanelsToContainer = useCallback(() => {
        const rowWidth = ideRowRef.current?.clientWidth ?? 0;
        const bodyHeight = ideBodyRef.current?.clientHeight ?? 0;
        const s = panelSizesRef.current;

        if (rowWidth >= 640) {
            let nextExplorer = s.explorerWidth;
            let nextPreview = s.previewWidth;
            let nextAI = s.aiPanelWidth;

            const activeTotal =
                (s.showExplorer ? nextExplorer : 0) +
                (s.showPreview ? nextPreview : 0) +
                (s.showAI ? nextAI : 0);
            const maxAllowedTotal = Math.max(0, rowWidth - MIN_EDITOR_WIDTH);
            let excess = activeTotal - maxAllowedTotal;

            if (excess > 0 && s.showPreview) {
                const shrink = Math.min(excess, Math.max(0, nextPreview - 240));
                nextPreview -= shrink;
                excess -= shrink;
            }
            if (excess > 0 && s.showAI) {
                const shrink = Math.min(excess, Math.max(0, nextAI - 260));
                nextAI -= shrink;
                excess -= shrink;
            }
            if (excess > 0 && s.showExplorer) {
                const shrink = Math.min(excess, Math.max(0, nextExplorer - 160));
                nextExplorer -= shrink;
            }

            if (nextExplorer !== s.explorerWidth) setExplorerWidth(nextExplorer);
            if (nextPreview !== s.previewWidth) setPreviewWidth(nextPreview);
            if (nextAI !== s.aiPanelWidth) setAiPanelWidth(nextAI);
        }

        if (bodyHeight > 0 && s.showTerminal) {
            const maxTermHeight = Math.max(120, bodyHeight - MIN_EDITOR_HEIGHT);
            if (s.terminalHeight > maxTermHeight) {
                setTerminalHeight(maxTermHeight);
            }
        }
    }, []);

    useEffect(() => {
        if (status !== 'running') return;
        clampPanelsToContainer();

        const observer = typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver(() => clampPanelsToContainer())
            : null;
        if (observer) {
            if (ideRowRef.current) observer.observe(ideRowRef.current);
            if (ideBodyRef.current) observer.observe(ideBodyRef.current);
        }
        window.addEventListener('resize', clampPanelsToContainer);

        return () => {
            observer?.disconnect();
            window.removeEventListener('resize', clampPanelsToContainer);
        };
    }, [status, showExplorer, showPreview, showAI, showTerminal, clampPanelsToContainer]);

    useEffect(() => {
        return () => {
            dragCleanupRef.current?.();
            if (fileNoticeTimerRef.current) clearTimeout(fileNoticeTimerRef.current);
        };
    }, []);

    // Unified iframe-safe drag-to-resize handler
    const startPanelResize = useCallback((target: ResizeTarget, e: React.MouseEvent) => {
        e.preventDefault();
        dragCleanupRef.current?.();

        const startX = e.clientX;
        const startY = e.clientY;
        const snapshot = panelSizesRef.current;
        const rowWidth = ideRowRef.current?.clientWidth || window.innerWidth;
        const bodyHeight = ideBodyRef.current?.clientHeight || window.innerHeight - 48;

        const initialValue =
            target === 'explorer'
                ? snapshot.explorerWidth
                : target === 'preview'
                    ? snapshot.previewWidth
                    : target === 'ai'
                        ? snapshot.aiPanelWidth
                        : snapshot.terminalHeight;

        const cursor = target === 'terminal' ? 'ns-resize' : 'ew-resize';
        setActiveResize(target);
        document.body.style.cursor = cursor;
        document.body.style.userSelect = 'none';

        const handleMouseMove = (ev: MouseEvent) => {
            if (target === 'explorer') {
                const maxExplorer = Math.max(
                    160,
                    rowWidth -
                    (snapshot.showPreview ? snapshot.previewWidth : 0) -
                    (snapshot.showAI ? snapshot.aiPanelWidth : 0) -
                    MIN_EDITOR_WIDTH
                );
                const next = Math.min(Math.max(initialValue + (ev.clientX - startX), 160), maxExplorer);
                setExplorerWidth(next);
            } else if (target === 'preview') {
                const maxPreview = Math.max(
                    240,
                    rowWidth -
                    (snapshot.showExplorer ? snapshot.explorerWidth : 0) -
                    (snapshot.showAI ? snapshot.aiPanelWidth : 0) -
                    MIN_EDITOR_WIDTH
                );
                const next = Math.min(Math.max(initialValue + (startX - ev.clientX), 240), maxPreview);
                setPreviewWidth(next);
            } else if (target === 'ai') {
                const maxAI = Math.max(
                    260,
                    rowWidth -
                    (snapshot.showExplorer ? snapshot.explorerWidth : 0) -
                    (snapshot.showPreview ? snapshot.previewWidth : 0) -
                    MIN_EDITOR_WIDTH
                );
                const next = Math.min(Math.max(initialValue + (startX - ev.clientX), 260), maxAI);
                setAiPanelWidth(next);
            } else {
                const maxTerm = Math.max(120, bodyHeight - MIN_EDITOR_HEIGHT);
                const next = Math.min(Math.max(initialValue + (startY - ev.clientY), 120), maxTerm);
                setTerminalHeight(next);
            }
        };

        const cleanup = () => {
            setActiveResize(null);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', cleanup);
            window.removeEventListener('blur', cleanup);
            dragCleanupRef.current = null;
        };

        dragCleanupRef.current = cleanup;
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', cleanup);
        window.addEventListener('blur', cleanup);
    }, []);


    // --- Data Fetching ---

    // Use a ref for status to avoid re-creating callbacks when status changes
    const statusRef = React.useRef(status);
    statusRef.current = status;

    const fetchFiles = useCallback(async (path: string = '.', options?: { force?: boolean }) => {
        // Use ref instead of state to avoid dependency changes, unless explicitly forced during state transition
        if (!options?.force && statusRef.current !== 'running') return [];
        setIsLoadingFiles(true);
        try {
            const data = await apiClient.listWorkspaceFiles(id, path);
            if (path === '.') {
                setFileTree(data.entries);
                setExplorerRefreshKey((prev) => prev + 1);
            }
            return data.entries;
        } catch (error) {
            console.error('Failed to load files:', error);
            return [];
        } finally {
            setIsLoadingFiles(false);
        }
    }, [id]); // removed `status` dependency — uses ref now

    // Fetch children for tree expansion
    const fetchChildren = useCallback(async (path: string): Promise<FileNode[]> => {
        try {
            const data = await apiClient.listWorkspaceFiles(id, path);
            return data.entries;
        } catch (error) {
            console.error('Failed to fetch children:', error);
            return [];
        }
    }, [id]);

    // Initial load & status polling — stable effect that only runs once per `id`
    useEffect(() => {
        if (isNaN(id)) {
            setError('Invalid workspace ID');
            setStatus('error');
            return;
        }

        let isMounted = true;
        let pollInterval: NodeJS.Timeout;

        const init = async () => {
            try {
                const data = await apiClient.getWorkspace(id);
                if (!isMounted) return;
                setWorkspace(data);
                setStatus(data.status);

                if (['creating', 'starting'].includes(data.status)) {
                    pollInterval = setInterval(async () => {
                        try {
                            const latest = await apiClient.getWorkspace(id);
                            if (!isMounted) return;
                            setWorkspace(latest);
                            setStatus(latest.status);
                            if (!['creating', 'starting'].includes(latest.status)) {
                                clearInterval(pollInterval);
                                if (latest.status === 'running') {
                                    // Inline the fetch to avoid stale closures
                                    const files = await apiClient.listWorkspaceFiles(id, '.');
                                    if (isMounted) setFileTree(files.entries);
                                }
                            }
                        } catch {
                            // Silently ignore poll errors
                        }
                    }, 3000);
                } else if (data.status === 'running') {
                    const files = await apiClient.listWorkspaceFiles(id, '.');
                    if (isMounted) setFileTree(files.entries);
                }
            } catch (error) {
                if (isMounted) {
                    setError(getErrorMessage(error, 'Failed to load workspace'));
                    setStatus('error');
                }
            }
        };

        init();

        return () => {
            isMounted = false;
            if (pollInterval) clearInterval(pollInterval);
        };
    }, [id]);

    // Sync open file tabs to localStorage only after initial restoration completes
    useEffect(() => {
        if (tabsInitializedRef.current !== id) return;
        setRecordedOpenFiles(id, Object.keys(openFiles));
    }, [id, openFiles]);

    // Restore persisted tabs and handle ?file= deep-links from /repository
    useEffect(() => {
        if (status !== 'running' || isNaN(id)) return;
        const reqNorm = requestedFileParam ? normalizeWorkspaceFilePath(requestedFileParam) : '';
        const queryKey = `${id}:${reqNorm}:${alreadyOpenParam ? '1' : '0'}`;

        if (tabsInitializedRef.current === id && handledQueryKeyRef.current === queryKey) {
            return;
        }

        let cancelled = false;
        const syncInitialAndRequestedFile = async () => {
            const savedPaths =
                tabsInitializedRef.current === id
                    ? Object.keys(openFilesRef.current)
                    : getRecordedOpenFiles(id);

            const restoredMap: Record<string, OpenFile> = { ...openFilesRef.current };
            let wasAlreadyOpen = alreadyOpenParam;

            if (tabsInitializedRef.current !== id && savedPaths.length > 0) {
                await Promise.all(
                    savedPaths.map(async (savedPath) => {
                        if (restoredMap[savedPath]) return;
                        try {
                            const data = await apiClient.readWorkspaceFile(id, savedPath);
                            restoredMap[savedPath] = {
                                path: savedPath,
                                content: data.content,
                                originalContent: data.content,
                                language: data.language,
                            };
                        } catch {
                            // Ignore files that no longer exist inside the container
                        }
                    })
                );
            }

            if (cancelled) return;

            let targetKeyToActivate: string | null = null;

            if (reqNorm) {
                const matchedExistingKey = Object.keys(restoredMap).find(
                    (k) => normalizeWorkspaceFilePath(k) === reqNorm
                );
                if (matchedExistingKey) {
                    wasAlreadyOpen = true;
                    targetKeyToActivate = matchedExistingKey;
                } else {
                    try {
                        const data = await apiClient.readWorkspaceFile(id, reqNorm);
                        if (cancelled) return;
                        restoredMap[reqNorm] = {
                            path: reqNorm,
                            content: data.content,
                            originalContent: data.content,
                            language: data.language,
                        };
                        targetKeyToActivate = reqNorm;
                    } catch (err) {
                        if (!cancelled) {
                            setActionError(
                                getErrorMessage(err, `Could not open "${reqNorm}" in workspace`)
                            );
                        }
                    }
                }
            }

            if (cancelled) return;

            tabsInitializedRef.current = id;
            handledQueryKeyRef.current = queryKey;

            if (Object.keys(restoredMap).length > 0) {
                setOpenFiles(restoredMap);
                setRecordedOpenFiles(id, Object.keys(restoredMap));
                if (targetKeyToActivate) {
                    setActivePath(targetKeyToActivate);
                } else {
                    const first = Object.keys(restoredMap)[0];
                    if (first) setActivePath((prev) => prev || first);
                }
            }

            if (reqNorm && wasAlreadyOpen && targetKeyToActivate) {
                showFileNotice(`File "${targetKeyToActivate}" is already open in the workspace.`);
            }

            if (reqNorm && typeof window !== 'undefined') {
                window.history.replaceState(null, '', `/workspace/${id}`);
            }
        };

        void syncInitialAndRequestedFile();

        return () => {
            cancelled = true;
        };
    }, [status, id, requestedFileParam, alreadyOpenParam, showFileNotice]);

    // --- Workspace Actions ---

    const handleAction = async (action: 'start' | 'stop' | 'destroy') => {
        if (action === 'destroy') {
            if (!confirm('Are you sure you want to destroy this workspace? All unsaved changes and files inside the sandbox will be lost forever.')) {
                return;
            }
        }

        const previousStatus = workspace?.status || status;
        setActionError(null);
        setStatus('loading');
        try {
            if (action === 'start') {
                const ws = await apiClient.startWorkspace(id);
                setWorkspace(ws);
                statusRef.current = 'running';
                setStatus('running');
                await fetchFiles('.', { force: true });
            } else if (action === 'stop') {
                const ws = await apiClient.stopWorkspace(id);
                setWorkspace(ws);
                setStatus('stopped');
                setOpenFiles({});
                setActivePath(null);
                clearRecordedOpenFiles(id);
                tabsInitializedRef.current = null;
                handledQueryKeyRef.current = null;
            } else if (action === 'destroy') {
                await apiClient.destroyWorkspace(id);
                clearRecordedOpenFiles(id);
                router.push('/repository');
            }
        } catch (error) {
            setActionError(getErrorMessage(error, `Failed to ${action} workspace`));
            setStatus(previousStatus === 'loading' ? 'error' : previousStatus);
        }
    };

    // --- File Actions ---

    const handleFileSelect = async (node: FileNode) => {
        if (node.type === 'dir') return; // Tree handles expansion now

        // Already open?
        const normalizedTarget = normalizeWorkspaceFilePath(node.path);
        const existingKey = Object.keys(openFiles).find(
            (k) => normalizeWorkspaceFilePath(k) === normalizedTarget
        );
        if (existingKey) {
            setActivePath(existingKey);
            showFileNotice(`File "${existingKey}" is already open in the workspace.`);
            return;
        }

        // Fetch content and open
        try {
            const data = await apiClient.readWorkspaceFile(id, node.path);
            setOpenFiles(prev => ({
                ...prev,
                [node.path]: {
                    path: node.path,
                    content: data.content,
                    originalContent: data.content,
                    language: data.language
                }
            }));
            setActivePath(node.path);
        } catch (error) {
            alert(getErrorMessage(error, 'Failed to read file'));
        }
    };

    const handleCreateFile = async (basePath: string, isDir: boolean) => {
        const name = prompt(`Enter ${isDir ? 'folder' : 'file'} name:`);
        if (!name) return;

        const newPath = basePath === '.' ? name : `${basePath}/${name}`;
        try {
            await apiClient.createWorkspaceFile(id, newPath, isDir);
            // Refresh root tree
            fetchFiles('.');

            if (!isDir) {
                setOpenFiles(prev => ({
                    ...prev,
                    [newPath]: {
                        path: newPath,
                        content: '',
                        originalContent: '',
                    }
                }));
                setActivePath(newPath);
            }
        } catch (error) {
            alert(getErrorMessage(error, `Failed to create ${isDir ? 'folder' : 'file'}`));
        }
    };

    const handleDeleteFile = async (path: string) => {
        if (!confirm(`Are you sure you want to delete ${path}?`)) return;
        try {
            await apiClient.deleteWorkspaceFile(id, path);
            fetchFiles('.');

            if (openFilesRef.current[path]) {
                closeFileSilently(path);
            }
        } catch (error) {
            alert(getErrorMessage(error, 'Failed to delete'));
        }
    };

    // --- Editor Actions ---

    const handleEditorChange = (value: string | undefined) => {
        if (!activePath || value === undefined) return;
        setOpenFiles(prev => ({
            ...prev,
            [activePath]: {
                ...prev[activePath],
                content: value
            }
        }));
    };

    const handleSaveFile = useCallback(async () => {
        if (!activePath) return;
        const file = openFilesRef.current[activePath];
        if (!file || file.content === file.originalContent) return;

        try {
            await apiClient.writeWorkspaceFile(id, activePath, file.content);
            setOpenFiles(prev => ({
                ...prev,
                [activePath]: {
                    ...prev[activePath],
                    originalContent: file.content
                }
            }));
            // Show save toast
            setShowSaveToast(true);
            setTimeout(() => setShowSaveToast(false), 2000);
        } catch (error) {
            alert(getErrorMessage(error, 'Failed to save file'));
        }
    }, [activePath, id]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                if (statusRef.current === 'running') {
                    void handleSaveFile();
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleSaveFile]);

    const closeFileSilently = useCallback((path: string) => {
        setOpenFiles(prev => {
            if (!prev[path]) return prev;
            const next = { ...prev };
            delete next[path];
            return next;
        });

        setActivePath(prev => {
            if (prev !== path) return prev;
            const remaining = Object.keys(openFilesRef.current).filter(p => p !== path);
            return remaining.length > 0 ? remaining[remaining.length - 1] : null;
        });
    }, []);

    const handleTabClose = (path: string) => {
        const file = openFiles[path];
        if (file && file.content !== file.originalContent) {
            if (!confirm(`You have unsaved changes in ${path}. Close anyway?`)) {
                return;
            }
        }

        closeFileSilently(path);
    };

    const handleFileChanged = useCallback(async (
        changedPaths?: string[],
        options: FileChangeOptions = {}
    ) => {
        await fetchFiles('.');

        const pathsToRefresh = new Set<string>();

        if (options.refreshOpenEditors || !changedPaths || changedPaths.length === 0) {
            Object.keys(openFilesRef.current).forEach((path) => pathsToRefresh.add(path));
        }

        if (changedPaths && changedPaths.length > 0) {
            for (const path of changedPaths) {
                if (openFilesRef.current[path]) {
                    pathsToRefresh.add(path);
                }
            }
        }

        await Promise.all(Array.from(pathsToRefresh).map(async (path) => {
            try {
                const data = await apiClient.readWorkspaceFile(id, path);
                setOpenFiles(prev => {
                    const existing = prev[path];
                    if (!existing) return prev;
                    const isDirty = existing.content !== existing.originalContent;
                    return {
                        ...prev,
                        [path]: {
                            ...existing,
                            // Never clobber unsaved local edits if the disk/agent copy changed concurrently
                            content: isDirty ? existing.content : data.content,
                            originalContent: data.content,
                            language: data.language
                        }
                    };
                });
            } catch (error) {
                console.error(`Failed to refresh file ${path}:`, error);
                const existing = openFilesRef.current[path];
                const isDirty = existing && existing.content !== existing.originalContent;
                if (existing && !isDirty) {
                    closeFileSilently(path);
                }
            }
        }));
    }, [id, fetchFiles, closeFileSilently]);

    // --- Render Helpers ---

    const tabs: EditorTab[] = Object.values(openFiles).map(f => ({
        path: f.path,
        isDirty: f.content !== f.originalContent
    }));

    const activeFile = activePath ? openFiles[activePath] : null;

    // Detect language for status bar
    const getLanguageLabel = (path: string) => {
        const ext = path.split('.').pop()?.toLowerCase();
        const map: Record<string, string> = {
            'js': 'JavaScript', 'ts': 'TypeScript', 'jsx': 'JSX', 'tsx': 'TSX',
            'py': 'Python', 'json': 'JSON', 'html': 'HTML', 'css': 'CSS',
            'md': 'Markdown', 'go': 'Go', 'rs': 'Rust', 'java': 'Java',
            'cpp': 'C++', 'c': 'C', 'sh': 'Shell', 'yaml': 'YAML', 'yml': 'YAML',
            'rb': 'Ruby', 'php': 'PHP', 'sql': 'SQL',
        };
        return map[ext || ''] || 'Plain Text';
    };

    if (error) {
        return (
            <div className="flex h-screen flex-col items-center justify-center bg-[#090802] p-6 text-center text-[#F5F5F5]">
                <AlertCircle className="mb-4 h-12 w-12 text-[#FF4D55]" />
                <h2 className="mb-2 font-display text-xl font-medium">Workspace Error</h2>
                <p className="mb-6 max-w-md font-mono text-xs text-[#FF8C91]">{error}</p>
                <button
                    type="button"
                    onClick={() => router.push('/workspace')}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#141414] px-4 py-2 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60"
                >
                    <ArrowLeft className="h-4 w-4" /> Back to Workspaces
                </button>
            </div>
        );
    }

    const statusBadgeVariant: MonoBadgeVariant =
        status === 'running'
            ? 'emerald'
            : status === 'stopped'
                ? 'periwinkle'
                : status === 'error'
                    ? 'vermilion'
                    : 'amber';

    return (
        <div className="flex h-screen w-full flex-col overflow-hidden bg-[#090802] text-[#F5F5F5]">
            {/* Transparent full-viewport drag shield prevents iframes/Monaco from swallowing resize events */}
            {activeResize && (
                <div
                    className={`fixed inset-0 z-50 select-none ${activeResize === 'terminal' ? 'cursor-ns-resize' : 'cursor-ew-resize'
                        }`}
                />
            )}

            {/* Top 48px Non-Wrapping IDE Toolbar */}
            <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0B0B0B] px-3 whitespace-nowrap overflow-x-auto no-scrollbar">
                <div className="flex shrink-0 items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => router.push('/workspace')}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141414] px-2.5 font-mono text-xs text-[#F5F5F5]/70 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                        title="Back to Workspaces"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>Workspaces</span>
                    </button>

                    <div className="h-4 w-px bg-white/[0.1]" />

                    <div className="flex shrink-0 items-center gap-2">
                        <BrandMark size="sm" label="" />
                        <h1 className="font-display text-sm font-medium tracking-tight text-[#F5F5F5] whitespace-nowrap">
                            {workspace?.name || 'Workspace'}
                        </h1>
                    </div>

                    {workspace?.base_image ? (
                        <span className="hidden rounded-md border border-white/[0.08] bg-[#141414] px-2 py-0.5 font-mono text-[11px] text-[#F5F5F5]/60 md:inline-block">
                            {workspace.base_image}
                        </span>
                    ) : null}

                    <div className="flex items-center gap-1.5">
                        <RuntimeOrb3D status={status} size="sm" />
                        <MonoBadge variant={statusBadgeVariant} pulseDot={status === 'running'}>
                            {status.toUpperCase()}
                        </MonoBadge>
                    </div>
                </div>

                {/* Center Code | Split Preview Mode Switcher */}
                {status === 'running' && (
                    <div className="hidden shrink-0 sm:flex">
                        <MotionSwitch
                            layoutId="workspace-ide-preview-mode"
                            value={showPreview ? 'split' : 'code'}
                            onChange={(val) => setShowPreview(val === 'split')}
                            options={[
                                { value: 'code', label: 'Code' },
                                { value: 'split', label: 'Split Preview' },
                            ]}
                        />
                    </div>
                )}

                <div className="flex shrink-0 items-center gap-1.5">
                    {status === 'stopped' && (
                        <button
                            type="button"
                            onClick={() => handleAction('start')}
                            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#C2EAE0] px-3 font-mono text-xs font-medium text-[#090802] transition-colors hover:bg-[#D4F2EA]"
                        >
                            <Play className="h-3.5 w-3.5" /> Start
                        </button>
                    )}

                    {status === 'running' && (
                        <>
                            {/* Save button with toast */}
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={handleSaveFile}
                                    disabled={!activeFile || activeFile.content === activeFile.originalContent}
                                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141414] px-2.5 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60 disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Save (Ctrl+S)"
                                >
                                    Save (Ctrl+S)
                                </button>

                                {showSaveToast && (
                                    <div className="animate-fade-in-down absolute -bottom-9 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#2CE890] px-3 py-1 font-mono text-xs font-bold text-[#090802]">
                                        <Check className="h-3.5 w-3.5" /> SAVED
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowExplorer((prev) => !prev)}
                                className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 font-mono text-xs transition-colors ${showExplorer
                                        ? 'border-[#C2EAE0]/50 bg-[#141414] text-[#C2EAE0]'
                                        : 'border-white/[0.1] bg-[#0B0B0B] text-[#F5F5F5]/65 hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]'
                                    }`}
                                title={showExplorer ? 'Hide Explorer' : 'Show Explorer'}
                                aria-label={showExplorer ? 'Hide Explorer' : 'Show Explorer'}
                            >
                                {showExplorer ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
                                <span className="hidden xl:inline">Files</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => fetchFiles('.')}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.1] bg-[#0B0B0B] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]"
                                title="Refresh file tree"
                                aria-label="Refresh file tree"
                            >
                                <RefreshCw className="h-3.5 w-3.5" />
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowTerminal(!showTerminal)}
                                className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-xs transition-colors ${showTerminal
                                        ? 'border-[#C2EAE0]/50 bg-[#141414] text-[#C2EAE0]'
                                        : 'border-white/[0.1] bg-[#0B0B0B] text-[#F5F5F5]/65 hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]'
                                    }`}
                                title={showTerminal ? 'Hide Terminal' : 'Show Terminal'}
                            >
                                <TerminalIcon className="h-3.5 w-3.5" />
                                <span className="hidden lg:inline">Terminal</span>
                                {showTerminal ? <PanelBottomClose className="h-3 w-3" /> : <PanelBottomOpen className="h-3 w-3" />}
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowAI(!showAI)}
                                className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-xs transition-colors ${showAI
                                        ? 'border-[#C2EAE0]/50 bg-[#141414] text-[#C2EAE0]'
                                        : 'border-white/[0.1] bg-[#0B0B0B] text-[#F5F5F5]/65 hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]'
                                    }`}
                                title={showAI ? 'Hide Agent Copilot' : 'Show Agent Copilot'}
                            >
                                <Sparkles className="h-3.5 w-3.5" />
                                <span className="hidden lg:inline">AI Copilot</span>
                                {showAI ? <PanelRightClose className="h-3 w-3" /> : <PanelRightOpen className="h-3 w-3" />}
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowPreview(!showPreview)}
                                className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-xs transition-colors sm:hidden ${showPreview
                                        ? 'border-[#2CE890] bg-[#2CE890]/15 text-[#2CE890]'
                                        : 'border-white/[0.1] bg-[#0B0B0B] text-[#F5F5F5]/65'
                                    }`}
                                title={showPreview ? 'Hide Preview' : 'Show Preview'}
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Preview</span>
                            </button>

                            <div className="mx-0.5 h-4 w-px bg-white/[0.1]" />

                            <button
                                type="button"
                                onClick={() => handleAction('stop')}
                                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#141414] px-2.5 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#E8CB2C] hover:text-[#E8CB2C]"
                            >
                                <Square className="h-3 w-3" /> Stop
                            </button>
                        </>
                    )}

                    <button
                        type="button"
                        onClick={() => handleAction('destroy')}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#FF4D55] px-2.5 font-mono text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#E04332]"
                        title="Delete Workspace Completely"
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden md:inline">Destroy</span>
                    </button>
                </div>
            </header>

            {actionError && (
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#FF4D55]/60 bg-[#FF4D55]/15 px-4 py-1.5 font-mono text-xs text-[#FF8C91]">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#FF4D55]" />
                        <span className="truncate">{actionError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setActionError(null)}
                        className="shrink-0 p-0.5 text-[#FF8C91] transition-colors hover:text-[#F5F5F5]"
                        aria-label="Dismiss error"
                    >
                        <X className="h-3.5 w-3.5" />
                    </button>
                </div>
            )}

            {fileNotice && (
                <div
                    role="status"
                    className="flex shrink-0 items-center justify-between gap-3 border-b border-[#C2EAE0]/40 bg-[#141414] px-4 py-1.5 font-mono text-xs text-[#C2EAE0]"
                >
                    <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#C2EAE0]" />
                        <span className="truncate">{fileNotice}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFileNotice(null)}
                        className="shrink-0 p-0.5 text-[#C2EAE0] transition-colors hover:text-[#F5F5F5]"
                        aria-label="Dismiss file notice"
                    >
                        <X className="h-3.5 w-3.5" />
                    </button>
                </div>
            )}

            {/* Main IDE Content Area */}
            <div ref={ideBodyRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {['creating', 'starting', 'loading'].includes(status) ? (
                    <div className="flex flex-1 flex-col items-center justify-center text-[#F5F5F5]/65">
                        <Loader2 className="mb-4 h-10 w-10 animate-spin text-[#C2EAE0]" />
                        <h3 className="mb-2 font-display text-lg font-medium text-[#F5F5F5]">
                            Preparing Workspace...
                        </h3>
                        <p className="text-sm">Pulling container image and mounting repository sources.</p>
                        <p className="mt-1 font-mono text-xs text-[#F5F5F5]/45">This may take a minute on cold start.</p>
                    </div>
                ) : status === 'running' ? (
                    <>
                        <div ref={ideRowRef} className="flex min-h-0 flex-1 overflow-hidden">
                            {/* Left Resizable File Explorer */}
                            {showExplorer && (
                                <>
                                    <div
                                        className="flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden bg-[#0E0E0F] sm:w-[var(--explorer-w)]"
                                        style={{ '--explorer-w': `${explorerWidth}px` } as React.CSSProperties}
                                    >
                                        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                                            {isLoadingFiles ? (
                                                <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#090802]/80">
                                                    <Loader2 className="h-6 w-6 animate-spin text-[#C2EAE0]" />
                                                </div>
                                            ) : null}
                                            <FileExplorer
                                                entries={fileTree}
                                                onFileSelect={handleFileSelect}
                                                selectedPath={activePath || undefined}
                                                currentPath="."
                                                onCreateFile={handleCreateFile}
                                                onDelete={handleDeleteFile}
                                                onFetchChildren={fetchChildren}
                                                refreshTrigger={explorerRefreshKey}
                                            />
                                        </div>
                                    </div>
                                    <ResizeHandle
                                        orientation="vertical"
                                        active={activeResize === 'explorer'}
                                        onMouseDown={(e) => startPanelResize('explorer', e)}
                                        onDoubleClick={() => setExplorerWidth(DEFAULT_EXPLORER_WIDTH)}
                                        label="Resize file explorer"
                                    />
                                </>
                            )}

                            {/* Center Editor + Split Live Preview */}
                            <div
                                className={`h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#090802] ${showAI ? 'hidden sm:flex' : 'flex'
                                    }`}
                            >
                                <EditorTabs
                                    tabs={tabs}
                                    activePath={activePath}
                                    onSelect={setActivePath}
                                    onClose={handleTabClose}
                                />

                                <div className="relative flex min-h-0 flex-1 overflow-hidden">
                                    <div
                                        className={`relative h-full min-h-0 min-w-0 flex-1 ${showPreview ? 'hidden sm:block' : 'block'
                                            }`}
                                    >
                                        {activeFile ? (
                                            <CodeEditor
                                                content={activeFile.content}
                                                language={activeFile.language}
                                                path={activeFile.path}
                                                onChange={handleEditorChange}
                                                onSave={handleSaveFile}
                                            />
                                        ) : (
                                            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-[#F5F5F5]/60">
                                                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-white/[0.12] bg-[#141414]">
                                                    <TerminalIcon className="h-6 w-6 text-[#C2EAE0]" />
                                                </div>
                                                <p className="font-display text-sm font-medium text-[#F5F5F5]">
                                                    No file open in editor
                                                </p>
                                                <p className="mt-1 font-mono text-xs text-[#F5F5F5]/45">
                                                    Select a file from the left explorer or toggle Terminal / AI Copilot above.
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                    {showPreview && (
                                        <>
                                            <ResizeHandle
                                                orientation="vertical"
                                                active={activeResize === 'preview'}
                                                onMouseDown={(e) => startPanelResize('preview', e)}
                                                onDoubleClick={() => setPreviewWidth(DEFAULT_PREVIEW_WIDTH)}
                                                label="Resize live preview"
                                            />
                                            <div
                                                className="flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden bg-[#0B0B0B] sm:w-[var(--preview-w)]"
                                                style={{ '--preview-w': `${previewWidth}px` } as React.CSSProperties}
                                            >
                                                <LivePreview workspace={workspace} isVisible={showPreview} />
                                            </div>
                                        </>
                                    )}
                                </div>

                                {/* Compact 24px Status Bar */}
                                {activeFile && (
                                    <div className="flex h-6 shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#0B0B0B] px-3 font-mono text-[10px] text-[#F5F5F5]/55">
                                        <div className="flex items-center gap-3">
                                            <span className="font-medium text-[#F5F5F5]">
                                                {getLanguageLabel(activeFile.path)}
                                            </span>
                                            <span className="text-[#F5F5F5]/40">UTF-8</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            {activeFile.content !== activeFile.originalContent ? (
                                                <span className="text-[#E8CB2C]">● Modified</span>
                                            ) : (
                                                <span className="text-[#2CE890]">Clean</span>
                                            )}
                                            <span>Lines: {activeFile.content.split('\n').length}</span>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Right AI Agent Copilot Panel (kept mounted while running so unsent drafts persist) */}
                            {showAI && (
                                <ResizeHandle
                                    orientation="vertical"
                                    active={activeResize === 'ai'}
                                    onMouseDown={(e) => startPanelResize('ai', e)}
                                    onDoubleClick={() => setAiPanelWidth(DEFAULT_AI_WIDTH)}
                                    label="Resize AI copilot"
                                />
                            )}
                            <div
                                className={
                                    showAI
                                        ? 'flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden sm:w-[var(--ai-w)]'
                                        : 'hidden'
                                }
                                style={{ '--ai-w': `${aiPanelWidth}px` } as React.CSSProperties}
                            >
                                <WorkspaceChat
                                    workspaceId={id}
                                    isVisible={showAI}
                                    activeFilePath={activePath}
                                    openFilePaths={Object.keys(openFiles)}
                                    onFileChanged={handleFileChanged}
                                />
                            </div>
                        </div>

                        {/* Bottom Terminal Dock */}
                        {showTerminal && (
                            <div
                                className="flex shrink-0 flex-col overflow-hidden bg-[#090802]"
                                style={{ height: `${terminalHeight}px` }}
                            >
                                <SpectralDivider />
                                <ResizeHandle
                                    orientation="horizontal"
                                    active={activeResize === 'terminal'}
                                    onMouseDown={(e) => startPanelResize('terminal', e)}
                                    onDoubleClick={() => setTerminalHeight(DEFAULT_TERMINAL_HEIGHT)}
                                    label="Resize terminal"
                                />
                                <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0B0B0B] px-3">
                                    <div className="flex h-full items-center gap-2 border-b-2 border-[#C2EAE0]">
                                        <TerminalIcon className="h-3.5 w-3.5 text-[#C2EAE0]" />
                                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]">
                                            TERMINAL // DOCKER SANDBOX
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowTerminal(false)}
                                        className="p-1 text-[#F5F5F5]/45 transition-colors hover:text-[#F5F5F5]"
                                        title="Collapse Terminal"
                                    >
                                        <PanelBottomClose className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                                <div className="min-h-0 flex-1 overflow-hidden">
                                    <WorkspaceTerminal workspaceId={id} isVisible={showTerminal} />
                                </div>
                            </div>
                        )}
                    </>
                ) : (
                    <div className="flex flex-1 flex-col items-center justify-center text-[#F5F5F5]/60">
                        <Square className="mb-4 h-10 w-10 text-[#F5F5F5]/35" />
                        <h3 className="mb-2 font-display text-lg font-medium text-[#F5F5F5]">
                            Workspace Stopped
                        </h3>
                        <p className="font-mono text-xs text-[#F5F5F5]/45">
                            Click Start in the top right toolbar to boot the container and access files.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function WorkspacePage() {
    return (
        <Suspense
            fallback={
                <div className="flex h-screen items-center justify-center bg-[#090802] text-[#F5F5F5]/60">
                    <Loader2 className="h-7 w-7 animate-spin text-[#C2EAE0]" />
                </div>
            }
        >
            <WorkspacePageContent />
        </Suspense>
    );
}
