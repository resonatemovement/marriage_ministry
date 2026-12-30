import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/session-builder/rich-text-editor", () => ({
  RichTextReadOnly: ({ content, contentClassName }: { content: Record<string, unknown>; contentClassName?: string }) =>
    createElement("div", { "data-rich-text-document": JSON.stringify(content), className: contentClassName }),
}));

import { RichTextDocument } from "./rich-text-document";
import { cn } from "@/lib/utils";
import { richTextDocumentContentClassName } from "@/features/session-builder/rich-text-formatting";

describe("RichTextDocument", () => {
  it("uses the shared material surface and one reading column for the title and body", () => {
    const markup = renderToStaticMarkup(createElement(RichTextDocument, {
      title: "  A Session Page  ", content: { type: "doc", content: [] },
    }));

    expect(markup).toContain('data-document-presentation="material" class="mx-auto w-full min-w-0 max-w-[1100px] rounded-xl bg-material-document-canvas p-3 sm:p-5 lg:p-8"');
    expect(markup).toContain('<article class="rich-text-document min-w-0 overflow-hidden rounded-lg border border-border bg-white p-5 sm:p-8 w-full shadow-sm"><div class="min-w-0 mx-auto w-full max-w-[43.333rem]">');
    expect(markup).toContain('<h2 class="rich-text-document-title break-words text-xl font-bold text-text-primary px-4 mb-6 sm:mb-8">A Session Page</h2>');
    expect(markup).toContain('data-rich-text-document="{&quot;type&quot;:&quot;doc&quot;,&quot;content&quot;:[]}" class="px-4 pt-0"');
    expect(markup.indexOf('<h2')).toBeLessThan(markup.indexOf('data-rich-text-document='));
  });

  it("omits blank page titles without changing the shared Rich Text content", () => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Body remains." }] }] };
    const markup = renderToStaticMarkup(createElement(RichTextDocument, { title: " \n ", content }));

    expect(markup).not.toContain("<h2");
    expect(markup).toContain("Body remains.");
  });

  it("matches the title inset to the existing shared reading-column inset", () => {
    const contentClassName = cn(richTextDocumentContentClassName, "px-4 pt-0");
    expect(contentClassName).toContain("px-4");
    expect(contentClassName).toContain("pt-0");
    expect(contentClassName).toContain("text-left");
    expect(contentClassName).toContain("max-w-[43.333rem]");
  });

  it("keeps the compact standard presentation available for PDF Import review", () => {
    const markup = renderToStaticMarkup(createElement(RichTextDocument, {
      title: "Imported page", content: { type: "doc", content: [] }, presentation: "standard",
    }));
    expect(markup).not.toContain("data-document-presentation");
    expect(markup).toContain("mx-auto w-full max-w-[43.333rem]");
    expect(markup).toContain('class="px-4 pt-0"');
  });
});
