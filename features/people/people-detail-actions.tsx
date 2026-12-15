"use client";

import { type ReactNode, useRef, useState, useTransition } from "react";
import { Pencil, Save, UserRoundCheck, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { showErrorToast, showSuccessToast } from "@/lib/toast";

import { assignCoach, assignCoachToCampusLead, assignCounselor, assignCounselorToCoach, assignCoupleAsCampusLead, assignCoupleTeam, updatePeopleDetail } from "./detail-actions";
import { actionLabel, availablePeopleDetailActions, campusLeadCoachAssignmentUnavailable, campusLeadCoachEmptyMessage, counselingTeamsEmptyMessage, counselingTeamsUnavailable, counselorAssignmentLabel, filterPeopleDetailActions, teamOptionLabel, type PeopleDetailAction, type PeopleDetailActionContext } from "./detail-actions-model";
import type { PeopleDetail } from "./detail-model";
import { canDisplayCampus } from "../settings/campus-model";
import { useFormUnsavedChanges, useUnsavedChanges } from "@/components/unsaved-changes-provider";

type ActionResult = { error: string } | { success: true };
type Mutation = (formData: FormData) => Promise<ActionResult>;
const relationshipActionMessageClass = "mt-2 text-sm text-text-muted";

function ActionButton({ action, onClick, compact = false, disabled = false }: { action: PeopleDetailAction; onClick: () => void; compact?: boolean; disabled?: boolean }) {
  const Icon = action === "edit" ? Pencil : action.includes("counselor") ? UserRoundCheck : UsersRound;
  return <button type="button" aria-label={actionLabel(action)} onClick={onClick} disabled={disabled} className={`inline-flex min-h-9 ${compact ? "w-full" : "w-auto"} shrink-0 items-center justify-center gap-2 rounded-md bg-brand-primary px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-60`}><Icon className="size-4" aria-hidden="true" />{actionLabel(action)}</button>;
}

function CampusField({ detail, campuses }: { detail: PeopleDetail; campuses: PeopleDetailActionContext["campuses"] }) {
  return <div className="grid gap-1.5"><label htmlFor="people-campus" className="text-sm font-medium text-text-primary">Campus</label><Select name="campusId" defaultValue={detail.campusId ?? "__none__"}><SelectTrigger id="people-campus"><SelectValue placeholder="Select a campus" /></SelectTrigger><SelectContent><SelectItem value="__none__">No campus assigned</SelectItem>{campuses.filter((campus) => canDisplayCampus(campus, detail.campusId, campus.id)).map((campus) => <SelectItem key={campus.id} value={campus.id} disabled={!campus.active}>{campus.active ? campus.name : `${campus.name} (Inactive)`}</SelectItem>)}</SelectContent></Select></div>;
}

function EditForm({ detail, context, submit, successMessage, onSuccess }: { detail: PeopleDetail; context: PeopleDetailActionContext; submit: Mutation; successMessage: string; onSuccess: () => void }) {
  const profile = detail.kind === "profile" ? detail.member : null;
  const editableCoupleName = detail.kind === "group" && detail.type === "couples";
  return <ActionForm submit={submit} buttonLabel="Save changes" successMessage={successMessage} onSuccess={onSuccess}><input type="hidden" name="recordId" value={detail.id} />{detail.kind === "group" ? editableCoupleName ? <label className="grid gap-1.5 text-sm font-medium text-text-primary">Couple name<input required name="name" maxLength={120} defaultValue={detail.name} className="min-h-10 rounded-md border border-border bg-white px-3 text-sm text-text-primary focus:outline-2 focus:outline-offset-2 focus:outline-brand-primary" /></label> : <><input type="hidden" name="name" value="" /><div><p className="text-sm font-medium text-text-primary">Team name</p><p className="mt-1 text-sm text-text-muted">{detail.name}</p><p className="mt-1 text-xs text-text-muted">This name follows the current team members and pending invitations.</p></div></> : <><input type="hidden" name="name" value={detail.name} /><label className="grid gap-1.5 text-sm font-medium text-text-primary">First name<input required name="firstName" maxLength={80} defaultValue={profile!.firstName} className="min-h-10 rounded-md border border-border bg-white px-3 text-sm text-text-primary focus:outline-2 focus:outline-offset-2 focus:outline-brand-primary" /></label><label className="grid gap-1.5 text-sm font-medium text-text-primary">Last name<input required name="lastName" maxLength={80} defaultValue={profile!.lastName} className="min-h-10 rounded-md border border-border bg-white px-3 text-sm text-text-primary focus:outline-2 focus:outline-offset-2 focus:outline-brand-primary" /></label></>}<CampusField detail={detail} campuses={context.campuses} /></ActionForm>;
}

function AssignmentForm({ detail, action, context, submit, successMessage, onSuccess }: { detail: PeopleDetail; action: PeopleDetailAction; context: PeopleDetailActionContext; submit: Mutation; successMessage: string; onSuccess: () => void }) {
  const genericCoupleAssignment = detail.kind === "group" && detail.type === "couples" && (action === "assign-team" || action === "reassign-team");
  const counselorAssignment = !genericCoupleAssignment && (action === "assign-team" || action === "reassign-team");
  const coachAssignment = action === "assign-coach" || action === "reassign-coach" || action === "assign-campus-lead-coach";
  const counselorForCoach = action === "assign-counselor";
  const teams = genericCoupleAssignment ? context.eligibleCounselingTeams : action === "assign-campus-lead-coach" ? context.campusLeadCoachTeams : coachAssignment ? context.coachTeams : context.counselorTeams;
  const current = genericCoupleAssignment ? context.currentCoupleTeam : coachAssignment ? context.currentCoachTeam : context.currentCounselorTeam;
  const defaultValue = current?.id ?? "";
  const [selectedValue, setSelectedValue] = useState(genericCoupleAssignment ? (defaultValue ? `group:${defaultValue}` : "") : defaultValue);
  return <ActionForm submit={submit} buttonLabel={actionLabel(action)} successMessage={successMessage} onSuccess={onSuccess}><input type="hidden" name="recordId" value={detail.id} />{!genericCoupleAssignment && counselorAssignment ? <p className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-muted">Current counselor: <span className="font-semibold text-text-primary">{counselorAssignmentLabel(context.currentCounselorTeam)}</span></p> : counselorForCoach && context.currentCounselorTeams.length ? <p className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-muted">Current Counselors: <span className="font-semibold text-text-primary">{context.currentCounselorTeams.map((team) => teamOptionLabel(team)).join(", ")}</span></p> : !genericCoupleAssignment && current ? <p className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-muted">Current assignment: <span className="font-semibold text-text-primary">{teamOptionLabel(current)}</span></p> : null}<div className="grid min-w-0 gap-1.5"><label htmlFor="people-target-team" className="text-sm font-medium text-text-primary">{genericCoupleAssignment ? "Who is counseling this Couple?" : counselorAssignment || counselorForCoach ? "Counselor team" : "Coach team"}</label><input type="hidden" name="targetGroupId" value={selectedValue} /><Select required value={selectedValue} onValueChange={setSelectedValue}><SelectTrigger id="people-target-team" className="min-w-0 w-full"><SelectValue placeholder={genericCoupleAssignment ? "Select a counseling team" : counselorAssignment || counselorForCoach ? "Select a Counselor team" : "Select an assignment target"} /></SelectTrigger><SelectContent className="w-[var(--radix-select-trigger-width)] max-w-full">{teams.map((team) => <SelectItem key={team.id} value={genericCoupleAssignment ? `group:${team.id}` : team.id} className="min-w-0"><span className="block min-w-0 truncate">{teamOptionLabel(team, genericCoupleAssignment)}</span></SelectItem>)}</SelectContent></Select></div></ActionForm>;
}

function ActionForm({ children, submit, buttonLabel, successMessage, onSuccess }: { children: ReactNode; submit: Mutation; buttonLabel: string; successMessage: string; onSuccess: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const { dirty, requestDiscard } = useFormUnsavedChanges(formRef, `people-detail-action:${buttonLabel}`);
  return <form ref={formRef} className="grid gap-4" onSubmit={(event) => { event.preventDefault(); const formData = new FormData(event.currentTarget); if (formData.get("campusId") === "__none__") formData.set("campusId", ""); startTransition(async () => { const result = await submit(formData); if ("error" in result) { showErrorToast(result.error); return; } showSuccessToast(successMessage); onSuccess(); router.refresh(); }); }}>{children}<div className="flex justify-end gap-3"><button type="button" onClick={() => requestDiscard(onSuccess, dirty)} disabled={pending} className="min-h-10 rounded-md px-3 text-sm font-semibold text-text-muted transition hover:bg-surface-muted hover:text-text-primary">Cancel</button><button type="submit" disabled={pending} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-primary/90 disabled:cursor-not-allowed disabled:opacity-60"><Save className="size-4" aria-hidden="true" />{pending ? "Saving..." : buttonLabel}</button></div></form>;
}

function peopleActionSuccessMessage(action: PeopleDetailAction, detail: PeopleDetail) {
  if (action === "edit") return detail.kind === "profile" ? "Member information updated successfully." : detail.type === "couples" ? "Couple information updated successfully." : "Team updated successfully.";
  if (action === "assign-team" || action === "reassign-team") return "Counseling team assigned successfully.";
  if (action === "assign-counselor") return "Counselor assigned successfully.";
  if (action === "assign-campus-lead-coach") return "Coach assigned to Campus Lead team successfully.";
  return "Coach assigned successfully.";
}

export function PeopleDetailActions({ detail, context, hideEdit = false, onlyEdit = false, compact = false, allowedActions }: { detail: PeopleDetail; context: PeopleDetailActionContext; hideEdit?: boolean; onlyEdit?: boolean; compact?: boolean; allowedActions?: PeopleDetailAction[] }) {
  const [openAction, setOpenAction] = useState<PeopleDetailAction | null>(null);
  const { requestDiscard } = useUnsavedChanges(false);
  const actions = filterPeopleDetailActions(availablePeopleDetailActions(detail, context).filter((action) => !(hideEdit && action === "edit") && !(onlyEdit && action !== "edit")), allowedActions);
  const campusLeadCoachUnavailable = detail.kind === "group" && detail.type === "campus_leads" && campusLeadCoachAssignmentUnavailable(context.campusLeadCoachTeams);
  const counselingTeamsUnavailableForCouple = detail.kind === "group" && detail.type === "couples" && context.coupleAssignmentReady && counselingTeamsUnavailable(context.eligibleCounselingTeams);
  const submit = openAction === "edit" ? updatePeopleDetail : openAction === "assign-team" || openAction === "reassign-team" ? context.mode === "campus_lead" ? assignCoupleAsCampusLead : assignCoupleTeam : openAction === "assign-campus-lead-coach" ? assignCoachToCampusLead : openAction === "assign-counselor" ? assignCounselorToCoach : openAction?.includes("coach") ? assignCoach : assignCounselor;
  return <><div className={`flex flex-wrap gap-2 ${compact ? "w-full" : ""}`}>{actions.map((action) => <ActionButton key={action} action={action} compact={compact} disabled={action === "assign-campus-lead-coach" && campusLeadCoachUnavailable || (action === "assign-team" || action === "reassign-team") && counselingTeamsUnavailableForCouple} onClick={() => setOpenAction(action)} />)}</div>{campusLeadCoachUnavailable && actions.includes("assign-campus-lead-coach") ? <p className={relationshipActionMessageClass}>{campusLeadCoachEmptyMessage(detail.campus)}</p> : null}{counselingTeamsUnavailableForCouple && actions.some((action) => action === "assign-team" || action === "reassign-team") ? <p className={relationshipActionMessageClass}>{counselingTeamsEmptyMessage()}</p> : null}<Sheet open={openAction !== null} onOpenChange={(open) => { if (open) setOpenAction(openAction); else requestDiscard(() => setOpenAction(null)); }}><SheetContent side="right" className="overflow-y-auto p-0"><SheetHeader className="border-b border-border px-6 py-5"><SheetTitle>{openAction ? actionLabel(openAction) : "People action"}</SheetTitle><SheetDescription>{openAction === "edit" ? "Update the safe fields available for this record." : context.mode === "campus_lead" ? "Choose an eligible person or team for this care-team relationship." : "Choose an eligible team for this assignment."}</SheetDescription></SheetHeader><div className="p-6">{openAction === "edit" ? <EditForm detail={detail} context={context} submit={submit} successMessage={peopleActionSuccessMessage(openAction, detail)} onSuccess={() => setOpenAction(null)} /> : openAction ? <AssignmentForm detail={detail} action={openAction} context={context} submit={submit} successMessage={peopleActionSuccessMessage(openAction, detail)} onSuccess={() => setOpenAction(null)} /> : null}</div></SheetContent></Sheet></>;
}
