import React from "react";

interface SpectralDividerProps {
    withHalftone?: boolean;
    className?: string;
}

/**
 * Minimal 1px Akai-style hairline divider, optionally paired with monochrome stipple band.
 */
export function SpectralDivider({
    withHalftone = false,
    className = "",
}: SpectralDividerProps) {
    return (
        <div className={`w-full select-none ${className}`} aria-hidden="true">
            <div className="spectral-divider" />
            {withHalftone ? (
                <div className="h-5 w-full border-y border-white/[0.06] bg-[#0B0B0B] dither-halftone-rich" />
            ) : null}
        </div>
    );
}
