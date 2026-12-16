import Link from "next/link";
import React from "react";

export type SharpButtonVariant = "primary" | "vermilion" | "secondary" | "ghost" | "danger";

interface SharpButtonBase {
    variant?: SharpButtonVariant;
    size?: "sm" | "md" | "lg";
    radius?: "sharp" | "ctrl" | "cta";
    className?: string;
    children: React.ReactNode;
}

interface SharpButtonAsButton
    extends SharpButtonBase,
        Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> {
    href?: undefined;
}

interface SharpButtonAsLink extends SharpButtonBase {
    href: string;
}

export type SharpButtonProps = SharpButtonAsButton | SharpButtonAsLink;

const VARIANT_CLS: Record<SharpButtonVariant, string> = {
    primary: "bg-[#6366F1] text-[#FFFFFF] border border-[#6366F1] hover:bg-[#7C3AED] hover:border-[#7C3AED]",
    vermilion: "bg-[#FF5543] text-[#FFFFFF] border border-[#FF5543] hover:bg-[#E04332] hover:border-[#E04332]",
    secondary: "bg-[#0E1019] text-[#EEF1FA] border border-[#323663] hover:border-[#6366F1] hover:text-[#FFFFFF]",
    ghost: "bg-transparent text-[#9BA3BC] border border-[#1F2233] hover:border-[#6366F1] hover:text-[#EEF1FA]",
    danger: "bg-[#FF5543]/15 text-[#FF5543] border border-[#FF5543]/60 hover:bg-[#FF5543] hover:text-[#FFFFFF]",
};

const SIZE_CLS: Record<NonNullable<SharpButtonBase["size"]>, string> = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-xs",
    lg: "px-5 py-2.5 text-sm",
};

const RADIUS_CLS: Record<NonNullable<SharpButtonBase["radius"]>, string> = {
    sharp: "rounded-none",
    ctrl: "rounded-[2px]",
    cta: "rounded-[4px]",
};

/**
 * Architectural sharp rectangular button/link obeying the strict 0px-2px radius rule
 * (4px reserved strictly for landing Vermilion urgency CTA).
 */
export function SharpButton(props: SharpButtonProps) {
    const {
        variant = "primary",
        size = "md",
        radius = "ctrl",
        className = "",
        children,
    } = props;

    const baseClasses = `inline-flex items-center justify-center gap-2 font-mono font-medium uppercase tracking-[0.08em] whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLS[variant]} ${SIZE_CLS[size]} ${RADIUS_CLS[radius]} ${className}`;

    if ("href" in props && props.href !== undefined) {
        return (
            <Link href={props.href} className={baseClasses}>
                {children}
            </Link>
        );
    }

    const { type = "button", onClick, disabled, title, "aria-label": ariaLabel } = props;
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            title={title}
            aria-label={ariaLabel}
            className={baseClasses}
        >
            {children}
        </button>
    );
}
