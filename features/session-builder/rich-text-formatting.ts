/** Shared Rich Text document presentation. Web values are CSS pixels; PDF
 * values are points (CSS px × 0.75, rounded where the existing PDF scale
 * intentionally differs for legibility).
 */
export const richTextDocumentTitleClassName = "break-words font-heading text-xl font-bold text-text-primary";

export const richTextDocumentContentClassName = [
  "max-w-none p-4 text-sm leading-5 text-text-primary focus-within:outline-none",
  "[&_.tiptap]:outline-none",
  "[&_.tiptap_p+p]:mt-3",
  "[&_.tiptap_h1]:mt-6 [&_.tiptap_h1]:mb-2 [&_.tiptap_h1]:font-heading [&_.tiptap_h1]:text-3xl [&_.tiptap_h1]:font-extrabold [&_.tiptap_h1]:leading-tight [&_.tiptap_h1]:text-text-primary",
  "[&_.tiptap_h2]:mt-6 [&_.tiptap_h2]:mb-2 [&_.tiptap_h2]:font-heading [&_.tiptap_h2]:text-2xl [&_.tiptap_h2]:font-extrabold [&_.tiptap_h2]:leading-tight [&_.tiptap_h2]:text-text-primary",
  "[&_.tiptap_h3]:mt-5 [&_.tiptap_h3]:mb-2 [&_.tiptap_h3]:font-heading [&_.tiptap_h3]:text-lg [&_.tiptap_h3]:font-bold [&_.tiptap_h3]:leading-tight [&_.tiptap_h3]:text-text-primary",
  "[&_.tiptap_ul]:my-3 [&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-6",
  "[&_.tiptap_ol]:my-3 [&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-6",
  "[&_.tiptap_ul_ul]:list-[circle] [&_.tiptap_ol_ol]:list-[lower-alpha] [&_.tiptap_li]:my-1",
  "[&_.tiptap_blockquote]:my-3 [&_.tiptap_blockquote]:border-l-4 [&_.tiptap_blockquote]:border-border [&_.tiptap_blockquote]:pl-3",
  "[&_.tiptap_pre]:my-3 [&_.tiptap_pre]:overflow-x-auto [&_.tiptap_pre]:rounded [&_.tiptap_pre]:bg-surface-muted [&_.tiptap_pre]:p-3 [&_.tiptap_pre]:font-mono [&_.tiptap_pre]:text-xs",
  "[&_p[data-text-size=small]]:text-[12px] [&_p[data-text-size=small]]:leading-[1.5]",
  "[&_.tiptap_a]:text-brand-primary [&_.tiptap_a]:underline [&_.tiptap_a]:underline-offset-2 [&_.tiptap_a]:hover:text-brand-primary/80",
  "[&_.tiptap_a]:focus-visible:rounded-sm [&_.tiptap_a]:focus-visible:outline-2 [&_.tiptap_a]:focus-visible:outline-offset-2 [&_.tiptap_a]:focus-visible:outline-brand-primary",
].join(" ");

export const richTextPdfFormatting = {
  pageTitleFontSizePt: 15,
  bodyFontSizePt: 10.5,
  smallTextFontSizePt: 8.5,
  bodyLineGapPt: 3,
  paragraphGapPt: 9,
  headingGapPt: { 1: 18, 2: 18, 3: 15 } as Record<number, number>,
  headingBottomGapPt: 6,
  listIndentPt: 18,
  listItemGapPt: 3,
  listBlockGapPt: 9,
  blockquoteIndentPt: 15,
  blockquoteRuleOffsetPt: 1,
  headingFontSizePt: { 1: 23, 2: 18, 3: 13.5 } as Record<number, number>,
} as const;

export function richTextPdfHeadingFontSize(level: unknown): number {
  const sizes = richTextPdfFormatting.headingFontSizePt;
  return typeof level === "number" && level in sizes ? sizes[level] : sizes[2];
}

export function richTextPdfHeadingGap(level: unknown): number {
  const gaps = richTextPdfFormatting.headingGapPt;
  return typeof level === "number" && level in gaps ? gaps[level] : gaps[2];
}
