import { NextResponse } from "next/server";
import { buildCounselorMaterialPdf } from "@/features/session-materials-export/pdf";
import { contentDispositionAttachment, contentDispositionInline, safeHttpUrl } from "@/features/session-materials-export/model";
import { getAuthorizedCounselorMaterialPdfPages } from "@/features/counseling-sessions/counselor-material-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ caseSessionId: string }> }) {
  const { caseSessionId } = await params;
  const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache", Vary: "Cookie", "X-Content-Type-Options": "nosniff" };
  if (!/^[0-9a-f-]{36}$/i.test(caseSessionId)) return new Response("Not found", { status: 404, headers: privateHeaders });

  try {
    const pages = await getAuthorizedCounselorMaterialPdfPages(caseSessionId);
    if (!pages) return new Response("Not found", { status: 404, headers: privateHeaders });
    const baseUrl = process.env.APP_URL?.replace(/\/+$/, "") ?? "";
    if (!safeHttpUrl(baseUrl)) throw new Error("Application URL is not configured");
    const pdf = await buildCounselorMaterialPdf(pages, baseUrl);
    const disposition = new URL(request.url).searchParams.get("download") === "1" ? contentDispositionAttachment : contentDispositionInline;
    return new NextResponse(new Uint8Array(pdf.bytes), { headers: {
      ...privateHeaders,
      "Content-Type": "application/pdf",
      "Content-Disposition": disposition(pdf.filename),
    } });
  } catch {
    console.error("Counselor Material PDF could not be prepared.", { caseSessionId });
    return new Response("Counselor Material PDF could not be prepared.", { status: 500, headers: privateHeaders });
  }
}
