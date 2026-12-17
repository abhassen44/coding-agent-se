import React from 'react';
import { X, Circle } from 'lucide-react';
import { getWorkspaceFileIcon } from './fileIcons';

export interface EditorTab {
    path: string;
    isDirty: boolean;
}

interface EditorTabsProps {
    tabs: EditorTab[];
    activePath: string | null;
    onSelect: (path: string) => void;
    onClose: (path: string) => void;
}

export const EditorTabs: React.FC<EditorTabsProps> = ({ tabs, activePath, onSelect, onClose }) => {
    return (
        <div className="no-scrollbar flex h-9 shrink-0 overflow-x-auto border-b border-white/[0.08] bg-[#0B0B0B]">
            {tabs.map((tab) => {
                const isActive = tab.path === activePath;
                const filename = tab.path.split('/').pop() || tab.path;

                return (
                    <div
                        key={tab.path}
                        onClick={() => onSelect(tab.path)}
                        className={`group flex h-9 min-w-[124px] max-w-[210px] shrink-0 cursor-pointer select-none items-center border-r border-white/[0.08] px-3 transition-colors ${
                            isActive
                                ? 'border-t-2 border-t-[#C2EAE0] bg-[#090802] text-[#F5F5F5]'
                                : 'bg-[#0B0B0B] text-[#F5F5F5]/60 hover:bg-[#141414] hover:text-[#F5F5F5]'
                        }`}
                        title={tab.path}
                    >
                        {getWorkspaceFileIcon(filename, 'h-3.5 w-3.5 shrink-0')}
                        <span className="ml-2 mr-2 flex-1 truncate font-mono text-xs">{filename}</span>

                        <div
                            className="flex h-5 w-5 items-center justify-center rounded text-[#F5F5F5]/45 transition-colors hover:bg-[#141414] hover:text-[#F5F5F5]"
                            onClick={(e) => {
                                e.stopPropagation();
                                onClose(tab.path);
                            }}
                        >
                            {tab.isDirty ? (
                                <Circle className="h-2 w-2 fill-[#E8CB2C] text-[#E8CB2C] group-hover:hidden" />
                            ) : null}
                            <X className={`h-3.5 w-3.5 ${tab.isDirty ? 'hidden group-hover:block' : ''}`} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
