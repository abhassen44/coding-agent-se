import React, { useEffect, useState } from 'react';
import {
    ChevronRight,
    ChevronDown,
    FolderIcon,
    MoreVertical,
    FilePlus,
    FolderPlus,
    Trash2
} from 'lucide-react';
import { FileNode } from '@/lib/api';
import { getWorkspaceFileIcon } from './fileIcons';

interface FileExplorerProps {
    entries: FileNode[];
    onFileSelect: (file: FileNode) => void;
    selectedPath?: string;
    onCreateFile?: (path: string, isDir: boolean) => void;
    onDelete?: (path: string) => void;
    currentPath: string;
    // New: fetch children for a directory path
    onFetchChildren?: (path: string) => Promise<FileNode[]>;
    refreshTrigger?: number;
}

const HIDDEN_NAMES = new Set(['.git', '.DS_Store', '__pycache__', 'node_modules']);

const FileTreeItem: React.FC<{
    node: FileNode;
    level: number;
    onSelect: (node: FileNode) => void;
    selectedPath?: string;
    onCreateClick: (path: string, isDir: boolean) => void;
    onDeleteClick: (path: string) => void;
    onFetchChildren?: (path: string) => Promise<FileNode[]>;
    refreshTrigger?: number;
}> = ({ node, level, onSelect, selectedPath, onCreateClick, onDeleteClick, onFetchChildren, refreshTrigger = 0 }) => {
    const isSelected = selectedPath === node.path;
    const [isHovered, setIsHovered] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);
    const [children, setChildren] = useState<FileNode[] | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        if (!isExpanded || node.type !== 'dir' || !onFetchChildren || refreshTrigger === 0) return;
        let cancelled = false;
        onFetchChildren(node.path)
            .then((kids) => {
                if (!cancelled) setChildren(kids);
            })
            .catch((err) => {
                console.error('Failed to refresh children:', err);
            });
        return () => {
            cancelled = true;
        };
    }, [refreshTrigger, isExpanded, node.path, node.type, onFetchChildren]);

    const handleClick = async () => {
        if (node.type === 'dir') {
            if (!isExpanded && onFetchChildren && !children) {
                setIsLoading(true);
                try {
                    const kids = await onFetchChildren(node.path);
                    setChildren(kids);
                } catch (err) {
                    console.error('Failed to fetch children:', err);
                }
                setIsLoading(false);
            }
            setIsExpanded(!isExpanded);
        } else {
            onSelect(node);
        }
    };

    // Sort children: dirs first, then alphabetical
    const sortedChildren = children
        ? [...children]
              .filter(c => !HIDDEN_NAMES.has(c.name))
              .sort((a, b) => {
                  if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
                  return a.name.localeCompare(b.name);
              })
        : [];

    return (
        <div className="select-none">
            <div
                className={`group flex cursor-pointer items-center border-l-2 py-1 px-2 transition-colors ${
                    isSelected
                        ? 'border-l-[#C2EAE0] bg-[#141414] text-[#F5F5F5]'
                        : 'border-l-transparent text-[#F5F5F5]/65 hover:bg-[#141414]/60 hover:text-[#F5F5F5]'
                }`}
                style={{ paddingLeft: `${level * 14 + 8}px` }}
                onClick={handleClick}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => { setIsHovered(false); setShowMenu(false); }}
            >
                {node.type === 'dir' ? (
                    <span className="mr-1 flex h-4 w-4 shrink-0 items-center justify-center text-[#F5F5F5]/45">
                        {isLoading ? (
                            <span className="h-3 w-3 animate-spin rounded-full border border-[#C2EAE0] border-t-transparent" />
                        ) : isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                        )}
                    </span>
                ) : (
                    <span className="mr-1 h-4 w-4 shrink-0" />
                )}

                <span className="mr-2 flex h-4 w-4 shrink-0 items-center justify-center">
                    {node.type === 'dir' ? (
                        <FolderIcon className={`h-3.5 w-3.5 ${isExpanded ? 'text-[#2CE890]' : 'text-[#C2EAE0]'}`} strokeWidth={1.5} />
                    ) : (
                        getWorkspaceFileIcon(node.name, 'h-3.5 w-3.5 shrink-0')
                    )}
                </span>

                <span className="flex-1 truncate font-mono text-xs">{node.name}</span>

                {node.size !== undefined && node.size !== null && node.type !== 'dir' && (
                    <span className="mr-2 hidden shrink-0 font-mono text-[10px] text-[#F5F5F5]/40 group-hover:inline">
                        {node.size < 1024 ? `${node.size}B` : `${(node.size / 1024).toFixed(1)}K`}
                    </span>
                )}

                {isHovered && (
                    <div className="relative flex items-center space-x-1 pr-1" onClick={e => e.stopPropagation()}>
                        <button
                            type="button"
                            className="p-1 text-[#F5F5F5]/60 hover:bg-[#090802] hover:text-[#F5F5F5]"
                            onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
                        >
                            <MoreVertical className="h-3.5 w-3.5" />
                        </button>

                        {showMenu && (
                            <div className="absolute right-0 top-6 z-50 w-36 overflow-hidden rounded-lg border border-white/[0.12] bg-[#141414] py-1 shadow-xl">
                                {node.type === 'dir' && (
                                    <>
                                        <button
                                            type="button"
                                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs text-[#F5F5F5] hover:bg-[#1E1E1E]"
                                            onClick={() => { setShowMenu(false); onCreateClick(node.path, false); }}
                                        >
                                            <FilePlus className="h-3.5 w-3.5 text-[#C2EAE0]" /> New File
                                        </button>
                                        <button
                                            type="button"
                                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs text-[#F5F5F5] hover:bg-[#1E1E1E]"
                                            onClick={() => { setShowMenu(false); onCreateClick(node.path, true); }}
                                        >
                                            <FolderPlus className="h-3.5 w-3.5 text-[#2CE890]" /> New Folder
                                        </button>
                                        <div className="my-1 border-t border-white/[0.08]"></div>
                                    </>
                                )}
                                <button
                                    type="button"
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs text-[#FF4D55] hover:bg-[#FF4D55]/15"
                                    onClick={() => { setShowMenu(false); onDeleteClick(node.path); }}
                                >
                                    <Trash2 className="h-3.5 w-3.5" /> Delete
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
            
            {/* Render children inline when expanded */}
            {isExpanded && sortedChildren.length > 0 && (
                <div>
                    {sortedChildren.map((child) => (
                        <FileTreeItem 
                            key={child.path}
                            node={child}
                            level={level + 1}
                            onSelect={onSelect}
                            selectedPath={selectedPath}
                            onCreateClick={onCreateClick}
                            onDeleteClick={onDeleteClick}
                            onFetchChildren={onFetchChildren}
                            refreshTrigger={refreshTrigger}
                        />
                    ))}
                </div>
            )}
            
            {isExpanded && children && sortedChildren.length === 0 && (
                <div className="font-mono text-[10px] italic text-[#F5F5F5]/40" style={{ paddingLeft: `${(level + 1) * 14 + 14}px` }}>
                    Empty
                </div>
            )}
        </div>
    );
};

export const FileExplorer: React.FC<FileExplorerProps> = ({ 
    entries, 
    onFileSelect, 
    selectedPath,
    onCreateFile,
    onDelete,
    currentPath,
    onFetchChildren,
    refreshTrigger = 0,
}) => {
    const handleCreateClick = (path: string, isDir: boolean) => {
        if (onCreateFile) onCreateFile(path, isDir);
    };

    const handleDeleteClick = (path: string) => {
        if (onDelete) onDelete(path);
    };

    // Filter hidden & sort: directories first, then alphabetical
    const sortedEntries = [...entries]
        .filter(e => !HIDDEN_NAMES.has(e.name))
        .sort((a, b) => {
            if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
            return a.name.localeCompare(b.name);
        });

    return (
        <div className="flex h-full select-none flex-col overflow-hidden border-r border-white/[0.08] bg-[#0E0E0F]">
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.08] px-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]/60">
                    FILES
                </span>
                <div className="flex space-x-1">
                    <button
                        type="button"
                        className="p-1 text-[#F5F5F5]/55 transition-colors hover:bg-[#141414] hover:text-[#C2EAE0]"
                        title="New File"
                        onClick={() => handleCreateClick(currentPath, false)}
                    >
                        <FilePlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                        type="button"
                        className="p-1 text-[#F5F5F5]/55 transition-colors hover:bg-[#141414] hover:text-[#C2EAE0]"
                        title="New Folder"
                        onClick={() => handleCreateClick(currentPath, true)}
                    >
                        <FolderPlus className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto py-1">
                {sortedEntries.length === 0 ? (
                    <div className="px-4 py-3 font-mono text-xs text-[#666F8D]">No files found</div>
                ) : (
                    sortedEntries.map((node) => (
                        <FileTreeItem
                            key={node.path}
                            node={node}
                            level={0}
                            onSelect={onFileSelect}
                            selectedPath={selectedPath}
                            onCreateClick={handleCreateClick}
                            onDeleteClick={handleDeleteClick}
                            onFetchChildren={onFetchChildren}
                            refreshTrigger={refreshTrigger}
                        />
                    ))
                )}
            </div>
        </div>
    );
};
