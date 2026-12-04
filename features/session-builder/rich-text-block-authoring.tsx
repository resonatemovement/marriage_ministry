"use client";

import { useState } from "react";

import { RichTextEditor } from "./rich-text-editor";
import { richTextBlockIsComplete } from "@/components/shared/authoring-completion";
import { useUnsavedChanges } from "@/components/unsaved-changes-provider";

export function RichTextBlockAuthoring({ title, content, onTitleChange, onContentChange, onDone, onCancel, requireTitle = true, doneLabel = "Done", enableSmallText = false }: {
  title: string | null;
  content: Record<string, unknown>;
  onTitleChange?: (value: string) => void;
  onContentChange: (value: Record<string, unknown>) => void;
  onDone: () => void;
  onCancel?: () => void;
  requireTitle?: boolean;
  doneLabel?: string;
  enableSmallText?: boolean;
}) {
  const [baseline] = useState(() => ({ title, content: JSON.stringify(content) }));
  const dirty = (title ?? "") !== (baseline.title ?? "") || JSON.stringify(content) !== baseline.content;
  const { requestDiscard } = useUnsavedChanges(dirty);
  const complete = richTextBlockIsComplete(title, content, requireTitle);
  return <>
    {requireTitle || onTitleChange ? <label className="grid gap-1.5 text-sm font-medium text-text-primary">{requireTitle ? "Title" : "Title (optional)"}<input value={title ?? ""} onChange={(event) => onTitleChange?.(event.target.value)} maxLength={180} className="min-h-10 rounded-md border border-border px-3 text-sm" /></label> : null}
    <RichTextEditor content={content} onChange={onContentChange} enableSmallText={enableSmallText} />
    <div className="flex justify-end gap-2">{onCancel ? <button type="button" onClick={() => requestDiscard(onCancel, dirty)} className="min-h-10 rounded-md px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-muted focus-visible:bg-surface-muted">Cancel</button> : null}<button type="button" onClick={() => { if (complete) onDone(); }} disabled={!complete} className="min-h-10 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:bg-brand-primary/90">{doneLabel}</button></div>
  </>;
}
