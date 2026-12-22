import { describe, expect, it } from "vitest";
import { belongsToIntakeRequestView, CONNECTION_LABEL, coupleDisplayName, formatIntakeDate, formatIntakePhone, intakeLabels, intakeStatusesForView, INTAKE_STATUS_LABEL, intakeViewHref, isDeleteConfirmation, isIntakeDeleteEligible, isIntakeStatusFilterVisible, notProvided, REFERRAL_LABEL, SUPPORT_LABEL, yesNo } from "./model";
import { intakeActionForStatus, intakeActionLabel, intakeRequestActions, normalizeIntakeReferralReason } from "./action-model";

describe("Intake Request status model", () => {
  it("defaults to the open view and classifies the work queue without hiding history", () => {
    const ready = { status: "ready_for_review" as const, hasInvitedCouple: false };
    const reviewing = { status: "under_review" as const, hasInvitedCouple: false };
    const readyToInvite = { status: "ready_to_invite" as const, hasInvitedCouple: false };
    const added = { status: "invited" as const, hasInvitedCouple: true };
    const linked = { status: "under_review" as const, hasInvitedCouple: true };
    const closed = { status: "closed" as const, hasInvitedCouple: false };
    expect(belongsToIntakeRequestView(ready, "open")).toBe(true);
    expect(belongsToIntakeRequestView(reviewing, "open")).toBe(true);
    expect(belongsToIntakeRequestView(readyToInvite, "open")).toBe(true);
    expect(belongsToIntakeRequestView(added, "open")).toBe(false);
    expect(belongsToIntakeRequestView(added, "added")).toBe(true);
    expect(belongsToIntakeRequestView(linked, "added")).toBe(true);
    expect([ready, reviewing, readyToInvite, added, linked, closed].every((item) => belongsToIntakeRequestView(item, "all"))).toBe(true);
    expect(belongsToIntakeRequestView({ status: "ready_to_invite", hasInvitedCouple: false }, "all")).toBe(true);
  });
  it("limits status options to statuses valid in each work-queue view", () => {
    expect(intakeStatusesForView("open")).toEqual(["ready_for_review", "under_review", "ready_to_invite"]);
    expect(intakeStatusesForView("added")).toEqual(["invited"]);
    expect(intakeStatusesForView("all")).toEqual(["ready_for_review", "under_review", "ready_to_invite", "invited", "closed", "referred_elsewhere"]);
    expect(intakeStatusesForView("open")).not.toContain("referred_elsewhere");
  });
  it("resets invalid tab statuses while preserving valid filters and search in URLs", () => {
    expect(intakeViewHref("open", "Avery Rivera", "closed")).toBe("/intake-requests?q=Avery+Rivera&view=open");
    expect(intakeViewHref("open", "Avery Rivera", "under_review")).toBe("/intake-requests?q=Avery+Rivera&status=under_review&view=open");
    expect(intakeViewHref("added", "Avery Rivera", "invited")).toBe("/intake-requests?q=Avery+Rivera&status=invited&view=added");
    expect(intakeViewHref("added", "Avery Rivera", "closed")).toBe("/intake-requests?q=Avery+Rivera&view=added");
  });
  it("shows the status filter only when a view has useful narrowing", () => {
    expect(isIntakeStatusFilterVisible("open")).toBe(true);
    expect(isIntakeStatusFilterVisible("added")).toBe(false);
    expect(isIntakeStatusFilterVisible("all")).toBe(true);
  });
  it("keeps referral distinct from closure and allows reopening only through review", () => {
    expect(intakeActionLabel("send_invite")).toBe("Invite Couple");
    expect(INTAKE_STATUS_LABEL.ready_to_invite).toBe("Ready to Invite");
    expect(INTAKE_STATUS_LABEL.referred_elsewhere).toBe("Referred Elsewhere");
    expect(intakeRequestActions("ready_for_review")).toEqual(["start_review", "refer_elsewhere", "close"]);
    expect(intakeRequestActions("under_review")).toEqual(["send_invite", "refer_elsewhere", "close"]);
    expect(intakeRequestActions("under_review", true)).toEqual(["send_invite", "return_to_ready_for_review", "refer_elsewhere", "close"]);
    expect(intakeRequestActions("under_review", false)).not.toContain("return_to_ready_for_review");
    expect(intakeRequestActions("referred_elsewhere")).toEqual(["reopen"]);
    expect(intakeRequestActions("invited")).toEqual([]);
  });
  it("invalidates a selected action when the persisted request status no longer allows it", () => {
    expect(intakeActionForStatus("referred_elsewhere", "refer_elsewhere")).toBe("");
    expect(intakeActionForStatus("referred_elsewhere", "reopen")).toBe("reopen");
    expect(intakeActionForStatus("under_review", "refer_elsewhere")).toBe("refer_elsewhere");
    expect(intakeActionForStatus("under_review", "send_invite", false)).toBe("");
    expect(intakeActionForStatus("under_review", "close")).toBe("close");
    expect(intakeActionForStatus("under_review", "return_to_ready_for_review")).toBe("");
    expect(intakeActionForStatus("under_review", "return_to_ready_for_review", true, true)).toBe("return_to_ready_for_review");
    expect(intakeActionForStatus("ready_for_review", "return_to_ready_for_review", true, true)).toBe("");
  });
  it("formats a couple from the two prospective people", () => { expect(coupleDisplayName([{ personPosition: "partner", firstName: "Stacy", lastName: "Miller" }, { personPosition: "requester", firstName: "John", lastName: "Smith" }])).toBe("John Smith & Stacy Miller"); });
  it("formats submitted intake values for human review", () => {
    expect(intakeLabels(["member", "regular_attendee"], CONNECTION_LABEL)).toBe("Resonate Member, Regular Resonate Church Attendee (3+ times a month)");
    expect(intakeLabels(["lay_counselor", "professional_referral"], SUPPORT_LABEL)).toBe("Resonate Marriage Lay Counselor, Professional therapist referral");
    expect(REFERRAL_LABEL.ministry_leader).toBe("Referral from a ministry leader");
    expect(formatIntakePhone("+14155550101")).toBe("(415) 555-0101");
    expect(formatIntakeDate("2026-09-09")).toBe("Sep 9, 2026");
    expect(yesNo(true)).toBe("Yes");
    expect(yesNo(false)).toBe("No");
    expect(notProvided("San Francisco")).toBe("San Francisco");
    expect(notProvided("Oakland")).toBe("Oakland");
    expect(notProvided("Build healthier communication\nwith care.")).toContain("\n");
    expect(notProvided("What should we expect?")).toBe("What should we expect?");
    expect(notProvided("Heard about the program at a workshop")).toBe("Heard about the program at a workshop");
  });
  it("uses Not provided for blank or invalid optional values", () => {
    expect(notProvided(" ")).toBe("Not provided");
    expect(formatIntakePhone("")).toBe("Not provided");
    expect(formatIntakeDate(null)).toBe("Not provided");
    expect(intakeLabels([], CONNECTION_LABEL)).toBe("Not provided");
  });
  it("requires the exact uppercase destructive confirmation", () => {
    expect(isDeleteConfirmation("DELETE")).toBe(true);
    expect(isDeleteConfirmation("delete")).toBe(false);
    expect(isDeleteConfirmation("Delete")).toBe(false);
    expect(isDeleteConfirmation("DELETE ")).toBe(false);
  });
  it("allows only unlinked non-invited requests to be deleted", () => {
    expect(isIntakeDeleteEligible("ready_for_review", null)).toBe(true);
    expect(isIntakeDeleteEligible("under_review", null)).toBe(true);
    expect(isIntakeDeleteEligible("closed", null)).toBe(true);
    expect(isIntakeDeleteEligible("invited", null)).toBe(false);
    expect(isIntakeDeleteEligible("under_review", "group-id")).toBe(false);
  });
  it("validates a trimmed 10–500 character referral reason", () => {
    expect(normalizeIntakeReferralReason("  Clear referral reason.  ")).toBe("Clear referral reason.");
    expect(normalizeIntakeReferralReason("123456789")).toBeNull();
    expect(normalizeIntakeReferralReason("x".repeat(501))).toBeNull();
    expect(normalizeIntakeReferralReason("  ")).toBeNull();
    expect(normalizeIntakeReferralReason("x".repeat(500))).toBe("x".repeat(500));
  });
});
