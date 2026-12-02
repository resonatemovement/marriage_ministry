"use client";

import { useEffect, useRef, useState, type Ref } from "react";

import { RichTextReadOnly } from "@/features/session-builder/rich-text-editor";
import { richTextSummary, richTextSummaryOverflows } from "./rich-text-summary-model";

const expandedRichTextClass = "min-w-0 max-w-full p-0 [overflow-wrap:anywhere] [&_.tiptap]:min-w-0 [&_.tiptap]:break-words [&_.tiptap>p+p]:mt-3 [&_.tiptap>h2]:mb-2 [&_.tiptap>h2]:mt-6 [&_.tiptap>h3]:mb-2 [&_.tiptap>h3]:mt-5 [&_.tiptap_ul]:my-3 [&_.tiptap_ol]:my-3 [&_.tiptap_blockquote]:my-3";

export function RichTextSummary({ content, title, emptyText, showTitle = true, className, titleClassName, expanded, onExpandedChange }: {
  content: unknown;
  title: string | null;
  emptyText: string;
  showTitle?: boolean;
  className?: string;
  titleClassName?: string;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const summary = richTextSummary(content, title);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = expanded ?? internalExpanded;
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      if (!expanded) setHasOverflow(richTextSummaryOverflows(body.scrollHeight, body.clientHeight));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [summary.body, isExpanded, expanded]);

  function toggleExpanded() {
    const nextExpanded = !isExpanded;
    if (expanded === undefined) setInternalExpanded(nextExpanded);
    onExpandedChange?.(nextExpanded);
  }

  return <div className={className}>
    {showTitle && summary.title ? <h4 className={titleClassName ?? "mt-1 truncate text-sm font-semibold text-text-primary"}>{summary.title}</h4> : null}
    {summary.body ? <>
      <RichTextSummaryBody content={content} excerpt={summary.body} expanded={isExpanded} bodyRef={bodyRef} />
      {hasOverflow ? <button type="button" aria-expanded={isExpanded} onClick={toggleExpanded} className="mt-1 rounded-md text-sm font-semibold text-brand-primary hover:underline focus-visible:bg-sidebar-accent focus-visible:text-brand-primary">
        {isExpanded ? "Show less" : "View more"}
      </button> : null}
    </> : <p className="mt-3 text-sm text-text-muted">{emptyText}</p>}
  </div>;
}

export function RichTextSummaryBody({ content, excerpt, expanded, bodyRef }: {
  content: unknown;
  excerpt: string;
  expanded: boolean;
  bodyRef?: Ref<HTMLParagraphElement>;
}) {
  if (expanded && isRichTextDocument(content)) {
    return <div className="mt-3 min-w-0 max-w-full text-sm text-text-muted">
      <RichTextReadOnly content={content} compact contentClassName={expandedRichTextClass} />
    </div>;
  }

  return <p ref={bodyRef} className={`mt-3 whitespace-pre-line text-sm text-text-muted ${expanded ? "" : "line-clamp-2"}`}>{excerpt}</p>;
}

function isRichTextDocument(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
