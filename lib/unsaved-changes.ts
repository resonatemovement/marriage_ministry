type AppNavigationClick = {
  href: string;
  currentHref: string;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  target?: string | null;
  download?: boolean;
};

export const unsavedChangesDialog = {
  title: "Unsaved Changes",
  message: "You have unsaved changes. If you leave this page, your changes will be lost.",
  stay: "Stay on Page",
  discard: "Discard Changes",
} as const;

export class UnsavedChangesRegistry {
  private readonly sources = new Set<string>();

  register(id: string, dirty: boolean) {
    if (dirty) this.sources.add(id);
    else this.sources.delete(id);
  }

  get count() { return this.sources.size; }
  get hasChanges() { return this.sources.size > 0; }
}

export function appNavigationDestination({ href, currentHref, button = 0, metaKey = false, ctrlKey = false, shiftKey = false, altKey = false, target, download = false }: AppNavigationClick): string | null {
  if (button !== 0 || metaKey || ctrlKey || shiftKey || altKey || target?.toLowerCase() === "_blank" || download) return null;
  const current = new URL(currentHref);
  const destination = new URL(href, current);
  if (destination.origin !== current.origin) return null;
  if (destination.pathname === current.pathname && destination.search === current.search) return null;
  return `${destination.pathname}${destination.search}${destination.hash}`;
}
