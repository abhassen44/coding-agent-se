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
 * Flush 4-column architectural KPI strip subdivided strictly by 1px hairline borders.
 */
export function MetricStrip({ items, className = "" }: MetricStripProps) {
    return (
        <div
            className={`grid grid-cols-1 border border-[#1F2233] bg-[#0E1019] sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1F2233] ${className}`}
        >
            {items.map((item) => (
                <div key={item.label} className="flex flex-col justify-between p-5 bg-[#07080D]/80">
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#666F8D]">
                            {item.label}
                        </span>
                        {item.badge ? (
                            <MonoBadge variant={item.badgeVariant || "emerald"}>{item.badge}</MonoBadge>
                        ) : null}
                    </div>
                    <div className="flex items-baseline gap-2.5">
                        <span className="font-display text-3xl font-normal tracking-tight text-[#EEF1FA]">
                            {typeof item.value === "number" ? item.value.toLocaleString() : item.value}
                        </span>
                        {item.subtext ? (
                            <span className="font-mono text-[11px] uppercase tracking-wider text-[#9BA3BC]">
                                {item.subtext}
                            </span>
                        ) : null}
                    </div>
                </div>
            ))}
        </div>
    );
}
