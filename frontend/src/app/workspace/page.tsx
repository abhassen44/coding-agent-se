'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowUpRight, FolderGit2, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { MonoBadge, MonoBadgeVariant } from '@/components/ui';
import {
    CometCard,
    DarkGradientBg,
    GlyphMatrix,
    StatusBarPill,
} from '@/components/motion';
import { RuntimeOrb3D } from '@/components/three/RuntimeOrb3D';
import { apiClient, WorkspaceResponse } from '@/lib/api';

const STATUS_BADGE: Record<string, { variant: MonoBadgeVariant; label: string; pulse?: boolean }> = {
    running: { variant: 'emerald', label: 'RUNNING', pulse: true },
    stopped: { variant: 'periwinkle', label: 'STOPPED' },
    creating: { variant: 'amber', label: 'CREATING', pulse: true },
    starting: { variant: 'amber', label: 'STARTING', pulse: true },
    error: { variant: 'vermilion', label: 'ERROR' },
};

export default function WorkspaceListPage() {
    const router = useRouter();
    const [workspaces, setWorkspaces] = useState<WorkspaceResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

    const loadWorkspaces = async () => {
        setLoading(true);
        try {
            const data = await apiClient.listWorkspaces();
            setWorkspaces(data.workspaces);
        } catch (err) {
            console.error('Failed to load workspaces:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadWorkspaces();
    }, []);

    const handleDelete = async (e: React.MouseEvent, id: number) => {
        e.stopPropagation();
        if (confirmDeleteId !== id) {
            setConfirmDeleteId(id);
            return;
        }
        setDeletingId(id);
        setConfirmDeleteId(null);
        try {
            await apiClient.destroyWorkspace(id);
            setWorkspaces((prev) => prev.filter((ws) => ws.id !== id));
        } catch (err) {
            console.error('Failed to delete workspace:', err);
        } finally {
            setDeletingId(null);
        }
    };

    const cancelConfirm = (e: React.MouseEvent) => {
        e.stopPropagation();
        setConfirmDeleteId(null);
    };

    const runningCount = workspaces.filter((w) => w.status === 'running').length;
    const stoppedCount = workspaces.filter((w) => w.status === 'stopped').length;

    return (
        <div className="min-h-[calc(100vh-3.5rem)] bg-[#05060B] text-[#EEF1FA]">
            <DarkGradientBg className="border-b border-slate-400/15">
                <div className="mx-auto max-w-[1360px] px-6 pb-8 pt-9">
                    <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
                        <div>
                            <StatusBarPill
                                label="DOCKER SANDBOXES // WORKSPACE FLEET"
                                detail={`${runningCount} active container${runningCount === 1 ? '' : 's'}`}
                                status={runningCount > 0 ? 'online' : 'idle'}
                            />
                            <h1 className="mt-4 font-display text-3xl font-medium tracking-tight text-[#EEF1FA] lg:text-4xl">
                                Workspaces
                            </h1>
                            <p className="mt-1.5 max-w-2xl text-sm text-[#9BA3BC]">
                                Isolated containerized IDE environments with split preview, XTerm, and coding agent.
                            </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                            <Link
                                href="/repository"
                                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6366F1] px-4 font-mono text-xs font-semibold text-[#EEF1FA] shadow-[0_0_24px_rgba(99,102,241,0.35)] transition-colors hover:bg-[#7C3AED]"
                            >
                                + New from Repository
                            </Link>
                        </div>
                    </div>

                    <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="flex items-end justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/85 p-4 backdrop-blur-md">
                            <div>
                                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                                    PROVISIONED SANDBOXES
                                </div>
                                <div className="mt-2 font-mono text-2xl font-semibold text-[#EEF1FA]">
                                    {workspaces.length}
                                </div>
                                <MonoBadge variant="indigo" className="mt-2">
                                    FLEET
                                </MonoBadge>
                            </div>
                            <GlyphMatrix accent="indigo" bars={[36, 54, 48, 72, 62, 85, 68]} />
                        </div>

                        <div className="flex items-end justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/85 p-4 backdrop-blur-md">
                            <div>
                                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                                    RUNNING CONTAINERS
                                </div>
                                <div className="mt-2 font-mono text-2xl font-semibold text-[#34D399]">
                                    {runningCount}
                                </div>
                                <MonoBadge variant="emerald" pulseDot={runningCount > 0} className="mt-2">
                                    LIVE
                                </MonoBadge>
                            </div>
                            <GlyphMatrix accent="emerald" bars={[48, 78, 64, 92, 82, 95, 76]} />
                        </div>

                        <div className="flex items-end justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/85 p-4 backdrop-blur-md">
                            <div>
                                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                                    STOPPED CONTAINERS
                                </div>
                                <div className="mt-2 font-mono text-2xl font-semibold text-[#93C5FD]">
                                    {stoppedCount}
                                </div>
                                <MonoBadge variant="periwinkle" className="mt-2">
                                    PAUSED
                                </MonoBadge>
                            </div>
                            <GlyphMatrix accent="cyan" bars={[28, 44, 34, 58, 40, 62, 46]} />
                        </div>

                        <div className="flex items-end justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/85 p-4 backdrop-blur-md">
                            <div>
                                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                                    CONTAINER RUNTIME
                                </div>
                                <div className="mt-2 font-mono text-2xl font-semibold text-[#EEF1FA]">
                                    DOCKER
                                </div>
                                <MonoBadge variant="emerald" className="mt-2">
                                    SECCOMP
                                </MonoBadge>
                            </div>
                            <RuntimeOrb3D status={runningCount > 0 ? 'running' : 'stopped'} size="md" />
                        </div>
                    </div>
                </div>
            </DarkGradientBg>

            <div className="mx-auto max-w-[1360px] px-6 py-10">
                <div className="mb-5 flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                        01 // SANDBOX ENVIRONMENTS ({workspaces.length})
                    </span>
                    <button
                        type="button"
                        onClick={() => void loadWorkspaces()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/15 bg-[#0E111A] px-3 py-1.5 font-mono text-[11px] text-[#93C5FD] transition-colors hover:border-[#22D3EE]/50 hover:text-[#22D3EE]"
                    >
                        <RefreshCw className="h-3 w-3" />
                        Refresh Fleet
                    </button>
                </div>

                {loading ? (
                    <div className="flex items-center justify-center rounded-xl border border-slate-400/15 bg-[#0E111A]/90 py-20">
                        <Loader2 className="h-7 w-7 animate-spin text-[#6366F1]" />
                    </div>
                ) : workspaces.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-400/15 bg-[#0E111A]/90 px-6 py-20 text-center">
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-400/20 bg-[#151A28] text-[#93C5FD]">
                            <FolderGit2 className="h-6 w-6" />
                        </div>
                        <h3 className="font-display text-lg font-medium text-[#EEF1FA]">
                            No Workspaces Provisioned
                        </h3>
                        <p className="mt-1.5 max-w-md text-sm text-[#9BA3BC]">
                            Open any indexed repository and click &ldquo;Open Workspace&rdquo; to spin up an isolated Docker IDE.
                        </p>
                        <Link
                            href="/repository"
                            className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[#6366F1] px-4 font-mono text-xs font-semibold text-[#EEF1FA] shadow-[0_0_24px_rgba(99,102,241,0.35)] transition-colors hover:bg-[#7C3AED]"
                        >
                            Browse Repositories -&gt;
                        </Link>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {workspaces.map((ws) => {
                            const badge = STATUS_BADGE[ws.status] || {
                                variant: 'periwinkle' as MonoBadgeVariant,
                                label: ws.status.toUpperCase(),
                            };

                            return (
                                <CometCard
                                    key={ws.id}
                                    onClick={() => router.push(`/workspace/${ws.id}`)}
                                    className="group flex flex-col justify-between"
                                >
                                    <div className="flex h-full flex-col justify-between">
                                        <div>
                                            <div className="flex items-center justify-between border-b border-slate-400/15 bg-[#151A28]/75 px-4 py-3">
                                                <div className="flex items-center gap-2.5">
                                                    <RuntimeOrb3D status={ws.status} size="sm" />
                                                    <MonoBadge variant={badge.variant} pulseDot={badge.pulse}>
                                                        {badge.label}
                                                    </MonoBadge>
                                                </div>
                                                <span className="font-mono text-[10px] text-[#9BA3BC]">
                                                    WS #{ws.id}
                                                </span>
                                            </div>

                                            <div className="p-4">
                                                <h2 className="truncate font-display text-lg font-medium tracking-tight text-[#EEF1FA] group-hover:text-[#22D3EE]">
                                                    {ws.name}
                                                </h2>
                                                <div className="mt-2 space-y-1 font-mono text-[11px] text-[#9BA3BC]">
                                                    <div className="truncate">IMAGE: {ws.base_image}</div>
                                                    <div>
                                                        CREATED: {new Date(ws.created_at).toLocaleDateString()}
                                                    </div>
                                                </div>

                                                {ws.error_message ? (
                                                    <div className="mt-3 rounded-lg border border-[#FF5543]/60 bg-[#FF5543]/15 px-3 py-2 font-mono text-[11px] text-[#FFB4A9]">
                                                        {ws.error_message}
                                                    </div>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div
                                            className="flex items-center justify-between gap-2 border-t border-slate-400/15 bg-[#090B12]/90 px-4 py-3"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            {confirmDeleteId === ws.id ? (
                                                <div className="flex w-full items-center justify-between gap-2">
                                                    <span className="flex items-center gap-1 font-mono text-[11px] text-[#FFB4A9]">
                                                        <AlertCircle className="h-3.5 w-3.5 text-[#FF5543]" />
                                                        Confirm destroy?
                                                    </span>
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => void handleDelete(e, ws.id)}
                                                            className="rounded-md bg-[#FF5543] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#EEF1FA] hover:bg-[#E04332]"
                                                        >
                                                            Delete
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={cancelConfirm}
                                                            className="rounded-md border border-slate-400/20 bg-[#151A28] px-2.5 py-1 font-mono text-[10px] uppercase text-[#9BA3BC] hover:text-[#EEF1FA]"
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : deletingId === ws.id ? (
                                                <div className="flex w-full items-center justify-center py-0.5">
                                                    <Loader2 className="h-4 w-4 animate-spin text-[#FF5543]" />
                                                </div>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => void handleDelete(e, ws.id)}
                                                        title="Delete workspace"
                                                        aria-label={`Delete ${ws.name}`}
                                                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-400/20 text-[#9BA3BC] transition-colors hover:border-[#FF5543] hover:text-[#FF5543]"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => router.push(`/workspace/${ws.id}`)}
                                                        className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-3 font-mono text-[11px] font-medium uppercase tracking-wider text-[#EEF1FA] shadow-[0_0_16px_rgba(99,102,241,0.3)] transition-colors hover:bg-[#7C3AED]"
                                                    >
                                                        <span>Open IDE</span>
                                                        <ArrowUpRight className="h-3.5 w-3.5" />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </CometCard>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
