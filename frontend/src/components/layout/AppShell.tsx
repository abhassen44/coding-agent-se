"use client";

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import {
    Code2,
    FolderGit2,
    LayoutDashboard,
    MessageSquare,
    TerminalSquare,
    Upload,
} from "lucide-react";
import Sidebar from "./Sidebar";
import TopNav from "./TopNav";
import { DockNavItem, FloatingDock } from "@/components/motion";

interface AppShellProps {
    children: React.ReactNode;
}

const DOCK_ITEMS: DockNavItem[] = [
    { href: "/dashboard", label: "Command Hub", icon: <LayoutDashboard className="h-4 w-4" /> },
    { href: "/upload", label: "Ingest Repo", icon: <Upload className="h-4 w-4" /> },
    { href: "/repository", label: "Repository RAG", icon: <FolderGit2 className="h-4 w-4" /> },
    { href: "/chat", label: "AI Chat", icon: <MessageSquare className="h-4 w-4" /> },
    { href: "/execute", label: "Sandbox Runner", icon: <TerminalSquare className="h-4 w-4" /> },
    { href: "/workspace", label: "Docker IDE", icon: <Code2 className="h-4 w-4" /> },
];

function getShellMode(pathname: string) {
    if (
        pathname.startsWith("/login") ||
        pathname.startsWith("/register") ||
        pathname.startsWith("/workspace/") ||
        pathname.startsWith("/admin")
    ) {
        return { topNav: false, sidebar: false, dock: false, mainClassName: "min-h-screen" };
    }

    if (pathname === "/") {
        return {
            topNav: true,
            sidebar: false,
            dock: true,
            mainClassName: "min-h-screen overflow-x-hidden pb-20",
        };
    }

    const showDock =
        !pathname.startsWith("/chat") && !pathname.startsWith("/execute");

    return {
        topNav: true,
        sidebar: true,
        dock: showDock,
        mainClassName: showDock
            ? "pt-14 md:pl-56 min-h-screen overflow-x-hidden pb-20"
            : "pt-14 md:pl-56 min-h-screen overflow-x-hidden",
    };
}

export default function AppShell({ children }: AppShellProps) {
    const pathname = usePathname() || "/";
    const shellMode = useMemo(() => getShellMode(pathname), [pathname]);

    return (
        <>
            {shellMode.topNav ? <TopNav /> : null}
            {shellMode.sidebar ? <Sidebar /> : null}
            <main className={shellMode.mainClassName}>{children}</main>
            {shellMode.dock ? <FloatingDock items={DOCK_ITEMS} /> : null}
        </>
    );
}
