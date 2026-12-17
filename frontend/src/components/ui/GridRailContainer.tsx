import React from "react";

interface GridRailContainerProps {
    children: React.ReactNode;
    surface?: "obsidian" | "surface" | "band" | "elevated" | "spotlight";
    className?: string;
    innerClassName?: string;
    railColor?: "hairline" | "indigo";
    as?: "div" | "section" | "footer" | "header";
}

const SURFACE_CLASS: Record<NonNullable<GridRailContainerProps["surface"]>, string> = {
    obsidian: "bg-[#090802]",
    surface: "bg-[#0B0B0B]",
    band: "akai-halftone-surface",
    elevated: "bg-[#141414]",
    spotlight: "bg-[#1A1A1A]",
};

/**
 * Centered max-w-[1280px] layout band bordered continuously on left & right by 1px architectural rails.
 */
export function GridRailContainer({
    children,
    surface = "obsidian",
    className = "",
    innerClassName = "",
    railColor = "hairline",
    as: Tag = "section",
}: GridRailContainerProps) {
    const borderCls = railColor === "indigo" ? "border-white/[0.12]" : "border-white/[0.08]";

    return (
        <Tag className={`w-full ${SURFACE_CLASS[surface]} ${className}`}>
            <div className={`mx-auto max-w-[1280px] border-x ${borderCls} ${innerClassName}`}>
                {children}
            </div>
        </Tag>
    );
}
