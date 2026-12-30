import { cn } from "@/lib/utils";
import { RichTextReadOnly } from "@/features/session-builder/rich-text-editor";
import { richTextDocumentFrameClassName, richTextDocumentTitleClassName } from "@/features/session-builder/rich-text-formatting";

export const materialDocumentCanvasContainerClassName = "mx-auto w-full min-w-0 max-w-[1100px]";

export function RichTextDocument({ title, content, className, presentation = "material" }: {
  title: string | null;
  content: Record<string, unknown>;
  className?: string;
  presentation?: "standard" | "material";
}) {
  const visibleTitle = title?.trim() || null;
  const isMaterial = presentation === "material";

  const document = <article className={cn("rich-text-document min-w-0 overflow-hidden rounded-lg border border-border bg-white p-5 sm:p-8", isMaterial ? "w-full shadow-sm" : richTextDocumentFrameClassName, className)}>
    <div className={cn("min-w-0", isMaterial && richTextDocumentFrameClassName)}>
      {visibleTitle ? <h2 className={cn(richTextDocumentTitleClassName, "px-4 mb-6 sm:mb-8")}>{visibleTitle}</h2> : null}
      <RichTextReadOnly content={content} compact contentClassName="px-4 pt-0" />
    </div>
  </article>;

  if (!isMaterial) return document;
  return <div data-document-presentation="material" className={cn(materialDocumentCanvasContainerClassName, "rounded-xl bg-material-document-canvas p-3 sm:p-5 lg:p-8")}>
    {document}
  </div>;
}
