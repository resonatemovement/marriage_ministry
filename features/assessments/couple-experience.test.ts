import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./couple-actions", () => ({
  startCoupleAssessment: vi.fn(), saveCoupleAssessmentResponse: vi.fn(), submitCoupleAssessment: vi.fn(),
}));

import { AssessmentList, AssessmentResults, CoupleAssessmentExperience } from "./couple-experience";
import type { CoupleAssessmentData } from "./couple-queries";
import { parseAssessmentReturnContext } from "./navigation";

const question = { id: "q1", position: 0, prompt: "Synthetic question?", choices: [{ id: "a", position: 0, label: "First option" }, { id: "b", position: 1, label: "Second option" }] };
const secondQuestion = { id: "q2", position: 1, prompt: "Another synthetic question?", choices: [{ id: "c", position: 0, label: "Third option" }, { id: "d", position: 1, label: "Fourth option" }] };
const assessment: CoupleAssessmentData = {
  assignmentId: "assignment", title: "Synthetic Assessment", description: null, sessionTitle: "Session 1", status: "not_started",
  requiredForProgression: true, participantName: "Alex Example", primaryResults: [],
  profileName: "Alex Example", attemptId: null, activeRetakeId: null, activeRetakeAnswers: {},
  questions: [question], answers: {}, results: [], history: [], partnerResults: null,
};

describe("Couple Assessment presentation", () => {
  it("shows independent assignment status and links to the participant's own assessment", () => {
    const html = renderToStaticMarkup(createElement(AssessmentList, { assessments: [
      { assignmentId: "own-assignment", title: "Communication Styles", description: "Learn a new way to listen.", sessionTitle: "testing", status: "in_progress", requiredForProgression: true, participantName: "Taylor Example", primaryResults: [] },
      { assignmentId: "done", title: "Completed Assessment", description: null, sessionTitle: "Session 2", status: "completed", requiredForProgression: false, participantName: "Taylor Example", primaryResults: ["Listening", "Repair"] },
      { assignmentId: "empty", title: "Unpublished", description: null, sessionTitle: "Session 1", status: "unavailable", requiredForProgression: false, participantName: "Taylor Example", primaryResults: [] },
    ] }));
    expect(html).toContain("In Progress");
    expect(html).toContain('href="/workspace/assessments/own-assignment?from=assessments"');
    expect(html).toContain("Continue Assessment");
    expect(html).toContain("View Results");
    expect(html).toMatch(/class="[^"]*text-brand-primary underline-offset-4[^"]*" href="\/workspace\/assessments\/done\?from=assessments">View Results<\/a>/);
    const resultsLink = html.match(/<a class="([^"]*)" href="\/workspace\/assessments\/done\?from=assessments">View Results<\/a>/)?.[1] ?? "";
    expect(resultsLink).toContain("mt-3");
    expect(resultsLink).not.toContain("min-h-10");
    expect(resultsLink).not.toMatch(/\bp[xytrbl]?-\d/);
    expect(html).not.toMatch(/class="[^"]*bg-brand-primary[^"]*" href="\/workspace\/assessments\/done\?from=assessments"/);
    expect(html).toMatch(/class="[^"]*bg-brand-primary[^"]*" href="\/workspace\/assessments\/own-assignment\?from=assessments"/);
    expect(html).toContain("not available yet");
    expect(html).toContain("Learn a new way to listen.");
    expect(html).toContain("Required");
    expect(html).toContain("Optional");
    expect(html).toContain("Taylor Example");
    expect(html).toContain("Listening, Repair");
    expect(html).not.toContain("Partner progress");
    expect(html).not.toContain(">testing</p>");
    expect(html).toContain("Session 2");
    expect(html).not.toContain('id="assessments-heading"');
  });

  it("preserves the Couple Workspace origin on all assigned assessment actions", () => {
    const html = renderToStaticMarkup(createElement(AssessmentList, { returnContext: "workspace", assessments: [
      { assignmentId: "in-progress", title: "Love Languages", description: null, sessionTitle: "Session 1", status: "in_progress", requiredForProgression: true, participantName: "Taylor Example", primaryResults: [] },
      { assignmentId: "completed", title: "Communication Styles", description: null, sessionTitle: "Session 2", status: "completed", requiredForProgression: false, participantName: "Taylor Example", primaryResults: [] },
    ] }));
    expect(html).toContain('href="/workspace/assessments/in-progress?from=workspace"');
    expect(html).toContain('href="/workspace/assessments/completed?from=workspace"');
  });

  it("renders the originating destination as a shared breadcrumb on resume and results", () => {
    const resumed = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, status: "in_progress", attemptId: "saved-attempt",
    }, returnContext: "workspace" }));
    const results = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, title: "Love Languages", status: "completed", results: [{ label: "Words", score: 8, rank: 1, isPrimary: true }],
    }, returnContext: "workspace" }));
    expect(resumed).toContain('aria-label="Breadcrumb"');
    expect(resumed).toContain('href="/workspace">Couple Workspace</a>');
    expect(resumed).toContain('aria-current="page"');
    expect(resumed).toContain("Synthetic Assessment");
    expect(results).toContain('href="/workspace">Couple Workspace</a>');
    expect(results).toContain('aria-current="page"');
    expect(results).toContain("Love Languages");
  });

  it("keeps direct assessment URLs on the Assessments breadcrumb and rejects unrecognized return contexts", () => {
    expect(parseAssessmentReturnContext(undefined)).toBe("assessments");
    expect(parseAssessmentReturnContext("https://example.com")).toBe("assessments");
    expect(parseAssessmentReturnContext("/workspace/admin")).toBe("assessments");
    expect(parseAssessmentReturnContext(["workspace", "assessments"])).toBe("assessments");
    expect(parseAssessmentReturnContext("workspace")).toBe("workspace");
    const direct = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment }));
    expect(direct).toContain('href="/workspace/assessments">Assessments</a>');
  });

  it("uses the generic Assessment eyebrow on results instead of a Session title", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, title: "Love Languages", sessionTitle: "testing", status: "completed", attemptId: null,
      results: [{ label: "Words", score: 8, rank: 1, isPrimary: true }],
    } }));
    expect(html).toContain(">ASSESSMENT</p><h1");
    expect(html).toContain("Love Languages");
    expect(html).not.toContain(">testing</p>");
  });

  it("keeps the main Assessments page title and introduction without a duplicate list heading", () => {
    const page = readFileSync("app/workspace/assessments/page.tsx", "utf8");
    expect(page.match(/<h1/g)).toHaveLength(1);
    expect(page).toContain("Complete your assigned Assessments privately at your own pace.");
    expect(page).toContain('<AssessmentList assessments={assessments} returnContext="assessments" readOnly={identity.isImpersonating} />');
    const workspace = readFileSync("features/couple-workspace/workspace.tsx", "utf8");
    expect(workspace).toContain('<AssessmentList assessments={data.assessments} returnContext="workspace" readOnly={readOnly} unavailable={data.assessmentsUnavailable} />');
  });

  it("renders a single paired-choice question with progress and a disabled Next before an answer", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: { ...assessment, questions: [question, secondQuestion], attemptId: "attempt", status: "in_progress" } }));
    expect(html).toContain("Question 1 of 2");
    expect(html).toContain("Synthetic question?");
    expect(html).toContain("First option");
    expect(html).toContain("Second option");
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('class="mr-0 ml-[max(0px,calc((100%_-_1500px)/2))] p-5 sm:p-8 lg:p-10 max-w-[1100px]"');
    expect(html).toContain('href="/workspace/assessments"');
    expect(html).toMatch(/<button type="button" disabled=""[^>]*>Next/);
    expect(html).not.toContain("Back to Review");
  });

  it("makes each accessible radio itself the full answer tile and highlights the selected tile", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, questions: [question, secondQuestion], attemptId: "attempt", status: "in_progress", answers: { q1: "a" },
    } }));

    expect(html).toContain("Another synthetic question?");
    expect(html).toMatch(/<button type="button" role="radio"[^>]*aria-checked="false"[^>]*aria-label="Third option"[^>]*class="[^"]*cursor-pointer[^"]*border-border[^"]*"[^>]*><span aria-hidden="true"[^>]*>[\s\S]*?<\/span><span[^>]*>Third option<\/span><span[^>]*>A<\/span><\/button>/);
    expect(html).toContain("hover:border-brand-primary/50");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).toContain("disabled:cursor-not-allowed");
    const source = readFileSync("features/assessments/couple-experience.tsx", "utf8");
    expect(source).toContain('selected ? "border-brand-primary bg-brand-primary/5" : "border-border"');
    expect(source).toContain('onValueChange={(value) => choose(question.id, value)}');
    expect(source).not.toContain('onClick={() => choose(question.id');
  });

  it("renders all 30 numbered review tiles with accessible answer status and completion checks", () => {
    const questions = Array.from({ length: 30 }, (_, index) => ({
      id: `q${index + 1}`,
      position: index,
      prompt: `Question ${index + 1}?`,
      choices: [{ id: `q${index + 1}-a`, position: 0, label: "First" }, { id: `q${index + 1}-b`, position: 1, label: "Second" }],
    }));
    const answers = Object.fromEntries(questions.map((item) => [item.id, item.choices[0].id]));
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, questions, attemptId: "attempt", status: "in_progress", answers,
    } }));

    for (let number = 1; number <= 30; number += 1) {
      expect(html).toContain(`aria-label="Question ${number}, answered"`);
      expect(html).toContain(`<span>${number}</span>`);
    }
    expect(html.match(/text-success-strong/g)).toHaveLength(30);
    expect(html).toContain("grid-cols-5 gap-2 sm:grid-cols-10");
  });

  it("renders an unavailable state instead of exposing an empty draft questionnaire", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: { ...assessment, status: "unavailable", questions: [] } }));
    expect(html).toContain("Assessment unavailable");
    expect(html).toContain("does not have published questions yet");
    expect(html).not.toContain("Begin Assessment");
  });

  it("opens a not-started Assessment directly and provides retry without an intermediate Begin screen", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment }));
    const source = readFileSync("features/assessments/couple-experience.tsx", "utf8");
    expect(html).toContain("Opening your Assessment…");
    expect(html).not.toContain("Ready when you are");
    expect(html).not.toContain("Begin Assessment");
    expect(source).toContain('assessment.status !== "not_started" || attemptId || initialStartRequested.current');
    expect(source).toContain("void begin(false)");
    expect(html).not.toContain("Retry");
  });

  it("keeps an in-progress attempt and saved responses on the direct resume path", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, status: "in_progress", attemptId: "saved-attempt", answers: { q1: "a" },
    } }));
    expect(html).toContain("Review your answers");
    expect(html).toContain("Question 1, answered");
    expect(html).not.toContain("Begin Assessment");
    expect(html).not.toContain("Opening your Assessment…");
  });

  it("uses explicitly symmetric horizontal padding for answer choices", () => {
    const source = readFileSync("features/assessments/couple-experience.tsx", "utf8");
    expect(source).toContain("items-center gap-4 rounded-md border px-4 py-4");
    expect(source).toContain("<span className=\"shrink-0 text-xs text-text-muted\">");
  });

  it("renders server scores from highest to lowest and marks tied primary results", () => {
    const html = renderToStaticMarkup(createElement(AssessmentResults, { results: [
      { label: "Connection", score: 5, rank: 2, isPrimary: false },
      { label: "Care", score: 7, rank: 1, isPrimary: true },
      { label: "Time", score: 7, rank: 1, isPrimary: true },
    ] }));
    expect(html.indexOf("Care")).toBeLessThan(html.indexOf("Time"));
    expect(html.indexOf("Time")).toBeLessThan(html.indexOf("Connection"));
    expect(html.match(/Primary/g)).toHaveLength(2);
    expect(html).toContain("7");
    expect(html).toContain("/ 12");
  });

  it("shows each partner's current result and keeps the user's completed-attempt history personal", () => {
    const ownHistory = [
      { attemptNumber: 2, submittedAt: "2026-10-29T20:00:00.000Z", results: [{ label: "Time", score: 8, rank: 1, isPrimary: true }] },
      { attemptNumber: 1, submittedAt: "2026-10-28T20:00:00.000Z", results: [{ label: "Words", score: 7, rank: 1, isPrimary: true }] },
    ];
    const own = renderToStaticMarkup(createElement(AssessmentResults, { name: "Alex Example", results: ownHistory[0].results, history: ownHistory }));
    const partner = renderToStaticMarkup(createElement(AssessmentResults, { name: "Sam Example", results: [{ label: "Care", score: 9, rank: 1, isPrimary: true }], submittedAt: "2026-10-28T21:00:00.000Z" }));
    expect(own).toContain("Alex Example results");
    expect(own).toContain("Your completed attempts");
    expect(own).toContain("Attempt 1");
    expect(own).toContain("Attempt 2");
    expect(own).toContain("Completed 2026-10-29");
    expect(partner).toContain("Sam Example results");
    expect(partner).not.toContain("Your completed attempts");
    expect(partner).not.toContain("Attempt 1");
  });

  it("offers a retake or resume action without replacing the latest result while a retake is open", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, status: "completed", results: [{ label: "Care", score: 9, rank: 1, isPrimary: true }],
      history: [{ attemptNumber: 1, submittedAt: "2026-10-28T21:00:00.000Z", results: [{ label: "Care", score: 9, rank: 1, isPrimary: true }] }],
      activeRetakeId: "unfinished-retake", activeRetakeAnswers: { q1: "a" },
    } }));
    expect(html).toContain('class="mr-0 ml-[max(0px,calc((100%_-_1500px)/2))] p-5 sm:p-8 lg:p-10 max-w-[1100px]"');
    expect(html).toContain("Continue Retake");
    expect(html).toContain("Care");
    expect(html).toContain("Partner results are shared after both partners complete their initial Assessment.");
    expect(html).toContain('class="space-y-5"');
    expect(html).not.toContain("md:grid-cols-2");
    expect(html.match(/Continue Retake/g)).toHaveLength(1);
  });

  it("shows both partners in equal responsive columns, with the signed-in partner first", () => {
    const html = renderToStaticMarkup(createElement(CoupleAssessmentExperience, { assessment: {
      ...assessment, profileName: "Alex Example", status: "completed",
      results: [{ label: "Words", score: 8, rank: 1, isPrimary: true }],
      history: [{ attemptNumber: 1, submittedAt: "2026-10-29T20:00:00.000Z", results: [{ label: "Words", score: 8, rank: 1, isPrimary: true }] }],
      partnerResults: { name: "Sam Example", submittedAt: "2026-10-30T20:00:00.000Z", results: [{ label: "Time", score: 7, rank: 1, isPrimary: true }] },
    } }));

    expect(html).toContain('class="grid gap-5 md:grid-cols-2"');
    expect(html).toContain('p-5 sm:p-7 h-full md:col-start-1 md:row-start-1');
    expect(html).toContain('p-5 sm:p-7 h-full md:col-start-2 md:row-start-1');
    expect(html).toContain('class="flex flex-wrap gap-3 md:col-start-1 md:row-start-2"');
    expect(html.indexOf("Alex Example results")).toBeLessThan(html.indexOf("Sam Example results"));
    expect(html).toContain("Completed 2026-10-29");
    expect(html).toContain("Completed 2026-10-30");
    expect(html.match(/Retake Assessment/g)).toHaveLength(1);
    expect(html.indexOf("Retake Assessment")).toBeLessThan(html.indexOf("Sam Example results"));
    expect(html.indexOf("</section>", html.indexOf("Alex Example results"))).toBeLessThan(html.indexOf("Retake Assessment"));
    expect(html.match(/Primary/g)).toHaveLength(2);
  });
});
