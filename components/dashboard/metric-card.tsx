"use client";

import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  HeartHandshake,
  Info,
  UserRoundPlus,
} from "lucide-react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { DashboardMetric } from "@/features/dashboard/data";
import { cn } from "@/lib/utils";

const toneStyles: Record<DashboardMetric["tone"], { surface: string; icon: typeof Clock3 }> = {
  blue: { surface: "bg-info-soft text-info-strong", icon: HeartHandshake },
  amber: { surface: "bg-warning-soft text-warning-strong", icon: UserRoundPlus },
  green: { surface: "bg-success-soft text-success-strong", icon: CheckCircle2 },
  coral: { surface: "bg-danger-soft text-danger-strong", icon: Clock3 },
};

export function MetricCard({ metric }: { metric: DashboardMetric }) {
  const tone = toneStyles[metric.tone];
  const Icon = tone.icon;
  const highlightNew = metric.label === "New Intake Requests" && (metric.value ?? 0) > 0;

  return <Card className={cn(
    "relative h-full p-5 transition-shadow hover:shadow-[0_2px_4px_rgba(43,45,42,0.05),0_12px_30px_rgba(43,45,42,0.06)]",
    highlightNew && "border-danger-strong/30",
  )}>
    {metric.href ? <Link href={metric.href} aria-label={`View ${metric.label}`} className="absolute inset-0 z-0 rounded-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary"><span className="sr-only">{metric.label}</span></Link> : null}
    <div className="pointer-events-none relative z-[1] flex min-h-24 flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className={cn("grid size-9 place-items-center rounded-lg", tone.surface)}>
          <Icon className="size-4" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-1">
          {metric.href ? <span className="grid size-8 shrink-0 place-items-center rounded-md text-text-muted" aria-hidden="true"><ArrowUpRight className="size-4" /></span> : null}
          <TooltipPrimitive.Provider delayDuration={250}>
            <TooltipPrimitive.Root>
              <Popover>
                <TooltipPrimitive.Trigger asChild>
                  <PopoverTrigger asChild>
                    <button type="button" aria-label={`Show ${metric.label} description`} className="pointer-events-auto relative z-10 grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-muted hover:text-brand-primary focus-visible:bg-surface-muted focus-visible:text-brand-primary focus-visible:outline-none">
                      <Info className="size-4" aria-hidden="true" />
                    </button>
                  </PopoverTrigger>
                </TooltipPrimitive.Trigger>
                <PopoverContent side="top" align="end" sideOffset={6} className="max-w-64 px-3 py-2 text-xs leading-5">
                  {metric.value === null ? "Live data unavailable" : metric.detail}
                </PopoverContent>
              </Popover>
              <TooltipPrimitive.Portal>
                <TooltipPrimitive.Content side="top" align="end" sideOffset={6} className="z-50 max-w-64 rounded-md border border-border bg-surface px-3 py-2 text-xs leading-5 text-text-primary shadow-[0_8px_24px_rgba(43,45,42,0.14)]">
                  {metric.value === null ? "Live data unavailable" : metric.detail}
                  <TooltipPrimitive.Arrow className="fill-surface" />
                </TooltipPrimitive.Content>
              </TooltipPrimitive.Portal>
            </TooltipPrimitive.Root>
          </TooltipPrimitive.Provider>
        </div>
      </div>
      <div>
        <p className="font-heading text-sm font-medium text-text-muted">{metric.label}</p>
        <p className={cn("font-heading mt-1 text-3xl font-extrabold text-text-primary", highlightNew && "text-danger-strong")} aria-label={metric.value === null ? "Live data unavailable" : `${metric.value} ${metric.valueLabel}`}>
          {metric.value ?? "—"}
        </p>
      </div>
    </div>
  </Card>;
}
