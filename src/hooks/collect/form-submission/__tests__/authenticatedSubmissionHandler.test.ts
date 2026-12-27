import { describe, it, expect, vi, beforeEach } from "vitest";
import { submitAuthenticatedForm } from "../authenticatedSubmissionHandler";
import { submitAuthenticatedStory } from "../storyOperations";
import type { StoryData } from "../types";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
    },
  },
}));

vi.mock("../storyOperations", () => ({
  submitAuthenticatedStory: vi.fn().mockResolvedValue("story-1"),
}));

describe("submitAuthenticatedForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sanitizes responses without mutating caller input", async () => {
    const input: StoryData = {
      projectId: "10000000-0000-0000-0000-000000000001",
      title: "<b>Title</b>",
      text: "Story <script>alert(1)</script>body",
      emotionalResponse: "<i>Calm</i>",
      sliderResponses: [
        {
          questionId: 1,
          questionText: "<b>Slider Q</b>",
          value: 50,
          responseType: "answered",
          leftLabel: "<b>Low</b>",
          rightLabel: "<i>High</i>",
        },
      ],
      participantResponses: [
        {
          questionId: "role",
          questionText: "<b>Role</b>",
          choiceId: "eng",
          choiceText: "<script>x</script>Engineering",
        },
      ],
    };

    const ok = await submitAuthenticatedForm(input);
    expect(ok).toBe(true);

    // Caller object stays untouched
    expect(input.title).toBe("<b>Title</b>");
    expect(input.sliderResponses?.[0].questionText).toBe("<b>Slider Q</b>");
    expect(input.participantResponses?.[0].choiceText).toBe("<script>x</script>Engineering");

    // Downstream save receives sanitized values across all fields
    expect(submitAuthenticatedStory).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Title",
        text: "Story body",
        emotionalResponse: "Calm",
        sliderResponses: [
          expect.objectContaining({
            questionText: "Slider Q",
            leftLabel: "Low",
            rightLabel: "High",
          }),
        ],
        participantResponses: [
          expect.objectContaining({
            questionText: "Role",
            choiceText: "Engineering",
          }),
        ],
      }),
      input.projectId,
      "user-1"
    );
  });
});
