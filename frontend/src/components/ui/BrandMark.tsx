import React from "react";

interface BrandMarkProps {
    label?: string;
    size?: "sm" | "md";
    className?: string;
}

/**
 * Canonical concentric ICA mark (#6366F1 square + #34D399 emerald center)
 * paired with uppercase JetBrains Mono wordmark.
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
                className={`relative inline-flex ${outerDim} shrink-0 items-center justify-center bg-[#6366F1] ${innerPad}`}
                aria-hidden="true"
            >
                <span className="flex h-full w-full items-center justify-center border border-[#EEF1FA]/85">
                    <span className="h-1.5 w-1.5 bg-[#34D399]" />
                </span>
            </span>
            {label ? (
                <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#EEF1FA] whitespace-nowrap">
                    {label}
                </span>
            ) : null}
        </span>
    );
}
