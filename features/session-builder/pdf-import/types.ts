export type ImportedPdfPage = {
  id: string;
  title: string;
  sourcePages: number[];
  content: Record<string, unknown>;
  warnings: string[];
  needsReview: boolean;
  /** Transient marker used only while organizing an imported split section. */
  generatedContinuationTitle?: string;
};

export type PdfImportAnalysis = {
  pageCount: number;
  pages: ImportedPdfPage[];
  warnings: string[];
};
