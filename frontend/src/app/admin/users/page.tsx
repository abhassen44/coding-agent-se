"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { MonoBadge, SharpButton, SpectralDivider } from "@/components/ui";
import { apiClient, AdminUser, getErrorMessage } from "@/lib/api";

type Action = "ban" | "unban" | "promote" | "demote" | "delete";

const LIMIT = 20;

export default function AdminUsersPage() {
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [confirmDelete, setConfirmDelete] = useState<AdminUser | null>(null);
    const [roleFilter, setRoleFilter] = useState<"ALL" | "ADMIN" | "BANNED">("ALL");

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await apiClient.getAdminUsers({ search, page, limit: LIMIT });
            setUsers(response.users);
            setTotal(response.total);
        } catch (errorValue) {
            setError(getErrorMessage(errorValue, "Failed to load users"));
        } finally {
            setLoading(false);
        }
    }, [page, search]);

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    const act = async (userId: number, action: Action) => {
        setActionLoading(userId);
        try {
            if (action === "ban") await apiClient.banUser(userId, true);
            if (action === "unban") await apiClient.banUser(userId, false);
            if (action === "promote") await apiClient.changeUserRole(userId, "admin");
            if (action === "demote") await apiClient.changeUserRole(userId, "user");
            if (action === "delete") {
                await apiClient.deleteAdminUser(userId);
                setConfirmDelete(null);
            }
            await fetchUsers();
        } catch (errorValue) {
            setError(getErrorMessage(errorValue, "Action failed"));
        } finally {
            setActionLoading(null);
        }
    };

    const totalPages = Math.ceil(total / LIMIT);

    const visibleUsers = users.filter((user) => {
        if (roleFilter === "ADMIN") return user.role === "admin";
        if (roleFilter === "BANNED") return !user.is_active;
        return true;
    });

    return (
        <div className="text-[#EEF1FA]">
            {/* Top Header */}
            <header className="flex flex-col justify-between gap-6 border-b border-[#1F2233] px-8 pt-8 pb-6 lg:flex-row lg:items-end">
                <div>
                    <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                        RBAC &amp; ACCESS GOVERNANCE
                    </div>
                    <h1 className="font-display text-3xl font-light leading-[1.1] tracking-[-0.025em] text-[#EEF1FA] lg:text-[36px]">
                        User &amp; Workspace Governance
                    </h1>
                    <p className="mt-1.5 font-mono text-xs text-[#666F8D]">
                        {total} total registered identities · page {page} of {Math.max(1, totalPages)}
                    </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                    <SharpButton
                        variant="secondary"
                        size="md"
                        radius="ctrl"
                        onClick={() => void fetchUsers()}
                        disabled={loading}
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#6366F1]" : ""}`} />
                        Refresh Users
                    </SharpButton>
                </div>
            </header>

            <SpectralDivider />

            {/* Search & Role Filter Toolbar */}
            <section className="flex flex-col items-stretch justify-between gap-4 border-b border-[#1F2233] bg-[#07080D] px-8 py-4 md:flex-row md:items-center">
                <div className="flex max-w-md flex-1 items-center gap-2">
                    <input
                        type="text"
                        placeholder="Search by email..."
                        value={searchInput}
                        onChange={(event) => setSearchInput(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                setSearch(searchInput);
                                setPage(1);
                            }
                        }}
                        className="h-9 w-full rounded-[2px] border border-[#323663] bg-[#0E1019] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                    />
                    <SharpButton
                        variant="primary"
                        size="sm"
                        radius="ctrl"
                        className="h-9 px-4"
                        onClick={() => {
                            setSearch(searchInput);
                            setPage(1);
                        }}
                    >
                        Search
                    </SharpButton>
                    {search ? (
                        <SharpButton
                            variant="secondary"
                            size="sm"
                            radius="ctrl"
                            className="h-9 px-3"
                            onClick={() => {
                                setSearch("");
                                setSearchInput("");
                                setPage(1);
                            }}
                        >
                            Clear
                        </SharpButton>
                    ) : null}
                </div>

                <div
                    role="tablist"
                    aria-label="Role Filter"
                    className="flex items-center divide-x divide-[#323663] self-start border border-[#323663] md:self-auto"
                >
                    {(
                        [
                            { id: "ALL", label: "ALL" },
                            { id: "ADMIN", label: "ADMINS" },
                            { id: "BANNED", label: "BANNED" },
                        ] as const
                    ).map((tab) => {
                        const active = roleFilter === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setRoleFilter(tab.id)}
                                className={`px-4 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors ${
                                    active
                                        ? "bg-[#181C32] font-medium text-[#EEF1FA]"
                                        : "bg-[#0E1019] text-[#9BA3BC] hover:text-[#EEF1FA]"
                                }`}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            </section>

            {error ? (
                <div className="mx-8 mt-4 border border-[#FF5543]/70 bg-[#FF5543]/15 px-4 py-3 font-mono text-xs text-[#FFB4A9]">
                    {error}
                </div>
            ) : null}

            {/* Architectural Hairline RBAC Table */}
            <section className="overflow-x-auto border-b border-[#1F2233] bg-[#0E1019]">
                <table className="w-full border-collapse text-left text-sm">
                    <thead>
                        <tr className="border-b border-[#1F2233] bg-[#07080D]/80 font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                            <th className="px-6 py-3.5 font-medium">IDENTITY</th>
                            <th className="px-6 py-3.5 font-medium">ROLE</th>
                            <th className="px-6 py-3.5 font-medium">STATUS</th>
                            <th className="px-6 py-3.5 font-medium">JOINED</th>
                            <th className="px-6 py-3.5 text-right font-medium">ACTIONS</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1F2233]">
                        {loading ? (
                            <tr>
                                <td colSpan={5} className="py-16 text-center">
                                    <div className="mx-auto h-6 w-6 animate-spin border-2 border-[#323663] border-t-[#6366F1]" />
                                </td>
                            </tr>
                        ) : visibleUsers.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="py-16 text-center font-mono text-xs text-[#666F8D]">
                                    No users found matching current filter
                                </td>
                            </tr>
                        ) : (
                            visibleUsers.map((user) => (
                                <tr key={user.id} className="transition-colors hover:bg-[#181C32]/60">
                                    <td className="px-6 py-4">
                                        <div className="font-medium text-[#EEF1FA]">
                                            {user.full_name || "ICA Engineer"}
                                        </div>
                                        <div className="font-mono text-xs text-[#9BA3BC]">{user.email}</div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <MonoBadge variant={user.role === "admin" ? "indigo" : "periwinkle"}>
                                            {user.role.toUpperCase()}
                                        </MonoBadge>
                                    </td>
                                    <td className="px-6 py-4">
                                        <MonoBadge variant={user.is_active ? "emerald" : "vermilion"}>
                                            {user.is_active ? "ACTIVE" : "SUSPENDED"}
                                        </MonoBadge>
                                    </td>
                                    <td className="px-6 py-4 font-mono text-xs text-[#9BA3BC]">
                                        {new Date(user.created_at).toLocaleDateString()}
                                    </td>
                                    <td className="whitespace-nowrap px-6 py-4 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            {actionLoading === user.id ? (
                                                <div className="h-4 w-4 animate-spin border-2 border-[#323663] border-t-[#6366F1]" />
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => act(user.id, user.role === "admin" ? "demote" : "promote")}
                                                        className="rounded-[2px] border border-[#323663] bg-transparent px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA]"
                                                    >
                                                        {user.role === "admin" ? "Demote" : "Promote"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => act(user.id, user.is_active ? "ban" : "unban")}
                                                        className={`rounded-[2px] border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                                                            user.is_active
                                                                ? "border-[#F59E0B]/60 text-[#F59E0B] hover:bg-[#F59E0B]/15"
                                                                : "border-[#34D399]/60 text-[#34D399] hover:bg-[#34D399]/15"
                                                        }`}
                                                    >
                                                        {user.is_active ? "Ban" : "Unban"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDelete(user)}
                                                        className="rounded-[2px] border border-[#FF5543]/70 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#FFB4A9] transition-colors hover:bg-[#FF5543] hover:text-[#FFFFFF]"
                                                    >
                                                        Delete
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </section>

            {totalPages > 1 ? (
                <div className="flex items-center justify-between border-b border-[#1F2233] bg-[#07080D] px-8 py-4 font-mono text-xs text-[#9BA3BC]">
                    <span>
                        Page {page} of {totalPages}
                    </span>
                    <div className="flex gap-2">
                        <SharpButton
                            variant="secondary"
                            size="sm"
                            radius="ctrl"
                            disabled={page === 1}
                            onClick={() => setPage((current) => current - 1)}
                        >
                            Prev
                        </SharpButton>
                        <SharpButton
                            variant="secondary"
                            size="sm"
                            radius="ctrl"
                            disabled={page === totalPages}
                            onClick={() => setPage((current) => current + 1)}
                        >
                            Next
                        </SharpButton>
                    </div>
                </div>
            ) : null}

            {confirmDelete ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080D]/80 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-sm border border-[#323663] border-t-2 border-t-[#FF5543] bg-[#1E223D] p-6 text-[#EEF1FA]">
                        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#FFB4A9]">
                            IRREVERSIBLE GOVERNANCE ACTION
                        </div>
                        <h3 className="mb-3 font-display text-lg font-medium text-[#EEF1FA]">
                            Delete User
                        </h3>
                        <p className="mb-6 text-sm text-[#9BA3BC]">
                            This will permanently delete <strong className="text-[#EEF1FA]">{confirmDelete.email}</strong> and all associated data.
                            This action cannot be undone.
                        </p>
                        <div className="flex justify-end gap-3 border-t border-[#323663] pt-4">
                            <SharpButton
                                variant="secondary"
                                size="sm"
                                radius="sharp"
                                onClick={() => setConfirmDelete(null)}
                            >
                                Cancel
                            </SharpButton>
                            <SharpButton
                                variant="vermilion"
                                size="sm"
                                radius="ctrl"
                                onClick={() => act(confirmDelete.id, "delete")}
                            >
                                Delete User
                            </SharpButton>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
