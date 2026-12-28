"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { showErrorToast, showSuccessToast } from "@/lib/toast";

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DatePicker } from "@/components/ui/date-picker";
import { TimeInput } from "@/components/ui/time-input";
import { homeworkProgressLabel, participantHomeworkIsComplete } from "@/features/homework/presentation";
import { useFormUnsavedChanges } from "@/components/unsaved-changes-provider";
import { MeetingNotificationResendMenuItems, resendableMeetingNotificationPartners, type MeetingNotificationDelivery, type MeetingNotificationPartner } from "./meeting-notification-status";

import { cancelScheduledMeeting, closeCounselingCaseIncomplete, completeCounselingProgram, completeInitialMeeting, completeSessionScheduleNext, rescheduleSessionMeeting, scheduleFollowupMeeting, scheduleInitialMeeting } from "./actions";
import { COUNSELING_TIME_ZONE } from "./meeting-date-time";
import { meetingTimeDefaults, minimumMeetingDate as getMinimumMeetingDate, validateMeetingSchedule, type MeetingPeriod } from "./scheduling-validation";
import { hasAutomaticallyIncludedSessionResources, recommendedSessionContentIds, selectableSessionMaterialPages, sessionContentListNeedsScroll, toggleSessionContentId } from "./session-content-selection";
import type { CounselingSessionCard } from "./queries";

type Mode = "schedule-initial" | "reschedule-initial" | "complete-initial" | "complete-session" | "complete-program" | "close-case" | "schedule-followup" | "reschedule-meeting";
type LifecycleCard = Pick<CounselingSessionCard, "caseId" | "coupleName" | "state" | "publishedSessions" | "homework"> & { isAdmin: boolean };
type AssessmentPrerequisites = { id: string; title: string; partners: { profileId: string; name: string; gender: "male" | "female" | null; status: "not_assigned" | "not_started" | "in_progress" | "completed" }[] }[] | null;

const title: Record<Mode, string> = {
  "schedule-initial": "Schedule Initial Meeting",
  "reschedule-initial": "Reschedule Initial Meeting",
  "complete-initial": "Complete Initial Meeting & Schedule First Session",
  "complete-session": "Complete Session & Schedule Next",
  "complete-program": "Complete Program",
  "close-case": "Close Counseling Case",
  "schedule-followup": "Schedule Follow-up Meeting",
  "reschedule-meeting": "Reschedule Meeting",
};

function lifecycleTitle(mode: Mode, cancelled = false) {
  if (cancelled && mode === "reschedule-initial") return "Schedule Initial Meeting";
  if (cancelled && mode === "reschedule-meeting") return "Schedule Meeting";
  return title[mode];
}

function successMessage(mode: Mode, cancelled = false) {
  return mode === "schedule-initial" ? "Initial meeting scheduled successfully."
    : mode === "reschedule-initial" && cancelled ? "Initial meeting scheduled successfully."
    : mode === "reschedule-meeting" && cancelled ? "Meeting scheduled successfully."
    : mode === "reschedule-initial" || mode === "reschedule-meeting" ? "Meeting rescheduled successfully."
    : mode === "complete-initial" ? "Initial meeting completed and first Session scheduled successfully."
    : mode === "complete-session" ? "Session completed and next Session scheduled."
    : mode === "complete-program" ? "Counseling program completed successfully."
    : mode === "close-case" ? "Counseling case closed."
    : "Follow-up meeting scheduled successfully.";
}

function inlineDomainError(error: string) {
  if (error.includes("Both partners must submit the required initial Assessment before advancing") || error.includes("Both partners must submit the required initial Assessment before completing the program")) return "Both partners must submit their required initial Assessments before this Session can advance. Admin Homework override cannot bypass this requirement.";
  if (error.includes("Both partners must submit Homework")) return "Both partners must submit Homework. Admin or Super Admin may type OVERRIDE to continue.";
  if (error.includes("OVERRIDE is only accepted")) return "OVERRIDE is only accepted when required Homework is incomplete.";
  if (error.includes("Required Homework progress") || error.includes("Current Session Homework is unavailable")) return "Homework status is unavailable. Refresh the case and try again.";
  if (error.includes("Select a published Session")) return "Choose a published next Session.";
  if (error.includes("Select at least one Session Material Page or ensure an eligible Session Resource is available")) return "Select at least one Session Material Page or ensure this Session has an eligible Resource.";
  if (error.includes("Duplicate Session Page selection") || error.includes("Selected Session Page is unavailable")) return "The selected Session Pages changed. Review the selection and try again.";
  if (error.includes("Select a reason for closing") || error.includes("Select a valid counseling case closure reason")) return "Select a valid reason for closing this counseling case.";
  if (error.includes("Add notes when the closure reason is Other")) return "Add notes when the closure reason is Other.";
  if (error.includes("after the previous meeting")) return "Choose a Meeting date after the previous Meeting.";
  if (error.includes("valid meeting time") || error.includes("Meeting date") || error.includes("Meeting time")) return "Choose a valid future Meeting date and time.";
  if (error.includes("Schedule the Initial Meeting first")) return "Schedule the Initial Meeting before activating the first Session.";
  if (error.includes("already complete") || error.includes("already active") || error.includes("no longer active") || error.includes("closed or unavailable")) return "This counseling step is no longer available. Refresh the case and try again.";
  return null;
}

function failureMessage(mode: Mode) {
  return mode === "complete-session" || mode === "complete-initial" ? "Unable to complete Session. Please try again."
    : mode === "complete-program" ? "Unable to complete the counseling program. Please try again."
    : mode === "close-case" ? "Unable to close counseling case. Please try again."
    : mode === "reschedule-initial" || mode === "reschedule-meeting" ? "Unable to reschedule Meeting. Please try again."
    : mode === "schedule-followup" ? "Unable to schedule follow-up Meeting. Please try again."
    : "Unable to schedule Meeting. Please try again.";
}

function localMeetingValue(value: string | undefined, part: "date" | "time") {
  if (!value) return "";
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: COUNSELING_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return part === "date" ? `${get("year")}-${get("month")}-${get("day")}` : `${get("hour")}:${get("minute")}`;
}

function previousMeetingStartForMode(mode: Mode, card: LifecycleCard) {
  if (mode === "complete-initial" || mode === "complete-session" || mode === "schedule-followup") return card.state.meeting?.startsAt ?? null;
  if (mode === "reschedule-meeting") return card.state.previousMeeting?.startsAt ?? null;
  return null;
}

function AssessmentPrerequisiteNotice({ unavailable, assessments }: { unavailable: boolean; assessments: NonNullable<AssessmentPrerequisites> }) {
  return <div role="status" aria-label="Assessment prerequisite status" className="grid gap-2 rounded-md bg-amber-50 px-3 py-2">
    <p className="text-sm font-semibold text-amber-900">{unavailable ? "Assessment status is unavailable." : "Required Assessments must be completed first."}</p>
    {unavailable ? <p className="text-sm text-amber-900">Refresh the case to check Assessment status. Session completion and Admin Homework override are unavailable until the status can be verified.</p> : <>
      <p className="text-sm text-amber-900">Both partners must submit their required initial Assessments before this Session can advance. Admin Homework override cannot bypass this requirement.</p>
      {assessments.map((assessment) => <div key={assessment.id} className="grid gap-1.5"><p className="text-sm font-medium text-amber-900">{assessment.title}</p>{assessment.partners.map((partner) => <div key={partner.profileId} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 break-words text-amber-900">{partner.name}</span><Badge className={partner.status === "completed" ? "bg-success-soft text-success-strong" : "bg-surface-muted text-text-muted"}>{partner.status === "completed" ? "Submitted" : partner.status === "in_progress" ? "In Progress" : partner.status === "not_started" ? "Not Started" : "Not Assigned"}</Badge></div>)}</div>)}
    </>}
  </div>;
}

export function SessionLifecycleControls({ card, partners = [], deliveries = [], assessmentPrerequisites = null, heading = "Next Step" }: { card: LifecycleCard; partners?: MeetingNotificationPartner[]; deliveries?: MeetingNotificationDelivery[]; assessmentPrerequisites?: AssessmentPrerequisites; heading?: string }) {
  const lifecycleFormRef = useRef<HTMLFormElement>(null);
  const initialSessionId = card.state.nextSession?.id ?? card.publishedSessions[0]?.id ?? "";
  const initialSession = card.publishedSessions.find((session) => session.id === initialSessionId);
  const [mode, setMode] = useState<Mode | null>(null);
  const [sessionId, setSessionId] = useState(initialSessionId);
  const [selectedMaterialBlockIds, setSelectedMaterialBlockIds] = useState(() => recommendedSessionContentIds(initialSession?.content ?? []));
  const [meetingDate, setMeetingDate] = useState("");
  const [minimumMeetingDate, setMinimumMeetingDate] = useState("");
  const [meetingTime, setMeetingTime] = useState("");
  const [meetingPeriod, setMeetingPeriod] = useState<MeetingPeriod>("");
  const [dateTouched, setDateTouched] = useState(false);
  const [timeTouched, setTimeTouched] = useState(false);
  const [previousMeetingStartsAt, setPreviousMeetingStartsAt] = useState<string | null>(null);
  const [overrideConfirmation, setOverrideConfirmation] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [closureReason, setClosureReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cancelConfirmation, setCancelConfirmation] = useState(false);
  const [pending, startTransition] = useTransition();
  const meeting = card.state.meeting;
  const open = mode;
  const { dirty, requestDiscard } = useFormUnsavedChanges(lifecycleFormRef, `session-lifecycle:${card.caseId}`, Boolean(open));
  const isInitial = card.state.kind === "initial";
  const isAuthored = card.state.kind === "session";
  const isFinalSession = Boolean(card.state.caseSession?.isFinal);
  const nextSessionUnavailable = open === "complete-session" && card.publishedSessions.length === 0;
  const requiresContentSelection = open === "complete-initial" || open === "complete-session";
  const selectedSession = card.publishedSessions.find((session) => session.id === sessionId) ?? null;
  const selectedSessionContent = selectedSession?.content ?? [];
  const selectableSessionPages = selectableSessionMaterialPages(selectedSessionContent);
  const hasAutoIncludedResources = hasAutomaticallyIncludedSessionResources(selectedSessionContent);
  const hasAssignableSessionContent = selectedMaterialBlockIds.length > 0 || hasAutoIncludedResources;
  const homeworkRequired = Boolean(card.state.caseSession?.homeworkAssignmentRevisionId);
  const homeworkComplete = !homeworkRequired || card.homework?.complete === true;
  const homeworkBlocked = !homeworkComplete;
  const hasAssessmentGate = Boolean(card.state.caseSession);
  const assessmentDataUnavailable = hasAssessmentGate && assessmentPrerequisites === null;
  const incompleteAssessments = assessmentPrerequisites ?? [];
  const assessmentBlocked = assessmentDataUnavailable || incompleteAssessments.length > 0;
  const overrideValid = card.isAdmin && !assessmentBlocked && overrideConfirmation === "OVERRIDE";
  const scheduleValidation = open && open !== "complete-program" && open !== "close-case"
    ? validateMeetingSchedule(meetingDate, meetingTime, meetingPeriod, new Date(), previousMeetingStartsAt)
    : null;
  const dateError = dateTouched ? scheduleValidation?.dateError ?? null : null;
  const timeError = timeTouched ? scheduleValidation?.timeError ?? null : null;
  const primaryMode: Mode | null = meeting?.cancelledAt
    ? isInitial ? "reschedule-initial" : "reschedule-meeting"
    : isInitial ? meeting ? "complete-initial" : "schedule-initial"
    : isAuthored ? isFinalSession ? "complete-program" : "complete-session" : null;
  const primaryLabel = meeting?.cancelledAt
    ? isInitial ? "Schedule Initial Meeting" : "Schedule Meeting"
    : isInitial ? meeting ? "Schedule Next Session" : "Schedule Initial Meeting"
    : isAuthored ? isFinalSession ? "Complete Program" : "Schedule Next Session" : null;
  const primaryDescription = meeting?.cancelledAt
    ? "This meeting was cancelled. Schedule a meeting to continue the counseling workflow."
    : isInitial
    ? meeting ? "Complete the initial meeting and schedule the couple’s first counseling session." : "Schedule the initial meeting before the couple’s first counseling session."
    : isAuthored && isFinalSession ? "Finish the counseling journey after the final Session."
    : isAuthored ? "Complete the current Session and schedule the couple’s next Session." : "No further action is available for this counseling case.";
  const hasResendableNotification = Boolean(meeting && resendableMeetingNotificationPartners(partners, deliveries, Boolean(meeting.cancelledAt)).length);
  const hasSecondaryActions = Boolean(meeting || isAuthored) && card.state.kind !== "completed" && card.state.kind !== "closed";

  const close = () => {
    setMode(null);
    setError(null);
    setOverrideConfirmation("");
    setOverrideOpen(false);
    setClosureReason("");
    setMeetingDate("");
    setMeetingTime("");
    setMeetingPeriod("");
    setDateTouched(false);
    setTimeTouched(false);
    setPreviousMeetingStartsAt(null);
  };

  const openMode = (nextMode: Mode) => {
    setMode(nextMode);
    const previousStartAt = previousMeetingStartForMode(nextMode, card);
    setPreviousMeetingStartsAt(previousStartAt);
    setMinimumMeetingDate(getMinimumMeetingDate(new Date(), previousStartAt));
    setError(null);
    setMeetingDate(nextMode.startsWith("reschedule") ? localMeetingValue(meeting?.startsAt, "date") : "");
    const timeDefaults = meetingTimeDefaults(nextMode.startsWith("reschedule") ? "reschedule" : "new", nextMode.startsWith("reschedule") ? localMeetingValue(meeting?.startsAt, "time") : null);
    setMeetingTime(timeDefaults.time);
    setMeetingPeriod(timeDefaults.period);
    setDateTouched(false);
    setTimeTouched(false);
    if (nextMode === "complete-initial" || nextMode === "complete-session") {
      const nextSessionId = card.state.nextSession?.id ?? card.publishedSessions[0]?.id ?? "";
      const nextSession = card.publishedSessions.find((session) => session.id === nextSessionId);
      setSessionId(nextSessionId);
      setSelectedMaterialBlockIds(recommendedSessionContentIds(nextSession?.content ?? []));
    }
  };

  const selectSession = (nextSessionId: string) => {
    const nextSession = card.publishedSessions.find((session) => session.id === nextSessionId);
    setSessionId(nextSessionId);
    setSelectedMaterialBlockIds(recommendedSessionContentIds(nextSession?.content ?? []));
    setError(null);
  };

  const confirmCancellation = () => {
    if (!meeting || meeting.cancelledAt) return;
    const formData = new FormData();
    formData.set("caseId", card.caseId);
    formData.set("meetingId", meeting.id);
    startTransition(async () => {
      const result = await cancelScheduledMeeting(formData);
      if (!result || "error" in result) {
        showErrorToast("Unable to cancel Meeting. Please try again.");
        return;
      }
      setCancelConfirmation(false);
      if (result.notifications.failed > 0) showErrorToast("The Meeting was cancelled, but a cancellation email could not be sent to one or more partners. Review delivery history.");
      else showSuccessToast("Meeting cancelled and partner notices initiated.");
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (nextSessionUnavailable) return;
    const formData = new FormData(event.currentTarget);
    setError(null);
    if (requiresContentSelection && !hasAssignableSessionContent) {
      setError("Select at least one Session Material Page or ensure this Session has an eligible Resource.");
      return;
    }
    if (open !== "complete-program" && open !== "close-case") {
      setDateTouched(true);
      setTimeTouched(true);
      const validation = validateMeetingSchedule(meetingDate, meetingTime, meetingPeriod, new Date(), previousMeetingStartsAt);
      if (validation.displayTime) setMeetingTime(validation.displayTime);
      if (validation.dateError || validation.timeError || !validation.time) {
        return;
      }
      formData.set("date", validation.date);
      formData.set("time", validation.time);
    }
    startTransition(async () => {
      const action = open === "complete-initial"
        ? completeInitialMeeting
        : open === "complete-session"
          ? completeSessionScheduleNext
        : open === "complete-program"
          ? completeCounselingProgram
        : open === "close-case"
          ? closeCounselingCaseIncomplete
        : open === "schedule-followup"
          ? scheduleFollowupMeeting
        : open === "reschedule-meeting"
          ? rescheduleSessionMeeting
          : scheduleInitialMeeting;
      const result = await action(formData);
      if (result?.error) {
        const domainError = inlineDomainError(result.error);
        if (domainError) setError(domainError);
        else showErrorToast(failureMessage(open!));
      } else {
        showSuccessToast(successMessage(open!, Boolean(meeting?.cancelledAt)));
        close();
      }
    });
  };

  return <>
    <Card className="p-5" aria-label={heading}>
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{heading}</p>
      {primaryLabel && primaryMode ? <>
        <p className="mt-2 text-sm text-text-muted">{primaryDescription}</p>
        <div className="mt-4 flex w-full">
          <button type="button" onClick={() => openMode(primaryMode)} className={`min-h-11 min-w-0 flex-1 whitespace-nowrap ${hasSecondaryActions ? "rounded-l-md text-left" : "rounded-md text-center inline-flex items-center justify-center"} bg-brand-primary px-3 text-sm font-bold text-white hover:bg-brand-primary/90 focus-visible:brightness-90 cursor-pointer disabled:cursor-not-allowed`}>{primaryLabel}</button>
          {hasSecondaryActions ? <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" aria-label="More counseling actions" className="grid min-h-11 w-11 shrink-0 place-items-center rounded-r-md border-l border-white/25 bg-brand-primary text-white hover:bg-brand-primary/90 focus-visible:brightness-90 cursor-pointer disabled:cursor-not-allowed"><ChevronDown className="size-4" aria-hidden="true" /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[min(20rem,calc(100vw-2rem))]">
              {meeting ? <DropdownMenuItem onSelect={() => openMode(card.state.kind === "initial" ? "reschedule-initial" : "reschedule-meeting")} className="h-auto items-start whitespace-normal py-2"><span className="grid gap-0.5"><span>{meeting.cancelledAt ? "Schedule Meeting" : "Reschedule Meeting"}</span><span className="text-xs font-normal text-text-muted">{meeting.cancelledAt ? "This meeting was cancelled. Schedule a meeting to continue the counseling workflow." : "Change the date or time of the upcoming meeting."}</span></span></DropdownMenuItem> : null}
              {meeting && !meeting.cancelledAt ? <DropdownMenuItem onSelect={() => setCancelConfirmation(true)} variant="destructive" className="h-auto items-start whitespace-normal py-2"><span className="grid gap-0.5"><span>Cancel Meeting</span><span className="text-xs font-normal">Cancel the scheduled meeting and notify both partners.</span></span></DropdownMenuItem> : null}
              {isAuthored ? <DropdownMenuItem onSelect={() => openMode("schedule-followup")} className="h-auto items-start whitespace-normal py-2"><span className="grid gap-0.5"><span>Schedule Follow-up Meeting</span><span className="text-xs font-normal text-text-muted">Continue the current Session with another meeting.</span></span></DropdownMenuItem> : null}
              {(meeting || isAuthored) && hasResendableNotification ? <DropdownMenuSeparator /> : null}
              {meeting ? <MeetingNotificationResendMenuItems caseId={card.caseId} meetingId={meeting.id} partners={partners} deliveries={deliveries} cancelled={Boolean(meeting.cancelledAt)} /> : null}
              {isAuthored ? <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => openMode("close-case")} variant="destructive" className="h-auto items-start whitespace-normal py-2"><span className="grid gap-0.5"><span>Close Counseling Case</span><span className="text-xs font-normal text-danger-strong">End counseling before the program is completed.</span></span></DropdownMenuItem></> : null}
            </DropdownMenuContent>
          </DropdownMenu> : null}
        </div>
      </> : <p className="mt-2 text-sm text-text-muted">{primaryDescription}</p>}
    </Card>
    <Sheet open={Boolean(open)} onOpenChange={(nextOpen) => { if (!nextOpen) requestDiscard(close, dirty); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{open ? lifecycleTitle(open, Boolean(meeting?.cancelledAt)) : "Meeting"}</SheetTitle>
          {open && open !== "complete-program" && open !== "close-case" ? <SheetDescription>Schedule a one-hour, in-person meeting.</SheetDescription> : null}
        </SheetHeader>
        {open ? <form ref={lifecycleFormRef} noValidate className="grid gap-4 px-6 pb-6" onSubmit={submit}>
          <input type="hidden" name="caseId" value={card.caseId} />
          {open === "reschedule-meeting" && meeting ? <input type="hidden" name="meetingId" value={meeting.id} /> : null}
          {open === "complete-session" && card.state.caseSession ? <input type="hidden" name="caseSessionId" value={card.state.caseSession.id} /> : null}
          {(open === "complete-program" || open === "close-case") && card.state.caseSession ? <input type="hidden" name="caseSessionId" value={card.state.caseSession.id} /> : null}
          {open === "schedule-followup" && card.state.caseSession ? <input type="hidden" name="caseSessionId" value={card.state.caseSession.id} /> : null}
          {open === "complete-session" && nextSessionUnavailable ? <div role="status" className="grid gap-1 rounded-md bg-amber-50 px-3 py-2"><p className="text-sm font-semibold text-amber-900">Next Session</p><p className="text-sm text-amber-900">No eligible published next Session is currently available.</p><p className="text-sm text-amber-900">Publish another Session before this Session can be completed.</p></div> : null}
          {(open === "complete-initial" || open === "complete-session" && !nextSessionUnavailable) ? <>
            <div className="grid gap-1.5"><label htmlFor="next-session" className="text-sm font-medium">Next Session</label><input type="hidden" name="sessionId" value={sessionId} /><Select required value={sessionId} onValueChange={selectSession}><SelectTrigger id="next-session" className="w-full"><SelectValue placeholder="Choose a published Session" /></SelectTrigger><SelectContent>{card.publishedSessions.map((session) => <SelectItem key={session.id} value={session.id}>Session {session.number}: {session.title}</SelectItem>)}</SelectContent></Select></div>
            {selectedSession ? <section aria-labelledby="assign-session-content" className="grid gap-3 rounded-md border border-border p-3">
              <div className="flex items-start justify-between gap-3">
                <div><p id="assign-session-content" className="text-sm font-semibold text-text-primary">Assign Session Content</p><p className="mt-0.5 text-xs text-text-muted">{selectedMaterialBlockIds.length} Pages selected</p></div>
                <button type="button" onClick={() => { setSelectedMaterialBlockIds(recommendedSessionContentIds(selectedSessionContent)); setError(null); }} className="min-h-9 shrink-0 rounded-md px-2 text-sm font-semibold text-brand-primary hover:bg-surface-muted focus-visible:bg-sidebar-accent">Restore Defaults</button>
              </div>
              <p className="text-xs text-text-muted">Page defaults reflect saved published settings. Session Resources are included automatically.</p>
              {selectableSessionPages.length ? <div role="group" aria-label="Session Material Page options" tabIndex={sessionContentListNeedsScroll(selectableSessionPages.length) ? 0 : undefined} className={sessionContentListNeedsScroll(selectableSessionPages.length) ? "grid max-h-[14.5rem] gap-2 overflow-y-auto overscroll-contain pr-1 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-primary" : "grid gap-2"}>{selectableSessionPages.map((item) => {
                const checked = selectedMaterialBlockIds.includes(item.id);
                return <label key={item.id} htmlFor={`session-content-${item.id}`} className="flex h-[3.25rem] cursor-pointer items-start gap-3 rounded-md bg-surface-muted px-3 py-2">
                  <Checkbox id={`session-content-${item.id}`} checked={checked} onCheckedChange={(nextChecked) => { setSelectedMaterialBlockIds((current) => toggleSessionContentId(current, item.id, nextChecked === true)); setError(null); }} className="mt-0.5" />
                  <span className="min-w-0"><span className="block text-xs font-semibold uppercase tracking-wide text-brand-secondary">Page</span><span className="block truncate text-sm font-medium text-text-primary">{item.label}</span></span>
                </label>;
              })}</div> : <p className="text-sm text-text-muted">{hasAutoIncludedResources ? "This published Session has no selectable Pages; its eligible Session Resources will be included automatically." : "This published Session has no available Pages or Resources."}</p>}
              {selectedMaterialBlockIds.map((id) => <input key={id} type="hidden" name="materialBlockId" value={id} />)}
              {selectedMaterialBlockIds.length === 0 && !hasAutoIncludedResources ? <p role="alert" className="text-sm text-danger-strong">Select at least one Session Material Page or ensure this Session has an eligible Resource.</p> : null}
            </section> : null}
          </> : null}
          {open === "complete-session" || open === "complete-program" ? <section aria-label="Homework status" className="grid gap-2">
            {assessmentBlocked ? <AssessmentPrerequisiteNotice unavailable={assessmentDataUnavailable} assessments={incompleteAssessments} /> : null}
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">Homework status</p>
            {!homeworkRequired ? <p className="text-sm text-text-muted">No Homework is required for this Session.</p> : card.homework ? <>
              {homeworkBlocked ? <div role="status" className="rounded-md bg-amber-50 px-3 py-2"><p className="text-sm font-semibold text-amber-900">Homework must be completed first</p><p className="mt-0.5 text-sm text-amber-900">Both partners need to submit their required Homework before you can complete this Session.</p></div> : null}
              {card.homework.partners.map((partner) => {
                const firstName = partners.find((item) => item.id === partner.profileId)?.firstName?.trim() || partner.name.split(/\s+/)[0] || partner.name;
                const submitted = participantHomeworkIsComplete(partner.status);
                return <div key={partner.profileId} className="flex justify-between gap-3 text-sm"><span>{firstName}</span><span className={submitted ? "font-medium text-success-strong" : "font-medium text-amber-800"}>{submitted ? "Submitted" : homeworkProgressLabel(partner.status)}</span></div>;
              })}
            </> : <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Homework status is unavailable, so this Session cannot be completed yet.</p>}
            {homeworkBlocked && card.isAdmin && !assessmentBlocked ? <Collapsible open={overrideOpen} onOpenChange={(expanded) => { setOverrideOpen(expanded); if (!expanded) setOverrideConfirmation(""); }} className="mt-1">
              <CollapsibleTrigger type="button" className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md bg-surface-muted px-3 py-2 text-left transition-colors hover:bg-sidebar-accent focus-visible:bg-surface-muted focus-visible:text-text-primary data-[state=open]:bg-sidebar-accent">
                <span className="grid gap-0.5"><span className="text-sm font-semibold text-text-primary">Admin override</span><span className="text-xs font-normal text-text-muted">Continue without completed Homework.</span></span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-muted transition-transform data-[state=open]:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-1 grid gap-2 rounded-md bg-surface-muted p-3">
                <p className="text-sm text-text-muted">Continue without completed Homework. Outstanding Homework will remain incomplete.</p>
                <label htmlFor="override-confirmation" className="text-sm font-medium">Type OVERRIDE to continue</label>
                <input id="override-confirmation" name="overrideConfirmation" value={overrideConfirmation} onChange={(event) => setOverrideConfirmation(event.target.value)} autoComplete="off" className="min-h-11 rounded-md border border-border bg-white px-3" />
              </CollapsibleContent>
            </Collapsible> : null}
          </section> : null}
          {open !== "complete-program" && open !== "close-case" && !nextSessionUnavailable && (open !== "complete-session" || homeworkComplete || overrideValid) ? <>
            <input type="hidden" name="date" value={meetingDate} />
            <DatePicker label="Meeting date" value={meetingDate} required minDate={minimumMeetingDate} error={dateError} onBlur={() => setDateTouched(true)} onChange={(value) => { setMeetingDate(value); setError(null); }} />
            <TimeInput
              label="Meeting time (required)"
              name="time"
              value={meetingTime}
              period={meetingPeriod}
              error={timeError}
              onChange={(value) => { setMeetingTime(value); setTimeTouched(/^\d{1,2}:\d{2}$/.test(value)); setError(null); }}
              onPeriodChange={(period) => { setMeetingPeriod(period); setTimeTouched(true); setError(null); }}
              onBlur={() => setTimeTouched(true)}
            />
          </> : null}
          {open === "close-case" ? <section className="grid gap-3 rounded-md border border-danger-strong/30 bg-danger-soft/40 p-3"><p className="text-sm font-semibold text-danger-strong">This ends counseling without normal program completion. Session history, meetings, materials, and Homework responses will be preserved.</p><div className="grid gap-1.5"><label htmlFor="closure-reason" className="text-sm font-medium">Reason{card.isAdmin ? " (optional for Admin)" : ""}</label><input type="hidden" name="closureReason" value={closureReason} /><Select value={closureReason} onValueChange={setClosureReason}><SelectTrigger id="closure-reason" className="w-full"><SelectValue placeholder="Select a reason" /></SelectTrigger><SelectContent>{["Couple withdrew", "Unable to contact couple", "Couple relocated", "Referred elsewhere", "Counseling relationship ended", "Other"].map((reason) => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}</SelectContent></Select></div>{closureReason === "Other" ? <label className="grid gap-1.5 text-sm font-medium">Notes<textarea required name="closureNotes" rows={3} className="rounded-md border border-border bg-white px-3 py-2" /></label> : <input type="hidden" name="closureNotes" value="" />}</section> : null}
          {open === "complete-initial" && !card.publishedSessions.length ? <p role="alert" className="text-sm text-danger-strong">A published Session with Material and Homework is required.</p> : null}
          {error && error !== "Meeting date is required." ? <p role="alert" className="text-sm text-danger-strong">{error}</p> : null}
          {!nextSessionUnavailable ? <button disabled={pending || Boolean(scheduleValidation && (scheduleValidation.dateError || scheduleValidation.timeError || !scheduleValidation.time)) || ((open === "complete-initial" || open === "complete-session") && (!sessionId || !hasAssignableSessionContent)) || ((open === "complete-session" || open === "complete-program") && (assessmentBlocked || homeworkBlocked && (!card.isAdmin || !overrideValid))) || (open === "close-case" && !closureReason && !card.isAdmin)} className="min-h-11 rounded-md bg-brand-primary px-4 text-sm font-bold text-white disabled:opacity-60">{pending ? "Saving…" : lifecycleTitle(open, Boolean(meeting?.cancelledAt))}</button> : null}
        </form> : null}
      </SheetContent>
    </Sheet>
    <AlertDialog open={cancelConfirmation} onOpenChange={(open) => { if (!pending) setCancelConfirmation(open); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this Meeting?</AlertDialogTitle>
          <AlertDialogDescription>This will cancel the scheduled Meeting for {card.coupleName}. Both partners will receive a cancellation email with the original date and time. No email is sent unless cancellation succeeds.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep Meeting</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); confirmCancellation(); }}>{pending ? "Cancelling…" : "Cancel Meeting"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
