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
        <div className="text-[#F5F5F5]">
            {/* Top Header */}
            <DarkGradientBg className="border-b border-white/[0.08]">
                <header className="flex flex-col justify-between gap-6 px-8 pt-8 pb-6 lg:flex-row lg:items-end">
                    <div>
                        <StatusBarPill
                            label="RBAC & ACCESS GOVERNANCE"
                            detail={`${total} registered identit${total === 1 ? "y" : "ies"}`}
                            status="online"
                        />
                        <h1 className="mt-4 font-display text-3xl font-normal leading-[1.1] tracking-[-0.025em] text-[#F5F5F5] lg:text-[36px]">
                            User &amp; Workspace Governance
                        </h1>
                        <p className="mt-1.5 font-mono text-xs text-[#F5F5F5]/55">
                            {total} total registered identities · page {page} of {Math.max(1, totalPages)}
                        </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                        <button
                            type="button"
                            onClick={() => void fetchUsers()}
                            disabled={loading}
                            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0B0B0B] px-4 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/50 hover:text-[#C2EAE0] disabled:opacity-50"
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-[#C2EAE0]" : ""}`} />
                            Refresh Users
                        </button>
                    </div>
                </header>
            </DarkGradientBg>

            {/* Search & Role Filter Toolbar */}
            <section className="flex flex-col items-stretch justify-between gap-4 border-b border-white/[0.08] bg-[#0B0B0B] px-8 py-4 md:flex-row md:items-center">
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
                        className="h-9 w-full rounded-lg border border-white/[0.12] bg-[#090802] px-3 font-mono text-xs text-[#F5F5F5] placeholder:text-[#F5F5F5]/35 focus:border-[#C2EAE0] focus:outline-none"
                    />
                    <button
                        type="button"
                        className="inline-flex h-9 items-center justify-center rounded-lg bg-[#C2EAE0] px-4 font-mono text-xs font-medium text-[#090802] transition-colors hover:bg-[#D4F2EA]"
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
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-white/[0.12] bg-[#141414] px-3 font-mono text-xs text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/50 hover:text-[#F5F5F5]"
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
                <div className="mx-8 mt-4 rounded-xl border border-[#FF4D55]/60 bg-[#FF4D55]/15 px-4 py-3 font-mono text-xs text-[#FF8C91]">
                    {error}
                </div>
            ) : null}

            {/* Architectural Dark RBAC Table */}
            <section className="mx-8 my-6 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0B0B0B]">
                <table className="w-full border-collapse text-left text-sm">
                    <thead>
                        <tr className="border-b border-white/[0.08] bg-[#141414] font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                            <th className="px-6 py-3.5 font-medium">IDENTITY</th>
                            <th className="px-6 py-3.5 font-medium">ROLE</th>
                            <th className="px-6 py-3.5 font-medium">STATUS</th>
                            <th className="px-6 py-3.5 font-medium">JOINED</th>
                            <th className="px-6 py-3.5 text-right font-medium">ACTIONS</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                        {loading ? (
                            <tr>
                                <td colSpan={5} className="py-16 text-center">
                                    <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-white/[0.12] border-t-[#C2EAE0]" />
                                </td>
                            </tr>
                        ) : visibleUsers.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="py-16 text-center font-mono text-xs text-[#F5F5F5]/45">
                                    No users found matching current filter
                                </td>
                            </tr>
                        ) : (
                            visibleUsers.map((user) => (
                                <tr key={user.id} className="transition-colors hover:bg-[#141414]">
                                    <td className="px-6 py-4">
                                        <div className="font-medium text-[#F5F5F5]">
                                            {user.full_name || "ICA Engineer"}
                                        </div>
                                        <div className="font-mono text-xs text-[#F5F5F5]/55">{user.email}</div>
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
                                    <td className="px-6 py-4 font-mono text-xs text-[#F5F5F5]/60">
                                        {new Date(user.created_at).toLocaleDateString()}
                                    </td>
                                    <td className="whitespace-nowrap px-6 py-4 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            {actionLoading === user.id ? (
                                                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/[0.12] border-t-[#C2EAE0]" />
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => act(user.id, user.role === "admin" ? "demote" : "promote")}
                                                        className="rounded-md border border-white/[0.12] bg-transparent px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#F5F5F5]/70 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                                                    >
                                                        {user.role === "admin" ? "Demote" : "Promote"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => act(user.id, user.is_active ? "ban" : "unban")}
                                                        className={`rounded-md border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                                                            user.is_active
                                                                ? "border-[#E8CB2C]/60 text-[#E8CB2C] hover:bg-[#E8CB2C]/15"
                                                                : "border-[#2CE890]/60 text-[#2CE890] hover:bg-[#2CE890]/15"
                                                        }`}
                                                    >
                                                        {user.is_active ? "Ban" : "Unban"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDelete(user)}
                                                        className="rounded-md border border-[#FF4D55]/60 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#FF8C91] transition-colors hover:bg-[#FF4D55] hover:text-[#FFFFFF]"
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
                <div className="mx-8 mb-8 flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0B0B0B] px-6 py-3.5 font-mono text-xs text-[#F5F5F5]/60">
                    <span>
                        Page {page} of {totalPages}
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            disabled={page === 1}
                            onClick={() => setPage((current) => current - 1)}
                            className="rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-1.5 text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            disabled={page === totalPages}
                            onClick={() => setPage((current) => current + 1)}
                            className="rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-1.5 text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60 disabled:cursor-not-allowed disabled:opacity-40"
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
                            bgcolor: "#141414",
                            color: "#F5F5F5",
                            border: "1px solid rgba(255, 255, 255, 0.12)",
                            borderTop: "2px solid #FF4D55",
                            borderRadius: "12px",
                            backgroundImage: "none",
                        },
                    },
                }}
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#FF8C91]">
                        IRREVERSIBLE GOVERNANCE ACTION
                    </div>
                    <span className="font-display text-lg font-medium text-[#F5F5F5]">
                        Delete User
                    </span>
                </DialogTitle>
                <DialogContent>
                    <p className="text-sm text-[#F5F5F5]/65">
                        This will permanently delete{" "}
                        <strong className="text-[#F5F5F5]">{confirmDelete?.email}</strong> and all associated data.
                        This action cannot be undone.
                    </p>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5, borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}>
                    <button
                        type="button"
                        onClick={() => setConfirmDelete(null)}
                        className="rounded-lg border border-white/[0.12] bg-[#0B0B0B] px-3.5 py-1.5 font-mono text-xs text-[#F5F5F5]/65 transition-colors hover:text-[#F5F5F5]"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() => confirmDelete && void act(confirmDelete.id, "delete")}
                        className="rounded-lg bg-[#FF4D55] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#E04332]"
                    >
                        Delete User
                    </button>
                </DialogActions>
            </Dialog>
        </div>
    );
}
