"use client";

import { ChevronRight, ExternalLink, FileAudio, FileImage, FileText, FileVideo, GripVertical, MoreHorizontal, Plus, X } from "lucide-react";
import { DndContext, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Dialog } from "radix-ui";
import { useId, useRef, useState } from "react";
import Image from "next/image";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AuthoringSectionHeader } from "@/components/shared/authoring-section-header";
import { PageNavigation } from "@/components/shared/page-navigation";
import { RichTextSummary } from "@/components/shared/rich-text-summary";
import { VideoLinkFields } from "@/components/shared/video-link-fields";
import { richTextBlockIsComplete, videoLinkIsComplete } from "@/components/shared/authoring-completion";

import { duplicateStagedBlock, libraryResourceBlockIsComplete, newLibraryResourceBlock, newStagedBlock, removeStagedBlock, selectLibraryResource, type StagedMaterialBlock } from "./editor-model";
import { isValidMaterialUrl, materialPreview } from "./model";
import { RichTextBlockAuthoring } from "./rich-text-block-authoring";
import type { MaterialBlockType } from "./types";
import { moveStagedBlockWithinType } from "./editor-model";
import { SessionResourcePicker } from "./session-resource-picker";
import { formatResourceFileSize, formatResourceFileType, type ResourceCategory } from "@/features/resource-library/policy";
import type { ResourceLibraryItem } from "@/features/resource-library/presentation";
import { refreshSessionResourceAccess } from "./resource-actions";
import { MoveToSessionDialog, MoveToSessionMenuItem } from "./move-to-session-dialog";
import { useSessionBuilderMoveContext } from "./move-context";
import { SessionMaterialPdfImport } from "./pdf-import/import-dialog";
import type { ImportedPdfPage } from "./pdf-import/types";

type UpdateBlocks = (update: (blocks: StagedMaterialBlock[]) => StagedMaterialBlock[]) => void;

export function SessionMaterialEditor({ blocks, archived, canManageRecommendations, updateBlocks }: { blocks: StagedMaterialBlock[]; archived: boolean; canManageRecommendations: boolean; updateBlocks: UpdateBlocks }) {
  const moveContext = useSessionBuilderMoveContext();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [selectedPageKey, setSelectedPageKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ category: ResourceCategory; blockKey: string } | null>(null);
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const editing = blocks.find((block) => block.key === editingKey);

  function add(blockType: MaterialBlockType) {
    const block = newStagedBlock(blockType);
    updateBlocks((current) => [...current, block]);
    if (blockType === "rich_text") setSelectedPageKey(block.key);
    setEditingKey(block.key);
    setCreatingKey(blockType === "rich_text" ? null : block.key);
    setMessage(null);
    setDrawerOpen(false);
  }

  function addLibraryResource(category: ResourceCategory) {
    const block = newLibraryResourceBlock(category);
    updateBlocks((current) => [...current, block]);
    setEditingKey(block.key);
    setCreatingKey(block.key);
    setMessage(null);
    setDrawerOpen(false);
  }

  function patch(key: string, change: Partial<StagedMaterialBlock>) {
    updateBlocks((current) => current.map((block) => block.key === key ? { ...block, ...change } : block));
    setMessage(null);
  }

  function selectResource(resource: ResourceLibraryItem) {
    if (!picker || resource.category !== picker.category || resource.archivedAt) return;
    const blockKey = picker.blockKey;
    updateBlocks((current) => current.map((block) => block.key === blockKey ? selectLibraryResource(block, resource) : block));
    if (resource.category === "image") refreshSessionResourceAccess([resource.id]).then((access) => {
      updateBlocks((current) => current.map((block) => block.resourceId === resource.id && block.resource
        ? { ...block, resource: { ...block.resource, previewUrl: access[resource.id] } } : block));
    }).catch(() => {});
    setPicker(null);
  }

  function done() {
    if (editing?.blockType === "rich_text" && !richTextBlockIsComplete(editing.title, editing.richTextContent, false)) return;
    if (editing?.blockType === "video_link" && !videoLinkIsComplete(editing, isValidMaterialUrl)) {
      setMessage("Enter a valid http or https URL.");
      return;
    }
    if (editing?.blockType === "library_resource" && !libraryResourceBlockIsComplete(editing)) return;
    if (!editing) return;
    setEditingKey(null);
    setCreatingKey(null);
    setMessage(null);
  }

  function cancelNewBlock() {
    if (!creatingKey) return;
    updateBlocks((current) => removeStagedBlock(current, creatingKey));
    setEditingKey(null);
    setCreatingKey(null);
    setPicker(null);
    setMessage(null);
  }

  const pages = blocks.filter((block) => block.blockType === "rich_text");
  const resources = blocks.filter((block) => block.blockType !== "rich_text");
  const selectedPage = pages.find((block) => block.key === selectedPageKey) ?? pages[0];
  const selectedPageIndex = selectedPage ? pages.findIndex((block) => block.key === selectedPage.key) : -1;
  const selectedPageBlocks = selectedPage ? [selectedPage] : [];
  const openEditing = editing ? <SessionMaterialForm block={editing} patch={(change) => patch(editing.key, change)} done={done} message={message}
    showCancel={creatingKey === editing.key} cancel={cancelNewBlock} chooseResource={() => {
      if (editing.blockType === "library_resource" && editing.resourceCategory) setPicker({ category: editing.resourceCategory, blockKey: editing.key });
    }} /> : null;

  return <section className="mt-6 grid gap-8" aria-labelledby="session-material-heading">
    <AuthoringSectionHeader headingId="session-material-heading" title="Session Material" description="Build and organize the material participants will use." />

    <div className="grid items-start gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <PageNavigation
        ariaLabel="Session Material Pages"
        pages={pages.map((page) => ({ id: page.key, title: page.title.trim() || "Untitled Page" }))}
        selectedPageId={selectedPage?.key}
        emptyMessage="No Pages yet."
        onSelect={(pageKey) => {
          setSelectedPageKey(pageKey);
          if (editing?.blockType === "rich_text") {
            setEditingKey(null);
            setCreatingKey(null);
            setMessage(null);
          }
        }}
        onAddPage={!archived && !editing ? () => add("rich_text") : undefined}
        footerAction={!archived && !editing ? <SessionMaterialPdfImport onImport={(importedPages: ImportedPdfPage[]) => {
          updateBlocks((current) => [...current, ...importedPages.map((page) => ({
            ...newStagedBlock("rich_text"), title: page.title.trim(), richTextContent: page.content,
          }))]);
        }} /> : undefined}
      />
      <section aria-labelledby="session-page-editor-heading" className="min-w-0 rounded-lg border border-border bg-surface-muted/30 p-4 sm:p-5">
        {editing?.blockType === "rich_text" ? <><h3 id="session-page-editor-heading" className="font-heading text-lg font-bold text-text-primary">{selectedPage ? `Page ${selectedPageIndex + 1}: ${selectedPage.title.trim() || "Untitled Page"}` : "Session Material Page"}</h3>{openEditing}</>
          : selectedPage ? <MaterialRows blockType="rich_text" blocks={selectedPageBlocks} orderingBlocks={pages} archived={archived} canManageRecommendations={canManageRecommendations} updateBlocks={updateBlocks} edit={(key) => { setSelectedPageKey(key); setEditingKey(key); }} moveContext={moveContext} />
            : <><h3 id="session-page-editor-heading" className="font-heading text-lg font-bold text-text-primary">Session Material Page</h3><p className="mt-4 rounded-md border border-dashed border-border p-5 text-sm text-text-muted">Add a Page to begin building Session Material.</p></>}
      </section>
    </div>
    <section aria-labelledby="session-resources-heading">
      <AuthoringSectionHeader headingId="session-resources-heading" title="Resources" description="Add supporting videos, links, and other resources for this Session."
        action={!archived && !editing ? <button type="button" onClick={() => setDrawerOpen(true)} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-semibold text-brand-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent"><Plus className="size-4" aria-hidden="true" />Add Resource</button> : undefined} />
      {editing && editing.blockType !== "rich_text" ? openEditing : resources.length ? <MaterialRows blockType="library_resource" blocks={resources} archived={archived} canManageRecommendations={canManageRecommendations} updateBlocks={updateBlocks} edit={setEditingKey} replace={(block) => { if (block.resourceCategory) setPicker({ category: block.resourceCategory, blockKey: block.key }); }} moveContext={moveContext} /> : <p className="mt-4 rounded-md border border-dashed border-border p-5 text-sm text-text-muted">No Resources yet.</p>}
    </section>

    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}><SheetContent side="right" className="overflow-y-auto p-0">
      <SheetHeader className="border-b border-border px-6 py-5"><SheetTitle>Add Resource</SheetTitle><SheetDescription>Choose a resource type to add.</SheetDescription></SheetHeader>
      <div className="grid gap-3 p-6">
        <Chooser icon={<FileImage className="size-5" />} title="Image" description="Add an image Resource block." onClick={() => addLibraryResource("image")} />
        <Chooser icon={<FileText className="size-5" />} title="Document" description="Add a document Resource block." onClick={() => addLibraryResource("document")} />
        <Chooser icon={<FileAudio className="size-5" />} title="Audio" description="Add an audio Resource block." onClick={() => addLibraryResource("audio")} />
        <Chooser icon={<FileVideo className="size-5" />} title="Video" description="Add an uploaded video Resource block." onClick={() => addLibraryResource("video")} />
        <Chooser icon={<FileVideo className="size-5" />} title="Video / Link" description="Add a video or external link." onClick={() => add("video_link")} />
      </div>
    </SheetContent></Sheet>
    {picker ? <SessionResourcePicker key={`${picker.category}:${picker.blockKey}`} category={picker.category} onClose={() => setPicker(null)} onSelect={selectResource} /> : null}
  </section>;
}

function Chooser({ icon, title, description, onClick }: { icon: React.ReactNode; title: string; description: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex items-center gap-3 rounded-md border border-border p-4 text-left hover:bg-surface-muted"><span className="text-brand-primary">{icon}</span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-text-primary">{title}</span><span className="mt-1 block text-xs text-text-muted">{description}</span></span><ChevronRight className="size-4 text-text-muted" aria-hidden="true" /></button>;
}

export function SessionMaterialForm({ block, patch, done, message, showCancel, cancel, chooseResource }: { block: StagedMaterialBlock; patch: (change: Partial<StagedMaterialBlock>) => void; done: () => void; message: string | null; showCancel: boolean; cancel: () => void; chooseResource: () => void }) {
  const category = block.resourceCategory;
  const label = category ? category[0].toUpperCase() + category.slice(1) : "Resource";
  return <div className="mt-5 grid gap-4 rounded-md border border-border bg-white p-5">
    <p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">{block.blockType === "rich_text" ? "Page" : block.blockType === "video_link" ? "Video / Link" : label}</p>
    {block.blockType === "rich_text" ? <RichTextBlockAuthoring title={block.title} content={block.richTextContent ?? { type: "doc", content: [] }}
      onTitleChange={(title) => patch({ title })} onContentChange={(richTextContent) => patch({ richTextContent })} onDone={done} requireTitle={false} doneLabel="Done editing" enableSmallText />
      : block.blockType === "video_link" ? <><VideoLinkFields title={block.title} url={block.url} description={block.description}
      onTitleChange={(title) => patch({ title })} onUrlChange={(url) => patch({ url })}
      onDescriptionChange={(description) => patch({ description })} urlError={message} />
    <div className="flex justify-end gap-2">{showCancel ? <button type="button" onClick={cancel} className="min-h-10 rounded-md px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent">Cancel</button> : null}<button type="button" onClick={done} disabled={!videoLinkIsComplete(block, isValidMaterialUrl)} className="min-h-10 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:bg-brand-primary/90">Done editing</button></div></>
      : block.blockType === "library_resource" ? <>
        <div className="flex items-center gap-3 rounded-md border border-border p-3">
          {category === "image" && block.resource?.previewUrl ? <Image unoptimized src={block.resource.previewUrl} alt="" width={64} height={64} className="size-16 shrink-0 rounded object-cover" /> : <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded bg-surface-muted text-brand-primary">{category === "image" ? <FileImage className="size-7" /> : category === "document" ? <FileText className="size-7" /> : category === "audio" ? <FileAudio className="size-7" /> : <FileVideo className="size-7" />}</span>}
          {block.resource ? <span className="min-w-0"><span className="block truncate text-sm font-semibold text-text-primary">{block.resource.title}</span><span className="mt-1 block truncate text-xs text-text-muted">{formatResourceFileType(block.resource.currentVersion.mimeType)} · {formatResourceFileSize(block.resource.currentVersion.sizeBytes)}</span></span> : <p className="text-sm text-text-muted">No {category ?? "Resource"} selected.</p>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2"><button type="button" onClick={chooseResource} className="min-h-10 rounded-md border border-border px-4 py-2 text-sm font-semibold text-brand-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent">Choose {label}</button>{showCancel ? <button type="button" onClick={cancel} className="min-h-10 rounded-md px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent">Cancel</button> : null}<button type="button" onClick={done} disabled={!libraryResourceBlockIsComplete(block)} className="min-h-10 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:bg-brand-primary/90">Done editing</button></div>
      </> : null}
  </div>;
}

function MaterialRows({ blockType, blocks, orderingBlocks, archived, canManageRecommendations, updateBlocks, edit, replace, moveContext }: { blockType: MaterialBlockType; blocks: StagedMaterialBlock[]; orderingBlocks?: StagedMaterialBlock[]; archived: boolean; canManageRecommendations: boolean; updateBlocks: UpdateBlocks; edit: (key: string) => void; replace?: (block: StagedMaterialBlock) => void; moveContext: ReturnType<typeof useSessionBuilderMoveContext> }) {
  const dndContextId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 5 } }));
  const keys = (orderingBlocks ?? blocks).map((block) => block.key);
  function move(activeKey: string, overKey: string) { updateBlocks((current) => moveStagedBlockWithinType(current, blockType, activeKey, overKey)); }
  function onDragEnd({ active, over }: DragEndEvent) { if (over && active.id !== over.id) move(String(active.id), String(over.id)); }
  return <DndContext id={dndContextId} sensors={sensors} onDragEnd={onDragEnd}><SortableContext items={keys} strategy={verticalListSortingStrategy}><div className="mt-5 grid gap-3">
    {blocks.map((block) => <MaterialRow key={block.key} block={block} index={keys.indexOf(block.key)} count={keys.length} keys={keys} archived={archived} canManageRecommendations={canManageRecommendations} dragEnabled={!orderingBlocks} moveContext={moveContext}
      edit={() => edit(block.key)} replace={() => replace?.(block)} move={move} duplicate={() => updateBlocks((current) => duplicateStagedBlock(current, block.key))}
      toggleRecommended={(checked) => updateBlocks((current) => current.map((item) => item.key === block.key ? { ...item, isRecommended: checked } : item))}
      remove={() => updateBlocks((current) => removeStagedBlock(current, block.key))} />)}
  </div></SortableContext></DndContext>;
}

function MaterialRow({ block, index, count, keys, archived, canManageRecommendations, dragEnabled = true, edit, replace, move, duplicate, toggleRecommended, remove, moveContext }: {
  block: StagedMaterialBlock; index: number; count: number; keys: string[]; archived: boolean; canManageRecommendations: boolean; dragEnabled?: boolean;
  edit: () => void; replace: () => void; move: (activeKey: string, overKey: string) => void; duplicate: () => void; toggleRecommended: (checked: boolean) => void; remove: () => void;
  moveContext: ReturnType<typeof useSessionBuilderMoveContext>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: block.key, disabled: archived || !dragEnabled });
  const [confirming, setConfirming] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletePending, setDeletePending] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const deleteStarted = useRef(false);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [moveDialogKey, setMoveDialogKey] = useState(0);
  const style = { transform: CSS.Transform.toString(transform), transition };
  function moveBy(direction: -1 | 1) { const target = keys[index + direction]; if (target) move(block.key, target); }
  const pageHeading = `Page ${index + 1}: ${block.title.trim() || "Untitled Page"}`;
  function beginDelete() {
    if (block.blockType === "rich_text") {
      setPreviewExpanded(false);
      setDeleteConfirmation("");
      setDeletePending(false);
      deleteStarted.current = false;
      setDeleteDialogOpen(true);
      return;
    }
    setConfirming(true);
  }
  function closeDeleteDialog(open: boolean) {
    setDeleteDialogOpen(open);
    if (!open) setDeleteConfirmation("");
  }
  function confirmPageDelete() {
    if (block.blockType !== "rich_text" || deleteConfirmation !== "DELETE" || deleteStarted.current) return;
    deleteStarted.current = true;
    setDeletePending(true);
    remove();
    closeDeleteDialog(false);
  }
  const includeControl = <label className="flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap text-sm font-medium text-text-primary">
    <Checkbox checked={block.isRecommended === true} onCheckedChange={(checked) => toggleRecommended(checked === true)} disabled={archived || !canManageRecommendations} />
    Include by Default
  </label>;
  const actionControls = archived ? null : confirming ? <div className="flex flex-wrap items-center justify-end gap-2"><span className="text-sm text-text-muted">Remove this block?</span><button type="button" onClick={() => setConfirming(false)} className="min-h-9 rounded-md px-2 text-sm font-semibold hover:bg-surface-muted">Cancel</button><button type="button" onClick={remove} className="min-h-9 rounded-md px-2 text-sm font-semibold text-danger-strong hover:bg-surface-muted">{block.blockType === "library_resource" ? "Remove from Session" : "Remove"}</button></div> : <div className="flex shrink-0 items-center gap-1">
    {block.blockType === "library_resource" ? <a href={`/resource-library/${block.resourceId}/open`} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-md px-2 py-2 text-sm font-semibold text-brand-primary hover:bg-surface-muted">Open Resource</a> : <button type="button" onClick={edit} className="shrink-0 rounded-md px-3 py-2 text-sm font-semibold text-brand-primary hover:bg-surface-muted">Edit</button>}
    <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label="Material actions" className="grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted"><MoreHorizontal className="size-4" /></button></DropdownMenuTrigger><DropdownMenuContent align="end">{block.blockType === "library_resource" ? <DropdownMenuItem onSelect={replace}>Replace Selection</DropdownMenuItem> : null}<DropdownMenuItem onSelect={duplicate}>Duplicate</DropdownMenuItem><DropdownMenuItem disabled={index === 0} onSelect={() => moveBy(-1)}>Move Up</DropdownMenuItem><DropdownMenuItem disabled={index === count - 1} onSelect={() => moveBy(1)}>Move Down</DropdownMenuItem>{moveContext.sourceSession ? <DropdownMenuSeparator /> : null}{moveContext.sourceSession ? <MoveToSessionMenuItem onOpen={() => { setMoveDialogKey((key) => key + 1); setMoveDialogOpen(true); }} /> : null}<DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={beginDelete}>{block.blockType === "library_resource" ? "Remove from Session" : "Delete"}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
    {dragEnabled ? <button type="button" {...attributes} {...listeners} aria-label="Drag to reorder" className="grid size-9 shrink-0 touch-none place-items-center rounded-md text-text-muted hover:bg-surface-muted"><GripVertical className="size-4" aria-hidden="true" /></button> : null}
  </div>;
  return <div ref={setNodeRef} style={style} className="grid min-w-0 gap-2">
    {block.blockType === "rich_text" ? <header className="grid min-w-0 gap-2 sm:flex sm:items-center sm:justify-between">
      <h3 id="session-page-editor-heading" className="min-w-0 break-words font-heading text-lg font-bold leading-snug text-text-primary sm:flex-1">{pageHeading}</h3>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">{includeControl}{actionControls}</div>
    </header> : <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">{includeControl}{actionControls}</div>}
    <div className="min-w-0 rounded-md border border-border bg-white p-4">{block.blockType === "rich_text" ? <>
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">Page</p>
      <RichTextSummary content={block.richTextContent} title={block.title} emptyText="Empty Page" showTitle={false} expanded={previewExpanded} onExpandedChange={setPreviewExpanded} />
    </> : block.blockType === "library_resource" ? <div className="flex items-center gap-3">
      {block.resourceCategory === "image" && block.resource?.previewUrl ? <Image unoptimized src={block.resource.previewUrl} alt="" width={56} height={56} className="size-14 shrink-0 rounded object-cover" />
        : <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded bg-surface-muted text-brand-primary">{block.resourceCategory === "image" ? <FileImage className="size-5" /> : block.resourceCategory === "document" ? <FileText className="size-5" /> : block.resourceCategory === "audio" ? <FileAudio className="size-5" /> : <FileVideo className="size-5" />}</span>}
      <span className="min-w-0"><span className="block text-xs font-semibold uppercase tracking-wide text-brand-secondary">{block.resourceCategory ?? "Resource"}{block.resource?.archivedAt ? <span className="ml-2 rounded bg-surface-muted px-1.5 py-0.5 text-text-muted">Archived</span> : null}</span>
      <span className="mt-1 block truncate text-sm font-semibold text-text-primary">{block.resource?.title ?? "Resource unavailable"}</span>
      <span className="block truncate text-xs text-text-muted">{block.resource ? `${formatResourceFileType(block.resource.currentVersion.mimeType)} · ${formatResourceFileSize(block.resource.currentVersion.sizeBytes)}` : ""}</span></span>
    </div> : <div className="flex items-center gap-3"><span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded bg-surface-muted text-brand-primary"><ExternalLink className="size-5" /></span><span className="min-w-0"><span className="block text-xs font-semibold uppercase tracking-wide text-brand-secondary">Video / Link</span><span className="mt-1 block truncate text-sm font-semibold text-text-primary">{materialPreview(block)}</span></span></div>}</div>
    {moveContext.sourceSession && !archived ? <MoveToSessionDialog key={moveDialogKey} open={moveDialogOpen} onOpenChange={setMoveDialogOpen}
      sessions={moveContext.sessions} sourceSession={moveContext.sourceSession}
      kind={block.blockType === "rich_text" ? "session_material_page" : "session_material_resource"} itemId={block.persistedId ?? block.key}
      itemLabel={block.blockType === "rich_text" ? `Page ${index + 1}: ${block.title.trim() || "Untitled Page"}` : block.title.trim() || block.resource?.title || "Session Material resource"}
      sourceItemTitle={block.blockType === "rich_text" ? block.title.trim() || "Untitled Page" : block.title.trim() || block.resource?.title || "Session Material resource"}
      sourceItemType={block.blockType === "rich_text" ? "page" : block.blockType === "video_link" ? "video_link" : "resource"}
      sourceIsReady={moveContext.sourceCanMove && moveContext.sourceSession.status === "draft" && Boolean(block.persistedId)}
      sourceHasUnsavedChanges={moveContext.sourceHasUnsavedChanges}
      sourceBlockedMessage={moveContext.sourceSession.status !== "draft" ? "Session Material can only be moved between Draft Sessions." : "Save or discard unsaved Session Material or Homework changes before moving this item."}
      onMoved={moveContext.refreshAfterMove} /> : null}
    {block.blockType === "rich_text" ? <Dialog.Root modal open={deleteDialogOpen} onOpenChange={closeDeleteDialog}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed inset-x-3 top-1/2 z-50 flex max-h-[90dvh] -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-background shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(450px,calc(100vw-2rem))] sm:-translate-x-1/2">
          <header className="relative shrink-0 border-b border-border px-5 py-4 pr-14">
            <Dialog.Title className="font-heading text-lg font-bold text-text-primary">Delete Session Material Page</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm leading-relaxed text-text-muted">Delete this page and its editable content from the current Session draft.</Dialog.Description>
            <Dialog.Close aria-label="Close delete Session Material Page dialog" className="absolute right-3 top-3 grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:bg-sidebar-accent"><X className="size-4" aria-hidden="true" /></Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
            <div className="min-w-0 rounded-md bg-surface-muted/60 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Page to delete</p>
              <p className="mt-1 break-words text-sm font-semibold text-text-primary">{block.title.trim() || "Untitled Page"}</p>
            </div>
            <p className="text-sm leading-relaxed text-text-muted">This removes the page&apos;s editable content from this draft when you save it. Previously published Session Materials and Couple snapshots remain unchanged.</p>
            <label className="grid gap-1.5 text-sm font-semibold text-text-primary">Type DELETE to confirm
              <input autoComplete="off" autoCapitalize="off" spellCheck={false} value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} className="min-h-10 w-full rounded-md border border-border bg-white px-3 py-2 text-base font-normal text-text-primary focus-visible:bg-sidebar-accent sm:text-sm" />
            </label>
          </div>
          <footer className="flex shrink-0 flex-col-reverse justify-end gap-2 border-t border-border p-4 sm:flex-row">
            <Dialog.Close className="min-h-10 w-full rounded-md border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent focus-visible:outline-none sm:w-auto">Cancel</Dialog.Close>
            <button type="button" onClick={confirmPageDelete} disabled={deleteConfirmation !== "DELETE" || deletePending} className="min-h-10 w-full rounded-md bg-danger-strong px-4 py-2 text-sm font-semibold text-white hover:bg-danger-strong/90 focus-visible:bg-danger-strong/80 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">Delete Page</button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root> : null}
  </div>;
}
