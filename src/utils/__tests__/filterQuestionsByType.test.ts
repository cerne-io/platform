import { describe, it, expect } from "vitest";
import { filterQuestionsByType } from "../filterQuestionsByType";

describe("filterQuestionsByType", () => {
  const sliders = [{ id: 1, theme: "T", question: "Q", leftLabel: "L", rightLabel: "R" }];
  const triangles = [{ id: 1, theme: "T", question: "Q", topLabel: "A", bottomLeftLabel: "B", bottomRightLabel: "C" }];

  it("returns empty arrays for both sliders and triangles when questionType is 'none'", () => {
    expect(filterQuestionsByType(sliders, triangles, "none")).toEqual({
      sliderQuestions: [],
      triangleQuestions: [],
    });
  });
});
