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
  it("uses one page-title hierarchy, aligned title/body inset, and the shared reader", () => {
    const markup = renderToStaticMarkup(createElement(RichTextDocument, {
      title: "  A Session Page  ", content: { type: "doc", content: [] },
    }));

    expect(markup).toContain('class="rich-text-document min-w-0 overflow-hidden rounded-lg border border-border bg-white p-5 sm:p-8 mx-auto w-full max-w-[43.333rem]"');
    expect(markup).toContain('<h2 class="rich-text-document-title break-words text-xl font-bold text-text-primary mb-6 sm:mb-8">A Session Page</h2>');
    expect(markup).toContain('data-rich-text-document="{&quot;type&quot;:&quot;doc&quot;,&quot;content&quot;:[]}" class="p-0"');
  });

  it("omits blank page titles without changing the shared Rich Text content", () => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Body remains." }] }] };
    const markup = renderToStaticMarkup(createElement(RichTextDocument, { title: " \n ", content }));

    expect(markup).not.toContain("<h2");
    expect(markup).toContain("Body remains.");
  });

  it("removes the editor inset from document body content so it shares the page-title edge", () => {
    const contentClassName = cn(richTextDocumentContentClassName, "p-0");
    expect(contentClassName).toContain("p-0");
    expect(contentClassName).not.toMatch(/(?:^| )p-4(?: |$)/);
    expect(contentClassName).toContain("text-left");
    expect(contentClassName).toContain("max-w-[43.333rem]");
  });
});
