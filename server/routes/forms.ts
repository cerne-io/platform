import type { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CerneFileSchema,
  MAX_CERNE_FILE_BYTES,
  parseCerneJsonString,
} from "../../src/utils/cerneFormat/schema.ts";
import {
  deriveLegacyActivityPayloads,
  deserializeCerneFileToForm,
  type MapperBuilderQuestion,
  type MapperProjectLanguages,
} from "../../src/utils/cerneFormat/mapper.ts";

const MAX_HTTP_BODY_BYTES = 256 * 1024;
const PENDING_IMPORT_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_IMPORTS = 10;
const uuidSchema = z.string().uuid();

export interface PendingImportStore {
  queue: (rawText: string) => string;
  consume: (token: string) => string | null;
}

export function createPendingImportStore(): PendingImportStore {
  const entries = new Map<string, { rawText: string; expiresAt: number }>();

  const prune = (now: number): void => {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(key);
    }
  };

  return {
    queue(rawText: string): string {
      const byteLength = new TextEncoder().encode(rawText).byteLength;
      if (byteLength === 0 || byteLength > MAX_CERNE_FILE_BYTES) {
        throw new Error(
          byteLength === 0
            ? "The selected file is empty."
            : "File exceeds the 250 KB limit."
        );
      }
      const now = Date.now();
      prune(now);
      while (entries.size >= MAX_PENDING_IMPORTS) {
        const oldestKey = entries.keys().next().value;
        if (!oldestKey) break;
        entries.delete(oldestKey);
      }
      const token = randomUUID();
      entries.set(token, { rawText, expiresAt: now + PENDING_IMPORT_TTL_MS });
      return token;
    },
    consume(token: string): string | null {
      if (!uuidSchema.safeParse(token).success) return null;
      const now = Date.now();
      prune(now);
      const entry = entries.get(token);
      if (!entry) return null;
      entries.delete(token);
      return entry.rawText;
    },
  };
}

const jsonImportBodySchema = z.object({
  cerne: z.unknown(),
  projectName: z.string().trim().min(1).max(150).optional(),
  projectDescription: z.string().trim().max(1000).optional(),
  targetProjectId: uuidSchema.optional(),
});

const publishQuestionSchema = z
  .object({
    id: z.string().min(1).max(128),
    type: z.enum([
      "story-question",
      "emotional-response",
      "slider",
      "triangle",
      "participant-questions",
      "multiple-choice",
      "checkboxes",
    ]),
    label: z.string().max(2000),
  })
  .passthrough();

const publishFormBodySchema = z.object({
  projectId: uuidSchema,
  questions: z.array(publishQuestionSchema).max(200),
  languages: z.object({
    defaultLanguage: z.string().min(1).max(32),
    enabledLanguages: z.array(z.string().min(1).max(32)).min(1).max(20),
  }),
  saveLanguages: z.boolean().optional(),
  appearance: z.record(z.unknown()).optional(),
  importMetadata: z.record(z.unknown()).optional(),
});

async function upsertActivity(
  tx: { query: PGlite["query"] },
  projectId: string,
  phaseId: string,
  stepId: string,
  activityId: string,
  responseData: unknown
): Promise<void> {
  await tx.query(
    `INSERT INTO public.activity_responses (
       ar_project_id, ar_phase_id, ar_step_id, ar_activity_id, ar_response, updated_at
     ) VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::jsonb, now())
     ON CONFLICT (ar_project_id, ar_phase_id, ar_step_id, ar_activity_id)
     DO UPDATE SET ar_response = EXCLUDED.ar_response, updated_at = now()`,
    [projectId, phaseId, stepId, activityId, JSON.stringify(responseData ?? {})]
  );
}

async function writeFormActivities(
  tx: { query: PGlite["query"] },
  projectId: string,
  opts: {
    questions: MapperBuilderQuestion[];
    languages: MapperProjectLanguages;
    saveLanguages: boolean;
    appearance?: unknown;
    importMetadata?: unknown;
  }
): Promise<void> {
  const derived = deriveLegacyActivityPayloads(opts.questions, opts.languages);

  if (opts.saveLanguages) {
    await upsertActivity(tx, projectId, "build", "form-appearance", "form-languages", opts.languages);
  }
  await upsertActivity(tx, projectId, "design", "form-builder", "form-builder-questions", opts.questions);
  await upsertActivity(tx, projectId, "collection", "public-form", "form-builder-questions", opts.questions);

  if (derived.storyQuestion !== null) {
    await upsertActivity(tx, projectId, "design", "story-question", "story-questions", {
      story_question: derived.storyQuestion,
    });
    await upsertActivity(tx, projectId, "collection", "story-questions", "story-questions", {
      question: derived.storyQuestion,
    });
    await upsertActivity(tx, projectId, "collection", "public-form", "story-question", {
      storyQuestion: derived.storyQuestion,
      question: derived.storyQuestion,
    });
  }

  await upsertActivity(tx, projectId, "design", "questions", "slider-questions", {
    sliderQuestions: derived.sliderQuestions,
  });
  await upsertActivity(tx, projectId, "collection", "questions", "slider-questions", {
    sliderQuestions: derived.sliderQuestions,
  });
  await upsertActivity(tx, projectId, "collection", "public-form", "slider-questions", {
    sliderQuestions: derived.sliderQuestions,
  });

  await upsertActivity(tx, projectId, "design", "questions", "triangle-questions", {
    triangleQuestions: derived.triangleQuestions,
  });
  await upsertActivity(tx, projectId, "collection", "questions", "triangle-questions", {
    triangleQuestions: derived.triangleQuestions,
  });
  await upsertActivity(tx, projectId, "collection", "public-form", "triangle-questions", {
    triangleQuestions: derived.triangleQuestions,
  });

  await upsertActivity(tx, projectId, "design", "questions", "participant-questions", {
    participantQuestions: derived.participantQuestions,
    includePreferNotToSay: derived.hasAnyOptOut,
  });
  await upsertActivity(
    tx,
    projectId,
    "collection",
    "questions",
    "participant-questions",
    derived.participantQuestions
  );
  await upsertActivity(tx, projectId, "collection", "public-form", "participant-questions", {
    participantQuestions: derived.participantQuestions,
    includePreferNotToSay: derived.hasAnyOptOut,
  });

  await upsertActivity(tx, projectId, "design", "questions", "question-type", {
    questionType: derived.questionType,
  });
  await upsertActivity(tx, projectId, "collection", "public-form", "question-type", {
    questionType: derived.questionType,
  });

  if (opts.appearance && typeof opts.appearance === "object") {
    await upsertActivity(tx, projectId, "build", "form-appearance", "form-appearance-editor", {
      ...(opts.appearance as Record<string, unknown>),
      logoUrl: "",
    });
  }

  if (opts.importMetadata !== undefined) {
    await upsertActivity(
      tx,
      projectId,
      "design",
      "form-import",
      "cerne-import-metadata",
      opts.importMetadata
    );
  }
}

export function createFormsRoutes(
  db: PGlite,
  pendingImports: PendingImportStore = createPendingImportStore()
): Hono {
  const router = new Hono();

  router.get("/pending-import/:token", (c) => {
    const rawText = pendingImports.consume(c.req.param("token"));
    if (rawText === null) {
      return c.json({ error: "Pending import not found or expired." }, 404);
    }
    return c.json({ rawText });
  });

  router.post("/publish", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body." }, 400);
    }

    const parsed = publishFormBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.errors[0]?.message || "Invalid publish payload." },
        400
      );
    }

    const { projectId, questions, languages, saveLanguages, appearance, importMetadata } =
      parsed.data;

    try {
      const outcome = await db.transaction(async (tx): Promise<"ok" | "not_found" | "template"> => {
        const lookup = await tx.query<{ id: string; is_template: boolean }>(
          `SELECT id, is_template FROM public.projects WHERE id = $1::uuid`,
          [projectId]
        );
        if (!lookup.rows[0]) return "not_found";
        if (lookup.rows[0].is_template === true) return "template";

        await tx.query(
          `UPDATE public.projects SET updated_at = now() WHERE id = $1::uuid`,
          [projectId]
        );
        await writeFormActivities(tx, projectId, {
          questions: questions as unknown as MapperBuilderQuestion[],
          languages,
          saveLanguages: Boolean(saveLanguages),
          appearance,
          importMetadata,
        });
        return "ok";
      });

      if (outcome === "not_found") {
        return c.json({ error: "Project not found." }, 404);
      }
      if (outcome === "template") {
        return c.json({ error: "Cannot publish directly to a template project." }, 400);
      }

      return c.json({ status: "published" });
    } catch (err) {
      console.error("[forms] Failed to publish form:", err);
      return c.json({ error: "Could not publish form." }, 500);
    }
  });

  router.post(
    "/import",
    bodyLimit({
      maxSize: MAX_HTTP_BODY_BYTES,
      onError: (c) => c.json({ error: "File exceeds the 250 KB limit." }, 413),
    }),
    async (c) => {
      const contentType = c.req.header("content-type") || "";
      let rawCerne: unknown;
      let projectName: string | undefined;
      let projectDescription: string | undefined;
      let targetProjectId: string | undefined;

      if (contentType.includes("multipart/form-data")) {
        const body = await c.req.parseBody();
        const file = body["file"];
        if (!(file instanceof File)) {
          return c.json({ error: "Missing .cerne file upload." }, 400);
        }
        if (file.size === 0 || file.size > MAX_CERNE_FILE_BYTES) {
          return c.json(
            {
              error:
                file.size === 0
                  ? "The selected file is empty."
                  : "File exceeds the 250 KB limit.",
            },
            file.size > MAX_CERNE_FILE_BYTES ? 413 : 400
          );
        }
        const parsedFile = parseCerneJsonString(await file.text());
        if (!parsedFile.ok) {
          return c.json(
            { error: parsedFile.error, details: parsedFile.fieldErrors },
            parsedFile.error.includes("not valid JSON") || parsedFile.error.includes("empty")
              ? 400
              : 422
          );
        }
        rawCerne = parsedFile.data;
        if (typeof body["projectName"] === "string" && body["projectName"].trim()) {
          projectName = body["projectName"].trim().slice(0, 150);
        }
        if (typeof body["projectDescription"] === "string") {
          projectDescription = body["projectDescription"].trim().slice(0, 1000);
        }
        if (typeof body["targetProjectId"] === "string" && body["targetProjectId"].trim()) {
          const idCheck = uuidSchema.safeParse(body["targetProjectId"].trim());
          if (!idCheck.success) {
            return c.json({ error: "Invalid targetProjectId." }, 400);
          }
          targetProjectId = idCheck.data;
        }
      } else {
        let parsedBody: unknown;
        try {
          parsedBody = await c.req.json();
        } catch {
          return c.json({ error: "File is not valid JSON." }, 400);
        }
        const envelope = jsonImportBodySchema.safeParse(parsedBody);
        if (!envelope.success) {
          return c.json(
            {
              error: "Invalid import request body.",
              details: envelope.error.flatten().fieldErrors,
            },
            400
          );
        }
        rawCerne = envelope.data.cerne;
        projectName = envelope.data.projectName;
        projectDescription = envelope.data.projectDescription;
        targetProjectId = envelope.data.targetProjectId;
      }

      const cerneJson = JSON.stringify(rawCerne ?? null);
      if (new TextEncoder().encode(cerneJson).byteLength > MAX_CERNE_FILE_BYTES) {
        return c.json({ error: "File exceeds the 250 KB limit." }, 413);
      }

      const validated = CerneFileSchema.safeParse(rawCerne);
      if (!validated.success) {
        return c.json(
          {
            error: "This does not look like a valid Cerne form file.",
            details: validated.error.flatten().fieldErrors,
          },
          422
        );
      }

      const deserialized = deserializeCerneFileToForm(validated.data);
      const resolvedName = projectName || deserialized.title;
      const resolvedDesc = projectDescription ?? deserialized.description;

      try {
        const result = await db.transaction(async (tx): Promise<
          | { kind: "ok"; project: Record<string, unknown> }
          | { kind: "not_found" }
          | { kind: "template" }
        > => {
          let projectRow: Record<string, unknown>;

          if (targetProjectId) {
            const lookup = await tx.query<Record<string, unknown>>(
              `SELECT * FROM public.projects WHERE id = $1::uuid`,
              [targetProjectId]
            );
            if (!lookup.rows[0]) {
              return { kind: "not_found" };
            }
            if (lookup.rows[0].is_template === true) {
              return { kind: "template" };
            }
            const existing = await tx.query<Record<string, unknown>>(
              `UPDATE public.projects
               SET updated_at = now()
               WHERE id = $1::uuid
               RETURNING *`,
              [targetProjectId]
            );
            projectRow = existing.rows[0];
          } else {
            const created = await tx.query<Record<string, unknown>>(
              `INSERT INTO public.projects (user_id, name, description, is_template)
               VALUES (auth.uid(), $1::text, $2::text, false)
               RETURNING *`,
              [resolvedName, resolvedDesc]
            );
            projectRow = created.rows[0];
          }

          await writeFormActivities(tx, String(projectRow.id), {
            questions: deserialized.questions,
            languages: deserialized.languages,
            saveLanguages: true,
            appearance: deserialized.appearance,
            importMetadata: deserialized.importMetadata,
          });

          return { kind: "ok", project: projectRow };
        });

        if (result.kind === "not_found") {
          return c.json({ error: "Target project not found." }, 404);
        }
        if (result.kind === "template") {
          return c.json({ error: "Cannot import directly into a template project." }, 400);
        }

        return c.json(
          {
            project: result.project,
            questions: deserialized.questions,
            languages: deserialized.languages,
            appearance: deserialized.appearance,
            importMetadata: deserialized.importMetadata,
            status: "imported",
          },
          targetProjectId ? 200 : 201
        );
      } catch (err) {
        console.error("[forms] Failed to import .cerne form:", err);
        return c.json({ error: "Could not save imported form." }, 500);
      }
    }
  );

  return router;
}
