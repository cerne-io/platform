import { z } from "zod";

export const CERNE_SCHEMA_VERSION = "1.0.0" as const;
export const MAX_CERNE_FILE_BYTES = 250 * 1024;
const MAX_LOCALES = 20;

const safeUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }, "Must be a valid http:// or https:// URL");

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Must be a valid hex color");

const localIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid ID format");

const localeCodeSchema = z.string().trim().min(2).max(16);

const localizedTextMapSchema = z
  .record(localeCodeSchema, z.string().trim().max(1000))
  .refine((obj) => Object.keys(obj).length <= MAX_LOCALES, `At most ${MAX_LOCALES} locales allowed`);

const sliderTranslationSchema = z.object({
  label: z.string().trim().max(300).optional(),
  theme: z.string().trim().max(150).optional(),
  leftLabel: z.string().trim().max(120).optional(),
  rightLabel: z.string().trim().max(120).optional(),
});

const triangleTranslationSchema = z.object({
  label: z.string().trim().max(300).optional(),
  theme: z.string().trim().max(150).optional(),
  topLabel: z.string().trim().max(120).optional(),
  bottomLeftLabel: z.string().trim().max(120).optional(),
  bottomRightLabel: z.string().trim().max(120).optional(),
});

const simpleTranslationSchema = z.object({
  label: z.string().trim().max(300).optional(),
});

function boundedLocaleRecord<T extends z.ZodTypeAny>(valueSchema: T) {
  return z
    .record(localeCodeSchema, valueSchema)
    .refine((obj) => Object.keys(obj).length <= MAX_LOCALES, `At most ${MAX_LOCALES} locales allowed`);
}

const optionSchema = z.object({
  id: localIdSchema,
  label: z.string().trim().min(1).max(150),
  translations: localizedTextMapSchema.optional(),
});

const triangleSignifierSchema = z.object({
  id: localIdSchema,
  type: z.literal("triangle"),
  label: z.string().trim().min(1).max(300),
  theme: z.string().trim().max(150).optional(),
  required: z.boolean().default(false),
  allowNA: z.boolean().default(true),
  vertices: z.object({
    top: z.string().trim().min(1).max(120),
    left: z.string().trim().min(1).max(120),
    right: z.string().trim().min(1).max(120),
  }),
  defaultX: z.number().finite().min(0).max(100).optional(),
  defaultY: z.number().finite().min(0).max(100).optional(),
  translations: boundedLocaleRecord(triangleTranslationSchema).optional(),
});

const sliderSignifierSchema = z.object({
  id: localIdSchema,
  type: z.literal("slider"),
  label: z.string().trim().min(1).max(300),
  theme: z.string().trim().max(150).optional(),
  required: z.boolean().default(false),
  allowNA: z.boolean().default(true),
  poles: z.object({
    left: z.string().trim().min(1).max(120),
    right: z.string().trim().min(1).max(120),
  }),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  step: z.number().finite().positive().optional(),
  defaultValue: z.number().finite().optional(),
  translations: boundedLocaleRecord(sliderTranslationSchema).optional(),
});

const emotionalResponseSignifierSchema = z.object({
  id: localIdSchema,
  type: z.literal("emotional_response"),
  label: z.string().trim().min(1).max(300),
  required: z.boolean().default(true),
  options: z.array(optionSchema).min(1).max(25),
  translations: boundedLocaleRecord(simpleTranslationSchema).optional(),
});

export const selectSignifierSchema = z.object({
  id: localIdSchema,
  type: z.enum(["single_select", "multi_select"]),
  label: z.string().trim().min(1).max(300),
  required: z.boolean().default(false),
  includePreferNotToSay: z.boolean().optional(),
  options: z.array(optionSchema).min(1).max(50),
  translations: boundedLocaleRecord(simpleTranslationSchema).optional(),
});

export const SignifierSchema = z
  .discriminatedUnion("type", [
    triangleSignifierSchema,
    sliderSignifierSchema,
    emotionalResponseSignifierSchema,
    selectSignifierSchema,
  ])
  .superRefine((sig, ctx) => {
    if (sig.type !== "slider") return;
    const min = sig.min ?? 0;
    const max = sig.max ?? 100;
    if (min >= max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["min"],
        message: "Slider min must be less than max",
      });
    }
    if (sig.defaultValue !== undefined && (sig.defaultValue < min || sig.defaultValue > max)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["defaultValue"],
        message: "Slider defaultValue must be within [min, max]",
      });
    }
  });

export const DemographicSchema = selectSignifierSchema;

export const AppearanceExportSchema = z.object({
  backgroundColor: hexColorSchema.optional(),
  headerText: z.union([z.string().trim().max(300), localizedTextMapSchema]).optional(),
  subheaderText: z.union([z.string().trim().max(500), localizedTextMapSchema]).optional(),
});

export const CerneSettingsSchema = z.object({
  allowAudio: z.boolean().default(true),
  allowText: z.boolean().default(true),
  consentText: z.string().trim().max(2000).optional(),
});

const baseCerneFields = {
  schemaVersion: z.literal(CERNE_SCHEMA_VERSION),
  exportedAt: z.string().datetime({ offset: true }).optional(),
  metadata: z.object({
    // Accepted for reference, but ALWAYS ignored/regenerated on import
    id: z.string().trim().max(128).optional(),
    title: z.string().trim().min(1).max(150),
    description: z.string().trim().max(1000).optional(),
    language: localeCodeSchema.default("en"),
    enabledLanguages: z.array(localeCodeSchema).min(1).max(MAX_LOCALES).optional(),
    author: z
      .object({
        name: z.string().trim().min(1).max(100),
        organization: z.string().trim().max(100).optional(),
      })
      .optional(),
    license: z.string().trim().max(64).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  }),
  settings: CerneSettingsSchema.optional(),
  prompt: z.object({
    question: z.string().trim().min(1).max(1000),
    placeholder: z.string().trim().max(300).optional(),
    titleRequired: z.boolean().default(true),
    translations: localizedTextMapSchema.optional(),
  }),
  signifiers: z.array(SignifierSchema).max(50).default([]),
  demographics: z.array(DemographicSchema).max(25).default([]),
  appearance: AppearanceExportSchema.optional(),
  designNotes: z.string().trim().max(4000).optional(),
};

const cerneFormSchema = z.object({
  ...baseCerneFields,
  type: z.literal("cerne.form"),
});

export const CerneTemplateMetaSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens"),
  version: z.string().trim().min(1).max(32),
  sourceUrl: safeUrlSchema.optional(),
  coAuthors: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        organization: z.string().trim().max(100).optional(),
        url: safeUrlSchema.optional(),
      })
    )
    .max(10)
    .default([]),
  facilitationNotes: z.string().trim().max(4000).optional(),
});

const cerneTemplateSchema = z.object({
  ...baseCerneFields,
  type: z.literal("cerne.template"),
  template: CerneTemplateMetaSchema,
});

export const CerneFileSchema = z.discriminatedUnion("type", [
  cerneFormSchema,
  cerneTemplateSchema,
]);

export type CerneFile = z.infer<typeof CerneFileSchema>;
export type CerneSignifier = z.infer<typeof SignifierSchema>;
export type CerneDemographic = z.infer<typeof DemographicSchema>;
export type CerneTemplateMeta = z.infer<typeof CerneTemplateMetaSchema>;
export type CerneSettings = z.infer<typeof CerneSettingsSchema>;

export interface CerneImportMetadata {
  derivedFromTemplate?: string;
  templateVersion?: string;
  sourceUrl?: string;
  coAuthors?: CerneTemplateMeta["coAuthors"];
  facilitationNotes?: string;
  designNotes?: string;
  settings?: CerneSettings;
}

export type ParseCerneResult =
  | { ok: true; data: CerneFile }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined>; issues?: string[] };

const utf8Encoder = new TextEncoder();

export function parseCerneJsonString(rawText: string): ParseCerneResult {
  const byteLength = utf8Encoder.encode(rawText).byteLength;
  if (byteLength === 0) {
    return { ok: false, error: "The selected file is empty." };
  }
  if (byteLength > MAX_CERNE_FILE_BYTES) {
    return { ok: false, error: "File exceeds the 250 KB limit." };
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }

  const parsed = CerneFileSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 8).map((issue) => {
      const path = issue.path.join(".");
      return path ? `${path}: ${issue.message}` : issue.message;
    });
    return {
      ok: false,
      error: "This does not look like a valid Cerne form file.",
      fieldErrors: parsed.error.flatten().fieldErrors,
      issues,
    };
  }

  return { ok: true, data: parsed.data };
}
