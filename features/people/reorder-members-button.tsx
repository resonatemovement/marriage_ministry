"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { showErrorToast, showSuccessToast } from "@/lib/toast";
import { reorderTeamMembers } from "./reorder-team-members";

export function ReorderMembersButton({ groupId, members }: { groupId: string; members: readonly { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [order, setOrder] = useState(() => members.map(({ id }) => id));
  if (members.length !== 2) return null;
  const initial = members.map(({ id }) => id);
  const changed = order.join() !== initial.join();
  const nameById = new Map(members.map(({ id, name }) => [id, name]));
  const close = () => { if (!pending) { setOpen(false); setOrder(initial); } };
  return <>
    <button type="button" onClick={() => { setOrder(initial); setOpen(true); }} className="min-h-9 rounded-md px-3 text-sm font-semibold text-brand-primary hover:bg-surface-muted focus-visible:bg-surface-muted">Reorder Members</button>
    <Sheet open={open} onOpenChange={(next) => { if (next) setOpen(true); else close(); }}>
      <SheetContent side="right" className="overflow-y-auto p-0">
        <SheetHeader className="border-b border-border px-6 py-5"><SheetTitle>Reorder Members</SheetTitle><SheetDescription>Set the display order for this team. This does not change membership or assignments.</SheetDescription></SheetHeader>
        <form className="grid gap-5 p-6" onSubmit={(event) => {
          event.preventDefault();
          if (!changed || pending) return;
          const data = new FormData();
          for (const [key, value] of Object.entries({ groupId, expectedFirst: initial[0]!, expectedSecond: initial[1]!, first: order[0]!, second: order[1]! })) data.set(key, value);
          startTransition(async () => {
            const result = await reorderTeamMembers(data);
            if ("error" in result) { showErrorToast(result.error); return; }
            showSuccessToast("Member order saved.");
            setOpen(false);
            router.refresh();
          });
        }}>
          <ol className="space-y-2">{order.map((id, index) => <li key={id} className="flex items-center justify-between gap-3 rounded-md border border-border p-3"><span className="min-w-0 break-words text-sm font-semibold">{nameById.get(id)}</span><span className="flex gap-1"><button type="button" aria-label={`Move ${nameById.get(id)} up`} disabled={index === 0 || pending} onClick={() => setOrder([...order].reverse())} className="grid size-9 place-items-center rounded-md hover:bg-surface-muted focus-visible:bg-surface-muted disabled:opacity-40"><ArrowUp className="size-4" /></button><button type="button" aria-label={`Move ${nameById.get(id)} down`} disabled={index === 1 || pending} onClick={() => setOrder([...order].reverse())} className="grid size-9 place-items-center rounded-md hover:bg-surface-muted focus-visible:bg-surface-muted disabled:opacity-40"><ArrowDown className="size-4" /></button></span></li>)}</ol>
          <p className="text-sm text-text-muted">Team name preview: <span className="font-semibold text-text-primary">{order.map((id) => nameById.get(id)).join(" & ")}</span></p>
          <div className="flex justify-end gap-3"><button type="button" disabled={pending} onClick={close} className="min-h-10 rounded-md px-3 text-sm font-semibold text-text-muted">Cancel</button><button type="submit" disabled={!changed || pending} className="min-h-10 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Saving..." : "Save Order"}</button></div>
        </form>
      </SheetContent>
    </Sheet>
  </>;
}
