import { describe, expect, it } from "vitest";
import { richTextDocumentContentClassName, richTextDocumentContentWidthCssPx, richTextDocumentContentWidthPt, richTextDocumentFrameWidthRem, richTextDocumentTitleClassName, richTextPdfFormatting, richTextPdfHeadingFontSize, richTextPdfHeadingGap } from "./rich-text-formatting";

describe("shared Rich Text document formatting", () => {
  it("defines a common web hierarchy, paragraph rhythm, list indentation, emphasis, links, and approved Small Text", () => {
    expect(richTextDocumentTitleClassName).toContain("text-xl");
    expect(richTextDocumentTitleClassName).toContain("text-text-primary");
    expect(richTextDocumentContentClassName).toContain("max-w-[43.333rem]");
    expect(richTextDocumentContentClassName).toContain("text-left text-sm leading-5 text-text-primary");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h1]:text-[30.667px]");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h1]:font-normal");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h2]:font-normal");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h3]:font-normal");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_p+p]:mt-4");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h1]:mt-8 [&_.tiptap_h1]:mb-3");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h2]:mt-8 [&_.tiptap_h2]:mb-3");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h3]:mt-6 [&_.tiptap_h3]:mb-3");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_ul]:my-4");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h2]:text-2xl");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_h3]:text-lg");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-6");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-6");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_blockquote]:border-l-4");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_blockquote]:pl-4");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_hr]:border-t");
    expect(richTextDocumentContentClassName).toContain("[&_p[data-text-size=small]]:text-[11.333px]");
    expect(richTextDocumentContentClassName).toContain("[&_.tiptap_a]:text-brand-primary");
  });

  it("uses the PDF content column as the canonical responsive web reading width", () => {
    expect(richTextDocumentContentWidthPt).toBe(496);
    expect(richTextDocumentContentWidthCssPx).toBeCloseTo(661.333, 2);
    expect(richTextPdfFormatting.contentWidthPt).toBe(richTextDocumentContentWidthPt);
    expect(richTextDocumentFrameWidthRem).toBeCloseTo(43.333, 2);
  });

  it("maps PDF typography and spacing into CSS pixels at 4/3 px per point", () => {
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
