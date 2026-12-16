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
        <div className="no-scrollbar flex h-9 shrink-0 overflow-x-auto border-b border-[#323663] bg-[#0E1019]">
            {tabs.map((tab) => {
                const isActive = tab.path === activePath;
                const filename = tab.path.split('/').pop() || tab.path;

                return (
                    <div
                        key={tab.path}
                        onClick={() => onSelect(tab.path)}
                        className={`group flex h-9 min-w-[124px] max-w-[210px] shrink-0 cursor-pointer select-none items-center border-r border-[#323663] px-3 transition-colors ${
                            isActive
                                ? 'border-t-2 border-t-[#6366F1] bg-[#090B12] text-[#EEF1FA]'
                                : 'bg-[#0E1019] text-[#9BA3BC] hover:bg-[#181C32] hover:text-[#EEF1FA]'
                        }`}
                        title={tab.path}
                    >
                        {getWorkspaceFileIcon(filename, 'h-3.5 w-3.5 shrink-0')}
                        <span className="ml-2 mr-2 flex-1 truncate font-mono text-xs">{filename}</span>

                        <div
                            className="flex h-5 w-5 items-center justify-center text-[#666F8D] transition-colors hover:bg-[#181C32] hover:text-[#EEF1FA]"
                            onClick={(e) => {
                                e.stopPropagation();
                                onClose(tab.path);
                            }}
                        >
                            {tab.isDirty ? (
                                <Circle className="h-2 w-2 fill-[#F59E0B] text-[#F59E0B] group-hover:hidden" />
                            ) : null}
                            <X className={`h-3.5 w-3.5 ${tab.isDirty ? 'hidden group-hover:block' : ''}`} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
