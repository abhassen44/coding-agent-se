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
        <div className="flex h-full min-h-0 flex-1 flex-col border-l border-white/[0.08] bg-[#0B0B0B] text-[#F5F5F5]">
            {/* Toolbar (36px aligned with FileExplorer, EditorTabs, and Copilot headers) */}
            <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0B0B0B] px-2.5">
                {/* Port Selector */}
                <div className="flex h-6 shrink-0 items-center gap-1.5 rounded border border-white/[0.12] bg-[#141414] px-2">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#2CE890]" aria-hidden="true" />
                    <Server className="h-3 w-3 text-[#2CE890]" />
                    {availablePorts.length > 0 ? (
                        <div className="relative flex items-center">
                            <select
                                value={effectivePort}
                                onChange={handlePortChange}
                                className="cursor-pointer appearance-none border-0 bg-transparent pr-4 font-mono text-[11px] font-semibold text-[#F5F5F5] outline-none"
                            >
                                {availablePorts.map((port) => (
                                    <option key={port} value={port} className="bg-[#141414] text-[#F5F5F5]">
                                        Port {port}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-0 h-3 w-3 text-[#F5F5F5]/60" />
                        </div>
                    ) : (
                        <span className="font-mono text-[11px] font-semibold text-[#F5F5F5]/45">No ports</span>
                    )}
                </div>

                {/* Address Bar */}
                <div className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded border border-white/[0.12] bg-[#090802] px-2 text-xs text-[#F5F5F5]/60 transition-colors focus-within:border-[#C2EAE0]">
                    <Lock className="h-3 w-3 shrink-0 text-[#2CE890]" />
                    <span className="shrink-0 select-none font-mono text-[11px] text-[#F5F5F5]/45">sandbox:</span>
                    <input
                        type="text"
                        value={pathInput}
                        onChange={(event) => setPathInput(event.target.value)}
                        onKeyDown={handlePathKeyDown}
                        disabled={availablePorts.length === 0}
                        className="min-w-0 flex-1 border-0 bg-transparent font-mono text-[11px] text-[#F5F5F5] outline-none"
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
                            className={`inline-flex h-6 items-center rounded border px-2 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                                mode === 'direct'
                                    ? 'border-[#C2EAE0] bg-[#C2EAE0] text-[#090802]'
                                    : 'border-white/[0.12] bg-[#141414] text-[#F5F5F5]/65 hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]'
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
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/[0.12] bg-[#141414] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5] disabled:pointer-events-none disabled:opacity-30"
                        title="Refresh"
                    >
                        <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin text-[#C2EAE0]' : ''}`} />
                    </button>
                    <button
                        type="button"
                        onClick={handleOpenExternal}
                        disabled={!displayUrl}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/[0.12] bg-[#141414] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5] disabled:pointer-events-none disabled:opacity-30"
                        title="Open in new window"
                    >
                        <ExternalLink className="h-3 w-3" />
                    </button>
                </div>
            </div>

            {/* Iframe Viewport */}
            <div className="relative min-h-0 flex-1 bg-[#090802]">
                {availablePorts.length === 0 ? (
                    <div className="absolute inset-0 flex select-none flex-col items-center justify-center bg-[#090802] p-6 text-center text-[#F5F5F5]/65">
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.12] bg-[#141414]">
                            <Globe className="h-6 w-6 text-[#C2EAE0]" />
                        </div>
                        <h3 className="mb-1 font-display text-sm font-semibold text-[#F5F5F5]">Live Preview Idle</h3>
                        <p className="max-w-xs text-xs leading-relaxed text-[#F5F5F5]/60">
                            No web servers detected. Run your app inside the sandbox terminal:
                        </p>
                        <div className="mt-3 rounded-lg border border-white/[0.08] bg-[#141414] px-3 py-2 text-left font-mono text-[11px] text-[#2CE890]">
                            npm run dev<br />
                            # or python -m http.server 8000
                        </div>
                        <div className="mt-6 flex items-center gap-1.5 font-mono text-[10px] text-[#F5F5F5]/45">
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
                            <div className="absolute inset-0 flex items-center justify-center bg-[#090802]/70">
                                <RefreshCw className="h-8 w-8 animate-spin text-[#C2EAE0]" />
                            </div>
                        )}
                        {loadError && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090802] p-6 text-center">
                                <AlertCircle className="mb-3 h-10 w-10 text-[#FF4D55]" />
                                <h3 className="mb-1 font-display text-sm font-semibold text-[#F5F5F5]">
                                    Failed to Connect
                                </h3>
                                <p className="max-w-xs text-xs leading-relaxed text-[#F5F5F5]/60">
                                    {loadError}
                                </p>
                                <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#F5F5F5]/60">
                                    Make sure your dev server is running on port{' '}
                                    <span className="font-mono font-semibold text-[#F5F5F5]">{effectivePort}</span>{' '}
                                    inside the terminal.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleRefresh}
                                    className="mt-4 rounded-lg bg-[#C2EAE0] px-3 py-1.5 font-mono text-xs font-semibold text-[#090802] transition-colors hover:bg-[#D4F2EA]"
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
