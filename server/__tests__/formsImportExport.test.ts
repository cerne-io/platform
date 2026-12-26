import type { PGlite } from "@electric-sql/pglite";
import type { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initDatabase } from "../db/migrate.ts";
import { createApp } from "../index.ts";
import { createPendingImportStore } from "../routes/forms.ts";
import { MAX_CERNE_FILE_BYTES } from "../../src/utils/cerneFormat/schema.ts";

function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  return setCookieHeader.split(";")[0] || "";
}

const sampleCerneForm = {
  schemaVersion: "1.0.0",
  type: "cerne.form",
  metadata: {
    id: "frm_untrusted",
    title: "OSS Imported Inquiry",
    description: "Testing atomic PGlite import.",
    language: "en",
    enabledLanguages: ["en", "pt-BR"],
  },
  prompt: {
    question: "Share a moment of collaboration.",
    placeholder: "What happened?",
    titleRequired: true,
    translations: { "pt-BR": "Compartilhe um momento de colaboração." },
  },
  signifiers: [
    {
      id: "sig_1",
      type: "slider",
      label: "This felt...",
      poles: { left: "Isolated", right: "Connected" },
    },
    {
      id: "sig_2",
      type: "triangle",
      label: "Driven by...",
      vertices: { top: "Trust", left: "Speed", right: "Clarity" },
    },
  ],
  demographics: [
    {
      id: "demo_1",
      type: "single_select",
      label: "Role",
      includePreferNotToSay: true,
      options: [
        { id: "r1", label: "Maker" },
        { id: "r2", label: "Lead" },
      ],
    },
  ],
  appearance: {
    backgroundColor: "#f0f4f8",
    headerText: "Team Stories",
    subheaderText: "Share anonymously.",
  },
};

describe("OSS /api/forms/import route", () => {
  const openDbs: PGlite[] = [];

  async function setup(options: Parameters<typeof createApp>[1] = {}): Promise<{
    db: PGlite;
    app: Hono;
  }> {
    const db = await initDatabase(undefined, { seedSampleProject: false });
    openDbs.push(db);
    const app = await createApp(db, { isProduction: false, ...options });
    return { db, app };
  }

  afterEach(async () => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) await db.close();
    }
  });

  it("enforces admin auth when ADMIN_PASSWORD is configured", async () => {
    const { app } = await setup({ adminPassword: "secret-password" });
    const unauth = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cerne: sampleCerneForm }),
    });
    expect(unauth.status).toBe(401);

    const login = await app.request("/api/auth/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "secret-password" }),
    });
    const cookie = extractCookiePair(login.headers.get("set-cookie"));

    const authed = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ cerne: sampleCerneForm }),
    });
    expect(authed.status).toBe(201);
  });

  it("rejects oversized payloads, bad JSON, and schema violations", async () => {
    const { app } = await setup();

    const oversized = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cerne: { ...sampleCerneForm, designNotes: "a".repeat(MAX_CERNE_FILE_BYTES + 1000) },
      }),
    });
    expect(oversized.status).toBe(413);

    const badJson = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    });
    expect(badJson.status).toBe(400);

    const xss = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cerne: {
          ...sampleCerneForm,
          type: "cerne.template",
          template: {
            slug: "bad-template",
            version: "1.0.0",
            sourceUrl: "javascript:alert(1)",
          },
        },
      }),
    });
    expect(xss.status).toBe(422);
  });

  it("atomically creates project + activity_responses readable by get_public_form_config and supports replacing targetProjectId", async () => {
    const { db, app } = await setup();

    const res = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cerne: sampleCerneForm, projectName: "Custom Name" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { project: { id: string; name: string } };
    expect(body.project.name).toBe("Custom Name");

    await db.query(
      `INSERT INTO public.form_identifiers (fi_project_id, form_id) VALUES ($1::uuid, 'test-form-1')`,
      [body.project.id]
    );
    const pub = await db.query<{ ar_activity_id: string }>(
      `SELECT ar_activity_id FROM public.get_public_form_config('test-form-1')`
    );
    const activityIds = pub.rows.map((r) => r.ar_activity_id);
    expect(activityIds).toContain("form-builder-questions");
    expect(activityIds).toContain("slider-questions");
    expect(activityIds).toContain("triangle-questions");
    expect(activityIds).toContain("participant-questions");
    expect(activityIds).toContain("story-question");

    // Replacing non-existent project returns 404
    const missing = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cerne: sampleCerneForm,
        targetProjectId: "00000000-0000-0000-0000-000000009999",
      }),
    });
    expect(missing.status).toBe(404);

    // Replacing existing project returns 200 and updates question-type to 'none'
    const replaceRes = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cerne: { ...sampleCerneForm, signifiers: [] },
        targetProjectId: body.project.id,
      }),
    });
    expect(replaceRes.status).toBe(200);

    const qt = await db.query<{ ar_response: { questionType: string } }>(
      `SELECT ar_response FROM public.activity_responses
       WHERE ar_project_id = $1::uuid AND ar_phase_id = 'design' AND ar_step_id = 'questions' AND ar_activity_id = 'question-type'`,
      [body.project.id]
    );
    expect(qt.rows[0]?.ar_response.questionType).toBe("none");
  });

  it("rejects importing directly into a template project with 400 and leaves template untouched", async () => {
    const { db, app } = await setup();
    const tpl = await db.query<{ id: string }>(
      `INSERT INTO public.projects (user_id, name, description, is_template)
       VALUES (auth.uid(), 'Starter Template', 'Untouched template', true)
       RETURNING id`
    );
    const templateId = tpl.rows[0].id;

    const res = await app.request("/api/forms/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cerne: sampleCerneForm, targetProjectId: templateId }),
    });
    expect(res.status).toBe(400);

    const rows = await db.query(
      `SELECT 1 FROM public.activity_responses WHERE ar_project_id = $1::uuid`,
      [templateId]
    );
    expect(rows.rows).toHaveLength(0);
  });

  it("consumes pending-import tokens once and requires admin auth", async () => {
    const pendingImports = createPendingImportStore();
    const token = pendingImports.queue(JSON.stringify(sampleCerneForm));
    const { app } = await setup({ adminPassword: "secret-password", pendingImports });

    const unauth = await app.request(`/api/forms/pending-import/${token}`);
    expect(unauth.status).toBe(401);

    const login = await app.request("/api/auth/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "secret-password" }),
    });
    const cookie = extractCookiePair(login.headers.get("set-cookie"));

    const first = await app.request(`/api/forms/pending-import/${token}`, {
      headers: { cookie },
    });
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { rawText: string };
    expect(JSON.parse(firstBody.rawText).metadata.title).toBe("OSS Imported Inquiry");

    // Single-use: second request must 404
    const second = await app.request(`/api/forms/pending-import/${token}`, {
      headers: { cookie },
    });
    expect(second.status).toBe(404);

    const badToken = await app.request("/api/forms/pending-import/not-a-uuid", {
      headers: { cookie },
    });
    expect(badToken.status).toBe(404);
  });

  it("enforces size limits, max-queue eviction, and TTL expiry in createPendingImportStore", () => {
    vi.useFakeTimers();
    try {
      const store = createPendingImportStore();

      expect(() => store.queue("")).toThrow("empty");
      expect(() => store.queue("x".repeat(MAX_CERNE_FILE_BYTES + 1))).toThrow("250 KB");

      const tokens = Array.from({ length: 11 }, (_, i) => store.queue(`{"n":${i}}`));
      expect(store.consume(tokens[0])).toBeNull();
      expect(store.consume(tokens[10])).toBe('{"n":10}');

      const expiring = store.queue('{"exp":true}');
      vi.advanceTimersByTime(10 * 60 * 1000 + 1);
      expect(store.consume(expiring)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("atomically publishes form structures via POST /api/forms/publish", async () => {
    const { db, app } = await setup({ adminPassword: "publish-password" });
    const proj = await db.query<{ id: string }>(
      `INSERT INTO public.projects (user_id, name, description, is_template)
       VALUES (auth.uid(), 'Publish Project', 'Testing /publish', false)
       RETURNING id`
    );
    const projectId = proj.rows[0].id;
    await db.query(
      `INSERT INTO public.form_identifiers (fi_project_id, form_id) VALUES ($1::uuid, 'publish-form-1')`,
      [projectId]
    );

    const payload = {
      projectId,
      languages: { defaultLanguage: "en", enabledLanguages: ["en"] },
      saveLanguages: true,
      questions: [
        { id: "sq-1", type: "story-question", label: "What happened?" },
        {
          id: "sl-1",
          type: "slider",
          label: "Clarity",
          sliderConfig: { leftLabel: "Low", rightLabel: "High", min: 0, max: 100, step: 1 },
        },
      ],
    };

    const unauth = await app.request("/api/forms/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(unauth.status).toBe(401);

    const login = await app.request("/api/auth/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "publish-password" }),
    });
    const cookie = extractCookiePair(login.headers.get("set-cookie"));

    const missing = await app.request("/api/forms/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({
        ...payload,
        projectId: "00000000-0000-0000-0000-000000009999",
      }),
    });
    expect(missing.status).toBe(404);

    const ok = await app.request("/api/forms/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify(payload),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ status: "published" });

    const pub = await db.query<{ ar_activity_id: string; ar_response: Record<string, unknown> }>(
      `SELECT ar_activity_id, ar_response FROM public.get_public_form_config('publish-form-1')`
    );
    const activityIds = pub.rows.map((r) => r.ar_activity_id);
    expect(activityIds).toContain("form-builder-questions");
    expect(activityIds).toContain("slider-questions");
    expect(activityIds).toContain("story-question");
    const sqRow = pub.rows.find((r) => r.ar_activity_id === "story-question");
    expect(sqRow?.ar_response).toEqual({
      storyQuestion: "What happened?",
      question: "What happened?",
    });

    // Malformed question rejected with 400
    const badQuestion = await app.request("/api/forms/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({
        ...payload,
        questions: [{ id: "bad", type: "unknown-type", label: 123 }],
      }),
    });
    expect(badQuestion.status).toBe(400);

    // Template project rejected with 400
    const tpl = await db.query<{ id: string }>(
      `INSERT INTO public.projects (user_id, name, description, is_template)
       VALUES (auth.uid(), 'Template Project', 'Protected', true)
       RETURNING id`
    );
    const tplRes = await app.request("/api/forms/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ ...payload, projectId: tpl.rows[0].id }),
    });
    expect(tplRes.status).toBe(400);
    const tplRows = await db.query(
      `SELECT 1 FROM public.activity_responses WHERE ar_project_id = $1::uuid`,
      [tpl.rows[0].id]
    );
    expect(tplRows.rows).toHaveLength(0);
  });
});
