import React from "react";

interface BrandMarkProps {
    label?: string;
    size?: "sm" | "md";
    className?: string;
}

/**
 * Monochrome ICA geometric aperture mark (#F5F5F5 rim + #C2EAE0 mint core)
 * matching the warm obsidian editorial design system.
 */
export function BrandMark({
    label = "ICA",
    size = "md",
    className = "",
}: BrandMarkProps) {
    const outerDim = size === "sm" ? "h-4 w-4" : "h-5 w-5";
    const innerPad = size === "sm" ? "p-[3px]" : "p-[4px]";

    return (
        <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
            <span
                className={`relative inline-flex ${outerDim} shrink-0 items-center justify-center rounded-[3px] border border-white/25 bg-[#141414] ${innerPad}`}
                aria-hidden="true"
            >
                <span className="flex h-full w-full items-center justify-center rounded-[1px] border border-white/30">
                    <span className="h-1.5 w-1.5 rounded-[1px] bg-[#C2EAE0]" />
                </span>
            </span>
            {label ? (
                <span className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#F5F5F5] whitespace-nowrap">
                    {label}
                </span>
            ) : null}
        </span>
    );
}
