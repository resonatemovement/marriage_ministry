import { NextResponse } from "next/server";
import { requireSessionBuilderAccess } from "@/features/session-builder/access";
import { extractSessionMaterialPdf } from "@/features/session-builder/pdf-import/extract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  await requireSessionBuilderAccess("/session-builder");
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ error: "This PDF is too large. Choose a PDF smaller than 15 MB." }, { status: 413, headers: { "Cache-Control": "private, no-store" } });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "Choose a valid PDF file." }, { status: 400 }); }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF file to import." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "This PDF is too large. Choose a PDF smaller than 15 MB." }, { status: 413 });
  try {
    const analysis = await extractSessionMaterialPdf(new Uint8Array(await file.arrayBuffer()));
    return NextResponse.json(analysis, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (reason === "PDF_FILE_TOO_LARGE") return NextResponse.json({ error: "This PDF is too large. Choose a PDF smaller than 15 MB." }, { status: 413 });
    if (reason === "PDF_TOO_MANY_PAGES") return NextResponse.json({ error: "This PDF has more than 100 pages. Split it into smaller files and try again." }, { status: 413 });
    if (reason === "PDF_TEXT_TOO_LARGE") return NextResponse.json({ error: "This PDF contains too much text to safely analyze in one import." }, { status: 413 });
    if (reason.startsWith("PDF_NO_EXTRACTABLE_TEXT:")) {
      const pages = reason.slice("PDF_NO_EXTRACTABLE_TEXT:".length);
      return NextResponse.json({ error: `No selectable text was found on PDF page${pages.includes(",") ? "s" : ""} ${pages}. This may be a scanned or image-only PDF. Image text cannot be extracted without OCR.` }, { status: 422 });
    }
    if (reason === "INVALID_PDF") return NextResponse.json({ error: "This file is not a valid PDF. Choose a text-based PDF and try again." }, { status: 422 });
    return NextResponse.json({ error: "This PDF could not be analyzed. It may be encrypted, malformed, or use unsupported content." }, { status: 422 });
  }
}
