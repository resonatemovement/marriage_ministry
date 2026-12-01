export type ImportedPdfPage = {
  id: string;
  title: string;
  sourcePages: number[];
  content: Record<string, unknown>;
  warnings: string[];
  needsReview: boolean;
};

export type PdfImportAnalysis = {
  pageCount: number;
  pages: ImportedPdfPage[];
  warnings: string[];
};
