'use client';

import React from 'react';

interface DiffViewerProps {
    content: string;
    path: string;
}

/**
 * Simple code preview for proposed file changes.
 * Shows the new file content with syntax-highlighted preview.
 */
export const DiffViewer: React.FC<DiffViewerProps> = ({ content, path }) => {
    const ext = path.split('.').pop() || '';
    const langMap: Record<string, string> = {
        py: 'Python', js: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript',
        jsx: 'JavaScript', html: 'HTML', css: 'CSS', json: 'JSON',
        md: 'Markdown', sh: 'Shell', yaml: 'YAML', yml: 'YAML',
        go: 'Go', rs: 'Rust', java: 'Java', rb: 'Ruby',
    };

    const language = langMap[ext] || ext.toUpperCase();
    const lines = content.split('\n');
    const displayLines = lines.slice(0, 50); // Show first 50 lines
    const truncated = lines.length > 50;

    return (
        <div className="overflow-hidden border border-[#323663] bg-[#090B12]">
            {/* File header */}
            <div className="flex items-center justify-between border-b border-[#323663] bg-[#0E1019] px-3 py-1.5">
                <span className="font-mono text-[11px] text-[#93C5FD]">{path}</span>
                <span className="font-mono text-[10px] text-[#666F8D]">{language} · {lines.length} lines</span>
            </div>

            {/* Code content */}
            <div className="max-h-64 overflow-x-auto overflow-y-auto">
                <table className="w-full font-mono text-[11px] leading-4">
                    <tbody>
                        {displayLines.map((line, i) => (
                            <tr key={i} className="hover:bg-[#181C32]/60">
                                <td className="w-8 select-none pl-2 pr-2 text-right align-top text-[#666F8D]">
                                    {i + 1}
                                </td>
                                <td className="whitespace-pre pr-3 text-[#34D399]">
                                    <span className="mr-1 text-[#34D399]/60">+</span>
                                    {line}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {truncated && (
                    <div className="border-t border-[#1F2233] px-3 py-1.5 font-mono text-[10px] text-[#666F8D]">
                        ... and {lines.length - 50} more lines
                    </div>
                )}
            </div>
        </div>
    );
};
