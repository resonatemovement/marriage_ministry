import type { ImportedPdfPage } from "./types";

export type PdfImportReviewState = {
  pages: ImportedPdfPage[];
  selectedId: string | null;
  splitAfter: string;
};

export type PdfImportReviewHistory = {
  present: PdfImportReviewState;
  past: PdfImportReviewState[];
  future: PdfImportReviewState[];
};

export type PdfImportReviewAction =
  | { type: "change"; next: PdfImportReviewState }
  | { type: "select"; selectedId: string | null }
  | { type: "set-split-after"; value: string }
  | { type: "edit-title"; pageId: string; title: string }
  | { type: "commit-title"; previous: PdfImportReviewState }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; next: PdfImportReviewState };

export function createPdfImportReviewHistory(present: PdfImportReviewState): PdfImportReviewHistory {
  return { present, past: [], future: [] };
}

function sameReviewState(left: PdfImportReviewState, right: PdfImportReviewState) {
  return left.selectedId === right.selectedId
    && left.splitAfter === right.splitAfter
    && JSON.stringify(left.pages) === JSON.stringify(right.pages);
}

export function pdfImportReviewReducer(state: PdfImportReviewHistory, action: PdfImportReviewAction): PdfImportReviewHistory {
  switch (action.type) {
    case "change":
      if (sameReviewState(state.present, action.next)) return state;
      return { present: action.next, past: [...state.past, state.present], future: [] };
    case "select":
      return { ...state, present: { ...state.present, selectedId: action.selectedId, splitAfter: "" } };
    case "set-split-after":
      return { ...state, present: { ...state.present, splitAfter: action.value } };
    case "edit-title":
      return {
        ...state,
        present: {
          ...state.present,
          pages: state.present.pages.map((page) => page.id === action.pageId ? { ...page, title: action.title } : page),
        },
        future: [],
      };
    case "commit-title":
      return sameReviewState(state.present, action.previous)
        ? state
        : { ...state, past: [...state.past, action.previous], future: [] };
    case "undo": {
      const previous = state.past.at(-1);
      return previous
        ? { present: previous, past: state.past.slice(0, -1), future: [state.present, ...state.future] }
        : state;
    }
    case "redo": {
      const next = state.future[0];
      return next
        ? { present: next, past: [...state.past, state.present], future: state.future.slice(1) }
        : state;
    }
    case "reset":
      return createPdfImportReviewHistory(action.next);
  }
}
