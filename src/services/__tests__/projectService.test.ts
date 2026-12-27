import { describe, it, expect, vi } from "vitest";

const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
const single = vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST116", message: "0 rows" } });

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: () => ({
            maybeSingle,
            single,
          }),
        }),
      }),
    }),
  },
}));

import { fetchProjectById } from "../projectService";

describe("fetchProjectById", () => {
  it("uses maybeSingle and returns null without error when project is missing", async () => {
    const result = await fetchProjectById("missing-project-id");
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    expect(single).not.toHaveBeenCalled();
    expect(result).toEqual({ data: null, error: null });
  });
});
