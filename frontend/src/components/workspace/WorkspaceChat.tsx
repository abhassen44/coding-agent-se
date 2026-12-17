'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
    AgentAction,
    AgentProvider,
    AgentStreamEvent,
    apiClient,
    ConversationListItem,
    ConversationMessage,
} from '@/lib/api';
import {
    ChevronDown,
    Clock3,
    Cpu,
    Loader2,
    Plus,
    RotateCcw,
    RotateCw,
    ShieldAlert,
    Sparkles,
    Square,
    Trash2,
    XCircle,
} from 'lucide-react';
import { ToolExecutionCard } from '@/components/ui';
import { BorderBeam } from '@/components/motion';

interface ToolCallCard {
    name: string;
    args: Record<string, unknown>;
    status: 'running' | 'done' | 'error';
    output?: string;
}

interface AttachedFile {
    name: string;
    fileType: string;
    text: string;
    charCount: number;
    truncated: boolean;
    status: 'extracting' | 'ready' | 'error';
    error?: string;
}

interface ChatMessage {
    role: 'user' | 'agent';
    content: string;
    actions?: AgentAction[];
    modelUsed?: string;
    tokensApprox?: number;
    toolCalls?: ToolCallCard[];
}

interface WorkspaceChatProps {
    workspaceId: number;
    isVisible: boolean;
    activeFilePath?: string | null;
    openFilePaths?: string[];
    onFileChanged?: (
        changedPaths?: string[],
        options?: { refreshOpenEditors?: boolean }
    ) => void | Promise<void>;
}

const PROVIDER_OPTIONS: Array<{ value: AgentProvider; label: string }> = [
    { value: 'auto', label: 'Auto' },
    { value: 'gemini', label: 'Gemini 3.8 Flash (Free)' },
    { value: 'gemini-hydrogen', label: 'Gemini 4 Hydrogen (Free)' },
    { value: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (Free)' },
    { value: 'gemini-flash-lite', label: 'Gemini 3.5 Flash-Lite (Free)' },
    { value: 'gemma4', label: 'Gemma 4 31B (Gemini Free)' },
    { value: 'gemma4-26b', label: 'Gemma 4 26B (Gemini Free)' },
    { value: 'openrouter-free', label: 'OpenRouter Auto (Free)' },
    { value: 'or-nemotron-ultra', label: 'Nemotron 3 Ultra (OpenRouter Free)' },
    { value: 'or-nemotron-lightning', label: 'Nemotron 3.5 Lightning (OpenRouter Free)' },
    { value: 'or-muse-ember', label: 'Muse Ember 1.1 (OpenRouter Free)' },
    { value: 'groq-gpt-oss-120b', label: 'GPT-OSS 120B (Groq Free)' },
    { value: 'groq-qwen3.8-27b', label: 'Qwen 3.8 27B (Groq Free)' },
    { value: 'qwen', label: 'Qwen 3.5 (Local)' },
];

export const WorkspaceChat: React.FC<WorkspaceChatProps> = ({
    workspaceId,
    isVisible,
    activeFilePath,
    openFilePaths = [],
    onFileChanged,
}) => {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isStreaming, setIsStreaming] = useState(false);
    const [streamingContent, setStreamingContent] = useState('');
    const [streamingTools, setStreamingTools] = useState<ToolCallCard[]>([]);
    const [streamingModel, setStreamingModel] = useState('');
    const [conversationId, setConversationId] = useState<number | null>(null);
    const [showHistory, setShowHistory] = useState(false);
    const [conversations, setConversations] = useState<ConversationListItem[]>([]);
    const [isHistoryLoading, setIsHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState<string | null>(null);
    const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
    const [pendingApproval, setPendingApproval] = useState<{
        run_id: string;
        approval_id: string;
        tool_name: string;
        args: Record<string, unknown>;
        category?: string;
        reason: string;
        risk: string;
    } | null>(null);
    const [isSubmittingApproval, setIsSubmittingApproval] = useState(false);
    const [approvalMode, setApprovalMode] = useState<'interactive' | 'auto_all'>('interactive');
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const [isApplyingUndoRedo, setIsApplyingUndoRedo] = useState(false);
    const [undoNotice, setUndoNotice] = useState<string | null>(null);
    const [contextResetNotice, setContextResetNotice] = useState<string | null>(null);

    const [provider, setProvider] = useState<AgentProvider>('gemini');
    const isStreamingRef = useRef(false);
    const abortControllerRef = useRef<AbortController | null>(null);
    const activeRunIdRef = useRef<string | null>(null);
    const lastSeqRef = useRef<number>(0);
    const streamingContentRef = useRef('');
    const streamingToolsRef = useRef<ToolCallCard[]>([]);
    const onFileChangedRef = useRef(onFileChanged);
    onFileChangedRef.current = onFileChanged;
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const historyPanelRef = useRef<HTMLDivElement>(null);
    const historyButtonRef = useRef<HTMLButtonElement>(null);

    const clearStreamingState = useCallback(() => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        activeRunIdRef.current = null;
        lastSeqRef.current = 0;
        setStreamingContent('');
        streamingContentRef.current = '';
        setStreamingTools([]);
        streamingToolsRef.current = [];
        setStreamingModel('');
        setPendingApproval(null);
        setIsSubmittingApproval(false);
        setIsStreaming(false);
        isStreamingRef.current = false;
    }, []);

    const mapConversationMessages = useCallback((conversationMessages: ConversationMessage[]): ChatMessage[] => {
        const mapped: ChatMessage[] = [];
        let pendingTools: ToolCallCard[] = [];

        for (const message of conversationMessages) {
            if (message.role === 'tool_summary') {
                pendingTools.push({
                    name: String(message.metadata_json?.tool_name || 'tool'),
                    args: {},
                    status: 'done',
                    output: String(message.metadata_json?.full_output || message.content || ''),
                });
                continue;
            }

            if (message.role === 'user') {
                pendingTools = [];
                mapped.push({ role: 'user', content: message.content });
                continue;
            }

            const inlineTools: ToolCallCard[] = message.metadata_json?.tool_name
                ? [{
                    name: String(message.metadata_json.tool_name),
                    args: {},
                    status: 'done',
                    output: String(message.metadata_json.full_output || ''),
                }]
                : [];
            const toolCalls = [...pendingTools, ...inlineTools];
            pendingTools = [];

            mapped.push({
                role: 'agent',
                content: message.content,
                toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            });
        }

        return mapped;
    }, []);

    const refreshConversations = useCallback(async () => {
        setIsHistoryLoading(true);
        setHistoryError(null);
        try {
            const res = await apiClient.listConversations(workspaceId);
            setConversations(res.conversations);
            return res.conversations;
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to load conversations';
            setHistoryError(message);
            throw error;
        } finally {
            setIsHistoryLoading(false);
        }
    }, [workspaceId]);

    const loadConversation = useCallback(async (nextConversationId: number) => {
        clearStreamingState();
        const msgRes = await apiClient.getConversationMessages(nextConversationId, 50);
        const loaded = mapConversationMessages(msgRes.messages);
        setMessages(loaded);
        setConversationId(nextConversationId);
        setShowHistory(false);
    }, [clearStreamingState, mapConversationMessages]);

    const handleStreamEvent = useCallback((event: AgentStreamEvent) => {
        if (typeof event.run_id === 'string' && event.run_id) {
            activeRunIdRef.current = event.run_id;
        }
        if (typeof event.seq_id === 'number') {
            if (event.seq_id <= lastSeqRef.current) return;
            lastSeqRef.current = event.seq_id;
        }

        switch (event.type) {
            case 'status':
                setStreamingModel(event.model || '');
                break;
            case 'context_reset':
                setContextResetNotice(
                    `Context reset #${event.reset_count} (${event.steps_completed} steps preserved)`
                );
                break;
            case 'heartbeat':
                break;
            case 'approval_required':
                setPendingApproval({
                    run_id: event.run_id,
                    approval_id: event.approval_id,
                    tool_name: event.tool_name,
                    args: event.args,
                    category: event.category,
                    reason: event.reason,
                    risk: event.risk,
                });
                setIsSubmittingApproval(false);
                break;
            case 'token':
                streamingContentRef.current += event.content;
                setStreamingContent(streamingContentRef.current);
                break;
            case 'tool_start': {
                setPendingApproval(null);
                const newTool: ToolCallCard = { name: event.name, args: event.args, status: 'running' };
                streamingToolsRef.current = [...streamingToolsRef.current, newTool];
                setStreamingTools(streamingToolsRef.current);
                break;
            }
            case 'tool_result': {
                let matched = false;
                streamingToolsRef.current = streamingToolsRef.current.map((tool) => {
                    if (!matched && tool.name === event.name && tool.status === 'running') {
                        matched = true;
                        return { ...tool, status: 'done' as const, output: event.output };
                    }
                    return tool;
                });
                setStreamingTools(streamingToolsRef.current);
                break;
            }
            case 'done':
            case 'cancelled': {
                if (!isStreamingRef.current && !streamingContentRef.current && streamingToolsRef.current.length === 0) {
                    break;
                }
                const finalContent = streamingContentRef.current;
                const finalTools = streamingToolsRef.current;
                const fallbackText = event.type === 'cancelled' ? '(Generation stopped)' : 'Agent completed.';
                setMessages((prev) => [
                    ...prev,
                    {
                        role: 'agent',
                        content: finalContent || fallbackText,
                        modelUsed: event.model_used,
                        tokensApprox: event.context_tokens_approx,
                        toolCalls: finalTools.length > 0 ? finalTools : undefined,
                    },
                ]);
                setStreamingContent('');
                streamingContentRef.current = '';
                setStreamingTools([]);
                streamingToolsRef.current = [];
                setStreamingModel('');
                setPendingApproval(null);
                setIsSubmittingApproval(false);
                setIsStreaming(false);
                isStreamingRef.current = false;
                abortControllerRef.current = null;
                activeRunIdRef.current = null;
                lastSeqRef.current = 0;
                if (typeof event.can_undo === 'boolean') setCanUndo(event.can_undo);
                if (typeof event.can_redo === 'boolean') setCanRedo(event.can_redo);
                setAttachedFiles((prev) =>
                    prev.some((file) => file.status === 'ready')
                        ? prev.filter((file) => file.status !== 'ready')
                        : prev
                );
                if (event.conversation_id) {
                    setConversationId(event.conversation_id);
                    void refreshConversations();
                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('conversation-updated'));
                    }
                }
                if (event.actions && event.actions.length > 0) {
                    const changedPaths = event.actions
                        .filter((action): action is AgentAction & { path: string } =>
                            ['file_edit', 'file_create', 'file_delete'].includes(action.type) && typeof action.path === 'string'
                        )
                        .map((action) => {
                            let cleaned = action.path;
                            if (cleaned.startsWith('/workspace/')) cleaned = cleaned.replace('/workspace/', '');
                            if (cleaned.startsWith('./')) cleaned = cleaned.substring(2);
                            if (cleaned.startsWith('/')) cleaned = cleaned.substring(1);
                            return cleaned;
                        })
                        .filter((path) => path.length > 0);
                    const refreshOpenEditors = event.actions.some((action) => action.type === 'run_command');
                    if ((changedPaths.length > 0 || refreshOpenEditors) && onFileChangedRef.current) {
                        void onFileChangedRef.current(
                            changedPaths.length > 0 ? changedPaths : undefined,
                            { refreshOpenEditors }
                        );
                    }
                }
                break;
            }
            case 'error': {
                const errContent = streamingContentRef.current;
                const errTools = streamingToolsRef.current;
                setMessages((prev) => [
                    ...prev,
                    {
                        role: 'agent',
                        content: errContent || `[ERROR] ${event.message}`,
                        toolCalls: errTools.length > 0 ? errTools : undefined,
                    },
                ]);
                setStreamingContent('');
                streamingContentRef.current = '';
                setStreamingTools([]);
                streamingToolsRef.current = [];
                setStreamingModel('');
                setPendingApproval(null);
                setIsSubmittingApproval(false);
                setIsStreaming(false);
                isStreamingRef.current = false;
                abortControllerRef.current = null;
                activeRunIdRef.current = null;
                lastSeqRef.current = 0;
                break;
            }
        }
    }, [refreshConversations]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await refreshConversations();
                if (cancelled) return;
                if (res.length > 0) {
                    const latestConversation = res[0];
                    const msgRes = await apiClient.getConversationMessages(latestConversation.id, 50);
                    if (cancelled) return;
                    setMessages(mapConversationMessages(msgRes.messages));
                    setConversationId(latestConversation.id);
                } else {
                    setMessages([]);
                    setConversationId(null);
                }
            } catch (err) {
                console.warn('Failed to load conversation history:', err);
            }

            try {
                if (
                    !cancelled
                    && typeof apiClient.getActiveWorkspaceRun === 'function'
                    && typeof apiClient.streamAgentRunReplay === 'function'
                ) {
                    const activeRun = await apiClient.getActiveWorkspaceRun(workspaceId);
                    if (!cancelled && activeRun && !isStreamingRef.current) {
                        activeRunIdRef.current = activeRun.run_id;
                        lastSeqRef.current = 0;
                        setIsStreaming(true);
                        isStreamingRef.current = true;
                        setStreamingContent('');
                        streamingContentRef.current = '';
                        setStreamingTools([]);
                        streamingToolsRef.current = [];
                        setStreamingModel(activeRun.model_used || '');
                        if (activeRun.conversation_id) {
                            setConversationId(activeRun.conversation_id);
                        }
                        abortControllerRef.current = apiClient.streamAgentRunReplay(
                            activeRun.run_id,
                            0,
                            handleStreamEvent,
                            (error: Error) => {
                                setMessages((prev) => [...prev, { role: 'agent', content: `Error: ${error.message}` }]);
                                clearStreamingState();
                            },
                            () => { /* SSE replay stream closed */ }
                        );
                    }
                }
            } catch (err) {
                console.warn('Failed to recover active workspace run:', err);
            }
        })();
        return () => {
            cancelled = true;
            abortControllerRef.current?.abort();
        };
    }, [clearStreamingState, handleStreamEvent, mapConversationMessages, refreshConversations, workspaceId]);

    const refreshCheckpointStatus = useCallback(async () => {
        if (typeof apiClient.getWorkspaceCheckpoints !== 'function') return;
        try {
            const st = await apiClient.getWorkspaceCheckpoints(workspaceId);
            setCanUndo(Boolean(st.can_undo));
            setCanRedo(Boolean(st.can_redo));
        } catch {
            // Optional checkpoint polling — keep quiet if container stopped/unavailable
        }
    }, [workspaceId]);

    useEffect(() => {
        void refreshCheckpointStatus();
    }, [refreshCheckpointStatus]);

    const contextFilePaths = (() => {
        const paths = [activeFilePath, ...openFilePaths].filter(
            (path): path is string => Boolean(path)
        );
        const unique = Array.from(new Set(paths));
        return unique.length > 0 ? unique.slice(0, 8) : undefined;
    })();

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, streamingContent, streamingTools]);

    useEffect(() => {
        if (isVisible) {
            inputRef.current?.focus();
        }
    }, [isVisible]);

    const handleStop = useCallback(() => {
        const activeRunId = activeRunIdRef.current;
        if (activeRunId && typeof apiClient.stopAgentRun === 'function') {
            void apiClient.stopAgentRun(activeRunId).catch(() => {
                // Ignore best-effort stop failures on network/abort races
            });
        }
        const content = streamingContentRef.current;
        const tools = streamingToolsRef.current;
        if (content || tools.length > 0) {
            setMessages((prev) => [
                ...prev,
                {
                    role: 'agent',
                    content: content || '(Generation stopped)',
                    toolCalls: tools.length > 0 ? tools : undefined,
                },
            ]);
        }
        clearStreamingState();
        if (conversationId) {
            void refreshConversations();
        }
    }, [clearStreamingState, conversationId, refreshConversations]);

    const handleSend = useCallback(async () => {
        const prompt = input.trim();
        if (!prompt || isStreamingRef.current || attachedFiles.some((file) => file.status === 'extracting')) return;

        const readyFiles = attachedFiles.filter((file) => file.status === 'ready');
        const promptWithAttachments = readyFiles.length > 0
            ? `${prompt}\n\nAttached file context:\n${readyFiles.map((file) => {
                const typeLabel =
                    file.fileType === 'pdf' ? 'PDF' :
                        file.fileType === 'word' ? 'Word Doc' :
                            file.fileType === 'image' ? 'Image' : 'File';
                return `=== Attached ${typeLabel}: ${file.name} ===\n${file.text}\n=== End of ${file.name} ===`;
            }).join('\n\n')}`
            : prompt;

        setInput('');
        setMessages((prev) => [...prev, { role: 'user', content: prompt }]);
        setIsStreaming(true);
        isStreamingRef.current = true;
        setContextResetNotice(null);
        activeRunIdRef.current = null;
        lastSeqRef.current = 0;
        setStreamingContent('');
        streamingContentRef.current = '';
        setStreamingTools([]);
        streamingToolsRef.current = [];
        setStreamingModel('');

        const controller = apiClient.agentStream(
            {
                workspace_id: workspaceId,
                prompt: promptWithAttachments,
                conversation_id: conversationId ?? undefined,
                file_paths: contextFilePaths,
                provider,
                approval_mode: approvalMode,
            },
            handleStreamEvent,
            (error: Error) => {
                setMessages((prev) => [...prev, { role: 'agent', content: `Error: ${error.message}` }]);
                clearStreamingState();
            },
            () => { /* SSE stream closed — done handles finalization */ }
        );

        abortControllerRef.current = controller;
    }, [attachedFiles, approvalMode, clearStreamingState, contextFilePaths, conversationId, handleStreamEvent, input, provider, workspaceId]);

    const handleApprovalDecision = useCallback(async (decision: 'allow_once' | 'allow_session' | 'deny') => {
        if (!pendingApproval || isSubmittingApproval) return;
        setIsSubmittingApproval(true);
        try {
            await apiClient.approveAgentAction({
                run_id: pendingApproval.run_id,
                approval_id: pendingApproval.approval_id,
                decision,
            });
            setPendingApproval(null);
        } catch (err) {
            console.error('Failed to submit approval decision:', err);
        } finally {
            setIsSubmittingApproval(false);
        }
    }, [isSubmittingApproval, pendingApproval]);

    const handleUndo = useCallback(async () => {
        if (!canUndo || isStreamingRef.current || isApplyingUndoRedo) return;
        setIsApplyingUndoRedo(true);
        setUndoNotice(null);
        try {
            const res = await apiClient.undoWorkspaceChanges(workspaceId);
            setCanUndo(res.can_undo);
            setCanRedo(res.can_redo);
            setUndoNotice(res.message);
            if (res.restored && onFileChangedRef.current) {
                await onFileChangedRef.current(
                    res.changed_files.length > 0 ? res.changed_files : undefined,
                    { refreshOpenEditors: true }
                );
            }
        } catch (err) {
            setUndoNotice(err instanceof Error ? err.message : 'Undo failed');
        } finally {
            setIsApplyingUndoRedo(false);
        }
    }, [canUndo, isApplyingUndoRedo, workspaceId]);

    const handleRedo = useCallback(async () => {
        if (!canRedo || isStreamingRef.current || isApplyingUndoRedo) return;
        setIsApplyingUndoRedo(true);
        setUndoNotice(null);
        try {
            const res = await apiClient.redoWorkspaceChanges(workspaceId);
            setCanUndo(res.can_undo);
            setCanRedo(res.can_redo);
            setUndoNotice(res.message);
            if (res.restored && onFileChangedRef.current) {
                await onFileChangedRef.current(
                    res.changed_files.length > 0 ? res.changed_files : undefined,
                    { refreshOpenEditors: true }
                );
            }
        } catch (err) {
            setUndoNotice(err instanceof Error ? err.message : 'Redo failed');
        } finally {
            setIsApplyingUndoRedo(false);
        }
    }, [canRedo, isApplyingUndoRedo, workspaceId]);

    const handleClearHistory = useCallback(async () => {
        if (!conversationId) return;
        if (!confirm('Clear all chat history for this workspace?')) return;
        try {
            await apiClient.deleteConversation(conversationId);
            clearStreamingState();
            setMessages([]);
            setConversationId(null);
            setAttachedFiles([]);
            setShowHistory(false);
            setConversations((prev) => prev.filter((conversation) => conversation.id !== conversationId));
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('conversation-updated'));
            }
        } catch (err) {
            console.error('Failed to clear history:', err);
        }
    }, [clearStreamingState, conversationId]);

    const handleNewConversation = useCallback(() => {
        clearStreamingState();
        setMessages([]);
        setConversationId(null);
        setInput('');
        if (inputRef.current) {
            inputRef.current.style.height = 'auto';
        }
        setAttachedFiles([]);
        setShowHistory(false);
        setHistoryError(null);
    }, [clearStreamingState]);

    const handleToggleHistory = useCallback(async () => {
        const nextShowHistory = !showHistory;
        setShowHistory(nextShowHistory);
        if (nextShowHistory) {
            try { await refreshConversations(); } catch { /* surfaced in panel */ }
        }
    }, [refreshConversations, showHistory]);

    const handleSelectConversation = useCallback(async (nextConversationId: number) => {
        try {
            setAttachedFiles([]);
            await loadConversation(nextConversationId);
        } catch (error) {
            console.error('Failed to load conversation:', error);
        }
    }, [loadConversation]);

    const handleDeleteConversation = useCallback(async (conversation: ConversationListItem) => {
        try {
            await apiClient.deleteConversation(conversation.id);
            setConversations((prev) => prev.filter((item) => item.id !== conversation.id));
            if (conversation.id === conversationId) {
                clearStreamingState();
                setMessages([]);
                setConversationId(null);
                setAttachedFiles([]);
            }
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('conversation-updated'));
            }
        } catch (error) {
            console.error('Failed to delete conversation:', error);
        }
    }, [clearStreamingState, conversationId]);

    useEffect(() => {
        if (!showHistory) return;
        const handlePointerDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (historyPanelRef.current?.contains(target) || historyButtonRef.current?.contains(target)) return;
            setShowHistory(false);
        };
        document.addEventListener('mousedown', handlePointerDown);
        return () => document.removeEventListener('mousedown', handlePointerDown);
    }, [showHistory]);

    const formatConversationDate = useCallback((timestamp: string) => (
        new Date(timestamp).toLocaleString(undefined, {
            month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        })
    ), []);

    const handleFileAttach = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files || []);
        if (files.length === 0) return;
        event.target.value = '';
        for (const file of files) {
            const placeholder: AttachedFile = { name: file.name, fileType: 'unknown', text: '', charCount: 0, truncated: false, status: 'extracting' };
            setAttachedFiles((prev) => [...prev, placeholder]);
            try {
                const result = await apiClient.extractFileText(file);
                setAttachedFiles((prev) => prev.map((attachedFile) =>
                    attachedFile.name === file.name && attachedFile.status === 'extracting'
                        ? { ...attachedFile, name: result.filename, fileType: result.file_type, text: result.text, charCount: result.char_count, truncated: result.truncated, status: 'ready' as const }
                        : attachedFile
                ));
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Extraction failed';
                setAttachedFiles((prev) => prev.map((attachedFile) =>
                    attachedFile.name === file.name && attachedFile.status === 'extracting'
                        ? { ...attachedFile, status: 'error' as const, error: message }
                        : attachedFile
                ));
            }
        }
    }, []);

    const removeAttachedFile = useCallback((name: string) => {
        setAttachedFiles((prev) => prev.filter((file) => file.name !== name));
    }, []);

    return (
        <div
            data-lenis-prevent
            className={`flex h-full min-h-0 flex-1 flex-col overflow-hidden border-l border-white/[0.08] bg-[#0B0B0B] text-[#F5F5F5] ${isVisible ? '' : 'hidden'}`}
        >

            {/* ── Header (36px) ── */}
            <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0B0B0B] px-3">
                <div className="flex min-w-0 items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#C2EAE0]" />
                    <span className="whitespace-nowrap font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F5F5F5]">
                        AGENT COPILOT
                    </span>
                    {streamingModel && (
                        <span className="truncate rounded-md border border-[#2CE890]/40 bg-[#2CE890]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#2CE890]">
                            {streamingModel}
                        </span>
                    )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                    <button
                        type="button"
                        onClick={() => void handleUndo()}
                        disabled={!canUndo || isStreaming || isApplyingUndoRedo}
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.12] bg-[#141414] text-[#F5F5F5]/75 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5] disabled:cursor-not-allowed disabled:opacity-35"
                        title="Undo last agent checkpoint"
                        aria-label="Undo workspace changes"
                    >
                        <RotateCcw className="h-3 w-3" />
                    </button>

                    <button
                        type="button"
                        onClick={() => void handleRedo()}
                        disabled={!canRedo || isStreaming || isApplyingUndoRedo}
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.12] bg-[#141414] text-[#F5F5F5]/75 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5] disabled:cursor-not-allowed disabled:opacity-35"
                        title="Redo reverted checkpoint"
                        aria-label="Redo workspace changes"
                    >
                        <RotateCw className="h-3 w-3" />
                    </button>

                    <button
                        type="button"
                        onClick={handleNewConversation}
                        className="flex h-6 items-center gap-1 rounded-md border border-white/[0.12] bg-[#141414] px-2 font-mono text-[10px] text-[#F5F5F5]/70 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                        title="New conversation"
                        aria-label="Start a new conversation"
                    >
                        <Plus className="h-3 w-3" />
                        <span>New</span>
                    </button>

                    <button
                        ref={historyButtonRef}
                        type="button"
                        onClick={handleToggleHistory}
                        className={`flex h-6 w-6 items-center justify-center rounded-md border transition-colors ${
                            showHistory
                                ? 'border-[#C2EAE0]/60 bg-[#141414] text-[#C2EAE0]'
                                : 'border-white/[0.12] bg-[#141414] text-[#F5F5F5]/70 hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]'
                        }`}
                        title="Chat history"
                        aria-label="View chat history"
                    >
                        <Clock3 className="h-3 w-3" />
                    </button>

                    {conversationId && (
                        <button
                            type="button"
                            onClick={handleClearHistory}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.12] bg-[#141414] text-[#F5F5F5]/45 transition-colors hover:border-[#FF4D55] hover:bg-[#FF4D55]/15 hover:text-[#FF4D55]"
                            title="Clear chat history"
                            aria-label="Clear chat history"
                        >
                            <Trash2 className="h-3 w-3" />
                        </button>
                    )}
                </div>
            </div>

            {undoNotice && (
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#141414] px-3 py-1 font-mono text-[10px] text-[#C2EAE0]">
                    <span className="truncate">{undoNotice}</span>
                    <button
                        type="button"
                        onClick={() => setUndoNotice(null)}
                        className="text-[#F5F5F5]/50 hover:text-[#F5F5F5]"
                        aria-label="Dismiss checkpoint notice"
                    >
                        x
                    </button>
                </div>
            )}

            {/* Context files pills */}
            {contextFilePaths && contextFilePaths.length > 0 && (
                <div className="shrink-0 border-b border-white/[0.08] bg-[#090802] px-3 py-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {contextFilePaths.map((path) => (
                            <span
                                key={path}
                                className="max-w-[160px] truncate rounded border border-white/[0.1] bg-[#141414] px-2 py-0.5 font-mono text-[10px] text-[#C2EAE0]"
                                title={path}
                            >
                                Context: {path.split('/').pop() || path}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* Messages area wrapper */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#090802]">
                {showHistory && (
                    <div
                        ref={historyPanelRef}
                        className="absolute top-2 right-2 z-20 w-[300px] max-w-[calc(100%-1rem)] overflow-hidden rounded-xl border border-white/[0.12] bg-[#141414] shadow-2xl"
                    >
                        <div className="flex items-center justify-between border-b border-white/[0.08] px-3 py-2.5">
                            <div>
                                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]/65">
                                    Chat History
                                </div>
                                <div className="font-mono text-[10px] text-[#F5F5F5]/40">
                                    {conversations.length} conversation{conversations.length === 1 ? '' : 's'}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowHistory(false)}
                                className="p-1 text-[#F5F5F5]/45 transition-colors hover:text-[#F5F5F5]"
                                aria-label="Close history"
                            >
                                <XCircle className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="max-h-[340px] divide-y divide-white/[0.06] overflow-y-auto p-1.5">
                            {isHistoryLoading ? (
                                <div className="flex items-center gap-2 px-2 py-4 font-mono text-xs text-[#F5F5F5]/65">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2EAE0]" />
                                    Loading conversations...
                                </div>
                            ) : historyError ? (
                                <div className="px-2 py-4 font-mono text-xs text-[#FF8C91]">{historyError}</div>
                            ) : conversations.length === 0 ? (
                                <div className="px-2 py-4 font-mono text-xs text-[#F5F5F5]/45">
                                    No previous conversations for this workspace.
                                </div>
                            ) : (
                                conversations.map((conversation) => {
                                    const isActiveConversation = conversation.id === conversationId;
                                    return (
                                        <div
                                            key={conversation.id}
                                            className={`group flex items-start gap-2 border-l-2 px-2.5 py-2 transition-colors ${
                                                isActiveConversation
                                                    ? 'border-l-[#C2EAE0] bg-[#1A1A1A]'
                                                    : 'border-l-transparent hover:bg-[#1E1E1E]'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => void handleSelectConversation(conversation.id)}
                                                className="min-w-0 flex-1 text-left"
                                            >
                                                <div
                                                    className={`truncate font-mono text-xs font-medium ${
                                                        isActiveConversation ? 'text-[#F5F5F5]' : 'text-[#F5F5F5]/65'
                                                    }`}
                                                >
                                                    {conversation.title || 'Untitled conversation'}
                                                </div>
                                                <div className="mt-1 font-mono text-[10px] text-[#F5F5F5]/40">
                                                    {formatConversationDate(conversation.updated_at || conversation.created_at)}
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleDeleteConversation(conversation)}
                                                className="mt-0.5 p-1 text-[#F5F5F5]/40 opacity-0 transition-opacity hover:text-[#FF4D55] group-hover:opacity-100"
                                                title="Delete conversation"
                                                aria-label={`Delete ${conversation.title || 'conversation'}`}
                                            >
                                                <Trash2 className="h-3 w-3" />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}

                {/* Scrollable messages */}
                <div data-lenis-prevent className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                    {messages.length === 0 && (
                        <div className="flex min-h-full flex-col items-center justify-center p-4 text-center">
                            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.12] bg-[#141414] text-[#C2EAE0]">
                                <Sparkles className="h-5 w-5" />
                            </div>
                            <h2 className="mb-1.5 font-display text-lg font-normal text-[#F5F5F5]">
                                Workspace Copilot Ready
                            </h2>
                            <p className="mb-5 max-w-xs text-xs leading-relaxed text-[#F5F5F5]/60">
                                Inspect repository files, synthesize diffs, and verify fixes directly inside this container.
                            </p>
                            <div className="grid w-full grid-cols-1 gap-2">
                                {[
                                    'Explore this project structure',
                                    'Find and fix failing tests',
                                    'Explain the active file',
                                    'Refactor with type safety',
                                ].map((chip, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setInput(chip)}
                                        className="rounded-lg border border-white/[0.08] bg-[#0B0B0B] px-3 py-2 text-left font-mono text-[11px] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/50 hover:bg-[#141414] hover:text-[#F5F5F5]"
                                    >
                                        &gt; {chip}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {messages.map((message, index) => {
                        const isUser = message.role === 'user';
                        return (
                            <div
                                key={index}
                                className={`rounded-xl border p-3 text-xs ${
                                    isUser
                                        ? 'border-[#C2EAE0]/30 bg-[#141414] text-[#F5F5F5]'
                                        : 'border-white/[0.08] bg-[#0B0B0B] text-[#F5F5F5]'
                                }`}
                            >
                                <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                                    {isUser ? 'YOU' : 'ICA COPILOT'}
                                </div>

                                {message.toolCalls && message.toolCalls.length > 0 && (
                                    <div className="mb-2.5 space-y-1.5">
                                        {message.toolCalls.map((tc, i) => (
                                            <ToolExecutionCard key={i} tool={tc} />
                                        ))}
                                    </div>
                                )}

                                <div className="prose prose-sm prose-invert max-w-none">
                                    <ReactMarkdown
                                        remarkPlugins={[remarkGfm]}
                                        components={{
                                            pre({ children }) {
                                                return <>{children}</>;
                                            },
                                            code({ className, children, ...props }) {
                                                const match = /language-(\w+)/.exec(className || '');
                                                const codeString = String(children).replace(/\n$/, '');
                                                const lang = match ? match[1] : '';
                                                if (match) {
                                                    return (
                                                        <div className="my-2 overflow-hidden rounded-lg border border-white/[0.08] bg-[#090802]">
                                                            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141414] px-3 py-1">
                                                                <span className="font-mono text-[10px] uppercase text-[#F5F5F5]/60">
                                                                    {lang}
                                                                </span>
                                                            </div>
                                                            <SyntaxHighlighter
                                                                style={oneDark}
                                                                language={lang}
                                                                PreTag="div"
                                                                customStyle={{
                                                                    margin: 0,
                                                                    padding: '10px 12px',
                                                                    background: 'transparent',
                                                                    fontSize: '11.5px',
                                                                }}
                                                            >
                                                                {codeString}
                                                            </SyntaxHighlighter>
                                                        </div>
                                                    );
                                                }
                                                if (codeString.includes('\n')) {
                                                    return (
                                                        <pre className="my-2 overflow-x-auto rounded-lg border border-white/[0.08] bg-[#090802] p-2.5 font-mono text-[11px] text-[#F5F5F5]">
                                                            <code {...props}>{codeString}</code>
                                                        </pre>
                                                    );
                                                }
                                                return (
                                                    <code
                                                        className="rounded border border-white/[0.1] bg-[#141414] px-1 py-0.5 font-mono text-[11px] text-[#C2EAE0]"
                                                        {...props}
                                                    >
                                                        {children}
                                                    </code>
                                                );
                                            },
                                            p({ children }) {
                                                return <p className="mb-2 text-xs leading-relaxed text-[#F5F5F5] last:mb-0">{children}</p>;
                                            },
                                            ul({ children }) {
                                                return <ul className="mb-2 list-inside list-disc space-y-1 text-xs text-[#F5F5F5]/75">{children}</ul>;
                                            },
                                            ol({ children }) {
                                                return <ol className="mb-2 list-inside list-decimal space-y-1 text-xs text-[#F5F5F5]/75">{children}</ol>;
                                            },
                                            h1({ children }) {
                                                return <h1 className="mb-1.5 font-display text-sm font-semibold">{children}</h1>;
                                            },
                                            h2({ children }) {
                                                return <h2 className="mb-1.5 font-display text-xs font-semibold text-[#C2EAE0]">{children}</h2>;
                                            },
                                            h3({ children }) {
                                                return <h3 className="mb-1 font-display text-xs font-semibold text-[#2CE890]">{children}</h3>;
                                            },
                                            blockquote({ children }) {
                                                return (
                                                    <blockquote className="my-2 border-l-2 border-[#C2EAE0] pl-3 text-xs text-[#F5F5F5]/70">
                                                        {children}
                                                    </blockquote>
                                                );
                                            },
                                            table({ children }) {
                                                return (
                                                    <div className="my-2 overflow-x-auto rounded border border-white/[0.08]">
                                                        <table className="min-w-full">{children}</table>
                                                    </div>
                                                );
                                            },
                                            th({ children }) {
                                                return (
                                                    <th className="border-b border-white/[0.08] bg-[#141414] px-2.5 py-1.5 text-left font-mono text-[10px] font-semibold text-[#F5F5F5]">
                                                        {children}
                                                    </th>
                                                );
                                            },
                                            td({ children }) {
                                                return <td className="border-b border-white/[0.06] px-2.5 py-1.5 text-[11px] text-[#F5F5F5]/75">{children}</td>;
                                            },
                                        }}
                                    >
                                        {message.content}
                                    </ReactMarkdown>
                                </div>

                                {message.modelUsed && (
                                    <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.08] pt-1.5 font-mono text-[10px] text-[#F5F5F5]/45">
                                        <Cpu className="h-3 w-3 text-[#C2EAE0]" />
                                        <span>{message.modelUsed}</span>
                                        <span>·</span>
                                        <span>~{message.tokensApprox} tokens</span>
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {/* Streaming message */}
                    {isStreaming && (
                        <div className="rounded-xl border border-white/[0.12] bg-[#0B0B0B] p-3 text-xs">
                            <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C2EAE0]">
                                <span>ICA COPILOT · STREAMING</span>
                                {contextResetNotice && (
                                    <span className="rounded border border-[#C2EAE0]/30 bg-[#141414] px-1.5 py-0.5 text-[9px] font-normal normal-case tracking-normal text-[#C2EAE0]">
                                        {contextResetNotice}
                                    </span>
                                )}
                            </div>
                            {streamingTools.length > 0 && (
                                <div className="mb-2.5 space-y-1.5">
                                    {streamingTools.map((tc, i) => (
                                        <ToolExecutionCard key={i} tool={tc} />
                                    ))}
                                </div>
                            )}
                            {pendingApproval && (
                                <div className="mb-2.5 rounded-lg border border-[#E8CB2C]/50 bg-[#141414] p-2.5">
                                    <div className="mb-1 flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#E8CB2C]">
                                            <ShieldAlert className="h-3.5 w-3.5" />
                                            Approval Required ({pendingApproval.risk})
                                        </span>
                                        <span className="rounded border border-white/[0.12] bg-[#090802] px-1.5 py-0.5 font-mono text-[10px] text-[#C2EAE0]">
                                            {pendingApproval.tool_name}
                                        </span>
                                    </div>
                                    <p className="mb-2 font-mono text-[11px] text-[#F5F5F5]/85">
                                        {pendingApproval.reason}
                                    </p>
                                    <pre className="mb-2.5 max-h-24 overflow-auto rounded border border-white/[0.08] bg-[#090802] p-2 font-mono text-[10px] text-[#F5F5F5]/70">
                                        {JSON.stringify(pendingApproval.args, null, 2)}
                                    </pre>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            disabled={isSubmittingApproval}
                                            onClick={() => void handleApprovalDecision('allow_once')}
                                            className="rounded-md bg-[#C2EAE0] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#090802] transition-colors hover:bg-[#D4F2EA] disabled:opacity-50"
                                        >
                                            Approve Once
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isSubmittingApproval}
                                            onClick={() => void handleApprovalDecision('allow_session')}
                                            className="rounded-md border border-[#2CE890]/50 bg-[#2CE890]/10 px-2.5 py-1 font-mono text-[10px] font-medium text-[#2CE890] transition-colors hover:bg-[#2CE890]/20 disabled:opacity-50"
                                        >
                                            Allow Session
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isSubmittingApproval}
                                            onClick={() => void handleApprovalDecision('deny')}
                                            className="rounded-md border border-[#FF4D55]/60 bg-[#FF4D55]/10 px-2.5 py-1 font-mono text-[10px] font-medium text-[#FF8C91] transition-colors hover:bg-[#FF4D55]/25 disabled:opacity-50"
                                        >
                                            Deny
                                        </button>
                                    </div>
                                </div>
                            )}
                            {streamingContent ? (
                                <div className="prose prose-sm prose-invert max-w-none">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                        {streamingContent + (streamingContent.endsWith('\n') ? '█' : ' █')}
                                    </ReactMarkdown>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 font-mono text-xs text-[#F5F5F5]/65">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2EAE0]" />
                                    {streamingTools.length > 0 ? 'Executing tools...' : 'Thinking...'}
                                </div>
                            )}
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>
            </div>

            {/* Bottom Prompt Composer */}
            <div className="relative shrink-0 overflow-hidden border-t border-white/[0.08] bg-[#0B0B0B] p-3">
                <BorderBeam active={isStreaming} durationSec={3} colorFrom="#C2EAE0" colorTo="#F5F5F5" />
                <div className="relative z-10 space-y-2">
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handleFileAttach}
                    className="hidden"
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.gif,.webp,.bmp,.txt,.md,.py,.js,.ts,.tsx,.jsx,.java,.cpp,.c,.go,.rs,.json,.yaml,.yml,.sql,.sh,.csv,.xml,.html,.css"
                />

                {/* Attached files row */}
                {attachedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {attachedFiles.map((file, index) => (
                            <span
                                key={`${file.name}-${index}`}
                                title={
                                    file.error ||
                                    (file.status === 'ready'
                                        ? `${file.charCount.toLocaleString()} chars extracted${file.truncated ? ' (truncated)' : ''}`
                                        : '')
                                }
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                                    file.status === 'ready'
                                        ? 'border-[#2CE890]/50 bg-[#2CE890]/10 text-[#2CE890]'
                                        : file.status === 'error'
                                          ? 'border-[#FF4D55]/60 bg-[#FF4D55]/15 text-[#FF8C91]'
                                          : 'animate-pulse border-white/[0.12] bg-[#141414] text-[#C2EAE0]'
                                }`}
                            >
                                <span>
                                    {file.status === 'extracting'
                                        ? '...'
                                        : file.status === 'ready'
                                          ? 'ATTACHED'
                                          : 'ERR'}
                                </span>
                                <span className="max-w-[110px] truncate">{file.name}</span>
                                {file.status !== 'extracting' && (
                                    <button
                                        type="button"
                                        onClick={() => removeAttachedFile(file.name)}
                                        className="ml-1 text-[#F5F5F5]/60 hover:text-[#F5F5F5]"
                                        aria-label={`Remove ${file.name}`}
                                    >
                                        x
                                    </button>
                                )}
                            </span>
                        ))}
                    </div>
                )}

                <div className="flex items-center justify-between gap-2">
                    <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-md border border-white/[0.12] bg-[#090802] px-2 py-0.5 font-mono text-[10px] text-[#C2EAE0]">
                            @workspace
                        </span>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="rounded-md border border-white/[0.12] bg-[#090802] px-2 py-0.5 font-mono text-[10px] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                            aria-label="Add attachment"
                            title="Attach code or docs"
                        >
                            + Attach
                        </button>
                        <button
                            type="button"
                            onClick={() => setApprovalMode((m) => (m === 'interactive' ? 'auto_all' : 'interactive'))}
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                                approvalMode === 'interactive'
                                    ? 'border-[#E8CB2C]/45 bg-[#E8CB2C]/10 text-[#E8CB2C]'
                                    : 'border-[#2CE890]/45 bg-[#2CE890]/10 text-[#2CE890]'
                            }`}
                            aria-label="Toggle permission policy mode"
                            title={
                                approvalMode === 'interactive'
                                    ? 'Safe Ask: prompts before risky shell/delete actions'
                                    : 'Auto: bypasses interactive ask prompts (hard security guardrails stay active)'
                            }
                        >
                            {approvalMode === 'interactive' ? 'Ask' : 'Auto'}
                        </button>
                    </div>

                    <div className="relative flex min-w-0 max-w-[165px] flex-1 items-center">
                        <select
                            value={provider}
                            onChange={(event) => setProvider(event.target.value as AgentProvider)}
                            className="h-6 w-full truncate cursor-pointer appearance-none rounded-md border border-white/[0.12] bg-[#090802] py-0.5 pl-2 pr-5 font-mono text-[10px] text-[#C2EAE0] focus:border-[#C2EAE0] focus:outline-none"
                            aria-label="Agent provider"
                        >
                            {PROVIDER_OPTIONS.map((option) => (
                                <option
                                    key={option.value}
                                    value={option.value}
                                    style={{ backgroundColor: '#141414', color: '#F5F5F5' }}
                                >
                                    {option.label}
                                </option>
                            ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-1 top-1/2 h-3 w-3 -translate-y-1/2 text-[#F5F5F5]/60" />
                    </div>
                </div>

                <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(event) => {
                        setInput(event.target.value);
                        const el = event.target;
                        el.style.height = 'auto';
                        el.style.height = Math.min(el.scrollHeight, 160) + 'px';
                    }}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            handleSend();
                            if (inputRef.current) {
                                inputRef.current.style.height = 'auto';
                            }
                        }
                    }}
                    placeholder="Ask anything ..."
                    aria-label="Agent prompt"
                    rows={3}
                    className="block min-h-[72px] w-full resize-none overflow-y-auto rounded-lg border border-white/[0.12] bg-[#090802] p-2.5 text-xs leading-relaxed text-[#F5F5F5] placeholder:text-[#F5F5F5]/35 hover:border-white/[0.22] focus:border-[#C2EAE0] focus:outline-none"
                    style={{ maxHeight: '160px' }}
                />

                <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[10px] text-[#F5F5F5]/40">
                        Enter to run · Shift+Enter newline
                    </span>
                    {isStreaming ? (
                        <button
                            type="button"
                            onClick={handleStop}
                            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[#FF4D55] bg-[#FF4D55]/15 px-3 font-mono text-[11px] font-medium text-[#FF4D55] transition-colors hover:bg-[#FF4D55] hover:text-[#FFFFFF]"
                            aria-label="Stop generation"
                        >
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleSend}
                            disabled={!input.trim() || attachedFiles.some((file) => file.status === 'extracting')}
                            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-transparent bg-[#C2EAE0] px-3 font-mono text-[11px] font-medium text-[#090802] transition-colors hover:bg-[#D4F2EA] disabled:cursor-not-allowed disabled:border-white/[0.08] disabled:bg-[#141414] disabled:text-[#F5F5F5]/30"
                            aria-label="Send message"
                        >
                            <span>Run Agent -&gt;</span>
                        </button>
                    )}
                </div>
                </div>
            </div>
        </div>
    );
};

