import { NextResponse } from "next/server";
import { requireSessionBuilderAccess } from "@/features/session-builder/access";
import { extractSessionMaterialPdf } from "@/features/session-builder/pdf-import/extract";
import { PdfImportFailure, pdfImportCauseCode, pdfImportCauseName } from "@/features/session-builder/pdf-import/errors";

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
  if (file.type && file.type !== "application/pdf") return NextResponse.json({ error: "This file is not marked as a PDF. Choose a PDF file to import." }, { status: 415 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "This PDF is too large. Choose a PDF smaller than 15 MB." }, { status: 413 });
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    console.error(`[session-material-pdf-import] failed ${JSON.stringify({ stage: "upload_read", code: "PDF_PARSE_FAILED", causeName: pdfImportCauseName(error), causeCode: pdfImportCauseCode(error) })}`);
    return NextResponse.json({ error: "The uploaded PDF could not be read. Choose the file again and retry." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    const analysis = await extractSessionMaterialPdf(bytes);
    return NextResponse.json(analysis, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const reason = error instanceof PdfImportFailure
      ? error.code === "PDF_NO_EXTRACTABLE_TEXT" ? error.message : error.code
      : error instanceof Error ? error.message : "";
    const diagnostic = error instanceof PdfImportFailure
      ? { stage: error.stage, code: error.code, causeName: error.causeName, causeCode: error.causeCode }
      : { stage: "request_processing", code: "PDF_PARSE_FAILED", causeName: pdfImportCauseName(error), causeCode: pdfImportCauseCode(error) };
    console.error(`[session-material-pdf-import] failed ${JSON.stringify(diagnostic)}`);
    if (reason === "PDF_FILE_TOO_LARGE") return NextResponse.json({ error: "This PDF is too large. Choose a PDF smaller than 15 MB." }, { status: 413 });
    if (reason === "PDF_TOO_MANY_PAGES") return NextResponse.json({ error: "This PDF has more than 100 pages. Split it into smaller files and try again." }, { status: 413 });
    if (reason === "PDF_TEXT_TOO_LARGE") return NextResponse.json({ error: "This PDF contains too much text to safely analyze in one import." }, { status: 413 });
    if (reason.startsWith("PDF_NO_EXTRACTABLE_TEXT:")) {
      const pages = reason.slice("PDF_NO_EXTRACTABLE_TEXT:".length);
      return NextResponse.json({ error: `No selectable text was found on PDF page${pages.includes(",") ? "s" : ""} ${pages}. This may be a scanned or image-only PDF. Image text cannot be extracted without OCR.` }, { status: 422 });
    }
    if (reason === "PDF_ENCRYPTED") return NextResponse.json({ error: "This PDF is password-protected. Remove its password and try importing it again." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    if (reason === "INVALID_PDF") return NextResponse.json({ error: "This file is not a readable PDF. Re-save it as a standard text-based PDF and try again." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    return NextResponse.json({ error: "This PDF could not be read. Re-save it as a standard text-based PDF and try again." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }
}
