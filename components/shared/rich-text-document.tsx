import { cn } from "@/lib/utils";
import { RichTextReadOnly } from "@/features/session-builder/rich-text-editor";
import { richTextDocumentFrameClassName, richTextDocumentTitleClassName } from "@/features/session-builder/rich-text-formatting";

export function RichTextDocument({ title, content, className, presentation = "standard" }: {
  title: string | null;
  content: Record<string, unknown>;
  className?: string;
  presentation?: "standard" | "session-material";
}) {
  const visibleTitle = title?.trim() || null;

  const document = <article className={cn("rich-text-document min-w-0 overflow-hidden rounded-lg border border-border bg-white p-5 sm:p-8", presentation === "session-material" ? "w-full shadow-sm" : richTextDocumentFrameClassName, className)}>
    {visibleTitle ? <h2 className={cn(richTextDocumentTitleClassName, "mb-6 sm:mb-8")}>{visibleTitle}</h2> : null}
    <RichTextReadOnly content={content} compact contentClassName="p-0" />
  </article>;

  if (presentation !== "session-material") return document;
  return <div data-document-presentation="session-material" className="mx-auto w-full max-w-[1100px] rounded-xl bg-session-material-canvas p-3 sm:p-5 lg:p-8">
    {document}
  </div>;
}
