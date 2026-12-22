"use client";

import { PageContainer } from "@/components/layout/page-container";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { RadioGroup } from "radix-ui";
import { ArrowLeft, ArrowRight, Check, ClipboardCheck, RotateCcw } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { useUnsavedChanges } from "@/components/unsaved-changes-provider";
import { AssessmentSummary, assessmentViewResultsClassName } from "./assessment-summary";
import { assessmentCanSubmit, assessmentResumeIndex, assessmentResultsAreAvailable, assessmentResultsInDisplayOrder, coupleAssessmentNavigationReducer, nextAssessmentQuestionIndex, previousAssessmentQuestionIndex, type CoupleAssessmentHistoryItem, type CoupleAssessmentResult, type CoupleAssessmentStatus } from "./couple-model";
import type { CoupleAssessmentData, CoupleAssessmentSummary } from "./couple-queries";
import { saveCoupleAssessmentResponse, startCoupleAssessment, submitCoupleAssessment } from "./couple-actions";
import { getAssessmentHref, getAssessmentReturnHref, type AssessmentReturnContext } from "./navigation";

const statusLabels: Record<CoupleAssessmentStatus, string> = { not_started: "Not Started", in_progress: "In Progress", completed: "Completed", unavailable: "Unavailable" };

function actionClass(primary = false) {
  return `inline-flex min-h-10 w-fit items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition focus-visible:bg-brand-primary/90 disabled:cursor-not-allowed disabled:opacity-60 ${primary ? "bg-brand-primary text-white hover:bg-brand-primary/90" : "border border-border bg-surface text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted"}`;
}

export function AssessmentList({ assessments, returnContext = "assessments", readOnly = false, unavailable = false }: { assessments: CoupleAssessmentSummary[]; returnContext?: AssessmentReturnContext; readOnly?: boolean; unavailable?: boolean }) {
  return <section aria-label="Assigned assessments" className="space-y-4">
    {assessments.length ? <div className="grid gap-4 sm:grid-cols-2">{assessments.map((assessment) => <AssessmentSummaryCard key={assessment.assignmentId} assessment={assessment} returnContext={returnContext} readOnly={readOnly} />)}</div>
      : <Card className="p-5"><p className="font-semibold text-text-primary">{unavailable ? "Assessments temporarily unavailable" : "No Assessments assigned"}</p><p className="mt-1 text-sm text-text-muted">{unavailable ? "Assessment details could not be loaded for this read-only view. Please try again later." : "Your Counselor will let you know when an Assessment is ready."}</p></Card>}
  </section>;
}

function AssessmentSummaryCard({ assessment, returnContext, readOnly }: { assessment: CoupleAssessmentSummary; returnContext: AssessmentReturnContext; readOnly: boolean }) {
  const assessmentHref = getAssessmentHref(assessment.assignmentId, returnContext);
  return <Card className="flex h-full flex-col p-5"><AssessmentSummary
    title={assessment.title}
    requirement={assessment.requiredForProgression ? "Required" : "Optional"}
    participants={[{ id: assessment.assignmentId, name: assessment.participantName, status: statusLabels[assessment.status], primaryResults: assessment.status === "completed" ? assessment.primaryResults : [] }]}
  >
    <p className="mt-2 text-sm text-text-muted">{assessment.description ?? assessment.sessionTitle}</p>
    {assessment.status === "unavailable" ? <p className="mt-4 text-sm text-text-muted">This Assessment is not available yet. Please contact your Counselor.</p>
      : assessment.status === "completed"
        ? <Link className={`${assessmentViewResultsClassName} mt-3`} href={assessmentHref}>View Results</Link>
        : <Link className={`${readOnly ? assessmentViewResultsClassName : actionClass(true)} mt-4`} href={assessmentHref}>{readOnly ? "View Assessment" : assessment.status === "in_progress" ? "Continue Assessment" : "Begin Assessment"}{readOnly ? null : <ArrowRight className="size-4" aria-hidden="true" />}</Link>}
  </AssessmentSummary></Card>;
}

function completionDate(value: string) {
  return new Date(value).toISOString().slice(0, 10);
}

export function AssessmentResults({
  results, name = "Your", submittedAt, history = [], className,
}: { results: CoupleAssessmentResult[]; name?: string; submittedAt?: string; history?: CoupleAssessmentHistoryItem[]; className?: string }) {
  const [selectedAttemptNumber, setSelectedAttemptNumber] = useState<number | null>(null);
  const selectedAttempt = history.find((attempt) => attempt.attemptNumber === selectedAttemptNumber)
    ?? (selectedAttemptNumber === null ? history[0] : undefined);
  const selectedResults = selectedAttempt?.results ?? results;
  const selectedDate = selectedAttempt?.submittedAt ?? submittedAt;
  const ordered = assessmentResultsInDisplayOrder(selectedResults);
  if (!ordered.length) return <Card className={`p-6 ${className ?? ""}`}><h2 className="font-heading text-xl font-bold text-text-primary">Results unavailable</h2><p className="mt-2 text-sm text-text-muted">Your results could not be loaded. Please try again later.</p></Card>;
  return <Card className={`p-5 sm:p-7 ${className ?? ""}`}><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Assessment results</p><h2 className="font-heading mt-2 text-2xl font-bold text-text-primary">{name} results</h2>{selectedDate ? <p className="mt-1 text-sm text-text-muted">Completed {completionDate(selectedDate)}{selectedAttempt ? ` · Attempt ${selectedAttempt.attemptNumber}` : ""}</p> : null}
    {history.length > 1 ? <div className="mt-5"><h3 className="text-sm font-semibold text-text-primary">Your completed attempts</h3><div className="mt-2 flex flex-wrap gap-2" aria-label="Assessment history">{history.map((attempt) => <button key={attempt.attemptNumber} type="button" aria-pressed={(selectedAttempt?.attemptNumber ?? history[0]?.attemptNumber) === attempt.attemptNumber} onClick={() => setSelectedAttemptNumber(attempt.attemptNumber)} className="min-h-10 rounded-md border border-border px-3 text-sm text-text-primary hover:bg-surface-muted aria-pressed:bg-surface-muted">Attempt {attempt.attemptNumber} · {completionDate(attempt.submittedAt)}</button>)}</div></div> : null}
    <ol className="mt-5 space-y-3">{ordered.map((result) => <li key={result.label} className={`flex items-center justify-between gap-3 rounded-md p-3 ${result.isPrimary ? "bg-brand-primary/10" : "bg-surface-muted"}`}><span className="font-medium text-text-primary">{result.label}{result.isPrimary ? <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-brand-secondary">Primary</span> : null}</span><span className="tabular-nums text-sm text-text-muted">{result.score} <span className="text-xs">/ 12</span></span></li>)}</ol>
  </Card>;
}

export function CoupleAssessmentExperience({ assessment, returnContext = "assessments", readOnly = false }: { assessment: CoupleAssessmentData; returnContext?: AssessmentReturnContext; readOnly?: boolean }) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const initialStartRequested = useRef(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState(assessment.attemptId);
  const [submittedResults, setSubmittedResults] = useState<CoupleAssessmentResult[] | null>(null);
  const [answers, setAnswers] = useState(assessment.answers);
  const [savedAnswers, setSavedAnswers] = useState(assessment.answers);
  const [navigation, dispatchNavigation] = useReducer(coupleAssessmentNavigationReducer, {
    questionIndex: assessmentResumeIndex(assessment.questions, assessment.answers),
    review: Boolean(assessment.attemptId && assessment.questions.length && assessment.questions.every((question) => assessment.answers[question.id])),
    openedFromReview: false,
  });
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const submitted = assessmentResultsAreAvailable(assessment.status, attemptId, submittedResults !== null);
  const questions = assessment.questions;
  const { questionIndex, review, openedFromReview } = navigation;
  const question = questions[questionIndex];

  const begin = useCallback(async (voluntaryRetake = false) => {
    if (readOnly || starting) return;
    setStarting(true); setStartError(null);
    let result: Awaited<ReturnType<typeof startCoupleAssessment>>;
    try { result = await startCoupleAssessment(assessment.assignmentId, voluntaryRetake); }
    catch { setStartError("This Assessment could not be started. Please try again."); setStarting(false); return; }
    setStarting(false);
    if (!result.success || !result.attemptId) { setStartError(result.error); return; }
    setAttemptId(result.attemptId);
    setAnswers(result.answers);
    setSavedAnswers(result.answers);
    dispatchNavigation({ type: "resume", questionIndex: assessmentResumeIndex(assessment.questions, result.answers) });
    if (voluntaryRetake) setSubmittedResults(null);
    router.refresh();
  }, [assessment.assignmentId, assessment.questions, readOnly, router, starting]);

  useEffect(() => {
    if (readOnly || assessment.status !== "not_started" || attemptId || initialStartRequested.current) return;
    initialStartRequested.current = true;
    void begin(false);
  }, [assessment.status, attemptId, begin, readOnly]);

  async function saveChoice(questionId: string, choiceId: string) {
    if (readOnly || !attemptId || saving || submitted) return;
    setAnswers((current) => ({ ...current, [questionId]: choiceId }));
    setSaving(true); setError(null);
    let result: Awaited<ReturnType<typeof saveCoupleAssessmentResponse>>;
    try { result = await saveCoupleAssessmentResponse({ attemptId, questionId, choiceId }); }
    catch { setError("Your answer could not be saved. It is still shown here; retry before continuing."); setSaving(false); return; }
    setSaving(false);
    if (!result.success) { setError("Your answer could not be saved. It is still shown here; retry before continuing."); return; }
    setSavedAnswers((current) => ({ ...current, [questionId]: choiceId }));
  }

  async function choose(questionId: string, choiceId: string) { await saveChoice(questionId, choiceId); }

  async function submit() {
    if (readOnly || submitLock.current || !attemptId || !assessmentCanSubmit(questions, savedAnswers, saving, submitting)) return;
    submitLock.current = true;
    setSubmitting(true); setError(null);
    let result: Awaited<ReturnType<typeof submitCoupleAssessment>>;
    try { result = await submitCoupleAssessment(attemptId); }
    catch { setError("The Assessment could not be submitted. Please try again."); submitLock.current = false; setSubmitting(false); return; }
    submitLock.current = false;
    setSubmitting(false);
    if (!result.success) { setError(result.error); return; }
    setAttemptId(null);
    setAnswers({});
    setSavedAnswers({});
    setSubmittedResults(result.results);
    router.refresh();
  }

  const currentAnswer = question ? answers[question.id] : undefined;
  const currentAnswerSaved = Boolean(question && currentAnswer && savedAnswers[question.id] === currentAnswer);
  useUnsavedChanges(Boolean(attemptId && question && currentAnswer && !currentAnswerSaved), `couple-assessment:${attemptId ?? "none"}`);
  const canReview = questions.length > 0 && questions.every((item) => Boolean(savedAnswers[item.id]));
  const progress = questions.length ? Math.round(((review ? questions.length : questionIndex + 1) / questions.length) * 100) : 0;
  if (assessment.status === "unavailable") return <AssessmentPageShell assessment={assessment} returnContext={returnContext}><Card className="p-5"><h2 className="font-heading text-xl font-bold text-text-primary">Assessment unavailable</h2><p className="mt-2 text-sm text-text-muted">This Assessment does not have published questions yet. Please contact your Counselor.</p></Card></AssessmentPageShell>;
  if (submitted) return <AssessmentPageShell assessment={assessment} returnContext={returnContext} eyebrow="ASSESSMENT">
    <div className={assessment.partnerResults ? "grid gap-5 md:grid-cols-2" : "space-y-5"}>
      <AssessmentResults className={assessment.partnerResults ? "h-full md:col-start-1 md:row-start-1" : undefined} name={assessment.profileName} results={submittedResults ?? assessment.results} history={assessment.history} />
      <div className={`flex flex-wrap gap-3 ${assessment.partnerResults ? "md:col-start-1 md:row-start-2" : ""}`}>
        {readOnly ? <p className="text-sm text-text-muted">Read-only impersonation mode</p> : <button type="button" onClick={() => begin(true)} disabled={starting} className={actionClass(true)}>{starting ? "Starting…" : assessment.activeRetakeId ? "Continue Retake" : "Retake Assessment"}<RotateCcw className="size-4" aria-hidden="true" /></button>}
        {startError ? <p role="alert" className="text-sm text-danger">{startError}</p> : null}
      </div>
      {assessment.partnerResults ? <AssessmentResults className="h-full md:col-start-2 md:row-start-1" name={assessment.partnerResults.name} results={assessment.partnerResults.results} submittedAt={assessment.partnerResults.submittedAt} /> : <p className="text-sm text-text-muted">Partner results are shared after both partners complete their initial Assessment.</p>}
    </div>
  </AssessmentPageShell>;
  if (!attemptId) return <AssessmentPageShell assessment={assessment} returnContext={returnContext}><Card className="p-5"><p className="text-sm text-text-muted">{readOnly ? "This Assessment has not been started. Impersonation is read-only." : startError ? "This Assessment is ready to open." : "Opening your Assessment…"}</p>{!readOnly && startError ? <><p role="alert" className="mt-2 text-sm text-danger">{startError}</p><button type="button" onClick={() => begin(false)} disabled={starting} className={`${actionClass(true)} mt-5`}>{starting ? "Opening…" : "Retry"}<ArrowRight className="size-4" aria-hidden="true" /></button></> : null}</Card></AssessmentPageShell>;
  if (readOnly) return <AssessmentPageShell assessment={assessment} returnContext={returnContext}>
    <Card className="p-5 sm:p-7">
      <h2 className="font-heading text-xl font-bold text-text-primary">Assessment responses</h2>
      <p className="mt-2 text-sm text-text-muted">This in-progress Assessment is shown read-only.</p>
      <ol className="mt-5 space-y-4">{questions.map((item, index) => {
        const selected = item.choices.find((choice) => choice.id === answers[item.id]);
        return <li key={item.id}><p className="font-semibold text-text-primary">{index + 1}. {item.prompt}</p><p className="mt-1 text-sm text-text-muted">{selected?.label ?? "No response saved"}</p></li>;
      })}</ol>
    </Card>
  </AssessmentPageShell>;
  return <AssessmentPageShell assessment={assessment} returnContext={returnContext}>
    <div className="mb-5"><div className="flex justify-between gap-3 text-sm"><span className="font-medium text-text-primary">{review ? "Review your answers" : `Question ${questionIndex + 1} of ${questions.length}`}</span><span className="text-text-muted">{progress}%</span></div><div role="progressbar" aria-label="Assessment progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted"><div className="h-full bg-brand-primary transition-[width]" style={{ width: `${progress}%` }} /></div></div>
    {review ? <Card className="p-5 sm:p-7"><h2 className="font-heading text-xl font-bold text-text-primary">Review &amp; Submit</h2><p className="mt-2 text-sm text-text-muted">Select any question number to review or change your answer.</p><div className="mt-5 grid grid-cols-5 gap-2 sm:grid-cols-10">{questions.map((item, index) => { const answered = Boolean(savedAnswers[item.id]); return <button key={item.id} type="button" onClick={() => { dispatchNavigation({ type: "open-review-question", questionIndex: index }); setError(null); }} aria-label={`Question ${index + 1}, ${answered ? "answered" : "not answered"}`} className="relative grid aspect-square min-h-10 place-items-center rounded-md border border-border bg-surface text-lg font-semibold text-text-primary hover:bg-surface-muted focus-visible:bg-surface-muted"><span>{index + 1}</span>{answered ? <Check className="absolute right-1 top-1 size-3 text-success-strong" aria-hidden="true" /> : null}</button>; })}</div><div className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={() => dispatchNavigation({ type: "open-review-question", questionIndex: questions.length - 1 })} className={actionClass()}><ArrowLeft className="size-4" aria-hidden="true" />Back</button><button type="button" onClick={submit} disabled={!assessmentCanSubmit(questions, savedAnswers, saving, submitting)} className={actionClass(true)}>{submitting ? "Submitting…" : "Submit Assessment"}<ClipboardCheck className="size-4" aria-hidden="true" /></button></div></Card> : question ? <Card className="p-5 sm:p-7"><h2 className="font-heading text-xl font-bold leading-relaxed text-text-primary">{question.prompt}</h2><RadioGroup.Root value={currentAnswer ?? ""} onValueChange={(value) => choose(question.id, value)} disabled={saving || submitting} aria-label={`Answer to question ${questionIndex + 1}`} className="mt-6 grid gap-3">{question.choices.map((choice, index) => { const selected = currentAnswer === choice.id; return <RadioGroup.Item key={choice.id} id={`assessment-choice-${choice.id}`} value={choice.id} aria-label={choice.label} className={`box-border flex min-h-16 w-full cursor-pointer items-center gap-4 rounded-md border px-4 py-4 text-left text-sm text-text-primary transition-colors hover:border-brand-primary/50 hover:bg-surface-muted focus-visible:border-brand-primary focus-visible:ring-2 focus-visible:ring-brand-primary/30 disabled:cursor-not-allowed disabled:opacity-60 ${selected ? "border-brand-primary bg-brand-primary/5" : "border-border"}`}><span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full border border-border bg-white"><RadioGroup.Indicator className="size-2.5 rounded-full bg-brand-primary" /></span><span className="flex min-h-8 flex-1 items-center">{choice.label}</span><span className="shrink-0 text-xs text-text-muted">{String.fromCharCode(65 + index)}</span></RadioGroup.Item>; })}</RadioGroup.Root><div aria-live="polite" className="mt-4 min-h-5 text-sm">{saving ? <span className="text-text-muted">Saving answer…</span> : currentAnswerSaved ? <span className="text-success-strong">Answer saved</span> : currentAnswer ? <span className="text-danger">Not saved yet</span> : null}</div>{currentAnswer && !currentAnswerSaved && !saving ? <button type="button" onClick={() => saveChoice(question.id, currentAnswer)} className="mt-2 min-h-10 text-sm font-semibold text-brand-secondary hover:text-brand-primary">Retry saving answer</button> : null}<div className="mt-4 flex flex-wrap justify-between gap-3"><div className="flex flex-wrap gap-3"><button type="button" onClick={() => dispatchNavigation({ type: "go-to-question", questionIndex: previousAssessmentQuestionIndex(questionIndex, questions.length) })} disabled={saving || Boolean(currentAnswer && !currentAnswerSaved) || questionIndex === 0} className={actionClass()}><ArrowLeft className="size-4" aria-hidden="true" />Back</button>{openedFromReview ? <button type="button" onClick={() => { dispatchNavigation({ type: "return-to-review" }); setError(null); }} disabled={saving || Boolean(currentAnswer && !currentAnswerSaved)} className={actionClass()}><ArrowLeft className="size-4" aria-hidden="true" />Back to Review</button> : null}</div>{questionIndex === questions.length - 1 ? <button type="button" onClick={() => dispatchNavigation({ type: "show-review" })} disabled={saving || !currentAnswerSaved || !canReview} className={actionClass(true)}>Review &amp; Submit<ArrowRight className="size-4" aria-hidden="true" /></button> : <button type="button" onClick={() => dispatchNavigation({ type: "go-to-question", questionIndex: nextAssessmentQuestionIndex(questionIndex, questions.length) })} disabled={saving || !currentAnswerSaved} className={actionClass(true)}>Next<ArrowRight className="size-4" aria-hidden="true" /></button>}</div></Card> : null}
    {error ? <p role="alert" className="mt-4 text-sm text-danger">{error}</p> : null}
  </AssessmentPageShell>;
}

function AssessmentPageShell({ assessment, returnContext, eyebrow = assessment.sessionTitle, children }: { assessment: CoupleAssessmentData; returnContext: AssessmentReturnContext; eyebrow?: string; children: React.ReactNode }) {
  const returnHref = getAssessmentReturnHref(returnContext);
  const returnLabel = returnContext === "workspace" ? "Couple Workspace" : "Assessments";
  return <PageContainer width="standard"><Breadcrumb className="mb-5"><BreadcrumbList><BreadcrumbItem><BreadcrumbLink href={returnHref}>{returnLabel}</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>{assessment.title}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb><header className="mb-5"><p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{eyebrow}</p><h1 className="font-heading mt-1 text-3xl font-bold text-text-primary">{assessment.title}</h1></header>{children}</PageContainer>;
}
