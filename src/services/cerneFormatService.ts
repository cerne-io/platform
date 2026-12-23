import { ZodError } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { CerneBuilderQuestion } from "@/components/design/form-builder/types";
import { validateAppearanceData, type FormAppearance } from "@/components/design/form-appearance/types";
import { DEFAULT_LANGUAGES, type ProjectLanguages } from "@/constants/languages";
import { fetchFormAppearance } from "@/hooks/queries/useFormAppearanceQuery";
import { formLanguageService } from "@/services/formLanguageService";
import { saveQuestionType } from "@/services/formConfig/questionTypeService";
import { extractFormBuilderQuestions } from "@/services/publicForm/utils";
import { clearProjectCachedResponses } from "@/services/supabaseSync/operations/cache/responseCache";
import { saveActivityResponse } from "@/services/supabaseSync/operations/save/saveActivityResponse";
import { saveParticipantQuestionsWithSync } from "@/services/sync/participantQuestionsSyncService";
import { saveSliderQuestionsWithSync } from "@/services/sync/sliderQuestionsSyncService";
import { saveStoryQuestionWithSync } from "@/services/sync/storyQuestionSyncService";
import { saveTriangleQuestionsWithSync } from "@/services/sync/triangleQuestionsSyncService";
import { persistForkChoice } from "@/services/utils/storageUtils";
import type { Project } from "@/types/project";
import {
  MAX_CERNE_FILE_BYTES,
  parseCerneJsonString,
  type CerneFile,
  type CerneImportMetadata,
  type ParseCerneResult,
} from "@/utils/cerneFormat/schema";
import {
  deriveLegacyActivityPayloads,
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
  anchor.download = `${slugifyCerneName(filenameBase)}.cerne`;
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
  const derived = deriveLegacyActivityPayloads(questions, languages);

  if (saveLanguages) {
    const savedLangs = await formLanguageService.saveLanguageConfig(projectId, languages);
    if (!savedLangs) throw new Error("Failed to save form language settings");
  }

  if (derived.storyQuestion !== null) {
    const savedStoryQuestion = await saveStoryQuestionWithSync(projectId, derived.storyQuestion);
    const savedStoryActivity = await saveActivityResponse(
      projectId,
      "design",
      "story-question",
      "story-questions",
      { story_question: derived.storyQuestion }
    );
    if (!savedStoryQuestion || !savedStoryActivity) {
      throw new Error("Failed to save story question");
    }
  }

  const savedSliders = await saveSliderQuestionsWithSync(projectId, derived.sliderQuestions);
  if (!savedSliders) {
    throw new Error("Failed to save slider questions");
  }

  await saveTriangleQuestionsWithSync(derived.triangleQuestions, projectId);

  const savedParticipants = await saveParticipantQuestionsWithSync(
    projectId,
    derived.participantQuestions,
    derived.hasAnyOptOut
  );
  if (!savedParticipants) {
    throw new Error("Failed to save participant questions");
  }

  const savedQuestionType = await saveQuestionType(projectId, derived.questionType);
  if (!savedQuestionType) {
    throw new Error("Failed to save question type");
  }

  const savedCanonicalForm = await saveActivityResponse(
    projectId,
    "design",
    "form-builder",
    "form-builder-questions",
    questions
  );
  const savedPublicForm = await saveActivityResponse(
    projectId,
    "collection",
    "public-form",
    "form-builder-questions",
    questions
  );
  if (!savedCanonicalForm || !savedPublicForm) {
    throw new Error("Failed to save form layout");
  }

  if (appearance) {
    const savedAppearance = await saveActivityResponse(
      projectId,
      "build",
      "form-appearance",
      "form-appearance-editor",
      { ...appearance, logoUrl: "" }
    );
    if (!savedAppearance) {
      throw new Error("Failed to save form appearance");
    }
  }

  if (importMetadata) {
    const savedMeta = await saveActivityResponse(
      projectId,
      "design",
      "form-import",
      "cerne-import-metadata",
      importMetadata
    );
    if (!savedMeta) {
      throw new Error("Failed to save import metadata");
    }
  }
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

async function fetchProjectImportMetadata(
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

export async function exportProjectAsCerne(
  project: Project,
  overrideQuestions?: CerneBuilderQuestion[],
  overrideLanguages?: ProjectLanguages
): Promise<CerneFile> {
  const isTemplate = Boolean(project.is_template);

  const [languages, appearance, importMetadata] = await Promise.all([
    overrideLanguages
      ? Promise.resolve(overrideLanguages)
      : isTemplate
        ? fetchProjectActivityRow(project.id, true, "form-languages", "build", "form-appearance")
            .then((raw) =>
              raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).enabledLanguages)
                ? (raw as ProjectLanguages)
                : DEFAULT_LANGUAGES
            )
            .catch(() => DEFAULT_LANGUAGES)
        : formLanguageService.getLanguageConfig(project.id),
    isTemplate
      ? fetchProjectActivityRow(project.id, true, "form-appearance-editor", "build", "form-appearance")
          .then((raw) => (raw ? validateAppearanceData(raw) : null))
          .catch(() => null)
      : fetchFormAppearance(project.id).catch(() => null),
    fetchProjectImportMetadata(project.id, isTemplate).catch(() => null),
  ]);

  let questions = overrideQuestions;
  if (!questions) {
    const rawBuilder = await fetchProjectActivityRow(project.id, isTemplate, "form-builder-questions");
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
        getSliderQuestionsWithSync(project.id, isTemplate),
        getTriangleQuestionsWithSync(project.id, isTemplate),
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
      isTemplate,
      questions,
      languages,
      appearance,
      importMetadata,
    });
  } catch (err) {
    throw formatExportError(err);
  }

  downloadCerneFile(cerne, project.name);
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
