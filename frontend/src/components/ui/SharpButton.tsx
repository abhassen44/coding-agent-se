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
    primary: "bg-[#C2EAE0] text-[#090802] border border-[#C2EAE0] hover:bg-[#D6F3EB] hover:border-[#D6F3EB]",
    vermilion: "bg-[#FF4D55] text-[#F5F5F5] border border-[#FF4D55] hover:bg-[#E03D45]",
    secondary: "bg-[#141414] text-[#F5F5F5] border border-white/15 hover:border-white/30 hover:bg-[#1A1A1A]",
    ghost: "bg-transparent text-[#F5F5F5]/70 border border-white/10 hover:border-white/25 hover:text-[#F5F5F5]",
    danger: "bg-[#FF4D55]/15 text-[#FF6A52] border border-[#FF4D55]/50 hover:bg-[#FF4D55] hover:text-[#F5F5F5]",
};

const SIZE_CLS: Record<NonNullable<SharpButtonBase["size"]>, string> = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-xs",
    lg: "px-5 py-2.5 text-sm",
};

const RADIUS_CLS: Record<NonNullable<SharpButtonBase["radius"]>, string> = {
    sharp: "rounded-[2px]",
    ctrl: "rounded-[6px]",
    cta: "rounded-[6px]",
};

/**
 * Crisp Akai-inspired action button / link using pale mint primary (#C2EAE0)
 * and 1px hairline dark surfaces.
 */
export function SharpButton(props: SharpButtonProps) {
    const {
        variant = "primary",
        size = "md",
        radius = "ctrl",
        className = "",
        children,
    } = props;

    const baseClasses = `inline-flex items-center justify-center gap-2 font-sans font-medium whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLS[variant]} ${SIZE_CLS[size]} ${RADIUS_CLS[radius]} ${className}`;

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
