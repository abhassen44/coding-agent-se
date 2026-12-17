import React from "react";
import { MonoBadge, MonoBadgeVariant } from "./MonoBadge";

export interface MetricItem {
    label: string;
    value: string | number;
    badge?: string;
    badgeVariant?: MonoBadgeVariant;
    subtext?: string;
}

interface MetricStripProps {
    items: MetricItem[];
    className?: string;
}

/**
 * Flush 4-column editorial KPI strip separated by 1px translucent white hairlines.
 */
export function MetricStrip({ items, className = "" }: MetricStripProps) {
    return (
        <div
            className={`grid grid-cols-1 divide-y divide-white/[0.08] rounded-[8px] border border-white/[0.08] bg-[#0B0B0B] sm:grid-cols-2 lg:grid-cols-4 sm:divide-y-0 sm:divide-x ${className}`}
        >
            {items.map((item) => (
                <div key={item.label} className="flex flex-col justify-between p-5">
                    <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#F5F5F5]/45">
                            {item.label}
                        </span>
                        {item.badge ? (
                            <MonoBadge variant={item.badgeVariant || "emerald"}>{item.badge}</MonoBadge>
                        ) : null}
                    </div>
                    <div className="flex items-baseline gap-2.5">
                        <span className="font-display text-3xl font-normal tracking-tight text-[#F5F5F5]">
                            {typeof item.value === "number" ? item.value.toLocaleString() : item.value}
                        </span>
                        {item.subtext ? (
                            <span className="font-mono text-[11px] uppercase tracking-wider text-[#F5F5F5]/50">
                                {item.subtext}
                            </span>
                        ) : null}
                    </div>
                </div>
            ))}
        </div>
    );
}
