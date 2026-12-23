import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageContainer } from "./page-container";
import { APPLICATION_CONTENT_GUTTER_CLASS_NAME, APPLICATION_CONTENT_SPACING_CLASS_NAME, APPLICATION_CONTENT_VERTICAL_SPACING_CLASS_NAME } from "./application-layout";

describe("authenticated application layout contract", () => {
  it("defines responsive gutters and top/bottom scroll spacing once in the shared shell", () => {
    const shellSource = readFileSync(new URL("../navigation/workspace-shell.tsx", import.meta.url), "utf8");
    expect(APPLICATION_CONTENT_GUTTER_CLASS_NAME).toBe("px-5 sm:px-8 lg:px-10");
    expect(APPLICATION_CONTENT_VERTICAL_SPACING_CLASS_NAME).toBe("py-5 sm:py-8 lg:py-10");
    expect(APPLICATION_CONTENT_SPACING_CLASS_NAME).toContain(APPLICATION_CONTENT_GUTTER_CLASS_NAME);
    expect(APPLICATION_CONTENT_SPACING_CLASS_NAME).toContain(APPLICATION_CONTENT_VERTICAL_SPACING_CLASS_NAME);
    expect(shellSource).toContain("APPLICATION_CONTENT_SPACING_CLASS_NAME");
    expect(shellSource).toContain("<div className={`min-w-0 ${APPLICATION_CONTENT_SPACING_CLASS_NAME}`}>{children}</div>");
    expect(shellSource.indexOf("{header}")).toBeLessThan(shellSource.indexOf("${APPLICATION_CONTENT_SPACING_CLASS_NAME}`}>{children}"));
  });

  it("keeps wide standard pages full width inside the shell gutters without a maximum-width cap", () => {
    const markup = renderToStaticMarkup(createElement(PageContainer, { id: "dashboard", "aria-label": "Dashboard" }, "Dashboard"));
    expect(markup).toContain('<main id="dashboard" aria-label="Dashboard" class="w-full min-w-0"><div class="mx-auto w-full min-w-0">Dashboard</div></main>');
    expect(markup).not.toContain("max-w-[1500px]");
    expect(markup).not.toContain("p-5 sm:p-8 lg:p-10");
  });

  it.each([["standard", "max-w-[1100px]"], ["narrow", "max-w-xl"]] as const)("preserves %s reading width inside the shared outer boundary", (width, maxWidth) => {
    const markup = renderToStaticMarkup(createElement(PageContainer, { width, className: "space-y-5" }, "Assessment"));
    expect(markup).toContain(`class="mx-auto w-full min-w-0 ${maxWidth} space-y-5"`);
    expect(markup).toContain('<main class="w-full min-w-0">');
  });

  it("keeps constrained outer pages full-width and applies caller layout classes only inside", () => {
    const markup = renderToStaticMarkup(createElement(PageContainer, {
      id: "people-detail",
      "aria-label": "People detail",
      className: "min-w-0",
    }, "People"));

    expect(markup).toContain('<main id="people-detail" aria-label="People detail" class="w-full min-w-0"><div class="mx-auto w-full min-w-0">People</div></main>');
  });
});
