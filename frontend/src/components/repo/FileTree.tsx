"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen } from "lucide-react";

interface FileNode {
    name: string;
    path: string;
    type: "file" | "folder";
    children?: FileNode[];
    language?: string;
    size?: number;
}

interface FileTreeProps {
    files: FileNode[];
    onFileSelect: (file: FileNode) => void;
    selectedPath?: string;
}

interface TreeNodeProps {
    node: FileNode;
    depth: number;
    onSelect: (file: FileNode) => void;
    selectedPath?: string;
}

function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function TreeNode({ node, depth, onSelect, selectedPath }: TreeNodeProps) {
    const [isOpen, setIsOpen] = useState(false);
    const isSelected = node.path === selectedPath;
    const isFolder = node.type === "folder";
    const hasChildren = isFolder && Boolean(node.children?.length);

    const handleClick = () => {
        if (isFolder) {
            setIsOpen((prev) => !prev);
        } else {
            onSelect(node);
        }
    };

    return (
        <div>
            <button
                type="button"
                onClick={handleClick}
                style={{ paddingLeft: `${depth * 14 + 10}px` }}
                className={`flex w-full items-center gap-2 border-l-2 py-1.5 pr-3 text-left transition-colors ${
                    isSelected
                        ? "border-l-[#C2EAE0] bg-[#141414] text-[#F5F5F5]"
                        : "border-l-transparent text-[#F5F5F5]/65 hover:bg-[#141414]/60 hover:text-[#F5F5F5]"
                }`}
            >
                {hasChildren ? (
                    isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#F5F5F5]/45" />
                    ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#F5F5F5]/45" />
                    )
                ) : (
                    <span className="inline-block w-3.5 shrink-0" />
                )}

                {isFolder ? (
                    isOpen ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#C2EAE0]" />
                    ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-[#C2EAE0]" />
                    )
                ) : (
                    <FileCode2
                        className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected ? "text-[#2CE890]" : "text-[#F5F5F5]/45"
                        }`}
                    />
                )}

                <span className="flex-1 truncate font-mono text-xs">{node.name}</span>

                {!isFolder && node.size !== undefined ? (
                    <span className="shrink-0 font-mono text-[10px] text-[#F5F5F5]/40">
                        {formatSize(node.size)}
                    </span>
                ) : null}
            </button>

            {isFolder && isOpen && node.children ? (
                <div>
                    {node.children.map((child) => (
                        <TreeNode
                            key={child.path}
                            node={child}
                            depth={depth + 1}
                            onSelect={onSelect}
                            selectedPath={selectedPath}
                        />
                    ))}
                </div>
            ) : null}
        </div>
    );
}

export default function FileTree({ files, onFileSelect, selectedPath }: FileTreeProps) {
    return (
        <div className="flex h-full flex-col bg-[#0E0E0F] text-[#F5F5F5]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0B0B0B] px-4 py-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]/60">
                    REPOSITORY FILES
                </span>
                <span className="font-mono text-[10px] text-[#F5F5F5]/45">{files.length}</span>
            </div>

            <div className="flex-1 overflow-y-auto py-1.5">
                {files.map((file) => (
                    <TreeNode
                        key={file.path}
                        node={file}
                        depth={0}
                        onSelect={onFileSelect}
                        selectedPath={selectedPath}
                    />
                ))}
                {files.length === 0 ? (
                    <div className="px-4 py-8 text-center font-mono text-xs text-[#F5F5F5]/45">
                        No files in this repository
                    </div>
                ) : null}
            </div>
        </div>
    );
}

export type { FileNode, FileTreeProps };
