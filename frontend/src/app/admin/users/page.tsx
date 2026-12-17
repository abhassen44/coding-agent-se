"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
} from "@mui/material";
import { MonoBadge } from "@/components/ui";
import { DarkGradientBg, MotionSwitch, StatusBarPill } from "@/components/motion";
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
            <DarkGradientBg className="border-b border-slate-400/15">
                <header className="flex flex-col justify-between gap-6 px-8 pt-8 pb-6 lg:flex-row lg:items-end">
                    <div>
                        <StatusBarPill
                            label="RBAC & ACCESS GOVERNANCE"
                            detail={`${total} registered identit${total === 1 ? "y" : "ies"}`}
                            status="online"
                        />
                        <h1 className="mt-4 font-display text-3xl font-medium leading-[1.1] tracking-[-0.025em] text-[#EEF1FA] lg:text-[36px]">
                            User &amp; Workspace Governance
                        </h1>
                        <p className="mt-1.5 font-mono text-xs text-[#9BA3BC]">
                            {total} total registered identities · page {page} of {Math.max(1, totalPages)}
                        </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                        <button
                            type="button"
                            onClick={() => void fetchUsers()}
                            disabled={loading}
                            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-400/20 bg-[#0E111A] px-4 font-mono text-xs text-[#EEF1FA] transition-colors hover:border-[#22D3EE]/50 hover:text-[#22D3EE] disabled:opacity-50"
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#6366F1]" : ""}`} />
                            Refresh Users
                        </button>
                    </div>
                </header>
            </DarkGradientBg>

            {/* Search & Role Filter Toolbar */}
            <section className="flex flex-col items-stretch justify-between gap-4 border-b border-slate-400/15 bg-[#070910] px-8 py-4 md:flex-row md:items-center">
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
                        className="h-9 w-full rounded-lg border border-slate-400/20 bg-[#0E111A] px-3 font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:border-[#6366F1] focus:outline-none"
                    />
                    <button
                        type="button"
                        className="inline-flex h-9 items-center justify-center rounded-lg bg-[#6366F1] px-4 font-mono text-xs font-medium text-[#EEF1FA] shadow-[0_0_16px_rgba(99,102,241,0.3)] transition-colors hover:bg-[#7C3AED]"
                        onClick={() => {
                            setSearch(searchInput);
                            setPage(1);
                        }}
                    >
                        Search
                    </button>
                    {search ? (
                        <button
                            type="button"
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-400/20 bg-[#0E111A] px-3 font-mono text-xs text-[#9BA3BC] transition-colors hover:border-[#22D3EE]/50 hover:text-[#EEF1FA]"
                            onClick={() => {
                                setSearch("");
                                setSearchInput("");
                                setPage(1);
                            }}
                        >
                            Clear
                        </button>
                    ) : null}
                </div>

                <div className="self-start md:self-auto" aria-label="Role Filter">
                    <MotionSwitch
                        layoutId="admin-users-role-filter"
                        size="md"
                        value={roleFilter}
                        onChange={setRoleFilter}
                        options={[
                            { value: "ALL", label: "ALL" },
                            { value: "ADMIN", label: "ADMINS" },
                            { value: "BANNED", label: "BANNED" },
                        ]}
                    />
                </div>
            </section>

            {error ? (
                <div className="mx-8 mt-4 rounded-xl border border-[#FF5543]/70 bg-[#FF5543]/15 px-4 py-3 font-mono text-xs text-[#FFB4A9]">
                    {error}
                </div>
            ) : null}

            {/* Architectural Dark Glass RBAC Table */}
            <section className="mx-8 my-6 overflow-x-auto rounded-2xl border border-slate-400/15 bg-[#0E111A]/90 backdrop-blur-md">
                <table className="w-full border-collapse text-left text-sm">
                    <thead>
                        <tr className="border-b border-slate-400/15 bg-[#070910]/80 font-mono text-[11px] uppercase tracking-[0.14em] text-[#9BA3BC]">
                            <th className="px-6 py-3.5 font-medium">IDENTITY</th>
                            <th className="px-6 py-3.5 font-medium">ROLE</th>
                            <th className="px-6 py-3.5 font-medium">STATUS</th>
                            <th className="px-6 py-3.5 font-medium">JOINED</th>
                            <th className="px-6 py-3.5 text-right font-medium">ACTIONS</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-400/10">
                        {loading ? (
                            <tr>
                                <td colSpan={5} className="py-16 text-center">
                                    <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-slate-400/20 border-t-[#6366F1]" />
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
                                <tr key={user.id} className="transition-colors hover:bg-[#151A28]/70">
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
                                                <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400/20 border-t-[#6366F1]" />
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => act(user.id, user.role === "admin" ? "demote" : "promote")}
                                                        className="rounded-md border border-slate-400/20 bg-transparent px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#9BA3BC] transition-colors hover:border-[#6366F1] hover:text-[#EEF1FA]"
                                                    >
                                                        {user.role === "admin" ? "Demote" : "Promote"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => act(user.id, user.is_active ? "ban" : "unban")}
                                                        className={`rounded-md border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition-colors ${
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
                                                        className="rounded-md border border-[#FF5543]/70 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#FFB4A9] transition-colors hover:bg-[#FF5543] hover:text-[#EEF1FA]"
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
                <div className="mx-8 mb-8 flex items-center justify-between rounded-xl border border-slate-400/15 bg-[#0E111A]/80 px-6 py-3.5 font-mono text-xs text-[#9BA3BC]">
                    <span>
                        Page {page} of {totalPages}
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            disabled={page === 1}
                            onClick={() => setPage((current) => current - 1)}
                            className="rounded-lg border border-slate-400/20 bg-[#151A28] px-3 py-1.5 text-[#EEF1FA] transition-colors hover:border-[#6366F1] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            disabled={page === totalPages}
                            onClick={() => setPage((current) => current + 1)}
                            className="rounded-lg border border-slate-400/20 bg-[#151A28] px-3 py-1.5 text-[#EEF1FA] transition-colors hover:border-[#6366F1] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Next
                        </button>
                    </div>
                </div>
            ) : null}

            <Dialog
                open={Boolean(confirmDelete)}
                onClose={() => setConfirmDelete(null)}
                maxWidth="xs"
                fullWidth
                slotProps={{
                    paper: {
                        sx: {
                            bgcolor: "#151A28",
                            color: "#EEF1FA",
                            border: "1px solid rgba(148, 163, 184, 0.22)",
                            borderTop: "2px solid #FF5543",
                            borderRadius: "14px",
                            backgroundImage: "none",
                        },
                    },
                }}
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#FFB4A9]">
                        IRREVERSIBLE GOVERNANCE ACTION
                    </div>
                    <span className="font-display text-lg font-medium text-[#EEF1FA]">
                        Delete User
                    </span>
                </DialogTitle>
                <DialogContent>
                    <p className="text-sm text-[#9BA3BC]">
                        This will permanently delete{" "}
                        <strong className="text-[#EEF1FA]">{confirmDelete?.email}</strong> and all associated data.
                        This action cannot be undone.
                    </p>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5, borderTop: "1px solid rgba(148, 163, 184, 0.14)" }}>
                    <button
                        type="button"
                        onClick={() => setConfirmDelete(null)}
                        className="rounded-lg border border-slate-400/20 bg-[#0E111A] px-3.5 py-1.5 font-mono text-xs text-[#9BA3BC] transition-colors hover:text-[#EEF1FA]"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() => confirmDelete && void act(confirmDelete.id, "delete")}
                        className="rounded-lg bg-[#FF5543] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#EEF1FA] transition-colors hover:bg-[#E04332]"
                    >
                        Delete User
                    </button>
                </DialogActions>
            </Dialog>
        </div>
    );
}
