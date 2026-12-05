import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(), getSession: vi.fn(), getBlocks: vi.fn(), getSessions: vi.fn(),
  getHomeworkPreview: vi.fn(), initializeHomework: vi.fn(), getCounselorDraft: vi.fn(), canManageCounselorMaterial: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/components/navigation/workspace-shell", () => ({ WorkspaceShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/ui/breadcrumb", () => ({
  Breadcrumb: ({ children }: { children: ReactNode }) => children,
  BreadcrumbItem: ({ children }: { children: ReactNode }) => children,
  BreadcrumbLink: ({ children }: { children: ReactNode }) => children,
  BreadcrumbList: ({ children }: { children: ReactNode }) => children,
  BreadcrumbPage: ({ children }: { children: ReactNode }) => children,
  BreadcrumbSeparator: () => null,
}));
vi.mock("@/features/session-builder/access", () => ({ requireSessionBuilderAccess: mocks.requireAccess }));
vi.mock("@/features/session-builder/session-editor", () => ({ SessionEditor: () => null }));
vi.mock("@/features/session-builder/queries", () => ({ getSession: mocks.getSession, getSessionMaterialBlocks: mocks.getBlocks, getSessions: mocks.getSessions }));
vi.mock("@/features/homework/queries", () => ({ getHomeworkDraftForPreview: mocks.getHomeworkPreview, initializeHomeworkDraftForSession: mocks.initializeHomework }));
vi.mock("@/features/session-builder/counselor-material-actions", () => ({ getCounselorMaterialDraft: mocks.getCounselorDraft }));
vi.mock("@/features/counseling-sessions/counselor-material-policy", () => ({ userCanManageCounselorMaterial: mocks.canManageCounselorMaterial }));

import SessionDetailPage from "./page";
import { SessionEditor } from "@/features/session-builder/session-editor";

const session = { id: "session-id", sequenceNumber: 1, curriculumNumber: 1, title: "Session 1", status: "published", isFinal: false, updatedAt: "updated" };
const homeworkDraft = { draft: { id: "homework-version", status: "draft", updatedAt: "updated", basedOnVersionNumber: 1, blocks: [{ id: "homework-block", blockType: "long_answer" }], pages: [{ id: "homework-page", title: "Homework page", position: 0 }] } };
const counselorDraft = { draftId: "counselor-draft", draftVersionNumber: 2, publishedVersionNumber: 1, pages: [{ id: "counselor-page", title: "Counselor page", richTextContent: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Saved Counselor guidance" }] }] } }], publishedPages: [] };

function findElement(node: ReactNode, type: unknown): React.ReactElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  if (node.type === type) return node;
  return findElement((node.props as { children?: ReactNode }).children, type);
}

describe("Session Builder preview data loading", () => {
  it.each([
    ["material", "read-only"],
    ["homework", "initialize"],
    ["counselor-material", "read-only"],
  ] as const)("provides every authorized saved section when opened from %s", async (workspace, expectedHomeworkLoad) => {
    vi.clearAllMocks();
    mocks.requireAccess.mockResolvedValue({ identity: { roles: ["admin"] }, workspace: "admin" });
    mocks.getSession.mockResolvedValue(session);
    mocks.getBlocks.mockResolvedValue([]);
    mocks.getSessions.mockResolvedValue([session]);
    mocks.canManageCounselorMaterial.mockReturnValue(true);
    mocks.getHomeworkPreview.mockResolvedValue(homeworkDraft);
    mocks.initializeHomework.mockResolvedValue(homeworkDraft);
    mocks.getCounselorDraft.mockResolvedValue(counselorDraft);

    const tree = await SessionDetailPage({
      params: Promise.resolve({ sessionId: session.id }),
      searchParams: Promise.resolve({ workspace }),
    });
    const editor = findElement(tree, SessionEditor);
    expect(editor).not.toBeNull();
    expect(editor!.props).toMatchObject({
      homeworkDraft,
      counselorMaterial: counselorDraft,
      canManageCounselorMaterial: true,
    });
    expect(mocks.getCounselorDraft).toHaveBeenCalledWith(session.id);
    if (expectedHomeworkLoad === "initialize") {
      expect(mocks.initializeHomework).toHaveBeenCalledWith(session.id, "published");
      expect(mocks.getHomeworkPreview).not.toHaveBeenCalled();
    } else {
      expect(mocks.getHomeworkPreview).toHaveBeenCalledWith(session.id, "published");
      expect(mocks.initializeHomework).not.toHaveBeenCalled();
    }
  });

  it("does not request private Counselor Material for a non-manager", async () => {
    vi.clearAllMocks();
    mocks.requireAccess.mockResolvedValue({ identity: { roles: ["author"] }, workspace: "admin" });
    mocks.getSession.mockResolvedValue(session);
    mocks.getBlocks.mockResolvedValue([]);
    mocks.getSessions.mockResolvedValue([session]);
    mocks.canManageCounselorMaterial.mockReturnValue(false);
    mocks.getHomeworkPreview.mockResolvedValue(homeworkDraft);

    const tree = await SessionDetailPage({
      params: Promise.resolve({ sessionId: session.id }),
      searchParams: Promise.resolve({ workspace: "material" }),
    });
    const editor = findElement(tree, SessionEditor);
    expect(editor?.props).toMatchObject({ canManageCounselorMaterial: false });
    expect(mocks.getCounselorDraft).not.toHaveBeenCalled();
  });
});
