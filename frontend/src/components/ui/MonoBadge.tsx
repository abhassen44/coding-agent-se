import React from "react";

export type MonoBadgeVariant = "emerald" | "indigo" | "vermilion" | "amber" | "outline" | "periwinkle";

interface MonoBadgeProps {
    children: React.ReactNode;
    variant?: MonoBadgeVariant;
    pulseDot?: boolean;
    className?: string;
}

const VARIANT_STYLES: Record<MonoBadgeVariant, string> = {
    emerald: "bg-[#C2EAE0]/15 text-[#C2EAE0] border border-[#C2EAE0]/30",
    indigo: "bg-white/[0.08] text-[#F5F5F5] border border-white/15",
    vermilion: "bg-[#FF4D55]/15 text-[#FF6A52] border border-[#FF4D55]/40",
    amber: "bg-[#E8CB2C]/15 text-[#E8CB2C] border border-[#E8CB2C]/35",
    periwinkle: "bg-[#141414] text-[#F5F5F5]/75 border border-white/12",
    outline: "bg-[#0E0E0F] text-[#C2EAE0] border border-white/15",
};

/**
 * Monochrome editorial status chip with 1px hairline border and subtle mint/live dot.
 */
export function MonoBadge({
    children,
    variant = "emerald",
    pulseDot = false,
    className = "",
}: MonoBadgeProps) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-[5px] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap ${VARIANT_STYLES[variant]} ${className}`}
        >
            {pulseDot ? (
                <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#2CE890]" aria-hidden="true" />
            ) : null}
            {children}
        </span>
    );
}
