import { NextResponse } from "next/server";

import { processDueMeetingReminders } from "@/features/notifications/homework-reminders";
import { isAuthorizedCronRequest } from "@/features/notifications/cron-request-auth";

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await processDueMeetingReminders();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Meeting reminder cron failed.", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Meeting reminders could not be processed." }, { status: 500 });
  }
}
