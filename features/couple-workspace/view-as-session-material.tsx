"use client";

import { useState } from "react";

import { SessionMaterialPreviewContent, sessionPreviewPagePosition } from "@/features/session-builder/session-preview";
import { SessionPreviewPageNavigation } from "@/features/session-builder/session-preview-page-navigation";
import type { ViewAsCoupleSessionMaterial } from "@/features/auth/view-as-couple-session-material";

/**
 * Read-only presentation foundation for later View As integration. It is not
 * mounted by a route or activation flow in Stage 3B.2. Library resource file
 * actions and PDF controls are deliberately absent until subject-aware endpoints
 * are implemented.
 */
export function ViewAsCoupleSessionMaterialView({ data }: { data: ViewAsCoupleSessionMaterial }) {
  const pages = data.materials.filter((block) => block.blockType === "rich_text");
  const [selectedPageKey, setSelectedPageKey] = useState<string | null>(null);
  const current = pages[sessionPreviewPagePosition(pages, selectedPageKey).index];

  return <section aria-labelledby="view-as-session-material-title" className="grid min-w-0 gap-5">
    <header>
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{data.session.status === "completed" ? "Completed Session" : "Current Session"}</p>
      <h1 id="view-as-session-material-title" className="mt-2 font-heading text-2xl font-bold text-text-primary">Session {data.session.number}: {data.session.title}</h1>
    </header>
    {pages.length ? <SessionPreviewPageNavigation
      pages={pages.map(({ key, title }) => ({ id: key, title }))}
      selectedPageId={current?.key ?? null}
      label="Session Material"
      onSelect={setSelectedPageKey}
    /> : null}
    <div className="[overflow-anchor:none]">
      <SessionMaterialPreviewContent
        blocks={data.materials}
        fullWidth
        pageCountPlacement="external"
        selectedPageKey={current?.key ?? null}
        onPageSelect={setSelectedPageKey}
        allowResourceActions={false}
      />
    </div>
  </section>;
}
