"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { appNavigationDestination, UnsavedChangesRegistry, unsavedChangesDialog } from "@/lib/unsaved-changes";

type GuardContextValue = {
  register: (id: string, dirty: boolean) => void;
  requestNavigation: (href: string) => void;
  requestDiscard: (continueAction: () => void, shouldConfirm?: boolean) => void;
};

const noop = () => undefined;
const GuardContext = createContext<GuardContextValue>({ register: noop, requestNavigation: noop, requestDiscard: noop });

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const dirtySources = useRef(new UnsavedChangesRegistry());
  const [dirtyCount, setDirtyCount] = useState(0);
  const [hasPendingAction, setHasPendingAction] = useState(false);
  const pendingAction = useRef<(() => void) | null>(null);

  const register = useCallback((id: string, dirty: boolean) => {
    dirtySources.current.register(id, dirty);
    setDirtyCount(dirtySources.current.count);
  }, []);

  const requestNavigation = useCallback((href: string) => {
    if (pendingAction.current) return;
    const navigate = () => router.push(href);
    if (dirtySources.current.hasChanges) {
      pendingAction.current = navigate;
      setHasPendingAction(true);
    }
    else router.push(href);
  }, [router]);

  const requestDiscard = useCallback((continueAction: () => void, shouldConfirm = dirtySources.current.hasChanges) => {
    if (pendingAction.current) return;
    if (shouldConfirm) {
      pendingAction.current = continueAction;
      setHasPendingAction(true);
    } else continueAction();
  }, []);

  useEffect(() => {
    if (!dirtyCount) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const guardLinkNavigation = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a");
      if (!link) return;
      const destination = appNavigationDestination({
        href: link.href,
        currentHref: window.location.href,
        button: event.button,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        target: link.target,
        download: link.hasAttribute("download"),
      });
      if (!destination) return;
      event.preventDefault();
      event.stopPropagation();
      if (pendingAction.current) return;
      pendingAction.current = () => router.push(destination);
      setHasPendingAction(true);
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    document.addEventListener("click", guardLinkNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      document.removeEventListener("click", guardLinkNavigation, true);
    };
  }, [dirtyCount, router]);

  function discardAndNavigate() {
    const action = pendingAction.current;
    pendingAction.current = null;
    setHasPendingAction(false);
    action?.();
  }

  const context = useMemo(() => ({ register, requestNavigation, requestDiscard }), [register, requestNavigation, requestDiscard]);
  return <GuardContext.Provider value={context}>
    {children}
    <AlertDialog open={hasPendingAction} onOpenChange={(open) => { if (!open) { pendingAction.current = null; setHasPendingAction(false); } }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{unsavedChangesDialog.title}</AlertDialogTitle>
          <AlertDialogDescription>{unsavedChangesDialog.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{unsavedChangesDialog.stay}</AlertDialogCancel>
          <AlertDialogAction onClick={(event) => { event.preventDefault(); discardAndNavigate(); }}>{unsavedChangesDialog.discard}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </GuardContext.Provider>;
}

export function useUnsavedChanges(dirty: boolean, id?: string) {
  const context = useContext(GuardContext);
  const reactId = useId();
  const stableId = useRef(id ?? `unsaved:${reactId}`);
  useEffect(() => {
    const registeredId = stableId.current;
    context.register(registeredId, dirty);
    return () => context.register(registeredId, false);
  }, [context, dirty]);
  return { requestNavigation: context.requestNavigation, requestDiscard: context.requestDiscard };
}

export function useFormUnsavedChanges(formRef: RefObject<HTMLFormElement | null>, id: string, active = true) {
  const [dirty, setDirty] = useState(false);
  const baseline = useRef<string | null>(null);
  const { requestDiscard } = useUnsavedChanges(dirty && active, id);

  useEffect(() => {
    const form = formRef.current;
    if (!active || !form) {
      setDirty(false);
      return;
    }
    const snapshot = () => formSnapshot(form);
    baseline.current = snapshot();
    const check = () => setDirty(snapshot() !== baseline.current);
    form.addEventListener("input", check);
    form.addEventListener("change", check);
    return () => {
      form.removeEventListener("input", check);
      form.removeEventListener("change", check);
    };
  }, [active, formRef]);

  const markSaved = useCallback(() => {
    if (formRef.current) baseline.current = formSnapshot(formRef.current);
    setDirty(false);
  }, [formRef]);
  return { dirty: dirty && active, requestDiscard, markSaved };
}

function formSnapshot(form: HTMLFormElement) {
  return JSON.stringify(Array.from(new FormData(form).entries()).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}
