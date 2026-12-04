import { describe, expect, it } from "vitest";
import { richTextDocumentContentClassName, richTextDocumentTitleClassName, richTextPdfFormatting, richTextPdfHeadingFontSize, richTextPdfHeadingGap } from "./rich-text-formatting";

describe("shared Rich Text document formatting", () => {
  it("defines a common web hierarchy, paragraph rhythm, list indentation, emphasis, links, and approved Small Text", () => {
    expect(richTextDocumentTitleClassName).toContain("text-xl");
    expect(richTextDocumentTitleClassName).toContain("text-text-primary");
    expect(richTextDocumentContentClassName).toContain("text-sm leading-5 text-text-primary");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_p+p]:mt-3");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h2]:text-2xl");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h3]:text-lg");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-6");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-6");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_blockquote]:border-l-4");
    expect(richTextDocumentContentClassName).toContain("[&_p[data-text-size=small]]:text-[12px]");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_a]:text-brand-primary");
  });

  it("maps the browser document scale to PDF points for titles, headings, body, Small Text, spacing, and lists", () => {
    expect(richTextPdfFormatting.pageTitleFontSizePt).toBe(15); // 20px
    expect(richTextPdfFormatting.bodyFontSizePt).toBe(10.5); // 14px
    expect(richTextPdfFormatting.smallTextFontSizePt).toBe(8.5); // existing approved PDF scale for 12px Small Text
    expect(richTextPdfFormatting.paragraphGapPt).toBe(9); // 12px
    expect(richTextPdfFormatting.listIndentPt).toBe(18); // 24px
    expect(richTextPdfHeadingFontSize(2)).toBe(18); // 24px
    expect(richTextPdfHeadingFontSize(3)).toBe(13.5); // 18px
    expect(richTextPdfHeadingGap(2)).toBe(18); // 24px
    expect(richTextPdfHeadingGap(3)).toBe(15); // 20px
  });
});
