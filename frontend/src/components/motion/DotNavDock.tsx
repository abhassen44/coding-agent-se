'use client';

import React, { useEffect, useState } from 'react';
import Tooltip from '@mui/material/Tooltip';

export interface DotSection {
    id: string;
    label: string;
}

/**
 * Minimal section progress indicator in Akai monochrome obsidian + pale-mint accent.
 */
export function DotNavDock({ sections }: { sections: DotSection[] }) {
    const [activeId, setActiveId] = useState(sections[0]?.id || '');

    useEffect(() => {
        if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
        const observers: IntersectionObserver[] = [];

        sections.forEach((sec) => {
            const el = document.getElementById(sec.id);
            if (!el) return;
            const obs = new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        if (entry.isIntersecting) {
                            setActiveId(sec.id);
                        }
                    }
                },
                { rootMargin: '-40% 0px -40% 0px' }
            );
            obs.observe(el);
            observers.push(obs);
        });

        return () => observers.forEach((o) => o.disconnect());
    }, [sections]);

    const scrollTo = (id: string) => {
        const el = document.getElementById(id);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    return (
        <aside
            aria-label="Section progress navigation"
            className="fixed top-1/2 right-5 z-30 hidden -translate-y-1/2 flex-col items-center gap-3 rounded-full border border-white/10 bg-[#0E0E0F]/85 px-2 py-3 backdrop-blur-xl xl:flex"
        >
            {sections.map((sec) => {
                const isActive = sec.id === activeId;
                return (
                    <Tooltip key={sec.id} title={sec.label} placement="left" arrow>
                        <button
                            type="button"
                            onClick={() => scrollTo(sec.id)}
                            aria-label={`Jump to ${sec.label}`}
                            className={`h-2 w-2 rounded-full transition-all ${
                                isActive
                                    ? 'scale-125 bg-[#C2EAE0]'
                                    : 'bg-white/20 hover:bg-white/60'
                            }`}
                        />
                    </Tooltip>
                );
            })}
        </aside>
    );
}
