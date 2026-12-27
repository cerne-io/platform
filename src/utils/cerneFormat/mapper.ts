import { generateUUID } from "../uuid.ts";
import {
  CERNE_SCHEMA_VERSION,
  CerneFileSchema,
  type CerneDemographic,
  type CerneFile,
  type CerneImportMetadata,
  type CerneSignifier,
  type CerneTemplateMeta,
} from "./schema.ts";

export interface MapperChoiceOption {
  id: string;
  label: string;
  translations?: Record<string, string>;
}

export interface MapperBuilderQuestion {
  id: string;
  type:
    | "story-question"
    | "emotional-response"
    | "slider"
    | "triangle"
    | "participant-questions"
    | "multiple-choice"
    | "checkboxes";
  label: string;
  placeholder?: string;
  theme?: string;
  required?: boolean;
  options?: MapperChoiceOption[];
  includePreferNotToSay?: boolean;
  sliderConfig?: {
    leftLabel: string;
    rightLabel: string;
    min: number;
    max: number;
    step: number;
    defaultValue?: number;
  };
  triangleConfig?: {
    topLabel: string;
    bottomLeftLabel: string;
    bottomRightLabel: string;
    defaultX?: number;
    defaultY?: number;
  };
  translations?: Record<
    string,
    {
      label?: string;
      placeholder?: string;
      theme?: string;
      leftLabel?: string;
      rightLabel?: string;
      topLabel?: string;
      bottomLeftLabel?: string;
      bottomRightLabel?: string;
    }
  >;
}

export interface MapperProjectLanguages {
  enabledLanguages: string[];
  defaultLanguage: string;
}

export interface MapperFormAppearance {
  backgroundColor: string;
  logoUrl: string;
  headerText: string | Record<string, string>;
  subheaderText: string | Record<string, string>;
}

export interface LegacySliderQuestion {
  id: number;
  theme: string;
  question: string;
  leftLabel: string;
  rightLabel: string;
  sliderValue?: number;
  translations?: Record<
    string,
    { theme?: string; question?: string; leftLabel?: string; rightLabel?: string }
  >;
}

export interface LegacyTriangleQuestion {
  id: number;
  theme: string;
  question: string;
  topLabel: string;
  bottomLeftLabel: string;
  bottomRightLabel: string;
  defaultX?: number;
  defaultY?: number;
  translations?: Record<
    string,
    {
      theme?: string;
      question?: string;
      topLabel?: string;
      bottomLeftLabel?: string;
      bottomRightLabel?: string;
    }
  >;
}

export interface LegacyParticipantQuestion {
  id: string;
  label: string;
  questionType?: "multiple-choice" | "checkboxes";
  includePreferNotToSay?: boolean;
  choices: { id: string; label: string; translations?: Record<string, string> }[];
  translations?: Record<string, string>;
}

export interface LegacyFormDataInput {
  storyQuestion?: string | Record<string, string>;
  sliderQuestions?: LegacySliderQuestion[];
  triangleQuestions?: LegacyTriangleQuestion[];
  participantQuestions?: LegacyParticipantQuestion[];
  formBuilderQuestions?: MapperBuilderQuestion[];
}

export interface DeserializedCerneForm {
  title: string;
  description: string;
  languages: MapperProjectLanguages;
  questions: MapperBuilderQuestion[];
  questionType: "slider" | "triangle" | "both" | "none";
  appearance?: MapperFormAppearance;
  importMetadata?: CerneImportMetadata;
}

export interface DerivedLegacyPayloads {
  storyQuestion: string | Record<string, string> | null;
  sliderQuestions: LegacySliderQuestion[];
  triangleQuestions: LegacyTriangleQuestion[];
  participantQuestions: LegacyParticipantQuestion[];
  hasAnyOptOut: boolean;
  questionType: "slider" | "triangle" | "both" | "none";
}

const DEFAULT_SUPPORTED_LANGUAGES = ["en", "pt-BR", "es", "fr", "de", "it", "nl"];
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const DEFAULT_APPEARANCE: MapperFormAppearance = {
  backgroundColor: "#f8f9fa",
  logoUrl: "",
  headerText: "Share Your Story",
  subheaderText: "Help us understand your experience by sharing your story below.",
};

export function slugifyCerneName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "cerne-form";
}

function cleanOptionalRecord<T extends Record<string, unknown>>(
  rec: T | undefined
): T | undefined {
  if (!rec) return undefined;
  const entries = Object.entries(rec).filter(([, v]) => {
    if (v === undefined || v === null || v === "") return false;
    if (typeof v === "object") return Object.keys(v as Record<string, unknown>).length > 0;
    return true;
  });
  return entries.length > 0 ? (Object.fromEntries(entries) as T) : undefined;
}

function unpackLocalizedField(
  raw: unknown,
  defaultLang: string
): { primaryText: string; translations: Record<string, string> } {
  if (raw === null || raw === undefined) {
    return { primaryText: "", translations: {} };
  }

  let value = raw;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          value = parsed;
        }
      } catch {
        // Keep literal string
      }
    }
  }

  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const entries = Object.entries(obj).filter(
      ([, v]) => typeof v === "string" && v.trim() !== ""
    ) as [string, string][];
    if (entries.length > 0) {
      const primaryText = typeof obj[defaultLang] === "string" ? (obj[defaultLang] as string) : "";
      const translations: Record<string, string> = {};
      for (const [lang, text] of entries) {
        if (lang !== defaultLang) translations[lang] = text;
      }
      return { primaryText, translations };
    }
  }

  return { primaryText: typeof value === "string" ? value : String(value), translations: {} };
}

export function reconstructBuilderQuestionsFromFormData(
  formData: LegacyFormDataInput,
  defaultLang: string = "en"
): MapperBuilderQuestion[] {
  if (Array.isArray(formData.formBuilderQuestions)) {
    return formData.formBuilderQuestions.map((q) =>
      q.type === "multiple-choice" &&
      (q.includePreferNotToSay === true ||
        q.label === "Participant Questions" ||
        q.id?.startsWith("participant-") ||
        q.id?.startsWith("pq-"))
        ? {
            ...q,
            type: "participant-questions",
            includePreferNotToSay: q.includePreferNotToSay ?? true,
          }
        : q
    );
  }

  const loaded: MapperBuilderQuestion[] = [];

  if (formData.storyQuestion) {
    const { primaryText, translations } = unpackLocalizedField(formData.storyQuestion, defaultLang);
    const fallbackText = primaryText.trim() || Object.values(translations)[0] || "";
    if (fallbackText) {
      const transRecord: NonNullable<MapperBuilderQuestion["translations"]> = {};
      for (const [lang, text] of Object.entries(translations)) {
        transRecord[lang] = { label: text };
      }
      loaded.push({
        id: "story-question-1",
        type: "story-question",
        label: primaryText || fallbackText,
        placeholder: "Please share your experience here...",
        required: true,
        translations: Object.keys(transRecord).length > 0 ? transRecord : undefined,
      });
    }
  }

  if (Array.isArray(formData.sliderQuestions)) {
    formData.sliderQuestions.forEach((sq, idx) => {
      const { primaryText, translations: extraTrans } = unpackLocalizedField(sq.question, defaultLang);
      const transRecord: NonNullable<MapperBuilderQuestion["translations"]> = {};
      if (sq.translations) {
        for (const [l, t] of Object.entries(sq.translations)) {
          transRecord[l] = {
            label: t.question,
            theme: t.theme,
            leftLabel: t.leftLabel,
            rightLabel: t.rightLabel,
          };
        }
      }
      for (const [l, t] of Object.entries(extraTrans)) {
        transRecord[l] = { ...(transRecord[l] || {}), label: t };
      }
      loaded.push({
        id: `slider-${sq.id || idx + 1}`,
        type: "slider",
        label: primaryText || Object.values(extraTrans)[0] || "Slider Question",
        theme: sq.theme || "Dimension",
        required: true,
        sliderConfig: {
          leftLabel: sq.leftLabel || "Low",
          rightLabel: sq.rightLabel || "High",
          min: 0,
          max: 100,
          step: 1,
          defaultValue: sq.sliderValue ?? 50,
        },
        translations: Object.keys(transRecord).length > 0 ? transRecord : undefined,
      });
    });
  }

  if (Array.isArray(formData.triangleQuestions)) {
    formData.triangleQuestions.forEach((tq, idx) => {
      const { primaryText, translations: extraTrans } = unpackLocalizedField(tq.question, defaultLang);
      const transRecord: NonNullable<MapperBuilderQuestion["translations"]> = {};
      if (tq.translations) {
        for (const [l, t] of Object.entries(tq.translations)) {
          transRecord[l] = {
            label: t.question,
            theme: t.theme,
            topLabel: t.topLabel,
            bottomLeftLabel: t.bottomLeftLabel,
            bottomRightLabel: t.bottomRightLabel,
          };
        }
      }
      for (const [l, t] of Object.entries(extraTrans)) {
        transRecord[l] = { ...(transRecord[l] || {}), label: t };
      }
      loaded.push({
        id: `triangle-${tq.id || idx + 1}`,
        type: "triangle",
        label: primaryText || Object.values(extraTrans)[0] || "Triangle Question",
        theme: tq.theme || "Balance",
        required: true,
        triangleConfig: {
          topLabel: tq.topLabel || "Top",
          bottomLeftLabel: tq.bottomLeftLabel || "Bottom Left",
          bottomRightLabel: tq.bottomRightLabel || "Bottom Right",
          defaultX: tq.defaultX,
          defaultY: tq.defaultY,
        },
        translations: Object.keys(transRecord).length > 0 ? transRecord : undefined,
      });
    });
  }

  if (Array.isArray(formData.participantQuestions)) {
    formData.participantQuestions.forEach((pq, idx) => {
      const { primaryText, translations: extraTrans } = unpackLocalizedField(pq.label, defaultLang);
      const mergedTrans: NonNullable<MapperBuilderQuestion["translations"]> = {};
      if (pq.translations) {
        for (const [k, v] of Object.entries(pq.translations)) {
          mergedTrans[k] = { label: v };
        }
      }
      for (const [l, t] of Object.entries(extraTrans)) {
        mergedTrans[l] = { ...(mergedTrans[l] || {}), label: t };
      }
      const includeOptOut =
        pq.includePreferNotToSay ?? Boolean(pq.id && pq.id.startsWith("participant-"));
      const qType: MapperBuilderQuestion["type"] =
        pq.questionType === "checkboxes" || (pq as unknown as { type?: string }).type === "checkboxes"
          ? "checkboxes"
          : includeOptOut
            ? "participant-questions"
            : "multiple-choice";

      loaded.push({
        id: pq.id || `participant-${idx + 1}`,
        type: qType,
        label: primaryText || Object.values(extraTrans)[0] || "Participant Question",
        required: false,
        includePreferNotToSay: includeOptOut,
        options: (pq.choices || [])
          .filter((c) => c.id !== "prefer-not-to-say")
          .map((c) => {
            const { primaryText: optText } = unpackLocalizedField(c.label, defaultLang);
            return {
              id: c.id,
              label: optText || c.label,
              ...(c.translations && Object.keys(c.translations).length > 0
                ? { translations: c.translations }
                : {}),
            };
          }),
        translations: Object.keys(mergedTrans).length > 0 ? mergedTrans : undefined,
      });
    });
  }

  return loaded;
}

function mapSimpleTranslations(
  translations: MapperBuilderQuestion["translations"]
): Record<string, { label?: string }> | undefined {
  if (!translations) return undefined;
  const out: Record<string, { label?: string }> = {};
  for (const [lang, t] of Object.entries(translations)) {
    if (t?.label?.trim()) out[lang] = { label: t.label.trim() };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mapOptionsForExport(options: MapperChoiceOption[] | undefined) {
  return (options || [])
    .filter((o) => o.id !== "prefer-not-to-say" && o.label.trim().length > 0)
    .map((o, idx) => ({
      id: `opt_${idx + 1}`,
      label: o.label.trim(),
      ...(cleanOptionalRecord(o.translations)
        ? { translations: cleanOptionalRecord(o.translations) }
        : {}),
    }));
}

export function serializeFormToCerneFile(input: {
  title: string;
  description?: string | null;
  isTemplate?: boolean;
  questions: MapperBuilderQuestion[];
  languages?: MapperProjectLanguages;
  appearance?: MapperFormAppearance | null;
  importMetadata?: CerneImportMetadata | null;
  templateMeta?: Partial<CerneTemplateMeta>;
  designNotes?: string;
}): CerneFile {
  const storyQ = input.questions.find((q) => q.type === "story-question");
  if (!storyQ || !storyQ.label.trim()) {
    throw new Error("Form must include a story question before exporting.");
  }

  const defaultLang = input.languages?.defaultLanguage || "en";
  const enabledLanguages =
    input.languages?.enabledLanguages && input.languages.enabledLanguages.length > 0
      ? Array.from(new Set([defaultLang, ...input.languages.enabledLanguages]))
      : [defaultLang];

  const promptTranslations: Record<string, string> = {};
  if (storyQ.translations) {
    for (const [lang, t] of Object.entries(storyQ.translations)) {
      if (t?.label?.trim()) promptTranslations[lang] = t.label.trim();
    }
  }

  const signifiers: CerneSignifier[] = [];
  const demographics: CerneDemographic[] = [];

  for (const q of input.questions) {
    if (q.type === "story-question") continue;

    if (q.type === "slider") {
      const translations: Record<
        string,
        { label?: string; theme?: string; leftLabel?: string; rightLabel?: string }
      > = {};
      if (q.translations) {
        for (const [l, t] of Object.entries(q.translations)) {
          const entry = cleanOptionalRecord({
            label: t.label,
            theme: t.theme,
            leftLabel: t.leftLabel,
            rightLabel: t.rightLabel,
          });
          if (entry) translations[l] = entry;
        }
      }
      signifiers.push({
        id: `sig_${signifiers.length + 1}`,
        type: "slider",
        label: q.label.trim() || "Slider Question",
        ...(q.theme?.trim() ? { theme: q.theme.trim() } : {}),
        required: q.required ?? true,
        allowNA: true,
        poles: {
          left: q.sliderConfig?.leftLabel?.trim() || "Low",
          right: q.sliderConfig?.rightLabel?.trim() || "High",
        },
        ...(q.sliderConfig?.min !== undefined ? { min: q.sliderConfig.min } : {}),
        ...(q.sliderConfig?.max !== undefined ? { max: q.sliderConfig.max } : {}),
        ...(q.sliderConfig?.step !== undefined && q.sliderConfig.step > 0
          ? { step: q.sliderConfig.step }
          : {}),
        ...(q.sliderConfig?.defaultValue !== undefined
          ? { defaultValue: q.sliderConfig.defaultValue }
          : {}),
        ...(Object.keys(translations).length > 0 ? { translations } : {}),
      });
    } else if (q.type === "triangle") {
      const translations: Record<
        string,
        {
          label?: string;
          theme?: string;
          topLabel?: string;
          bottomLeftLabel?: string;
          bottomRightLabel?: string;
        }
      > = {};
      if (q.translations) {
        for (const [l, t] of Object.entries(q.translations)) {
          const entry = cleanOptionalRecord({
            label: t.label,
            theme: t.theme,
            topLabel: t.topLabel,
            bottomLeftLabel: t.bottomLeftLabel,
            bottomRightLabel: t.bottomRightLabel,
          });
          if (entry) translations[l] = entry;
        }
      }
      signifiers.push({
        id: `sig_${signifiers.length + 1}`,
        type: "triangle",
        label: q.label.trim() || "Triangle Question",
        ...(q.theme?.trim() ? { theme: q.theme.trim() } : {}),
        required: q.required ?? true,
        allowNA: true,
        vertices: {
          top: q.triangleConfig?.topLabel?.trim() || "Top",
          left: q.triangleConfig?.bottomLeftLabel?.trim() || "Bottom Left",
          right: q.triangleConfig?.bottomRightLabel?.trim() || "Bottom Right",
        },
        ...(q.triangleConfig?.defaultX !== undefined ? { defaultX: q.triangleConfig.defaultX } : {}),
        ...(q.triangleConfig?.defaultY !== undefined ? { defaultY: q.triangleConfig.defaultY } : {}),
        ...(Object.keys(translations).length > 0 ? { translations } : {}),
      });
    } else if (q.type === "emotional-response") {
      const options = mapOptionsForExport(q.options);
      if (options.length === 0) continue;
      const translations = mapSimpleTranslations(q.translations);
      signifiers.push({
        id: `sig_${signifiers.length + 1}`,
        type: "emotional_response",
        label: q.label.trim() || "How did this story make you feel?",
        required: q.required ?? true,
        options,
        ...(translations ? { translations } : {}),
      });
    } else if (q.type === "multiple-choice" || q.type === "checkboxes") {
      const options = mapOptionsForExport(q.options);
      if (options.length === 0) continue;
      const translations = mapSimpleTranslations(q.translations);
      signifiers.push({
        id: `sig_${signifiers.length + 1}`,
        type: q.type === "checkboxes" ? "multi_select" : "single_select",
        label: q.label.trim() || "Choice Question",
        required: q.required ?? false,
        ...(q.includePreferNotToSay !== undefined
          ? { includePreferNotToSay: q.includePreferNotToSay }
          : {}),
        options,
        ...(translations ? { translations } : {}),
      });
    } else if (q.type === "participant-questions") {
      const options = mapOptionsForExport(q.options);
      if (options.length === 0) continue;
      const translations = mapSimpleTranslations(q.translations);
      demographics.push({
        id: `demo_${demographics.length + 1}`,
        type: "single_select",
        label: q.label.trim() || "Participant Question",
        required: q.required ?? false,
        includePreferNotToSay: q.includePreferNotToSay ?? true,
        options,
        ...(translations ? { translations } : {}),
      });
    }
  }

  // Strip logoUrl to avoid leaking private storage URLs or tracking pixels
  const appearance = input.appearance
    ? cleanOptionalRecord({
        backgroundColor: HEX_COLOR_RE.test(input.appearance.backgroundColor)
          ? input.appearance.backgroundColor
          : undefined,
        headerText: input.appearance.headerText,
        subheaderText: input.appearance.subheaderText,
      })
    : undefined;

  const resolvedDesignNotes = (input.designNotes ?? input.importMetadata?.designNotes)?.trim();

  const base = {
    schemaVersion: CERNE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    metadata: {
      title: input.title.trim() || "Untitled Form",
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      language: defaultLang,
      enabledLanguages,
      tags: [] as string[],
    },
    ...(input.importMetadata?.settings ? { settings: input.importMetadata.settings } : {}),
    prompt: {
      question: storyQ.label.trim(),
      ...(storyQ.placeholder?.trim() ? { placeholder: storyQ.placeholder.trim() } : {}),
      titleRequired: true,
      ...(Object.keys(promptTranslations).length > 0 ? { translations: promptTranslations } : {}),
    },
    signifiers,
    demographics,
    ...(appearance ? { appearance } : {}),
    ...(resolvedDesignNotes ? { designNotes: resolvedDesignNotes } : {}),
  };

  const hasExplicitTemplateMeta = input.templateMeta !== undefined;
  const templateSource = hasExplicitTemplateMeta ? input.templateMeta : input.importMetadata;
  const resolvedSourceUrl = templateSource?.sourceUrl?.trim();
  const resolvedFacilitationNotes = templateSource?.facilitationNotes?.trim();
  const resolvedCoAuthors = (templateSource?.coAuthors ?? [])
    .map((author) => {
      const name = author.name.trim();
      const organization = author.organization?.trim();
      const url = author.url?.trim();
      return {
        name,
        ...(organization ? { organization } : {}),
        ...(url ? { url } : {}),
      };
    })
    .filter((author) => author.name.length > 0);

  const candidate = input.isTemplate
    ? {
        ...base,
        type: "cerne.template" as const,
        template: {
          slug:
            input.templateMeta?.slug !== undefined
              ? input.templateMeta.slug.trim()
              : slugifyCerneName(input.importMetadata?.derivedFromTemplate || input.title),
          version: (input.templateMeta?.version ?? input.importMetadata?.templateVersion ?? "1.0.0").trim(),
          ...(resolvedSourceUrl ? { sourceUrl: resolvedSourceUrl } : {}),
          coAuthors: resolvedCoAuthors,
          ...(resolvedFacilitationNotes ? { facilitationNotes: resolvedFacilitationNotes } : {}),
        },
      }
    : {
        ...base,
        type: "cerne.form" as const,
      };

  return CerneFileSchema.parse(candidate);
}

export function deserializeCerneFileToForm(
  cerne: CerneFile,
  supportedLanguageCodes: string[] = DEFAULT_SUPPORTED_LANGUAGES
): DeserializedCerneForm {
  const supportedSet = new Set(supportedLanguageCodes);
  const rawDefault = cerne.metadata.language;
  const defaultLanguage = supportedSet.has(rawDefault) ? rawDefault : "en";
  const rawEnabled = cerne.metadata.enabledLanguages || [rawDefault];
  const filteredEnabled = rawEnabled.filter((code) => supportedSet.has(code));
  const enabledLanguages = Array.from(new Set([defaultLanguage, ...filteredEnabled]));

  const questions: MapperBuilderQuestion[] = [];

  // 1. Story prompt (always fresh UUID)
  const promptTranslations: NonNullable<MapperBuilderQuestion["translations"]> = {};
  if (cerne.prompt.translations) {
    for (const [lang, text] of Object.entries(cerne.prompt.translations)) {
      if (text.trim()) promptTranslations[lang] = { label: text.trim() };
    }
  }
  questions.push({
    id: generateUUID(),
    type: "story-question",
    label: cerne.prompt.question,
    placeholder: cerne.prompt.placeholder || "Please share your experience here...",
    required: true,
    ...(Object.keys(promptTranslations).length > 0 ? { translations: promptTranslations } : {}),
  });

  // 2. Signifiers
  for (const sig of cerne.signifiers) {
    if (sig.type === "slider") {
      questions.push({
        id: generateUUID(),
        type: "slider",
        label: sig.label,
        theme: sig.theme || "",
        required: sig.required,
        sliderConfig: {
          leftLabel: sig.poles.left,
          rightLabel: sig.poles.right,
          min: sig.min ?? 0,
          max: sig.max ?? 100,
          step: sig.step ?? 1,
          defaultValue: sig.defaultValue ?? 50,
        },
        ...(sig.translations ? { translations: sig.translations } : {}),
      });
    } else if (sig.type === "triangle") {
      questions.push({
        id: generateUUID(),
        type: "triangle",
        label: sig.label,
        theme: sig.theme || "",
        required: sig.required,
        triangleConfig: {
          topLabel: sig.vertices.top,
          bottomLeftLabel: sig.vertices.left,
          bottomRightLabel: sig.vertices.right,
          ...(sig.defaultX !== undefined ? { defaultX: sig.defaultX } : {}),
          ...(sig.defaultY !== undefined ? { defaultY: sig.defaultY } : {}),
        },
        ...(sig.translations ? { translations: sig.translations } : {}),
      });
    } else if (sig.type === "emotional_response") {
      questions.push({
        id: generateUUID(),
        type: "emotional-response",
        label: sig.label,
        required: sig.required,
        includePreferNotToSay: false,
        options: sig.options.map((o) => ({
          id: generateUUID(),
          label: o.label,
          ...(o.translations ? { translations: o.translations } : {}),
        })),
        ...(sig.translations ? { translations: sig.translations } : {}),
      });
    } else {
      questions.push({
        id: generateUUID(),
        type: sig.type === "multi_select" ? "checkboxes" : "multiple-choice",
        label: sig.label,
        required: sig.required,
        includePreferNotToSay: sig.includePreferNotToSay ?? false,
        options: sig.options.map((o) => ({
          id: generateUUID(),
          label: o.label,
          ...(o.translations ? { translations: o.translations } : {}),
        })),
        ...(sig.translations ? { translations: sig.translations } : {}),
      });
    }
  }

  // 3. Demographics -> participant-questions
  for (const demo of cerne.demographics) {
    questions.push({
      id: generateUUID(),
      type: demo.type === "multi_select" ? "checkboxes" : "participant-questions",
      label: demo.label,
      required: demo.required,
      includePreferNotToSay: demo.includePreferNotToSay ?? true,
      options: demo.options.map((o) => ({
        id: generateUUID(),
        label: o.label,
        ...(o.translations ? { translations: o.translations } : {}),
      })),
      ...(demo.translations ? { translations: demo.translations } : {}),
    });
  }

  const hasSliders = questions.some((q) => q.type === "slider");
  const hasTriangles = questions.some((q) => q.type === "triangle");
  const questionType: DeserializedCerneForm["questionType"] =
    hasSliders && hasTriangles ? "both" : hasTriangles ? "triangle" : hasSliders ? "slider" : "none";

  const appearance: MapperFormAppearance | undefined = cerne.appearance
    ? {
        backgroundColor: cerne.appearance.backgroundColor || DEFAULT_APPEARANCE.backgroundColor,
        logoUrl: "",
        headerText: cerne.appearance.headerText ?? DEFAULT_APPEARANCE.headerText,
        subheaderText: cerne.appearance.subheaderText ?? DEFAULT_APPEARANCE.subheaderText,
      }
    : undefined;

  const importMetadata: CerneImportMetadata | undefined =
    cerne.type === "cerne.template" || cerne.designNotes || cerne.settings
      ? {
          ...(cerne.type === "cerne.template"
            ? {
                derivedFromTemplate: cerne.template.slug,
                templateVersion: cerne.template.version,
                ...(cerne.template.sourceUrl ? { sourceUrl: cerne.template.sourceUrl } : {}),
                ...(cerne.template.coAuthors.length > 0
                  ? { coAuthors: cerne.template.coAuthors }
                  : {}),
                ...(cerne.template.facilitationNotes
                  ? { facilitationNotes: cerne.template.facilitationNotes }
                  : {}),
              }
            : {}),
          ...(cerne.designNotes ? { designNotes: cerne.designNotes } : {}),
          ...(cerne.settings ? { settings: cerne.settings } : {}),
        }
      : undefined;

  return {
    title: cerne.metadata.title,
    description: cerne.metadata.description || "",
    languages: { defaultLanguage, enabledLanguages },
    questions,
    questionType,
    ...(appearance ? { appearance } : {}),
    ...(importMetadata ? { importMetadata } : {}),
  };
}

export function deriveLegacyActivityPayloads(
  questions: MapperBuilderQuestion[],
  languages: MapperProjectLanguages
): DerivedLegacyPayloads {
  const defaultLang = languages.defaultLanguage || "en";

  const primaryStoryQ = questions.find((q) => q.type === "story-question");
  let storyQuestion: string | Record<string, string> | null = null;
  if (primaryStoryQ) {
    storyQuestion = primaryStoryQ.label;
    if (primaryStoryQ.translations && Object.keys(primaryStoryQ.translations).length > 0) {
      const multiLang: Record<string, string> = {};
      if (primaryStoryQ.label.trim()) {
        multiLang[defaultLang] = primaryStoryQ.label;
      }
      for (const [lang, t] of Object.entries(primaryStoryQ.translations)) {
        if (t?.label?.trim()) multiLang[lang] = t.label;
      }
      if (Object.keys(multiLang).length > 0) {
        storyQuestion = multiLang;
      }
    }
  }

  const sliderQuestions: LegacySliderQuestion[] = questions
    .filter((q) => q.type === "slider")
    .map((q, idx) => ({
      id: idx + 1,
      theme: q.theme || "Dimension",
      question: q.label,
      leftLabel: q.sliderConfig?.leftLabel || "Low",
      rightLabel: q.sliderConfig?.rightLabel || "High",
      sliderValue: q.sliderConfig?.defaultValue ?? 50,
      translations: q.translations
        ? Object.fromEntries(
            Object.entries(q.translations).map(([l, t]) => [
              l,
              {
                question: t.label,
                theme: t.theme,
                leftLabel: t.leftLabel,
                rightLabel: t.rightLabel,
              },
            ])
          )
        : undefined,
    }));

  const triangleQuestions: LegacyTriangleQuestion[] = questions
    .filter((q) => q.type === "triangle")
    .map((q, idx) => ({
      id: idx + 1,
      theme: q.theme || "Balance",
      question: q.label,
      topLabel: q.triangleConfig?.topLabel || "Top",
      bottomLeftLabel: q.triangleConfig?.bottomLeftLabel || "Bottom Left",
      bottomRightLabel: q.triangleConfig?.bottomRightLabel || "Bottom Right",
      ...(q.triangleConfig?.defaultX !== undefined ? { defaultX: q.triangleConfig.defaultX } : {}),
      ...(q.triangleConfig?.defaultY !== undefined ? { defaultY: q.triangleConfig.defaultY } : {}),
      translations: q.translations
        ? Object.fromEntries(
            Object.entries(q.translations).map(([l, t]) => [
              l,
              {
                question: t.label,
                theme: t.theme,
                topLabel: t.topLabel,
                bottomLeftLabel: t.bottomLeftLabel,
                bottomRightLabel: t.bottomRightLabel,
              },
            ])
          )
        : undefined,
    }));

  const participantQuestions: LegacyParticipantQuestion[] = questions
    .filter(
      (q) =>
        q.type === "participant-questions" ||
        q.type === "multiple-choice" ||
        q.type === "checkboxes"
    )
    .map((q, idx) => ({
      id: q.id || `participant-${idx + 1}`,
      label: q.label,
      questionType: q.type === "checkboxes" ? "checkboxes" : "multiple-choice",
      includePreferNotToSay: Boolean(q.includePreferNotToSay),
      choices: (q.options || []).map((opt) => ({
        id: opt.id,
        label: opt.label,
        translations: opt.translations,
      })),
      translations: q.translations
        ? Object.fromEntries(
            Object.entries(q.translations)
              .filter(([, v]) => Boolean(v.label))
              .map(([k, v]) => [k, v.label!])
          )
        : undefined,
    }));

  const hasAnyOptOut = participantQuestions.some((q) => q.includePreferNotToSay);
  const questionType: DerivedLegacyPayloads["questionType"] =
    sliderQuestions.length > 0 && triangleQuestions.length > 0
      ? "both"
      : triangleQuestions.length > 0
        ? "triangle"
        : sliderQuestions.length > 0
          ? "slider"
          : "none";

  return {
    storyQuestion,
    sliderQuestions,
    triangleQuestions,
    participantQuestions,
    hasAnyOptOut,
    questionType,
  };
}
