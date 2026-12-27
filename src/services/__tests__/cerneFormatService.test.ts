import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Project } from "@/types/project";

const mockFrom = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock("@/services/formLanguageService", () => ({
  formLanguageService: {
    getLanguageConfig: vi.fn().mockResolvedValue({ defaultLanguage: "en", enabledLanguages: ["en"] }),
  },
}));

vi.mock("@/hooks/queries/useFormAppearanceQuery", () => ({
  fetchFormAppearance: vi.fn().mockResolvedValue(null),
}));

import {
  exportProjectAsCerne,
  fetchProjectImportMetadata,
  importCerneAsNewProject,
} from "../cerneFormatService";
import { createLocalClient } from "@/lib/localClient";

const templateProject: Project = {
  id: "tpl-1",
  name: "Starter Template",
  description: "Reusable template",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_active: false,
  is_template: true,
  is_event_mode: false,
  activated_at: null,
  expires_at: null,
  is_archived: false,
  lifetime_stories_collected: 0,
  topup_story_capacity: 0,
  user_id: "user-1",
};

describe("cerneFormatService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:mock"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });

  it("reads template_activity_responses when exporting a template project", async () => {
    const queriedTables: string[] = [];
    mockFrom.mockImplementation((table: string) => {
      queriedTables.push(table);
      const resultForTable = (activityId: string) => {
        if (table !== "template_activity_responses") return [];
        if (activityId === "form-builder-questions") {
          return [{ ar_response: [{ id: "sq-1", type: "story-question", label: "Template prompt" }] }];
        }
        if (activityId === "form-languages") {
          return [{ ar_response: { defaultLanguage: "en", enabledLanguages: ["en"] } }];
        }
        return [];
      };
      let capturedActivity = "";
      const chain = {
        select: () => chain,
        eq: (col: string, val: string) => {
          if (col === "ar_activity_id") capturedActivity = val;
          return chain;
        },
        order: () => chain,
        limit: () => Promise.resolve({ data: resultForTable(capturedActivity), error: null }),
      };
      return chain;
    });

    const exported = await exportProjectAsCerne(templateProject);
    expect(queriedTables).toContain("template_activity_responses");
    expect(exported.type).toBe("cerne.template");
    expect(exported.prompt.question).toBe("Template prompt");
  });

  it("formats ZodError into a readable message on export failure", async () => {
    const regularProject: Project = { ...templateProject, id: "proj-1", is_template: false };
    await expect(
      exportProjectAsCerne(
        regularProject,
        [{ id: "sq-1", type: "story-question", label: "a".repeat(1200) }],
        { defaultLanguage: "en", enabledLanguages: ["en"] }
      )
    ).rejects.toThrow(/Cannot export form \(prompt\.question:/);
  });

  it("exports a regular project as cerne.template reading from activity_responses and using slug filename", async () => {
    const queriedTables: string[] = [];
    let downloadedName = "";
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadedName = this.download;
      });

    mockFrom.mockImplementation((table: string) => {
      queriedTables.push(table);
      let capturedActivity = "";
      const chain = {
        select: () => chain,
        eq: (col: string, val: string) => {
          if (col === "ar_activity_id") capturedActivity = val;
          return chain;
        },
        order: () => chain,
        limit: () =>
          Promise.resolve({
            data:
              table === "activity_responses" && capturedActivity === "form-builder-questions"
                ? [{ ar_response: [{ id: "sq-1", type: "story-question", label: "Regular prompt" }] }]
                : [],
            error: null,
          }),
      };
      return chain;
    });

    const regularProject: Project = {
      ...templateProject,
      id: "proj-regular",
      name: "My Regular Project",
      is_template: false,
    };

    try {
      const longSlug = `-${"a".repeat(84)}-`;
      const exported = await exportProjectAsCerne(regularProject, undefined, undefined, {
        asTemplate: true,
        templateMeta: {
          slug: longSlug,
          version: "1.1.0",
          coAuthors: [{ name: "Ada" }],
        },
        designNotes: "Why these sliders",
      });

      expect(queriedTables).toContain("activity_responses");
      expect(queriedTables).not.toContain("template_activity_responses");
      expect(exported.type).toBe("cerne.template");
      if (exported.type === "cerne.template") {
        expect(exported.template.slug).toBe(longSlug);
        expect(exported.template.version).toBe("1.1.0");
        expect(exported.template.coAuthors).toEqual([{ name: "Ada" }]);
      }
      expect(exported.designNotes).toBe("Why these sliders");
      expect(downloadedName).toBe(`${longSlug}.cerne`);
    } finally {
      clickSpy.mockRestore();
    }
  });

  it("fetchProjectImportMetadata reads saved metadata from the matching table", async () => {
    const queriedTables: string[] = [];
    mockFrom.mockImplementation((table: string) => {
      queriedTables.push(table);
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () =>
          Promise.resolve({
            data:
              table === "template_activity_responses"
                ? [{ ar_response: { derivedFromTemplate: "tpl-saved", templateVersion: "2.0.0" } }]
                : [{ ar_response: { derivedFromTemplate: "proj-saved", templateVersion: "1.0.1" } }],
            error: null,
          }),
      };
      return chain;
    });

    const regularMeta = await fetchProjectImportMetadata("proj-1", false);
    expect(regularMeta).toEqual({ derivedFromTemplate: "proj-saved", templateVersion: "1.0.1" });
    expect(queriedTables).toEqual(["activity_responses"]);

    queriedTables.length = 0;
    const templateMeta = await fetchProjectImportMetadata("tpl-1", true);
    expect(templateMeta).toEqual({ derivedFromTemplate: "tpl-saved", templateVersion: "2.0.0" });
    expect(queriedTables).toEqual(["template_activity_responses"]);
  });

  it("emits SIGNED_OUT via apiFetch when /api/forms/import returns 401", async () => {
    const events: string[] = [];
    const { data: { subscription } } = createLocalClient().auth.onAuthStateChange((event) => {
      events.push(event);
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Workspace locked" }), { status: 401 })
      )
    );

    try {
      await expect(
        importCerneAsNewProject({
          projectName: "Imported",
          cerne: {
            schemaVersion: "1.0.0",
            type: "cerne.form",
            metadata: { title: "Imported", language: "en", tags: [] },
            prompt: { question: "What happened?", titleRequired: true },
            signifiers: [],
            demographics: [],
          },
        })
      ).rejects.toThrow("Workspace locked");
      expect(events).toContain("SIGNED_OUT");
    } finally {
      subscription.unsubscribe();
      vi.unstubAllGlobals();
    }
  });
});
