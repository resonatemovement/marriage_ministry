import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageContainer } from "./page-container";

describe("PageContainer", () => {
  it("preserves canonical Dashboard width and responsive gutters", () => {
    const markup = renderToStaticMarkup(createElement(PageContainer, { width: "wide" }, "Dashboard"));
    expect(markup).toContain('class="mr-0 ml-[max(0px,calc((100%_-_1500px)/2))] p-5 sm:p-8 lg:p-10 max-w-[1500px]"');
  });

  it.each([["standard", "max-w-[1100px]"], ["narrow", "max-w-xl"]] as const)("keeps %s content width while sharing the approved gutters", (width, maxWidth) => {
    const markup = renderToStaticMarkup(createElement(PageContainer, { width }, "Content"));
    expect(markup).toContain(`p-5 sm:p-8 lg:p-10 ${maxWidth}`);
  });

  it("keeps page attributes and intentional content-width overrides while applying one gutter definition", () => {
    const markup = renderToStaticMarkup(createElement(PageContainer, {
      id: "people-detail",
      "aria-label": "People detail",
      className: "max-w-6xl min-w-0",
    }, "People"));

    expect(markup).toContain('<main id="people-detail" aria-label="People detail" class="mr-0 ml-[max(0px,calc((100%_-_1500px)/2))] p-5 sm:p-8 lg:p-10 max-w-6xl min-w-0">People</main>');
    expect(markup.match(/p-5 sm:p-8 lg:p-10/g)).toHaveLength(1);
  });

  it("can preserve a specialized width while aligning its outer boundary to the wide page gutter", () => {
    const markup = renderToStaticMarkup(createElement(PageContainer, {
      alignment: "wide",
      className: "max-w-6xl",
    }, "Settings"));

    expect(markup).toContain('class="mr-0 ml-[max(0px,calc((100%_-_1500px)/2))] p-5 sm:p-8 lg:p-10 max-w-6xl"');
  });

  it("retains explicit centering for genuinely specialized containers", () => {
    const markup = renderToStaticMarkup(createElement(PageContainer, {
      alignment: "center",
      width: "standard",
    }, "Specialized"));

    expect(markup).toContain('class="mx-auto p-5 sm:p-8 lg:p-10 max-w-[1100px]"');
  });

  it("keeps the root scrollbar gutter stable across route changes", () => {
    const globalStyles = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    expect(globalStyles).toMatch(/html\s*\{[\s\S]*?scrollbar-gutter:\s*stable;/);
  });
});
