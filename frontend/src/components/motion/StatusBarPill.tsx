'use client';

import React from 'react';

interface StatusBarPillProps {
    label: string;
    detail?: string;
    status?: 'online' | 'busy' | 'idle' | 'error';
    className?: string;
}

const STATUS_DOT: Record<'online' | 'busy' | 'idle' | 'error', string> = {
    online: 'bg-[#34D399] shadow-[0_0_10px_#34D399]',
    busy: 'bg-[#22D3EE] shadow-[0_0_10px_#22D3EE]',
    idle: 'bg-[#93C5FD]',
    error: 'bg-[#FF5543] shadow-[0_0_10px_#FF5543]',
};

/**
 * Compact operational status bar inspired by 21st.dev/openstatusHQ/status-bar.
 */
export function StatusBarPill({
    label,
    detail,
    status = 'online',
    className = '',
}: StatusBarPillProps) {
    return (
        <div
            className={`inline-flex items-center gap-2 rounded-full border border-slate-400/15 bg-[#0E111A]/90 px-3 py-1 font-mono text-[11px] text-[#9BA3BC] backdrop-blur-md ${className}`}
        >
            <span className="relative flex h-2 w-2 items-center justify-center">
                {(status === 'online' || status === 'busy') && (
                    <span
                        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${
                            status === 'online' ? 'bg-[#34D399]' : 'bg-[#22D3EE]'
                        }`}
                    />
                )}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
            </span>
            <span className="font-medium text-[#EEF1FA]">{label}</span>
            {detail ? <span className="text-[#666F8D]">· {detail}</span> : null}
        </div>
    );
}
