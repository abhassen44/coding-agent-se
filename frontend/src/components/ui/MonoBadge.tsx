import React from "react";

export type MonoBadgeVariant = "emerald" | "indigo" | "vermilion" | "amber" | "outline" | "periwinkle";

interface MonoBadgeProps {
    children: React.ReactNode;
    variant?: MonoBadgeVariant;
    pulseDot?: boolean;
    className?: string;
}

const VARIANT_STYLES: Record<MonoBadgeVariant, string> = {
    emerald: "bg-[#34D399] text-[#07080D] border border-[#34D399]",
    indigo: "bg-[#6366F1] text-[#FFFFFF] border border-[#6366F1]",
    vermilion: "bg-[#FF5543] text-[#FFFFFF] border border-[#FF5543]",
    amber: "bg-[#F59E0B] text-[#07080D] border border-[#F59E0B]",
    periwinkle: "bg-[#0E1019] text-[#93C5FD] border border-[#323663]",
    outline: "bg-[#0E1019] text-[#34D399] border border-[#34D399]/70",
};

/**
 * Razor-sharp 0px square taxonomy & status chip in uppercase JetBrains Mono.
 */
export function MonoBadge({
    children,
    variant = "emerald",
    pulseDot = false,
    className = "",
}: MonoBadgeProps) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.11em] whitespace-nowrap ${VARIANT_STYLES[variant]} ${className}`}
        >
            {pulseDot ? (
                <span className="inline-block h-1.5 w-1.5 shrink-0 bg-[#2EFF7B]" aria-hidden="true" />
            ) : null}
            {children}
        </span>
    );
}
