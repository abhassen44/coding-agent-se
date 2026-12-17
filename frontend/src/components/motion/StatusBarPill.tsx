'use client';

import React from 'react';

interface StatusBarPillProps {
    label: string;
    detail?: string;
    status?: 'online' | 'busy' | 'idle' | 'error';
    className?: string;
}

const STATUS_DOT: Record<'online' | 'busy' | 'idle' | 'error', string> = {
    online: 'bg-[#2CE890]',
    busy: 'bg-[#C2EAE0]',
    idle: 'bg-[#F5F5F5]/40',
    error: 'bg-[#FF4D55]',
};

/**
 * Akai-style hairline ticker & runtime pill (#f5f5f50f surface + 1px white/10% border).
 */
export function StatusBarPill({
    label,
    detail,
    status = 'online',
    className = '',
}: StatusBarPillProps) {
    return (
        <div
            className={`inline-flex items-center gap-2 rounded-[6px] border border-white/10 bg-[#f5f5f5]/[0.06] px-3 py-1 font-mono text-[10px] tracking-[0.04em] text-[#F5F5F5]/75 backdrop-blur-md ${className}`}
        >
            <span className="relative flex h-1.5 w-1.5 items-center justify-center">
                {(status === 'online' || status === 'busy') && (
                    <span
                        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-50 ${
                            status === 'online' ? 'bg-[#2CE890]' : 'bg-[#C2EAE0]'
                        }`}
                    />
                )}
                <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
            </span>
            <span className="font-medium text-[#F5F5F5]">{label}</span>
            {detail ? <span className="text-[#F5F5F5]/45">· {detail}</span> : null}
        </div>
    );
}
