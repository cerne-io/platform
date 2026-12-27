import { describe, it, expect, vi, beforeEach } from "vitest";
import { getSliderQuestionsWithSync } from "../sliderQuestionsSyncService";
import { getTriangleQuestionsWithSync } from "../triangleQuestionsSyncService";
import { fetchActivityResponse, saveActivityResponse, isAuthenticated } from "@/services/supabaseSync/operations";
import { STORAGE_KEYS } from "@/services/constants/storageKeys";

vi.mock("@/services/supabaseSync/operations", () => ({
  fetchActivityResponse: vi.fn(),
  saveActivityResponse: vi.fn(),
  isAuthenticated: vi.fn(),
}));

describe("empty signifiers sync", () => {
  const projectId = "proj-empty-1";

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(isAuthenticated).mockResolvedValue(true);
  });

  it("keeps explicit empty slider and triangle arrays from DB and clears stale localStorage", async () => {
    localStorage.setItem(
      STORAGE_KEYS.SLIDER_THEMES(projectId),
      JSON.stringify([{ id: 1, theme: "Old", question: "Old?", leftLabel: "L", rightLabel: "R" }])
    );
    localStorage.setItem(STORAGE_KEYS.SLIDER_THEMES_SAVED(projectId), "true");
    localStorage.setItem(
      STORAGE_KEYS.TRIANGLE_QUESTIONS(projectId),
      JSON.stringify([{ id: 1, theme: "Old", question: "Old?", topLabel: "T", bottomLeftLabel: "L", bottomRightLabel: "R" }])
    );

    vi.mocked(fetchActivityResponse).mockImplementation(async (_pid, _phase, _step, activity) => {
      if (activity === "slider-questions") return [];
      if (activity === "triangle-questions") return { triangleQuestions: [] };
      return null;
    });

    const sliders = await getSliderQuestionsWithSync(projectId);
    const triangles = await getTriangleQuestionsWithSync(projectId);

    expect(sliders).toEqual([]);
    expect(triangles).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEYS.SLIDER_THEMES(projectId))).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.SLIDER_THEMES_SAVED(projectId))).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.TRIANGLE_QUESTIONS(projectId))).toBeNull();
    expect(saveActivityResponse).not.toHaveBeenCalled();
  });
});
