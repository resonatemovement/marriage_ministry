import type { ComponentProps, PropsWithChildren } from "react";

import { cn } from "@/lib/utils";

export type PageContainerWidth = "wide" | "standard" | "narrow";
export type PageContainerAlignment = "center" | "wide";

const pageContainerWidths: Record<PageContainerWidth, string> = {
  wide: "max-w-[1500px]",
  standard: "max-w-[1100px]",
  narrow: "max-w-xl",
};

type PageContainerProps = Omit<ComponentProps<"main">, "className"> & {
  className?: string;
  alignment?: PageContainerAlignment;
  width?: PageContainerWidth;
};

export function pageContainerClassName({
  alignment = "wide",
  width = "wide",
  className,
}: Pick<PageContainerProps, "alignment" | "width" | "className"> = {}) {
  const alignmentClassName = alignment === "wide"
    ? "mr-0 ml-[max(0px,calc((100%_-_1500px)/2))]"
    : "mx-auto";

  return cn(alignmentClassName, "p-5 sm:p-8 lg:p-10", pageContainerWidths[width], className);
}

export function PageContainer({
  children,
  className,
  alignment = "wide",
  width = "wide",
  ...mainProps
}: PropsWithChildren<PageContainerProps>) {
  return <main {...mainProps} className={pageContainerClassName({ alignment, width, className })}>{children}</main>;
}
