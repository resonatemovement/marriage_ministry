import type { ComponentProps, PropsWithChildren } from "react";

import { cn } from "@/lib/utils";

export type PageContainerWidth = "wide" | "standard" | "narrow";

const pageContainerWidths: Record<PageContainerWidth, string> = {
  wide: "",
  standard: "max-w-[1100px]",
  narrow: "max-w-xl",
};

type PageContainerProps = Omit<ComponentProps<"main">, "className"> & {
  className?: string;
  width?: PageContainerWidth;
};

export function pageContainerClassName({
  width = "wide",
  className,
}: Pick<PageContainerProps, "width" | "className"> = {}) {
  return cn("mx-auto w-full min-w-0", pageContainerWidths[width], className);
}

export function PageContainer({
  children,
  className,
  width = "wide",
  ...mainProps
}: PropsWithChildren<PageContainerProps>) {
  return <main {...mainProps} className="w-full min-w-0"><div className={pageContainerClassName({ width, className })}>{children}</div></main>;
}
