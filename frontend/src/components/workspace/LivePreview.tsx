import React, { useState, useEffect, useMemo, useRef, useCallback, useSyncExternalStore } from 'react';
import { WorkspaceResponse, apiClient, getErrorMessage } from '@/lib/api';
import {
    RefreshCw,
    ExternalLink,
    Globe,
    Lock,
    Server,
    ChevronDown,
    Info,
    AlertCircle
} from 'lucide-react';

interface LivePreviewProps {
    workspace: WorkspaceResponse | null;
    isVisible: boolean;
    allowDirect?: boolean;
}

interface PreviewSession {
    token: string;
    expiresAt: number;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

const subscribeLocalhost = () => () => undefined;
const getLocalhostSnapshot = () =>
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);
const getLocalhostServerSnapshot = () => false;

export function LivePreview({ workspace, isVisible, allowDirect }: LivePreviewProps) {
    const [selectedPort, setSelectedPort] = useState<string>('');
    const [pathInput, setPathInput] = useState<string>('/');
    const [directPath, setDirectPath] = useState<string>('/');
    const [directRefreshKey, setDirectRefreshKey] = useState<number>(0);
    const [mode, setMode] = useState<'proxy' | 'direct'>('proxy');
    const [iframeUrl, setIframeUrl] = useState<string>('');
    const [previewSession, setPreviewSession] = useState<PreviewSession | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const pathRef = useRef(pathInput);
    pathRef.current = pathInput;
    const localhost = useSyncExternalStore(
        subscribeLocalhost,
        getLocalhostSnapshot,
        getLocalhostServerSnapshot
    );
    const isDirectAvailable = allowDirect === undefined ? localhost : allowDirect;

    const ports = useMemo(() => workspace?.ports || {}, [workspace?.ports]);
    const availablePorts = useMemo(() => Object.keys(ports).sort(), [ports]);
    const preferredPort = useMemo(() => {
        return ['3000', '5173', '8000', '8080', '5000'].find((p) => availablePorts.includes(p))
            || availablePorts[0]
            || '';
    }, [availablePorts]);

    const effectivePort = selectedPort && availablePorts.includes(selectedPort)
        ? selectedPort
        : preferredPort;

    const mappedPort = effectivePort ? workspace?.ports?.[effectivePort] : undefined;
    const normalizedDirectPath = directPath.startsWith('/') ? directPath : `/${directPath}`;
    const directRefresh = directRefreshKey
        ? `${normalizedDirectPath.includes('?') ? '&' : '?'}__preview_refresh=${directRefreshKey}`
        : '';
    const directUrl = mode === 'direct' && mappedPort
        ? `http://127.0.0.1:${mappedPort}${normalizedDirectPath}${directRefresh}`
        : '';
    const displayUrl = mode === 'direct' ? directUrl : iframeUrl;

    const getProxyUrl = useCallback((port: string, path: string, token: string) => {
        if (!workspace?.id || !port || !token) return '';
        const cleanPath = path.replace(/^\/+/, '');
        return `${API_BASE_URL}/workspace/${workspace.id}/proxy/${token}/${port}/${cleanPath}`;
    }, [workspace?.id]);

    const loadPreview = useCallback(async (targetPath?: string, cacheBust = false) => {
        const path = targetPath ?? pathRef.current;
        if (!workspace?.id || workspace.status !== 'running' || !effectivePort) {
            setIframeUrl('');
            setPreviewSession(null);
            return;
        }

        setIsLoading(true);
        setLoadError(null);
        try {
            const data = await apiClient.getWorkspacePreviewToken(workspace.id, Number(effectivePort));
            let url = getProxyUrl(effectivePort, path, data.token);
            if (cacheBust) {
                url += `${url.includes('?') ? '&' : '?'}__preview_refresh=${Date.now()}`;
            }
            setPreviewSession({
                token: data.token,
                expiresAt: Date.now() + data.expires_in * 1000,
            });
            setIframeUrl(url);
        } catch (error) {
            setPreviewSession(null);
            setIframeUrl('');
            setLoadError(getErrorMessage(error, 'Could not start the preview session.'));
        } finally {
            setIsLoading(false);
        }
    }, [workspace?.id, workspace?.status, effectivePort, getProxyUrl]);

    // Load (or reload) when the pane opens, the workspace runs, or the port changes.
    useEffect(() => {
        if (!isVisible || mode === 'direct' || workspace?.status !== 'running') {
            if (workspace?.status !== 'running') {
                setPreviewSession(null);
                setIframeUrl('');
            }
            return;
        }
        void loadPreview();
    }, [isVisible, loadPreview, mode, workspace?.status]);

    // Refresh the short-lived token before it expires while running.
    useEffect(() => {
        if (!isVisible || mode === 'direct' || workspace?.status !== 'running' || !previewSession) return;
        const refreshIn = Math.max(5_000, previewSession.expiresAt - Date.now() - 60_000);
        const timer = window.setTimeout(() => void loadPreview(), refreshIn);
        return () => window.clearTimeout(timer);
    }, [isVisible, mode, previewSession, loadPreview, workspace?.status]);

    const handleRefresh = () => {
        if (mode === 'direct') {
            setDirectRefreshKey((value) => value + 1);
            return;
        }
        setIsLoading(true);
        setLoadError(null);
        void loadPreview(undefined, true);
    };

    const handleOpenExternal = () => {
        if (displayUrl) window.open(displayUrl, '_blank', 'noopener,noreferrer');
    };

    const handlePortChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
        setSelectedPort(event.target.value);
        setLoadError(null);
    };

    const handlePathKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            setLoadError(null);
            if (mode === 'direct') {
                setDirectPath(pathInput);
                setDirectRefreshKey((value) => value + 1);
            } else {
                void loadPreview(pathInput);
            }
        }
    };

    if (!isVisible) return null;

    return (
        <div className="flex h-full min-h-0 flex-1 flex-col border-l border-[#323663] bg-[#0E1019] text-[#EEF1FA]">
            {/* Toolbar (36px aligned with FileExplorer, EditorTabs, and Copilot headers) */}
            <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#323663] bg-[#0E1019] px-2.5">
                {/* Port Selector */}
                <div className="flex h-6 shrink-0 items-center gap-1.5 border border-[#323663] bg-[#07080D] px-2">
                    <span className="inline-block h-1.5 w-1.5 bg-[#34D399]" aria-hidden="true" />
                    <Server className="h-3 w-3 text-[#34D399]" />
                    {availablePorts.length > 0 ? (
                        <div className="relative flex items-center">
                            <select
                                value={effectivePort}
                                onChange={handlePortChange}
                                className="cursor-pointer appearance-none border-0 bg-transparent pr-4 font-mono text-[11px] font-semibold text-[#EEF1FA] outline-none"
                            >
                                {availablePorts.map((port) => (
                                    <option key={port} value={port} className="bg-[#0E1019] text-[#EEF1FA]">
                                        Port {port}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-0 h-3 w-3 text-[#9BA3BC]" />
                        </div>
                    ) : (
                        <span className="font-mono text-[11px] font-semibold text-[#666F8D]">No ports</span>
                    )}
                </div>

                {/* Address Bar */}
                <div className="flex h-6 min-w-0 flex-1 items-center gap-1.5 border border-[#323663] bg-[#07080D] px-2 text-xs text-[#9BA3BC] transition-colors focus-within:border-[#6366F1]">
                    <Lock className="h-3 w-3 shrink-0 text-[#34D399]" />
                    <span className="shrink-0 select-none font-mono text-[11px] text-[#666F8D]">sandbox:</span>
                    <input
                        type="text"
                        value={pathInput}
                        onChange={(event) => setPathInput(event.target.value)}
                        onKeyDown={handlePathKeyDown}
                        disabled={availablePorts.length === 0}
                        className="min-w-0 flex-1 border-0 bg-transparent font-mono text-[11px] text-[#EEF1FA] outline-none"
                        placeholder="/"
                    />
                </div>

                {/* Actions */}
                <div className="flex shrink-0 items-center gap-1">
                    {isDirectAvailable && (
                        <button
                            type="button"
                            aria-label={mode === 'direct' ? 'Use proxy mode' : 'Use direct mode'}
                            onClick={() => setMode((value) => (value === 'direct' ? 'proxy' : 'direct'))}
                            className={`inline-flex h-6 items-center border px-2 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                                mode === 'direct'
                                    ? 'border-[#6366F1] bg-[#6366F1] text-[#FFFFFF]'
                                    : 'border-[#323663] bg-[#07080D] text-[#9BA3BC] hover:border-[#6366F1] hover:text-[#EEF1FA]'
                            }`}
                            title={mode === 'direct' ? 'Switch to proxy mode' : 'Switch to direct mode (local HMR)'}
                        >
                            {mode === 'direct' ? 'Proxy' : 'Direct'}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleRefresh}
                        disabled={availablePorts.length === 0}
                        className="inline-flex h-6 w-6 items-center justify-center border border-[#323663] bg-[#07080D] text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA] disabled:pointer-events-none disabled:opacity-30"
                        title="Refresh"
                    >
                        <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin text-[#34D399]' : ''}`} />
                    </button>
                    <button
                        type="button"
                        onClick={handleOpenExternal}
                        disabled={!displayUrl}
                        className="inline-flex h-6 w-6 items-center justify-center border border-[#323663] bg-[#07080D] text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA] disabled:pointer-events-none disabled:opacity-30"
                        title="Open in new window"
                    >
                        <ExternalLink className="h-3 w-3" />
                    </button>
                </div>
            </div>

            {/* Iframe Viewport (Zero-White Dark Slate Container) */}
            <div className="relative min-h-0 flex-1 bg-[#181C32]">
                {availablePorts.length === 0 ? (
                    <div className="absolute inset-0 flex select-none flex-col items-center justify-center bg-[#181C32] p-6 text-center text-[#9BA3BC]">
                        <div className="mb-4 flex h-12 w-12 items-center justify-center border border-[#323862] bg-[#212645]">
                            <Globe className="h-6 w-6 text-[#93C5FD]" />
                        </div>
                        <h3 className="mb-1 font-display text-sm font-semibold text-[#EEF1FA]">Live Preview Idle</h3>
                        <p className="max-w-xs text-xs leading-relaxed text-[#9BA3BC]">
                            No web servers detected. Run your app inside the sandbox terminal:
                        </p>
                        <div className="mt-3 border border-[#323862] bg-[#090B12] px-3 py-2 text-left font-mono text-[11px] text-[#34D399]">
                            npm run dev<br />
                            # or python -m http.server 8000
                        </div>
                        <div className="mt-6 flex items-center gap-1.5 font-mono text-[10px] text-[#666F8D]">
                            <Info className="h-3 w-3" />
                            <span>Preview supports ports 3000, 5000, 5173, 8000, 8080</span>
                        </div>
                    </div>
                ) : displayUrl || loadError ? (
                    <>
                        {displayUrl && (
                            <iframe
                                ref={iframeRef}
                                src={displayUrl}
                                sandbox={mode === 'proxy' ? 'allow-scripts allow-forms allow-popups allow-modals allow-downloads' : undefined}
                                className="w-full h-full border-none"
                                onLoad={() => setIsLoading(false)}
                                onError={() => {
                                    setIsLoading(false);
                                    setLoadError('The preview could not be loaded.');
                                }}
                            />
                        )}
                        {isLoading && (
                            <div className="absolute inset-0 flex items-center justify-center bg-[#07080D]/70">
                                <RefreshCw className="h-8 w-8 animate-spin text-[#6366F1]" />
                            </div>
                        )}
                        {loadError && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#181C32] p-6 text-center">
                                <AlertCircle className="mb-3 h-10 w-10 text-[#FF5543]" />
                                <h3 className="mb-1 font-display text-sm font-semibold text-[#EEF1FA]">
                                    Failed to Connect
                                </h3>
                                <p className="max-w-xs text-xs leading-relaxed text-[#9BA3BC]">
                                    {loadError}
                                </p>
                                <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#9BA3BC]">
                                    Make sure your dev server is running on port{' '}
                                    <span className="font-mono font-semibold text-[#EEF1FA]">{effectivePort}</span>{' '}
                                    inside the terminal.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleRefresh}
                                    className="mt-4 bg-[#6366F1] px-3 py-1.5 font-mono text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#7C3AED]"
                                >
                                    Retry Connection
                                </button>
                            </div>
                        )}
                    </>
                ) : null}
            </div>
        </div>
    );
}
