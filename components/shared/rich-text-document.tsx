import { cn } from "@/lib/utils";
import { RichTextReadOnly } from "@/features/session-builder/rich-text-editor";
import { richTextDocumentFrameClassName, richTextDocumentTitleClassName } from "@/features/session-builder/rich-text-formatting";

export function RichTextDocument({ title, content, className }: {
  title: string | null;
  content: Record<string, unknown>;
  className?: string;
}) {
  const visibleTitle = title?.trim() || null;

  return <article className={cn("rich-text-document min-w-0 overflow-hidden rounded-lg border border-border bg-white p-4", richTextDocumentFrameClassName, className)}>
    {visibleTitle ? <h2 className={cn(richTextDocumentTitleClassName, "mb-4")}>{visibleTitle}</h2> : null}
    <RichTextReadOnly content={content} compact contentClassName="p-0" />
  </article>;
}
