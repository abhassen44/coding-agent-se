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
    obsidian: "bg-[#07080D]",
    surface: "bg-[#0E1019]",
    band: "indigo-starfield",
    elevated: "bg-[#181C32]",
    spotlight: "bg-[#16192C]",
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
    const borderCls = railColor === "indigo" ? "border-[#2E3459]" : "border-[#1F2233]";

    return (
        <Tag className={`w-full ${SURFACE_CLASS[surface]} ${className}`}>
            <div className={`mx-auto max-w-[1280px] border-x ${borderCls} ${innerClassName}`}>
                {children}
            </div>
        </Tag>
    );
}
