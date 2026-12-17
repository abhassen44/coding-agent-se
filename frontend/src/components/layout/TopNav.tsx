"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Bell,
    ChevronDown,
    ChevronRight,
    FolderGit2,
    History,
    LayoutDashboard,
    LogOut,
    MessageSquare,
    Search,
    Shield,
    TerminalSquare,
    Upload,
    Wrench,
    X,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { getJwtPayload, useAuthToken } from "@/lib/auth";
import { BrandMark, MonoBadge, SharpButton } from "@/components/ui";
import { BorderBeam, StatusBarPill } from "@/components/motion";

interface Suggestion {
    type: "recent" | "page" | "repo";
    label: string;
    sublabel?: string;
    href?: string;
    query?: string;
    icon: React.ReactNode;
}

interface RepoSuggestion {
    id: number;
    name: string;
}

const RECENT_SEARCHES_KEY = "recent_searches";

const PAGES = [
    { label: "Chat", href: "/chat", icon: <MessageSquare className="h-3.5 w-3.5" /> },
    { label: "Repository", href: "/repository", icon: <FolderGit2 className="h-3.5 w-3.5" /> },
    { label: "Workspace", href: "/workspace", icon: <Wrench className="h-3.5 w-3.5" /> },
    { label: "Upload Files", href: "/upload", icon: <Upload className="h-3.5 w-3.5" /> },
    { label: "Dashboard", href: "/dashboard", icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
    { label: "Execution", href: "/execute", icon: <TerminalSquare className="h-3.5 w-3.5" /> },
] as const;

const LANDING_LINKS = [
    { label: "Platform", href: "/" },
    { label: "Repositories", href: "/repository" },
    { label: "Execution", href: "/execute" },
    { label: "Chat", href: "/chat" },
] as const;

function readRecentSearches(): string[] {
    if (typeof window === "undefined") return [];
    try {
        const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
        return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
        return [];
    }
}

export default function TopNav() {
    const pathname = usePathname();
    const isLanding = pathname === "/";
    const token = useAuthToken();
    const isLoggedIn = Boolean(token);
    const router = useRouter();

    const [searchQuery, setSearchQuery] = useState("");
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [showLandingSearch, setShowLandingSearch] = useState(false);
    const [selectedIdx, setSelectedIdx] = useState(-1);
    const [repos, setRepos] = useState<RepoSuggestion[]>([]);
    const [userMeta, setUserMeta] = useState<{ email: string; role: string } | null>(null);
    const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches());

    const searchRef = useRef<HTMLInputElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const userMenuRef = useRef<HTMLDivElement>(null);

    const jwtRole = useMemo(() => {
        if (!token) return null;
        const payload = getJwtPayload(token);
        return typeof payload?.role === "string" ? payload.role : null;
    }, [token]);

    const visibleUserMeta = isLoggedIn ? userMeta : null;
    const effectiveRole = (visibleUserMeta?.role || jwtRole || "USER").toUpperCase();
    const effectiveEmail = visibleUserMeta?.email || "engineer@ica.dev";

    useEffect(() => {
        if (!isLoggedIn) {
            return;
        }

        let cancelled = false;
        apiClient
            .listRepositories()
            .then((data) => {
                if (!cancelled) setRepos(data.repositories || []);
            })
            .catch(() => undefined);

        apiClient
            .getMe()
            .then((me) => {
                if (!cancelled) setUserMeta({ email: me.email, role: me.role });
            })
            .catch(() => undefined);

        return () => {
            cancelled = true;
        };
    }, [isLoggedIn]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                if (isLanding) {
                    setShowLandingSearch(true);
                }
                window.setTimeout(() => {
                    searchRef.current?.focus();
                    setShowSuggestions(true);
                }, 10);
                return;
            }

            if (event.key === "Escape") {
                setShowSuggestions(false);
                setShowLandingSearch(false);
                setShowUserMenu(false);
                setSelectedIdx(-1);
                searchRef.current?.blur();
            }
        };

        const handleStorageRefresh = () => {
            setRecentSearches(readRecentSearches());
        };

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("storage", handleStorageRefresh);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("storage", handleStorageRefresh);
        };
    }, [isLanding]);

    useEffect(() => {
        const handler = (event: MouseEvent) => {
            if (
                dropdownRef.current &&
                !dropdownRef.current.contains(event.target as Node) &&
                !searchRef.current?.contains(event.target as Node)
            ) {
                setShowSuggestions(false);
                setSelectedIdx(-1);
            }
            if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
            }
        };

        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, []);

    const visibleRecentSearches = useMemo(
        () => (isLoggedIn ? recentSearches : []),
        [isLoggedIn, recentSearches]
    );

    const suggestions = useMemo<Suggestion[]>(() => {
        const query = searchQuery.trim().toLowerCase();

        if (!query) {
            return [
                ...visibleRecentSearches.slice(0, 4).map((value) => ({
                    type: "recent" as const,
                    label: value,
                    query: value,
                    icon: <History className="h-3.5 w-3.5" />,
                })),
                ...PAGES.map((page) => ({
                    type: "page" as const,
                    label: page.label,
                    sublabel: page.href,
                    href: page.href,
                    icon: page.icon,
                })),
            ];
        }

        return [
            ...PAGES.filter((page) => page.label.toLowerCase().includes(query)).map((page) => ({
                type: "page" as const,
                label: page.label,
                sublabel: page.href,
                href: page.href,
                icon: page.icon,
            })),
            ...(isLoggedIn ? repos : [])
                .filter((repo) => repo.name.toLowerCase().includes(query))
                .map((repo) => ({
                    type: "repo" as const,
                    label: repo.name,
                    sublabel: "Repository",
                    href: "/repository",
                    icon: <FolderGit2 className="h-3.5 w-3.5" />,
                })),
            ...visibleRecentSearches
                .filter((value) => value.toLowerCase().includes(query))
                .map((value) => ({
                    type: "recent" as const,
                    label: value,
                    query: value,
                    icon: <History className="h-3.5 w-3.5" />,
                })),
            {
                type: "recent" as const,
                label: `Ask AI: "${searchQuery.trim()}"`,
                query: searchQuery.trim(),
                icon: <MessageSquare className="h-3.5 w-3.5" />,
            },
        ];
    }, [isLoggedIn, repos, searchQuery, visibleRecentSearches]);

    const persistRecentSearches = useCallback((nextValues: string[]) => {
        window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(nextValues));
        setRecentSearches(nextValues);
    }, []);

    const saveSearch = useCallback(
        (query: string) => {
            const normalized = query.trim();
            if (!normalized) return;

            const nextValues = [normalized, ...recentSearches.filter((value) => value !== normalized)].slice(0, 8);
            persistRecentSearches(nextValues);
        },
        [persistRecentSearches, recentSearches]
    );

    const clearSearch = useCallback(
        (query: string) => {
            persistRecentSearches(recentSearches.filter((value) => value !== query));
        },
        [persistRecentSearches, recentSearches]
    );

    const executeSuggestion = useCallback(
        (suggestion: Suggestion) => {
            setShowSuggestions(false);
            setShowLandingSearch(false);
            setSearchQuery("");

            if (suggestion.type === "page" || suggestion.type === "repo") {
                router.push(suggestion.href || "/");
                return;
            }

            if (suggestion.query) {
                saveSearch(suggestion.query);
                router.push(`/chat?q=${encodeURIComponent(suggestion.query)}`);
            }
        },
        [router, saveSearch]
    );

    const handleSearch = (event: React.FormEvent) => {
        event.preventDefault();
        const query = searchQuery.trim();
        if (!query) return;

        saveSearch(query);
        setSearchQuery("");
        setShowSuggestions(false);
        setShowLandingSearch(false);
        router.push(`/chat?q=${encodeURIComponent(query)}`);
    };

    const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (!showSuggestions || suggestions.length === 0) return;

        if (event.key === "ArrowDown") {
            event.preventDefault();
            setSelectedIdx((current) => Math.min(current + 1, suggestions.length - 1));
            return;
        }

        if (event.key === "ArrowUp") {
            event.preventDefault();
            setSelectedIdx((current) => Math.max(current - 1, -1));
            return;
        }

        if (event.key === "Enter" && selectedIdx >= 0) {
            event.preventDefault();
            executeSuggestion(suggestions[selectedIdx]);
        }
    };

    const handleLogout = async () => {
        await apiClient.logout();
        setShowUserMenu(false);
        router.push("/login");
    };

    const groupedSuggestions = useMemo(() => {
        return [
            { title: "Recent Searches", type: "recent" as const },
            { title: "Pages", type: "page" as const },
            { title: "Repositories", type: "repo" as const },
        ].map((group) => ({
            ...group,
            items: suggestions.filter((suggestion) => suggestion.type === group.type),
        }));
    }, [suggestions]);

    const renderSuggestionsDropdown = () =>
        showSuggestions && suggestions.length > 0 ? (
            <div
                ref={dropdownRef}
                className="absolute inset-x-0 top-full z-50 mt-1 border border-[#323663] bg-[#0E1019]"
            >
                {groupedSuggestions.map((group) => {
                    if (group.items.length === 0) return null;

                    return (
                        <div key={group.type}>
                            <div className="border-b border-[#1F2233] bg-[#07080D] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#666F8D]">
                                {group.title}
                            </div>
                            {group.items.map((item) => {
                                const index = suggestions.indexOf(item);
                                const isSelected = index === selectedIdx;

                                return (
                                    <div
                                        key={`${item.type}-${item.label}`}
                                        onMouseDown={() => executeSuggestion(item)}
                                        onMouseEnter={() => setSelectedIdx(index)}
                                        className={`group flex cursor-pointer items-center gap-3 border-b border-[#1F2233]/60 px-3 py-2.5 transition-colors ${
                                            isSelected ? "bg-[#181C32] border-l-2 border-l-[#6366F1]" : "hover:bg-[#181C32]/60"
                                        }`}
                                    >
                                        <span
                                            className={`flex h-7 w-7 items-center justify-center border ${
                                                isSelected
                                                    ? "border-[#6366F1] text-[#6366F1]"
                                                    : "border-[#1F2233] text-[#9BA3BC]"
                                            }`}
                                        >
                                            {item.icon}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className={`truncate text-xs font-medium ${isSelected ? "text-[#EEF1FA]" : "text-[#9BA3BC]"}`}>
                                                {item.label}
                                            </div>
                                            {item.sublabel ? (
                                                <div className="truncate font-mono text-[10px] text-[#666F8D]">{item.sublabel}</div>
                                            ) : null}
                                        </div>
                                        {item.type === "recent" && item.query ? (
                                            <button
                                                type="button"
                                                onMouseDown={(event) => {
                                                    event.stopPropagation();
                                                    clearSearch(item.query as string);
                                                }}
                                                className="p-1 text-[#666F8D] opacity-0 transition-opacity hover:text-[#FF5543] group-hover:opacity-100"
                                                aria-label="Remove recent search"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        ) : (
                                            <ChevronRight className={`h-3.5 w-3.5 ${isSelected ? "text-[#6366F1]" : "text-[#666F8D]"}`} />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    );
                })}
                <div className="flex items-center justify-between bg-[#07080D] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-[#666F8D]">
                    <span>↑↓ Navigate</span>
                    <span>Enter Open</span>
                </div>
            </div>
        ) : null;

    if (isLanding) {
        return (
            <div className="sticky top-0 z-50 w-full bg-[#05060B]/75 backdrop-blur-xl">
                {/* 32px Top Announcement Strip */}
                <Link
                    href="/execute"
                    className="flex h-8 w-full items-center justify-center border-b border-[#6366F1]/25 bg-[#0B1024]/90 px-4 text-center font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#93C5FD] transition-colors hover:bg-[#111936] hover:text-[#EEF1FA]"
                >
                    <span className="truncate">
                        FRONTEND 2 // 3D MOTION FLOWS, DOCKER SANDBOX &amp; AST VECTOR RAG LIVE -&gt;
                    </span>
                </Link>

                {/* 56px Translucent Dark Navbar */}
                <header className="w-full border-b border-slate-400/15">
                    <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
                        <div className="flex items-center gap-6">
                            <Link href="/" aria-label="ICA Home">
                                <BrandMark label="ICA" />
                            </Link>

                            <StatusBarPill
                                label="Workspace: Active"
                                detail="Local RAG"
                                status="online"
                                className="hidden lg:inline-flex"
                            />

                            <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
                                {LANDING_LINKS.map((item) => {
                                    const active = pathname === item.href;
                                    return (
                                        <Link
                                            key={item.label}
                                            href={item.href}
                                            className={`relative py-4 text-sm font-medium transition-colors ${
                                                active
                                                    ? "text-[#EEF1FA] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-gradient-to-r after:from-[#6366F1] after:to-[#22D3EE]"
                                                    : "text-[#9BA3BC] hover:text-[#EEF1FA]"
                                            }`}
                                        >
                                            {item.label}
                                        </Link>
                                    );
                                })}
                            </nav>
                        </div>

                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowLandingSearch((prev) => !prev);
                                    window.setTimeout(() => {
                                        searchRef.current?.focus();
                                        setShowSuggestions(true);
                                    }, 20);
                                }}
                                className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-400/15 bg-[#0E111A]/90 px-2.5 py-1.5 font-mono text-[11px] text-[#9BA3BC] transition-colors hover:border-[#6366F1]/60 hover:text-[#EEF1FA]"
                                aria-label="Open command search"
                            >
                                <Search className="h-3.5 w-3.5" />
                                <span>⌘K</span>
                            </button>

                            {isLoggedIn ? (
                                <SharpButton href="/dashboard" variant="ghost" radius="cta" size="sm">
                                    Command Hub
                                </SharpButton>
                            ) : (
                                <SharpButton href="/login" variant="ghost" radius="cta" size="sm">
                                    Log In
                                </SharpButton>
                            )}

                            <Link
                                href="/workspace"
                                className="relative inline-flex h-8 items-center overflow-hidden rounded-lg bg-[#6366F1] px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#EEF1FA] shadow-[0_0_20px_rgba(99,102,241,0.38)] transition-colors hover:bg-[#7C3AED]"
                            >
                                <BorderBeam durationSec={4.5} colorFrom="#22D3EE" colorTo="#EEF1FA" />
                                <span>Launch Studio</span>
                            </Link>
                        </div>
                    </div>

                    {showLandingSearch ? (
                        <div className="mx-auto max-w-7xl border-t border-slate-400/15 bg-[#0E111A]/95 px-6 py-3 backdrop-blur-xl">
                            <div className="relative mx-auto max-w-2xl">
                                <form onSubmit={handleSearch} className="relative flex items-center rounded-lg border border-[#6366F1]/40 bg-[#05060B] px-3 py-2">
                                    <Search className="mr-2.5 h-4 w-4 shrink-0 text-[#666F8D]" />
                                    <input
                                        ref={searchRef}
                                        type="text"
                                        placeholder="Search repositories, pages, or ask the coding agent..."
                                        value={searchQuery}
                                        onChange={(e) => {
                                            setSearchQuery(e.target.value);
                                            setSelectedIdx(-1);
                                            setShowSuggestions(true);
                                        }}
                                        onFocus={() => setShowSuggestions(true)}
                                        onKeyDown={handleInputKeyDown}
                                        className="w-full border-0 bg-transparent p-0 text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:outline-none"
                                    />
                                    <kbd className="ml-2 rounded border border-slate-400/20 bg-[#151A28] px-1.5 py-0.5 font-mono text-[10px] text-[#9BA3BC]">
                                        ESC
                                    </kbd>
                                </form>
                                {renderSuggestionsDropdown()}
                            </div>
                        </div>
                    ) : null}
                </header>
            </div>
        );
    }

    return (
        <header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center border-b border-slate-400/15 bg-[#05060B]/85 backdrop-blur-xl">
            {/* Left 224px Brand Cell Aligned Pixel-for-Pixel with AppSidebar Rail */}
            <div className="flex h-full w-auto shrink-0 items-center px-5 pl-14 md:w-56 md:border-r md:border-[#1F2233] md:pl-5">
                <Link href="/" aria-label="ICA Platform">
                    <BrandMark label="ICA // CONTROL" />
                </Link>
            </div>

            {/* Center Global Command Search */}
            <div className="relative mx-4 hidden flex-1 max-w-2xl md:block">
                <form onSubmit={handleSearch}>
                    <div className="relative flex items-center border border-[#1F2233] bg-[#0E1019] px-3 py-1.5 focus-within:border-[#6366F1] transition-colors">
                        <Search className="pointer-events-none mr-2.5 h-3.5 w-3.5 shrink-0 text-[#666F8D]" />
                        <input
                            ref={searchRef}
                            type="text"
                            placeholder="Search repositories, files, execution logs..."
                            value={searchQuery}
                            onChange={(event) => {
                                setSearchQuery(event.target.value);
                                setSelectedIdx(-1);
                                setShowSuggestions(true);
                            }}
                            onFocus={() => setShowSuggestions(true)}
                            onKeyDown={handleInputKeyDown}
                            className="w-full border-0 bg-transparent p-0 text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:outline-none"
                        />
                        <div className="ml-2 flex items-center gap-1.5 shrink-0">
                            {searchQuery ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchQuery("");
                                        searchRef.current?.focus();
                                    }}
                                    className="p-0.5 text-[#666F8D] hover:text-[#EEF1FA]"
                                    aria-label="Clear search"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            ) : (
                                <kbd className="border border-[#1F2233] bg-[#181C32] px-1.5 py-0.5 font-mono text-[10px] text-[#9BA3BC]">
                                    ⌘K
                                </kbd>
                            )}
                        </div>
                    </div>
                </form>
                {renderSuggestionsDropdown()}
            </div>

            {/* Right Status & Identity Cluster */}
            <div className="ml-auto flex shrink-0 items-center gap-2.5 pr-4 sm:pr-5">
                <MonoBadge variant="outline" pulseDot className="hidden lg:inline-flex py-1">
                    SANDBOX READY
                </MonoBadge>

                <Link
                    href="/execute"
                    className="hidden sm:flex h-8 w-8 items-center justify-center border border-[#1F2233] bg-[#0E1019] text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA]"
                    aria-label="Execution logs"
                    title="Sandbox Execution"
                >
                    <Bell className="h-3.5 w-3.5" />
                </Link>

                {isLoggedIn ? (
                    <div className="relative" ref={userMenuRef}>
                        <button
                            type="button"
                            onClick={() => setShowUserMenu((open) => !open)}
                            className="flex h-8 items-center gap-2 border border-[#1F2233] bg-[#0E1019] px-2.5 font-mono text-[11px] text-[#EEF1FA] transition-colors hover:border-[#6366F1]"
                            aria-label="Account menu"
                        >
                            <span className="max-w-[130px] truncate text-[#9BA3BC] hidden sm:inline">
                                {effectiveEmail}
                            </span>
                            <span className="text-[#666F8D] hidden sm:inline">·</span>
                            <span className="text-[#34D399] font-semibold">{effectiveRole}</span>
                            <ChevronDown className="h-3 w-3 text-[#666F8D]" />
                        </button>

                        {showUserMenu ? (
                            <div className="absolute right-0 top-full z-50 mt-1 w-52 border border-[#323663] bg-[#0E1019]">
                                <Link
                                    href="/dashboard"
                                    onClick={() => setShowUserMenu(false)}
                                    className="flex items-center gap-2.5 border-b border-[#1F2233] px-3.5 py-2.5 text-xs text-[#9BA3BC] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
                                >
                                    <LayoutDashboard className="h-3.5 w-3.5 text-[#6366F1]" />
                                    Command Hub
                                </Link>
                                {effectiveRole === "ADMIN" ? (
                                    <Link
                                        href="/admin"
                                        onClick={() => setShowUserMenu(false)}
                                        className="flex items-center gap-2.5 border-b border-[#1F2233] px-3.5 py-2.5 text-xs text-[#34D399] transition-colors hover:bg-[#181C32]"
                                    >
                                        <Shield className="h-3.5 w-3.5" />
                                        Admin Console
                                    </Link>
                                ) : null}
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs text-[#FF5543] transition-colors hover:bg-[#FF5543]/10"
                                >
                                    <LogOut className="h-3.5 w-3.5" />
                                    Sign out
                                </button>
                            </div>
                        ) : null}
                    </div>
                ) : (
                    <SharpButton href="/login" variant="primary" size="sm">
                        Sign in
                    </SharpButton>
                )}
            </div>
        </header>
    );
}
