export type PdfImportStage =
  | "document_open"
  | "document_metadata"
  | "page_load"
  | "text_extraction"
  | "annotation_extraction"
  | "operator_analysis"
  | "font_metadata"
  | "layout_reconstruction"
  | "logical_section_detection"
  | "upload_read";

export type PdfImportErrorCode =
  | "PDF_FILE_TOO_LARGE"
  | "INVALID_PDF"
  | "PDF_TOO_MANY_PAGES"
  | "PDF_TEXT_TOO_LARGE"
  | "PDF_NO_EXTRACTABLE_TEXT"
  | "PDF_ENCRYPTED"
  | "PDF_PARSE_FAILED";

export type PdfImportCauseCode = "PDFJS_WORKER_MODULE_NOT_FOUND" | "PDFJS_WORKER_SETUP_FAILED" | "OTHER";

export class PdfImportFailure extends Error {
  readonly name = "PdfImportFailure";

  constructor(
    readonly code: PdfImportErrorCode,
    readonly stage: PdfImportStage,
    readonly causeName: string,
    message: string = code,
    readonly causeCode: PdfImportCauseCode = "OTHER",
  ) {
    super(message);
  }
}

export function pdfImportCauseCode(error: unknown): PdfImportCauseCode {
  const message = error instanceof Error ? error.message : "";
  if (!/setting up fake worker failed/i.test(message)) return "OTHER";
  if (/ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package/i.test(message)) return "PDFJS_WORKER_MODULE_NOT_FOUND";
  return "PDFJS_WORKER_SETUP_FAILED";
}

export function pdfImportCauseName(error: unknown) {
  const name = error instanceof Error ? error.name : "UnknownError";
  return /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) ? name : "UnknownError";
}

export function pdfImportErrorCode(error: unknown): PdfImportErrorCode {
  if (error instanceof Error && /^(PDF_FILE_TOO_LARGE|INVALID_PDF|PDF_TOO_MANY_PAGES|PDF_TEXT_TOO_LARGE|PDF_NO_EXTRACTABLE_TEXT|PDF_ENCRYPTED|PDF_PARSE_FAILED)(?::|$)/.test(error.message)) {
    return error.message.split(":", 1)[0] as PdfImportErrorCode;
  }

  const candidate = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
  if (candidate.name === "PasswordException" || candidate.code === 1 || candidate.code === 2) return "PDF_ENCRYPTED";
  if (candidate.name === "InvalidPDFException" || candidate.name === "FormatError" || candidate.name === "XRefParseException") return "INVALID_PDF";
  return "PDF_PARSE_FAILED";
}
