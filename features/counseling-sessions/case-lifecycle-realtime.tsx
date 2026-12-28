"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type {
  RealtimeChannel,
  RealtimePostgresInsertPayload,
  RealtimePostgresUpdatePayload,
} from "@supabase/supabase-js";

import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.generated";

import {
  createRealtimeStatusHandler,
  startFeatureRealtimeSubscription,
  startAuthReadyRealtimeSubscription,
} from "./auth-ready-realtime";

type CaseSessionRow = Database["public"]["Tables"]["case_sessions"]["Row"];
type CounselingCaseRow = Database["public"]["Tables"]["counseling_cases"]["Row"];
type CaseAssignmentRow = Database["public"]["Tables"]["case_assignments"]["Row"];
type AssessmentCaseScheduleRow = Database["public"]["Tables"]["assessment_case_schedules"]["Row"];
type AssessmentParticipantAssignmentRow = Database["public"]["Tables"]["assessment_participant_assignments"]["Row"];
type AssessmentAttemptRow = Database["public"]["Tables"]["assessment_attempts"]["Row"];
type CaseLifecycleRealtimeClient = {
  channel(name: string): RealtimeChannel;
  removeChannel(channel: RealtimeChannel): Promise<unknown>;
};

export const CASE_LIFECYCLE_REFRESH_DELAY_MS = 150;

export function subscribeToCaseLifecycle({
  caseId,
  client,
  refresh,
  refreshDelayMs = CASE_LIFECYCLE_REFRESH_DELAY_MS,
  assessmentProfileId,
}: {
  caseId: string;
  client: CaseLifecycleRealtimeClient;
  refresh: () => void;
  refreshDelayMs?: number;
  assessmentProfileId?: string;
}) {
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const scheduleRefresh = () => {
    if (disposed || refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      refresh();
    }, refreshDelayMs);
  };
  const refreshForSession = (
    payload: RealtimePostgresInsertPayload<CaseSessionRow> | RealtimePostgresUpdatePayload<CaseSessionRow>,
  ) => {
    if (payload.new.counseling_case_id === caseId) scheduleRefresh();
  };
  const refreshForCase = (payload: RealtimePostgresUpdatePayload<CounselingCaseRow>) => {
    if (payload.new.id === caseId) scheduleRefresh();
  };
  const refreshForAssignment = (
    payload: RealtimePostgresInsertPayload<CaseAssignmentRow> | RealtimePostgresUpdatePayload<CaseAssignmentRow>,
  ) => {
    if (payload.new.counseling_case_id === caseId && payload.new.assignment_type === "counselor") scheduleRefresh();
  };
  const refreshForAssessmentSchedule = (
    payload: RealtimePostgresInsertPayload<AssessmentCaseScheduleRow> | RealtimePostgresUpdatePayload<AssessmentCaseScheduleRow>,
  ) => {
    if (payload.new.counseling_case_id === caseId) scheduleRefresh();
  };
  const refreshForAssessmentAssignment = (
    payload: RealtimePostgresInsertPayload<AssessmentParticipantAssignmentRow> | RealtimePostgresUpdatePayload<AssessmentParticipantAssignmentRow>,
  ) => {
    if (payload.new.counseling_case_id === caseId && payload.new.profile_id === assessmentProfileId) scheduleRefresh();
  };
  const refreshForAssessmentAttempt = (
    payload: RealtimePostgresInsertPayload<AssessmentAttemptRow> | RealtimePostgresUpdatePayload<AssessmentAttemptRow>,
  ) => {
    if (payload.new.profile_id === assessmentProfileId) scheduleRefresh();
  };
  const handleStatus = createRealtimeStatusHandler({ feature: "case_lifecycle", scheduleRefresh });
  const channel = client
    .channel(`case-lifecycle:${caseId}`)
    .on<CaseSessionRow>("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "case_sessions",
      filter: `counseling_case_id=eq.${caseId}`,
    }, refreshForSession)
    .on<CaseSessionRow>("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "case_sessions",
      filter: `counseling_case_id=eq.${caseId}`,
    }, refreshForSession)
    .on<CounselingCaseRow>("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "counseling_cases",
      filter: `id=eq.${caseId}`,
    }, refreshForCase)
    .on<CaseAssignmentRow>("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "case_assignments",
      filter: `counseling_case_id=eq.${caseId}`,
    }, refreshForAssignment)
    .on<CaseAssignmentRow>("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "case_assignments",
      filter: `counseling_case_id=eq.${caseId}`,
    }, refreshForAssignment);
  if (assessmentProfileId) {
    channel
      .on<AssessmentCaseScheduleRow>("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "assessment_case_schedules",
        filter: `counseling_case_id=eq.${caseId}`,
      }, refreshForAssessmentSchedule)
      .on<AssessmentCaseScheduleRow>("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "assessment_case_schedules",
        filter: `counseling_case_id=eq.${caseId}`,
      }, refreshForAssessmentSchedule)
      .on<AssessmentParticipantAssignmentRow>("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "assessment_participant_assignments",
        filter: `counseling_case_id=eq.${caseId}`,
      }, refreshForAssessmentAssignment)
      .on<AssessmentParticipantAssignmentRow>("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "assessment_participant_assignments",
        filter: `counseling_case_id=eq.${caseId}`,
      }, refreshForAssessmentAssignment)
      .on<AssessmentAttemptRow>("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "assessment_attempts",
        filter: `profile_id=eq.${assessmentProfileId}`,
      }, refreshForAssessmentAttempt)
      .on<AssessmentAttemptRow>("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "assessment_attempts",
        filter: `profile_id=eq.${assessmentProfileId}`,
      }, refreshForAssessmentAttempt);
  }
  channel.subscribe((status, error) => {
      if (disposed) return;
      handleStatus(status, error);
    });

  return () => {
    disposed = true;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = null;
    void client.removeChannel(channel);
  };
}

export function CaseLifecycleRealtime({ caseId, assessmentProfileId }: { caseId: string; assessmentProfileId?: string }) {
  const router = useRouter();

  useEffect(() => {
    return startFeatureRealtimeSubscription(() => {
      const client = createBrowserSupabaseClient();
      const subscription = startAuthReadyRealtimeSubscription({
        client,
        feature: "case_lifecycle",
        subscribe: () => subscribeToCaseLifecycle({
          caseId,
          assessmentProfileId,
          client,
          refresh: () => router.refresh(),
        }),
      });

      return subscription.dispose;
    });
  }, [assessmentProfileId, caseId, router]);

  return null;
}
