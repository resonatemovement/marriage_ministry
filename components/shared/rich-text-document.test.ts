import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/session-builder/rich-text-editor", () => ({
  RichTextReadOnly: ({ content, contentClassName }: { content: Record<string, unknown>; contentClassName?: string }) =>
    createElement("div", { "data-rich-text-document": JSON.stringify(content), className: contentClassName }),
}));

import { RichTextDocument } from "./rich-text-document";

describe("RichTextDocument", () => {
  it("uses one page-title hierarchy, aligned title/body inset, and the shared reader", () => {
    const markup = renderToStaticMarkup(createElement(RichTextDocument, {
      title: "  A Session Page  ", content: { type: "doc", content: [] },
    }));

    expect(markup).toContain('class="min-w-0 overflow-hidden rounded-lg border border-border bg-white p-4"');
    expect(markup).toContain('<h2 class="break-words font-heading text-xl font-bold text-text-primary mb-4">A Session Page</h2>');
    expect(markup).toContain('data-rich-text-document="{&quot;type&quot;:&quot;doc&quot;,&quot;content&quot;:[]}" class="p-0"');
  });

  it("omits blank page titles without changing the shared Rich Text content", () => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Body remains." }] }] };
    const markup = renderToStaticMarkup(createElement(RichTextDocument, { title: " \n ", content }));

    expect(markup).not.toContain("<h2");
    expect(markup).toContain("Body remains.");
  });
});
