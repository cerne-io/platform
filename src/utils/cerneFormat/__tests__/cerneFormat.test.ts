import { describe, it, expect } from "vitest";
import {
  CERNE_SCHEMA_VERSION,
  CerneFileSchema,
  MAX_CERNE_FILE_BYTES,
  parseCerneJsonString,
} from "../schema";
import {
  deserializeCerneFileToForm,
  reconstructBuilderQuestionsFromFormData,
  serializeFormToCerneFile,
  type MapperBuilderQuestion,
} from "../mapper";

describe("cerneFormat schema & mapper", () => {
  const sampleConversation1Json = {
    schemaVersion: "1.0.0",
    type: "cerne.form",
    exportedAt: "2026-12-22T22:00:00Z",
    metadata: {
      id: "frm_01J9X_UNTRUSTED",
      title: "Team AI Adoption Inquiry",
      description: "Exploring how teams experience new AI workflows.",
      language: "en",
      author: { name: "Augusto Cuginotti", organization: "Cerne" },
      license: "CC-BY-4.0",
      tags: ["ai-adoption", "change"],
    },
    settings: {
      allowAudio: true,
      allowText: true,
      consentText: "Your story will be anonymized before analysis.",
    },
    prompt: {
      question: "Think of a recent moment when AI helped or hindered your work. What happened?",
      placeholder: "Share a specific experience...",
      titleRequired: true,
    },
    signifiers: [
      {
        id: "sig_1",
        type: "triangle",
        label: "In this story, the outcome was driven mostly by...",
        required: true,
        allowNA: true,
        vertices: {
          top: "Clear leadership",
          left: "Tool capability",
          right: "Peer support",
        },
      },
      {
        id: "sig_2",
        type: "slider",
        label: "This experience felt...",
        required: true,
        allowNA: false,
        poles: {
          left: "Completely improvised",
          right: "Strictly scripted",
        },
      },
      {
        id: "sig_3",
        type: "single_select",
        label: "How often does this happen?",
        required: false,
        options: [
          { id: "opt_1", label: "Daily" },
          { id: "opt_2", label: "Weekly" },
          { id: "opt_3", label: "Rarely" },
        ],
      },
    ],
    demographics: [
      {
        id: "demo_1",
        type: "single_select",
        label: "Role",
        required: false,
        options: [
          { id: "r_1", label: "Individual Contributor" },
          { id: "r_2", label: "Manager" },
          { id: "r_3", label: "Executive" },
        ],
      },
    ],
  };

  it("parses minimal bot-generated cerne.form JSON and regenerates IDs", () => {
    const parsed = parseCerneJsonString(JSON.stringify(sampleConversation1Json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const form = deserializeCerneFileToForm(parsed.data);
    expect(form.title).toBe("Team AI Adoption Inquiry");
    expect(form.questionType).toBe("both");
    expect(form.questions).toHaveLength(5);
    expect(form.questions.every((q) => q.id !== "frm_01J9X_UNTRUSTED" && q.id !== "sig_1")).toBe(true);
    expect(form.questions.find((q) => q.type === "participant-questions")?.includePreferNotToSay).toBe(true);
    expect(form.importMetadata?.settings?.consentText).toBe("Your story will be anonymized before analysis.");
  });

  it("round-trips multi-language forms and strips logoUrl", () => {
    const questions: MapperBuilderQuestion[] = [
      {
        id: "story-1",
        type: "story-question",
        label: "Share a moment",
        placeholder: "Describe it...",
        required: true,
        translations: { "pt-BR": { label: "Compartilhe um momento" } },
      },
      {
        id: "emo-1",
        type: "emotional-response",
        label: "How did you feel?",
        required: true,
        options: [
          { id: "e1", label: "Excited", translations: { "pt-BR": "Animado" } },
          { id: "e2", label: "Worried", translations: { "pt-BR": "Preocupado" } },
        ],
        translations: { "pt-BR": { label: "Como você se sentiu?" } },
      },
      {
        id: "slider-1",
        type: "slider",
        label: "Pace of change",
        theme: "Velocity",
        required: true,
        sliderConfig: { leftLabel: "Slow", rightLabel: "Fast", min: 0, max: 100, step: 5, defaultValue: 40 },
        translations: { "pt-BR": { label: "Ritmo", theme: "Velocidade", leftLabel: "Lento", rightLabel: "Rápido" } },
      },
      {
        id: "tri-1",
        type: "triangle",
        label: "Decision driver",
        theme: "Agency",
        required: true,
        triangleConfig: { topLabel: "Data", bottomLeftLabel: "Intuition", bottomRightLabel: "Policy", defaultX: 50, defaultY: 66.67 },
        translations: { "pt-BR": { label: "Fator", topLabel: "Dados", bottomLeftLabel: "Intuição", bottomRightLabel: "Política" } },
      },
      {
        id: "chk-1",
        type: "checkboxes",
        label: "Tools used",
        required: false,
        options: [
          { id: "c1", label: "Docs" },
          { id: "c2", label: "Chat" },
        ],
      },
      {
        id: "part-1",
        type: "participant-questions",
        label: "Department",
        required: false,
        includePreferNotToSay: true,
        options: [
          { id: "d1", label: "Product" },
          { id: "d2", label: "Ops" },
        ],
      },
    ];

    const exported = serializeFormToCerneFile({
      title: "AI Retrospective",
      description: "Quarterly check-in",
      isTemplate: false,
      questions,
      languages: { defaultLanguage: "en", enabledLanguages: ["en", "pt-BR"] },
      appearance: {
        backgroundColor: "#112233",
        logoUrl: "https://private-bucket.example.com/secret-logo.png",
        headerText: { en: "Welcome", "pt-BR": "Bem-vindo" },
        subheaderText: "Share freely",
      },
    });

    expect(exported.schemaVersion).toBe(CERNE_SCHEMA_VERSION);
    expect(JSON.stringify(exported)).not.toContain("secret-logo.png");
    expect(exported.appearance?.backgroundColor).toBe("#112233");

    const reparsed = parseCerneJsonString(JSON.stringify(exported));
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;

    const imported = deserializeCerneFileToForm(reparsed.data);
    expect(imported.languages).toEqual({ defaultLanguage: "en", enabledLanguages: ["en", "pt-BR"] });
    expect(imported.questions).toHaveLength(6);
    expect(imported.questions[0].translations?.["pt-BR"]?.label).toBe("Compartilhe um momento");
    expect(imported.questions[1].type).toBe("emotional-response");
    expect(imported.questions[2].sliderConfig?.step).toBe(5);
    expect(imported.questions[3].triangleConfig?.defaultY).toBe(66.67);
    expect(imported.questions[4].type).toBe("checkboxes");
    expect(imported.questions[5].type).toBe("participant-questions");
    expect(imported.appearance?.logoUrl).toBe("");
    expect(imported.questions.map((q) => q.id)).not.toContain("slider-1");
  });

  it("validates cerne.template and rejects unsafe URLs, bad hex colors, oversized payloads, and extra keys", () => {
    const oversized = JSON.stringify({
      ...sampleConversation1Json,
      designNotes: "x".repeat(MAX_CERNE_FILE_BYTES),
    });
    const overRes = parseCerneJsonString(oversized);
    expect(overRes.ok).toBe(false);
    if (!overRes.ok) expect(overRes.error).toContain("250 KB");

    const badJson = parseCerneJsonString("{not json");
    expect(badJson.ok).toBe(false);

    const badVersion = parseCerneJsonString(JSON.stringify({ ...sampleConversation1Json, schemaVersion: "2.0.0" }));
    expect(badVersion.ok).toBe(false);

    const xssTemplate = {
      ...sampleConversation1Json,
      type: "cerne.template",
      template: {
        slug: "unsafe-template",
        version: "1.0.0",
        sourceUrl: "javascript:alert(1)",
        coAuthors: [{ name: "Eve", url: "data:text/html,<script>alert(1)</script>" }],
      },
    };
    expect(CerneFileSchema.safeParse(xssTemplate).success).toBe(false);

    const badHex = {
      ...sampleConversation1Json,
      appearance: { backgroundColor: "red;background:url(evil)" },
    };
    expect(CerneFileSchema.safeParse(badHex).success).toBe(false);

    const invertedSlider = {
      ...sampleConversation1Json,
      signifiers: [
        {
          id: "sig_bad_1",
          type: "slider",
          label: "Inverted",
          poles: { left: "A", right: "B" },
          min: 100,
          max: 0,
        },
      ],
    };
    expect(CerneFileSchema.safeParse(invertedSlider).success).toBe(false);

    const outOfRangeDefault = {
      ...sampleConversation1Json,
      signifiers: [
        {
          id: "sig_bad_2",
          type: "slider",
          label: "Out of range",
          poles: { left: "A", right: "B" },
          min: 0,
          max: 100,
          defaultValue: 150,
        },
      ],
    };
    expect(CerneFileSchema.safeParse(outOfRangeDefault).success).toBe(false);

    const smuggled = CerneFileSchema.parse({
      ...sampleConversation1Json,
      isAdmin: true,
      user_id: "attacker-id",
      workspaceId: "ws-evil",
    });
    expect("isAdmin" in smuggled).toBe(false);
    expect("user_id" in smuggled).toBe(false);
    expect("workspaceId" in smuggled).toBe(false);
  });

  it("reconstructs legacy form data without formBuilderQuestions", () => {
    const rebuilt = reconstructBuilderQuestionsFromFormData(
      {
        storyQuestion: { en: "Tell a story", es: "Cuenta una historia" },
        sliderQuestions: [{ id: 1, theme: "Trust", question: "Level?", leftLabel: "Low", rightLabel: "High" }],
      },
      "en"
    );
    expect(rebuilt).toHaveLength(2);
    expect(rebuilt[0].translations?.es?.label).toBe("Cuenta una historia");
    expect(rebuilt[1].type).toBe("slider");
  });

  it("serializes explicit templateMeta and designNotes, omits blank optionals, and rejects invalid slug/URL", () => {
    const baseQuestions: MapperBuilderQuestion[] = [
      { id: "sq-1", type: "story-question", label: "Share a moment", required: true },
    ];

    const exported = serializeFormToCerneFile({
      title: "Team Retro",
      isTemplate: true,
      questions: baseQuestions,
      templateMeta: {
        slug: "  team-retro  ",
        version: " 2.0.0 ",
        sourceUrl: "   ",
        facilitationNotes: "  Run for 30 minutes.  ",
        coAuthors: [
          { name: "  Ada  ", organization: "  ", url: "https://example.com/ada" },
          { name: "   ", organization: "Ignored Org" },
        ],
      },
      designNotes: "  Focus on agency.  ",
    });

    expect(exported.type).toBe("cerne.template");
    if (exported.type !== "cerne.template") return;
    expect(exported.template.slug).toBe("team-retro");
    expect(exported.template.version).toBe("2.0.0");
    expect(exported.template.sourceUrl).toBeUndefined();
    expect(exported.template.facilitationNotes).toBe("Run for 30 minutes.");
    expect(exported.template.coAuthors).toEqual([{ name: "Ada", url: "https://example.com/ada" }]);
    expect(exported.designNotes).toBe("Focus on agency.");

    expect(() =>
      serializeFormToCerneFile({
        title: "Team Retro",
        isTemplate: true,
        questions: baseQuestions,
        templateMeta: { slug: "Invalid Slug!", version: "1.0.0" },
      })
    ).toThrow();

    expect(() =>
      serializeFormToCerneFile({
        title: "Team Retro",
        isTemplate: true,
        questions: baseQuestions,
        templateMeta: { slug: "team-retro", version: "1.0.0", sourceUrl: "javascript:alert(1)" },
      })
    ).toThrow();
  });

  it("clears stored importMetadata when explicit templateMeta and empty designNotes are passed", () => {
    const exported = serializeFormToCerneFile({
      title: "Team Retro",
      isTemplate: true,
      questions: [{ id: "sq-1", type: "story-question", label: "Share a moment", required: true }],
      importMetadata: {
        derivedFromTemplate: "old-slug",
        templateVersion: "0.9.0",
        sourceUrl: "https://old.example.com",
        facilitationNotes: "Old facilitation notes",
        designNotes: "Old design notes",
        coAuthors: [{ name: "Old Author" }],
      },
      templateMeta: {
        slug: "clean-slug",
        version: "1.0.0",
        coAuthors: [],
      },
      designNotes: "",
    });

    expect(exported.type).toBe("cerne.template");
    if (exported.type !== "cerne.template") return;
    expect(exported.template.slug).toBe("clean-slug");
    expect(exported.template.version).toBe("1.0.0");
    expect(exported.template.sourceUrl).toBeUndefined();
    expect(exported.template.facilitationNotes).toBeUndefined();
    expect(exported.template.coAuthors).toEqual([]);
    expect(exported.designNotes).toBeUndefined();
  });
});
