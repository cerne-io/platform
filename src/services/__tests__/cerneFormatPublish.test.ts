import { describe, it, expect, vi, beforeEach } from "vitest";
import { publishFormStructureToProject } from "../cerneFormatService";
import { STORAGE_KEYS } from "@/services/constants/storageKeys";

vi.mock("@/lib/localClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/localClient")>();
  return {
    ...actual,
    apiFetch: vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "published" }) }),
  };
});

describe("publishFormStructureToProject localStorage invalidation", () => {
  const projectId = "proj-clear-ls";

  beforeEach(() => {
    localStorage.clear();
  });

  it("clears stale question localStorage keys after server publish succeeds", async () => {
    const keys = [
      STORAGE_KEYS.SLIDER_THEMES(projectId),
      STORAGE_KEYS.SLIDER_THEMES_SAVED(projectId),
      STORAGE_KEYS.TRIANGLE_QUESTIONS(projectId),
      STORAGE_KEYS.TRIANGLE_QUESTIONS_SAVED(projectId),
      STORAGE_KEYS.PARTICIPANT_QUESTIONS_BY_PROJECT(projectId),
      STORAGE_KEYS.PARTICIPANT_QUESTIONS_SAVED(projectId),
      STORAGE_KEYS.STORY_QUESTION_BY_PROJECT(projectId),
      STORAGE_KEYS.STORY_QUESTION_CONTENT(projectId),
    ];
    for (const key of keys) {
      localStorage.setItem(key, "stale");
    }

    await publishFormStructureToProject(projectId, {
      questions: [],
      languages: { defaultLanguage: "en", enabledLanguages: ["en"] },
    });

    for (const key of keys) {
      expect(localStorage.getItem(key)).toBeNull();
    }
  });
});
