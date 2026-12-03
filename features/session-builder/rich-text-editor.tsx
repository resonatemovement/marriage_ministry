"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import { Extension, Mark, mergeAttributes, type Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { useEffect, useRef, useState } from "react";
import { Dialog, DropdownMenu as DropdownMenuPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import { Bold, Check, Heading2, Heading3, Link2, List, ListOrdered, Palette, Pilcrow, Redo2, Type, Undo2, X, type LucideIcon } from "lucide-react";
import { focusFirstDialogTextField } from "@/components/ui/dialog-focus";
import { cn } from "@/lib/utils";
import { richTextLinkAttributes } from "./model";
import { isRichTextColor, richTextColorHex, richTextColorPalette, type RichTextColor } from "./rich-text-colors";

const toolbarButtonClass = "group relative inline-grid size-9 shrink-0 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-text-primary focus-visible:bg-surface focus-visible:text-text-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50";
const toolbarTooltipClass = "z-[100] max-w-[calc(100vw-1rem)] whitespace-nowrap rounded bg-text-primary px-2 py-1 text-xs font-medium text-white shadow-md";
const richTextContentClass = "max-w-none p-4 text-sm focus-within:outline-none [&_.tiptap]:outline-none [&_p[data-text-size=small]]:text-[12px] [&_p[data-text-size=small]]:leading-[1.5] [&_.tiptap_h2]:font-heading [&_.tiptap_h2]:text-2xl [&_.tiptap_h2]:font-extrabold [&_.tiptap_h2]:leading-tight [&_.tiptap_h2]:text-text-primary [&_.tiptap_h3]:font-heading [&_.tiptap_h3]:text-lg [&_.tiptap_h3]:font-bold [&_.tiptap_h3]:leading-tight [&_.tiptap_h3]:text-text-primary [&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-6 [&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-6 [&_.tiptap_li]:my-1 [&_.tiptap_ul_ul]:list-[circle] [&_.tiptap_ol_ol]:list-[lower-alpha] [&_.tiptap_a]:text-brand-primary [&_.tiptap_a]:underline [&_.tiptap_a]:underline-offset-2 [&_.tiptap_a]:hover:text-brand-primary/80 [&_.tiptap_a]:focus-visible:rounded-sm [&_.tiptap_a]:focus-visible:outline-2 [&_.tiptap_a]:focus-visible:outline-offset-2 [&_.tiptap_a]:focus-visible:outline-brand-primary";
const richTextEditorContentClass = `${richTextContentClass} [&_.tiptap]:min-h-40`;
export const richTextEditorViewportClass = "max-h-[min(28rem,45vh)] overflow-y-auto overscroll-contain sm:max-h-[28rem]";

export const paragraphTextSizeExtension = Extension.create({
  name: "paragraphTextSize",
  addGlobalAttributes() {
    return [{
      types: ["paragraph"],
      attributes: {
        textSize: {
          default: null,
          parseHTML: (element) => element.getAttribute("data-text-size") === "small" ? "small" : null,
          renderHTML: (attributes) => attributes.textSize === "small" ? { "data-text-size": "small" } : {},
        },
      },
    }];
  },
});

export const richTextColorExtension = Mark.create({
  name: "textColor",
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute("data-text-color");
          return isRichTextColor(value) ? value : null;
        },
        renderHTML: (attributes) => isRichTextColor(attributes.color) ? { "data-text-color": attributes.color } : {},
        validate: (value: unknown) => {
          if (value !== null && !isRichTextColor(value)) throw new RangeError("Unsupported Rich Text color");
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-text-color]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});

export function richTextEditorExtensions() {
  return [StarterKit.configure({ link: false }), Link.configure({ openOnClick: false }), richTextColorExtension, paragraphTextSizeExtension];
}

export function applyRichTextColorToSelection(editor: Editor, selection: { from: number; to: number }, color: RichTextColor | null) {
  if (selection.from >= selection.to) return false;
  const chain = editor.chain().focus().setTextSelection(selection);
  return color ? chain.setMark("textColor", { color }).run() : chain.unsetMark("textColor").run();
}

function ToolbarTooltip({ label, children }: { label: string; children: React.ReactElement }) {
  return <TooltipPrimitive.Root>
    <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content side="bottom" align="center" sideOffset={8} collisionPadding={8} className={toolbarTooltipClass}>
        {label}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  </TooltipPrimitive.Root>;
}

function ToolbarButton({ label, icon: Icon, onClick, pressed, disabled = false }: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return <ToolbarTooltip label={label}><button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled}
    onMouseDown={(event) => event.preventDefault()} onClick={onClick}
    className={cn(toolbarButtonClass, pressed && "bg-surface text-text-primary")}>
    <Icon className="size-4" aria-hidden="true" />
  </button></ToolbarTooltip>;
}

function TextColorControl({ activeColor, hasTextSelection, onOpen, onChange }: {
  activeColor: RichTextColor | null;
  hasTextSelection: boolean;
  onOpen: () => void;
  onChange: (value: string) => void;
}) {
  return <TooltipPrimitive.Root>
    <DropdownMenuPrimitive.Root onOpenChange={(open) => { if (open) onOpen(); }}>
      <TooltipPrimitive.Trigger asChild>
        <DropdownMenuPrimitive.Trigger asChild>
          <button type="button" aria-label={`Text Color${activeColor ? `: ${richTextColorPalette.find((color) => color.value === activeColor)?.label}` : ""}`} aria-pressed={Boolean(activeColor)} disabled={!hasTextSelection} className={cn(toolbarButtonClass, Boolean(activeColor) && "bg-surface text-text-primary")} onMouseDown={(event) => event.preventDefault()}>
            <Palette className="size-4" aria-hidden="true" />
            <span aria-hidden="true" className="absolute bottom-1 right-1 size-2.5 rounded-full border border-surface" style={activeColor ? { backgroundColor: richTextColorHex(activeColor) ?? undefined } : { backgroundColor: "var(--text-primary)" }} />
          </button>
        </DropdownMenuPrimitive.Trigger>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side="bottom" align="center" sideOffset={8} collisionPadding={8} className={toolbarTooltipClass}>
          {hasTextSelection ? "Text Color" : "Select text to change its color"}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content align="start" sideOffset={5} aria-label="Text color choices" className="z-50 min-w-48 rounded-md border border-border bg-surface p-1 text-text-primary shadow-[0_8px_24px_rgba(43,45,42,0.14)]">
          <DropdownMenuPrimitive.Label className="px-2 py-1.5 text-xs font-medium text-text-muted">Text Color</DropdownMenuPrimitive.Label>
          <DropdownMenuPrimitive.RadioGroup value={activeColor ?? "default"} onValueChange={onChange}>
            <DropdownMenuPrimitive.RadioItem value="default" className="flex h-9 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-sm outline-none data-[highlighted]:bg-surface-muted">
              <span className="size-4 rounded-full border border-border" style={{ backgroundColor: "var(--text-primary)" }} aria-hidden="true" /><span className="flex-1">Default</span><DropdownMenuPrimitive.ItemIndicator><Check className="size-4" aria-hidden="true" /></DropdownMenuPrimitive.ItemIndicator>
            </DropdownMenuPrimitive.RadioItem>
            {richTextColorPalette.map((color) => <DropdownMenuPrimitive.RadioItem key={color.value} value={color.value} className="flex h-9 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-sm outline-none data-[highlighted]:bg-surface-muted">
              <span className="size-4 rounded-full border border-black/15" style={{ backgroundColor: `var(${color.token})` }} aria-hidden="true" /><span className="flex-1">{color.label}</span><DropdownMenuPrimitive.ItemIndicator><Check className="size-4" aria-hidden="true" /></DropdownMenuPrimitive.ItemIndicator>
            </DropdownMenuPrimitive.RadioItem>)}
          </DropdownMenuPrimitive.RadioGroup>
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  </TooltipPrimitive.Root>;
}

export function RichTextEditor({ content, onChange, enableSmallText = false }: { content: Record<string, unknown>; onChange: (value: Record<string, unknown>) => void; enableSmallText?: boolean }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkNewTab, setLinkNewTab] = useState(false);
  const [linkRange, setLinkRange] = useState<{ from: number; to: number } | null>(null);
  const colorSelection = useRef<{ from: number; to: number } | null>(null);
  const editor = useEditor({ extensions: richTextEditorExtensions(), content, immediatelyRender: false, onUpdate: ({ editor: next }) => onChange(next.getJSON() as Record<string, unknown>) });
  useEffect(() => { if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) editor.commands.setContent(content); }, [editor, content]);
  if (!editor) return <div className="min-h-40 rounded-md border border-border p-3 text-sm text-text-muted">Loading editor…</div>;
  const currentEditor = editor;
  function openLinkEditor() { const attributes = currentEditor.getAttributes("link") as { href?: string; target?: string }; setLinkRange({ from: currentEditor.state.selection.from, to: currentEditor.state.selection.to }); setLinkUrl(attributes.href ?? ""); setLinkNewTab(attributes.target === "_blank"); setLinkOpen(true); }
  function applyLink() { const href = linkUrl.trim(); if (!href || !linkRange) return; currentEditor.chain().focus().setTextSelection(linkRange).extendMarkRange("link").unsetLink().setLink(richTextLinkAttributes(href, linkNewTab)).run(); setLinkOpen(false); currentEditor.commands.focus(); }
  function applyColor(value: string) {
    const selection = colorSelection.current;
    if (!selection) return;
    applyRichTextColorToSelection(currentEditor, selection, value === "default" ? null : isRichTextColor(value) ? value : null);
  }
  const smallTextActive = editor.isActive("paragraph", { textSize: "small" });
  const paragraphActive = editor.isActive("paragraph");
  const heading2Active = editor.isActive("heading", { level: 2 });
  const heading3Active = editor.isActive("heading", { level: 3 });
  const boldActive = editor.isActive("bold");
  const bulletListActive = editor.isActive("bulletList");
  const orderedListActive = editor.isActive("orderedList");
  const linkActive = editor.isActive("link");
  const hasTextSelection = !editor.state.selection.empty;
  const canUndo = editor.can().undo();
  const canRedo = editor.can().redo();
  const activeColor = isRichTextColor(editor.getAttributes("textColor").color) ? editor.getAttributes("textColor").color as RichTextColor : null;
  return <TooltipPrimitive.Provider delayDuration={300} skipDelayDuration={300}>
  <div className="overflow-hidden rounded-md border border-border"><div role="group" aria-label="Rich Text formatting controls" className="flex flex-wrap items-center gap-1 border-b border-border bg-surface-muted p-2">
    <div role="group" aria-label="Block style" className="flex items-center gap-1"><ToolbarButton label="Paragraph" icon={Pilcrow} pressed={paragraphActive} onClick={() => editor.chain().focus().setParagraph().run()} /><ToolbarButton label="Heading 2" icon={Heading2} pressed={heading2Active} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} /><ToolbarButton label="Heading 3" icon={Heading3} pressed={heading3Active} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} /></div>
    <div role="group" aria-label="Text formatting" className="flex items-center gap-1">
      <ToolbarButton label="Bold" icon={Bold} pressed={boldActive} onClick={() => editor.chain().focus().toggleBold().run()} />
      <TextColorControl activeColor={activeColor} hasTextSelection={hasTextSelection} onOpen={() => { colorSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to }; }} onChange={applyColor} />
      {enableSmallText ? <ToolbarButton label="Small Text" icon={Type} pressed={smallTextActive} onClick={() => editor.chain().focus().updateAttributes("paragraph", { textSize: smallTextActive ? null : "small" }).run()} /> : null}
      <ToolbarButton label="Insert/Edit Link" icon={Link2} pressed={linkActive} onClick={openLinkEditor} />
    </div>
    <div role="group" aria-label="Lists" className="flex items-center gap-1"><ToolbarButton label="Bullet List" icon={List} pressed={bulletListActive} onClick={() => editor.chain().focus().toggleBulletList().run()} /><ToolbarButton label="Numbered List" icon={ListOrdered} pressed={orderedListActive} onClick={() => editor.chain().focus().toggleOrderedList().run()} /></div>
    <div role="group" aria-label="History" className="flex items-center gap-1"><ToolbarButton label="Undo" icon={Undo2} disabled={!canUndo} onClick={() => editor.chain().focus().undo().run()} /><ToolbarButton label="Redo" icon={Redo2} disabled={!canRedo} onClick={() => editor.chain().focus().redo().run()} /></div>
    </div><Dialog.Root open={linkOpen} onOpenChange={setLinkOpen}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" /><Dialog.Content onOpenAutoFocus={focusFirstDialogTextField} className="fixed inset-x-4 top-1/2 z-50 grid max-h-[90vh] -translate-y-1/2 gap-4 rounded-xl bg-background p-5 shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(420px,calc(100vw-2rem))] sm:-translate-x-1/2"><div className="relative"><Dialog.Title className="font-heading text-lg font-bold text-text-primary">Add Link</Dialog.Title><Dialog.Description className="mt-1 text-sm text-text-muted">Add or update a link for the selected text.</Dialog.Description><Dialog.Close className="absolute right-0 top-0 grid size-9 place-items-center rounded-md text-text-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"><X className="size-4" /><span className="sr-only">Close</span></Dialog.Close></div><label className="grid gap-1 text-sm font-semibold text-text-primary">URL<input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} className="min-h-10 rounded-md border border-border px-3 text-sm font-normal" placeholder="https://" /></label><label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={linkNewTab} onChange={(event) => setLinkNewTab(event.target.checked)} />Open in new tab</label><div className="flex justify-end gap-2"><Dialog.Close className="rounded-md px-3 py-2 text-sm font-semibold text-text-muted hover:bg-surface-muted">Cancel</Dialog.Close><button type="button" onClick={applyLink} disabled={!linkUrl.trim()} className="rounded-md bg-brand-primary px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">Apply Link</button></div></Dialog.Content></Dialog.Portal></Dialog.Root><div className={richTextEditorViewportClass}><EditorContent editor={editor} className={richTextEditorContentClass} /></div></div>
  </TooltipPrimitive.Provider>;
}

export function RichTextReadOnly({ content, compact = false, contentClassName }: { content: Record<string, unknown>; compact?: boolean; contentClassName?: string }) {
  const editor = useEditor({
    extensions: richTextEditorExtensions(),
    content,
    editable: false,
    immediatelyRender: false,
  });

  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) {
      editor.commands.setContent(content);
    }
  }, [editor, content]);

  if (!editor) {
    return <p role="status" className={cn("p-4 text-sm text-text-muted", contentClassName)}>Loading content…</p>;
  }

  return <div role="group" aria-label="Rich Text content">
    <EditorContent editor={editor} className={cn(compact ? richTextContentClass : richTextEditorContentClass, contentClassName)} />
  </div>;
}
