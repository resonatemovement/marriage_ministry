import { NextResponse } from "next/server";

import { assertViewAsWritesAllowed } from "@/features/auth/view-as-context";
import { uploadPhonePhoto } from "@/features/onboarding/handoff-actions";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const headers = { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer" };
  try {
    await assertViewAsWritesAllowed();
  } catch (error) {
    const message = error instanceof Error ? error.message : "We could not verify whether changes are allowed.";
    const isReadOnly = message === "Changes are disabled while viewing as another user.";
    return NextResponse.json(
      { success: false, error: isReadOnly ? message : "Unable to verify View as User security state." },
      { status: isReadOnly ? 403 : 503, headers },
    );
  }
  try {
    const { token } = await params;
    const image = await request.blob();
    const result = await uploadPhonePhoto(token, image);
    return NextResponse.json(result, { status: result.success ? 200 : 400, headers });
  } catch {
    const message = "The photo could not be uploaded. Please try again.";
    return NextResponse.json({ success: false, error: message }, { status: 400, headers });
  }
}
