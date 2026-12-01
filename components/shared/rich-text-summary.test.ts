import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/session-builder/rich-text-editor", () => ({
  RichTextReadOnly: ({ content, compact, contentClassName }: { content: Record<string, unknown>; compact: boolean; contentClassName?: string }) =>
    createElement("div", { "data-rich-text": true, "data-compact": String(compact), className: contentClassName }, JSON.stringify(content)),
}));

import { RichTextSummary, RichTextSummaryBody } from "./rich-text-summary";

describe("RichTextSummary presentation", () => {
  it("renders the shared title/body layout with a two-line collapsed clamp", () => {
    const markup = renderToStaticMarkup(createElement(RichTextSummary, {
      title: "Communication",
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Listen carefully and respond with empathy." }] }] },
      emptyText: "Empty Rich Text block",
    }));
    expect(markup).toContain("Communication");
    expect(markup).toContain("Listen carefully and respond with empathy.");
    expect(markup).toContain("line-clamp-2");
  });

  it("can suppress a repeated block title while preserving the collapsed body preview", () => {
    const markup = renderToStaticMarkup(createElement(RichTextSummary, {
      title: "Communication",
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Body remains inside the preview card." }] }] },
      emptyText: "Empty Rich Text block",
      showTitle: false,
    }));
    expect(markup).not.toContain("Communication");
    expect(markup).toContain("Body remains inside the preview card.");
    expect(markup).toContain("line-clamp-2");
  });

  it("keeps the collapsed excerpt compact and exposes View More only when it overflows", () => {
    const markup = renderToStaticMarkup(createElement(RichTextSummary, {
      title: null,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "First paragraph" }] }, { type: "paragraph", content: [{ type: "text", text: "Second paragraph" }] }] },
      emptyText: "Empty Rich Text block",
    }));
    expect(markup).toContain("line-clamp-2");
    expect(markup).toContain("First paragraph");
    expect(markup).toContain("Second paragraph");
    expect(markup).not.toContain("data-rich-text=");
  });

  it("uses the complete authored document in the expanded formatted preview", () => {
    const content = { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Original heading" }] },
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Nested heading" }] },
      { type: "paragraph", content: [{ type: "text", text: "First paragraph", marks: [{ type: "bold" }] }, { type: "text", text: "Second paragraph", marks: [{ type: "italic" }] }, { type: "text", text: "Safe link", marks: [{ type: "link", attrs: { href: "https://example.com" } }] }, { type: "text", text: "Unlinked text", marks: [{ type: "link", attrs: {} }] }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "List item" }] }] }] },
      { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Numbered item" }] }] }] },
    ] };
    const markup = renderToStaticMarkup(createElement(RichTextSummaryBody, { content, excerpt: "Flattened excerpt", expanded: true }));
    expect(markup).toContain('data-rich-text="true"');
    expect(markup).toContain('data-compact="true"');
    expect(markup).toContain('&quot;type&quot;:&quot;heading&quot;');
    expect(markup).toContain('&quot;type&quot;:&quot;bulletList&quot;');
    expect(markup).toContain('&quot;type&quot;:&quot;orderedList&quot;');
    expect(markup).toContain('&quot;type&quot;:&quot;italic&quot;');
    expect(markup).toContain("https://example.com");
    expect(markup).not.toContain("Flattened excerpt");
    expect(markup).toContain("overflow-wrap:anywhere");
  });
});
