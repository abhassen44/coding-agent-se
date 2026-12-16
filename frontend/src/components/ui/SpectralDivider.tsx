import React from "react";

interface SpectralDividerProps {
    withHalftone?: boolean;
    className?: string;
}

/**
 * Full-bleed 1.5px 4-stop spectral gradient divider, optionally paired with a Sourcegraph-style
 * 1-bit stippled halftone transition strip.
 */
export function SpectralDivider({
    withHalftone = false,
    className = "",
}: SpectralDividerProps) {
    return (
        <div className={`w-full select-none ${className}`} aria-hidden="true">
            <div className="spectral-divider" />
            {withHalftone ? (
                <div className="h-5 w-full bg-[#090B12] border-y border-[#1F2233] dither-halftone-rich" />
            ) : null}
        </div>
    );
}
