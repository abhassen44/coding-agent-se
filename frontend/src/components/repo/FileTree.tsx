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
                        ? "border-l-[#6366F1] bg-[#212645] text-[#EEF1FA]"
                        : "border-l-transparent text-[#9BA3BC] hover:bg-[#181C32] hover:text-[#EEF1FA]"
                }`}
            >
                {hasChildren ? (
                    isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#666F8D]" />
                    ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#666F8D]" />
                    )
                ) : (
                    <span className="inline-block w-3.5 shrink-0" />
                )}

                {isFolder ? (
                    isOpen ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                    ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                    )
                ) : (
                    <FileCode2
                        className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected ? "text-[#34D399]" : "text-[#666F8D]"
                        }`}
                    />
                )}

                <span className="flex-1 truncate font-mono text-xs">{node.name}</span>

                {!isFolder && node.size !== undefined ? (
                    <span className="shrink-0 font-mono text-[10px] text-[#666F8D]">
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
        <div className="flex h-full flex-col bg-[#131629] text-[#EEF1FA]">
            <div className="flex items-center justify-between border-b border-[#323663] bg-[#0E1019] px-4 py-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9BA3BC]">
                    REPOSITORY FILES
                </span>
                <span className="font-mono text-[10px] text-[#666F8D]">{files.length}</span>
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
                    <div className="px-4 py-8 text-center font-mono text-xs text-[#666F8D]">
                        No files in this repository
                    </div>
                ) : null}
            </div>
        </div>
    );
}

export type { FileNode, FileTreeProps };
