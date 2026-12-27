import { ZodError } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { apiFetch } from "@/lib/localClient";
import type { CerneBuilderQuestion } from "@/components/design/form-builder/types";
import { validateAppearanceData, type FormAppearance } from "@/components/design/form-appearance/types";
import { DEFAULT_LANGUAGES, type ProjectLanguages } from "@/constants/languages";
import { fetchFormAppearance } from "@/hooks/queries/useFormAppearanceQuery";
import { formLanguageService } from "@/services/formLanguageService";
import { extractFormBuilderQuestions } from "@/services/publicForm/utils";
import { clearProjectCachedResponses } from "@/services/supabaseSync/operations/cache/responseCache";
import { STORAGE_KEYS } from "@/services/constants/storageKeys";
import { persistForkChoice } from "@/services/utils/storageUtils";
import type { Project } from "@/types/project";
import {
  MAX_CERNE_FILE_BYTES,
  parseCerneJsonString,
  type CerneFile,
  type CerneImportMetadata,
  type CerneTemplateMeta,
  type ParseCerneResult,
} from "@/utils/cerneFormat/schema";
import {
  reconstructBuilderQuestionsFromFormData,
  serializeFormToCerneFile,
  slugifyCerneName,
  type DeserializedCerneForm,
} from "@/utils/cerneFormat/mapper";

export function downloadCerneFile(cerne: CerneFile, filenameBase: string): void {
  const json = JSON.stringify(cerne, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download =
    cerne.type === "cerne.template"
      ? `${cerne.template.slug}.cerne`
      : `${slugifyCerneName(filenameBase)}.cerne`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function parseCerneFile(file: File): Promise<ParseCerneResult> {
  if (file.size === 0) {
    return { ok: false, error: "The selected file is empty." };
  }
  if (file.size > MAX_CERNE_FILE_BYTES) {
    return { ok: false, error: "File exceeds the 250 KB limit." };
  }
  const text = await file.text();
  return parseCerneJsonString(text);
}

function clearProjectQuestionLocalStorage(projectId: string): void {
  if (typeof localStorage === "undefined") return;
  const keys = [
    STORAGE_KEYS.SLIDER_THEMES(projectId),
    STORAGE_KEYS.SLIDER_THEMES_SAVED(projectId),
    STORAGE_KEYS.TRIANGLE_QUESTIONS(projectId),
    STORAGE_KEYS.TRIANGLE_QUESTIONS_SAVED(projectId),
    STORAGE_KEYS.PARTICIPANT_QUESTIONS_BY_PROJECT(projectId),
    STORAGE_KEYS.PARTICIPANT_QUESTIONS_SAVED(projectId),
    STORAGE_KEYS.STORY_QUESTION_BY_PROJECT(projectId),
    STORAGE_KEYS.STORY_QUESTION_CONTENT(projectId),
  ];
  for (const key of keys) {
    localStorage.removeItem(key);
  }
}

export async function publishFormStructureToProject(
  projectId: string,
  options: {
    questions: CerneBuilderQuestion[];
    languages: ProjectLanguages;
    saveLanguages?: boolean;
    appearance?: FormAppearance;
    importMetadata?: CerneImportMetadata;
  }
): Promise<void> {
  const { questions, languages, saveLanguages = false, appearance, importMetadata } = options;
  const response = await apiFetch("/api/forms/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      questions,
      languages,
      saveLanguages,
      appearance,
      importMetadata,
    }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "Failed to publish form");
  }

  clearProjectCachedResponses(projectId);
  clearProjectQuestionLocalStorage(projectId);
}

async function fetchProjectActivityRow(
  projectId: string,
  isTemplate: boolean,
  activityId: string,
  phaseId?: string,
  stepId?: string
): Promise<unknown> {
  const tables = isTemplate
    ? (["template_activity_responses", "activity_responses"] as const)
    : (["activity_responses"] as const);

  for (const table of tables) {
    let query = supabase
      .from(table)
      .select("ar_response")
      .eq("ar_project_id", projectId)
      .eq("ar_activity_id", activityId);
    if (phaseId) query = query.eq("ar_phase_id", phaseId);
    if (stepId) query = query.eq("ar_step_id", stepId);
    const { data } = await query
      .order("updated_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1);
    if (data?.[0]?.ar_response !== undefined && data[0].ar_response !== null) {
      return data[0].ar_response;
    }
  }
  return null;
}

export async function fetchProjectImportMetadata(
  projectId: string,
  isTemplate: boolean
): Promise<CerneImportMetadata | null> {
  const raw = await fetchProjectActivityRow(
    projectId,
    isTemplate,
    "cerne-import-metadata",
    "design",
    "form-import"
  );
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as CerneImportMetadata;
  }
  return null;
}

function formatExportError(err: unknown): Error {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const path = first?.path.join(".");
    return new Error(
      first
        ? `Cannot export form (${path ? `${path}: ` : ""}${first.message}).`
        : "Cannot export form: structure failed validation."
    );
  }
  return err instanceof Error ? err : new Error("Could not export this form.");
}

export interface ExportCerneOptions {
  asTemplate?: boolean;
  templateMeta?: Partial<CerneTemplateMeta>;
  designNotes?: string;
}

export async function exportProjectAsCerne(
  project: Project,
  overrideQuestions?: CerneBuilderQuestion[],
  overrideLanguages?: ProjectLanguages,
  options?: ExportCerneOptions
): Promise<CerneFile> {
  const isTemplateProject = Boolean(project.is_template);
  const exportAsTemplate = options?.asTemplate ?? isTemplateProject;

  const [languages, appearance, importMetadata] = await Promise.all([
    overrideLanguages
      ? Promise.resolve(overrideLanguages)
      : isTemplateProject
        ? fetchProjectActivityRow(project.id, true, "form-languages", "build", "form-appearance")
            .then((raw) =>
              raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).enabledLanguages)
                ? (raw as ProjectLanguages)
                : DEFAULT_LANGUAGES
            )
            .catch(() => DEFAULT_LANGUAGES)
        : formLanguageService.getLanguageConfig(project.id),
    isTemplateProject
      ? fetchProjectActivityRow(project.id, true, "form-appearance-editor", "build", "form-appearance")
          .then((raw) => (raw ? validateAppearanceData(raw) : null))
          .catch(() => null)
      : fetchFormAppearance(project.id).catch(() => null),
    fetchProjectImportMetadata(project.id, isTemplateProject).catch(() => null),
  ]);

  let questions = overrideQuestions;
  if (!questions) {
    const rawBuilder = await fetchProjectActivityRow(project.id, isTemplateProject, "form-builder-questions");
    const extracted = extractFormBuilderQuestions(rawBuilder);
    if (extracted && extracted.length > 0) {
      questions = extracted;
    } else {
      const [{ getStoryQuestionWithSync, getSliderQuestionsWithSync }, { getParticipantQuestionsWithSync }, { getTriangleQuestionsWithSync }] =
        await Promise.all([
          import("@/services/designOutputService"),
          import("@/services/sync/participantQuestionsSyncService"),
          import("@/services/sync/triangleQuestionsSyncService"),
        ]);

      const [storyQuestion, sliderQuestions, triangleQuestions, participantData] = await Promise.all([
        getStoryQuestionWithSync(project.id),
        getSliderQuestionsWithSync(project.id, isTemplateProject),
        getTriangleQuestionsWithSync(project.id, isTemplateProject),
        getParticipantQuestionsWithSync(project.id),
      ]);

      questions = reconstructBuilderQuestionsFromFormData(
        {
          storyQuestion,
          sliderQuestions,
          triangleQuestions,
          participantQuestions: participantData?.questions || [],
        },
        languages.defaultLanguage
      ) as CerneBuilderQuestion[];
    }
  }

  let cerne: CerneFile;
  try {
    cerne = serializeFormToCerneFile({
      title: project.name,
      description: project.description,
      isTemplate: exportAsTemplate,
      questions,
      languages,
      appearance,
      importMetadata,
      templateMeta: options?.templateMeta,
      designNotes: options?.designNotes,
    });
  } catch (err) {
    throw formatExportError(err);
  }

  const filenameBase = cerne.type === "cerne.template" ? cerne.template.slug : project.name;
  downloadCerneFile(cerne, filenameBase);
  return cerne;
}

interface ImportApiResponse {
  project: Project;
  questions: CerneBuilderQuestion[];
  languages: ProjectLanguages;
  appearance?: FormAppearance;
  importMetadata?: CerneImportMetadata;
  error?: string;
}

async function postImportRequest(payload: {
  cerne: CerneFile;
  projectName?: string;
  projectDescription?: string;
  targetProjectId?: string;
}): Promise<ImportApiResponse> {
  const response = await fetch("/api/forms/import", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const body = (await response.json().catch(() => ({}))) as ImportApiResponse;
  if (!response.ok) {
    throw new Error(body.error || "Failed to import .cerne form.");
  }
  return body;
}

export async function importCerneAsNewProject(params: {
  cerne: CerneFile;
  projectName: string;
  projectDescription?: string;
}): Promise<Project> {
  const body = await postImportRequest({
    cerne: params.cerne,
    projectName: params.projectName,
    projectDescription: params.projectDescription,
  });
  persistForkChoice(body.project.id, "form-builder");
  return body.project;
}

export async function importCerneIntoExistingProject(params: {
  projectId: string;
  cerne: CerneFile;
}): Promise<Pick<DeserializedCerneForm, "questions" | "languages" | "appearance" | "importMetadata">> {
  const body = await postImportRequest({
    cerne: params.cerne,
    targetProjectId: params.projectId,
  });

  clearProjectCachedResponses(params.projectId);
  clearProjectQuestionLocalStorage(params.projectId);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("form_builder_questions_updated", {
        detail: { projectId: params.projectId, questions: body.questions },
      })
    );
  }

  return {
    questions: body.questions,
    languages: body.languages,
    appearance: body.appearance,
    importMetadata: body.importMetadata,
  };
}
