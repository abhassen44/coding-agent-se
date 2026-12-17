"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    FolderGit2,
    Menu,
    MessageSquare,
    MoreHorizontal,
    Pencil,
    Plus,
    TerminalSquare,
    Trash2,
    Upload,
    Wrench,
    X,
} from "lucide-react";
import { apiClient, ConversationListItem } from "@/lib/api";
import { getJwtPayload, useAuthToken } from "@/lib/auth";

const navItems = [
    { icon: MessageSquare, label: "Chat", href: "/chat" },
    { icon: TerminalSquare, label: "Execution", href: "/execute" },
    { icon: FolderGit2, label: "Repository", href: "/repository" },
    { icon: Wrench, label: "Workspace", href: "/workspace" },
    { icon: Upload, label: "Upload", href: "/upload" },
];

export interface RecentChat {
    id: string;
    title: string;
    timestamp: number;
}

export default function Sidebar() {
    const pathname = usePathname();
    const router = useRouter();
    const token = useAuthToken();
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [storedRecentChats, setStoredRecentChats] = useState<{ token: string; items: RecentChat[] } | null>(null);
    const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);
    const menuRef = useRef<HTMLDivElement>(null);
    const renameInputRef = useRef<HTMLInputElement>(null);

    const isAdmin = useMemo(() => {
        if (!token) return false;
        const payload = getJwtPayload(token);
        return payload?.role === "admin";
    }, [token]);

    const recentChats = token && storedRecentChats?.token === token ? storedRecentChats.items : [];
    const setRecentChats = (updater: RecentChat[] | ((prev: RecentChat[]) => RecentChat[])) => {
        if (!token) return;
        setStoredRecentChats((current) => {
            const prevItems = current?.token === token ? current.items : [];
            const nextItems = typeof updater === "function" ? updater(prevItems) : updater;
            return { token, items: nextItems };
        });
    };

    useEffect(() => {
        if (!token) return;
        let cancelled = false;

        (async () => {
            try {
                const response = await apiClient.listConversations();
                if (cancelled) return;

                setStoredRecentChats({
                    token,
                    items: response.conversations.slice(0, 5).map((conversation: ConversationListItem) => ({
                        id: String(conversation.id),
                        title: conversation.title || "Untitled",
                        timestamp: new Date(conversation.updated_at).getTime(),
                    })),
                });
            } catch {
                if (!cancelled) {
                    setStoredRecentChats({ token, items: [] });
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [pathname, refreshKey, token]);

    useEffect(() => {
        const handler = () => setRefreshKey((current) => current + 1);
        window.addEventListener("conversation-updated", handler);
        return () => window.removeEventListener("conversation-updated", handler);
    }, []);

    useEffect(() => {
        const handler = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setMenuOpenId(null);
            }
        };

        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, []);

    useEffect(() => {
        if (renamingId) {
            renameInputRef.current?.focus();
            renameInputRef.current?.select();
        }
    }, [renamingId]);

    const handleNewChat = () => {
        setIsMobileOpen(false);
        router.push(`/chat?new=${Date.now()}`);
    };

    const handleDelete = async (chatId: string) => {
        setMenuOpenId(null);
        try {
            await apiClient.deleteConversation(Number(chatId));
            setRecentChats((current) => current.filter((chat) => chat.id !== chatId));
            window.dispatchEvent(new CustomEvent("conversation-updated"));
        } catch (error) {
            console.error("Failed to delete conversation:", error);
        }
    };

    const handleRenameStart = (chat: RecentChat) => {
        setMenuOpenId(null);
        setRenamingId(chat.id);
        setRenameValue(chat.title);
    };

    const handleRenameSubmit = async (chatId: string) => {
        const trimmed = renameValue.trim();
        if (!trimmed) {
            setRenamingId(null);
            return;
        }

        try {
            await apiClient.renameConversation(Number(chatId), trimmed);
            setRecentChats((current) =>
                current.map((chat) => (chat.id === chatId ? { ...chat, title: trimmed } : chat))
            );
            window.dispatchEvent(new CustomEvent("conversation-updated"));
        } catch (error) {
            console.error("Failed to rename conversation:", error);
        }

        setRenamingId(null);
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setIsMobileOpen((open) => !open)}
                className="fixed left-2.5 top-2.5 z-50 flex h-9 w-9 items-center justify-center border border-[#1F2233] bg-[#0E1019] md:hidden"
                aria-label="Toggle sidebar"
            >
                {isMobileOpen ? <X className="h-4 w-4 text-[#EEF1FA]" /> : <Menu className="h-4 w-4 text-[#EEF1FA]" />}
            </button>

            {isMobileOpen ? (
                <div className="fixed inset-0 z-30 bg-[#07080D]/80 md:hidden" onClick={() => setIsMobileOpen(false)} />
            ) : null}

            <aside
                className={`fixed left-0 top-14 z-40 flex h-[calc(100vh-3.5rem)] w-56 flex-col border-r border-slate-400/15 bg-[#070910]/95 backdrop-blur-xl transition-transform duration-200 ${
                    isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
                }`}
            >
                <div className="border-b border-slate-400/15 p-3">
                    <button
                        type="button"
                        onClick={handleNewChat}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#6366F1] px-3 py-2.5 font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#FFFFFF] shadow-[0_0_16px_rgba(99,102,241,0.3)] transition-colors hover:bg-[#7C3AED]"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        New Chat
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto py-3">
                    <ul className="space-y-1 px-2">
                        {navItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));

                            return (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        onClick={() => setIsMobileOpen(false)}
                                        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                                            isActive
                                                ? "border border-[#6366F1]/40 bg-[#151A28] font-medium text-[#EEF1FA] shadow-[0_0_14px_rgba(99,102,241,0.2)]"
                                                : "border border-transparent text-[#9BA3BC] hover:bg-[#0E111A] hover:text-[#EEF1FA]"
                                        }`}
                                    >
                                        <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-[#22D3EE]" : "text-[#666F8D]"}`} />
                                        <span>{item.label}</span>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>

                    <div className="mt-6 px-3">
                        <div className="mb-2 px-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#666F8D]">
                            RECENT CHATS
                        </div>

                        {recentChats.length === 0 ? (
                            <p className="px-1 font-mono text-[11px] text-[#666F8D]">No recent sessions</p>
                        ) : (
                            <ul className="space-y-0.5">
                                {recentChats.map((chat) => (
                                    <li key={chat.id} className="group relative">
                                        {renamingId === chat.id ? (
                                            <div className="py-1">
                                                <input
                                                    ref={renameInputRef}
                                                    value={renameValue}
                                                    onChange={(event) => setRenameValue(event.target.value)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === "Enter") handleRenameSubmit(chat.id);
                                                        if (event.key === "Escape") setRenamingId(null);
                                                    }}
                                                    onBlur={() => handleRenameSubmit(chat.id)}
                                                    className="w-full rounded-[2px] border border-[#6366F1] bg-[#07080D] px-2.5 py-1.5 font-mono text-xs text-[#EEF1FA] outline-none"
                                                />
                                            </div>
                                        ) : (
                                            <div className="flex items-center">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setIsMobileOpen(false);
                                                        router.push(`/chat?session=${chat.id}`);
                                                    }}
                                                    className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left font-mono text-xs text-[#9BA3BC] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
                                                >
                                                    <span className="truncate">{chat.title}</span>
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        setMenuOpenId((current) => (current === chat.id ? null : chat.id));
                                                    }}
                                                    className="flex h-6 w-6 shrink-0 items-center justify-center text-[#666F8D] opacity-0 transition-opacity hover:text-[#EEF1FA] group-hover:opacity-100"
                                                    aria-label="Conversation options"
                                                >
                                                    <MoreHorizontal className="h-3.5 w-3.5" />
                                                </button>

                                                {menuOpenId === chat.id ? (
                                                    <div
                                                        ref={menuRef}
                                                        className="absolute right-0 top-full z-50 mt-1 w-36 border border-[#323663] bg-[#090B12]"
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRenameStart(chat)}
                                                            className="flex w-full items-center gap-2 border-b border-[#1F2233] px-3 py-2 font-mono text-xs text-[#9BA3BC] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
                                                        >
                                                            <Pencil className="h-3 w-3" />
                                                            Rename
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDelete(chat.id)}
                                                            className="flex w-full items-center gap-2 px-3 py-2 font-mono text-xs text-[#FF5543] transition-colors hover:bg-[#FF5543]/10"
                                                        >
                                                            <Trash2 className="h-3 w-3" />
                                                            Delete
                                                        </button>
                                                    </div>
                                                ) : null}
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </nav>

                <div className="border-t border-[#1F2233] bg-[#07080D]">
                    {isAdmin ? (
                        <Link
                            href="/admin"
                            onClick={() => setIsMobileOpen(false)}
                            className="flex items-center justify-between border-b border-[#1F2233] px-4 py-2.5 font-mono text-xs text-[#9BA3BC] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
                        >
                            <span>Admin Console</span>
                            <span>→</span>
                        </Link>
                    ) : null}
                    <div className="flex items-center gap-2 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#666F8D]">
                        <span className="inline-block h-1.5 w-1.5 shrink-0 bg-[#2EFF7B]" aria-hidden="true" />
                        <span>DOCKER ENGINE · HEALTHY</span>
                    </div>
                </div>
            </aside>
        </>
    );
}
